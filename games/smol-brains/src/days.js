/* smol brains — days.js (4.15, Ashton's complete-game goal: "a day on the island"; 4.56 adds a story line for each of the first mornings)
   The day as a unit, like Stardew Valley: everything worth telling that happens between one dawn and the next is
   tallied, and at dawn the game sums up yesterday in one small card (never a window that stops play) with one
   suggested goal for today, taken from the quest board. The tally lives in game.quests.day so it saves with the
   quest board. Pure sim: ui.js shows the card (on "dayRecap"), the tests run it headless. */
(function () {
  "use strict";
  var SB = window.SB = window.SB || {};
  var D = SB.Days = {};
  // what's counted, in the order the card reads them: [key, one, many]
  D.LINES = [
    ["hatch", "a smol hatched", "smols hatched"],
    ["words", "a word learned", "words learned"],
    ["tricks", "a trick learned", "tricks learned"],
    ["ideas", "a new idea", "new ideas"],
    ["built", "a building finished", "buildings finished"],
    ["embers", "a memory ember", "memory embers"],
    ["species", "a new species", "new species"],
    ["chases", "a grump chase won", "grump chases won"],
    ["deaths", "a smol lost", "smols lost"]
  ];
  function cur() { return SB.Game && SB.Game.current; }
  D.day = function (game) { return Math.floor((game.time || 0) / (SB.DAY_LENGTH || 360)) + 1; };
  function tally(game) {
    if (!game) return null;
    var q = game.quests || (game.quests = { ch: 0, done: {}, n: {} });
    if (!q.day || typeof q.day !== "object") q.day = { n: D.day(game), c: {} };
    q.day.c = q.day.c || {};
    return q.day;
  }
  D.tally = tally;
  D.count = function (game, k, by) {
    var t = tally(game); if (!t || game.offlineRunning) return;
    t.c[k] = (t.c[k] || 0) + (by == null ? 1 : by);
  };
  // 4.56 (story lane): one line of story for each of the first mornings, so the island's first week reads as one tale
  // and not a pile of systems. Each line is the "why" for what pace.js opens that day (harvest, friends, fight, town,
  // the dark); after day 7 the card is as before. Keyed by the day that is starting.
  D.STORY = {
    2: "the first night is over. the tide has brought in more than driftwood, and the soil up the hill is soft and dark: good for planting.",
    3: "nobody has to be alone out here. a gift, a shared meal or a tamed critter makes the island feel like home.",
    4: "the grumps have found the camp. they'll be back each night, a little bolder, so smols will need to stand their ground.",
    5: "a fire and a lean-to got everyone through. now it's time for real homes, with roofs that keep the rain out.",
    6: "the wreck on the rocks creaks at night. something of the ark's lamp is still down there, and so are the grumps that broke it.",
    7: "a week on the island. the log says the old crew planned a lighthouse, a beacon to call the other arks. it starts with a memory at a time."
  };
  D.story = function (game, day) { var d = day == null ? D.day(game) : day; return D.STORY[d] || null; };
  // the recap for the day that just ended: { day, lines: ["3 words learned", ...], goal: {icon, t} | null, quiet, story }
  D.recap = function (game) {
    var t = tally(game), lines = [];
    D.LINES.forEach(function (L) { var n = t.c[L[0]] || 0; if (n) lines.push(n === 1 ? L[1] : n + " " + L[2]); });
    var goal = null;
    if (SB.Quests && SB.Quests.board) {
      var b = SB.Quests.board(game);
      if (b) { var open = b.quests.filter(function (x) { return !x.done; })[0]; if (open) goal = { icon: open.q.icon, t: open.q.t }; }
    }
    return { day: t.n, lines: lines, goal: goal, quiet: !lines.length, story: game.ngPlus ? null : D.story(game, (t.n || 0) + 1) };
  };
  // the population timeline: every dawn, how many smols of each tier are alive. [day, blobs, critters, ...]
  D.POP_KEEP = 120;
  D.census = function (game) {
    if (!game || !game.quests) return null;
    var row = [D.day(game)], i;
    for (i = 0; i < SB.TIERS.length; i++) row.push(0);
    (game.creatures || []).forEach(function (c) { if (c.alive && c.species === "smol") row[1 + Math.min(SB.TIERS.length - 1, c.tier | 0)]++; });
    var pop = game.quests.pop = Array.isArray(game.quests.pop) ? game.quests.pop : [];
    if (pop.length && pop[pop.length - 1][0] === row[0]) pop[pop.length - 1] = row; else pop.push(row);
    if (pop.length > D.POP_KEEP) pop.splice(0, pop.length - D.POP_KEEP);
    return row;
  };
  // dawn: sum up, then start a fresh tally for the new day
  D.dawn = function (game) {
    if (!game) return null;
    var r = D.recap(game);
    game.quests.day = { n: D.day(game), c: {} };
    D.census(game);
    if (!game.offlineRunning && !game.headlessQuiet) SB.bus.emit("dayRecap", r);
    return r;
  };
  var hooked = false;
  D.hook = function () {
    if (hooked || !SB.bus) return; hooked = true;
    var on = SB.bus.on;
    function smol(d) { return d && d.c && d.c.species === "smol"; }
    on("hatch", function (d) { if (smol(d)) D.count(cur(), "hatch"); });
    on("learnWord", function (d) { if (smol(d)) D.count(cur(), "words"); });
    on("trickLearned", function () { D.count(cur(), "tricks"); });
    on("eureka", function () { D.count(cur(), "ideas"); });
    on("built", function () { D.count(cur(), "built"); });
    on("ember", function () { D.count(cur(), "embers"); });
    on("newSpecies", function () { D.count(cur(), "species"); });
    on("death", function (d) { if (smol(d)) D.count(cur(), "deaths"); });
    on("nightChase", function (d) { if (d && d.step === "won") D.count(cur(), "chases"); });
    on("dawn", function () { var g = cur(); if (g) D.dawn(g); });
  };
  D.hook();
})();
