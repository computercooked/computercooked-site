// 4.56: the island's pace (pace.js). A new island opens its sixteen add-on bag pages a stage a day (or a quest chapter,
// whichever is sooner), says so once, and points at one thing to try with each; doing a thing early opens its stage.
// An island saved before 4.56 is not paced: everything stays open, as it was.
// node games/smol-brains/tests/pace.test.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const load = require("./_load.js"), seeded = load.seeded;
let failed = 0;
function check(name, ok, extra) { console.log((ok ? "  ok  " : "  FAIL ") + name + (extra != null && extra !== "" ? "  (" + extra + ")" : "")); if (!ok) failed++; }
const dir = path.join(__dirname, "..", "play", "js");
const html = fs.readFileSync(path.join(__dirname, "..", "play", "index.html"), "utf8");
const css = fs.readFileSync(path.join(__dirname, "..", "play", "style.css"), "utf8");
const js = f => fs.readFileSync(path.join(dir, f), "utf8");
const order = (html.match(/src="js\/([a-z0-9-]+)\.js"/g) || []).map(s => s.slice(8, -4));
const EXTRA = ["ext", "bosses", "body", "possess", "home", "loot", "friends", "town", "dark", "powers", "fight", "deep", "harvest", "animals", "qol", "wear", "shapes", "wardrobe3", "motion3", "world3", "helpers3", "arrivals3", "minds3"];
function island(seed) {
  const ctx = load(), SB = ctx.SB;
  order.filter(n => EXTRA.indexOf(n) >= 0).forEach(n => { if (n === "bosses" && SB.Bosses) return; vm.runInContext(js(n + ".js"), ctx, { filename: n + ".js" }); });
  if (SB.Possess) SB.Possess.headless = true;
  const game = SB.Game.newGame(seed); SB.Game.current = game; game.tutorial.done = true;
  SB.Game.hatch(game, game.world.items.find(o => o.data && o.data.pod));
  const sp = game.world.T.spawn; for (let i = 0; i < 2; i++) SB.Game.spawnSmol(game, { x: sp.x - 1 + i * 2, z: sp.z + 2, age: 560 });
  return { SB, game, ctx };
}
// 4.50: true stepping. SB.Game.step already runs SB.Ext.tick (the add-on systems), so calling it again ran them at twice
function paced(seed) {
  const r = island(seed);
  vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "src", "pace.js"), "utf8"), r.ctx, { filename: "pace.js" });
  return r;
}
const ids = (SB, game, c) => SB.Ext.shownTabs(game, c).map(t => t.id);
const day = (SB, game, d) => { game.time = d * SB.DAY_LENGTH + 5; game.world.dayIndex = d; SB.Ext.tick(game, 1.5); };

console.log("1. a new island opens its pages a day at a time");
seeded(4561, () => {
  const { SB, game } = paced(4561), P = SB.Pace, c = SB.Game.smols(game)[0];
  c.tier = 3;
  const before = ids(SB, game, c);
  check("pace.js loaded and the island is paced", !!P && P.on(game) && game.quests.pace.stage === 0);
  check("day 1: the core pages are there", ["book", "grow"].every(t => before.includes(t)), before.join(","));
  check("day 1: harvest, friends, fight, town, notices and the lantern wait", ["harvest", "friends", "fight", "town", "dark", "lantern"].every(t => !before.includes(t)));
  const opens = []; SB.bus.on("paceOpen", d => opens.push(d.id));
  day(SB, game, 1);
  check("day 2 opens harvest, and says so once", ids(SB, game, c).includes("harvest") && opens.join() === "harvest", opens.join());
  check("…and its thing to try is on the goals list", (() => { const g = []; SB.Ext.goals(game, t => g.push(t)); return g.some(t => /try it: catch a fish/.test(t)); })());
  game.quests.harvest = game.quests.harvest || {}; game.quests.harvest.fish = { minnow: { n: 1 } };
  const sp = game.sparks; SB.Ext.tick(game, 1.5);
  check("catching a fish pays the try-it sparks once", game.quests.pace.tried.harvest && game.sparks >= sp + SB.Pace.PAY, (game.sparks - sp).toFixed(1));
  SB.Ext.tick(game, 1.5);
  check("…and only once", game.sparks < sp + 2 * SB.Pace.PAY);
  day(SB, game, 5);
  check("by day 6 every page is open", ["harvest", "friends", "fight", "town", "dark", "lantern"].every(t => ids(SB, game, c).includes(t)) && opens.length === 5, opens.join(","));
});

console.log("2. the quest board can pull a stage forward");
seeded(4562, () => {
  const { SB, game } = paced(4562), c = SB.Game.smols(game)[0];
  c.tier = 3; SB.Pace.state(game); game.quests.ch = 3; SB.Ext.tick(game, 1.5);
  check("chapter 4 on day 1 opens up to fight", ids(SB, game, c).includes("fight") && !ids(SB, game, c).includes("town"), game.quests.pace.stage);
});

console.log("3. doing a thing early opens its stage");
seeded(4563, () => {
  const { SB, game } = paced(4563), c = SB.Game.smols(game)[0];
  c.tier = 3; SB.Pace.state(game);
  const opens = []; SB.bus.on("paceOpen", d => opens.push(d));
  SB.bus.emit("tamed", {});
  check("taming a critter on day 1 opens friends and animals", ids(SB, game, c).includes("animals") && ids(SB, game, c).includes("friends") && !ids(SB, game, c).includes("harvest"));
  check("…said as found, once", opens.length === 1 && opens[0].early === true);
  const sp = game.sparks; SB.Ext.tick(game, 1.5);
  check("…and it counts as its thing to try", game.quests.pace.tried.friends && game.sparks >= sp + SB.Pace.PAY);
  day(SB, game, 2);
  check("when day 3 comes it is not announced again", opens.filter(o => o.id === "friends").length === 1, opens.map(o => o.id).join(","));
});

console.log("4. an island saved before 4.56 keeps everything open");
seeded(4564, () => {
  const { SB, game } = paced(4564), c = SB.Game.smols(game)[0];
  c.tier = 3; game.time = 3 * SB.DAY_LENGTH; delete game.quests.pace;
  check("an island with no pace record, three days in, is not paced", !SB.Pace.on(game));
  check("…every page shows", ["harvest", "friends", "fight", "town", "dark", "lantern"].every(t => ids(SB, game, c).includes(t)));
  const g2 = paced(4565).game; g2.quests.ch = 2; delete g2.quests.pace;
  check("an island on quest chapter 3 is not paced either, whatever its clock", !paced(4565).SB.Pace.on(g2));
});

console.log("5. the pace survives a save");
seeded(4566, () => {
  const { SB, game } = paced(4566);
  SB.Pace.state(game); day(SB, game, 2); SB.bus.emit("deepDig", {});
  const back = SB.Save.revive(JSON.parse(JSON.stringify(SB.Save.snapshot(game))));
  const p = back.quests && back.quests.pace;
  check("stage, early opens and counters come back", p && p.on === true && p.stage === 2 && p.early[3] && p.n.deepDig === 1, JSON.stringify(p));
  check("a revived paced island is still paced", SB.Pace.on(back));
});

console.log("6. a broken system cannot take the bag down");
seeded(4567, () => {
  const { SB, game } = paced(4567), c = SB.Game.smols(game)[0];
  SB.Ext.tab({ id: "unknown-page", label: "?", show: () => true, html: () => "", wire: () => {} });
  check("a page pace.js does not know is never held back", ids(SB, game, c).includes("unknown-page"));
  SB.Pace.openAll(game);
  check("open everything turns the pace off", !SB.Pace.on(game) && ids(SB, game, c).includes("lantern"));
});

console.log("7. the dark comes in steps on a paced island");
seeded(4568, () => {
  const { SB, game } = paced(4568), D = SB.Dark;
  SB.Pace.state(game); day(SB, game, 1);
  check("day 2: no named grumps, no roaming beasts, no waves", D && !D.paced(game, 4) && !D.paced(game, 6) && D.roam(game, true) === null && D.autoWave(game, true) === null);
  day(SB, game, 3);
  check("day 4: named grumps and roaming beasts may come, waves wait", D.paced(game, 4) && !D.paced(game, 6));
  day(SB, game, 5);
  check("day 6: everything may come", D.paced(game, 6));
  const b = paced(4570); b.SB.Pace.state(b.game); day(b.SB, b.game, 4);
  const d5 = b.SB.Bosses.paced(b.game); day(b.SB, b.game, 5);
  check("…and the captains wake on day 6, not before", !d5 && b.SB.Bosses.paced(b.game));
  const old = paced(4569); old.game.time = 3 * old.SB.DAY_LENGTH; delete old.game.quests.pace;
  check("an island that is not paced is never held back", old.SB.Dark.paced(old.game, 6) && old.SB.Bosses.paced(old.game));
});

console.log("8. the storyteller deals in steps on a paced island");
seeded(4571, () => {
  const { SB, game } = paced(4571), DR = SB.Director, P = SB.Pace;
  P.state(game);
  const ok = id => DR.paceOk(game, DR[id]);
  const added = DR.DECK.filter(c => !c.core && c.w);
  check("the deck has the storyteller's own cards and cards other systems added", DR.DECK.some(c => c.core) && added.length > 0, added.length + " added");
  check("day 1: the storyteller's gentle cards may come; storms, sickness, raids and added cards wait", ok("feud") && ok("lost") && !ok("storm") && !ok("raid") && added.every(c => !DR.paceOk(game, c)));
  day(SB, game, 1);
  check("day 2: storms and sickness", ok("storm") && ok("sick") && !ok("raid"));
  day(SB, game, 2);
  check("day 3: raids", ok("raid") && added.every(c => !DR.paceOk(game, c)));
  day(SB, game, 3);
  check("day 4: everything the other systems added", added.every(c => DR.paceOk(game, c)));
  const old = paced(4572); old.game.time = 3 * old.SB.DAY_LENGTH; delete old.game.quests.pace;
  check("an island that is not paced is dealt as before", old.SB.Director.DECK.every(c => old.SB.Director.paceOk(old.game, c)));
});

console.log("9. trouble ramps in rather than piling up");
seeded(4573, () => {
  const { SB, game } = paced(4573), D = SB.Dark; SB.Pace.state(game);
  const caps = []; for (const d of [3, 4, 5]) { day(SB, game, d); caps.push(D.cap(game)); }
  check("beasts out at once: 1 on day 4, 2 on days 5 and 6", caps[0] === 1 && caps[1] === 2 && caps[2] === 2, caps.join(","));
  day(SB, game, 6); check("…the full count from day 7", D.cap(game) === D.cap0(game));
  const src = fs.readFileSync(path.join(__dirname, "..", "src", "director.js"), "utf8");
  check("the storyteller keeps a whole day between bad cards on days 1 to 3 of a paced island", /early \? SB\.DAY_LENGTH : 600/.test(src));
  const old = paced(4574); old.game.time = 3 * old.SB.DAY_LENGTH; delete old.game.quests.pace;
  check("an unpaced island keeps its full cap", old.SB.Dark.cap(old.game) === old.SB.Dark.cap0(old.game));
});

console.log("10. the top two tiers wait on the captains");
seeded(4575, () => {
  const { SB, game } = paced(4575), P = SB.Pace; P.state(game);
  const sp = game.world.T.spawn, mk = () => SB.Game.spawnSmol(game, { x: sp.x, z: sp.z + 3, age: 900, genome: SB.Genome.forTier(game.rng, 6) });
  const capped = []; SB.bus.on("tierCapped", e => capped.push(e.tier));
  const c0 = mk();
  check("no captain beaten: a smol with ascended genes is a builder at most", c0 && c0.tier === 4 && c0.tierGenes === 6, c0 && c0.tier + " / " + c0.tierGenes);
  const bs = SB.Bosses.state ? SB.Bosses.state(game) : game.quests.boss; const L = SB.Bosses.LIST;
  const beat = i => { const e = (game.quests.boss.list[L[i].id] = game.quests.boss.list[L[i].id] || {}); e.beaten = true; };
  beat(0);
  check("…and the story hears it held (tierCapped, tier 4)", capped[capped.length - 1] === 4);
  check("one captain beaten: thinkers", mk().tier === 5 && capped[capped.length - 1] === 5);
  beat(1);
  check("two beaten: the ascended", mk().tier === 6);
  const old = paced(4576); old.game.time = 3 * old.SB.DAY_LENGTH; delete old.game.quests.pace; old.SB.Game.current = old.game;
  const o = old.SB.Game.spawnSmol(old.game, { x: old.game.world.T.spawn.x, z: old.game.world.T.spawn.z + 3, age: 900, genome: old.SB.Genome.forTier(old.game.rng, 6) });
  check("an unpaced island is never capped", o.tier === 6);
  void bs;
});

console.log(failed ? "\n" + failed + " failed" : "\nall passed");
process.exit(failed ? 1 : 0);
