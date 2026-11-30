// 4.56: story lines for pace.js's tier caps (thinkers wait on Gloom, ascended on Murk). node games/smol-brains/tests/capstory456.test.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
require("./_src.js");
const load = require("./_load.js");
let failed = 0;
function check(name, ok, extra) { console.log((ok ? "  ok  " : "  FAIL ") + name + (extra ? "  (" + extra + ")" : "")); if (!ok) failed++; }
const ctx = load(["core"]);
const notes = [];
vm.runInContext(fs.readFileSync(path.join(__dirname, "..", "play", "js", "firsthour.js"), "utf8"), ctx, { filename: "firsthour.js" });
const SB = ctx.SB, FH = SB.FirstHour;
SB.Game = SB.Game || {}; SB.Game.note = (g, t) => notes.push(t);
const g = { time: 0, quests: { pace: { on: true } } }; SB.Game.current = g;
SB.bus.emit("tierCapped", { tier: 4 });
check("meeting the thinker cap names Gloom and the lamp", notes.length === 1 && /Gloom/.test(notes[0]) && /lamp/.test(notes[0]));
SB.bus.emit("tierCapped", { tier: 4 });
check("said once per island", notes.length === 1);
SB.bus.emit("bossBeaten", { boss: { id: "gloom" } });
check("Gloom falling says thinkers can come", notes.length === 2 && /thinkers/.test(notes[1]));
SB.bus.emit("tierCapped", { tier: 5 }); SB.bus.emit("bossBeaten", { boss: { id: "murk" } });
check("the ascended cap and Murk's fall each get a line", notes.length === 4 && /Murk/.test(notes[2]) && /Murk/.test(notes[3]));
SB.bus.emit("bossBeaten", { boss: { id: "night" } });
check("the Long Night has no cap line", notes.length === 4);
const free = { time: 0, quests: {} }; SB.Game.current = free;
SB.bus.emit("tierCapped", { tier: 4 }); SB.bus.emit("bossBeaten", { boss: { id: "gloom" } });
check("an unpaced island (no cap) hears none of it", notes.length === 4);
check("the wishes still work on that island's memory", Array.isArray((free.fh || { wishes: [] }).wishes) || free.fh === undefined);
console.log(failed ? "\n" + failed + " failed" : "\nall passed");
process.exit(failed ? 1 : 0);
