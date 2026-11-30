// SEO + copy audit for every public route. Usage: node scripts/seo-audit.mjs http://127.0.0.1:8787 [--json out.json]
// Reads the sitemap, games.json and a fixed list of extra routes; for each page checks title, description,
// canonical, robots, social tags, JSON-LD, h1, and flags banned words (in text, alt, aria-label, title, meta).
// Read-only: GETs only. Never point it at the live site in CI (it doesn't write, but keep the habit).
const base = (process.argv[2] || "http://127.0.0.1:8787").replace(/\/$/, "");
const jsonOut = process.argv.includes("--json") ? process.argv[process.argv.indexOf("--json") + 1] : null;
const BANNED = [/\bstupid\b/i];
const FILLER = [/no downloads?, no sign-?ups?/i, /the computer remembers/i, /free in your browser/i, /play one in 3 seconds/i];
const get = async (p) => { const r = await fetch(base + p, { redirect: "manual" }); return { status: r.status, text: r.status < 300 ? await r.text() : "", headers: r.headers }; };
const attr = (html, re) => { const m = re.exec(html); return m ? m[1].replace(/&amp;/g, "&").replace(/&#39;/g, "'").replace(/&quot;/g, '"').trim() : null; };
const meta = (html, key) => attr(html, new RegExp(`<meta[^>]+(?:name|property)=["']${key}["'][^>]*content="([^"]*)"`, "i")) ?? attr(html, new RegExp(`<meta[^>]+content="([^"]*)"[^>]*(?:name|property)=["']${key}["']`, "i"));
const games = JSON.parse((await get("/games/games.json")).text).games;
const sm = (await get("/sitemap.xml")).text;
const inSitemap = new Set([...sm.matchAll(/<loc>https:\/\/computercooked\.com([^<]*)<\/loc>/g)].map((m) => m[1]));
const routes = new Set([...inSitemap, "/", "/games/", "/surf/", "/merch/", "/me/", "/admin/", "/u/someone", "/404-check-nope/"]);
for (const g of games) { routes.add(`/games/${g.slug}/`); routes.add(`/games/${g.slug}/play/`); routes.add(`/games/${g.slug}/embed/`); }
const PRIVATE = (p) => /^\/(me|admin|u)\b|\/play\/$|\/embed\/$|\/window\/$|^\/404/.test(p);
const rows = []; const titles = new Map(); const descs = new Map();
for (const p of [...routes].sort()) {
  const r = await get(p); const h = r.text; const issues = [];
  const robotsMeta = meta(h, "robots") || ""; const xr = r.headers.get("x-robots-tag") || "";
  const noindex = /noindex/i.test(robotsMeta + " " + xr);
  const row = { path: p, status: r.status, noindex, sitemap: inSitemap.has(p) };
  if (r.status >= 300) { if (!PRIVATE(p)) issues.push(`status ${r.status}`); row.issues = issues; rows.push(row); continue; }
  row.title = attr(h, /<title>([^<]*)<\/title>/i); row.desc = meta(h, "description");
  row.canonical = attr(h, /<link[^>]+rel=["']canonical["'][^>]*href=["']([^"']+)["']/i);
  row.og = { title: meta(h, "og:title"), desc: meta(h, "og:description"), image: meta(h, "og:image"), url: meta(h, "og:url") };
  row.twitter = meta(h, "twitter:card"); row.h1 = (h.match(/<h1[\s>]/gi) || []).length;
  row.ld = [...h.matchAll(/"@type"\s*:\s*"([A-Za-z]+)"/g)].map((m) => m[1]).filter((v, i, a) => a.indexOf(v) === i);
  const text = h.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "");
  for (const re of BANNED) if (re.test(text) || re.test(h.match(/<title>[^<]*/i)?.[0] || "")) issues.push(`banned word ${re}`);
  for (const re of FILLER) if (re.test(text)) issues.push(`filler ${re}`);
  if (PRIVATE(p)) { if (!noindex && !/^\/404/.test(p)) issues.push("private route without noindex"); if (inSitemap.has(p)) issues.push("private route in sitemap"); }
  else {
    if (!row.title) issues.push("no title"); if (!row.desc) issues.push("no description");
    if (row.title && row.title.length > 65) issues.push(`title ${row.title.length} chars`);
    if (row.desc && (row.desc.length < 50 || row.desc.length > 165)) issues.push(`description ${row.desc.length} chars`);
    if (!row.canonical) issues.push("no canonical"); else if (row.canonical !== "https://computercooked.com" + p) issues.push(`canonical → ${row.canonical}`);
    if (!row.og.title || !row.og.image || !row.og.desc) issues.push("og tags incomplete"); if (!row.twitter) issues.push("no twitter:card");
    if (row.h1 !== 1) issues.push(`${row.h1} h1`); if (noindex && inSitemap.has(p)) issues.push("noindex but in sitemap");
    if (!noindex && !inSitemap.has(p)) issues.push("indexable but not in sitemap");
    if (row.title) (titles.get(row.title) || titles.set(row.title, []).get(row.title)).push(p);
    if (row.desc) (descs.get(row.desc) || descs.set(row.desc, []).get(row.desc)).push(p);
  }
  row.issues = issues; rows.push(row);
}
for (const [t, ps] of titles) if (ps.length > 1) ps.forEach((p) => rows.find((r) => r.path === p).issues.push(`duplicate title (${ps.length})`));
for (const [t, ps] of descs) if (ps.length > 1) ps.forEach((p) => rows.find((r) => r.path === p).issues.push(`duplicate description (${ps.length})`));
const robots = (await get("/robots.txt")).text;
const bad = rows.filter((r) => r.issues.length);
console.log(`${rows.length} routes, ${bad.length} with issues. sitemap ${inSitemap.size} urls. robots.txt ${robots.includes("Sitemap:") ? "has" : "MISSING"} sitemap line.`);
for (const r of rows) console.log(`${r.issues.length ? "✗" : "✓"} ${r.status} ${r.noindex ? "noindex" : "index  "} ${r.path}${r.issues.length ? "  — " + r.issues.join("; ") : ""}${r.ld && r.ld.length ? "  [" + r.ld.join(",") + "]" : ""}`);
if (jsonOut) (await import("node:fs")).writeFileSync(jsonOut, JSON.stringify(rows, null, 1));
process.exitCode = bad.length ? 1 : 0;
