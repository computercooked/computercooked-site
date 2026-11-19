// 4.50: the island traces and the proof pass, next.
//   1. let out to eat, a smol stays out until it is fed. Sheltering (a "hide" answer, the bell, a curfew) and hiding in
//      a hut let a starving smol out (4.37, 4.47), but held it again the moment its hunger dipped under the starving line
//      (0.85): one bite and it was sent home. Loa (island 101 on 4.49, a hide spell on, food across water) went home
//      through the water six times in six minutes and died five paces short of a berry
//      (smol-brains-handover/4.49-the-two-that-starved.txt). Now it stays out until its hunger is down to 0.5
//   2. the friends upkeep (traits, wishes, moods) visits six smols every 2 s, but never one smol twice in a round. On an
//      island of under six it came back to the same smol: a greedy one alone got its +0.02 hunger six times every 2 s
//   3. a death is named by what took the hearts over the last few minutes. It was "starved" whenever hunger was over 0.9
//      at the last heart: Lumpoa (island 102 on 4.49) lost 0.72 of its hearts to five raider bites and 0.21 to
//      starving, and was counted as starved
//   4. a camp pitched by an opened crashed pod is "the wreck den", by a shut one "the pod den" (proof-pass row 190: the
//      wreck den could never be had). A badly hurt defender making for home is in threats.test.js section 6
//   5. a beast's notice posted before 4.49 gets the line its beast now gives ("see its pack off first"), once an island
//   6. the upkeep's doses follow the time since a smol's last visit (cc-lead): a greedy smol gains hunger from its trait
//      at the same rate on a 3-smol island and a 20-smol island (each visit's dose was the same however often it came)
//   7. "safe ground" means safe from every hunter (cc-lead): a sleep-eater does not take up a body standing in a
//      glowshroom grove, loses it if the body steps in, and no bite lands there (one took a quarter of a body's hearts)
//   8. a short window with a mouse (cc-lead, 740 by 360): the action card left of the crosshair and clear of the hearts
//      and food row, the mouse hint top left and off the crosshair and the thing's name, the compass short of "leave body"
// node games/smol-brains/tests/play450.test.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const load = require("./_load.js"), seeded = load.seeded;
let failed = 0;
function check(name, ok, extra) { console.log((ok ? "  ok  " : "  FAIL ") + name + (extra != null && extra !== "" ? "  (" + extra + ")" : "")); if (!ok) failed++; }
const dir = path.join(__dirname, "..", "play", "js");
const html = fs.readFileSync(path.join(__dirname, "..", "play", "index.html"), "utf8");
const js = f => fs.readFileSync(path.join(dir, f), "utf8");
const order = (html.match(/src="js\/([a-z0-9-]+)\.js"/g) || []).map(s => s.slice(8, -4));
const EXTRA = ["ext", "bosses", "body", "possess", "home", "loot", "friends", "town", "dark", "powers", "fight", "deep", "harvest", "animals", "qol", "wear", "shapes", "wardrobe3", "motion3", "world3", "helpers3", "arrivals3", "minds3"];
// an island with nobody on it but who the check puts there: no pod hatched, the tutorial done, the storyteller asleep
function island(seed, more) {
  const ctx = load(), SB = ctx.SB;
  order.filter(n => EXTRA.indexOf(n) >= 0 || (more || []).indexOf(n) >= 0).forEach(n => { if (n === "bosses" && SB.Bosses) return; vm.runInContext(js(n + ".js"), ctx, { filename: n + ".js" }); });
  if (SB.Possess) SB.Possess.headless = true;
  const game = SB.Game.newGame(seed); SB.Game.current = game; game.tutorial.done = true;
  const DR = SB.Director.state(game); DR.active = null; DR.nextT = game.time + 1e7;
  try { SB.Dark._h.st(game).raid.truce = game.time + 1e7; } catch (e) {}
  if (!game.world.pathGrid) SB.World.buildPathGrid(game.world);
  return { SB, game, W: SB.World, w: game.world, hm: game.world.T.spawn };
}
function step(SB, game, secs, each) { for (let s = 0; s < secs / SB.TICK; s++) { if (each && each(s) === false) return s * SB.TICK; SB.Game.step(game, SB.TICK); } return secs; } // Game.step runs the add-on systems itself (true stepping)
const isFood = (SB, o) => SB.KINDS[o.kind] && SB.KINDS[o.kind].noun === "food";
function clearFood(SB, game, x, z, r) { game.world.nodes.forEach(n => { if (n && Math.hypot(n.x - x, n.z - z) < r && SB.NODES[n.kind] && SB.NODES[n.kind].drops) n.dropT = 1e9; }); game.world.items.filter(o => isFood(SB, o) && Math.hypot(o.x - x, o.z - z) < r).forEach(o => { if (SB.World.remove) SB.World.remove(game.world, o); else o.x += 5000; }); }
// a plain grown smol with no fins, put on a spot, awake, with nothing on its mind
function put(SB, game, x, z, o) {
  const c = SB.Game.spawnSmol(game, { x: x, z: z, age: 700 }); o = o || {};
  c.tier = o.tier != null ? o.tier : 3; c.look = c.look || {}; c.look.fins = !!o.fins; c.wade = 0; c.lifespan = 1e7;
  c.chem.health = 1; c.chem.hunger = o.hunger != null ? o.hunger : 0.3; c.chem.sleepy = 0; c.chem.tired = 0;
  return c;
}

console.log("1. let out to eat, it stays out until it is fed");
seeded(4501, () => {
  const { SB, game, W, w } = island(101), C = SB.Creature;
  const hm = SB.Society.home(game, 0);
  check("the numbers: let out over 0.85, held again at 0.5", C.STARVING === 0.85 && C.LET_OUT_FED === 0.5);
  // open ground by home: a spot 18 paces off with a plain straight walk to it, for a row of berries
  let spot = null;
  for (let a = 0; a < 6.28 && !spot; a += 0.3) { const x = hm.x + Math.sin(a) * 18, z = hm.z + Math.cos(a) * 18; let ok = true; for (let t = 0; t <= 1 && ok; t += 0.05) ok = W.walkable(w, hm.x + (x - hm.x) * t, hm.z + (z - hm.z) * t, false); if (ok) spot = { x, z }; }
  check("there is open ground by home", !!spot);
  if (!spot) return;
  clearFood(SB, game, hm.x, hm.z, 60);
  // the hide answer is on for everyone, and set again every second as a grump standing near home sets it
  const me = put(SB, game, hm.x + 1, hm.z + 1, { hunger: 0.3 });
  const hold = () => { me.shelterT = Math.max(me.shelterT || 0, 100); };
  hold(); step(SB, game, 3, hold);
  check("fed, it shelters at home", SB.dist(me.x, me.z, hm.x, hm.z) < 5 && !me.letOut);
  // five berries in a row out at the spot: each takes some hunger off, none takes all of it
  for (let i = 0; i < 5; i++) W.add(w, game, "berry", spot.x + (i - 2) * 0.8, spot.z, {});
  me.chem.hunger = 0.92;
  let meals = 0, turnedHome = 0, hungerAtTurn = [], wasOut = false, fedAt = -1;
  SB.bus.on("eat", d => { if (d && d.c === me) meals++; });
  // "turned home": it is held (the shelter's own idle, or the walk home) while its hunger is still over 0.5
  const heldNow = () => !!me.action && me.action.verb === SB.V.wander && me.action.called && SB.dist(me.action.tx, me.action.tz, hm.x, hm.z) < 4; // the shelter's walk home
  const t0 = game.time;
  step(SB, game, 150, () => {
    hold();
    // judged by where it is and how hungry, not by the 4.50 flag, so the check means the same on the old rule
    if (me.chem.hunger > C.STARVING && SB.dist(me.x, me.z, hm.x, hm.z) > 4) wasOut = true;
    if (wasOut && me.chem.hunger <= 0.5 && fedAt < 0) fedAt = game.time - t0;
    if (wasOut && fedAt < 0 && me.chem.hunger > 0.5 && me.chem.hunger <= 0.85 && heldNow() && !(me._held)) { me._held = true; turnedHome++; hungerAtTurn.push(me.chem.hunger.toFixed(2)); }
    if (!heldNow()) me._held = false;
    return me.alive && fedAt < 0; // stops once it is fed
  });
  check("starving, it was let out", wasOut && (fedAt >= 0 || me.letOut));
  check("it ate more than one thing before it went home", meals >= 2, meals + " meals");
  check("it was not sent home while its hunger was still over 0.5", turnedHome === 0, turnedHome + " times, at " + hungerAtTurn.join(" "));
  step(SB, game, 1, hold); // its next think
  check("once fed (hunger 0.5 or under), the let-out ends", fedAt >= 0 && me.chem.hunger <= C.LET_OUT_FED && !me.letOut, fedAt >= 0 ? "fed after " + Math.round(fedAt) + "s, hunger now " + me.chem.hunger.toFixed(2) : "never fed");
  // fed, it is held again: back home while it is not starving (hunger kept under the line for the walk)
  step(SB, game, 40, () => { hold(); me.chem.hunger = Math.min(me.chem.hunger, 0.6); });
  check("and goes back to shelter", SB.dist(me.x, me.z, hm.x, hm.z) < 6, SB.dist(me.x, me.z, hm.x, hm.z).toFixed(1) + " paces from home");
  check("it lived", me.alive && me.chem.health > 0.5);
  // the old rule's flicker in numbers: a smol just under 0.85 that was let out is not held
  me.letOut = true; me.chem.hunger = 0.8; me.shelterT = 100; me.action = null;
  C.think && C.think(me, game);
  check("let out at 0.80 (one bite in): the shelter does not hold it", me.letOut === true);
  // and the flag goes when the shelter does
  me.shelterT = 0; me.hideAt = null; me.chem.hunger = 0.7;
  step(SB, game, 1);
  check("no shelter and no hiding: nothing is left set", !me.letOut);
});

console.log("2. the friends upkeep visits a smol once a round");
seeded(4502, () => {
  const { SB, game, w } = island(101), F = SB.Friends;
  const hm = SB.Society.home(game, 0);
  const count = n => {
    const cs = []; for (let i = 0; i < n; i++) cs.push(put(SB, game, hm.x + i, hm.z + 1, { hunger: 0.2 }));
    const seen = {}, v0 = F.visit; F.visit = (g, c) => { seen[c.id] = (seen[c.id] || 0) + 1; return v0(g, c); };
    step(SB, game, 20, () => { cs.forEach(c => { c.chem.hunger = 0.2; }); });
    F.visit = v0;
    const most = Math.max.apply(null, cs.map(c => seen[c.id] || 0));
    cs.forEach(c => { c.alive = false; c.gone = true; }); game.creatures = game.creatures.filter(c => c.alive);
    return most;
  };
  const one = count(1);
  check("one smol alone: about one visit every 2 s (10 in 20 s), not six", one >= 9 && one <= 11, one + " visits");
  const three = count(3);
  check("three smols: each about once every 2 s", three >= 9 && three <= 11, three + " visits at most");
  // a greedy smol alone: its hunger over 20 s is the trait's 0.02 a visit, not six times that
  const me = put(SB, game, hm.x + 1, hm.z + 1, { hunger: 0.2 });
  F.grantTrait(game, me, false); me.fr.trait = "greedy";
  const h0 = me.chem.hunger; step(SB, game, 20, () => { if (me.action && me.action.verb === SB.V.eat) me.action = null; });
  check("a greedy smol alone gains under 0.4 hunger in 20 s (0.8 on 4.49)", me.chem.hunger - h0 < 0.4, (me.chem.hunger - h0).toFixed(2));
});

console.log("3. a death is named by what took the hearts");
seeded(4503, () => {
  const { SB, game, W, w } = island(101), C = SB.Creature;
  const hm = SB.Society.home(game, 0);
  const causes = {}; SB.bus.on("death", d => { if (d && d.c) causes[d.c.id] = d.cause; });
  if (SB.Powers) SB.Powers.catchFall = () => false; // nothing saves them: the check is the name
  // keep a smol starving and away from food: it cannot eat (its diet refuses every food), and it is not old
  const starver = (h, x) => { const c = put(SB, game, hm.x + x, hm.z + 8, { hunger: 1 }); c.chem.health = h; c.diet = {}; Object.keys(SB.KINDS).forEach(k => { if (SB.KINDS[k].noun === "food") c.diet[k] = 1; }); return c; };
  const keep = cs => () => { cs.forEach(c => { if (c.alive) { c.chem.hunger = 1; c.chem.sick = 0; c.chem.antigen = 0; c.chem.toxin = 0; c.chem.cold = 0; c.chem.pain = 0; } }); };
  {
    // Loa's kind: only starving took its hearts
    const a = starver(0.12, 0);
    step(SB, game, 60, keep([a]));
    check("only starving took the hearts: \"starved\"", !a.alive && causes[a.id] === "starved", causes[a.id] || "alive, hearts " + a.chem.health.toFixed(2));
  }
  {
    // Lumpoa's kind: five bites took most of the hearts, then starving took the rest
    const b = starver(1, 3), cs = [b];
    let bites = 0;
    step(SB, game, 140, s => { keep(cs)(); if (bites < 5 && s % Math.round(3 / SB.TICK) === 0 && s > 0) { b.chem.health = Math.max(0, b.chem.health - 0.14); bites++; } return b.alive; });
    const hk = C.harmOf(b);
    check("five bites, then starving: \"hurt\"", !b.alive && causes[b.id] === "hurt", (causes[b.id] || "alive") + " · blows " + (hk.blows || 0).toFixed(2) + ", starving " + (hk.starve || 0).toFixed(2));
  }
  {
    // the tally fades: bites long ago, then a long starving, is a starvation
    const d = starver(0.75, 6);
    d.harm = { blows: 0.25 }; d._hLast = d.chem.health;
    step(SB, game, 600, () => { keep([d])(); return d.alive; });
    check("an old wound and a long starving: \"starved\"", !d.alive && causes[d.id] === "starved", (causes[d.id] || "alive") + " · " + JSON.stringify(C.harmOf(d)));
  }
  {
    // with no tally (an old save, or hearts set by hand) the old rule still names it
    const e = starver(0.5, 9); e.harm = null; e._hLast = null;
    e.chem.health = 0;
    step(SB, game, 0.2, keep([e]));
    check("no tally: the old rule (hunger over 0.9 is \"starved\")", !e.alive && causes[e.id] === "starved", causes[e.id]);
  }
});

console.log("4. the wreck den");
seeded(4504, () => {
  const { SB, game, W, w } = island(101, ["town", "sites"]), T = SB.Town;
  const hm = SB.Society.home(game, 0);
  game.sites = game.sites || [];
  const at = (dx, dz) => ({ x: hm.x + dx, z: hm.z + dz });
  const a = at(30, 0), b = at(-30, 0);
  game.sites.push({ id: game.sites.length, kind: "pod", x: a.x, z: a.z, done: true, found: true });
  game.sites.push({ id: game.sites.length, kind: "pod", x: b.x, z: b.z, done: false, found: true });
  check("a camp by an opened pod: the wreck den", T.campName(game, a.x + 3, a.z) === "the wreck den", T.campName(game, a.x + 3, a.z));
  check("a camp by a pod still shut: the pod den", T.campName(game, b.x + 3, b.z) === "the pod den", T.campName(game, b.x + 3, b.z));
  game.sites[game.sites.length - 2].gone = true;
  check("a pod that is gone names nothing", T.campName(game, a.x + 3, a.z) == null || T.campName(game, a.x + 3, a.z) !== "the wreck den");
});

console.log("5. an old beast notice gets its words");
seeded(4505, () => {
  const { SB, game } = island(101), D = SB.Dark;
  const s = D.state(game);
  // as a 4.48 save has it: the notice's words written without the "first" line, and no mark that it was looked at
  s.posts.push({ key: "beast-packhound-900", kind: "beast", bid: "packhound", name: "a grump hound", x: 0, z: 0 });
  s.board.list.push({ id: 900, kind: "beast", ref: "beast-packhound-900", t: "drive off a grump hound", pay: 3, done: false });
  s.board.list.push({ id: 901, kind: "beast", ref: "beast-packhound-900", t: "drive off a grump hound", pay: 3, done: true });
  delete s.w450;
  const s2 = D.state(game), open = s2.board.list.find(e => e.id === 900), shut = s2.board.list.find(e => e.id === 901);
  check("an open notice gains \"(see its pack off first)\"", open.t === "drive off a grump hound (see its pack off first)", open.t);
  check("a done one is left as it was", shut.t === "drive off a grump hound", shut.t);
  D.state(game);
  check("and only once", open.t === "drive off a grump hound (see its pack off first)", open.t);
});

console.log("6. the same trait rate on any island");
seeded(4506, () => {
  const rate = n => {
    const { SB, game } = island(101), F = SB.Friends, hm = SB.Society.home(game, 0);
    const cs = []; for (let i = 0; i < n; i++) { const c = put(SB, game, hm.x + (i % 5), hm.z + Math.floor(i / 5), { hunger: 0.2 }); c.stage = 3; F.grantTrait(game, c, false); c.fr.trait = "greedy"; cs.push(c); }
    // only the upkeep runs (no chemistry, no eating), for two minutes
    for (let t = 0; t < 120; t += 0.5) { game.time += 0.5; F.tick(game, 0.5); }
    return cs.reduce((a, c) => a + (c.chem.hunger - 0.2), 0) / n / 120;
  };
  const r3 = rate(3), r20 = rate(20), want = 0.02 / (2 * 20 / 6);
  check("3 smols and 20 smols: the same hunger rate from the greedy trait, per smol", Math.abs(r3 - r20) < want * 0.25, (r3 * 60).toFixed(3) + " and " + (r20 * 60).toFixed(3) + " a minute");
  check("and it is the twenty-smol island's rate (0.02 a visit, a visit every 6.7 s)", Math.abs(r20 - want) < want * 0.25, (want * 60).toFixed(3) + " a minute wanted");
});

console.log("7. nothing hunts in the grove");
seeded(4507, () => {
  const { SB, game, W, w } = island(102, ["wilds"]), Mn = SB.Minds, D = SB.Dark, P = SB.Possess, hm = SB.Society.home(game, 0);
  const tree = W.addNode(w, game, "shroomtree", hm.x + 6, hm.z + 6, 1); tree.state = "ok";
  const me = put(SB, game, tree.x + 2, tree.z + 1, {});
  const said = []; const say0 = P.say; P.say = t => { said.push(String(t)); };
  P.enter(game, me, { free: true });
  const keep = () => { me.x = tree.x + 2; me.z = tree.z + 1; me.path = null; me.chem.hunger = 0.2; me.chem.tired = 0.95; };
  w.night = true; game.time = Math.floor(game.time / SB.DAY_LENGTH) * SB.DAY_LENGTH + SB.DAY_LENGTH * 0.95;
  check("the body stands among the glowshrooms", !!SB.Wilds.grove(game, me.x, me.z));
  const p = D.spawnBeast(game, "nightflyer", { x: tree.x + 9, z: tree.z + 1 }, { quiet: true });
  check("a sleep-eater is out, 7 paces off", !!p);
  let hp = me.chem.health = 1, bit = 0; SB.bus.on("scoutBite", d => { if (d && d.c === me) bit++; });
  step(SB, game, 40, () => { keep(); });
  check("forty seconds in the grove at night, tired: no hearts lost", me.chem.health > 0.98, me.chem.health.toFixed(2));
  const g = D.grumpOf(game, p.key);
  check("it did not take the body up", !(P.scout && P.scout() === g), g && g.scout ? "prey " + g.scout.who : "");
  // forced: a hunt already on the body, and the bite itself, in the grove
  if (g && g.scout) {
    g.scout.who = me.id; g.scout.hold = false; g.x = me.x + 1; g.z = me.z; g.px = g.x; g.pz = g.z;
    Mn._grove(game);
    check("a hunt on a body in the grove is dropped", g.scout.who !== me.id);
    check("and the body is told so, once", said.filter(t => /glowshrooms/.test(t)).length === 1, said.filter(t => /glowshrooms/.test(t)).join(" | "));
  }
  // a duel already on (the beast took the body up just outside, and the body steps in): thirty seconds, no hearts lost
  if (g && P.adoptScout) {
    g.scout.who = me.id; g.scout.hits = 0; g.scout.hold = false; P.adoptScout(g, { keep: true });
    g.x = me.x + 1.2; g.z = me.z; g.px = g.x; g.pz = g.z;
    me.chem.health = 1;
    step(SB, game, 30, () => { keep(); g.x = me.x + 1.2; g.z = me.z; }); // it is held a pace off the body the whole time
    check("a sleep-eater held a pace off a body in the grove for thirty seconds: no hearts lost", me.chem.health > 0.98, me.chem.health.toFixed(2));
  }
  // out of the grove the beast is a beast again
  me.chem.health = 1; me.x = hm.x - 20; me.z = hm.z - 10;
  check("a body out of any grove is not on safe ground", !SB.Wilds.grove(game, me.x, me.z));
  P.leave(); P.say = say0;
});

console.log("8. a short window with a mouse: nothing sits on anything else");
{
  const pj = js("povhud.js");
  const short = (pj.match(/"@media \(max-height:500px\)\{#pov:not\(\.phone\)[\s\S]*?\}\}",/) || [""])[0];
  check("there is a short-window block for mouse and keys", short.length > 100);
  check("the action card goes left of the crosshair, a little under its middle", /#pov:not\(\.phone\) \.prompt\{left:auto;right:calc\(50% \+ 50px\);top:calc\(50% - 4px\);transform:none/.test(short));
  check("the hearts and food rows shrink, and the hotbar with them", /#pov:not\(\.phone\) \.vrow i\{width:17px\}/.test(short) && /#pov:not\(\.phone\) \.slot\{width:38px;height:38px\}/.test(short));
  check("the mouse hint goes to the top left under the name card", /@media \(max-height:560px\)\{#pov:not\(\.phone\) \.lockhint\{left:8px;top:88px;bottom:auto;transform:none;white-space:normal;max-width:150px/.test(pj));
  check("the compass stops short of leave body on a window 701 to 900 wide", /@media \(min-width:701px\) and \(max-width:900px\)\{#pov:not\(\.phone\) \.compass\{width:min\(420px,calc\(100vw - 340px\)\)\}\}/.test(pj));
  // the sum at 740 by 360 (the heights are what a visible browser drew on Nov 18: the rows block 98 px with the shrink, a
  // two-line card 52 px and a three-line one 75; the hint 48 px): nothing meets
  const H = 360, W = 740, cardTop = H / 2 - 4, card3 = cardTop + 75, rowsTop = H - 10 - 98, hintBottom = 88 + 48;
  check("a three-line card ends at " + card3 + ", the rows begin at " + rowsTop, card3 < rowsTop);
  check("the hint ends at " + hintBottom + " down, above the card at " + cardTop + ", and 158 across, left of the name and the crosshair (" + (W / 2 - 40) + ")", hintBottom < cardTop && 8 + 150 < W / 2 - 40);
  check("the card ends " + (W / 2 - 50) + " px across, short of the crosshair at " + (W / 2 - 17), W / 2 - 50 < W / 2 - 17);
  check("the compass ends at " + (W / 2 + (W - 340) / 2) + ", leave body begins at " + (W - 8 - 155), W / 2 + (W - 340) / 2 < W - 8 - 155);
}

console.log(failed ? "\n" + failed + " FAILED" : "\nall passed");
process.exit(failed ? 1 : 0);
