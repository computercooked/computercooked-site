// 4.52: young (cc-lead, Nov 19 2026). A smol is a kid for about 150 s of play, too short to see a night at the kids' hut or
// a lesson, and a longer childhood on the same lifespan costs the island its eggs
// (smol-brains-handover/4.52-childhood-numbers.txt). So the stages stay, and a grown smol under 1300 s is "young": it works,
// pairs and lays as any grown smol, and it still counts for the kids' hut, lessons and the growing-up card.
//   1. the rule and the words: young from 210 s to 1300 s, "young" where a player reads it, the stages as they were
//   2. hatched at dawn, a smol is still young at dusk and gets the hut (and so at any hour: a day is 1200 s)
//   3. lessons take the young
//   4. a young smol's page never says "kid" or "child" of it
// node games/smol-brains/tests/play452.test.js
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
// the whole game, as the page loads it; the storyteller asleep, no raid, no pod coming down, no strangers (each calls smols
// away from anywhere, or fills the island with smols the check did not put there)
// "empty": no pod hatched, nobody on the island but who the check puts there
function island(seed, empty) {
  const ctx = load(), SB = ctx.SB;
  order.filter(n => EXTRA.indexOf(n) >= 0).forEach(n => { if (n === "bosses" && SB.Bosses) return; vm.runInContext(js(n + ".js"), ctx, { filename: n + ".js" }); });
  SB.Possess.headless = true;
  const game = SB.Game.newGame(seed); SB.Game.current = game; game.tutorial.done = true;
  let me = null;
  if (!empty) { SB.Game.hatch(game, game.world.items.find(o => o.data && o.data.pod)); me = SB.Game.smols(game)[0]; me.tier = 4; me.stage = 3; }
  const DR = SB.Director.state(game); DR.active = null; DR.nextT = game.time + 1e7;
  try { SB.Dark._h.st(game).raid.truce = game.time + 1e7; } catch (e) {}
  game.podT = game.time + 1e7; game.strangerT = game.time + 1e7; // and no strangers walking in (they settle and have kids of their own)
  return { SB, game, me, P: SB.Possess, C: SB.Creature };
}
const dry = (SB, game, x, z) => SB.World.walkable(game.world, x, z) && SB.World.depthAt(game.world, x, z) < 0.05;

console.log("1. the rule and the words");
seeded(4521, () => {
  const { SB, game, me, C } = island(4521);
  check("young runs to 1300 s, over a day (1200 s)", C.YOUNG_UNTIL === 1300 && C.YOUNG_UNTIL > SB.DAY_LENGTH);
  check("the stages (4.54 moved teen to 250 s and grown to 450 s)", SB.STAGES.map(s => s.from).join(",") === "0,60,250,450,2100");
  const c = SB.Game.spawnSmol(game, { x: me.x + 2, z: me.z, age: 0 });
  const at = age => { c.age = age; SB.Game.step(game, SB.TICK); return [c.stage, C.young(c), C.youngGrown(c), C.stageName(c)].join("/"); };
  const got = [10, 70, 300, 455, 800, 1295].map(at);
  check("baby, kid, teen, then young from 450 s", got.join(" ") === "0/true/false/baby 1/true/false/kid 2/true/false/teen 3/true/true/young 3/true/true/young 3/true/true/young", got.join(" "));
  check("an adult from 1300 s", at(1301) === "3/false/false/adult" && at(2000) === "3/false/false/adult", at(1301));
  check("the small hatchling look ends when it is grown (450 s): a young smol is full size", (() => { c.age = 455; SB.Game.step(game, SB.TICK); const young = C.radius ? C.radius(c) : SB.STAGES[c.stage].scale; c.age = 1500; SB.Game.step(game, SB.TICK); const grown = C.radius ? C.radius(c) : SB.STAGES[c.stage].scale; return young === grown && SB.STAGES[3].scale === 1; })());
  // the notices
  const notes = []; const n0 = SB.Game.note; SB.Game.note = (g, t) => { notes.push(String(t)); return n0(g, t); };
  c.age = 440; SB.Game.step(game, SB.TICK); notes.length = 0; // a teen again, quietly
  c.age = 449.9; for (let i = 0; i < 6; i++) SB.Game.step(game, SB.TICK);
  c.age = 1299.9; for (let i = 0; i < 6; i++) SB.Game.step(game, SB.TICK);
  SB.Game.note = n0;
  const mine = notes.filter(t => t.indexOf(c.name + " is now") === 0);
  check("at 450 s: \"is now a young smol!\"; at 1300 s: \"is now an adult!\"", mine.length === 2 && / is now a young smol!$/.test(mine[0]) && / is now an adult!$/.test(mine[1]), mine.join(" | "));
  check("the stage line reads right for each: a kid, a teen, a young smol, an adult, an elder", [70, 300, 455, 1500, 2200].map(a => { c.age = a; SB.Game.step(game, SB.TICK); return C.stageLine(c); }).join(", ") === "a kid, a teen, a young smol, an adult, an elder");
  // it works, pairs and lays as any grown smol
  const a = SB.Game.spawnSmol(game, { x: me.x + 3, z: me.z, age: 600, sex: "f" }), b = SB.Game.spawnSmol(game, { x: me.x + 4, z: me.z, age: 600, sex: "m" });
  const A = SB.Game.spawnSmol(game, { x: me.x + 5, z: me.z, age: 1600, sex: "f" }), B = SB.Game.spawnSmol(game, { x: me.x + 6, z: me.z, age: 1600, sex: "m" });
  SB.Game.step(game, SB.TICK);
  check("two young smols may court as two adults may", a.stage === 3 && C.youngGrown(a) && SB.Social.eligible(game, a, b) === SB.Social.eligible(game, A, B), SB.Social.eligible(game, a, b) + " and " + SB.Social.eligible(game, A, B));
});

console.log("2. hatched at dawn, still young at dusk, and the hut takes it");
seeded(4522, () => {
  const { SB, game, C } = island(4522, true); // nobody else: the island's own kids and younger smols would take the four beds first
  const D = SB.DAY_LENGTH, W = SB.World, w = game.world, T = SB.Town; T.state(game);
  const hm = SB.Society.home(game, 0);
  let spot = null;
  for (let r = 6; r < 30 && !spot; r += 2) for (let a = 0; a < 12 && !spot; a++) { const x = hm.x + Math.sin(a) * r, z = hm.z + Math.cos(a) * r; if (dry(SB, game, x, z)) spot = { x, z }; }
  const hut = W.addStructure(w, game, "dorm", spot.x, spot.z, { done: true });
  // whatever hour a smol hatches, it is under 1300 s old at its first dusk
  const worst = Math.max.apply(null, Array.from({ length: 100 }, (_, i) => { const h = i / 100, toDusk = ((0.82 - h + 1) % 1) * D; return toDusk; }));
  check("the longest wait from hatching to the first dusk is " + Math.round(worst) + " s, under 1300", worst < C.YOUNG_UNTIL);
  // to dawn, then two hatch by the hut
  const stepTo = frac => { for (let s = 0; s < 2 * D / SB.TICK && Math.abs(((game.time / D) % 1) - frac) > 0.0006; s++) SB.Game.step(game, SB.TICK); };
  stepTo(0.18);
  const near = n => { for (let a = n; a < n + 40; a++) { const r = 5 + (a % 3) * 2, x = hut.x + Math.sin(a * 1.7) * r, z = hut.z + Math.cos(a * 1.7) * r; if (dry(SB, game, x, z)) return { x, z }; } return { x: hut.x + 3, z: hut.z }; };
  const p1 = near(0), p2 = near(7);
  const y1 = SB.Game.spawnSmol(game, { x: p1.x, z: p1.z, age: 0 }), y2 = SB.Game.spawnSmol(game, { x: p2.x, z: p2.z, age: 0 });
  const old = SB.Game.spawnSmol(game, { x: p1.x + 1, z: p1.z + 1, age: C.YOUNG_UNTIL + 300 });
  check("two hatch at dawn", ((game.time / D) % 1) > 0.17 && ((game.time / D) % 1) < 0.2 && y1.stage === 0 && y2.stage === 0, ((game.time / D) % 1).toFixed(3));
  // the day goes by: they are kept fed and near (a smol's day is its own; this is about the dusk)
  // anyone else (a newcomer, and on one run the three kids these two had by dusk: young smols pair and lay) is kept out of
  // the hut's reach, 45 paces off or more: kids and the youngest would rightly take the four beds first
  let far = null; for (let r = 50; r < 120 && !far; r += 5) for (let a = 0; a < 16 && !far; a++) { const x = hut.x + Math.sin(a) * r, z = hut.z + Math.cos(a) * r; if (W.inBounds(w, x, z) && dry(SB, game, x, z)) far = { x, z }; }
  let others = 0;
  const keep = () => {
    [y1, y2, old].forEach(c => { if (c.alive) { c.chem.hunger = Math.min(c.chem.hunger, 0.3); if (SB.dist(c.x, c.z, hut.x, hut.z) > 20) { c.x = p1.x; c.z = p1.z; c.px = c.x; c.pz = c.z; c.action = null; } } });
    game.creatures.forEach(c => { if (c.species === "smol" && c.alive && c !== y1 && c !== y2 && c !== old && SB.dist(c.x, c.z, hut.x, hut.z) < 45) { others++; c.x = far.x; c.z = far.z; c.px = c.x; c.pz = c.z; c.action = null; } });
  };
  for (let s = 0; s < 0.1 * D / SB.TICK && w.night; s++) SB.Game.step(game, SB.TICK); // the last of the night
  for (let s = 0; s < D / SB.TICK && !w.night; s++) { if (s % 20 === 0) keep(); SB.Game.step(game, SB.TICK); }
  check("at dusk each is " + Math.round(y1.age) + " s old: grown, and still young", w.night && y1.alive && y2.alive && y1.stage === 3 && y2.stage === 3 && C.youngGrown(y1) && C.youngGrown(y2) && y1.age < C.YOUNG_UNTIL, y1.stage + "/" + C.stageName(y1));
  check("the kids' hut took both in for the night", !!y1.dormBed && y1.dormBed.id === hut.id && !!y2.dormBed && y2.dormBed.id === hut.id);
  check("and not the adult standing with them", !old.dormBed);
  // the night, then dawn
  let dawned = false, lonelySet = false, by = 0, n = 0; SB.bus.on("dawn", () => { dawned = true; });
  let sleepovers = 0; SB.bus.on("townSleepover", d => { if (d && d.st === hut) sleepovers++; });
  for (let t = 0; t < 0.42 * D && !dawned; t += SB.TICK) {
    SB.Game.step(game, SB.TICK);
    [y1, y2].forEach(c => { c.chem.hunger = Math.min(c.chem.hunger, 0.5); n++; if (SB.dist(c.x, c.z, hut.x, hut.z) < 12) by++; });
    const tday = (game.time / D) % 1;
    if (!lonelySet && tday > 0.15 && tday < 0.18) { y1.chem.lonely = 0.9; y2.chem.lonely = 0.9; lonelySet = true; }
  }
  check("they spent most of the night by it", by / n > 0.6, (by / n).toFixed(2));
  check("and woke less lonely: a sleepover", dawned && y1.chem.lonely < 0.65 && y2.chem.lonely < 0.65 && sleepovers === 1, y1.chem.lonely.toFixed(2) + " " + y2.chem.lonely.toFixed(2) + ", " + sleepovers);
  // four beds
  const more = []; for (let i = 0; i < 6; i++) { const p = near(11 + i * 5); more.push(SB.Game.spawnSmol(game, { x: p.x, z: p.z, age: 500 + i * 100 })); }
  for (let s = 0; s < 3; s++) SB.Game.step(game, SB.TICK);
  game.creatures.forEach(c => { if (c.dormBed) c.dormBed = null; });
  SB.bus.emit("dusk", {});
  const marked = game.creatures.filter(c => c.dormBed && c.dormBed.id === hut.id);
  check("with eight young near, the hut takes four, the youngest", marked.length === T.DORM_BEDS && marked.every(c => C.youngGrown(c)) && Math.max.apply(null, marked.map(c => c.age)) <= Math.min.apply(null, game.creatures.filter(c => C.youngGrown(c) && !c.dormBed && c.alive && SB.dist(c.x, c.z, hut.x, hut.z) < 25).map(c => c.age).concat([1e9])), marked.length + " taken");
});

console.log("3. lessons take the young");
seeded(4523, () => {
  const { SB, game, me, C } = island(4523);
  const F = SB.Friends;
  SB.Possess.leave && SB.Possess.leave();
  me.age = 1800; me.tier = 4; me.title = "teacher";
  const kid = SB.Game.spawnSmol(game, { x: me.x + 2, z: me.z, age: 80 }), young = SB.Game.spawnSmol(game, { x: me.x + 3, z: me.z, age: 500 }), grown = SB.Game.spawnSmol(game, { x: me.x + 4, z: me.z, age: 1700 });
  [kid, young, grown].forEach(c => { c.tier = 3; }); SB.Game.step(game, SB.TICK);
  // nobody skips for play in this check
  [kid, young].forEach(c => { if (c.genome && c.genome.playfulness != null) c.genome.playfulness = 0.1; });
  const joined = []; SB.bus.on("teach", d => { if (d && d.student) joined.push(d.student); });
  const les0 = c => (c.fr && c.fr.les) || 0, k0 = les0(kid), y0 = les0(young), g0 = les0(grown);
  const r = F.kidCircle(game);
  check("the morning circle meets", !!r && r.went >= 1, r ? r.went + " went, " + r.skipped + " skipped" : "no circle");
  check("a kid and a young smol had the lesson, the adult did not", les0(kid) + (kid.fr && kid.fr.skip || 0) > k0 && les0(young) + (young.fr && young.fr.skip || 0) > y0 && les0(grown) === g0, [les0(kid), les0(young), les0(grown)].join(" "));
  check("the teacher is not its own pupil", r && r.teacher && les0(r.teacher) === ((r.teacher === young || r.teacher === kid) ? 1 : les0(r.teacher)));
  // in a young body
  const st = F.state ? F.state(game) : null;
  young.x = game.quests.friends && game.quests.friends.kc ? game.quests.friends.kc.x : young.x;
  const kc = (SB.Friends._st ? SB.Friends._st(game) : (game.quests.friends || {})).kc;
  if (kc) { young.x = kc.x; young.z = kc.z; grown.x = kc.x; grown.z = kc.z; if (young.fr) young.fr.ld2 = null; }
  const jy = F.joinLesson(game, young), jg = F.joinLesson(game, grown);
  check("a young body may join the lesson", jy.ok === true, jy.msg);
  check("an adult is turned away, and told the circle is for the young", jg.ok === false && /for the young/.test(jg.msg) && !/little ones|kid/.test(jg.msg), jg.msg);
  const t1 = F.tutor(game, me, young), t2 = F.tutor(game, me, grown);
  check("a wise one may teach a young smol, one to one", t1.ok === true, t1.msg);
  check("not an adult: \"a grown-up teaches, a young one learns\"", t2.ok === false && /a young one learns/.test(t2.msg), t2.msg);
});

console.log("4. what a player reads");
seeded(4524, () => {
  const { SB, game, me, P, C } = island(4524);
  const F = SB.Friends;
  me.age = 600; SB.Game.step(game, SB.TICK);
  check("the body is young", C.youngGrown(me) && C.stageName(me) === "young" && F.stageName(me) === "young");
  const text = h => String(h).replace(/<[^>]*>/g, " ").replace(/\s+/g, " ");
  F._page2 = "me";
  const page = text(F.lifeHtml(game, me, () => ""));
  check("its own page has the growing-up card", /growing up · grade/.test(page));
  check("and reads \"young\"", /\byoung\b/.test(page), page.slice(0, 160));
  const bad = (page.match(/[^.·]{0,30}\b(kid|kids|child|children)\b[^.·]{0,30}/gi) || []);
  check("it never says kid or child", bad.length === 0, bad.slice(0, 3).join(" | "));
  // a lesson on: the plan line for a young smol says "lesson", not "kid circle"
  me.title = null; const t = SB.Game.spawnSmol(game, { x: me.x + 2, z: me.z, age: 1800 }); t.tier = 4; t.title = "teacher"; SB.Game.step(game, SB.TICK);
  F.kidCircle(game);
  const pl = F.plan(game, me);
  check("its day reads \"at the morning lesson\"", /morning lesson/.test(pl.now) && !/kid/.test(pl.now + pl.next), pl.now + " / " + pl.next);
  const page2 = text(F.lifeHtml(game, me, () => ""));
  check("and it is offered \"join the lesson\"", /join the lesson/.test(page2));
  // the kids' hut says who it is for
  check("the kids' hut is for the little ones and the young", /little ones and the young/.test(SB.STRUCTS.dorm.desc) && !/no kid/.test(SB.STRUCTS.dorm.desc));
  // the same smol, grown: no card, no lesson
  me.age = 1500; SB.Game.step(game, SB.TICK);
  const page3 = text(F.lifeHtml(game, me, () => ""));
  check("an adult's page has neither", !/growing up · grade/.test(page3) && !/join the lesson/.test(page3) && C.stageName(me) === "adult");
});

console.log(failed ? "\n" + failed + " FAILED" : "\nall passed");
process.exit(failed ? 1 : 0);
