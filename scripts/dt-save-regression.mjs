// Desktop Takeover cross-device save regression (CC-FINISH-SPRINT-1130).
// Drives the real game + cc-sdk + games/cc-progress.js in headless Chromium against a LOCAL Worker only
// (wrangler dev --local, local D1). It creates throwaway test accounts, so it refuses any other host.
//   node scripts/dt-save-regression.mjs http://localhost:8787 [--out dir]
// Sign-ups are rate limited (5 an hour per IP): restart wrangler dev between full runs.
import { mkdirSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
// same lookup as scripts/page-check.mjs: set PLAYWRIGHT=<folder with node_modules/playwright> if it isn't global
const req = createRequire(process.env.PLAYWRIGHT ? join(resolve(process.env.PLAYWRIGHT), "x.js") : import.meta.url);
const { chromium } = req("playwright");

const base = process.argv[2] || "http://localhost:8787";
if (!["localhost", "127.0.0.1"].includes(new URL(base).hostname)) { console.error("local only: refusing " + base); process.exit(2); }
const OUT = (process.argv.includes("--out") && process.argv[process.argv.indexOf("--out") + 1]) || "/tmp/dt-save-regression";
mkdirSync(OUT, { recursive: true });
const PLAY = base + "/games/desktop-takeover/play/?cctest=1";
const results = []; let fails = 0;
const ok = (cond, name, info) => { results.push({ pass: !!cond, name, info }); if (!cond) fails++; console.log((cond ? "PASS " : "FAIL ") + name + (info !== undefined ? " " + JSON.stringify(info) : "")); };
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const tag = Date.now().toString(36).slice(-5);
const PW = "regress-" + tag + "-pw";

const b = await chromium.launch();
const devices = [];
async function device(name, phone, init) {
  const ctx = await b.newContext(phone ? { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true } : { viewport: { width: 1280, height: 800 } });
  if (init) await ctx.addInitScript(init);
  const p = await ctx.newPage(); p.errs = []; p.api = [];
  p.on("pageerror", (e) => p.errs.push(e.message));
  p.on("request", (r) => { const u = new URL(r.url()); if (u.pathname.startsWith("/api/saves")) p.api.push(r.method() + " " + u.pathname); });
  p.on("response", async (r) => { const u = new URL(r.url()); if (u.pathname.startsWith("/api/saves") && r.request().method() === "PUT") { let t = ""; try { t = (await r.text()).slice(0, 80); } catch (e) {} p.api.push("→ " + r.status() + " " + t); } });
  const d = { name, ctx, p }; devices.push(d); return d;
}
const local = (p) => p.evaluate(() => JSON.parse(localStorage.getItem("dt-save") || "null"));
const account = (p) => p.evaluate(async () => { const r = await fetch("/api/saves/desktop-takeover/main"); if (!r.ok) return { status: r.status }; const j = await r.json(); return j.save ? j.save.data : null; });
const brief = (s) => s && { earned: s.earned, unlocked: s.unlocked, stars: (s.stars || []).slice(0, 5).join(""), best: s.bestEndless, perks: s.perks && Object.values(s.perks).join(""), mig: !!s.migrated };
async function open(d) { await d.p.goto(PLAY, { waitUntil: "load" }); await wait(1500); }
async function winLevel(d, l) {
  await d.p.evaluate((l) => { const t = document.querySelector('[data-tab="play"]'); if (t) t.click(); }, l);
  await d.p.click(`[data-l="${l}"]`); await wait(400);
  await d.p.evaluate(() => { __dt.skip(25); __dt.win(); }); await wait(2600);
  await d.p.click("#eMenu"); await wait(300);
}
async function auth(d, path, body) { return d.p.evaluate(async ([path, body]) => { const r = await fetch(path, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }); return r.status; }, [path, body]); }
// cc-sdk batches account writes; wait until the account copy satisfies a check (or time out)
async function until(d, fn, ms = 15000) { const t0 = Date.now(); let a; while (Date.now() - t0 < ms) { a = await account(d.p); if (a && fn(a)) return a; await wait(1000); } return a; }
const shot = (d, n) => d.p.screenshot({ path: `${OUT}/${n}.png` });

// A. a guest starts at once, never calls the account API, and saves the v2 shape on the device
const A = await device("desktop", false);
await A.p.goto(PLAY, { waitUntil: "load" }); const t0 = Date.now(); await A.p.waitForSelector("[data-l='1']"); const ttfi = Date.now() - t0;
await wait(1200);
ok(ttfi < 1500, "A1 guest: title is playable without waiting on the network", { ms: ttfi });
ok(A.p.api.length === 0, "A2 guest: no /api/saves calls", A.p.api);
await winLevel(A, 1);
const a1 = await local(A.p);
ok(a1 && a1.v === 2 && a1.stars[0] >= 1 && a1.earned > 0, "A3 guest win saved on the device (v2)", brief(a1));
ok(A.p.api.length === 0, "A4 guest still never wrote to an account", A.p.api);
await shot(A, "A-guest-after-win");

// B. sign up on that device: the guest's progress moves into the new account
const U = "dtreg" + tag;
ok((await auth(A, "/api/auth/signup", { username: U, password: PW, birth_year: 1995, birth_month: 4 })) === 200, "B1 test account created (local D1)", U);
await open(A);
const b1 = await until(A, (s) => s.stars && s.stars[0] === a1.stars[0] && s.earned === a1.earned);
ok(b1 && b1.stars && b1.stars[0] === a1.stars[0] && b1.earned === a1.earned, "B2 account copy = guest progress after sign-up", brief(b1));
await shot(A, "B-signed-in");

// C. THE OVERWRITE CASE: a second device with its own NEWER guest progress logs in. Account progress must survive,
// and the guest progress must be added to it (before the fix, cc-sdk pushed the newer device copy over the account)
const fixtureC = { v: 2, at: Date.now() + 60000, stars: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0], unlocked: 1, bestEndless: 7, daily: null, streak: { last: "", n: 0, best: 0 }, coach: true,
  earned: 70, perks: { grow: 0, start: 0, speed: 0, bin: 0 }, looks: { folder: "lime", wall: "blue" }, goals: { date: "", list: [], bonus: false }, stats: { matches: 3, wins: 0, caps: 9, bins: 0 } };
const B = await device("phone", true);
await B.ctx.addInitScript((f) => { if (!localStorage.getItem("dt-save")) localStorage.setItem("dt-save", f); }, JSON.stringify(fixtureC));
await open(B);
ok(B.p.api.length === 0, "C1 phone as guest: no account calls before login", B.p.api);
ok((await auth(B, "/api/auth/login", { username: U, password: PW })) === 200, "C2 phone logs in to the same account");
await open(B);
const c3 = await until(B, (s) => s.bestEndless === 7);
const c3l = await local(B.p);
ok(c3 && c3.stars[0] === a1.stars[0], "C3 account kept device 1's stars (not overwritten by the newer phone copy)", brief(c3));
ok(c3 && c3.bestEndless === 7, "C4 phone's own guest record merged into the account", brief(c3));
ok(c3l && c3l.stars[0] === a1.stars[0] && c3l.bestEndless === 7, "C5 phone shows the merged progress", brief(c3l));
await shot(B, "C-phone-resumed-merged");

// D. progress on the phone reaches device 1 on its next load
await winLevel(B, 2);
const d1 = await until(B, (s) => s.stars[1] >= 1);
ok(d1 && d1.stars[1] >= 1, "D1 phone's level 2 win reached the account", brief(d1));
await open(A);
const d2 = await local(A.p);
ok(d2 && d2.stars[1] >= 1 && d2.bestEndless === 7, "D2 desktop picks up the phone's progress on reload", brief(d2));
await shot(A, "D-desktop-sees-phone");

// E. both devices play while one is offline, then both come back: union, nothing lost
await A.ctx.setOffline(true);
await winLevel(A, 3); // offline on desktop
const e0 = await local(A.p);
ok(e0 && e0.stars[2] >= 1, "E1 desktop offline win saved on the device", brief(e0));
// meanwhile the phone buys an upgrade online
await B.p.click('[data-tab="upgrades"]'); await wait(200);
const bought = await B.p.evaluate(() => { const btn = document.querySelector('[data-buy="speed"]'); if (!btn || btn.getAttribute("aria-disabled") === "true") return false; btn.click(); return true; });
await wait(300);
const e2 = await until(B, (s) => (s.perks || {}).speed >= 1);
ok(bought && e2 && e2.perks.speed >= 1, "E2 phone upgrade (fast cable) saved to the account", brief(e2));
await A.ctx.setOffline(false);
await open(A);
const e3 = await until(A, (s) => s.stars[2] >= 1 && (s.perks || {}).speed >= 1);
ok(e3 && e3.stars[2] >= 1 && e3.perks.speed >= 1 && e3.stars[1] >= 1, "E3 after reconnect the account has both: desktop's offline level 3 + phone's upgrade", brief(e3));
await open(B);
const e4 = await local(B.p);
ok(e4 && e4.stars[2] >= 1, "E4 phone sees desktop's offline win", brief(e4));
// documented limitation: bytes earned while offline on two devices take the larger total, not the sum
ok(e3 && e3.earned >= Math.max(e0.earned, e2.earned), "E5 bytes never go down after a merge (max of the two)", { desktopOffline: e0.earned, phone: e2.earned, merged: e3.earned });

// F. an old v1 save (pre-account, local only) on a third device logs in: migrated and merged, account kept
const v1 = JSON.stringify({ v: 1, stars: [3, 3, 3, 3, 2], unlocked: 5, bestEndless: 4, daily: null, streak: { last: "2026-11-20", n: 3, best: 6 }, coach: true });
const C = await device("tablet-v1", true);
await C.ctx.route("**/api/saves/desktop-takeover/main", async (route) => { const req = route.request(); if (req.method() !== "PUT") return route.continue(); const resp = await route.fetch(); const body = JSON.parse(req.postData() || "{}"); C.p.api.push("PUT body " + JSON.stringify({ t: body.updated_at, d: brief(body.data) }) + " -> " + resp.status() + " " + (await resp.text()).slice(0, 90)); return route.fulfill({ response: resp }); });
await C.ctx.addInitScript((f) => { if (!localStorage.getItem("dt-save")) localStorage.setItem("dt-save", f); }, v1);
await open(C);
const f0 = await local(C.p);
ok(f0 && f0.v === 2 && f0.migrated && f0.stars.slice(0, 5).join("") === "33332", "F1 v1 save migrated to v2 on load (guest)", brief(f0));
ok((await auth(C, "/api/auth/login", { username: U, password: PW })) === 200, "F2 v1 device logs in");
await open(C);
const f3 = await until(C, (s) => s.stars[4] === 2 && s.migrated);
ok(f3 && f3.stars.slice(0, 5).join("") === "33332" && f3.bestEndless === 7 && f3.perks.speed >= 1, "F3 account = v1 stars + everything from the other two devices", { acct: brief(f3), calls: C.p.api.filter((x) => x.startsWith("PUT body")) });

// G. logging out: progress stays on the device, nothing more goes to the account
await C.p.evaluate(() => fetch("/api/auth/logout", { method: "POST" }));
C.p.api = []; await open(C);
const g1 = await local(C.p);
ok(g1 && g1.stars[4] === 2, "G1 after logout the device keeps its progress", brief(g1));
const line = await C.p.evaluate(() => document.querySelector(".pr-sub") && document.querySelector(".pr-sub").textContent);
ok(/saved on this device/.test(line || ""), "G2 title says progress is on this device", line);
await winLevel(C, 5); await wait(2000);
ok(!C.p.api.some((x) => x.startsWith("PUT")), "G3 logged-out play writes nothing to the account", C.p.api);

// H. two tabs on one device: a win in one shows up in the other without a reload
const tab2 = await A.ctx.newPage(); tab2.errs = []; tab2.on("pageerror", (e) => tab2.errs.push(e.message));
await tab2.goto(PLAY, { waitUntil: "load" }); await wait(1500);
await winLevel(A, 4);
await wait(1500);
const h1 = await tab2.evaluate(() => { const b = document.querySelector('[data-l="4"] small'); return b && b.textContent; });
ok(h1 && h1.includes("★"), "H1 second tab shows the level 4 stars from the first tab", h1);
// desktop hasn't reloaded since the v1 tablet merged its stars in. Its save must not wipe them from the account
const h2 = await until(A, (s) => s.stars[3] >= 1 && s.stars[4] === 2);
ok(h2 && h2.stars[3] >= 1 && h2.stars[4] === 2 && h2.migrated, "H2 a device that hasn't reloaded saves without wiping another device's progress", brief(h2));

// I. the account can't be read at login (server down): no account write happens, the device keeps playing
const D = await device("flaky", false);
await D.ctx.route("**/api/saves/desktop-takeover/**", (r) => (r.request().method() === "GET" ? r.abort() : r.continue()));
await open(D);
ok((await auth(D, "/api/auth/login", { username: U, password: PW })) === 200, "I1 flaky device logs in");
await wait(25000); // let the other devices' queued/retried writes land first, so only this device could change it
const before = await account(A.p);
await open(D); await winLevel(D, 1); await wait(12000);
ok(!D.p.api.some((x) => x.startsWith("PUT")), "I2 no account write while the account copy couldn't be read", D.p.api);
const after = await account(A.p);
ok(JSON.stringify(brief(after)) === JSON.stringify(brief(before)), "I3 account unchanged", { before: brief(before), after: brief(after) });

// J. leaderboard: scores land, the public row shows the username only
const lb = await A.p.evaluate(async () => (await fetch("/api/leaderboard?game=desktop-takeover")).json());
const row = lb.rows && lb.rows.find((r) => r.name === lb.rows[0].name);
ok(lb.ok && lb.rows && lb.rows.length >= 1, "J1 leaderboard has the test player's score", { rows: lb.rows && lb.rows.length });
ok(row && !("email" in row) && !("birth_year" in row) && Object.keys(row).every((k) => ["rank", "name", "u", "a", "score", "id", "me", "epic"].includes(k)), "J2 leaderboard rows carry only public fields", row && Object.keys(row));

// K. no page errors anywhere
const errs = devices.flatMap((d) => d.p.errs.map((e) => d.name + ": " + e)).concat(tab2.errs);
ok(errs.length === 0, "K1 no page errors on any device", errs.slice(0, 5));

writeFileSync(`${OUT}/results.json`, JSON.stringify({ at: new Date().toISOString(), base, account: U, results }, null, 2));
console.log(`\n${results.length - fails}/${results.length} passed. evidence: ${OUT}`);
await b.close();
process.exit(fails ? 1 : 0);
