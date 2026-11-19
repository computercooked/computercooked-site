// 4.51: what the proof pass of rows 191-240 turned up (smol-brains-handover/PROOF-PASS.md).
//   1. "a" or "an": "Stazle is a apprentice teacher now" (row 200's sitting). SB.a picks the word, and every message that
//      put "a " before a name it looked up (ranks, callings, tiers, homes, machines, gems, furniture) uses it
// node games/smol-brains/tests/play451.test.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const load = require("./_load.js"), seeded = load.seeded;
let failed = 0;
function check(name, ok, extra) { console.log((ok ? "  ok  " : "  FAIL ") + name + (extra != null && extra !== "" ? "  (" + extra + ")" : "")); if (!ok) failed++; }
const dir = path.join(__dirname, "..", "play", "js");
const js = f => fs.readFileSync(path.join(dir, f), "utf8");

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

console.log(failed ? "\n" + failed + " FAILED" : "\nall passed");
process.exit(failed ? 1 : 0);
