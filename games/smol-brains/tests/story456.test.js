// 4.56 (SMOL-BRAINS-RESUME-1130, story lane): the opening made cozy. The ark is a wooden sailing ship that the grumps'
// storm drove onto this island's rocks; its pods washed ashore; you are the last little flame of its great lamp.
// Owner (Nov 30): "the story is not very good and is weird, it doesn't intro you into the game very well ... I was
// looking for like a stardew valley vibe". Same mechanics and save; only words and the opening film change.
// node games/smol-brains/tests/story456.test.js
"use strict";
const fs = require("fs"), path = require("path"), vm = require("vm");
require("./_src.js");
const load = require("./_load.js");
let failed = 0;
function check(name, ok, extra) { console.log((ok ? "  ok  " : "  FAIL ") + name + (extra ? "  (" + extra + ")" : "")); if (!ok) failed++; }
const js = f => fs.readFileSync(path.join(__dirname, "..", "play", "js", f), "utf8");
const intro = js("intro.js"), lan = js("lantern.js");
const subs = src => (src.match(/sub: "[^"]*"/g) || []).join(" ");

console.log("1. the opening film is a sea story, not a space battle");
const opening = subs(intro);
check("no space words in anything the film says", !/\bstars?\b|space|orbit|planet|sky\b/i.test(opening), (opening.match(/[^.]{0,30}(\bstars?\b|space|orbit|planet|sky\b)[^.]{0,20}/i) || [""])[0]);
check("the ark is a wooden ship on the sea", /wooden ark/.test(opening) && /sea/.test(opening));
check("the grumps came with a storm and put the lamp out", /storm/.test(opening) && /lamp out/.test(opening));
check("the pods washed ashore", /washed ashore/.test(opening) && /washed up on the shore/.test(opening));
check("it says who you are and what to do, in one line", /you are the Lantern: the last little flame of that lamp[^"]*wake them\./.test(opening));
check("the ending is a beacon and another ark", /beacon/.test(opening) && /another ark sees it/.test(opening));
check("no space battle is drawn: no warship, lasers or planet", !/function warship|function planet|"laser"/.test(intro));
check("it draws the ark with sails and a lamp, a storm, an island, pods, the flame and a lighthouse",
  ["function ark(x, y, t, tilt, lamp, broke)", "function storm(", "function island(", "function pod(", "function flame(", "function lighthouse("].every(s => intro.indexOf(s) >= 0));
check("the film's music is a calm track, not the battle one", /SB\.Music\.play\(ending \? "bigthought" : "lanternwakes"\)/.test(intro) && !/"arkfight"/.test(intro));
check("the line you read shows at once (the smols' words type in under it)", /if \(!subEl\.textContent\) subEl\.textContent = cur\.sub;/.test(intro));
const w = intro.match(/var WARP = (\[\[.*?\]\]);/), segs = w ? JSON.parse(w[1]) : [], dur = +(intro.match(/var DUR = ([\d.]+);/) || [0, 0])[1];
const real = segs.reduce((a, s) => a + (s[1] - s[0]) / s[2], 0) + Math.max(0, dur - (segs.length ? segs[segs.length - 1][1] : 0));
check("about 14 to 20 seconds, and the last line has time to be read", real >= 14 && real <= 20 && dur - 13.8 >= 4.5, real.toFixed(1) + " s");

console.log("2. the lore and films tell the same story");
const ctx = load(["core"]);
vm.runInContext(js("embers.js"), ctx, { filename: "embers.js" });
const E = ctx.SB.Embers, lore = E.LORE.map(p => p[1] + " " + p[2]).join(" ");
check("sixteen pages, same ember counts as before", E.LORE.length === 16 && E.LORE.map(p => p[0]).join() === "1,3,5,7,10,12,15,18,21,24,27,30,35,40,45,50");
check("no page puts the ark in space", !/between the stars|in the sky|out of the sky|came down hard|orbit/i.test(lore), (lore.match(/[^.]{0,30}(between the stars|in the sky|out of the sky|came down hard|orbit)[^.]{0,20}/i) || [""])[0]);
check("they tell the sea story: the mast, the storm, the rocks, pods that float, a lighthouse", /mast/.test(lore) && /storm/.test(lore) && /rocks/.test(lore) && /float/.test(lore) && /lighthouse/.test(lore) && /somewhere green/.test(lore));
check("no Hollow, giant or wish", !/Hollow|giant|wish/i.test(lore));
const later = subs(lan).split(" ").length ? (lan.match(/sub: "[^"]*"/g) || []).slice(8).join(" ") : "";
check("the story films after the retired opening say nothing about stars", !/among the stars|out of the sky/.test(later));

console.log(failed ? "\n" + failed + " failed" : "\nall passed");
process.exit(failed ? 1 : 0);
