// 4.53: the leftovers at the foot of the proof pass (smol-brains-handover/PROOF-PASS.md, rows 191 to 240 "found on the way").
//   1. a smol's code carries its sex (a girl left one island and arrived on the next a boy)
//   2. the bag keeps its place when a button redraws it (the book jumped to the top after every shell game)
//   3. the prize grab's win line is still there after the page it redraws
//   4. a body part that is not whole never reads 100% (lungs at 99.5%)
//   5. the title screen's footer goes after the menu on a window the menu does not fit in (it lay over "settings")
//   6. second wind: a blow that leaves a quarter of the hearts sets it off (a hunting grump's bite stops there, so it never did)
//   7. a thing in the bag part of the pack: "hold it" puts it in a paw (not a fault: the test shows the way)
//   8. things left lying round home weather away (not a fault: the 80 things by one hut were three dead bodies' packs)
// node games/smol-brains/tests/play453.test.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const load = require("./_load.js"), seeded = load.seeded;
let failed = 0;
function check(name, ok, extra) { console.log((ok ? "  ok  " : "  FAIL ") + name + (extra != null && extra !== "" ? "  (" + extra + ")" : "")); if (!ok) failed++; }
const dir = path.join(__dirname, "..", "play", "js");
const js = f => fs.readFileSync(path.join(dir, f), "utf8");
const css = fs.readFileSync(path.join(__dirname, "..", "play", "style.css"), "utf8");
const html = fs.readFileSync(path.join(__dirname, "..", "play", "index.html"), "utf8");
const order = (html.match(/src="js\/([a-z0-9-]+)\.js"/g) || []).map(s => s.slice(8, -4));
const EXTRA = ["ext", "bosses", "body", "possess", "home", "loot", "friends", "town", "dark", "powers", "fight", "deep", "harvest", "animals", "qol", "wear", "shapes", "wardrobe3", "motion3", "world3", "helpers3", "arrivals3", "minds3"];
// the whole game, as the page loads it, the storyteller and its friends held off, one grown smol entered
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
  SB.Possess.enter(game, me);
  return { SB, game, me, P: SB.Possess, ctx };
}

console.log("1. a smol's code carries its sex");
seeded(4531, () => {
  const { SB, game, me } = island(4531);
  const S = SB.Save;
  const girl = SB.Game.spawnSmol(game, { x: me.x + 2, z: me.z, age: 400, sex: "f", name: "Paavou" }), boy = SB.Game.spawnSmol(game, { x: me.x + 3, z: me.z, age: 400, sex: "m", name: "Boggo" });
  const cg = S.exportSmol(girl), cb = S.exportSmol(boy);
  check("the code of a girl reads back a girl, of a boy a boy", S.importSmol(cg).sex === "f" && S.importSmol(cb).sex === "m", S.importSmol(cg).sex + " " + S.importSmol(cb).sex);
  // brought in from the book, twenty times each on fresh dice: always the same sex (it was a coin toss)
  let same = 0, n = 0;
  for (let i = 0; i < 20; i++) {
    game.rng(); // the dice move on between arrivals
    const d = S.importSmol(i % 2 ? cg : cb), c = SB.Strangers.land(game, d, { quiet: true });
    n++; if (c.sex === (i % 2 ? "f" : "m")) same++;
    c.alive = false; c.gone = true;
  }
  check("twenty arrivals as strangers at the gate: every one the sex it left with", same === n, same + " of " + n);
  // from the book, on another island (a smol comes in once, and not to the island it is standing on)
  const there = island(45312), r = there.SB.Qol.bringIn(there.game, cg), r2 = there.SB.Qol.bringIn(there.game, cb);
  check("and brought in from the book on another island", r.ok && r.c.sex === "f" && r2.ok && r2.c.sex === "m", r.msg + " / " + r2.msg);
  // a code from before 4.53 has no sex in it: it still comes in, and the island tosses for it as it always did
  const old = Object.assign({}, girl, { sex: null }), co = S.exportSmol(old), po = JSON.parse(Buffer.from(co.replace(/^SMOL2:/, "").replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
  check("an old code (no sex in it) still reads", !("sex" in po) && S.importSmol(co).sex === null && S.importSmol(co).name === "Paavou");
  // the sex is under the code's own seal: changing it by hand is caught
  const pg = JSON.parse(Buffer.from(cg.replace(/^SMOL2:/, "").replace(/-/g, "+").replace(/_/g, "/"), "base64").toString("utf8"));
  check("the sex is in the code, before the seal", pg.sex === "f" && (!("ck" in pg) || Object.keys(pg).indexOf("sex") < Object.keys(pg).indexOf("ck")));
  if ("ck" in pg) {
    pg.sex = "m"; const forged = "SMOL2:" + Buffer.from(JSON.stringify(pg), "utf8").toString("base64").replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    let caught = false; try { S.importSmol(forged); } catch (e) { caught = !!e.tampered; }
    check("a code with the sex changed by hand is refused", caught);
  }
});

console.log("2. the bag keeps its place");
{
  const pj = js("povhud.js"), qj = js("qol.js");
  check("a redraw of the same tab reads where each scrolling part stood before it writes the bag afresh", /var keepScroll = bag\.drawn === bag\.tab && !bag\.toTop \? \["\.win", "\.side", "\.rlist"\]\.map\(function \(q\) \{ var e = bag\.el\.querySelector\(q\); return e \? e\.scrollTop : 0; \}\) : null;\s*bag\.drawn = bag\.tab; bag\.toTop = false;\s*bag\.el\.innerHTML = html;/.test(pj));
  check("and puts each back after", /wireBag\(\);\s*if \(keepScroll\) \["\.win", "\.side", "\.rlist"\]\.forEach\(function \(q, i\) \{ var e = bag\.el\.querySelector\(q\); if \(e && keepScroll\[i\]\) e\.scrollTop = keepScroll\[i\]; \}\);/.test(pj));
  check("another tab starts at its top (the tab is not the one drawn last)", /bag\.drawn === bag\.tab/.test(pj));
  check("another page of the book starts at its top", /ui\.page = b\.getAttribute\("data-qolpage"\); ui\.info = -1; ui\.ask = null; if \(SB\.PovHud && SB\.PovHud\.bagToTop\) SB\.PovHud\.bagToTop\(\); redraw\(\);/.test(qj) && /HUD\.bagToTop = function \(\) \{ if \(bag\) bag\.toTop = true; \};/.test(pj));
  // the same thing run: a stand-in bag with three scrolling parts, drawn the way drawBag draws
  const parts = { ".win": { scrollTop: 0 }, ".side": { scrollTop: 0 }, ".rlist": { scrollTop: 0 } };
  const bag = { tab: "book", drawn: null, toTop: false, el: { querySelector: q => parts[q], set innerHTML(v) { Object.keys(parts).forEach(k => { parts[k] = { scrollTop: 0 }; }); } } };
  const draw = () => { const keepScroll = bag.drawn === bag.tab && !bag.toTop ? [".win", ".side", ".rlist"].map(q => { const e = bag.el.querySelector(q); return e ? e.scrollTop : 0; }) : null; bag.drawn = bag.tab; bag.toTop = false; bag.el.innerHTML = "x"; if (keepScroll) [".win", ".side", ".rlist"].forEach((q, i) => { const e = bag.el.querySelector(q); if (e && keepScroll[i]) e.scrollTop = keepScroll[i]; }); };
  draw(); parts[".win"].scrollTop = 640; parts[".rlist"].scrollTop = 120; draw();
  check("scrolled 640 down, a button pressed: still 640 down", parts[".win"].scrollTop === 640 && parts[".rlist"].scrollTop === 120 && parts[".side"].scrollTop === 0);
  bag.toTop = true; draw();
  check("a new page of the book: at the top", parts[".win"].scrollTop === 0);
  parts[".win"].scrollTop = 300; bag.tab = "make"; draw();
  check("another tab: at the top", parts[".win"].scrollTop === 0);
}

console.log("3. the prize grab's line outlives the redraw");
seeded(4533, () => {
  const { SB, game, me } = island(4533);
  const M = SB.Motion3;
  check("nothing said yet: the line is empty", /data-m3msg><\/div>/.test(M.slateHtml(game, me)));
  const line = M.finish(game, me, "grab", { win: true, got: "ball", score: 1 });
  check("a win reads \"you grabbed a ball!\"", /^you grabbed a /.test(line), line);
  check("the slate records the line before it redraws", /M\.lastLine = \{ text: String\(m \|\| ""\), at: Date\.now\(\) \}; if \(redraw && id === "grab"\) redraw\(\);/.test(js("motion3.js")));
  M.lastLine = { text: line, at: Date.now() };
  check("the page written by the redraw carries it", M.slateHtml(game, me).indexOf("you grabbed a") > 0);
  M.lastLine = { text: line, at: Date.now() - M.LINE_KEEP - 1000 };
  check("and lets it go after " + M.LINE_KEEP / 1000 + " seconds", /data-m3msg><\/div>/.test(M.slateHtml(game, me)));
  M.lastLine = { text: "<b>x</b>", at: Date.now() };
  check("the line is written as words, never as markup", M.slateHtml(game, me).indexOf("&lt;b>x") > 0);
});

console.log("4. a part that is not whole never reads 100%");
seeded(4534, () => {
  const { SB } = island(4534);
  const pct = SB.Powers.pct;
  check("99.5% reads 99%, as does 99.9%", pct(0.995) === "99%" && pct(0.999) === "99%", pct(0.995));
  check("whole reads 100%, and a fitted part over it reads its own", pct(1) === "100%" && pct(1.1) === "110%" && pct(2) === "125%");
  check("the rest read as they did", pct(0.5) === "50%" && pct(0.004) === "0%" && pct(0.746) === "75%");
});

console.log("5. the title footer keeps off the settings button");
{
  check("on a window up to 820 px tall the footer comes after the menu", /@media \(max-height: 820px\) \{ \.ts-foot \{ position: static; align-self: stretch; margin-top: auto; flex: none; \} \}/.test(css));
  check("the rule for a phone on its side is as it was", /@media \(max-height: 500px\) \{ \.ts-foot \{ position: static; align-self: stretch; margin-top: auto; flex: none; \} \}/.test(css));
  check("on a taller window it stays at the foot of the screen", /\.ts-foot \{ position: fixed; left: 0; right: 0; bottom: 0;/.test(css));
}

console.log("6. second wind");
seeded(4536, () => {
  const { SB, game, me } = island(4536);
  const PW = SB.Powers;
  const tick = (secs, dt) => { dt = dt || 0.1; for (let t = 0; t < secs; t += dt) { game.time += dt; PW.tick(game, dt); } };
  { const st = SB.Possess.state(); st.firstNight = null; st.nightChase = null; st.hungerClock = null; } // past the first-hour lessons: a blow in a lesson is not a blow
  let winds = 0; SB.bus.on("secondWind", () => winds++);
  const blow = (from, to) => { tick(0.3); me.chem.health = from; tick(0.2); me.chem.health = to; tick(0.2); return me.chem.health; };
  check("without the gift a blow down to a quarter stays a quarter", Math.abs(blow(0.6, 0.25) - 0.25) < 0.03 && winds === 0, me.chem.health.toFixed(2));
  PW.state(game).tree = PW.state(game).tree || {}; PW.state(game).tree.wind = 1;
  check("the gift is owned", PW.owns(game, "wind"));
  check("a blow that leaves more than a quarter does not set it off", blow(0.6, 0.3) < 0.35 && winds === 0, me.chem.health.toFixed(2));
  const h = blow(0.6, 0.25);
  check("a blow down to a quarter (where a hunting grump's bite stops) sets it off: back to half", winds === 1 && h >= 0.5, h.toFixed(2));
  check("once a day", blow(0.6, 0.2) < 0.3 && winds === 1, me.chem.health.toFixed(2));
  PW.state(game).windDay = null;
  check("a killing blow sets it off as before", blow(0.5, 0.05) >= 0.5 && winds === 2, me.chem.health.toFixed(2));
  check("the gift says what it does", /a quarter of your hearts or less/.test(PW.TREE.find(n => n.id === "wind").desc));
});

console.log("7. a thing in the bag: hold it");
seeded(4537, () => {
  const { SB, game, me } = island(4537);
  const S = SB.Surv, v = S.inv(me);
  v.s.fill(null);
  const hn = S.hotN(me);
  v.s[0] = { k: "basket", n: 1, w: S.uses ? S.uses("basket") : 1 };
  for (let i = 1; i < hn; i++) v.s[i] = { k: i % 2 ? "stone" : "stick", n: S.stackFor(me, i % 2 ? "stone" : "stick") }; // nine full
  const cap = S.cap(me);
  check("a smol with hands and a basket has nine slots to hold from and a bag behind them", hn === 9 && cap > hn, hn + " and " + (cap - hn));
  S.select(me, 1);
  const leftOver = S.add(me, "pokestick", 1);
  const at = v.s.findIndex(x => x && x.k === "pokestick");
  check("with the nine full, the next thing picked up goes in the bag", leftOver === 0 && at >= hn, "slot " + (at + 1));
  // what the bag's own "hold it" button does (povhud.js): to a free paw, or changing places with the thing in hand
  check("the thing's card offers \"hold it\" for a bag slot", /if \(i >= Sv\(\)\.hotN\(s\.c\) && Sv\(\)\.hotN\(s\.c\)\) btns\.push\("<button class='btn' data-d='hold'>hold it<\/button>"\);/.test(js("povhud.js")));
  const sel = v.sel || 0, was = v.s[sel] && v.s[sel].k;
  let to = sel; for (let j = 0; j < hn; j++) if (!v.s[j]) { to = j; break; }
  S.move(me, at, to); S.select(me, to);
  check("pressed: the poke stick is in hand", S.heldKind(me) === "pokestick", S.heldKind(me));
  check("and what was in hand is in the bag in its place, nothing lost", v.s[at] && v.s[at].k === was, v.s[at] && v.s[at].k);
});

console.log("8. what is left lying weathers away");
seeded(4538, () => {
  const { SB, game, me } = island(4538);
  SB.Possess.leave && SB.Possess.leave();
  game.creatures.forEach(c => { c.alive = false; c.gone = true; }); // nobody to pick anything up: only the weather
  const hm = SB.Society.home(game, 0), W = SB.World, w = game.world;
  const put = (k, i, data) => W.add(w, game, k, hm.x + 2 + (i % 5) * 0.6, hm.z + 2 + Math.floor(i / 5) * 0.6, data || {});
  const tools = []; for (let i = 0; i < 20; i++) tools.push(put(i % 2 ? "pokestick" : "hammer", i));
  const kept = put("pokestick", 22, { keep: 1 });
  const left = () => tools.filter(o => w.items.indexOf(o) >= 0 && !o.gone).length;
  for (let s = 0; s < 540 / SB.TICK; s++) SB.Game.step(game, SB.TICK);
  check("twenty tools dropped by the home: nine minutes on they all still lie there", left() === 20, left());
  for (let s = 0; s < 1500 / SB.TICK; s++) SB.Game.step(game, SB.TICK);
  check("half an hour on nearly all have weathered away", left() <= 2, left() + " left");
  check("a thing the island keeps (a helper's, a gift's) stays", w.items.indexOf(kept) >= 0 && !kept.gone);
});

console.log(failed ? "\n" + failed + " FAILED" : "\nall passed");
process.exit(failed ? 1 : 0);
