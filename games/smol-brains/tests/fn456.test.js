// 4.56 (QA round 3): the first day's one goal is shared by both views (FirstNight.goal), lighting the fire is a moment,
// and the night countdown goes away once the fire is lit (no "1:36 to 0:29" jump). node games/smol-brains/tests/fn456.test.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
require("./_src.js");
const load = require("./_load.js");
let failed = 0;
function check(name, ok, extra) { console.log((ok ? "  ok  " : "  FAIL ") + name + (extra ? "  (" + extra + ")" : "")); if (!ok) failed++; }
const src = fs.readFileSync(path.join(__dirname, "..", "play", "js", "firstnight.js"), "utf8");
const ctx = load(["core"]);
vm.runInContext(src, ctx, { filename: "firstnight.js" });
const SB = ctx.SB, FN = SB.FirstNight;
SB.Possess = { OPEN_QUEST: [{ id: "eat", text: "find something to eat", tip: "a" }, { id: "pod", text: "wake the others", tip: "b" }, { id: "sticks", text: "gather 2 sticks", tip: "c" }, { id: "fire", text: "light a fire at the nest", tip: "d" }, { id: "night", text: "make it to morning", tip: "e" }] };
const g = s => ({ tutorial: { night: Object.assign({ s: "wake", sticks: 0, lit: null }, s) } });
check("wake: eat", FN.goal(g({ s: "wake" })).text === "find something to eat");
check("pod: wake the others", FN.goal(g({ s: "pod" })).text === "wake the others");
check("sticks counts up", FN.goal(g({ s: "sticks", sticks: 1 })).text === "gather 2 sticks (1/2)");
check("two sticks: light the fire", FN.goal(g({ s: "sticks", sticks: 2 })).id === "fire");
check("dusk with a fire: make it to morning", FN.goal(g({ s: "dusk", lit: 7 })).id === "night");
check("the chase: make it to morning", FN.goal(g({ s: "chase", lit: 7 })).text === "make it to morning");
check("nothing once the day is done", FN.goal({ tutorial: { night: { s: "done", done: true } } }) === null);
check("lighting the fire by day is a beat of its own", /you lit the fire!/.test(src));
check("the sky's countdown hides once the fire is lit", /&& !\(n\(game\) && n\(game\)\.lit\)\);/.test(src));
console.log(failed ? "\n" + failed + " failed" : "\nall passed");
process.exit(failed ? 1 : 0);
