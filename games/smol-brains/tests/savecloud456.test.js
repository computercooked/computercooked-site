/* smol brains 4.56: a late-game island goes to the account gzipped, under the 512 KB limit, and comes back whole.
   Run: node games/smol-brains/tests/savecloud456.test.js */
"use strict";
const ctx = require("./_load.js")();
const SB = ctx.SB;
// the browser has these; the test sandbox borrows them from node
Object.assign(ctx, { CompressionStream, DecompressionStream, Response, Blob, TextEncoder, TextDecoder, btoa, atob, Uint8Array });
SB.Render = undefined;
let failed = 0;
function check(name, ok, info) { console.log((ok ? "  ok   " : "  FAIL ") + name + (info ? "  (" + info + ")" : "")); if (!ok) failed++; }
(async () => {
  const small = SB.Game.newGame(4242); small.tutorial.done = true; SB.Game.current = small;
  const ss = SB.Save.snapshot(small);
  check("a small island goes to the account as it is", (await SB.Save.packCloud(ss)) === ss);
  const big = SB.Game.newGame(9090); big.tutorial.done = true; SB.Game.current = big;
  SB.Debug.spawnTier(5, 30);
  for (let s = 0; s < 60 * 60; s++) SB.Game.step(big, SB.TICK);
  const snap = SB.Save.snapshot(big), json = JSON.stringify(snap);
  const p = await SB.Save.packCloud(snap, json), pj = JSON.stringify(p);
  check("a big island is packed under the account limit", p && p.packed === "gzip" && pj.length < 512 * 1024, (json.length / 1024).toFixed(0) + " KB -> " + (pj.length / 1024).toFixed(0) + " KB");
  check("an older build ignores the packed copy (no top-level seed)", p && typeof p.seed !== "number");
  const back = await SB.Save.unpackCloud(JSON.parse(pj));
  check("it unpacks to the same save", back && JSON.stringify(back) === json);
  check("a plain account save passes through unpack", (await SB.Save.unpackCloud(ss)) === ss);
  let g2 = null; try { g2 = SB.Save.revive(back); } catch (e) {}
  check("and loads", g2 && g2.wid === snap.wid);
  // the title's offer: an account island this device doesn't have
  ctx.localStorage._d = {};
  let acct = JSON.parse(pj); ctx.window.cc = { save() { return Promise.resolve(); }, load() { return Promise.resolve(acct); } };
  const m = await SB.Save.peekCloud();
  check("the title can see the account island on a new device", m && m.id === snap.wid && m.pop === snap.creatures.length, m && (m.name + ", day " + m.day + ", " + m.pop + " smols"));
  ctx.localStorage.setItem("smolbrains-save-v2", json);
  check("nothing to offer when this device has the same island, as new", (await SB.Save.peekCloud()) === null);
  ctx.window.cc = undefined;
  check("nothing to offer without an account", (await SB.Save.peekCloud()) === null);
  console.log(failed ? failed + " failed" : "all passed");
  process.exit(failed ? 1 : 0);
})();
