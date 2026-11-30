// 4.55: food right in front of a starving smol. Every starvation from 4.50 to 4.54 died the same way: a smol walking
// among food a few paces off that it had marked "gave up on it", or that another smol had claimed. Past C.GRAB_HUNGER a
// smol takes any free food within C.GRAB_R paces, marks or claims or not, one try per food per C.GRAB_RETRY seconds (so
// food it truly cannot reach still leads on to wading), and on its way to a far food it takes a nearer one first.
// node games/smol-brains/tests/play455.test.js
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
  return { SB, game };
}
// 4.50: true stepping. SB.Game.step already runs SB.Ext.tick (the add-on systems), so calling it again ran them at twice
function run(SB, game, secs) { for (let s = 0; s < secs / SB.TICK; s++) SB.Game.step(game, SB.TICK); }
function clearFood(SB, game, x, z, r) {
  game.world.items.filter(o => o.noun === "food" && Math.hypot(o.x - x, o.z - z) < r).forEach(o => SB.World.remove ? SB.World.remove(game.world, o) : (game.world.items.splice(game.world.items.indexOf(o), 1)));
}
function ground(SB, game, a, dx) { // a walkable spot dx paces east of a (or the nearest one tried)
  for (let k = 0; k < 12; k++) { const x = a.x + dx, z = a.z + k * 0.3; if (SB.World.walkable(game.world, x, z, false)) return { x, z }; }
  return { x: a.x + dx, z: a.z };
}

console.log("1. a starving smol takes food at its feet, marks or not");
seeded(4551, () => {
  const { SB, game } = island(4551), C = SB.Creature, a = SB.Game.smols(game)[0], other = SB.Game.smols(game)[1];
  clearFood(SB, game, a.x, a.z, 30);
  const p = ground(SB, game, a, 1.5), apple = SB.World.add(game.world, game, "apple", p.x, p.z, {});
  const grid = () => SB.World.tick(game.world, 0, game); // the item grid is rebuilt each world tick
  grid();
  check("constants are in place", C.GRAB_HUNGER === 0.9 && C.GRAB_R === 2.5 && C.GRAB_RETRY === 20 && typeof C.grabFood === "function");
  a.chem.hunger = 0.5;
  check("a fed smol does not grab", C.grabFood(a, game) === null);
  a.chem.hunger = 0.95;
  a.unreach = a.unreach || {}; a.unreach[apple.id] = game.time + 40;
  apple.starveFor = { id: other.id, t: game.time };
  check("a starving smol grabs food it gave up on and another smol claimed", C.grabFood(a, game) === apple);
  apple.data = apple.data || {}; apple.data.forbid = true;
  check("…but not food that is forbidden", C.grabFood(a, game) === null);
  apple.data.forbid = false; apple.data.rotten = true;
  check("…nor rotten food", C.grabFood(a, game) === null);
  apple.data.rotten = false;
  a.grabTried = { [apple.id]: game.time };
  check("one try per food per 20 s", C.grabFood(a, game) === null);
  game.time += 21;
  check("…and after 20 s it may try again", C.grabFood(a, game) === apple);
  a.grabTried = {};
  apple.x = a.x + 4; apple.z = a.z; grid();
  check("food beyond 2.5 paces is left to the ordinary search", C.grabFood(a, game) === null || C.grabFood(a, game) !== apple);
  a._pov = true; apple.x = p.x; apple.z = p.z; grid();
  check("the smol you are inside is never steered", C.grabFood(a, game) === null);
  a._pov = false;
});

console.log("2. a starving smol eats the food in front of it");
seeded(4552, () => {
  const { SB, game } = island(4552), a = SB.Game.smols(game)[0], other = SB.Game.smols(game)[1];
  clearFood(SB, game, a.x, a.z, 30);
  const p = ground(SB, game, a, 1.5), apple = SB.World.add(game.world, game, "apple", p.x, p.z, {});
  a.unreach = a.unreach || {}; a.unreach[apple.id] = game.time + 40;
  apple.starveFor = { id: other.id, t: game.time };
  a.chem.hunger = 0.96; a.plan = null; a.action = null;
  const h0 = a.chem.hunger;
  run(SB, game, 30);
  const gone = !game.world.items.includes(apple) || apple.heldBy != null;
  check("within 30 s the marked, claimed apple is eaten or in a paw, and hunger fell", gone && a.chem.hunger < h0, "hunger " + a.chem.hunger.toFixed(2) + (gone ? ", apple gone" : ", apple still there"));
});

console.log("3. on its way to far food, a nearer one comes first");
seeded(4553, () => {
  const { SB, game } = island(4553), C = SB.Creature, V = SB.V, a = SB.Game.smols(game)[0];
  clearFood(SB, game, a.x, a.z, 40);
  const far = SB.World.add(game.world, game, "apple", a.x + 15, a.z, {});
  const p = ground(SB, game, a, 1.8), near = SB.World.add(game.world, game, "apple", p.x, p.z, {});
  a.unreach = a.unreach || {}; a.unreach[near.id] = game.time + 40;
  a.chem.hunger = 0.96; a.plan = null;
  a.action = { verb: V.eat, phase: "go", t: 0, target: { type: "item", id: far.id } };
  for (let i = 0; i < 4 / SB.TICK && a.action && !a.action.grabbed; i++) SB.Game.step(game, SB.TICK);
  const t = a.action && a.action.target;
  check("the walk switched to the apple a step away", !!a.action && a.action.grabbed === true && t && t.id === near.id, a.action ? (a.action.verb + " " + (t && t.id) + " near " + near.id) : "no action");
  void C;
});

console.log("4. the fix is in both copies");
check("src and play/js both carry grabFood", /function grabFood/.test(fs.readFileSync(path.join(__dirname, "..", "src", "creature.js"), "utf8")) && /function grabFood/.test(js("creature.js")));

console.log(failed ? "\n" + failed + " failed" : "\nall passed");
process.exit(failed ? 1 : 0);
