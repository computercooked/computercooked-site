/* smol brains QA: does a real touch swipe pan the sky view on a phone? Compares a CDP touch swipe with a mouse drag.
   Serve the repo root, then: node games/smol-brains/tools/qa/touch-pan.js [baseUrl] [outDir]
   Uses the 4.48 village fixture, so it starts in the sky view of a settled island. Never point it at the live site. */
"use strict";
const { chromium } = require("playwright"); const fs = require("fs"); const path = require("path");
const BASE = (process.argv[2] || "http://localhost:8790").replace(/\/$/, ""), OUT = process.argv[3] || "qa-out";
fs.mkdirSync(OUT, { recursive: true });
const fixture = fs.readFileSync(path.join(__dirname, "..", "..", "tests", "fixtures", "qa", "save-4.48-village.json"), "utf8");
(async () => {
  const b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  await ctx.route("**/api/**", r => r.fulfill({ status: 404, body: "" }));
  await ctx.addInitScript((s) => { if (!localStorage.getItem("qa-seeded")) { const d = JSON.parse(s); d.savedAt = Date.now(); localStorage.setItem("smolbrains-save-v2", JSON.stringify(d)); localStorage.setItem("qa-seeded", "1"); } }, fixture);
  const p = await ctx.newPage(); const errs = []; p.on("pageerror", e => errs.push(e.message));
  await p.goto(BASE + "/games/smol-brains/play/"); await p.waitForTimeout(5000);
  const c = p.getByText("▶ continue").first(); if (await c.count()) await c.tap();
  await p.waitForTimeout(10000);
  // clear any welcome/away card so the swipe lands on the map
  await p.keyboard.press("Escape").catch(() => {});
  for (const t of ["close", "ok", "got it", "✕", "×"]) { const x = p.getByText(t, { exact: true }).first(); if (await x.count()) await x.tap().catch(() => {}); }
  await p.waitForTimeout(1000);
  const cam = () => p.evaluate(() => { const k = SB.Render.camera; return { x: +k.x.toFixed(2), z: +k.z.toFixed(2), follow: k.follow == null ? null : String(k.follow && (k.follow.id || k.follow)), possessing: !!(SB.Possess && SB.Possess.active), tool: SB.Game.current && SB.Game.current.hand && SB.Game.current.hand.tool }; });
  const cdp = await ctx.newCDPSession(p);
  async function swipe(x1, y1, x2, y2) {
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x1, y: y1, id: 1 }] });
    for (let i = 1; i <= 12; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: x1 + (x2 - x1) * i / 12, y: y1 + (y2 - y1) * i / 12, id: 1 }] }); await p.waitForTimeout(30); }
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  }
  const res = {};
  res.start = await cam(); await p.screenshot({ path: path.join(OUT, "pan-0-start.png") });
  await swipe(60, 300, 320, 420); await p.waitForTimeout(1500);
  res.afterTouch = await cam(); await p.screenshot({ path: path.join(OUT, "pan-1-touch.png") });
  await p.mouse.move(320, 420); await p.mouse.down(); await p.mouse.move(60, 300, { steps: 12 }); await p.mouse.up(); await p.waitForTimeout(1500);
  res.afterMouse = await cam(); await p.screenshot({ path: path.join(OUT, "pan-2-mouse.png") });
  const moved = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
  res.touchMoved = +moved(res.start, res.afterTouch).toFixed(2); res.mouseMoved = +moved(res.afterTouch, res.afterMouse).toFixed(2); res.errors = errs;
  console.log(JSON.stringify(res, null, 1));
  console.log((res.touchMoved > 0.5 ? "  ok   " : "  FAIL ") + "a touch swipe on open ground pans the sky view (" + res.touchMoved + ")");
  console.log("  info mouse drag moved the camera " + res.mouseMoved);
  await b.close();
})();
