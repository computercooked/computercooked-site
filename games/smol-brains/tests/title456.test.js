// 4.56: the title offers the account's island (save.js Save.peekCloud / Save.adoptCloud) at the top of the menu.
// Browser-checked with a stubbed peekCloud; this guards the wiring. node games/smol-brains/tests/title456.test.js
"use strict";
const fs = require("fs"), path = require("path");
require("./_src.js");
let failed = 0;
function check(name, ok) { console.log((ok ? "  ok  " : "  FAIL ") + name); if (!ok) failed++; }
const ti = fs.readFileSync(path.join(__dirname, "..", "play", "js", "title.js"), "utf8");
check("the main menu asks for the account island each time it opens", /\], "menu"\);\s*cloudOffer\(\);/.test(ti));
check("it only asks when save.js has both hooks", /typeof S\.peekCloud !== "function" \|\| typeof S\.adoptCloud !== "function"/.test(ti));
check("a stale answer never lands on another pane", /n !== menuN/.test(ti) && /\\bmenu\\b/.test(ti));
check("the button says the island's name, day and smols, and adopts it", /continue your account island/.test(ti) && /" · day " \+ \(m\.day/.test(ti) && /S\.adoptCloud\(\)/.test(ti));
check("play now is unchanged", /createWorld\(\{ quick: true \}\)/.test(ti));
console.log(failed ? "\n" + failed + " failed" : "\nall passed");
process.exit(failed ? 1 : 0);
