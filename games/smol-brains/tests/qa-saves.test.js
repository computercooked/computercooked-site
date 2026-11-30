/* smol brains QA: saves made by live 4.48 must load and keep playing on this build.
   Fixtures in tests/fixtures/qa/ were written by 4.48.0 (main 65ca864): one from the real
   browser opening ("play now", first person, then the sky), one a small village after 40 minutes.
   Run: node games/smol-brains/tests/qa-saves.test.js */
"use strict";
const fs = require("fs");
const path = require("path");
const load = require("./_load.js");
const ctx = load();
const SB = ctx.SB;
// the browser has these; the sandbox borrows them from node (for Save.packCloud on 4.56+)
Object.assign(ctx, { CompressionStream, DecompressionStream, Response, Blob, TextEncoder, TextDecoder, btoa, atob, Uint8Array });
SB.Render = undefined;
let failed = 0;
function check(name, ok, info) { console.log((ok ? "  ok   " : "  FAIL ") + name + (info ? "  (" + info + ")" : "")); if (!ok) failed++; }
const dir = path.join(__dirname, "fixtures", "qa");
const smols = (g) => g.creatures.filter((c) => c.alive && c.species === "smol");

for (const f of fs.readdirSync(dir).filter((f) => /^save-.*\.json$/.test(f)).sort()) {
  console.log(f);
  const raw = fs.readFileSync(path.join(dir, f), "utf8");
  const d = JSON.parse(raw);
  let g = null, err = null;
  try { g = SB.Save.revive(JSON.parse(raw)); } catch (e) { err = e; }
  check("loads without throwing", g && !err, err && err.message);
  if (!g) continue;
  const before = d.creatures.filter((c) => c.species === "smol").length;
  check("same island and name", g.seed === d.seed && g.wid === d.wid && g.wname === d.wname, g.wname);
  check("every smol comes back", smols(g).length === before, smols(g).length + " of " + before);
  // kinds registered by browser-only modules (powers.js: wordstones, waystones…) are checked in tools/qa/browser-check.js
  const known = (d.world.structures || []).filter((s) => SB.STRUCTS[s.kind]).length;
  check("every building comes back", g.world.structures.length === known, g.world.structures.length + " of " + known);
  check("sparks and play time kept", Math.abs((g.sparks || 0) - (d.sparks || 0)) < 0.01 && Math.abs((g.playTime || 0) - (d.playTime || 0)) < 1);
  SB.Game.current = g;
  let runErr = null;
  try { for (let s = 0; s < 10 * 60 / SB.TICK; s++) SB.Game.step(g, SB.TICK); } catch (e) { runErr = e; }
  check("plays 10 game minutes without an error", !runErr, runErr && runErr.stack.split("\n").slice(0, 2).join(" | "));
  check("nobody starves in those 10 minutes", !(g.stats && g.stats.starved > (d.stats && d.stats.starved || 0)), "starved " + ((g.stats && g.stats.starved) || 0));
  const again = JSON.stringify(SB.Save.snapshot(g));
  let g2 = null; try { g2 = SB.Save.revive(JSON.parse(again)); } catch (e) {}
  check("re-saves and loads again on this build", g2 && g2.wid === d.wid && smols(g2).length === smols(g).length);
  check("save stays under the 512 KB account limit", again.length < 512 * 1024, (again.length / 1024).toFixed(0) + " KB");
}
// a bigger late-game island: account sync silently stops over 512 KB (cc-sdk MAX_BYTES)
console.log("late-game save size");
const big = SB.Game.newGame(9090); big.tutorial.done = true; SB.Game.current = big;
SB.Debug.spawnTier(5, 30);
for (let s = 0; s < 60 * 60; s++) SB.Game.step(big, SB.TICK);
const bsnap = SB.Save.snapshot(big), bj = JSON.stringify(bsnap);
(async () => {
  // 4.56+ packs big saves for the account (Save.packCloud); older builds send the raw snapshot
  let sent = bsnap, back = null;
  if (typeof SB.Save.packCloud === "function") { sent = await SB.Save.packCloud(bsnap, bj); back = await SB.Save.unpackCloud(JSON.parse(JSON.stringify(sent))); }
  const sj = JSON.stringify(sent);
  check("30 smols after an hour still fit the account limit", sj.length < 512 * 1024, smols(big).length + " smols, " + (bj.length / 1024).toFixed(0) + " KB raw, " + (sj.length / 1024).toFixed(0) + " KB sent");
  if (back) check("the account copy unpacks to the same save", JSON.stringify(back) === bj);
  console.log(failed ? failed + " failed" : "all passed");
  process.exit(failed ? 1 : 0);
})();
