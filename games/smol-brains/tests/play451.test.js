// 4.51: what the proof pass of rows 191-240 turned up (smol-brains-handover/PROOF-PASS.md).
//   1. "a" or "an": "Stazle is a apprentice teacher now" (row 200's sitting). SB.a picks the word, and every message that
//      put "a " before a name it looked up (ranks, callings, tiers, homes, machines, gems, furniture) uses it
//   2. two banners: harvest.js's loom banner shares the kind "banner" with the yard banner (town.js), and its words took over
//      the yard banner's button, so "change the banner" could not be had from the banner itself (row 198's sitting)
// node games/smol-brains/tests/play451.test.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const load = require("./_load.js"), seeded = load.seeded;
let failed = 0;
function check(name, ok, extra) { console.log((ok ? "  ok  " : "  FAIL ") + name + (extra != null && extra !== "" ? "  (" + extra + ")" : "")); if (!ok) failed++; }
const dir = path.join(__dirname, "..", "play", "js");
const js = f => fs.readFileSync(path.join(dir, f), "utf8");
const html = fs.readFileSync(path.join(__dirname, "..", "play", "index.html"), "utf8");
const order = (html.match(/src="js\/([a-z0-9-]+)\.js"/g) || []).map(s => s.slice(8, -4));
const EXTRA = ["ext", "bosses", "body", "possess", "home", "loot", "friends", "town", "dark", "powers", "fight", "deep", "harvest", "animals", "qol", "wear", "shapes", "wardrobe3", "motion3", "world3", "helpers3", "arrivals3", "minds3"];
// the whole game, as the page loads it, with one grown smol and the body entered
function island(seed) {
  const ctx = load(), SB = ctx.SB;
  order.filter(n => EXTRA.indexOf(n) >= 0).forEach(n => { if (n === "bosses" && SB.Bosses) return; vm.runInContext(js(n + ".js"), ctx, { filename: n + ".js" }); });
  SB.Possess.headless = true;
  const game = SB.Game.newGame(seed); SB.Game.current = game; game.tutorial.done = true;
  SB.Game.hatch(game, game.world.items.find(o => o.data && o.data.pod));
  const me = SB.Game.smols(game)[0]; me.tier = 4; me.stage = 3;
  SB.Possess.enter(game, me);
  return { SB, game, me, P: SB.Possess };
}

console.log("1. a or an");
seeded(451, () => {
  const ctx = load(), SB = ctx.SB;
  const want = { apprentice: "an apprentice", ascended: "an ascended", "old grump": "an old grump", helper: "a helper", "tool-user": "a tool-user", unicorn: "a unicorn", "one-eyed grump": "a one-eyed grump", hut: "a hut", oven: "an oven", "": "a " };
  Object.keys(want).forEach(w => check("SB.a(\"" + w + "\") is \"" + want[w] + "\"", SB.a(w) === want[w], SB.a(w)));
  check("nothing given is not an error", SB.a(null) === "a " && SB.a(undefined) === "a ");
  // every tier's evolution line reads right
  check("the tier names: " + SB.TIERS.map(t => SB.a(t.name)).join(", "), SB.TIERS.every(t => /^an? /.test(SB.a(t.name)) && (/^[aeiou]/.test(t.name) ? /^an /.test(SB.a(t.name)) : /^a /.test(SB.a(t.name)))));
});
{
  const src = ["animals", "fight", "town", "ui", "harvest", "dark", "powers", "wardrobe3"].map(f => [f, js(f + ".js")]);
  const left = [];
  src.forEach(([f, t]) => { const m = t.match(/" is a " \+ (recLabel|b\.role|id|SK\[nx\]|T\.RANKS|t\.name)/g); if (m) left.push(f + ": " + m.join(", ")); });
  check("no message puts \"is a \" before a looked-up name", !left.length, left.join(" | "));
  check("the rank line uses it", /c\.name \+ " is " \+ SB\.a\(T\.RANKS\[r\]\[1\]\) \+ " " \+ job \+ " now "/.test(js("town.js")));
  check("the evolution card uses it", /" is " \+ SB\.a\(t\.name\) \+ "!"/.test(js("ui.js")));
  check("the furniture and machine lines use it", /SB\.a\(label\(id\)\)/.test(js("dark.js")) && /SB\.a\(m\.label\)/.test(js("harvest.js")) && /SB\.a\(def\.label\)/.test(js("wardrobe3.js")) && /SB\.a\(cf\.name\)/.test(js("town.js")));
}

console.log("2. the yard banner keeps its button");
seeded(4512, () => {
  const { SB, game, me, P } = island(4512);
  const lab = (b, which) => ((P.options(game, me, { type: "struct", id: b.id })[which || "use"]) || {}).label || "";
  const ban = SB.World.addStructure(game.world, game, "banner", me.x + 1.2, me.z, { done: true });
  check("the whole game is loaded (the loom's banner is a helper station)", !!(SB.Harvest && SB.Harvest.MACH && SB.Harvest.MACH.banner && SB.Harvest.MACH.banner.helper));
  check("a built banner offers \"change the banner\"", /change the banner/.test(lab(ban)), lab(ban));
  const was = ban.name;
  const r = SB.Town.rename(game, ban);
  check("and it changes the pattern", r.ok && ban.name && ban.name !== was, ban.name);
  check("it can still be taken down", /take the banner down/.test(lab(ban, "place")), lab(ban, "place"));
  SB.Surv.add(me, "dye_purple", 1);
  const slot = SB.Surv.inv(me).s.findIndex(s => s && s.k === "dye_purple"); if (SB.Surv.select) SB.Surv.select(me, slot); else me.hand = slot;
  check("holding a dye, the button paints it", /paint the banner/.test(lab(ban)), lab(ban));
  SB.Surv.inv(me).s.fill(null);
  // a loom-only helper station (no other system gives it a use) still shows its words
  const ws = SB.World.addStructure(game.world, game, "torchpost", me.x - 1.2, me.z, { done: true });
  check("a torch post (a helper station nothing else uses) still shows its own words, and can be taken down", lab(ws) === SB.Harvest.machText(ws) && /take the torch post down/.test(lab(ws, "place")), lab(ws) + " / " + lab(ws, "place"));
});

console.log(failed ? "\n" + failed + " FAILED" : "\nall passed");
process.exit(failed ? 1 : 0);
