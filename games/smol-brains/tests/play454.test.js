// 4.54 (cc-lead, Nov 19 2026).
//   1. little for longer: a smol is a teen from 250 s and grown from 450 s (they were 130 and 210), so players see kids
//      for twice as long. "Young" (4.52) now runs from 450 s to 1300 s. A smol that comes to the island already grown keeps
//      the years ahead of it that it had, and so do the grown smols of an older save and of an older smol code.
//   3. the wrecks are the opened crashed pods (proof pass row 228): the light-motes, the swapper and the broken helper asked
//      for a found wreck site, and every island's wreck sites are hidden, so none of them ever came. Built for 4.51 and held
//      back on a head count that turned out to be the measure (smol-brains-handover/4.53-population-measure-correction.txt)
// node games/smol-brains/tests/play454.test.js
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
// the whole game, as the page loads it; the storyteller asleep, no raid, no pod coming down, no strangers
function island(seed) {
  const ctx = load(), SB = ctx.SB;
  order.filter(n => EXTRA.indexOf(n) >= 0).forEach(n => { if (n === "bosses" && SB.Bosses) return; vm.runInContext(js(n + ".js"), ctx, { filename: n + ".js" }); });
  SB.Possess.headless = true;
  const game = SB.Game.newGame(seed); SB.Game.current = game; game.tutorial.done = true;
  SB.Game.hatch(game, game.world.items.find(o => o.data && o.data.pod));
  const me = SB.Game.smols(game)[0]; me.tier = 4; me.stage = 3; me.age = 1500;
  const DR = SB.Director.state(game); DR.active = null; DR.nextT = game.time + 1e7;
  try { SB.Dark._h.st(game).raid.truce = game.time + 1e7; } catch (e) {}
  game.podT = game.time + 1e7; game.strangerT = game.time + 1e7;
  return { SB, game, me, C: SB.Creature, P: SB.Possess };
}

console.log("1. little for longer");
seeded(4541, () => {
  const { SB, game, me, C } = island(4541);
  check("the stages: a kid from 60 s, a teen from 250, grown from 450, an elder from 2100", SB.STAGES.map(s => s.from).join(",") === "0,60,250,450,2100", SB.STAGES.map(s => s.from).join(","));
  check("grown came at 210 s before: the shift is 240 s", C.GROWN_WAS === 210 && C.GROWN_SHIFT === 240);
  const c = SB.Game.spawnSmol(game, { x: me.x + 2, z: me.z, age: 0 });
  const at = age => { c.age = age; SB.Game.step(game, SB.TICK); return c.stage + "/" + C.stageName(c); };
  const got = [30, 100, 240, 300, 440, 460, 1290, 1310].map(at);
  check("a baby, a kid to 250 s, a teen to 450, young to 1300, then an adult", got.join(" ") === "0/baby 1/kid 1/kid 2/teen 2/teen 3/young 3/young 3/adult", got.join(" "));
  check("a smol is a kid or a teen for 390 s (it was 150)", SB.STAGES[3].from - SB.STAGES[1].from === 390);
  check("the small look lasts as long: a teen at 440 s, full size at 460", (() => { c.age = 440; SB.Game.step(game, SB.TICK); const a = SB.STAGES[c.stage].scale; c.age = 460; SB.Game.step(game, SB.TICK); return a < 1 && SB.STAGES[c.stage].scale === 1; })());
  const notes = []; const n0 = SB.Game.note; SB.Game.note = (g, t) => { notes.push(String(t)); return n0(g, t); };
  c.age = 440; SB.Game.step(game, SB.TICK); notes.length = 0;
  c.age = 449.9; for (let i = 0; i < 6; i++) SB.Game.step(game, SB.TICK);
  c.age = 1299.9; for (let i = 0; i < 6; i++) SB.Game.step(game, SB.TICK);
  SB.Game.note = n0;
  const mine = notes.filter(t => t.indexOf(c.name + " is now") === 0);
  check("\"is now a young smol!\" at 450 s, \"is now an adult!\" at 1300 s", mine.length === 2 && / is now a young smol!$/.test(mine[0]) && / is now an adult!$/.test(mine[1]), mine.join(" | "));
  check("young is still over a day long from hatching, and the young stretch is 850 s", C.YOUNG_UNTIL === 1300 && C.YOUNG_UNTIL - SB.STAGES[3].from === 850);
  c.age = 300; SB.Game.step(game, SB.TICK);
  check("a teen counts as young for the hut and lessons, and is not grown", C.young(c) && !C.youngGrown(c) && c.stage === 2);

  // a smol that comes grown keeps its years
  const g = SB.Genome.forTier(game.rng, 1);
  const hatchling = SB.Game.spawnSmol(game, { genome: g, x: me.x + 3, z: me.z, age: 0 }), arrival = SB.Game.spawnSmol(game, { genome: g, x: me.x + 4, z: me.z, age: SB.STAGES[3].from + 20 });
  check("made grown, a smol has 240 s more on its lifespan than its twin from the egg", Math.abs(arrival.lifespan - hatchling.lifespan - 240) < 1e-6, (arrival.lifespan - hatchling.lifespan).toFixed(1));
  check("so the years ahead of an arrival are what they were (lifespan less 230 s)", Math.abs((arrival.lifespan - arrival.age) - (hatchling.lifespan - (C.GROWN_WAS + 20))) < 1e-6, (arrival.lifespan - arrival.age).toFixed(0));
  const teenIn = SB.Game.spawnSmol(game, { genome: g, x: me.x + 5, z: me.z, age: 300 });
  check("a smol made as a teen gets no more than a hatchling", Math.abs(teenIn.lifespan - hatchling.lifespan) < 1e-6);
  // a pod's survivors
  game.podT = 0; const pod = SB.Sites.crash(game); const out = pod ? SB.Sites.openPod(game, pod, me) : null;
  const surv = game.creatures.filter(o => o.species === "smol" && o.alive && SB.dist(o.x, o.z, pod.x, pod.z) < 3 && o !== me && o.age < SB.STAGES[3].from + 200 && o.age >= SB.STAGES[3].from);
  check("a pod's survivors step out grown", !!pod && surv.length >= 1 && surv.every(o => o.stage === 3), surv.length + " survivors");
  check("each with the years ahead of it that a survivor had before (over 2,000 s)", surv.every(o => o.lifespan - o.age > 2000 && o.lifespan - o.age > SB.BASE_LIFESPAN * 0.8 - 340), surv.map(o => Math.round(o.lifespan - o.age)).join(" "));
});

console.log("2. older saves and older codes");
seeded(4542, () => {
  const { SB, game, me, C } = island(4542);
  // a grown smol of 300 s, as a save made before 4.54 holds it
  const a = SB.Game.spawnSmol(game, { x: me.x + 2, z: me.z, age: 0 });
  const saved = JSON.parse(JSON.stringify(Object.assign({}, a, { brain: null, age: 300, stage: 3, lifespan: 2700, genome: SB.Genome.encode ? SB.Genome.encode(a.genome) : a.genome })));
  if (typeof saved.genome === "string") saved.genome = SB.Genome.decode(saved.genome);
  const back = C.revive(saved, game);
  check("a grown smol of 300 s in an older save is still grown when the island opens", back.stage === 3 && back.age === SB.STAGES[3].from, back.stage + " at " + back.age);
  check("with the 2,400 s ahead of it that it had", Math.abs((back.lifespan - back.age) - 2400) < 1e-6, (back.lifespan - back.age).toFixed(0));
  const again = C.revive(JSON.parse(JSON.stringify(Object.assign({}, back, { brain: null }))), game);
  check("and saved and opened again nothing moves", again.age === back.age && again.lifespan === back.lifespan);
  const teen = C.revive(Object.assign({}, saved, { age: 300, stage: 2, lifespan: 2700 }), game);
  check("a teen of a new save is left a teen", teen.stage === 2 && teen.age === 300 && teen.lifespan === 2700);
  // codes
  const S = SB.Save, grown = SB.Game.spawnSmol(game, { x: me.x + 3, z: me.z, age: 900, name: "Paavou" });
  const code = S.exportSmol(grown), p = JSON.parse(Buffer.from(code.replace(/^SMOL2:/, "").replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
  check("a code says what age grown came at when it was made", p.g === 450 && p.age === 450);
  check("a grown smol's code comes in grown", S.importSmol(code).age === 450);
  const mk = o => "SMOL2:" + Buffer.from(JSON.stringify(o), "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  const oldP = Object.assign({}, p); delete oldP.g; delete oldP.ck; delete oldP.sex; oldP.age = 210;
  check("a code from before 4.54 (grown at 210 s, no mark) comes in grown, not as a teen", S.importSmol(mk(oldP)).age === 450, S.importSmol(mk(oldP)).age);
  const oldKid = Object.assign({}, oldP, { age: 100 });
  check("an old code of a kid comes in a kid", S.importSmol(mk(oldKid)).age === 100);
  const young = SB.Game.spawnSmol(game, { x: me.x + 4, z: me.z, age: 300, name: "Boggo" });
  check("a new code of a teen comes in a teen", S.importSmol(S.exportSmol(young)).age === 300);
});

console.log("3. the wrecks are the opened pods");
seeded(4543, () => {
  const { SB, game, me, P } = island(4543);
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

console.log(failed ? "\n" + failed + " FAILED" : "\nall passed");
process.exit(failed ? 1 : 0);
