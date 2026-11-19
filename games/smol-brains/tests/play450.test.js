// 4.50: the island traces and the proof pass, next.
//   1. let out to eat, a smol stays out until it is fed. Sheltering (a "hide" answer, the bell, a curfew) and hiding in
//      a hut let a starving smol out (4.37, 4.47), but held it again the moment its hunger dipped under the starving line
//      (0.85): one bite and it was sent home. Loa (island 101 on 4.49, a hide spell on, food across water) went home
//      through the water six times in six minutes and died five paces short of a berry
//      (smol-brains-handover/4.49-the-two-that-starved.txt). Now it stays out until its hunger is down to 0.5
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
  const heldNow = () => !!me.action && ((me.action.verb === SB.V.wander && me.action.called) || me.action.verb === SB.V.idle) && SB.dist(me.x, me.z, spot.x, spot.z) > 3;
  const t0 = game.time;
  step(SB, game, 150, () => {
    hold();
    if (me.letOut) wasOut = true;
    if (wasOut && !me.letOut && fedAt < 0) fedAt = game.time - t0;
    if (wasOut && me.letOut && me.chem.hunger > C.LET_OUT_FED && me.chem.hunger <= C.STARVING && heldNow() && !(me._held)) { me._held = true; turnedHome++; hungerAtTurn.push(me.chem.hunger.toFixed(2)); }
    if (!heldNow()) me._held = false;
    return me.alive;
  });
  check("starving, it was let out", wasOut);
  check("it ate more than one thing before it went home", meals >= 2, meals + " meals");
  check("it was not sent home while its hunger was still over 0.5", turnedHome === 0, turnedHome + " times, at " + hungerAtTurn.join(" "));
  check("once fed (hunger 0.5 or under), it is held at home again", fedAt >= 0 && me.chem.hunger <= C.STARVING && !me.letOut, fedAt >= 0 ? "fed after " + Math.round(fedAt) + "s, hunger now " + me.chem.hunger.toFixed(2) : "never fed");
  step(SB, game, 40, hold);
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

console.log(failed ? "\n" + failed + " FAILED" : "\nall passed");
process.exit(failed ? 1 : 0);
