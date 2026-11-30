// 4.56 (story lane): the first week's mornings each carry one line of story, the "why" for what opens that day.
// node games/smol-brains/tests/days456.test.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
require("./_src.js");
const load = require("./_load.js");
let failed = 0;
function check(name, ok, extra) { console.log((ok ? "  ok  " : "  FAIL ") + name + (extra ? "  (" + extra + ")" : "")); if (!ok) failed++; }
const ctx = load(["core"]);
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "play", "js", "days.js"), "utf8"), ctx, { filename: "days.js" });
const D = ctx.SB.Days, L = ctx.SB.DAY_LENGTH || 360;
check("a line for each morning from day 2 to day 7", [2, 3, 4, 5, 6, 7].every(d => typeof D.STORY[d] === "string" && D.STORY[d].length > 20) && !D.STORY[1] && !D.STORY[8]);
check("plain words: no space, Hollow or giant", !/\bstars?\b|space|orbit|Hollow|giant/i.test(Object.values(D.STORY).join(" ")));
const g = { time: L * 1.5, quests: { ch: 0, done: {}, n: {} } };
D.tally(g); D.count(g, "words", 2);
const r = D.recap(g);
check("the recap at the end of day 2 carries day 3's line", r.day === 2 && r.story === D.STORY[3], r.story);
check("and still counts the day", r.lines.join() === "2 words learned");
const late = { time: L * 9.5, quests: { ch: 0, done: {}, n: {} } };
check("after the first week there is no story line", D.recap(late).story === null);
check("new game+ gets none (it knows the story)", D.recap({ time: L * 1.5, ngPlus: 1, quests: { ch: 0, done: {}, n: {} } }).story === null);
console.log(failed ? "\n" + failed + " failed" : "\nall passed");
process.exit(failed ? 1 : 0);
