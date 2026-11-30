/* smol brains QA: every source file and every built copy must parse, and each built copy must come from the current source.
   strip.js keeps the OLD play/js copy when a src file does not parse, so a broken src file can hide behind a stale build.
   Run: node games/smol-brains/tests/qa-parse.test.js */
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
const root = path.join(__dirname, "..");
let failed = 0;
function check(name, ok, info) { console.log((ok ? "  ok   " : "  FAIL ") + name + (info ? "  (" + info + ")" : "")); if (!ok) failed++; }
function parses(file) { try { new vm.Script(fs.readFileSync(file, "utf8"), { filename: file }); return null; } catch (e) { return e.message; } }
for (const dir of ["src", "play/js"]) {
  const d = path.join(root, dir);
  if (!fs.existsSync(d)) continue;
  const bad = fs.readdirSync(d).filter((f) => f.endsWith(".js")).map((f) => [f, parses(path.join(d, f))]).filter((x) => x[1]);
  check("every " + dir + " file parses", bad.length === 0, bad.map((x) => x[0] + ": " + x[1]).join("; "));
}
// built copies must not be older than their source (a stale copy means strip skipped it)
const src = path.join(root, "src"), out = path.join(root, "play", "js");
if (fs.existsSync(src)) {
  let strip = null; try { strip = require(path.join(root, "tools", "strip.js")); } catch (e) {}
  if (strip && typeof strip.strip === "function") {
    const stale = fs.readdirSync(src).filter((f) => f.endsWith(".js") && fs.existsSync(path.join(out, f)))
      .filter((f) => { try { return strip.strip(fs.readFileSync(path.join(src, f), "utf8"), f).replace(/\r\n/g, "\n") !== fs.readFileSync(path.join(out, f), "utf8").replace(/\r\n/g, "\n"); } catch (e) { return true; } });
    check("every built copy matches its source (line endings ignored)", stale.length === 0, stale.join(", "));
  } else console.log("  (tools/strip.js exports no strip(); stale-copy check left to tests/strip.test.js)");
}
console.log(failed ? failed + " failed" : "all passed");
process.exit(failed ? 1 : 0);
