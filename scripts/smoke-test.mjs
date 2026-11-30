// API smoke test. Run against local `wrangler dev` or the live site:
//   node scripts/smoke-test.mjs http://127.0.0.1:8787 <admin-token>
// Creates throwaway plays, scores, feedback and dares as guests whose anon ids start with "smoke". The server treats
// those as test traffic: scores are stored hidden and they're left out of boards, hub stats, picks and admin metrics
// (counted under test_traffic instead), so a live run never shows up publicly. Every guest id here must start with "smoke".
//
// RULE (owner): agents never create accounts or log in on production. Every signup, login and account check
// below runs only when the base host is exactly localhost or 127.0.0.1. Against any other host (the live site,
// staging, a preview) those sections are skipped and print "SKIP (live: no accounts)"; only the anonymous
// checks run. There is deliberately no flag to override this.
import { readFileSync, readdirSync, existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
const base = process.argv[2] || "http://127.0.0.1:8787";
const admin = process.argv[3] || "";
const local = ["localhost", "127.0.0.1"].includes(new URL(base).hostname); // the exact host, never a substring of the URL
let fails = 0;
const ok = (cond, msg, extra) => { console.log((cond ? "PASS " : "FAIL ") + msg + (extra !== undefined ? " " + JSON.stringify(extra) : "")); if (!cond) fails++; };
const rid = () => Math.random().toString(36).slice(2, 12) + Math.random().toString(36).slice(2, 12);
const H = { "content-type": "application/json", origin: base };
const post = (p, b, h = {}) => fetch(base + p, { method: "POST", headers: { ...H, ...h }, body: JSON.stringify(b) });
const get = (p, h = {}) => fetch(base + p, { headers: h });

// repo check: a game whose code reports scores must have a board (max_score_per_sec), or every run is
// silently dropped as "no board". Reads the checked-out repo, so it runs the same against local or live.
{
  const root = new URL("../games/", import.meta.url);
  const NO_BOARD_OK = new Set(["smol-brains"]); // v2 is being rebuilt and will set its own scoring
  const SENDS = /(?:\bcc|\bc|\bsdk|ccCall)(?:\.call)?\s*(?:\.(?:end|score)\s*\(|\(\s*['"](?:end|score)['"])/;
  const files = (dir) => readdirSync(dir, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? files(new URL(e.name + "/", dir)) : /\.(js|html)$/.test(e.name) ? [new URL(e.name, dir)] : []);
  const catalog = JSON.parse(readFileSync(new URL("games.json", root), "utf8")).games;
  const missing = catalog.filter((g) => {
    const play = new URL(g.slug + "/play/", root);
    if (NO_BOARD_OK.has(g.slug) || g.max_score_per_sec || !existsSync(play)) return false;
    return files(play).some((f) => SENDS.test(readFileSync(f, "utf8")));
  }).map((g) => g.slug);
  ok(missing.length === 0, "every game that reports scores has a board (max_score_per_sec)", missing);
}

// repo check (round 24): portal builds are clean. The first candidates build for CrazyGames (and one for itch.io) with
// no tip jar, no site-only paths and a real zip; portal.js takes links out of shares on ad portals only. Builds go to
// the git-ignored dist/portals/; nothing is uploaded.
{
  const repo = fileURLToPath(new URL("..", import.meta.url));
  const builds = [["smol-brains", "crazygames"], ["keyboard-escape", "crazygames"], ["bellchain", "crazygames"],
    ["pixel-purge", "crazygames"], ["overdue-notice", "crazygames"], ["keyboard-escape", "itch"]];
  for (const [slug, portal] of builds) {
    const r = spawnSync(process.execPath, ["scripts/package-portal.mjs", slug, portal], { cwd: repo, encoding: "utf8" });
    const dir = new URL(`../dist/portals/${portal}/${slug}/`, import.meta.url);
    const zip = new URL(`../dist/portals/${portal}/${slug}.zip`, import.meta.url);
    const html = existsSync(new URL("index.html", dir)) ? readFileSync(new URL("index.html", dir), "utf8") : "";
    const head = existsSync(zip) ? readFileSync(zip).subarray(0, 2).toString("latin1") : "";
    ok(r.status === 0 && head === "PK" && existsSync(new URL("portal.js", dir)) && existsSync(new URL("cc-sdk.js", dir)),
      `portal build ${portal}/${slug}: zip + adapter + sdk`, r.status === 0 ? head : (r.stderr || "").slice(0, 200));
    // the zip's own file names (central directory): index.html sits at the root, with no "./" or "/" in front of any path
    const zb = existsSync(zip) ? readFileSync(zip) : Buffer.alloc(0), zNames = [];
    for (let i = zb.indexOf("PK\x01\x02", 0, "latin1"); i >= 0; i = zb.indexOf("PK\x01\x02", i + 46, "latin1"))
      zNames.push(zb.subarray(i + 46, i + 46 + zb.readUInt16LE(i + 28)).toString("utf8"));
    ok(zNames.includes("index.html") && zNames.every((n) => !/^\.?\//.test(n)), `portal build ${portal}/${slug}: index.html at the zip's root, no "./" paths`, zNames.slice(0, 4));
    ok(!/<script[^>]*\/assets\/tip\.js/.test(html) && !/(src|href)="\//.test(html) && html.includes(`"portal":"${portal}"`) &&
      html.includes("crazygames-sdk-v3.js") === (portal === "crazygames"),
      `portal build ${portal}/${slug}: no tip jar, relative paths only, CC_PORTAL set`);
    ok(!/site-only paths|site paths still/.test((r.stdout || "") + (r.stderr || "")), `portal build ${portal}/${slug}: no site-only paths in game code`,
      ((r.stderr || "").match(/^\s+\S.*$/gm) || []).slice(0, 5));
  }
  const src = readFileSync(new URL("../native/portal.js", import.meta.url), "utf8");
  const portalVm = async (portal, extra = {}) => {
    const shared = [], copied = [];
    const ta = { value: "beat 9 www.computercooked.com/games/x/ yes", select() {} };
    const nav = { share(d) { shared.push(d); return Promise.resolve(); }, clipboard: { writeText(t) { copied.push(t); return Promise.resolve(); } } };
    const doc = { addEventListener() {}, createElement() { return { style: {}, addEventListener() {} }; }, activeElement: ta, execCommand() { return true; } };
    const win = { CC_PORTAL: { name: portal === "itch" ? "none" : portal, portal, slug: "keyboard-escape", ...extra }, navigator: nav, addEventListener() {} };
    const ctx = vm.createContext({ window: win, document: doc, navigator: nav, setTimeout, Promise, Date, sessionStorage: { getItem() { return null; }, setItem() {} } });
    vm.runInContext(src, ctx);
    await nav.share({ title: "keyboard escape · computercooked.com", text: "i hit +1,240 speed → https://computercooked.com/games/keyboard-escape/?ref=share", url: "https://computercooked.com/games/keyboard-escape/" });
    await nav.clipboard.writeText("beat my 1,240\nhttps://computercooked.com/games/keyboard-escape/");
    doc.execCommand("copy");
    return { shared: JSON.parse(JSON.stringify(shared)), copied, ta: ta.value };
  };
  const cg = await portalVm("crazygames"), itch = await portalVm("itch");
  const s = cg.shared[0] || {};
  ok(!("url" in s) && s.title === "keyboard escape" && s.text === "i hit +1,240 speed" && cg.copied[0] === "beat my 1,240" && cg.ta === "beat 9 yes",
    "portal.js: ad-portal shares and copies carry no link", cg);
  ok(itch.shared[0] && itch.shared[0].url === "https://computercooked.com/games/keyboard-escape/" && /computercooked\.com/.test(itch.copied[0]) && /computercooked/.test(itch.ta),
    "portal.js: itch.io shares keep their link", itch);
  // Nov 17: an itch build made with --no-links (CC_PORTAL.links false) cleans links like an ad portal
  const itchNo = await portalVm("itch", { links: false }), sn = itchNo.shared[0] || {};
  ok(!("url" in sn) && sn.text === "i hit +1,240 speed" && itchNo.copied[0] === "beat my 1,240" && itchNo.ta === "beat 9 yes",
    "portal.js: an itch.io --no-links build carries no link in shares and copies", itchNo);
  {
    const r = spawnSync(process.execPath, ["scripts/package-portal.mjs", "keyboard-escape", "itch", "--no-links"], { cwd: repo, encoding: "utf8" });
    const h = readFileSync(new URL("../dist/portals/itch/keyboard-escape/index.html", import.meta.url), "utf8");
    ok(r.status === 0 && h.includes('"links":false'), "package-portal --no-links: CC_PORTAL.links is false in the build", (r.stderr || "").slice(0, 160));
    spawnSync(process.execPath, ["scripts/package-portal.mjs", "keyboard-escape", "itch"], { cwd: repo, encoding: "utf8" }); // back to the normal build
  }
  // round 25: portal store text, ready ahead. One section per first candidate, a 200-500 character description
  // (GameDistribution's range), and no URL anywhere except the itch.io lines (ad portals ban links out)
  const storeTxt = readFileSync(new URL("../docs/portal-store-text.md", import.meta.url), "utf8").replace(/\r\n/g, "\n");
  const storeBad = ["smol-brains", "keyboard-escape", "bellchain", "pixel-purge", "overdue-notice"].filter((slug) => {
    const sec = (storeTxt.split(/^## /m).find((s) => s.startsWith(slug + "\n")) || "");
    const desc = (/\*\*Description:\*\* (.*)/.exec(sec) || [])[1] || "";
    const urls = sec.split("\n").filter((l) => !/\*\*itch\.io:\*\*/.test(l) && /https?:\/\/|computercooked\.com|www\./i.test(l));
    return !sec || desc.length < 200 || desc.length > 500 || urls.length > 0;
  });
  ok(!storeBad.length, "portal store text: 5 candidates, 200-500 char descriptions, no URLs in ad-portal text", storeBad);
  // round 24: phones have no esc key; the fullscreen toast tells a touch-only device to tap the button
  const playerJs = readFileSync(new URL("../games/player.js", import.meta.url), "utf8");
  ok(/touchOnly \? "tap exit fullscreen to leave" : "hold esc/.test(playerJs) && playerJs.includes('(any-pointer: fine)'),
    "player.js: the fullscreen toast doesn't say esc on a touch-only device");
}

const anon = "smoke" + rid();
const tester = "smoke-test";

ok((await (await get("/api/health")).json()).ok, "health");
// tip jar: off (url null) unless TIP_URL is a buy.stripe.com Payment Link
// link tags: ?ref=/utm_source are read on every page (deck.js) and game pages (cc-sdk.js); channel plays are stored
for (const u of ["/assets/deck.js", "/games/cc-sdk.js"]) {
  const js = await (await get(u)).text();
  ok(js.includes("utm_source") && js.includes('bsky: "bluesky"') && js.includes('yt: "youtube"'), u + " maps ?ref= link tags");
}
// secrets: deck.js collects them, and every script that finds one sends cc:secret
{
  const srcs = await Promise.all(["/assets/deck.js", "/assets/eggs.js", "/assets/golden.js", "/assets/home.js", "/assets/lost-game.js", "/assets/fx.js"].map(async (u) => [u, await (await get(u)).text()]));
  const deckJs = srcs[0][1];
  ok(deckJs.includes("window.ccSecrets") && deckJs.includes('"cc-secrets"') && deckJs.includes("stats-secrets") && srcs.slice(1).every(([, s]) => s.includes('"cc:secret"')),
    "secrets: deck.js collects them and the egg scripts send cc:secret", srcs.filter(([, s]) => !s.includes("cc:secret")).map(([u]) => u).join(" "));
}
const tipRes = await (await get("/api/tip")).json();
ok(tipRes.ok && (tipRes.url === null || /^https:\/\/buy\.stripe\.com\/[A-Za-z0-9_-]+$/.test(tipRes.url)), "tip jar is off or a Stripe Payment Link", tipRes.url);

// a legit CRASH run: start, wait, end with a plausible score
const p1 = rid();
let r = await post("/api/events", { anon, tester, ref: "direct", name: "smokey", events: [{ t: "start", id: p1, game: "crash", v: "1" }] });
ok(r.ok, "events start");
await new Promise((s) => setTimeout(s, 1200));
r = await (await post("/api/events", { anon, tester, ref: "direct", name: "smokey", events: [{ t: "event", id: p1, game: "crash", name: "cooked", data: { hits: 3 } }, { t: "end", id: p1, game: "crash", score: 40, dur: 1200, completed: true }] })).json();
ok(r.results?.[p1]?.accepted === true, "plausible score accepted", r.results?.[p1]);

// an impossible score is rejected by the server-side bound
const p2 = rid();
await post("/api/events", { anon, events: [{ t: "start", id: p2, game: "crash" }] });
r = await (await post("/api/events", { anon, events: [{ t: "end", id: p2, game: "crash", score: 999999, dur: 2000 }] })).json();
ok(r.results?.[p2]?.accepted === false, "impossible score rejected", r.results?.[p2]);

r = await (await get("/api/leaderboard?game=crash&period=day&player=a:" + anon)).json();
// smoke runs are test traffic: never in the public rows, but the "you" row still reads the run back with its rank
// (ties at the cutoff don't matter: the run can't be in the rows at all)
ok(r.ok && !r.rows.some((x) => x.me || x.name === "smokey") && r.you?.score === 40 && r.you.rank >= 1, "leaderboard: the run is in your rank row, never on the public board", { top: r.rows?.slice(0, 3), you: r.you });
{
  // a weak run lands at the bottom: if it isn't in the top rows, the board still gives you your rank
  // (no filler scores here: this test also runs against the live boards)
  const low = "smokelow" + rid(), pl = rid();
  await post("/api/events", { anon: low, events: [{ t: "start", id: pl, game: "crash", v: "1" }] });
  await post("/api/events", { anon: low, events: [{ t: "end", id: pl, game: "crash", score: 2, dur: 12000, completed: true }] });
  r = await (await get("/api/leaderboard?game=crash&period=all&player=a:" + low)).json();
  ok(!r.rows.some((x) => x.me) && r.you?.score === 2 && r.you.rank >= 1, "a weak run gets its own rank row", { rows: r.rows.length, you: r.you });
  r = await (await get("/api/leaderboard?game=crash&period=day&player=a:nobody-" + rid())).json();
  ok(r.you === null, "no rank row for someone with no score");
  // K-0053 EPIC GAMER: the all-time #1, read off the live board (none on an empty board, never a test run)
  r = await (await get("/api/leaderboard?game=crash&period=all&player=a:" + low)).json();
  ok(r.epic === null ? !r.rows.length : r.rows[0]?.epic === true && r.rows[0].score === r.epic.score && !r.epic.me && r.rows.filter((x) => x.epic).length === 1,
    "epic gamer is the all-time #1 row, only that row", { epic: r.epic, top: r.rows?.[0] });
}

if (local) {
  const crashTotal = async () => ((await (await get("/api/stats")).json()).games || []).find((g) => g.game === "crash")?.total || 0;
  const before = await crashTotal(), ps = rid();
  await post("/api/events", { anon, events: [{ t: "start", id: ps, game: "crash", v: "1" }] });
  await post("/api/events", { anon, events: [{ t: "end", id: ps, game: "crash", score: 3, dur: 12000, completed: true }] });
  ok((await crashTotal()) === before, "hub stats leave smoke runs out", { before });
}

// cross-site POST is refused
r = await fetch(base + "/api/feedback", { method: "POST", headers: { "content-type": "application/json", origin: "https://evil.example" }, body: "{}" });
ok(r.status === 403, "cross-site POST refused", r.status);

r = await (await post("/api/feedback", { game: "crash", rating: 1, text: "smoke test feedback, ignore", tester, anon, play_id: p1 })).json();
ok(r.ok, "feedback");

// challenge-a-friend links: made from your own accepted run, verified when someone beats it
r = await (await post("/api/dare", { play_id: p1, anon })).json();
const dare = r;
ok(r.ok && /\/d\/[A-Za-z0-9_-]+$/.test(r.url) && /\/games\/crash\/\?vs=40&from=smokey&d=[A-Za-z0-9_-]+&utm_campaign=dare$|\/games\/crash\/\?vs=40&from=smokey&d=[A-Za-z0-9_-]+&utm_source=dare&utm_medium=share&utm_campaign=dare$|\/games\/crash\/\?vs=40&from=smokey&d=[A-Za-z0-9_-]+&utm_source=share&utm_medium=player&utm_campaign=crash$/.test(r.long_url) && /can you beat 40 on crash?\? from smokey/.test(r.text), "dare link from a run (short /d/ link + long_url)", r);
r = await post("/api/dare", { play_id: p1, anon: "someone-else-" + rid() });
ok(r.status === 404, "can't make a dare from someone else's run", r.status);
r = await (await post("/api/dare", { play_id: p1, anon })).json();
ok(r.id === dare.id, "one dare per run");
r = await (await get("/api/dare/" + dare.id + "?open=1")).json();
ok(r.ok && r.game === "crash" && r.score === 40 && r.from === "smokey", "open a dare", r);
// its share card (src/darecard.js): a real 1200x630 PNG, and the dare link's preview points at it
{
  const card = await get("/games/crash/dare/" + dare.id + ".png"), buf = new Uint8Array(await card.arrayBuffer());
  const dv = new DataView(buf.buffer), png = buf[0] === 137 && buf[1] === 80 && buf[2] === 78 && buf[3] === 71;
  ok(card.ok && /image\/png/.test(card.headers.get("content-type")) && png && dv.getUint32(16) === 1200 && dv.getUint32(20) === 630, "dare share card is a 1200x630 png", card.status + " " + buf.length);
  const pg = await (await get("/games/crash/?vs=40&from=smokey&d=" + dare.id)).text();
  ok(pg.includes(`/games/crash/dare/${dare.id}.png`), "dare link preview uses its own card");
  // a URL-only dare (no stored id) gets the leaderboard's name filter: a rude "from" is dropped
  const rude = await (await get("/games/crash/?vs=40&from=porn99")).text();
  ok(/og:title" content="can you beat 40 on crash\?"/.test(rude), "a URL-only dare's name goes through the name filter", rude.match(/og:title" content="[^"]*"/));
  const wrong = await fetch(base + "/games/fathom/dare/" + dare.id + ".png", { redirect: "manual" });
  ok(wrong.status === 302 && /og-vs\.png/.test(wrong.headers.get("location") || ""), "a dare card only draws for its own game", wrong.status);
}
r = await (await post("/api/dare/" + dare.id + "/beat", { play_id: p1, anon })).json();
ok(r.ok && r.beaten === false && r.self, "your own run can't beat your own dare", r);
const anon2 = "smoke2" + rid(), p5 = rid();
await post("/api/events", { anon: anon2, events: [{ t: "start", id: p5, game: "crash", v: "1" }] });
await new Promise((res) => setTimeout(res, 1200));
await post("/api/events", { anon: anon2, events: [{ t: "end", id: p5, game: "crash", score: 45, dur: 1200, completed: true }] });
r = await (await post("/api/dare/" + dare.id + "/beat", { play_id: p5, anon: anon2 })).json();
ok(r.ok && r.beaten && r.first && r.sender_xp === 0, "a guest beats a guest's dare (no xp: the sender has no account)", r);
r = await (await post("/api/dare/" + dare.id + "/beat", { play_id: p5, anon: anon2 })).json();
ok(r.ok && r.beaten && !r.first, "beating the same dare twice counts once", r);
r = await (await get("/api/dare/" + dare.id)).json();
ok(r.beats === 1, "dare beat count", r.beats);
// the funnel: a dare reports when it was really sent; runs say what the previous best was (new best vs first run)
r = await (await post("/api/dare/" + dare.id + "/shared", { how: "copy" })).json();
ok(r.ok, "dare marked as sent");
// "share this game" after a run with no score: accepted (smoke ones not stored), unknown method/game refused
r = await (await post("/api/share", { game: "smol-brains", how: "card", anon })).json();
ok(r.ok && r.test === true, "share-this-game send accepted (smoke traffic not stored)", r);
r = await post("/api/share", { game: "smol-brains", how: "pigeon", anon });
ok(r.status === 400, "share-this-game: unknown method refused", r.status);
r = await post("/api/share", { game: "no-such-game", how: "copy", anon });
ok(r.status === 404, "share-this-game: unknown game refused", r.status);
// follow loop: the house card script, the hub loads it, and follow clicks are counted (smoke ones not stored)
const followJs = await (await get("/assets/follow.js")).text();
ok(["https://www.tiktok.com/@computercooked", "https://www.youtube.com/@computercooked?sub_confirmation=1", "https://www.instagram.com/computercooked/", "https://x.com/computercooked"].every((u) => followJs.includes(u)) && followJs.includes('rel="noopener"'), "follow.js has the four follow links (new tab, noopener)");
ok((await (await get("/games/")).text()).includes("/assets/follow.js"), "hub loads the follow card");
// hub spotlight: every slide's button and link point at the game whose title and art it shows (fx.js builds
// each slide from one games.json record; run its slide builder here on this server's data)
{
  const hubHtml = await (await get("/games/")).text();
  const spotHref = (hubHtml.match(/<a class="spotlight" href="([^"]+)"/) || [])[1];
  const ctaHref = (hubHtml.match(/<a class="play-btn hero-play" href="([^"]+)"/) || [])[1];
  const spotName = (hubHtml.match(/<span class="spot-name">([^<]+)<\/span>/) || [])[1];
  const catalog = (await (await get("/games/games.json")).json()).games;
  const byTitle = (t) => catalog.find((g) => g.title === t);
  ok(spotHref && spotHref === ctaHref && byTitle(spotName) && spotHref === "/games/" + byTitle(spotName).slug + "/", "hub spotlight (static): art link, title and play button are the same game", { spotHref, ctaHref, spotName });
  // the server-rendered picture is that game's poster (or its cover when it has none), the same pick as fx.js below
  const spotImg = (hubHtml.match(/<span class="spot-screen">\s*<img[^>]*\ssrc="([^"]+)"/) || [])[1];
  const spotGame = byTitle(spotName);
  ok(spotGame && spotImg === (spotGame.poster || spotGame.thumbnail), "hub spotlight (static): the picture is the featured game's poster or cover", { spotImg, want: spotGame && (spotGame.poster || spotGame.thumbnail) });
  const sandbox = { window: { matchMedia: () => ({ matches: false }) }, document: { addEventListener() {}, getElementById: () => null, querySelector: () => null }, location: { pathname: "/" } };
  sandbox.window.window = sandbox.window;
  vm.runInNewContext(await (await get("/assets/fx.js")).text(), { ...sandbox, ...sandbox.window, window: sandbox.window });
  const build = sandbox.window.ccSpotSlides;
  const ours = catalog.filter((g) => g.made_by === "computer-cooked");
  const newest = ours.filter((g) => g.slug !== "crash").slice(-4).reverse();
  const feat = (await (await get("/api/featured")).json()).featured || null;
  const slides = typeof build === "function" ? build(ours, newest, feat) : [];
  const bad = slides.filter((s) => {
    const g = byTitle(s.title);
    return !g || s.slug !== g.slug || s.href !== "/games/" + g.slug + "/" || s.cta.href !== s.href || s.cta.label !== "play " + g.title || s.art !== (g.poster || g.thumbnail);
  });
  ok(slides.length >= 2 && bad.length === 0 && (!feat || slides[0].slug === feat.game), "hub spotlight: each slide's button href, link and art match its title's game", { slides: slides.map((s) => s.slug), bad: bad.map((s) => s.title) });
}
// social landing: the hub's head script decides from the URL alone (run it here for several links)
{
  const hubHtml = await (await get("/games/")).text();
  const boot = (hubHtml.match(/<script id="cc-landing-boot">([\s\S]*?)<\/script>/) || [])[1];
  const land = (search) => {
    const attrs = {};
    vm.runInNewContext(boot || "", { location: { search }, URLSearchParams, document: { documentElement: { setAttribute: (k, v) => { attrs[k] = v; } } } });
    return attrs["data-landing"] ? attrs["data-landing"] + "@" + attrs["data-landing-ref"] : "hub";
  };
  const cases = { "?ref=tiktok&game=smol-brains": "smol-brains@tiktok", "?ref=TT&game=Fathom": "fathom@tiktok", "?ref=tiktok": "desktop-takeover@tiktok",
    "?ref=ig&game=crash": "crash@instagram", "?utm_source=yt&game=bellchain": "bellchain@youtube", "?ref=ig": "hub", "?ref=reddit&game=crash": "hub",
    "?game=crash": "hub", "": "hub", "?ref=x&game=../../etc": "hub", "?ref=app": "hub" };
  const got = Object.fromEntries(Object.keys(cases).map((k) => [k, land(k)]));
  ok(boot && Object.keys(cases).every((k) => got[k] === cases[k]), "social landing: only a social ?ref with a game hint (or the platform default) gets the tap-to-play card", got);
  const fromOf = (search) => { const attrs = {}; vm.runInNewContext(boot || "", { location: { search }, URLSearchParams, document: { documentElement: { setAttribute: (k, v) => { attrs[k] = v; } } } }); return attrs["data-landing-from"] || "clip"; };
  ok(fromOf("?ref=tiktok&utm_campaign=bio") === "bio" && fromOf("?ref=tiktok&utm_campaign=BIO") === "bio" && fromOf("?ref=tiktok") === "clip" &&
    fromOf("?ref=tiktok&game=crash&utm_campaign=bio") === "clip" && fromOf("?ref=tiktok&utm_campaign=clip7") === "clip",
    "social landing (round 27): the bio link's card says from @computercooked, a clip's says from the clip");
  ok(/"from @computercooked" : "from the clip"/.test(await (await get("/games/hub.js")).text()), "hub.js: the landing card's line follows data-landing-from");
  const def = (boot.match(/LANDING_DEFAULT = \{([^}]*)\}/) || [])[1] || "";
  const slugs = new Set(((await (await get("/games/games.json")).json()).games || []).map((g) => g.slug));
  ok([...def.matchAll(/"([a-z0-9-]+)"/g)].every((m) => slugs.has(m[1])), "social landing: every platform default is a real game", def.trim());
  ok(!/window\.open|target="_blank"/.test((await (await get("/games/hub.js")).text()).match(/function landing\(\)[\s\S]*?\}\)\(\);/)?.[0] || "x"), "social landing: the card opens the game in the same tab (no popups or new windows)");
  // round 18: the TikTok welcome strip (assets/deck.js). Marked only for tiktok tags, a tiktok.com referrer or a /g/ bio link;
  // shown on that visit's pages, never on game pages, the hook game or under the hub's landing card, and gone once hidden
  const deckSrc = await (await get("/assets/deck.js")).text();
  const ttLine = (deckSrc.match(/\n\s*if \(tag === "tiktok"[^\n]*/) || [])[0];
  const marks = (tag, rh, um, camp, ttApp = false) => { const ss = {}; vm.runInNewContext(ttLine || "", { tag, rh, um, camp, ttApp, sessionStorage: { setItem: (k, v) => { ss[k] = v; } } }); return ss["cc-tt"] === "1"; };
  ok(ttLine && marks("tiktok", "", "", "") && marks(null, "www.tiktok.com", "", "") && marks("short", "", "short", "bio") && !marks("youtube", "", "", "") && !marks("instagram", "", "", "") &&
    !marks(null, "www.google.com", "", "") && !marks("short", "", "short", "") && !marks(null, "tiktok.com.example", "", "") && marks(null, "", "", "", true) && !marks("youtube", "", "", "", true),
    "tiktok welcome strip: marked for tiktok tags, tiktok.com, bio short links and the TikTok app's browser only");
  // round 21: TikTok's in-app browser sends no referrer, so its user agent marks the visit as tiktok (an untagged link
  // from TikTok counted as "direct" before); a tag on the link still wins
  const uaLine = (deckSrc.match(/var ttApp = [^\n]*/) || [])[0], refLine = (deckSrc.match(/if \(!tag && !from && ttApp\)[^\n]*/) || [])[0];
  const isTT = (ua) => vm.runInNewContext((uaLine || "") + "; ttApp", { navigator: { userAgent: ua } });
  const UAS = {
    ios: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 musical_ly_35.1.0 JsSdk/2.0 NetType/WIFI Channel/App Store ByteLocale/en Region/US",
    android: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/120.0.6099.230 Mobile Safari/537.36 trill_350102 JsSdk/1.0 NetType/WIFI Channel/googleplay AppName/trill app_version/35.1.2 ByteLocale/en BytedanceWebview/d8a21c6",
    safari: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1",
    insta: "Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 Instagram 330.0.0.25.84 (iPhone15,3; iOS 17_5; en_US)",
  };
  const refFor = (tag, from, ttApp) => vm.runInNewContext((refLine || "") + "; from", { tag, from, ttApp });
  ok(uaLine && refLine && isTT(UAS.ios) && isTT(UAS.android) && !isTT(UAS.safari) && !isTT(UAS.insta) && refFor(null, null, true) === "tiktok" && refFor("youtube", null, true) === null && refFor(null, "search", true) === "search",
    "tiktok app browser: its user agent counts the visit as tiktok when the link has no tag or referrer", { uaLine: !!uaLine, refLine: !!refLine });
  const hiSrc = (deckSrc.match(/\/\/ Welcome strip for TikTok arrivals[\s\S]*?\n  \}\)\(\);/) || [])[0];
  const strip = (o) => {
    let added = null;
    const ss = { "cc-tt": o.tt ? "1" : null }, ls = { "cc-tt-hi": o.hid ? "1" : null }, el = { setAttribute() {}, querySelector: () => ({ addEventListener() {} }) };
    vm.runInNewContext(hiSrc || "", { sessionStorage: { getItem: (k) => ss[k] }, localStorage: { getItem: (k) => ls[k], setItem() {} }, location: { pathname: o.path || "/" },
      document: { querySelector: (q) => (q === ".player-page" && o.game ? {} : null), documentElement: { hasAttribute: () => !!o.landing }, body: { appendChild: (e) => { added = e; } }, createElement: () => el } });
    return !!added && /desktop-takeover/.test(added.innerHTML || "");
  };
  ok(hiSrc && strip({ tt: 1 }) && strip({ tt: 1, path: "/games/" }) && !strip({}) && !strip({ tt: 1, hid: 1 }) && !strip({ tt: 1, game: 1, path: "/games/crash/" }) &&
    !strip({ tt: 1, path: "/games/desktop-takeover/" }) && !strip({ tt: 1, landing: 1 }), "tiktok welcome strip: only on a tiktok visit, not after hiding, not on game pages, the hook game or under the landing card");
  // one tap to playing: the card leaves a flag, cc.autostart() reads it once for that game only (smol-brains honors it)
  const sdkSrc = await (await get("/games/cc-sdk.js")).text();
  const autoFn = (sdkSrc.match(/function autostart\(\) \{[\s\S]*?\n  \}/) || [])[0];
  const runAuto = (stored, path) => {
    const box = { store: { "cc-autostart": stored }, out: [] };
    box.sessionStorage = { getItem: (k) => box.store[k] ?? null, removeItem: (k) => { delete box.store[k]; } };
    vm.runInNewContext(`var saveGame = ${JSON.stringify(path)}; ${autoFn}; out.push(autostart(), autostart());`, box);
    return box.out.join(",");
  };
  const fresh = JSON.stringify({ game: "smol-brains", t: Date.now() });
  const autoGot = { once: runAuto(fresh, "smol-brains"), other: runAuto(fresh, "crash"), stale: runAuto(JSON.stringify({ game: "smol-brains", t: Date.now() - 600000 }), "smol-brains"), none: runAuto(undefined, "smol-brains") };
  const smolUi = await (await get("/games/smol-brains/play/js/ui.js")).text();
  ok(autoFn && autoGot.once === "true,false" && autoGot.other === "false,false" && autoGot.stale === "false,false" && autoGot.none === "false,false"
    && /cc-autostart/.test((await (await get("/games/hub.js")).text())) && /cc\.autostart\(\)/.test(smolUi) && (sdkSrc.match(/autostart: saveApi\.autostart/g) || []).length === 2,
    "social landing: the card's tap skips the game's title screen (cc.autostart: once, that game only, fresh)", autoGot);
}
r = await (await post("/api/follow", { platform: "tiktok", slot: "hub-card", anon })).json();
ok(r.ok && r.test === true, "follow click accepted (smoke traffic not stored)", r);
r = await post("/api/follow", { platform: "myspace", slot: "hub-card", anon });
ok(r.status === 400, "follow click: unknown platform refused", r.status);
r = await post("/api/follow", { platform: "x", slot: "popup", anon });
ok(r.status === 400, "follow click: unknown slot refused", r.status);
r = await post("/api/dare/" + dare.id + "/shared", { how: "carrier pigeon" });
ok(r.status === 400, "unknown share method refused", r.status);
r = await post("/api/dare/nosuchdare1/shared", { how: "share" });
ok(r.status === 404, "can't mark a missing dare as sent", r.status);
const p7 = rid();
await post("/api/events", { anon: anon2, events: [{ t: "start", id: p7, game: "crash", v: "1" }] });
await new Promise((res) => setTimeout(res, 1200));
r = await (await post("/api/events", { anon: anon2, events: [{ t: "end", id: p7, game: "crash", score: 47, dur: 1200, completed: true }] })).json();
ok(r.results?.[p7]?.prev_best === 45 && r.results[p7].best === 47, "a run reports the previous best (45 → 47 is a new best)", r.results?.[p7]);
const anon3 = "smoke3" + rid(), p8 = rid();
await post("/api/events", { anon: anon3, events: [{ t: "start", id: p8, game: "crash", v: "1" }] });
await new Promise((res) => setTimeout(res, 1200));
r = await (await post("/api/events", { anon: anon3, events: [{ t: "end", id: p8, game: "crash", score: 12, dur: 1200, completed: true }] })).json();
ok(r.results?.[p8]?.accepted && r.results[p8].prev_best === null, "a first run has no previous best (no 'new best' prompt)", r.results?.[p8]);
r = await (await post("/api/dare", { play_id: p7, anon: anon2, source: "best" })).json();
ok(r.ok, "dare made from the new-best prompt");
const bestDare = r.id;
r = await (await post("/api/dare/" + bestDare + "/shared", { how: "card" })).json();
ok(r.ok, "dare sent as a share card");
r = await (await post("/api/dare/" + bestDare + "/shared", { how: "download" })).json();
ok(r.ok, "a downloaded share card counts as a send method");
// link previews: game pages carry a card; dare links get "can you beat N?" tags from the dare itself
let page = await (await get("/games/crash/")).text();
ok(/\/games\/crash\/og\.png(\?v=\d+)?"/.test(page) && !page.includes("can you beat"), "game page has its og card");
page = await (await get("/games/crash/?vs=99999&from=liar&d=" + dare.id)).text();
ok(/property="og:title" content="can you beat 40 on crash?\? from smokey"/.test(page) && page.includes("/games/crash/dare/" + dare.id + ".png\""), "dare link preview uses the verified score (and the dare's own card)", page.match(/og:title" content="[^"]*"/));
// filter links: /games/?vibe=puzzle arrives filtered, with its own title and link preview
page = await (await get("/games/?vibe=puzzle")).text();
ok(/<title>puzzle games: play online/.test(page) && /property="og:title" content="\d+ puzzle games/.test(page) && /<li class="game-card" hidden><a class="game-card-inner game-link" href="\/games\/crash\/"/.test(page) && /<li class="game-card"><a class="game-card-inner game-link" href="\/games\/fathom\/"/.test(page), "hub filter link is filtered on the server");
page = await (await get("/games/?vibe=nope")).text();
ok(/<title>online games, no download/.test(page) && !/<li class="game-card" hidden>/.test(page), "unknown vibe serves the plain hub");
// search: every game page carries VideoGame JSON-LD, a how-to-play card and a "games like X" row of links
page = await (await get("/games/fathom/")).text();
const ld = JSON.parse((page.match(/<script type="application\/ld\+json">(.*?)<\/script>/) || [, "{}"])[1]);
ok(ld["@graph"]?.[0]?.["@type"] === "VideoGame" && ld["@graph"][0].name === "fathom" && ld["@graph"][0].offers?.price === "0", "game page has VideoGame JSON-LD", ld["@graph"]?.[0]?.name);
ok(/how to play fathom/.test(page) && /class="vibe-link" href="\/games\/puzzle\/"/.test(page) && /<li>tap or click the enemy sea to fire<\/li>/.test(page), "game page has a how-to-play card");
// "questions about X": the visible <details> and the FAQPage JSON-LD say the same number of things
const faqLd = (ld["@graph"] || []).find((x) => x["@type"] === "FAQPage");
const faqBox = (page.match(/<section class="about-card game-faq"[\s\S]*?<\/section>/) || [""])[0];
const faqN = (faqBox.match(/<details/g) || []).length;
ok(/questions about fathom/.test(faqBox) && faqN >= 4 && faqLd?.mainEntity?.length === faqN && /do i need to download fathom\?/.test(faqBox), "game page has a questions block matching its FAQPage JSON-LD", faqN + "/" + faqLd?.mainEntity?.length);
// the breadcrumb names the game (not its slug), and the "new" chip shows exactly when games.json's added date says so
{
  const mp = await (await get("/games/microwave-panic/")).text();
  const cat = (await (await get("/games/games.json")).json()).games || [];
  const mpg = cat.find((x) => x.slug === "microwave-panic"), fresh = mpg && Date.now() - Date.parse(mpg.added) < 14 * 86400000;
  ok(/aria-current="page">microwave panic</.test(mp) && /player-new/.test(mp) === !!fresh, "game page breadcrumb names the game; the new chip follows the 14-day rule", fresh);
  const pjs = await (await get("/games/player.js")).text(), gcss = await (await get("/games/games.css")).text();
  const fxHub = await (await get("/assets/fx.js")).text();
  ok(!/[^.\w]history\.replaceState/.test(fxHub), "fx.js writes the hub filter to the address through window.history (its own history() reader shadows the global)");
  ok(pjs.includes("ghost-bus|") && pjs.includes("tool-results") && pjs.includes('"quiet"') && gcss.includes(".tool-results"), "results card: quiet games get a bar button, and play again restarts ghost bus");
  ok(pjs.includes("fs-tap-go") && pjs.includes("cc-fs-here") && /\(vs\|d\)=/.test(pjs) && gcss.includes(".fs-tap {"), "phones get 'tap to play full screen' (not on dare links)");
  const fxJs = await (await get("/assets/fx.js")).text();
  ok(fxJs.includes("hub-gary") && fxJs.includes("function garyLine") && gcss.includes(".hub-gary {"), "searching gary on the games hub gets an answer from gary");
}
const like = (page.match(/<section class="more-games"[^>]*>[\s\S]*?<\/section>/) || [""])[0];
ok(/games like fathom/.test(like) && (like.match(/class="game-card-inner game-link"(?: style="[^"]*")? href="\/games\/[a-z0-9-]+\/"/g) || []).length === 3 && !like.includes('href="/games/fathom/"') && !/^<section[^>]*hidden/.test(like), "game page links 3 games like it (not itself)");
r = await get("/games/fathom/play/");
ok(r.ok && !(await r.text()).includes("ld+json"), "game files under /play/ pass through untouched");
// launch SEO (read-only): bare game builds are noindex, game share cards carry alt text, the hub and homepage list
// every game as ItemList JSON-LD, and every public page has a share card
ok(/noindex/.test(r.headers.get("x-robots-tag") || ""), "game builds under /play/ are noindex", r.headers.get("x-robots-tag"));
ok(/property="og:image:alt" content="fathom: /.test(page) && /name="twitter:image:alt"/.test(page) && /property="og:image:width" content="1200"/.test(page), "game page share card has size and alt text");
{
  const ours = JSON.parse(readFileSync(new URL("../games/games.json", import.meta.url), "utf8")).games.filter((g) => g.made_by === "computer-cooked");
  for (const u of ["/", "/games/"]) {
    const html = await (await get(u)).text();
    const list = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => { try { return JSON.parse(m[1]); } catch (e) { return null; } }).find((d) => d && d["@type"] === "ItemList");
    ok(list && list.itemListElement.length === ours.length && list.itemListElement.every((x) => x.item?.["@type"] === "VideoGame" && x.item.url.startsWith("https://computercooked.com/games/")), u + " has an ItemList of every game", list && list.itemListElement.length);
  }
  const lacking = [];
  for (const u of ["/", "/games/", "/games/daily/", "/lab/", "/log/", "/champs/", "/about/", "/contact/", "/support/", "/merch/", "/surf/", "/privacy/", "/terms/"]) {
    const html = await (await get(u)).text();
    if (!/property="og:image" content="https:\/\//.test(html) || !/name="twitter:card" content="summary_large_image"/.test(html) || !/rel="canonical"/.test(html) || !/property="og:image:alt"/.test(html)) lacking.push(u);
  }
  ok(lacking.length === 0, "every public page has canonical, og:image (+alt) and a large twitter card", lacking);
}
// mood collections (src/collections.js, read-only): one server-rendered page per mood, each with its own canonical,
// an ItemList of its games (at least 2) and breadcrumbs; the slashless form redirects; other words still 404
for (const v of ["arcade", "puzzle", "chill", "quick", "rage"]) {
  r = await get(`/games/${v}/`);
  const html = await r.text();
  const lds = [...html.matchAll(/<script type="application\/ld\+json">(.*?)<\/script>/g)].map((m) => { try { return JSON.parse(m[1]); } catch (e) { return null; } });
  const list = lds.find((d) => d && d["@type"] === "ItemList"), crumbs = lds.find((d) => d && d["@type"] === "BreadcrumbList");
  const cards = (html.match(/<li class="game-card" data-slug="[a-z0-9-]+"/g) || []).length;
  ok(r.status === 200 && html.includes(`<link rel="canonical" href="https://computercooked.com/games/${v}/">`) && list && list.itemListElement.length >= 2 && list.itemListElement.length === cards &&
    crumbs?.itemListElement?.[2]?.item === `https://computercooked.com/games/${v}/` && /<title>[a-z]+ games online/.test(html) && /property="og:image:alt"/.test(html) && html.includes("ccPreview.attach"),
    `/games/${v}/ is a mood page: 200, canonical, ItemList of 2+ games, breadcrumbs`, { status: r.status, games: list && list.itemListElement.length, cards });
}
r = await fetch(base + "/games/arcade", { redirect: "manual" });
ok(r.status === 301 && new URL(r.headers.get("location"), base).pathname === "/games/arcade/", "/games/arcade redirects to /games/arcade/", r.status);
r = await get("/games/notamood/");
ok(r.status === 404, "an unknown /games/<word>/ is still a 404", r.status);
// installable web app: manifest, a service worker that's re-checked on every load, the offline page, and the
// manifest + pwa.js on the hub and every game page
{
  r = await get("/manifest.webmanifest");
  const man = await r.json().catch(() => null);
  ok(r.ok && /manifest\+json/.test(r.headers.get("content-type") || "") && man?.start_url?.startsWith("/games/") && man.display === "standalone" &&
    man.icons?.some((i) => i.sizes === "512x512" && i.purpose === "maskable") && man.icons.some((i) => i.sizes === "192x192"), "web app manifest", man && { start: man.start_url, icons: man.icons?.length });
  r = await get("/sw.js");
  const sw = await r.text();
  ok(r.ok && /no-cache/.test(r.headers.get("cache-control") || "") && /\/api\//.test(sw) && /addEventListener\("fetch"/.test(sw), "service worker served uncached, leaves /api alone", r.headers.get("cache-control"));
  for (const u of ["/games/offline", "/assets/pwa.js", "/games/share-card.js", "/assets/icon-192.png", "/assets/icon-512.png", "/assets/icon-maskable-512.png"]) {
    r = await get(u);
    ok(r.status === 200, "pwa file " + u, r.status);
  }
  const hub = await (await get("/games/")).text(), gp = await (await get("/games/pixel-purge/")).text();
  ok([hub, gp].every((h) => h.includes('rel="manifest"') && h.includes("/assets/pwa.js")) && hub.includes('id="install-card"'), "hub and game pages link the manifest and pwa.js (hub has the install card)");
}

// embed kit: a bare player any site can frame, with a credit link; the game page carries the snippet
ok(/class="embed-code"[^>]*>&lt;iframe src=&quot;https:\/\/computercooked\.com\/games\/fathom\/embed\/&quot;/.test(page) && /Play fathom&lt;\/a&gt; on/.test(page), "game page has the embed snippet with a credit link");
r = await get("/games/fathom/embed/");
page = await r.text();
ok(r.ok && r.headers.get("content-security-policy") === "frame-ancestors *" && !r.headers.get("x-frame-options") && page.includes('src="/games/fathom/play/"') && page.includes('href="https://computercooked.com/games/fathom/"') && page.includes('name="robots" content="noindex"'), "embed player: frameable anywhere, credit link, noindex");
r = await get("/games/fathom/play/");
ok(r.headers.get("content-security-policy") === "frame-ancestors *", "the game inside the embed may sit under any site", r.headers.get("content-security-policy"));
r = await get("/games/fathom/");
ok(r.headers.get("x-frame-options") === "DENY", "the full game page still can't be framed");
r = await get("/games/crash/embed/");
ok(r.ok && (await r.text()).includes('src="/games/crash/play/"'), "CRASH embeds its standalone /play/ build", r.status);
r = await get("/games/crash/play/");
ok(r.ok && r.headers.get("content-security-policy") === "frame-ancestors *" && (await r.text()).includes("crash.js"), "CRASH /play/ is served and frameable");
page = await (await get("/games/crash/")).text();
ok(page.includes('class="about-card embed-card"') && page.includes('src="/games/crash/play/"') && /how to play crash/.test(page) && page.includes("<li>coffee −11°, fans −24°.</li>") && /data-version="2(\.\d+)*"/.test(page),
  "CRASH is a standard player page: /play/ iframe, how-to with its tips, embed card, v2.x");
r = await get("/games/crash/crash.js");
ok(r.status === 404, "the old inline CRASH script is gone", r.status);
r = await get("/games/crash/window/");
page = await r.text();
ok(r.ok && r.headers.get("content-security-policy") === "frame-ancestors 'self'" && page.includes('src="/games/crash/play/"') && !page.includes("embed-brand") && page.includes("window.parent = window"), "play-it-here window player: only our pages may frame it, no credit link", r.status);
{
  const hubHtml = await (await get("/games/")).text(), qp = await get("/assets/quickplay.js"), qpSrc = await qp.text();
  ok(hubHtml.includes('src="/assets/quickplay.js"') && qp.ok && qpSrc.includes("/window/") && qpSrc.includes("showModal"), "hub loads quick play (try a game in a window)", qp.status);
}
r = await get("/games/nope-not-a-game/embed/");
ok(r.status === 404, "unknown games have no embed", r.status);
r = await (await post("/api/events", { anon: "smokee" + rid(), ref: "embed", events: [{ t: "start", id: rid(), game: "fathom", v: "1" }] })).json();
ok(r.ok, "plays from embeds are accepted with ref embed");

r = await (await get("/api/stats")).json();
// smoke plays are test traffic and never counted, so only the shape is checked here
ok(r.ok && Array.isArray(r.games) && !r.games.some((g) => /^smoke/i.test(g.anon || "")), "stats");

// game of the week: a real game, never the weekly challenge's game
r = await (await get("/api/featured")).json();
const chNow = (await (await get("/api/challenge")).json()).challenge;
ok(r.ok && r.featured?.game && r.featured.title && r.featured.game !== chNow?.game && ["metrics", "rotation"].includes(r.featured.basis), "game of the week (not the challenge game)", r.featured && { game: r.featured.game, basis: r.featured.basis, reason: r.featured.reason, challenge: chNow?.game });

// weekly challenge share card: /games/<game>/challenge/<week>.png, and ?wc=<week> links point their preview at it
if (chNow?.week && chNow.game) {
  const cc = await get(`/games/${chNow.game}/challenge/${chNow.week}.png`), cb = new Uint8Array(await cc.arrayBuffer());
  const cdv = new DataView(cb.buffer);
  ok(cc.status === 200 && cc.headers.get("content-type") === "image/png" && cdv.getUint32(16) === 1200 && cdv.getUint32(20) === 630, "the weekly challenge share card is a 1200x630 png", cc.status + " " + cb.length);
  const wp = await (await get(`/games/${chNow.game}/?wc=${chNow.week}`)).text();
  ok(wp.includes(`/games/${chNow.game}/challenge/${chNow.week}.png"`) && /og:title" content="weekly challenge: score [\d,.]+\+ on /.test(wp), "a challenge link's preview uses the challenge card", wp.match(/og:title" content="[^"]*"/));
  const other = chNow.game === "fathom" ? "crash" : "fathom";
  const wr = await fetch(base + `/games/${other}/challenge/${chNow.week}.png`, { redirect: "manual" });
  ok(wr.status === 302 && /\/og\.png$/.test(wr.headers.get("location") || ""), "a challenge card only draws for that week's game", wr.status);
  const np = await (await get(`/games/${other}/?wc=${chNow.week}`)).text();
  ok(!np.includes("/challenge/"), "a challenge link for the wrong game gets the plain preview");
  const pjs2 = await (await get("/games/platform.js")).text();
  ok(pjs2.includes("cc-ch-share") && pjs2.includes("utm_medium=challenge"), "the challenge line has a share button");
  const dk = await (await get("/assets/deck.js")).text();
  ok(pjs2.includes('"cc-week"') && pjs2.includes("function weekLog") && dk.includes("stats-week") && dk.includes("/me/recap-card.js"), "guests: the week is kept on the device and the player card can share it");
  ok(pjs2.includes("cc-week-line") && pjs2.includes("your week here"), "game pages show your week on that game");
} else ok(false, "this week's challenge for the share card check", chNow);

if (!local) console.log("SKIP (live: no accounts) signup, login, xp, profiles, saves, friends, dares by accounts, referrals, delete account");
else {
  let u = "smoke" + Math.floor(Math.random() * 1e6);
  r = await (await post("/api/auth/signup", { username: u, password: "pw-for-smoke-1", birth_year: 2015, birth_month: 1 })).json();
  ok(r.under13 === true, "under-13 gets no account", r);
  r = await post("/api/auth/signup", { username: "fuckface", password: "pw-for-smoke-1", birth_year: 2000, birth_month: 1 });
  ok(r.status === 400, "bad username filtered");
  r = await post("/api/auth/signup", { username: u, password: "pw-for-smoke-1", birth_year: 2000, birth_month: 1, anon });
  let cookie = (r.headers.get("set-cookie") || "").split(";")[0];
  ok(r.ok && /HttpOnly/i.test(r.headers.get("set-cookie") || ""), "signup sets httpOnly cookie");
  // K-0030 step 5: recovery codes (8, shown once at sign-up, each works once) and passkeys
  {
    const sb = await r.json();
    const codes = sb.recovery_codes || [];
    ok(codes.length === 8 && codes.every((c) => /^[0-9a-hjkmnp-tv-z]{4}-[0-9a-hjkmnp-tv-z]{4}-[0-9a-hjkmnp-tv-z]{4}$/.test(c)) && new Set(codes).size === 8, "signup returns 8 recovery codes", codes.length);
    let rc = await (await get("/api/me/recovery", { cookie })).json();
    ok(rc.ok && rc.left === 8, "8 recovery codes left", rc);
    rc = await post("/api/auth/recover", { username: u, code: "0000-0000-0000", password: "pw-for-smoke-1" });
    ok(rc.status === 401, "recover: wrong code refused", rc.status);
    rc = await post("/api/auth/recover", { username: u, code: " " + codes[0].toUpperCase().replace(/-/g, " ") + " ", password: "pw-for-smoke-1" });
    const rcBody = await rc.json();
    ok(rc.ok && rcBody.left === 7 && /HttpOnly/i.test(rc.headers.get("set-cookie") || ""), "recover: a code (any case/spacing) resets the password and logs in", rcBody);
    ok((await (await get("/api/me", { cookie })).json()).user === null, "recover: logs out other sessions");
    cookie = (rc.headers.get("set-cookie") || "").split(";")[0];
    rc = await post("/api/auth/recover", { username: u, code: codes[0], password: "pw-for-smoke-1" });
    ok(rc.status === 401, "recover: a used code stops working", rc.status);
    rc = await post("/api/me/recovery", { password: "wrong-password" }, { cookie });
    ok(rc.status === 401, "new recovery codes need the password", rc.status);
    rc = await (await post("/api/me/recovery", { password: "pw-for-smoke-1" }, { cookie })).json();
    ok(rc.ok && rc.codes.length === 8 && !rc.codes.includes(codes[1]), "new recovery codes made", rc.codes && rc.codes.length);
    rc = await post("/api/auth/recover", { username: u, code: codes[1], password: "pw-for-smoke-1" });
    ok(rc.status === 401, "recover: old codes stop working after new ones are made", rc.status);
    rc = await (await get("/api/me/export", { cookie })).json();
    ok(/^8 unused/.test(rc.recovery_codes) && !JSON.stringify(rc).includes(codes[2]), "export counts recovery codes without showing them", rc.recovery_codes);

    // passkeys: a software P-256 key plays the authenticator
    const { generateKeyPairSync, createHash, sign } = await import("node:crypto");
    const b64u = (b) => Buffer.from(b).toString("base64url");
    const sha = (b) => createHash("sha256").update(b).digest();
    const { publicKey, privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    const credId = b64u(Buffer.from(rid()));
    const host = new URL(base).hostname, origin = new URL(base).origin;
    const authData = (flags, count) => { const c = Buffer.alloc(4); c.writeUInt32BE(count); return Buffer.concat([sha(host), Buffer.from([flags]), c]); };
    let pk = await post("/api/me/passkey/options", { password: "wrong-password" }, { cookie });
    ok(pk.status === 401, "adding a passkey needs the password", pk.status);
    pk = await (await post("/api/me/passkey/options", { password: "pw-for-smoke-1" }, { cookie })).json();
    ok(pk.ok && pk.publicKey.rp.id === host && pk.publicKey.authenticatorSelection.residentKey === "required", "passkey options", pk.publicKey && pk.publicKey.rp);
    const regCd = b64u(JSON.stringify({ type: "webauthn.create", challenge: pk.publicKey.challenge, origin }));
    const reg = { id: credId, clientDataJSON: regCd, authenticatorData: b64u(authData(0x45, 0)), publicKey: b64u(publicKey.export({ type: "spki", format: "der" })), alg: -7, label: "smoke key" };
    pk = await (await post("/api/me/passkey", reg, { cookie })).json();
    ok(pk.ok && pk.passkeys.length === 1 && pk.passkeys[0].label === "smoke key", "passkey added", pk);
    pk = await post("/api/me/passkey", reg, { cookie });
    ok(pk.status === 400, "a passkey challenge works once", pk.status);
    const assertion = async (count, tamper) => {
      const o = await (await post("/api/auth/passkey/options", {})).json();
      const cd = Buffer.from(JSON.stringify({ type: "webauthn.get", challenge: o.publicKey.challenge, origin }));
      const ad = authData(0x05, count);
      const sig = sign("sha256", Buffer.concat([ad, sha(cd)]), privateKey); // DER, like a real authenticator
      return { id: credId, clientDataJSON: b64u(cd), authenticatorData: b64u(tamper ? authData(0x05, count + 1) : ad), signature: b64u(sig) };
    };
    let as = await assertion(1);
    pk = await post("/api/auth/passkey", as);
    const pkBody = await pk.json();
    ok(pk.ok && pkBody.user?.username === u && /HttpOnly/i.test(pk.headers.get("set-cookie") || ""), "passkey log-in", pkBody.user);
    pk = await post("/api/auth/passkey", as);
    ok(pk.status === 401, "a passkey log-in can't be replayed", pk.status);
    pk = await post("/api/auth/passkey", await assertion(5, true));
    ok(pk.status === 401, "a passkey log-in with a bad signature is refused", pk.status);
    pk = await post("/api/auth/passkey", await assertion(1));
    ok(pk.status === 401, "a passkey counter that doesn't go up is refused", pk.status);
    pk = await (await post("/api/me/passkey/delete", { id: credId }, { cookie })).json();
    ok(pk.ok && pk.passkeys.length === 0, "passkey removed", pk);
    pk = await post("/api/auth/passkey", await assertion(9));
    ok(pk.status === 401, "a removed passkey can't log in", pk.status);
  }
  r = await (await get("/api/me", { cookie })).json();
  ok(r.user?.username === u, "me after signup");
  // K-0030 step 3: username changes: password needed, once per 30 days, old name held and redirected, boards follow
  {
    const nu = "smokeR" + Math.floor(Math.random() * 1e6);
    r = await post("/api/me/username", { username: nu, password: "wrong-password" }, { cookie });
    ok(r.status === 401, "rename needs the password", r.status);
    r = await (await post("/api/me/username", { username: nu, password: "pw-for-smoke-1" }, { cookie })).json();
    ok(r.ok && r.username === nu && r.next_change > Date.now() + 29 * 86400000, "rename works and sets the 30-day wait", r);
    const old = u; u = nu;
    r = await (await get("/api/u/" + old)).json();
    ok(r.moved === nu, "old profile link points to the new name", r);
    r = await post("/api/me/username", { username: nu + "x", password: "pw-for-smoke-1" }, { cookie });
    ok(r.status === 429, "a second rename within 30 days waits", r.status);
    r = await (await post("/api/me/username", { username: nu.toLowerCase(), password: "pw-for-smoke-1" }, { cookie })).json();
    ok(r.ok, "changing only capitals is always allowed", r);
    u = r.username || u;
    r = await (await get("/api/me", { cookie })).json();
    ok(r.user?.username === u, "me shows the new name");
  }
  // level unlocks: an account can't wear or use cosmetics above its level (sign-up replays this device's guest runs, K-0030 step 1)
  r = await (await get("/api/me/profile", { cookie })).json();
  ok(r.level >= 1 && r.level < 8 && r.cosmetics?.length >= 5 && r.cosmetics.every((c) => c.unlocked === (c.level <= r.level)), "cosmetics listed, unlocked up to the account's level", r.cosmetics?.map((c) => c.id + "@" + c.level));
  r = await post("/api/me/avatar", { avatar: "x:happy-1-0-halo" }, { cookie });
  ok(r.status === 403, "locked accessory refused", r.status);
  r = await post("/api/me/avatar", { avatar: "x:happy-1-0-cap" }, { cookie });
  ok(r.ok, "free accessory still works");
  // K-0030 step 4: new free parts work, new locked parts (moods, colours) wait for their level
  r = await post("/api/me/avatar", { avatar: "x:happy-1-0-beanie" }, { cookie });
  ok(r.ok, "new free accessory (beanie) works");
  r = await post("/api/me/avatar", { avatar: "x:sleepy-0-0-none" }, { cookie });
  ok(r.status === 403, "locked mood refused (sleepy, level 22)", r.status);
  r = await post("/api/me/avatar", { avatar: "x:happy-11-0-none" }, { cookie });
  ok(r.status === 403, "locked screen colour refused (sky, level 23)", r.status);
  r = await post("/api/me/avatar", { avatar: "x:happy-12-0-none" }, { cookie });
  ok(r.status === 400, "unknown screen colour refused", r.status);
  r = await post("/api/me/avatar", { avatar: "x:happy-1-0-cap" }, { cookie });
  r = await post("/api/me/profile", { theme: "gold" }, { cookie });
  ok(r.status === 403, "locked profile color refused", r.status);
  r = await post("/api/me/profile", { frame: "golden" }, { cookie });
  ok(r.status === 403, "locked avatar frame refused", r.status);
  r = await post("/api/me/profile", { frame: "sparkly" }, { cookie });
  ok(r.status === 400, "unknown avatar frame refused", r.status);
  r = await (await post("/api/me/favorite", { game: "crash", on: true }, { cookie })).json();
  ok(r.ok, "favorite");
  r = await (await get("/api/me/summary", { cookie })).json();
  ok(r.ok && r.favorites.includes("crash") && r.streak >= 1 && r.recent.some((x) => x.game === "crash"), "summary: favorite, streak, recent (anon plays linked)", { streak: r.streak, recent: r.recent });
  ok(typeof r.streak_saved === "boolean", "summary says whether a streak saver was used", r.streak_saved);
  r = await post("/api/auth/login", { username: u, password: "wrong-password" });
  ok(r.status === 401, "wrong password refused");
  // K-0030 step 1: a guest's runs on another device earn real xp when they log in there (the server replays the plays)
  const anon2 = "smoke-" + rid(), g2 = rid();
  await post("/api/events", { anon: anon2, events: [{ t: "start", id: g2, game: "crash", v: "1" }] });
  const g2r = await (await post("/api/events", { anon: anon2, events: [{ t: "end", id: g2, game: "crash", score: 40, dur: 12000, completed: true }] })).json();
  ok(g2r.results?.[g2]?.xp === undefined && g2r.results?.[g2]?.players >= 1, "guest run: no server xp, but rank and players for the device preview", g2r.results?.[g2]);
  r = await post("/api/auth/login", { username: u, password: "pw-for-smoke-1", anon: anon2 });
  const lx = (await r.clone().json()).xp;
  ok(r.ok && lx && lx.replayed === 1 && lx.gained >= 10, "login replays guest plays for real xp", lx && { gained: lx.gained, replayed: lx.replayed, level: lx.level });
  // K-0030 step 6: Daily 3 pays +60 once a day when all three are finished; weekly xp board across games
  {
    const run = async (game) => {
      const id = rid();
      await post("/api/events", { anon, events: [{ t: "start", id, game, v: "1" }] }, { cookie });
      return (await (await post("/api/events", { anon, events: [{ t: "end", id, game, dur: 15000, completed: true }] }, { cookie })).json()).results?.[id]?.xp;
    };
    const d3 = (x) => (x?.parts || []).find((p) => p.kind === "daily3");
    const a1 = await run("crash-test-daily"), a2 = await run("desktop-jam");
    ok(a1 && a2 && !d3(a1) && !d3(a2), "daily 3: no bonus before all three are done");
    const a3 = await run("fathom");
    ok(d3(a3)?.xp === 60, "daily 3: finishing all three pays +60", a3?.parts);
    const a4 = await run("fathom");
    ok(a4 && !d3(a4), "daily 3: the bonus pays once a day");
    let wk = await (await get("/api/xp/week", { cookie })).json();
    const mine = wk.rows?.find((x) => x.me);
    ok(wk.ok && /^\d{4}-W\d\d$/.test(wk.week) && wk.resets_at > Date.now() && (mine ? mine.xp >= 60 && mine.u === u : wk.you?.xp >= 60), "weekly xp board shows this account", mine || wk.you);
    wk = await (await get("/api/xp/week")).json();
    ok(wk.ok && wk.you === null && wk.rows.every((x) => !x.me && x.u && typeof x.level === "number"), "weekly xp board for guests: rows, no 'you'");
    // game of the day (src/gotd.js): today's pick pays its play xp twice ("gotd" part); other games don't; home shows it
    const gd = await (await get("/api/gotd")).json();
    ok(gd.ok && gd.game && /^\d{4}-\d\d-\d\d$/.test(gd.day) && Date.parse(gd.ends_at) > Date.now() && !["crash-test-daily", "desktop-jam", "fathom"].includes(gd.game),
      "game of the day: /api/gotd names today's pick (never a daily 3 game)", gd);
    if (gd.game) {
      const b = await run(gd.game), bp = (b?.parts || []).find((p) => p.kind === "play"), bg = (b?.parts || []).find((p) => p.kind === "gotd");
      ok(bp && bg && bg.xp === bp.xp, "game of the day: a run pays its play xp twice", b?.parts);
      const o = await run(gd.game === "crash" ? "bellchain" : "crash");
      ok(o && !(o.parts || []).some((p) => p.kind === "gotd"), "game of the day: other games pay no bonus", o?.parts);
      const again = await (await get("/api/gotd")).json();
      ok(again.game === gd.game, "game of the day: the pick holds all day");
      const home = await (await get("/")).text();
      ok(new RegExp(`id="home-gotd" href="/games/${gd.game}/\\?ref=gotd"`).test(home) && /game of the day <b>2x xp<\/b>/.test(home), "home shows the game of the day card");
    }
  }
  // XP and levels (slice B): a logged-in 12s run of CRASH
  const ev = (events) => post("/api/events", { anon, events }, { cookie }).then((x) => x.json());
  const run = async (dur, score) => { const id = rid(); await ev([{ t: "start", id, game: "crash" }]); return { id, r: await ev([{ t: "end", id, game: "crash", score, dur, completed: true }]) }; };
  let x = await run(12000, 40);
  const xp1 = x.r.results?.[x.id]?.xp;
  // first-play and today's streak xp were already paid by the replay above, so this run pays the play xp
  ok(xp1 && xp1.gained >= 10 && xp1.parts.some((p) => p.kind === "play") && !xp1.parts.some((p) => p.kind === "first"), "xp: base for the run (first + streak not paid twice)", xp1 && { gained: xp1.gained, level: xp1.level, title: xp1.title, parts: xp1.parts.map((p) => p.kind + ":" + p.xp) });
  r = await ev([{ t: "end", id: x.id, game: "crash", score: 40, dur: 12000, completed: true }]);
  ok(!r.results?.[x.id], "xp: an ended play can't be paid twice");
  x = await run(4000, 10);
  ok(x.r.results?.[x.id]?.xp === null, "xp: runs under 10s earn nothing");
  x = await run(12000, 999999);
  ok(x.r.results?.[x.id]?.xp === null, "xp: out-of-bounds score earns nothing");
  let capped = false;
  // xp per run depends on where 40 sits on the board, so keep running until the 150 cap bites
  for (let i = 0; i < 15 && !capped; i++) { x = await run(12000, 40); capped = (x.r.results?.[x.id]?.xp?.parts || []).some((p) => p.kind === "cap"); }
  ok(capped, "xp: per-game daily cap");
  r = await ev([{ t: "achieve", id: rid(), game: "crash", ach: "not_a_real_one" }]);
  ok(r.ok && r.achievements.length === 0, "achievements: undeclared ids ignored");
  r = await (await post("/api/feedback", { game: "crash", rating: 1, text: "smoke test, ignore", tester, anon }, { cookie })).json();
  ok(r.achievements?.[0]?.id === "rate_game", "achievement: critic.exe for rating a game");
  r = await (await get("/api/me", { cookie })).json();
  ok(r.user?.level >= 1 && r.user.xp > 0 && r.user.title, "me: level + xp", { level: r.user?.level, xp: r.user?.xp, title: r.user?.title });
  r = await (await get("/api/me/summary", { cookie })).json();
  ok(r.xp?.xp > 0 && r.xp_history.length > 0 && r.achievements.some((a) => a.id === "rate_game" && a.unlocked_at), "summary: xp, history, achievements");
  // weekly recap on /me
  r = await (await get("/api/me/recap?week=this", { cookie })).json();
  const rc = r.recap;
  ok(rc?.runs > 0 && rc.xp > 0 && rc.complete === false && rc.days >= 1 && rc.top?.game && rc.achievements_total >= 1 && rc.achievements.length >= 1, "weekly recap: this week so far", rc && { runs: rc.runs, xp: rc.xp, top: rc.top });
  ok(rc && "challenge" in rc && (rc.challenge === null || (typeof rc.challenge.done === "boolean" && rc.challenge.game && rc.challenge.title)), "weekly recap carries the week's challenge result", rc && rc.challenge);
  const meHtml = await (await get("/me/")).text(), meJs = await (await get("/me/me.js")).text(), rcJs = await (await get("/me/recap-card.js")).text();
  ok(meHtml.includes('id="recap-share"') && meJs.includes("/me/recap-card.js") && rcJs.includes("window.ccRecapCard"), "/me has 'share my week' and its card drawer");
  r = await (await get("/api/me/recap", { cookie })).json();
  ok(r.ok && r.recap === null, "weekly recap: empty for the week before the account existed", r.recap);
  ok((await get("/api/me/recap")).status === 401, "weekly recap needs a login");

  // profiles + settings (slice C)
  const prof = (b) => post("/api/me/profile", b, { cookie });
  r = await prof({ bio: "you are a f4gg0t" });
  ok(r.status === 400, "profile: rude bio refused", r.status);
  r = await prof({ display_name: "admin" });
  ok(r.status === 400, "profile: reserved display name refused", r.status);
  r = await prof({ badges: ["site:streak_7"] });
  ok(r.status === 400, "profile: can't pin a locked badge", r.status);
  r = await (await prof({ display_name: "Smoke Tester", bio: "i love peacocks and spicy food", fav_game: "crash", badges: ["site:rate_game"], theme: "ice", public: true })).json();
  ok(r.ok && r.profile.display_name === "Smoke Tester" && r.profile.badges[0] === "site:rate_game", "profile: save");
  // profile frames: the xp runs above got this account past level 2, so the pixel frame is unlocked now
  r = await (await prof({ frame: "pixel" })).json();
  ok(r.ok && r.profile.frame === "pixel", "avatar frame: unlocked one saved", r);
  r = await prof({ frame: "golden" });
  ok(r.status === 403, "avatar frame: level 25 one still locked", r.status);
  r = await (await get("/api/me/profile", { cookie })).json();
  ok(r.profile.frame === "pixel" && r.cosmetics.some((c) => c.kind === "frame" && c.id === "pixel" && c.unlocked), "avatar frame read back, listed as unlocked");
  r = await (await post("/api/me/avatar", { avatar: "x:happy-2-0-cap" }, { cookie })).json();
  ok(r.ok, "avatar: built face accepted");
  r = await post("/api/me/avatar", { avatar: "x:happy-12-0-cap" }, { cookie });
  ok(r.status === 400, "avatar: bad built face refused", r.status);
  r = await (await get("/api/u/" + u)).json();
  ok(r.ok && r.display_name === "Smoke Tester" && r.badges[0]?.id === "rate_game" && r.highs.some((h) => h.game === "crash") && r.level >= 1 && r.frame === "pixel", "public profile (with frame)", { level: r.level, title: r.title, badges: r.badges?.length, highs: r.highs?.length });
  await prof({ public: false });
  r = await (await get("/api/u/" + u)).json();
  ok(r.private === true && r.bio === undefined && r.highs === undefined && r.frame === "pixel", "public profile: private hides details, keeps the frame");
  r = await get("/u/" + u);
  ok(r.ok && /u\.js/.test(await r.text()), "/u/<name> page served", r.status);
  r = await get("/api/u/nobody_here_123");
  ok(r.status === 404, "public profile: unknown is 404", r.status);
  r = await post("/api/me/email", { email: "not-an-email" }, { cookie });
  ok(r.status === 400, "email: bad address refused", r.status);
  r = await (await post("/api/me/email", { email: "Smoke@Example.com", news: true }, { cookie })).json();
  ok(r.ok && r.email === "smoke@example.com" && r.email_verified === false, "email: stored unverified");
  r = await (await get("/api/me/profile", { cookie })).json();
  ok(r.email === "smoke@example.com" && r.profile.public === false, "settings read back");
  r = await get("/api/me/export", { cookie });
  const exp = await r.json();
  ok(/attachment/.test(r.headers.get("content-disposition") || "") && exp.account?.username === u && !JSON.stringify(exp).includes("pass_hash") && exp.xp.length > 0 && exp.frame?.frame === "pixel", "export my data (no password hash, with frame)");
  r = await post("/api/me/password", { current: "wrong-one-1", next: "pw-for-smoke-2" }, { cookie });
  ok(r.status === 401, "password: wrong current refused", r.status);
  r = await (await post("/api/me/password", { current: "pw-for-smoke-1", next: "pw-for-smoke-2" }, { cookie })).json();
  ok(r.ok, "password: changed");
  r = await post("/api/auth/login", { username: u, password: "pw-for-smoke-1" });
  ok(r.status === 401, "password: old one stops working", r.status);
  r = await post("/api/auth/login", { username: u, password: "pw-for-smoke-2" });
  const c3 = (r.headers.get("set-cookie") || "").split(";")[0];
  ok(r.ok, "password: new one works");
  r = await (await post("/api/me/logout-all", {}, { cookie: c3 })).json();
  r = await (await get("/api/me", { cookie })).json();
  ok(r.ok && r.user === null, "log out everywhere ends other sessions");
  r = await post("/api/auth/login", { username: u, password: "pw-for-smoke-2" });
  cookie = (r.headers.get("set-cookie") || "").split(";")[0];
  await post("/api/me/password", { current: "pw-for-smoke-2", next: "pw-for-smoke-1" }, { cookie }); // back to the original for the rest

  // cloud saves (slice A)
  const put = (p, b, h = {}) => fetch(base + p, { method: "PUT", headers: { ...H, cookie, ...h }, body: JSON.stringify(b) });
  const t0 = Date.now();
  r = await (await put("/api/saves/smol-brains/main", { data: { seed: 7, savedAt: t0, hello: "smol" }, updated_at: t0, version: "1" })).json();
  ok(r.ok && r.save?.bytes > 0, "save to cloud", r.save);
  r = await (await get("/api/saves/smol-brains/main", { cookie })).json();
  ok(r.save?.data?.hello === "smol" && r.save.updated_at === t0, "load cloud save");
  r = await (await get("/api/me/summary", { cookie })).json();
  ok(r.saves?.some((s) => s.game === "smol-brains" && s.updated_at === t0), "summary lists cloud saves for jump back in", r.saves);
  r = await put("/api/saves/smol-brains/main", { data: { again: 1 } });
  r = await put("/api/saves/smol-brains/main", { data: { again: 2 } });
  ok(r.status === 429, "save rate limited per slot", r.status);
  r = await (await put("/api/saves/smol-brains/old", { data: { v: "late" }, updated_at: t0 - 5000 })).json();
  r = await (await put("/api/saves/smol-brains/old", { data: { v: "older" }, updated_at: t0 - 9000 })).json();
  ok(r.stale === true, "an older copy never overwrites a newer one");
  r = await put("/api/saves/smol-brains/big", { data: "x".repeat(520 * 1024) });
  ok(r.status === 413, "over 512 KB refused", r.status);
  for (const s of ["s3", "s4", "s5"]) await put("/api/saves/smol-brains/" + s, { data: 1 });
  r = await put("/api/saves/smol-brains/s6", { data: 1 });
  ok(r.status === 409, "max 5 slots per game", r.status);
  r = await (await get("/api/saves/smol-brains", { cookie })).json();
  ok(r.ok && r.slots.length === 5, "slot list", r.slots?.map((s) => s.slot));
  r = await fetch(base + "/api/saves/smol-brains/main", { method: "DELETE", headers: { ...H, cookie } });
  ok(r.ok, "delete a slot");
  r = await get("/api/saves/smol-brains/main");
  ok(r.status === 401, "saves need a login", r.status);
  r = await fetch(base + "/api/saves/smol-brains/main", { method: "PUT", headers: { "content-type": "application/json", origin: "https://evil.example", cookie }, body: "{}" });
  ok(r.status === 403, "cross-site save refused", r.status);

  // leaderboard names link to /u/ (slice D1)
  const p3 = rid();
  await post("/api/events", { anon, events: [{ t: "start", id: p3, game: "crash", v: "1" }] }, { cookie });
  await new Promise((s) => setTimeout(s, 1200));
  await post("/api/events", { anon, events: [{ t: "end", id: p3, game: "crash", score: 41, dur: 1200, completed: true }] }, { cookie });
  r = await (await get("/api/leaderboard?game=crash&period=day", { cookie })).json();
  ok(r.rows?.some((x) => x.me && x.u === u), "account rows carry the username for /u/ links", r.rows?.find((x) => x.me));
  r = await get("/api/leaderboard?game=crash&friends=1");
  ok(r.status === 401, "friends board needs a login", r.status);

  // weekly challenge, seasonal badge, activity feed (slice D2)
  r = await (await get("/api/challenge", { cookie })).json();
  ok(r.ok && Array.isArray(r.events), "challenge endpoint", r.challenge && { game: r.challenge.game, target: r.challenge.target, done: r.challenge.done });
  const ch = r.challenge, liveEvent = r.events[0];
  if (ch) {
    const cat = (await (await get("/games/games.json")).json()).games.find((g) => g.slug === ch.game);
    const needMs = Math.ceil(((ch.target - 50) / cat.max_score_per_sec) * 1000) - 15000 + 1500; // server allows 15 s of batching slack
    const p4 = rid();
    await post("/api/events", { anon, events: [{ t: "start", id: p4, game: ch.game, v: "1" }] }, { cookie });
    await new Promise((s) => setTimeout(s, Math.max(1200, needMs)));
    r = await (await post("/api/events", { anon, events: [
      // the feed only templates level devil's milestone, so name that game whatever this week's challenge is
      { t: "event", id: p4, game: "level-devil-exe", name: "milestone", data: { lv: 3, deaths: 2 } },
      { t: "event", id: p4, game: ch.game, name: "not_allowed", data: { x: 1 } },
      { t: "end", id: p4, game: ch.game, score: ch.target, dur: Math.max(10000, needMs + 14000), completed: true },
    ] }, { cookie })).json();
    const x = r.results?.[p4]?.xp;
    ok(x?.parts?.some((p) => p.kind === "challenge" && p.xp === ch.xp), "challenge run pays the bonus", x?.parts);
    ok(Array.isArray(x?.unlocks) && x.unlocks.every((u) => u.level <= x.level) && (x.leveled_up || !x.unlocks.length), "level ups list new unlocks", { level: x?.level, unlocks: x?.unlocks });
    if (x?.level >= 3) {
      r = await post("/api/me/avatar", { avatar: "x:happy-1-0-antenna" }, { cookie });
      ok(r.ok, "unlocked accessory can be worn at level 3+", r.status);
    }
    r = await (await get("/api/challenge", { cookie })).json();
    ok(r.challenge.done === true && r.challenge.finishers >= 1, "challenge shows done");
    if (liveEvent) {
      r = await (await get("/api/me/summary", { cookie })).json();
      ok(r.achievements.some((a) => a.id === liveEvent.id && a.unlocked_at && a.event), "seasonal badge unlocked by a run", liveEvent.id);
    }
    r = await (await get("/api/me/feed", { cookie })).json();
    ok(r.ok && r.items.some((i) => i.text === "cleared level 3 (2 deaths so far)") && !r.items.some((i) => /not_allowed|x: 1/.test(i.text)), "feed shows allow-listed events only", r.items?.map((i) => i.text));
    ok(r.items.some((i) => i.kind === "challenge"), "feed shows the challenge");
  }

  // friends (slice D1): a second throwaway local account
  const v = "smokf" + Math.floor(Math.random() * 1e6);
  r = await post("/api/auth/signup", { username: v, password: "pw-for-smoke-1", birth_year: 2000, birth_month: 1 });
  const cv = (r.headers.get("set-cookie") || "").split(";")[0];
  ok(r.ok, "second account for friends");
  const fr = (action, username, c) => post("/api/me/friends", { action, username }, { cookie: c }).then((x) => x.json().then((j) => ({ ...j, code: x.status })));
  r = await fr("add", u, cookie);
  ok(r.code === 400, "can't friend yourself", r);
  r = await fr("add", "nobody_" + Math.floor(Math.random() * 1e6), cookie);
  ok(r.code === 404, "unknown player", r);
  r = await fr("add", v, cookie);
  ok(r.status === "requested", "friend request sent", r);
  r = await (await get("/api/me/friends", { cookie: cv })).json();
  ok(r.incoming?.some((p) => p.username === u) && r.friends.length === 0, "request shows as incoming", r);
  r = await (await get("/api/u/" + u, { cookie: cv })).json();
  ok(r.relation === "incoming", "profile shows the incoming request", r.relation);
  r = await fr("decline", u, cv);
  r = await (await get("/api/me/friends", { cookie })).json();
  ok(r.outgoing.length === 0, "decline clears the request", r);
  await fr("add", v, cookie);
  r = await fr("add", u, cv);
  ok(r.status === "friends", "adding back accepts", r);
  r = await (await get("/api/me/friends", { cookie })).json();
  ok(r.friends.some((p) => p.username === v && p.level >= 1 && p.avatar), "friend listed with avatar and level", r.friends);
  r = await (await get("/api/u/" + v, { cookie })).json();
  ok(r.relation === "friends", "profile relation: friends", r.relation);
  r = await (await get("/api/leaderboard?game=crash&period=all&friends=1", { cookie: cv })).json();
  ok(r.ok && r.friends && r.rows.some((x) => x.u === u), "friends board shows your friend's score", r.rows);
  // an account's dare: beating it pays the sender
  r = await (await post("/api/dare", { play_id: p3, anon }, { cookie })).json();
  const d2 = r;
  ok(r.ok && (r.long_url || "").includes("from=Smoke%20Tester"), "dare from an account uses the display name", r.long_url);
  const p6 = rid();
  await post("/api/events", { anon: "smokev" + rid(), events: [{ t: "start", id: p6, game: "crash", v: "1" }] }, { cookie: cv });
  await new Promise((res) => setTimeout(res, 1200));
  await post("/api/events", { anon: "smokev", events: [{ t: "end", id: p6, game: "crash", score: 50, dur: 1200, completed: true }] }, { cookie: cv });
  r = await (await post("/api/dare/" + d2.id + "/beat", { play_id: p6 }, { cookie: cv })).json();
  ok(r.ok && r.beaten && r.sender_xp === 25, "beating an account's dare gives the sender +25 xp", r);
  r = await (await get("/api/me/feed", { cookie })).json();
  ok(r.items.some((i) => /took your dare/.test(i.text)), "sender's feed shows the dare win");
  // referral credit: an account opened from the dare link pays the sender once the new player finishes a real run
  const w = "smokew" + rid().slice(0, 8);
  r = await post("/api/auth/signup", { username: w, password: "pw-for-smoke-1", birth_year: 2000, birth_month: 1, ref_dare: d2.id });
  const cw = (r.headers.get("set-cookie") || "").split(";")[0];
  ok(r.ok && cw, "sign up from a dare link", r.status);
  r = await (await get("/api/me/summary", { cookie })).json();
  ok(r.brought_in?.pending === 1 && r.brought_in.credited === 0, "the new player is pending until they play", r.brought_in);
  const refRun = async () => {
    const id = rid();
    await post("/api/events", { anon: "smokew" + rid(), events: [{ t: "start", id, game: "crash", v: "1" }] }, { cookie: cw });
    return (await (await post("/api/events", { anon: "smokew", events: [{ t: "end", id, game: "crash", score: 40, dur: 12000, completed: true }] }, { cookie: cw })).json()).results?.[id];
  };
  r = await refRun();
  ok(r?.xp?.gained > 0, "the new player's first real run earns xp", r?.xp);
  await refRun();
  r = await (await get("/api/me/summary", { cookie })).json();
  ok(r.brought_in?.credited === 1 && r.brought_in.pending === 0 && r.xp_history.filter((h) => h.kind === "referral" && h.amount === 50).length === 1, "the sender gets +50 xp once (not per run)", { brought_in: r.brought_in, refs: r.xp_history.filter((h) => h.kind === "referral") });
  r = await (await get("/api/me/feed", { cookie })).json();
  ok(r.items.some((i) => /joined from your dare/.test(i.text)), "sender's feed shows the new player");
  r = await (await post("/api/me/delete", { password: "pw-for-smoke-1" }, { cookie: cw })).json();
  ok(r.deleted === true, "delete the referred account");
  r = await (await get("/api/me/summary", { cookie })).json();
  ok(r.brought_in?.credited === 0, "deleting an account removes its referral row", r.brought_in);
  await post("/api/me/profile", { public: true }, { cookie }); // the profile steps above left it private
  const me4 = (await (await get("/api/me", { cookie })).json()).user;
  r = await (await get("/api/me/friends/feed", { cookie: cv })).json();
  ok(r.ok && r.friends === 1 && r.items.some((i) => i.who?.username === u && i.kind === "best" && i.game === "crash"), "friends feed shows a friend's new best", r.items?.slice(0, 3));
  // the xp runs earlier took this account past several levels today: one note for the day, the highest level
  const lv = r.items.filter((i) => i.who?.username === u && i.kind === "level");
  ok(lv.length === 1 && lv[0].text.startsWith("reached level " + me4.level), "friends feed: one level-up note per day, the highest", lv);
  ok(r.items.some((i) => i.who?.username === u && i.kind === "friend"), "friends feed: new friend note");
  await post("/api/me/profile", { public: false }, { cookie });
  r = await (await get("/api/me/friends/feed", { cookie: cv })).json();
  ok(r.ok && !r.items.some((i) => i.who?.username === u), "a private profile stays out of friends feeds");
  await post("/api/me/profile", { public: true }, { cookie });
  r = await fr("remove", u, cv);
  r = await (await get("/api/me/friends", { cookie })).json();
  ok(r.friends.length === 0, "remove drops both sides", r.friends);
  r = await fr("block", v, cookie);
  ok(r.status === "blocked", "block", r);
  r = await fr("add", u, cv);
  ok(r.code === 404, "blocked player can't send a request (looks like no such player)", r);
  r = await (await get("/api/u/" + u, { cookie: cv })).json();
  ok(r.relation === "none", "a block is never revealed", r.relation);
  r = await fr("unblock", v, cookie);
  await fr("add", v, cookie);
  r = await (await post("/api/me/delete", { password: "pw-for-smoke-1" }, { cookie: cv })).json();
  ok(r.deleted === true, "delete second account");
  r = await (await get("/api/me/friends", { cookie })).json();
  ok(r.outgoing.length === 0 && r.friends.length === 0, "deleting an account removes its friend rows", r);

  r = await (await post("/api/auth/logout", {}, { cookie })).json();
  ok(r.ok, "logout");
  r = await (await get("/api/me", { cookie })).json();
  ok(r.user === null, "session gone after logout");

  // delete account: wrong password refused, then everything goes
  r = await post("/api/auth/login", { username: u, password: "pw-for-smoke-1" });
  const c2 = (r.headers.get("set-cookie") || "").split(";")[0];
  r = await post("/api/me/delete", { password: "nope-nope-1" }, { cookie: c2 });
  ok(r.status === 401, "delete account needs the password", r.status);
  r = await (await post("/api/me/delete", { password: "pw-for-smoke-1" }, { cookie: c2 })).json();
  ok(r.deleted === true, "delete account");
  r = await post("/api/auth/login", { username: u, password: "pw-for-smoke-1" });
  ok(r.status === 401, "deleted account can't log in", r.status);
  // user-linked rows go with the account: their dares (and the name on old links) disappear
  r = await get("/api/dare/" + d2.id);
  ok(r.status === 404, "deleting an account removes its dares", r.status);
  page = await (await get("/games/crash/?d=" + d2.id)).text();
  ok(!page.includes("Smoke Tester") && !page.includes("can you beat"), "a deleted account's dare link shows no name in the preview");
}

r = await get("/api/admin/metrics");
ok(r.status === 401, "admin without token refused");
if (admin) {
  r = await (await get("/api/admin/metrics?since=2026-01-01", { authorization: "Bearer " + admin })).json();
  const c = r.games?.find((g) => g.game === "crash");
  ok(r.ok && c && Array.isArray(c.testers) && typeof c.plays === "number", "admin metrics", c && { plays: c.plays, players: c.unique_players, completion: c.completion_rate, rating: c.avg_rating, testers: c.testers });
  const tt = r.test_traffic;
  ok(tt && tt.plays >= 5 && tt.scores >= 4 && tt.scores_visible === 0 && tt.feedback >= 1 && tt.dares >= 2, "admin metrics: this run's smoke traffic counted apart, none of it visible", tt);
  // daily digest: one row per Pacific day, smoke traffic left out (this run's plays must not show)
  const dg = await (await get("/api/admin/digest?days=3", { authorization: "Bearer " + admin })).json();
  const dRow = dg.rows?.[dg.rows.length - 1];
  ok(dg.ok && dg.tz === "America/Los_Angeles" && dg.rows.length === 3 && dRow.partial && "tiktok" in dRow.ref && "per_run" in dRow.next && Array.isArray(dRow.games) && Array.isArray(dg.games),
    "admin digest: 3 Pacific days with refs, next, shares, dares, games", dRow && { date: dRow.date, plays: dRow.plays });
  ok(dRow.follow_clicks && "tiktok" in dRow.follow_clicks && "x" in dRow.follow_clicks, "admin digest: follow clicks by platform", dRow.follow_clicks);
  ok(dg.version === 2 && typeof dRow.tip_clicks === "number" && dRow.desk && "resume" in dRow.desk && dg.desk && "by_game" in dg.desk &&
    dg.games.every((g) => "runs_ended" in g && "avg_session_s" in g && "best_score" in g),
    "admin digest v2: tip clicks, desk row, game-over stats per game", { version: dg.version, desk: dg.desk });
  ok((await get("/api/admin/digest")).status === 401, "admin digest needs the token");
  ok(dRow.tiktok_out && ["show_follow", "show_episode", "follow_elsewhere", "total"].every((k) => typeof dRow.tiktok_out[k] === "number") &&
    dg.tiktok_out && typeof dg.tiktok_out.by_episode === "object", "admin digest: tiktok_out (round 26: /show/ follow + episode link-outs, other follow buttons)", dg.tiktok_out);
  ok(["shown", "taps", "plays"].every((k) => typeof dRow.next[k] === "number" && typeof dg.next?.[k] === "number") && dRow.next.touch && typeof dg.next.touch.taps === "number" && "per_run" in dg.next,
    "admin digest (round 27): the try-this-next tile's shown, taps and plays, per day and for the window", dg.next);
  ok(dRow.next.bar && typeof dRow.next.bar.shown === "number" && typeof dg.next.bar?.taps === "number", "admin digest (round 28): the quiet games' bar line, shown and taps", dg.next.bar);
  ok(dg.cook_vote && dg.cook_vote.poll && /^\d{4}-W\d{2}$/.test(dg.cook_vote.week) && Object.keys(dg.cook_vote.counts).length === 4 && typeof dg.cook_vote.total === "number" && typeof dRow.votes === "number",
    "admin digest: cook vote totals (read only) and votes per day", dg.cook_vote);
  // K-0054 tagged-links report: sources and source/campaign rows for the last 7 days
  const ur = await (await get("/api/admin/utm?days=7", { authorization: "Bearer " + admin })).json();
  ok(ur.ok && ur.days === 7 && Array.isArray(ur.rows) && Array.isArray(ur.sources) && typeof ur.site?.sessions === "number", "admin utm report", ur.site);
  ok((await get("/api/admin/utm")).status === 401, "admin utm report needs the token");
  ok(Array.isArray(ur.shares) && ur.follow_clicks && typeof ur.follow_clicks.total === "number" && "tiktok" in ur.follow_clicks.by_platform, "admin utm report: game-over shares and follow clicks (K-0055)", ur.follow_clicks);
  await post("/api/events", { anon, events: [{ t: "start", id: rid(), game: "crash", v: "1" }] });
  const dg2 = await (await get("/api/admin/digest?days=3", { authorization: "Bearer " + admin })).json();
  ok(dg2.rows[2].plays === dRow.plays, "admin digest leaves smoke plays out", { before: dRow.plays, after: dg2.rows[2].plays });
  const fcl = r.follow_clicks;
  ok(fcl && typeof fcl.total === "number" && ["tiktok", "youtube", "instagram", "x"].every((p) => p in fcl.by_platform) && "post-run" in fcl.by_slot, "admin metrics: follow clicks by platform and slot", fcl);
  const gsh = r.game_shares;
  ok(gsh && typeof gsh.sent === "number" && "via_card" in gsh && "via_download" in gsh, "admin metrics: share-this-game sends", gsh);
  const df = r.dares;
  ok(df && typeof df.made === "number" && df.by_source.best && df.by_source.button && (df.made === 0 || df.sent_rate !== undefined),
    "admin metrics: dare funnel (smoke dares left out)", df && { made: df.made, sent: df.sent, opened: df.opened, beaten: df.beaten });
  // "play next" rail: a run started from it is logged once (a resent start doesn't double it, and a game can't
  // send the platform's cc:* events itself); smoke ones count under test_traffic, the real ones under next
  const nx = r.next;
  ok(nx && typeof nx.runs_ended === "number" && typeof nx.plays === "number" && nx.by_slot && "challenge" in nx.by_slot && "similar" in nx.by_slot && "new" in nx.by_slot,
    "admin metrics: play-next rail", nx);
  const nextBefore = tt.next, pn = rid();
  const nextStart = { t: "start", id: pn, game: "fathom", v: "1", src: "next", slot: "similar" };
  await post("/api/events", { anon, ref: "internal", events: [nextStart] });
  await post("/api/events", { anon, ref: "internal", events: [nextStart, { t: "event", id: pn, game: "fathom", name: "cc:next", data: { slot: "new" } }] });
  r = await (await get("/api/admin/metrics?since=2026-01-01", { authorization: "Bearer " + admin })).json();
  ok(r.test_traffic.next === nextBefore + 1 && r.next.plays === nx.plays, "a play started from play-next is logged once (smoke left out of next)", { before: nextBefore, after: r.test_traffic.next });
  // weekly challenge: a week with no hand pick falls back to an automatic one (never last week's game)
  r = await (await get("/api/admin/challenge", { authorization: "Bearer " + admin })).json();
  const handLast = (await (await get("/api/admin/challenge?date=" + new Date(Date.now()).toISOString().slice(0, 10), { authorization: "Bearer " + admin })).json()).pick?.game;
  ok(r.ok && r.pick && r.pick.game && r.pick.target > 0 && r.pick.xp === 100 && (r.source !== "auto (not stored yet)" || r.pick.game !== handLast), "next week has a challenge (hand or auto, not this week's game)", r);
}

// K-0031 phase two pages: the homepage, /lab and /log are filled on the server from their JSON files
{
  const home = await (await get("/")).text();
  ok(home.includes('id="play-win"') && home.includes('id="play-win-stage"'), "home has the play-it-here window");
  ok(home.includes('data-act="wall"') && home.includes("localStorage.getItem('cc-wall')"), "home start menu has change wallpaper, and the saved one is applied before paint");
  {
    const tok = await (await get("/assets/tokens.css")).text(), dk = await (await get("/assets/deck.js")).text(), hubPage = await (await get("/games/")).text();
    ok(home.includes("localStorage.getItem('cc-tint')") && hubPage.includes("localStorage.getItem('cc-tint')") && home.includes('data-act="tint"') && tok.includes('html[data-tint="amber"]') && dk.includes("window.ccTint"),
      "screen colour: set before paint on home and hub, in the start menu, the tokens and the command bar");
  }
  {
    const pj = await (await get("/games/player.js")).text(), gc = await (await get("/games/games.css")).text();
    ok(pj.includes('b.id = "btn-lights"') && pj.includes('"cc-lights"') && gc.includes("html.lights-off .lights-veil"), "lights off: the lamp button in the player and its dimming rule");
  }
  {
    const dk = await (await get("/assets/deck.js")).text(), tok = await (await get("/assets/tokens.css")).text();
    ok(dk.includes("window.ccHop") && dk.includes("gamepadconnected") && tok.includes("html.pad-nav a:focus"), "couch mode: arrow keys and a controller hop between game cards");
  }
  {
    const dk = await (await get("/assets/deck.js")).text(), fx = await (await get("/assets/fx.js")).text(), hubPage = await (await get("/games/")).text(), gc = await (await get("/games/games.css")).text();
    ok(dk.includes("window.ccFeature") && dk.includes('feature: true') && fx.includes("chip-triple") && hubPage.includes("chip-triple") && gc.includes(".feature-bar"),
      "triple feature: the hub chip, the command and the strip on game pages");
  }
  {
    const pj = await (await get("/games/player.js")).text(), dk = await (await get("/assets/deck.js")).text(), gc = await (await get("/games/games.css")).text();
    ok(pj.includes('"cc-time"') && pj.includes('line.className = "play-time"') && dk.includes("time: true") && gc.includes(".about-card p.play-time"),
      "play time: the per-game clock in the player, its line in the about card and the command");
  }
  {
    const dk = await (await get("/assets/deck.js")).text(), dc = await (await get("/assets/deck.css")).text(), fx = await (await get("/assets/fx.js")).text(), hubPage = await (await get("/games/")).text();
    ok(dk.includes("window.ccSpin") && dk.includes("spin: true") && dc.includes(".spin-reel") && fx.includes("chip-spin") && hubPage.includes("chip-spin"),
      "daily spin: the reel, its styles, the hub chip and the command");
  }
  {
    const pj = await (await get("/games/player.js")).text(), gc = await (await get("/games/games.css")).text();
    ok(pj.includes('"mini-back"') && pj.includes('"player-ghost"') && gc.includes(".player.is-mini"), "mini player: the game docks in the corner when scrolled past");
  }
  {
    const pj = await (await get("/games/player.js")).text(), gc = await (await get("/games/games.css")).text();
    ok(pj.includes('b.id = "btn-wide"') && pj.includes('"cc-wide"') && gc.includes("html.wide-game .player-layout"), "wide mode: the button in the player and its layout rule");
  }
  {
    const pj = await (await get("/games/player.js")).text(), gc = await (await get("/games/games.css")).text();
    ok(pj.includes('b.id = "btn-snap"') && pj.includes("toDataURL") && gc.includes(".player.is-snapped"), "snap: the camera button saves a picture of the game");
  }
  {
    const dk = await (await get("/assets/deck.js")).text(), dc = await (await get("/assets/deck.css")).text(), fx = await (await get("/assets/fx.js")).text(), hubPage = await (await get("/games/")).text();
    ok(dk.includes("window.ccDuel") && dk.includes("duel: true") && dc.includes(".duel-pair") && fx.includes("chip-duel") && hubPage.includes("chip-duel"),
      "face-off: the bracket, its styles, the hub chip and the command");
  }
  {
    const dk = await (await get("/assets/deck.js")).text(), dc = await (await get("/assets/deck.css")).text();
    ok(dk.includes("window.ccBoss") && dk.includes("boss: true") && dc.includes(".boss-grid"), "boss key: the spreadsheet cover, its styles and the command");
  }
  {
    const dk = await (await get("/assets/deck.js")).text(), dc = await (await get("/assets/deck.css")).text();
    ok(dk.includes("window.ccTimer") && dk.includes("mins: 10") && dc.includes(".ptimer-done"), "play timer: the countdown, its styles and the commands");
  }
  {
    const dk = await (await get("/assets/deck.js")).text();
    ok(dk.includes("the computer misses you") && dk.includes("visibilitychange"), "tab-away title: the tab asks you back while you are on another tab");
  }
  {
    const dk = await (await get("/assets/deck.js")).text(), gc = await (await get("/games/games.css")).text();
    ok(dk.includes("window.ccCrt") && dk.includes("crt: true") && gc.includes("html.is-crt .player-stage::before"), "old tv mode: the command and the scanline layer");
  }
  {
    const pf = await (await get("/games/platform.js")).text(), gc = await (await get("/games/games.css")).text();
    ok(pf.includes("if (best) confetti();") && gc.includes("@keyframes cc-confetti"), "new best: pixel confetti and its styles");
  }
  {
    const dk = await (await get("/assets/deck.js")).text(), dc = await (await get("/assets/deck.css")).text(), hubPage = await (await get("/games/")).text();
    ok(dk.includes('"cc-dyk"') && dk.includes("old tv mode is on. open any game") && dc.includes(".dyk-say") && hubPage.includes('id="dyk-say"'), "did you know: the hub box, its styles and its script");
  }
  {
    const dk = await (await get("/assets/deck.js")).text();
    ok(dk.includes("ask: true") && dk.includes("the computer says: "), "ask the computer: the yes-or-no command");
  }
  {
    const pj = await (await get("/games/player.js")).text();
    ok(pj.includes("navigator.canShare({ files: [file] })") && pj.includes('"(pointer: coarse)"'), "snap: phones get the share sheet, with the download as the fallback");
  }
  {
    const pf = await (await get("/games/platform.js")).text();
    ok(pf.includes('"welcome back. last played "') && pf.includes("your best to beat: "), "welcome back: the returning-player toast on game pages");
  }
  {
    const dk = await (await get("/assets/deck.js")).text();
    ok(dk.includes('f: ["btn-fs", "fullscreen"]') && dk.includes('r: ["btn-restart"'), "game page keys: f fullscreen, r restart, w wide");
  }
  {
    const dk = await (await get("/assets/deck.js")).text(), dc = await (await get("/assets/deck.css")).text();
    ok(dk.includes("window.ccPnp") && dk.includes("pnp: true") && dc.includes(".pnp-ask"), "pass and play: the command, the match bar and its styles");
  }
  {
    const dk = await (await get("/assets/deck.js")).text(), dc = await (await get("/assets/deck.css")).text();
    ok(dk.includes("window.ccWatch") && dk.includes("watch: true") && dc.includes(".swatch-s"), "speedrun timer: the command, the stopwatch and its styles");
  }
  {
    const fx = await (await get("/assets/fx.js")).text(), gc = await (await get("/games/games.css")).text(), hubPage = await (await get("/games/")).text();
    ok(fx.includes('"cc-hub-view"') && gc.includes("#shelf-computer-cooked.is-list") && hubPage.includes("chip-view"), "hub list view: the chip, its placeholder twin and the styles");
  }
  {
    const fx = await (await get("/assets/fx.js")).text();
    ok(fx.includes('["most", "your most played"]') && fx.includes('sort === "most"'), "hub sort: your most played, from this device's play time");
  }
  {
    const dk = await (await get("/assets/deck.js")).text();
    ok(dk.includes("function nextGame()") && dk.includes('/?ref=next"'), "n key: next, a game this device hasn't played");
  }
  {
    const pj = await (await get("/games/player.js")).text(), qr = await get("/assets/qr.js"), qt = await qr.text();
    ok(pj.includes('b.id = "btn-phone"') && qr.ok && qt.includes("window.ccQr"), "play on your phone: the button and the QR maker");
  }
  {
    const dk = await (await get("/assets/deck.js")).text(), dc = await (await get("/assets/deck.css")).text();
    ok(dk.includes("window.ccStats") && dk.includes("stats: true") && dc.includes(".stats-days"), "my stats: the command, the player card and its styles");
  }
  ok(home.includes('id="desk-stats"') && home.includes('data-act="stats"'), "home: my stats in the your-desk row and the start menu");
  ok(/id="desk-snd" aria-pressed="false" hidden/.test(home), "home taskbar has the sounds switch (hidden until home.js allows it, off by default)");
  ok(/id="desk-reel" href="\/games\/[a-z0-9-]+\/\?ref=reel"/.test(home) && home.includes('id="reel-clip"'), "home hero has the reel, linked to a game");
  ok(/id="menu-saver" hidden><button type="button" data-act="saver"/.test(home), "start menu has the screensaver (hidden until home.js allows it)");
  ok(/id="home-play" href="\/games\/[a-z0-9-]+\/\?ref=landing">play [^<]+</.test(home) && !home.includes('class="feature-card') && !home.includes('class="lab-item"') && home.includes('id="desk-icons"') && home.includes('id="desk-dice"') && /class="mood mood-quick" href="\/games\/quick\/\?ref=mood"/.test(home) && /class="mood-n">\d+ games? /.test(home) && home.includes('id="desk-menu"') && /id="home-ch" href="\/games\/[a-z0-9-]+\/\?ref=now"/.test(home) && home.includes('id="home-daily"') && home.includes('id="home-crown-list"') && home.includes('class="card2') && !home.includes("gary-entry"),
    "homepage: one play button, no featured-game or lab sections (launch-1130), cooked desktop with dock and start menu, happening now, no gary");
  const labHtml = await (await get("/lab/")).text();
  ok((labHtml.match(/class="poll-opt" data-option="/g) || []).length >= 2 && labHtml.includes('class="lab-item"'), "/lab shows the pipeline and the vote");
  // "what should we cook next?" (round 17): the vote card on home and the hub, with the four in-house posters
  const hubHtml = await (await get("/games/")).text();
  ok([home, hubHtml].every((h) => (h.match(/class="cook-opt" data-option="[a-z-]+"/g) || []).length === 4 && h.includes("data-cook") && h.includes('src="/assets/cook.js"')), "home and hub show the cook-next vote (4 options)");
  const posters = await Promise.all(["raccoon-heist", "fort-knight", "tiny-volcano", "pond-merge"].map((id) => get("/assets/cook/" + id + ".svg").then((r) => r.ok && /svg/.test(r.headers.get("content-type") || ""))));
  ok(posters.every(Boolean), "cook-next posters are served", posters);
  // round 19 (phone speed): game pages start the game once the page is done (or on a touch), heavy covers have small
  // thumbnails for the small slots, and the hub's first card image is asked for first (the phone's LCP image)
  const tko = await (await get("/games/desktop-takeover/")).text();
  ok(tko.includes("r19, phone speed") && tko.includes("cc-autostart") && !tko.includes("start the game only once the page has painted"), "game page: the game starts after the page load, on a touch, or at once from the hub's tap-to-play");
  const { THUMBS } = await import(new URL("../src/thumbs.js", import.meta.url));
  const thumbs = await Promise.all([...THUMBS].map((t) => get("/assets/thumbs/" + t + ".webp").then((r) => r.ok && /webp/.test(r.headers.get("content-type") || ""))));
  ok(THUMBS.size > 0 && thumbs.every(Boolean), "small card thumbnails are served", [...THUMBS]);
  ok(/<li class="game-card"><a class="game-card-inner game-link" href="\/games\/[a-z0-9-]+\/"><img [^>]*fetchpriority="high"/.test(hubHtml), "hub: the first card image is fetched first (fetchpriority)");

  // K-0048: gary's disaster log is now the cooked log, the computer's own; /gary/ redirects there
  const logHtml = await (await get("/log/")).text();
  ok((logHtml.match(/class="log-entry/g) || []).length >= 3 && !/gary/i.test(logHtml), "/log shows the cooked log, no gary");
  // the wall of epic gamers: served by the Worker, with the plaques (or its empty state) in place
  const champs = await get("/champs/");
  const champsHtml = await champs.text();
  ok(champs.status === 200 && champsHtml.includes('id="champ-list"') && champsHtml.includes("/assets/champs.js") && /class="(plaque|champ-empty)/.test(champsHtml), "/champs/ shows the wall of epic gamers", champs.status);
  // channel surf: the static page with its tv, and the catalogue it reads has clips
  const surf = await get("/surf/");
  const surfHtml = await surf.text();
  ok(surf.status === 200 && surfHtml.includes('id="tv-guide"') && surfHtml.includes('id="tv-auto"') && surfHtml.includes("/assets/surf.js") && home.includes('href="/surf/"'), "/surf/ has the channel surf tv, linked from home", surf.status);
  // card preview loops (round 20): every clip in games.json is served as a small mp4, the hook games have one, and
  // preview.js keeps clips off first paint (preload none, phones wait for load) and off under reduced motion/Save-Data
  const clipGames = (await (await get("/games/games.json")).json()).games.filter((g) => g.clip);
  const clipBad = [];
  for (const g of clipGames) {
    const r = await get(g.clip), b = r.ok ? (await r.arrayBuffer()).byteLength : 0;
    if (!r.ok || !/video\/mp4/.test(r.headers.get("content-type") || "") || b < 1024 || b > 150 * 1024) clipBad.push(g.slug + ":" + r.status + ":" + b);
  }
  ok(clipGames.length >= 20 && !clipBad.length && ["desktop-takeover", "smol-brains", "keyboard-escape", "ant-farm", "elevator-full-of-fish", "reel-weird", "overdue-notice", "pixel-purge"].every((s) => clipGames.some((g) => g.slug === s)), "card clips: all served as mp4 under 150 KB, round 20's eight included", clipBad.join(" ") || clipGames.length);
  const prevJs = await (await get("/assets/preview.js")).text();
  ok(prevJs.includes('preload = "none"') && prevJs.includes('document.readyState !== "complete"') && prevJs.includes("prefers-reduced-motion") && prevJs.includes("saveData"), "preview.js: clips on demand only, after load on phones, off for reduced motion and Save-Data");
  // round 26: /show/, the site's door back to TikTok. Posted episodes only (show/episodes.json, kept in step with
  // Posting\posting-log.md by scripts/sync-show.mjs), each a plain link out with our own still; no TikTok embed or
  // script; the follow buttons and episode links count tiktok_out; home and the hub link to it.
  {
    const showRes = await get("/show/"), showHtml = await showRes.text();
    const eps = JSON.parse(readFileSync(new URL("../show/episodes.json", import.meta.url), "utf8")).episodes;
    const listed = [...showHtml.matchAll(/<li class="show-ep"><a href="([^"]+)"[^>]*data-tt-out data-slot="episode" data-ep="([^"]+)"/g)];
    ok(showRes.status === 200 && listed.length === eps.length && eps.every((e) => listed.some((m) => m[1] === e.url && m[2] === e.slug)) &&
      eps.every((e) => /^https:\/\/www\.tiktok\.com\/@computercooked\/video\/\d+$/.test(e.url)),
      "/show/ lists exactly the posted episodes in show/episodes.json, each a link to its TikTok post", { listed: listed.length, json: eps.length });
    const scripts = [...showHtml.matchAll(/<script\b[^>]*>/g)].map((m) => m[0]);
    ok(!/tiktok\.com\/embed|embed\.js|tiktok\.com\/[^"]*\.js/i.test(showHtml) && scripts.every((s) => s === "<script>" || /src="\/assets\/deck\.js"/.test(s)),
      "/show/: no TikTok embed or third-party script (plain links, our own images)", scripts);
    ok((showHtml.match(/data-tt-out data-slot="follow(-end)?"/g) || []).length === 2 && showHtml.includes("https://www.tiktok.com/@computercooked?"),
      "/show/: two follow @computercooked buttons, both counted");
    const stills = await Promise.all(eps.filter((e) => e.still).map(async (e) => (await get(e.still)).status));
    ok(stills.every((s) => s === 200) && !/\b(tryhard|chaos|sunny)\b/i.test(showHtml.replace(/<[^>]+>/g, " ")),
      "/show/: every still is served, and no character's internal label is on the page", stills);
    const home = await (await get("/")).text(), hub = await (await get("/games/")).text();
    ok(home.includes('href="/show/"') && hub.includes('href="/show/"'), "home and the games hub link to /show/");
    const tto = await post("/api/hit", { kind: "tiktok_out", path: "/show/", slot: "episode", ep: "2026-11-08-first-night", ref: "direct", anon });
    ok(tto.status === 200 && (await tto.json()).test === true, "tiktok_out hit accepted (smoke traffic answered, not stored)");
    const deckJs = await (await get("/assets/deck.js")).text();
    ok(/a\[data-tt-out\][\s\S]{0,120}hit\("tiktok_out"/.test(deckJs), "deck.js counts a[data-tt-out] clicks as tiktok_out");
  }
  // round 27: the results card's "try this next" tile. Its tap is the next game's start tap (cc-autostart, as the hub's
  // landing card does), and showing and tapping it are counted (next_shown / next_tap)
  {
    for (const kind of ["next_shown", "next_tap"]) {
      const h = await post("/api/hit", { kind, path: "/games/crash/", game: "crash", to: "keyboard-escape", slot: "touch", ref: "direct", anon });
      ok(h.status === 200 && (await h.json()).test === true, kind + " hit accepted (smoke traffic answered, not stored)");
    }
    const pj = await (await get("/games/player.js")).text();
    const tap = (pj.match(/querySelector\("\.ccr-next"\)\.addEventListener\("click", function \(\) \{[\s\S]*?\n      \}\);/) || [])[0] || "";
    ok(/sessionStorage\.setItem\("cc-autostart", JSON\.stringify\(\{ game: to, t: Date\.now\(\) \}\)\)/.test(tap) && /ccHit\("next_tap"/.test(tap) &&
      /a\.setAttribute\("data-to", best\.slug\)/.test(pj) && /ccHit\("next_shown"/.test(pj),
      "player.js: the try-this-next tap sets cc-autostart for that game and counts next_tap; showing it counts next_shown");
    // round 28: quiet games get one "try this next" line under the bar after a run, picked like the tile, counted as
    // place "bar", hidden in fullscreen; the pop-up games are left alone (barNext only runs from quietResult)
    const gcss = await (await get("/games/games.css")).text();
    const qr = (pj.match(/function quietResult\(d, o\) \{[\s\S]*?\n    \}/) || [])[0] || "";
    ok(/barNext\(\);/.test(qr) && (pj.match(/barNext\(\)/g) || []).length === 2 && /function pickNext\(list\)/.test(pj) && /place: "bar"/.test(pj) &&
      /\.player:fullscreen \.bar-next, \.player\.is-pseudo-fs \.bar-next, \.player\.is-mini \.bar-next \{ display: none; \}/.test(gcss) && /insertAdjacentElement\("afterend", barLine\)/.test(pj),
      "player.js: quiet games get a counted try-this-next line under the bar (never in fullscreen); pop-up games don't");
    const hb = await post("/api/hit", { kind: "next_shown", path: "/games/pixel-purge/", game: "pixel-purge", to: "crash", slot: "touch", place: "bar", ref: "direct", anon });
    ok(hb.status === 200 && (await hb.json()).test === true, "next_shown with place bar accepted (smoke traffic answered, not stored)");
  }

  // round 22: ad-ready, switched off. ads.js CONFIG.on is false, so no ad network code can load; /ads.txt names no seller;
  // the consent banner declines by default (EU: no answer = no ads); the results card's ad strip is hidden (a labelled
  // placeholder only with ?adpreview=1); the privacy page says there are no ads and how they would work
  const adsJs = await (await get("/assets/ads.js")).text(), consentJs = await (await get("/assets/consent.js")).text();
  const adsTxt = await get("/ads.txt"), adsTxtBody = await adsTxt.text();
  ok(/\bon: false,/.test(adsJs) && /client: "",/.test(adsJs) && adsTxt.ok && /text\/plain/.test(adsTxt.headers.get("content-type") || "") && !/^\s*google\.com\s*,/m.test(adsTxtBody),
    "ads: switched off (no publisher id) and /ads.txt is a placeholder with no seller", adsTxtBody.split("\n")[1]);
  const adPage = (o) => {
    const ls = {}, ss = {}, heads = [], banners = [];
    const mk = (t) => ({ tagName: t, attrs: {}, setAttribute(k, v) { this.attrs[k] = v; }, getAttribute(k) { return this.attrs[k]; }, addEventListener(e, f) { this["on" + e] = f; }, remove() {}, querySelector: () => ({ focus() {} }), classList: { add() {} } });
    const w = { location: { search: o.search || "" }, navigator: {}, Promise, Date, Math, JSON, String, RegExp, encodeURIComponent, setTimeout,
      document: { head: { appendChild: (e) => heads.push(e) }, body: { appendChild: (e) => banners.push(e) }, createElement: mk, querySelector: () => null },
      localStorage: { getItem: (k) => ls[k] ?? null, setItem: (k, v) => { ls[k] = v; }, removeItem: (k) => { delete ls[k]; } },
      sessionStorage: { getItem: (k) => ss[k] ?? null, setItem: (k, v) => { ss[k] = v; }, removeItem: (k) => { delete ss[k]; } },
      fetch: async () => ({ ok: true, json: async () => ({ consent_required: o.eu !== false }) }) };
    w.window = w; vm.createContext(w);
    vm.runInContext(consentJs, w);
    vm.runInContext(o.on ? adsJs.replace("on: false,", "on: true,").replace('client: "",', 'client: "ca-pub-1234567890123456",').replace('slot: "",', 'slot: "1",') : adsJs, w);
    return { w, ls, heads, banners };
  };
  const strip = () => ({ hidden: false, className: "", innerHTML: "", classList: { add() {} }, appendChild() {} });
  const offP = adPage({}), offEl = strip();
  for (let i = 0; i < 4; i++) await offP.w.ccAds.runEnded("crash");
  ok((await offP.w.ccConsent.ads()) === false && offP.banners.length === 0 && offP.w.ccAds.provider === null && offP.w.ccAds.slot(offEl, "crash") === false && offEl.hidden && offP.heads.length === 0,
    "ads off: no banner, no provider, no ad strip, nothing loaded after 4 runs");
  const prevEl = strip(), prevP = adPage({ search: "?adpreview=1" });
  ok(prevP.w.ccAds.slot(prevEl, "crash") === true && !prevEl.hidden && /ads are off/.test(prevEl.innerHTML) && prevP.heads.length === 0, "ads preview: a labelled placeholder in the results card, nothing loaded");
  const euP = adPage({ on: true }), euA = euP.w.ccConsent.ads();
  await new Promise((r) => setTimeout(r, 10));
  euP.banners[0]?.onclick({ target: { getAttribute: () => "denied" } });
  ok(euP.banners.length === 1 && (await euA) === false && euP.ls["cc-consent-ads"] === "denied" && (await adPage({ on: true, eu: false }).w.ccConsent.personalised()) === false,
    "consent: EU visitors are asked and closing means no ads; personalised is no unless offered and accepted");
  const priv = await (await get("/privacy/")).text();
  ok(priv.includes('id="ads"') && priv.includes("there are no ads yet") && priv.includes('id="ad-choices"') && /never while you play/.test(priv), "privacy page: no ads yet, how ads would work, and 'your ad choices'");
  const playerJs = await (await get("/games/player.js")).text(), siteCss = await (await get("/styles.css")).text();
  ok(playerJs.includes('class="ccr-ad" hidden') && playerJs.includes("ccAds.slot") && siteCss.includes(".cc-consent {"), "results card has the hidden ad strip; the consent banner styles are site-wide");
  // 404 page: the picks the computer "found instead"
  const lost = await get("/no-such-page-" + Date.now());
  const lostHtml = await lost.text();
  ok(lost.status === 404 && lostHtml.includes('id="lost-pick-list"') && lostHtml.includes("/assets/lost.js"), "404 page offers three games to play", lost.status);
  // 404 mini-game: "catch the missing page", a deferred script that keeps its best in cc-404-best
  ok(/<section class="lost-game" id="lost-game"[^>]*hidden/.test(lostHtml) && /<script src="\/assets\/lost-game\.js" defer><\/script>/.test(lostHtml), "404 page has the catch-the-missing-page game (deferred)");
  const lostGame = await get("/assets/lost-game.js"), lostGameJs = await lostGame.text();
  ok(lostGame.ok && lostGameJs.length < 8192 && lostGameJs.includes("cc-404-best") && lostGameJs.includes("prefers-reduced-motion") && lostGameJs.includes("visibilitychange"), "404 game script: small, keeps a best, honours reduced motion, pauses when hidden", lostGameJs.length);
  // promo short links: /g/<alias> → the game page, tagged; unknown → the hub; read-only (redirects only)
  const sh = async (p) => { const r = await fetch(base + p, { redirect: "manual" }); return { status: r.status, to: r.headers.get("location") && new URL(r.headers.get("location"), base), cache: r.headers.get("cache-control") || "" }; };
  let s = await sh("/g/microwave");
  ok(s.status === 302 && s.to.pathname === "/games/microwave-panic/" && s.to.searchParams.get("ref") === "short" && s.to.searchParams.get("utm_medium") === "short" && /max-age=300/.test(s.cache), "/g/microwave → microwave-panic, tagged ref=short", s.to && s.to.href);
  s = await sh("/g/Goose/?utm_source=tiktok&utm_campaign=bio&junk=1");
  ok(s.status === 302 && s.to.pathname === "/games/goose-court/" && s.to.searchParams.get("utm_source") === "tiktok" && s.to.searchParams.get("utm_campaign") === "bio" && !s.to.searchParams.has("ref") && !s.to.searchParams.has("junk"), "/g/ keeps utm tags (no ref=short over a utm_source), drops other params", s.to && s.to.href);
  s = await sh("/g/devil?ref=tiktok");
  ok(s.status === 302 && s.to.pathname === "/games/level-devil-exe/" && s.to.searchParams.get("ref") === "tiktok", "/g/devil keeps a passed ref", s.to && s.to.href);
  s = await sh("/g/level-devil");
  ok(s.status === 302 && s.to.pathname === "/games/level-devil-exe/", "/g/<slug without -exe> works", s.to && s.to.href);
  s = await sh("/g/daily");
  ok(s.status === 302 && s.to.pathname === "/games/daily/", "/g/daily → the daily", s.to && s.to.href);
  s = await sh("/g/no-such-game-" + Date.now() % 1000);
  ok(s.status === 302 && s.to.pathname === "/games/" && s.to.searchParams.get("ref") === "short", "unknown /g/ alias → the hub, tagged", s.to && s.to.href);
  s = await sh("/g/");
  ok(s.status === 302 && s.to.pathname === "/games/" && !s.to.search, "/g/ alone → /games/", s.to && s.to.href);
  const deckJs = await (await get("/assets/deck.js")).text();
  ok(deckJs.includes("KONAMI_CODE_ACCEPTED") && deckJs.includes('"arrowup", "arrowup", "arrowdown"'), "deck.js has the konami code easter egg");
  ok(deckJs.includes('e.key === "?"') && deckJs.includes("keys-list"), "deck.js lists every keyboard shortcut on ?");
  ok(deckJs.includes("speculationrules") && deckJs.includes("/api/*"), "deck.js prefetches same-site pages on hover, never /api");
  const gr = await fetch(base + "/gary/", { redirect: "manual" });
  ok(gr.status === 301 && new URL(gr.headers.get("location"), base).pathname === "/log/", "/gary/ redirects to /log/", gr.status);
  const sup = await get("/support/");
  ok(sup.ok && /coming soon/.test(await sup.text()), "/support is up (supporter tier marked coming soon)");
  // phase three: about = meet the computer + the lab (K-0048: gary is out), merch is a stub with nothing for sale, every game has its pixel cover
  const ab = await (await get("/about/")).text();
  ok(/meet the computer and the lab/.test(ab) && !/gary/i.test(ab) && (ab.match(/class="cast-card"/g) || []).length === 3, "/about introduces the computer, the cooked log and the lab, no gary");
  ok(!/href="\/gary\/"/.test(home + ab + labHtml) && /href="\/log\/" data-key="k"/.test(home), "the nav links the cooked log, not gary");
  const mr = await (await get("/merch/")).text();
  ok(/not open yet/.test(mr) && !/checkout|add to cart|buy\.stripe/i.test(mr), "/merch is a stub with nothing for sale");
  const cat = (await (await get("/games/games.json")).json()).games.filter((g) => g.made_by === "computer-cooked");
  const covers = await Promise.all(cat.map((g) => get(g.thumbnail).then((r) => r.ok && /png/.test(r.headers.get("content-type") || ""))));
  ok(cat.every((g) => /\/cover\.png(\?v=\d+)?$/.test(g.thumbnail)) && covers.every(Boolean), "every game uses its pixel-art cover", cat.length);
  ok((await get("/assets/daily-card.js")).ok, "daily 3 result card script is served");
}

// board seasons (src/boards.js): crash test daily's 1.4 scoring started fresh boards. CI seeds a pre-1.4 score, a
// pre-1.4 smoke best and a pre-1.4 dare (scripts/smoke-seed.sql); none of them may count any more, and nothing is deleted.
if (local && process.env.SMOKE_OLD_RULES === "1") {
  const bd = await (await get("/api/leaderboard?game=crash-test-daily&period=all")).json();
  ok(bd.ok && !bd.rows.some((x) => x.name === "oldrules") && !(bd.epic && bd.epic.name === "oldrules"), "board season: old-rules scores are off the crash test daily board", bd.rows);
  const od = await get("/api/dare/oldrul3s");
  const odb = await od.json();
  ok(od.status === 410 && odb.retired === true && /scoring/.test(odb.error || ""), "board season: an old-rules dare is retired with a note", { status: od.status, odb });
  const ol = await fetch(base + "/d/oldrul3s", { redirect: "manual" });
  ok(ol.status === 302 && /\/games\/crash-test-daily\/\?d=oldrul3s$/.test(ol.headers.get("location") || ""), "board season: an old dare link lands on its game page (the note shows there)", ol.headers.get("location"));
  const oa = "smoke-oldrules", op = rid();
  await post("/api/events", { anon: oa, events: [{ t: "start", id: op, game: "crash-test-daily", v: "1.4" }] });
  await new Promise((s) => setTimeout(s, 1200));
  const or = (await (await post("/api/events", { anon: oa, events: [{ t: "end", id: op, game: "crash-test-daily", score: 900, dur: 1200, completed: true }] })).json()).results?.[op];
  ok(or && or.accepted && or.best === 900 && or.prev_best === null, "board season: a new run's best ignores the old-rules 1500", or);
  const ob = await (await post("/api/dare/oldrul3s/beat", { play_id: op, anon: oa })).json();
  ok(ob.ok && ob.retired && ob.beaten === false, "board season: an old dare can't be beaten", ob);
} else console.log("skip  board season checks (CI seeds them: SMOKE_OLD_RULES=1)");

// round 21 TikTok funnel in the digest. Local only and never live: these rows use a normal (not smoke) id so they count.
// CI seeds one TikTok person 3 days ago who played two games and came back a day later (scripts/smoke-seed.sql); then a
// test visit today lands from TikTok and plays two games, and today's funnel must move by exactly one at each step.
if (local && admin && process.env.SMOKE_FUNNEL === "1") {
  const fd = async () => (await (await get("/api/admin/digest?days=7", { authorization: "Bearer " + admin })).json());
  // the seed is "3 days ago": row 3, or row 2 if Pacific midnight passed between seeding and now
  const f0 = await fd(), t0 = f0.rows[6].funnel?.tiktok, s3 = [3, 2].map((i) => f0.rows[i].funnel?.tiktok).find((t) => t && t.played >= 1) || f0.rows[3].funnel?.tiktok;
  ok(t0 && ["landed", "played", "second_game", "back_7d", "still_open"].every((k) => typeof t0[k] === "number") && f0.funnel?.tiktok && Array.isArray(f0.funnel.tiktok_landing_pages),
    "funnel: every digest day has a tiktok funnel (landed, played, 2nd game, back in 7 days)", t0);
  ok(s3 && s3.landed >= 1 && s3.played >= 1 && s3.second_game >= 1 && s3.back_7d >= 1, "funnel: the seeded TikTok person 3 days ago landed, played 2 games and came back", s3);
  const tp = "ttcheck-" + rid(), g1 = rid(), g2 = rid();
  await post("/api/hit", { kind: "pageview", path: "/games/desktop-takeover/", ref: "tiktok", campaign: "bio", src: null, medium: "short", land: 1, vis: "new", anon: tp });
  await post("/api/hit", { kind: "pageview", path: "/games/", ref: "tiktok", anon: tp }); // a second page: not a new landing
  await post("/api/events", { anon: tp, ref: "tiktok", campaign: "bio", events: [{ t: "start", id: g1, game: "desktop-takeover", v: "1" }] });
  await post("/api/events", { anon: tp, ref: "tiktok", campaign: "bio", events: [{ t: "start", id: g2, game: "keyboard-escape", v: "1" }] });
  const f1 = await fd(), t1 = f1.rows[6].funnel.tiktok;
  ok(t1.landed === t0.landed + 1 && t1.played === t0.played + 1 && t1.second_game === t0.second_game + 1 && t1.still_open === t0.still_open + 1 && t1.back_7d === t0.back_7d,
    "funnel: a test visit from a TikTok link shows up once at each step today", { before: t0, after: t1 });
  ok(f1.funnel.tiktok_landing_pages.some((x) => x.path === "/games/desktop-takeover/"), "funnel: the TikTok landing page is listed", f1.funnel.tiktok_landing_pages);
  await post("/api/events", { anon: tp, ref: "direct", events: [{ t: "start", id: rid(), game: "fathom", v: "1" }] });
  const t2 = (await fd()).rows[6].funnel.tiktok;
  ok(t2.played === t1.played && t2.second_game === t1.second_game, "funnel: a later play by the same person isn't a second arrival", t2);
} else console.log("skip  tiktok funnel checks (local, with the admin token and CI's seed: SMOKE_FUNNEL=1)");

// email signup (K-0031): local only, so no smoke address ever lands in the live list
if (local) {
  // /lab vote: one per player, changeable; smoke voters are never counted
  const voter = "smoke-" + rid();
  const v0 = await (await get("/api/lab/votes?anon=" + voter)).json();
  const v1 = await (await post("/api/lab/vote", { anon: voter, option: "microwave" })).json();
  const v2 = await (await post("/api/lab/vote", { anon: voter, option: "checkout" })).json();
  ok(v0.ok && v0.mine === null && v1.ok && v1.mine === "microwave" && v2.mine === "checkout" && v2.total === v0.total, "lab vote: changeable, smoke votes not counted", { v0: v0.total, v2: v2.total });
  ok((await post("/api/lab/vote", { anon: voter, option: "nope" })).status === 400, "lab vote rejects an unknown option");
  // "what should we cook next?": one vote per device a week; smoke votes stored, never counted
  const c0 = await (await get("/api/cook?anon=" + voter)).json();
  const c1 = await (await post("/api/cook", { anon: voter, option: "pond-merge" })).json();
  const c2 = await (await post("/api/cook", { anon: voter, option: "fort-knight" })).json();
  ok(c0.ok && c0.options.length === 4 && c0.mine === null && c1.mine === "pond-merge" && c2.mine === "pond-merge" && !c1.counted && !c2.counted && c2.total === c0.total,
    "cook vote: one per device a week, smoke votes not counted", { c0: c0.total, c2: c2.total, mine: c2.mine });
  // local only: a non-smoke device counts once, and its second tap that week changes nothing
  const dev = "cooktest" + rid();
  const r1 = await (await post("/api/cook", { anon: dev, option: "tiny-volcano" })).json();
  const r2 = await (await post("/api/cook", { anon: dev, option: "raccoon-heist" })).json();
  ok(r1.counted && r1.total === c2.total + 1 && r1.counts["tiny-volcano"] === c2.counts["tiny-volcano"] + 1 && !r2.counted && r2.total === r1.total && r2.mine === "tiny-volcano",
    "cook vote: a real device counts once a week", { r1: r1.total, r2: r2.total, mine: r2.mine });
  ok((await post("/api/cook", { anon: voter, option: "nope" })).status === 400 && (await post("/api/cook", { anon: "x", option: "pond-merge" })).status === 400,
    "cook vote rejects an unknown option or a bad device id");
  // "what should we make next?" (K-0050a): checked like a real idea, never stored for smoke ids
  const idea = (o) => post("/api/ideas", { text: "a game where the printer fights back", handle: "", page: "lab", ms: 5000, website: "", anon: voter, ...o });
  const i1 = await (await idea({})).json();
  ok(i1.ok && i1.test, "ideas: a smoke idea is accepted and not stored", i1);
  ok((await idea({ text: "see https://spam.example" })).status === 400 && (await idea({ text: "a" })).status === 400, "ideas: rejects links and too-short ideas");
  ok((await idea({ handle: "bad handle!" })).status === 400, "ideas: rejects a malformed handle");
  const bot = await (await idea({ website: "http://bot", anon: null })).json();
  ok(bot.ok && !bot.test, "ideas: the honeypot answers ok (and drops it)");
  ok((await post("/api/subscribe", { email: "nope", consent: true })).status === 400, "signup rejects a bad email");
  ok((await post("/api/subscribe", { email: "smoke-" + rid() + "@example.com" })).status === 400, "signup needs consent");
  const se = "smoke-" + rid() + "@example.com";
  const s1 = await (await post("/api/subscribe", { email: se, source: "landing", consent: true })).json();
  const s2 = await (await post("/api/subscribe", { email: se.toUpperCase(), source: "landing", consent: true })).json();
  ok(s1.ok && s2.ok, "signup stores an email (a repeat answers the same)");
  ok((await get("/api/unsubscribe?t=bad")).status === 400, "unsubscribe rejects a malformed link");
  const un = await get("/api/unsubscribe?t=" + rid() + rid());
  ok(un.status === 200 && /unsubscribed/.test(await un.text()), "unsubscribe page answers (no way to probe tokens)");
  if (admin) {
    const m = await (await get("/api/admin/metrics?since=2026-01-01", { authorization: "Bearer " + admin })).json();
    ok(typeof m.totals?.subscribers === "number" && m.totals.subscribers >= 1, "admin metrics: subscriber count", m.totals?.subscribers);
  }
}

console.log(fails ? `\n${fails} FAILED` : "\nall passed");
process.exit(fails ? 1 : 0);
