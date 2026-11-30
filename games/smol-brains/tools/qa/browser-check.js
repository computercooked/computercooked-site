/* smol brains QA: browser checks for a build (saves, first minutes, phone, perf).
   Serve the repo root first, e.g.  python3 -m http.server 8790  (from the repo root)
   Run:  node games/smol-brains/tools/qa/browser-check.js [baseUrl] [outDir] [label]
   Never point this at computercooked.com: it plays real sessions. The /api calls are mocked here.
   Frame times come from headless Chromium's software GL: compare builds against each other, not against a phone. */
"use strict";
const { chromium } = require("playwright");
const fs = require("fs");
const path = require("path");
const BASE = (process.argv[2] || "http://localhost:8790").replace(/\/$/, "");
const OUT = process.argv[3] || "qa-out";
const LABEL = process.argv[4] || "build";
const PLAY = BASE + "/games/smol-brains/play/";
fs.mkdirSync(OUT, { recursive: true });
const report = { label: LABEL, base: BASE, at: new Date().toISOString(), checks: [], perf: {}, notes: [] };
function check(name, ok, info) { report.checks.push({ name, ok: !!ok, info: info == null ? null : info }); console.log((ok ? "  ok   " : "  FAIL ") + name + (info != null ? "  (" + (typeof info === "string" ? info : JSON.stringify(info)) + ")" : "")); }
const shot = (p, n) => p.screenshot({ path: path.join(OUT, LABEL + "-" + n + ".png") });

function watch(p) {
  const errs = [];
  p.on("pageerror", e => errs.push("pageerror: " + e.message));
  p.on("console", m => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) errs.push("console: " + m.text().slice(0, 200)); });
  p.on("response", r => { if (r.status() >= 400 && !/\/api\//.test(r.url())) errs.push("http " + r.status() + " " + r.url()); });
  return errs;
}
// mocked site API: a signed-in player whose account holds `account` (or nothing)
async function mockApi(ctx, opts) {
  const st = { puts: [], account: opts.account || null, user: opts.user !== false };
  await ctx.route("**/api/**", async (route) => {
    const u = new URL(route.request().url()), m = route.request().method();
    if (opts.hangLoad && /\/api\/saves\//.test(u.pathname) && m === "GET") return; // never answers
    if (u.pathname === "/api/health") return route.fulfill({ json: { ok: true, db: true } });
    if (u.pathname === "/api/me") return route.fulfill({ json: st.user ? { user: { id: 42, username: "qa-tester", level: 3 } } : {} });
    if (u.pathname === "/api/saves/smol-brains/main") {
      if (m === "GET") return route.fulfill({ json: st.account ? { save: { data: st.account.data, updated_at: st.account.t, bytes: 1, version: null } } : { save: null } });
      if (m === "PUT") {
        const b = JSON.parse(route.request().postData() || "{}");
        st.puts.push({ t: b.updated_at, wname: b.data && b.data.wname, wid: b.data && b.data.wid, day: b.data && Math.floor((b.data.time || 0) / 1200) + 1 });
        if (!st.account || b.updated_at > st.account.t) st.account = { data: b.data, t: b.updated_at }; // server keeps the newer copy
        return route.fulfill({ json: { ok: true } });
      }
    }
    if (/\/api\/saves\/smol-brains$/.test(u.pathname)) return route.fulfill({ json: { slots: st.account ? [{ slot: "main", updated_at: st.account.t, bytes: 1 }] : [] } });
    return route.fulfill({ status: 404, body: "" });
  });
  return st;
}
async function fps(p, ms) {
  return p.evaluate((ms) => new Promise(res => { let n = 0, worst = 0, last = performance.now(); const t0 = last;
    function f(t) { n++; worst = Math.max(worst, t - last); last = t; if (t - t0 < ms) requestAnimationFrame(f); else res({ fps: +(n * 1000 / (t - t0)).toFixed(1), worstMs: Math.round(worst), ft: window.SB && SB.Render && SB.Render.perf ? +SB.Render.perf.ft.toFixed(1) : null, heapMB: performance.memory ? Math.round(performance.memory.usedJSHeapSize / 1048576) : null }); }
    requestAnimationFrame(f); }), ms);
}
const state = (p) => p.evaluate(() => {
  const g = window.SB && SB.Game && SB.Game.current;
  let save = null; try { save = JSON.parse(localStorage.getItem("smolbrains-save-v2") || "null"); } catch (e) {}
  return { inGame: !!g, possessing: !!(SB.Possess && SB.Possess.active), wid: g && g.wid, wname: g && g.wname, smols: g ? g.creatures.filter(c => c.alive && c.species === "smol").length : 0, structs: g ? g.world.structures.length : 0,
    saveWid: save && save.wid, saveBytes: (localStorage.getItem("smolbrains-save-v2") || "").length, worlds: (JSON.parse(localStorage.getItem("smolbrains-worlds") || "{}").list || []).length,
    buttons: [...document.querySelectorAll("button")].filter(b => b.offsetParent).map(b => b.innerText.replace(/\s+/g, " ").trim().slice(0, 40)).filter(Boolean).slice(0, 10) };
});
async function playNow(p) { await p.waitForSelector("text=▶ play now", { timeout: 20000 }); await p.getByText("▶ play now").first().click(); }
async function waitBody(p, ms) { const t = Date.now(); while (Date.now() - t < ms) { if ((await state(p)).possessing) return true; await p.waitForTimeout(1000); } return false; }

(async () => {
  const b = await chromium.launch({ args: ["--use-gl=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
  try {
    // 1. fresh guest, desktop
    console.log("1. fresh guest on desktop (1280x800)");
    let ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    await mockApi(ctx, { user: false });
    let p = await ctx.newPage(); let errs = watch(p);
    const t0 = Date.now(); await p.goto(PLAY); await p.waitForSelector("text=▶ play now", { timeout: 30000 });
    report.perf.titleReadyMs = Date.now() - t0;
    await shot(p, "d1-title");
    const title = await state(p);
    check("fresh player sees play now and no continue", !title.buttons.some(s => /continue/.test(s)), title.buttons);
    await playNow(p); await p.waitForTimeout(4000); await shot(p, "d2-intro");
    const body = await waitBody(p, 60000);
    report.perf.toFirstPersonMs = Date.now() - t0;
    check("the opening reaches first person within 60 s", body, Math.round((Date.now() - t0) / 1000) + " s from page load");
    await p.waitForTimeout(3000); await shot(p, "d3-firstperson");
    report.perf.desktopFirstPerson = await fps(p, 5000);
    const s1 = await state(p);
    check("a save exists after starting", s1.saveWid && s1.saveWid === s1.wid, { wid: s1.wid, bytes: s1.saveBytes });
    // leave body to sky view
    await p.keyboard.press("Escape"); await p.waitForTimeout(2500);
    const sky = await state(p);
    await shot(p, "d4-sky"); report.perf.desktopSky = await fps(p, 5000);
    report.notes.push("after Esc from the opening body: possessing=" + sky.possessing);
    await p.evaluate(() => SB.Save.save(SB.Game.current));
    const fixture = await p.evaluate(() => localStorage.getItem("smolbrains-save-v2"));
    fs.writeFileSync(path.join(OUT, LABEL + "-browser-save.json"), fixture);
    check("no page errors in the first minute (desktop)", errs.length === 0, errs.slice(0, 5));
    // 2. returning guest: reload, continue, same island
    console.log("2. returning guest");
    await p.reload(); await p.waitForTimeout(4000);
    const back = await state(p); await shot(p, "d5-returning-title");
    check("returning player sees continue", back.buttons.some(s => /continue/.test(s)), back.buttons);
    const cont = p.getByText("▶ continue").first();
    if (await cont.count()) { await cont.click(); await p.waitForTimeout(6000); }
    const s2 = await state(p);
    check("continue loads the same island", s2.inGame && s2.wid === s1.wid && s2.smols === sky.smols && s2.structs === sky.structs, { before: s1.wid, after: s2.wid, smols: [sky.smols, s2.smols], buildings: [sky.structs, s2.structs] });
    // 3. second island keeps the first in load game
    await p.reload(); await p.waitForTimeout(3000); await playNow(p); await p.waitForTimeout(8000);
    const s3 = await state(p);
    check("play now again starts a new island and keeps the old one listed", s3.wid !== s1.wid && s3.worlds >= 2, { worlds: s3.worlds });
    const kept = await p.evaluate((wid) => SB.Save.loadWorld(wid).then(d => !!d), s1.wid);
    check("the first island still loads from load game", kept);
    await ctx.close();

    // 4. phone (390x844, touch, 4x slower CPU)
    console.log("4. phone (390x844, touch, 4x CPU throttle)");
    ctx = await b.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, userAgent: "Mozilla/5.0 (Linux; Android 13; Pixel 6a) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Mobile Safari/537.36" });
    await mockApi(ctx, { user: false });
    p = await ctx.newPage(); errs = watch(p);
    const cdp = await ctx.newCDPSession(p); await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
    const pt0 = Date.now(); await p.goto(PLAY); await p.waitForSelector("text=▶ play now", { timeout: 60000 });
    report.perf.phoneTitleReadyMs = Date.now() - pt0; await shot(p, "p1-title");
    await p.getByText("▶ play now").first().tap(); 
    const pbody = await waitBody(p, 90000);
    check("phone: the opening reaches first person", pbody, Math.round((Date.now() - pt0) / 1000) + " s");
    await p.waitForTimeout(3000); await shot(p, "p2-firstperson");
    report.perf.phoneFirstPerson = await fps(p, 5000);
    const over = await p.evaluate(() => { const W = innerWidth; return [...document.querySelectorAll("button,.card,[class*=hud]")].filter(e => e.offsetParent).map(e => e.getBoundingClientRect()).filter(r => r.right > W + 2 || r.left < -2).length; });
    check("phone: nothing on screen hangs off the sides", over === 0, over + " elements");
    check("phone: no page errors", errs.length === 0, errs.slice(0, 5));
    await ctx.close();

    // 5. signed-in player, fresh device, account already has an island
    console.log("5. signed in on a new device, account already has an island");
    const acct = JSON.parse(fixture); acct.wname = "ACCOUNT ISLAND"; acct.wid = "wACCOUNT"; acct.time = 1200 * 9; acct.savedAt = Date.now() - 3600e3;
    ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    let api = await mockApi(ctx, { account: { data: acct, t: Date.now() - 3600e3 } });
    p = await ctx.newPage(); errs = watch(p); let dialogs = []; p.on("dialog", d => { dialogs.push(d.message()); d.dismiss(); });
    await p.goto(PLAY); await p.waitForTimeout(5000); await shot(p, "s1-newdevice-title");
    const nt = await state(p);
    check("signed in on a new device: the title offers the account island", nt.buttons.some(s => /continue/.test(s)), nt.buttons);
    await playNow(p); await p.waitForTimeout(15000);
    const last = api.account && api.account.data;
    check("signed in on a new device: play now does not replace the account island", last && last.wid === "wACCOUNT", { accountNow: last && last.wname, puts: api.puts.slice(0, 3), dialogs });
    await ctx.close();

    // 5b. new device: tapping the title's account-island button loads that island
    if (nt.buttons.some(s => /account island/.test(s))) {
      console.log("5b. new device: continue the account island from the title");
      ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
      api = await mockApi(ctx, { account: { data: acct, t: Date.now() - 3600e3 } });
      p = await ctx.newPage(); dialogs = []; p.on("dialog", d => { dialogs.push(d.message()); d.accept(); });
      await p.goto(PLAY); await p.waitForTimeout(5000);
      await p.getByText("account island").first().click();
      await p.waitForEvent("load", { timeout: 20000 }).catch(() => {});
      await p.waitForTimeout(8000);
      const c5 = p.getByText("▶ continue").first(); if (await c5.count()) { await c5.click(); await p.waitForTimeout(8000); }
      const s5 = await state(p), d5 = await p.evaluate(() => SB.Game.current ? Math.floor(SB.Game.current.time / SB.DAY_LENGTH) + 1 : 0);
      await shot(p, "s2-account-island");
      check("new device: the title button loads the account island, unchanged", s5.wid === "wACCOUNT" && d5 >= 10 && api.account.data.wid === "wACCOUNT", { wid: s5.wid, day: d5, dialogs, puts: api.puts.length });
      await ctx.close();
    }

    // 6. signed in, this device has an older copy, account newer -> asks
    console.log("6. signed in, account newer than this device");
    ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    const older = JSON.parse(fixture); older.savedAt = Date.now() - 7200e3;
    const sameAcct = Object.assign({}, acct, { wid: older.wid, wname: older.wname }); // the same island, played further on another device
    await ctx.addInitScript((s) => { if (!localStorage.getItem("qa-seeded")) { localStorage.setItem("smolbrains-save-v2", s); localStorage.setItem("qa-seeded", "1"); } }, JSON.stringify(older));
    api = await mockApi(ctx, { account: { data: sameAcct, t: Date.now() - 60e3 } });
    p = await ctx.newPage(); dialogs = []; p.on("dialog", d => { dialogs.push(d.message()); d.accept(); });
    await p.goto(PLAY); await p.waitForTimeout(4000);
    const c6 = p.getByText("▶ continue").first(); if (await c6.count()) await c6.click();
    // accepting reloads the page onto the account copy; continue again from the title if it shows
    await p.waitForEvent("load", { timeout: 40000 }).catch(() => {});
    await p.waitForTimeout(5000);
    const c6r = p.getByText("▶ continue").first(); if (await c6r.count()) await c6r.click();
    await p.waitForTimeout(10000);
    const s6 = await state(p);
    const day6 = await p.evaluate(() => SB.Game.current ? Math.floor(SB.Game.current.time / SB.DAY_LENGTH) + 1 : 0);
    check("signed in, same island further on another device: the game asks, then loads the newer copy", dialogs.length > 0 && s6.wid === older.wid && day6 >= 10, { dialogs, wid: s6.wid, day: day6, accountNow: api.account && api.account.data && api.account.data.wid, puts: api.puts.length });
    await ctx.close();

    // 6b. signed in, the account holds a DIFFERENT island than this device: the player is asked, and saying no keeps both
    console.log("6b. signed in, account holds a different island");
    ctx = await b.newContext({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 });
    await ctx.addInitScript((s) => { if (!localStorage.getItem("qa-seeded")) { localStorage.setItem("smolbrains-save-v2", s); localStorage.setItem("qa-seeded", "1"); } }, JSON.stringify(older));
    api = await mockApi(ctx, { account: { data: acct, t: Date.now() - 60e3 } });
    p = await ctx.newPage(); dialogs = []; p.on("dialog", d => { dialogs.push(d.message()); d.dismiss(); });
    await p.goto(PLAY); await p.waitForTimeout(4000);
    const c6b = p.getByText("▶ continue").first(); if (await c6b.count()) await c6b.click();
    await p.waitForTimeout(15000);
    const s6b = await state(p);
    check("signed in, different island: asks, and saying no keeps this island and leaves the account island alone", dialogs.length > 0 && s6b.wid === older.wid && api.account.data.wid === "wACCOUNT", { dialogs, wid: s6b.wid, accountNow: api.account.data.wid });
    await ctx.close();
  } catch (e) { report.notes.push("runner error: " + e.message); console.log("runner error", e); }
  await b.close();
  report.passed = report.checks.filter(c => c.ok).length; report.failed = report.checks.filter(c => !c.ok).length;
  fs.writeFileSync(path.join(OUT, LABEL + "-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report.perf, null, 1)); console.log(report.notes.join("\n"));
  console.log(report.failed ? report.failed + " failed" : "all passed");
})();
