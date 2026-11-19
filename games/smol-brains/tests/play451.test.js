// 4.51: what the proof pass of rows 191-240 turned up (smol-brains-handover/PROOF-PASS.md).
//   1. "a" or "an": "Stazle is a apprentice teacher now" (row 200's sitting). SB.a picks the word, and every message that
//      put "a " before a name it looked up (ranks, callings, tiers, homes, machines, gems, furniture) uses it
//   2. two banners: harvest.js's loom banner shares the kind "banner" with the yard banner (town.js), and its words took over
//      the yard banner's button, so "change the banner" could not be had from the banner itself (row 198's sitting)
//   3. the kids' hut (row 193): of four kids sent there at dusk only one got there, and a kid is grown by morning (a kid is
//      150 s of play), so none woke less lonely. Now 90 s to walk, kept there through the night, and the morning counts
//      every smol it took in, grown or not
//   4. rounder and leaner (row 84): no smol ever got rounder (fed under 0.3 AND standing still to gain, any movement to
//      lose). A fed smol gains, a hungry one loses, and the step follows the time since its last turn
//   5. the trip-plate hears a grump that walks over it between two looks (it looked every 4 s at where grumps stood)
//   6. the wrecks are the opened crashed pods (row 228): the light-motes, the swapper and the broken helper asked for a
//      found wreck site, and every island's wreck sites are hidden, so none of them ever came
//   7. the sing-off is offered (row 223): friends.js always took the slot it wants ("ask NAME…"); with an instrument held
//      it gets the slot
// node games/smol-brains/tests/play451.test.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const load = require("./_load.js"), seeded = load.seeded;
let failed = 0;
function check(name, ok, extra) { console.log((ok ? "  ok  " : "  FAIL ") + name + (extra != null && extra !== "" ? "  (" + extra + ")" : "")); if (!ok) failed++; }
const dir = path.join(__dirname, "..", "play", "js");
const js = f => fs.readFileSync(path.join(dir, f), "utf8");
const html = fs.readFileSync(path.join(__dirname, "..", "play", "index.html"), "utf8");
const order = (html.match(/src="js\/([a-z0-9-]+)\.js"/g) || []).map(s => s.slice(8, -4));
const EXTRA = ["ext", "bosses", "body", "possess", "home", "loot", "friends", "town", "dark", "powers", "fight", "deep", "harvest", "animals", "qol", "wear", "shapes", "wardrobe3", "motion3", "world3", "helpers3", "arrivals3", "minds3"];
// the whole game, as the page loads it, with one grown smol and the body entered
function island(seed) {
  const ctx = load(), SB = ctx.SB;
  order.filter(n => EXTRA.indexOf(n) >= 0).forEach(n => { if (n === "bosses" && SB.Bosses) return; vm.runInContext(js(n + ".js"), ctx, { filename: n + ".js" }); });
  SB.Possess.headless = true;
  const game = SB.Game.newGame(seed); SB.Game.current = game; game.tutorial.done = true;
  SB.Game.hatch(game, game.world.items.find(o => o.data && o.data.pod));
  const me = SB.Game.smols(game)[0]; me.tier = 4; me.stage = 3;
  SB.Possess.enter(game, me);
  return { SB, game, me, P: SB.Possess };
}

console.log("1. a or an");
seeded(451, () => {
  const ctx = load(), SB = ctx.SB;
  const want = { apprentice: "an apprentice", ascended: "an ascended", "old grump": "an old grump", helper: "a helper", "tool-user": "a tool-user", unicorn: "a unicorn", "one-eyed grump": "a one-eyed grump", hut: "a hut", oven: "an oven", "": "a " };
  Object.keys(want).forEach(w => check("SB.a(\"" + w + "\") is \"" + want[w] + "\"", SB.a(w) === want[w], SB.a(w)));
  check("nothing given is not an error", SB.a(null) === "a " && SB.a(undefined) === "a ");
  // every tier's evolution line reads right
  check("the tier names: " + SB.TIERS.map(t => SB.a(t.name)).join(", "), SB.TIERS.every(t => /^an? /.test(SB.a(t.name)) && (/^[aeiou]/.test(t.name) ? /^an /.test(SB.a(t.name)) : /^a /.test(SB.a(t.name)))));
});
{
  const src = ["animals", "fight", "town", "ui", "harvest", "dark", "powers", "wardrobe3"].map(f => [f, js(f + ".js")]);
  const left = [];
  src.forEach(([f, t]) => { const m = t.match(/" is a " \+ (recLabel|b\.role|id|SK\[nx\]|T\.RANKS|t\.name)/g); if (m) left.push(f + ": " + m.join(", ")); });
  check("no message puts \"is a \" before a looked-up name", !left.length, left.join(" | "));
  check("the rank line uses it", /c\.name \+ " is " \+ SB\.a\(T\.RANKS\[r\]\[1\]\) \+ " " \+ job \+ " now "/.test(js("town.js")));
  check("the evolution card uses it", /" is " \+ SB\.a\(t\.name\) \+ "!"/.test(js("ui.js")));
  check("the furniture and machine lines use it", /SB\.a\(label\(id\)\)/.test(js("dark.js")) && /SB\.a\(m\.label\)/.test(js("harvest.js")) && /SB\.a\(def\.label\)/.test(js("wardrobe3.js")) && /SB\.a\(cf\.name\)/.test(js("town.js")));
}

console.log("2. the yard banner keeps its button");
seeded(4512, () => {
  const { SB, game, me, P } = island(4512);
  const lab = (b, which) => ((P.options(game, me, { type: "struct", id: b.id })[which || "use"]) || {}).label || "";
  const ban = SB.World.addStructure(game.world, game, "banner", me.x + 1.2, me.z, { done: true });
  check("the whole game is loaded (the loom's banner is a helper station)", !!(SB.Harvest && SB.Harvest.MACH && SB.Harvest.MACH.banner && SB.Harvest.MACH.banner.helper));
  check("a built banner offers \"change the banner\"", /change the banner/.test(lab(ban)), lab(ban));
  const was = ban.name;
  const r = SB.Town.rename(game, ban);
  check("and it changes the pattern", r.ok && ban.name && ban.name !== was, ban.name);
  check("it can still be taken down", /take the banner down/.test(lab(ban, "place")), lab(ban, "place"));
  SB.Surv.add(me, "dye_purple", 1);
  const slot = SB.Surv.inv(me).s.findIndex(s => s && s.k === "dye_purple"); if (SB.Surv.select) SB.Surv.select(me, slot); else me.hand = slot;
  check("holding a dye, the button paints it", /paint the banner/.test(lab(ban)), lab(ban));
  SB.Surv.inv(me).s.fill(null);
  // a loom-only helper station (no other system gives it a use) still shows its words
  const ws = SB.World.addStructure(game.world, game, "torchpost", me.x - 1.2, me.z, { done: true });
  check("a torch post (a helper station nothing else uses) still shows its own words, and can be taken down", lab(ws) === SB.Harvest.machText(ws) && /take the torch post down/.test(lab(ws, "place")), lab(ws) + " / " + lab(ws, "place"));
});

console.log("3. a night at the kids' hut");
seeded(4513, () => {
  const { SB, game, me, P } = island(4513);
  P.leave();
  const D = SB.DAY_LENGTH, W = SB.World, w = game.world;
  SB.Town.state(game);
  const hm = SB.Society.home(game, 0);
  let spot = null;
  for (let r = 6; r < 30 && !spot; r += 2) for (let a = 0; a < 12 && !spot; a++) { const x = hm.x + Math.sin(a) * r, z = hm.z + Math.cos(a) * r; if (W.walkable(w, x, z) && W.depthAt(w, x, z) < 0.05) spot = { x, z }; }
  const hut = W.addStructure(w, game, "dorm", spot.x, spot.z, { done: true });
  // four kids, 14 to 22 paces off on dry ground, at the start of their kid days
  const kids = [];
  for (let a = 0; a < 40 && kids.length < 4; a++) { const r = 14 + (a % 4) * 2.6, x = hut.x + Math.sin(a * 1.7) * r, z = hut.z + Math.cos(a * 1.7) * r; if (W.walkable(w, x, z) && W.depthAt(w, x, z) < 0.05 && (!W.pathTo || true)) { const k = SB.Game.spawnSmol(game, { x, z, age: 70 }); if (k) kids.push(k); } }
  check("four kids out by the hut", kids.length === 4 && kids.every(k => k.stage === 1), kids.map(k => k.stage).join(","));
  // a little before dusk; then the island runs as the game does until the next dawn
  game.time = Math.floor(game.time / D) * D + 0.80 * D; w.time = game.time;
  const near = kids.map(() => 0), within = kids.map(() => 0), reached = kids.map(() => false); let nights = 0, dawned = false, lonelySet = false;
  SB.bus.on("dawn", () => { dawned = true; });
  for (let t = 0; t < 0.42 * D && !dawned; t += SB.TICK) {
    SB.Game.step(game, SB.TICK);
    if (w.night) { nights++; kids.forEach((k, i) => { const d = SB.dist(k.x, k.z, hut.x, hut.z); if (k.alive && d <= 4) { near[i]++; reached[i] = true; } if (k.alive && d < 12) within[i]++; }); }
    const tday = (game.time / D) % 1;
    if (!lonelySet && tday > 0.15 && tday < 0.18) { kids.forEach(k => { k.chem.lonely = 0.9; }); lonelySet = true; }
  }
  const frac = within.map(n => n / Math.max(1, nights)), at = near.map(n => n / Math.max(1, nights));
  check("it got dark and came light", nights > 0 && dawned, nights + " ticks of night");
  check("every kid got to the hut", reached.every(Boolean), reached.join(" "));
  const mean = frac.reduce((a, b) => a + b, 0) / frac.length; // 0.38 on 4.50 (the same island and kids)
  check("together they spent most of the night by it (within 12 paces, where the morning counts; a meal takes a kid away)", mean > 0.65 && frac.every(f => f > 0.35), "mean " + mean.toFixed(2) + ": " + frac.map(f => f.toFixed(2)).join(" ") + "; at the door " + at.map(f => f.toFixed(2)).join(" "));
  const by = kids.map(k => SB.dist(k.x, k.z, hut.x, hut.z) < 12), fed = kids.map(k => k.chem.hunger <= 0.6);
  const where = kids.map((k, i) => SB.dist(k.x, k.z, hut.x, hut.z).toFixed(1) + (fed[i] ? "" : " (hungry " + k.chem.hunger.toFixed(2) + ")")).join(", ");
  check("at dawn every kid not off eating is by it, two or more of the four (a hungry kid eats first; none on 4.50)", kids.every((k, i) => by[i] || !fed[i]) && by.filter(Boolean).length >= 2, where);
  check("they grew up overnight, as kids do", kids.every(k => k.stage >= 3), kids.map(k => k.stage).join(","));
  check("every one by it woke less lonely (0.9 the hour before dawn)", kids.every((k, i) => !by[i] || k.chem.lonely < 0.65), kids.map(k => k.chem.lonely.toFixed(2)).join(" "));
  check("a sleepover was counted", (hut.data.sleepovers || 0) >= 1, hut.data.sleepovers);
  check("the marks are gone with the night", kids.every(k => !k.dormBed));
});

console.log("4. rounder and leaner");
seeded(77, () => {
  const { SB, game, me, P } = island(77);
  P.leave();
  const X = SB.Wardrobe3 || SB.Ward3 || Object.keys(SB).map(k => SB[k]).find(o => o && typeof o.visit === "function" && o.FIT_FED != null);
  check("the wardrobe's rule is there", !!X && X.FIT_FED === 0.45);
  const c = SB.Game.spawnSmol(game, { x: me.x + 2, z: me.z, age: 700 });
  const turn = (hunger, busy, el, n) => { c.fit = 0; c.chem.hunger = hunger; c.moving = busy; c.plan = null; c.action = null; for (let i = 0; i < n; i++) X.visit(game, c, el); return c.fit || 0; };
  const a = turn(0.2, false, 30, 6), b = turn(0.4, true, 30, 6), d = turn(0.55, true, 30, 6), e = turn(0.55, false, 30, 6), h = turn(0.8, false, 30, 6);
  check("fed and idle gains (0.05 a turn)", Math.abs(a - 0.3) < 0.011, a);
  check("fed and busy still gains, slower (it was a loss)", Math.abs(b - 0.12) < 0.011, b);
  check("busy and neither fed nor hungry loses a little", Math.abs(d + 0.12) < 0.011, d);
  check("idle and neither: no change", e === 0, e);
  check("hungry loses", Math.abs(h + 0.36) < 0.011, h);
  const one = turn(0.2, false, 60, 3), two = turn(0.2, false, 15, 12);
  check("the same over the same time, however often its turn comes (3 turns of 60 s, 12 of 15 s, 6 of 30 s)", Math.abs(one - a) < 0.011 && Math.abs(two - a) < 0.011, one + " " + two + " " + a);
  c.alive = false; c.gone = true;
  // the island itself, one day with nobody playing: some smols are rounder (none on 4.50: all 13 at the lean end)
  for (let s = 0; s < SB.DAY_LENGTH / SB.TICK; s++) SB.Game.step(game, SB.TICK);
  const f = game.creatures.filter(o => o.species === "smol" && o.alive && o.stage >= 3).map(o => o.fit || 0);
  // (4.50, the same island: none rounder, all 13 at -0.58 or under, mean -0.9. Which smols are fed is the day's luck)
  const meanFit = f.reduce((a, b) => a + b, 0) / Math.max(1, f.length);
  check("after a day the island has a rounder smol and is not all lean", f.some(v => v >= 0.5) && meanFit > -0.3 && f.filter(v => v <= -0.5).length < f.length / 2, f.filter(v => v >= 0.5).length + " of " + f.length + " rounder, " + f.filter(v => v <= -0.5).length + " leaner, mean " + meanFit.toFixed(2));
});

console.log("5. the trip-plate");
seeded(4515, () => {
  const { SB, game, me, P } = island(4515);
  P.leave();
  const T = SB.Town; T.state(game);
  const plate = SB.World.addStructure(game.world, game, "plate", me.x + 30, me.z + 30, { done: true });
  let alarms = 0; SB.bus.on("townAlarm", () => alarms++);
  const g = SB.Game.spawnGrump(game, plate.x - 6, plate.z);
  const look = () => { game.time += 61; const a = alarms; T.slow(game, 4); return alarms - a; }; // 61 s on: the alarm's own rest is 60
  check("a grump six paces off: quiet", look() === 0);
  g.x = plate.x + 6; g.z = plate.z;
  check("it walked over the plate between two looks (six paces one side, then six the other): the plate clacks", look() === 1);
  g.x = plate.x + 6; g.z = plate.z + 8;
  check("walking on, six paces off and away: quiet", look() === 0);
  g.x = plate.x - 6; g.z = plate.z + 8;
  check("walking past eight paces to the side: quiet", look() === 0);
  g.x = plate.x - 40; g.z = plate.z; look();
  g.x = plate.x + 40; g.z = plate.z;
  check("a grump that was moved 80 paces in one go did not walk over it", look() === 0);
  g.x = plate.x + 1; g.z = plate.z;
  check("a grump standing on it clacks it, as before", look() === 1);
});

console.log("6. the wrecks are the opened pods");
seeded(4516, () => {
  const { SB, game, me, P } = island(4516);
  const S = SB.Sites, H3 = SB.Helpers3, Surv = SB.Surv, nest = game.world.T.nest;
  const tick = sec => { for (let t = 0; t < sec; t += 0.25) { game.time += 0.25; H3.tick(game, 0.25); } };
  const motesAt = q => game.world.items.filter(o => o.kind === "wisp" && !o.gone && o.data && o.data.wisp === q.id);
  check("a new island shows no wreck", S.wrecks(game).length === 0 && game.sites.filter(q => q.kind === "wreck").every(q => q.gone));
  const pods = []; for (let i = 0; i < 6; i++) { game.podT = 0; const p = S.crash(game); if (p) pods.push(p); }
  check("six pods came down", pods.length === 6, pods.length);
  tick(3);
  check("a pod still shut is not a wreck: no motes", S.wrecks(game).length === 0 && !game.world.items.some(o => o.kind === "wisp"));
  pods.slice(0, 5).forEach(p => S.openPod(game, p, me));
  tick(3);
  check("the first four opened pods are the island's wrecks", S.wrecks(game).length === 4 && S.wrecks(game).every((q, i) => q === pods[i]));
  check("three light-motes at each of the four, none at the fifth", pods.slice(0, 4).every(p => motesAt(p).length === 3 && motesAt(p).every(o => SB.dist(o.x, o.z, p.x, p.z) < 4)) && motesAt(pods[4]).length === 0, pods.map(p => motesAt(p).length).join(" "));
  const sw = game.world.structures.filter(b => b.kind === "swapper"), bots = game.world.structures.filter(b => b.kind === "brokenbot");
  check("a swapper or a broken helper stands at each", sw.length + bots.length === 4 && sw.concat(bots).every(b => pods.slice(0, 4).some(p => SB.dist(b.x, b.z, p.x, p.z) < 6)), sw.length + " swappers, " + bots.length + " helpers");
  // an offering, in a body, by the game's own button
  const m = motesAt(pods[0])[0]; me.x = m.x + 1; me.z = m.z; me.px = me.x; me.pz = me.z;
  Surv.inv(me).s.fill(null); Surv.add(me, "apple", 1); Surv.select(me, Surv.inv(me).s.findIndex(x => x && x.k === "apple"));
  const o = P.options(game, me, { type: "item", id: m.id });
  check("holding food, a mote offers \"offer\"", /offer/.test((o.place || {}).label || ""), (o.place || {}).label);
  let gift = 0; SB.bus.on("wispGift", () => gift++);
  check("the offering is taken", H3.offer(game, me, m).ok && Surv.count(me, "apple", true) === 0);
  tick(1);
  check("the mote carries it to the nest", SB.dist(m.x, m.z, nest.x, nest.z) < 3, SB.dist(m.x, m.z, nest.x, nest.z).toFixed(1));
  game.time += SB.DAY_LENGTH; SB.bus.emit("dawn", {});
  check("and at dawn a gift lies by the nest", gift === 1);
});

console.log("7. a sing-off");
seeded(4517, () => {
  const { SB, game, me, P } = island(4517);
  const Surv = SB.Surv, pal = SB.Game.spawnSmol(game, { x: me.x + 1.5, z: me.z, age: 700 });
  const opts = () => P.options(game, me, { type: "creature", id: pal.id }), lab = k => ((opts()[k] || {}).label || "");
  Surv.inv(me).s.fill(null);
  check("empty-handed, looking at a smol: ask it", /^ask /.test(lab("pick")), lab("pick"));
  Surv.add(me, "drum", 1); Surv.select(me, Surv.inv(me).s.findIndex(x => x && x.k === "drum"));
  check("holding a drum: a sing-off", /sing-off with/.test(lab("pick")), ["use", "place", "pick"].map(lab).join(" | "));
  pal.chem.bored = 0.8; me.chem.bored = 0.8;
  const went = opts().pick.go();
  check("pressing it holds the sing-off: both are less bored", went === true && pal.chem.bored < 0.6 && me.chem.bored < 0.6, went + ", " + pal.chem.bored.toFixed(2) + " and " + me.chem.bored.toFixed(2));
  Surv.inv(me).s.fill(null); Surv.add(me, "flute", 1); Surv.select(me, Surv.inv(me).s.findIndex(x => x && x.k === "flute"));
  check("a flute too", /sing-off with/.test(lab("pick")), lab("pick"));
  Surv.inv(me).s.fill(null); Surv.add(me, "apple", 1); Surv.select(me, Surv.inv(me).s.findIndex(x => x && x.k === "apple"));
  check("holding anything else: ask it, as before", /^ask /.test(lab("pick")), lab("pick"));
});

console.log(failed ? "\n" + failed + " FAILED" : "\nall passed");
process.exit(failed ? 1 : 0);
