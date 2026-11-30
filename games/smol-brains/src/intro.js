// smol brains — the opening (story rewritten in 4.23, made cozy in 4.56). The ark Lantern, a wooden sailing ship,
// carries the last smols, asleep in their pods, across the sea toward somewhere green. Grumps, who live in the dark
// and hate a warm light, come with a storm and put its great lamp out; the ark breaks on an island's rocks and the
// pods wash ashore. You are the Lantern: the lamp's last little flame. All pixel art drawn in code at 320×180;
// the plain line is the big caption, the smols' own words type in under it. Tap to skip.
(function () {
  "use strict";
  var SB = window.SB = window.SB || {};
  var IN = SB.Intro = {};
  var W = 320, H = 180;

  // 4.56 (cozy rework): the ark is a big wooden sailing ship, not a spaceship. The smols are a small farming folk
  // who sailed it, asleep in their pods below deck, looking for somewhere green; its great lamp kept the dark off.
  // Grumps live in the dark and hate a warm light: one night they came with a storm, put the lamp out and drove the
  // ark onto the rocks of this island. You are the lamp's last little flame. Plain English is the line you read;
  // the smols' own words sit under it, small. Every ark, wreck, pod and beacon in the rest of the game still fits.
  var LINES = [
    { at: 0.5, smol: "zo'mi tak… smol-ark nua vesh.", sub: "long ago, the smols sailed the wide sea in a wooden ark, fast asleep below deck, looking for somewhere green to call home." },
    { at: 5.2, smol: "GRUMPA! grumpa vesh!!", sub: "grumps live in the dark and hate a warm light. one night they came with a storm, and put the ark's great lamp out." },
    { at: 9.8, smol: "pip-pods! pip-pods go go!", sub: "the ark broke on the rocks of an island. its sleepers washed ashore in their pods." },
    { at: 13.8, smol: "nua… nua mola?", sub: "you are the Lantern: the last little flame of that lamp. borrow a smol's hands, and wake them." }
  ];
  var DUR = 19.5;
  // [story from, to, speed]: one pace, about 14 s real (QA first look: the way into play felt long; 4.23 rule: 14 to 20 s)
  var WARP = [[0, 19.5, 1.38]];
  function warp(r) {
    var st = 0;
    for (var i = 0; i < WARP.length; i++) {
      var a = WARP[i][0], b = WARP[i][1], k = WARP[i][2];
      if (r <= a - st) return st + r;
      r -= a - st;
      if (r <= (b - a) / k) return a + r * k;
      r -= (b - a) / k; st = b;
    }
    return st + r;
  }
  // the ending: the beacon (a lighthouse on the wreck's hill) shines out over the sea, and another ark sails in
  var END = [
    { at: 0.6, smol: "brrrm… zo'mi tak. zo'mi TAK!", sub: "every smol on the island looks up at the beacon they built, burning with your light." },
    { at: 6.4, smol: "smol-ark? smol-ark nua!", sub: "far out on the dark sea, another ark sees it. and turns its sails for home." },
    { at: 12.6, smol: "mola… mola nua.", sub: "some smols sail on. some stay. the island is theirs now." },
    { at: 18.6, smol: "vesh nua, pip.", sub: "you woke them, taught them, and brought them home. well done, Lantern." }
  ];
  var END_DUR = 24;
  // another of the ark's pods turns up (sites.js finds one): a quick shot of it rolling in on the surf
  var POD = [{ at: 0.3, smol: "pip-pod! nua pip-pod!", sub: "another of the ark's pods has washed up on the shore!" }];
  var POD_DUR = 4.6;

  function rng(seed) { var s = seed >>> 0; return function () { s = (s + 0x6d2b79f5) >>> 0; var t = Math.imul(s ^ (s >>> 15), 1 | s); t ^= t + Math.imul(t ^ (t >>> 7), 61 | t); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function ease(t) { t = Math.max(0, Math.min(1, t)); return t * t * (3 - 2 * t); }

  IN.play = function (opts) {
    opts = opts || {};
    var ending = opts.scene === "end", podFall = opts.scene === "pod", lines = ending ? END : podFall ? POD : LINES, dur = ending ? END_DUR : podFall ? POD_DUR : DUR;
    var root = document.getElementById("ui") || document.body;
    var wrap = document.createElement("div"); wrap.className = "intro live";
    var cv = document.createElement("canvas"); cv.width = W; cv.height = H; cv.className = "introcv";
    var cap = document.createElement("div"); cap.className = "introcap";
    var smolEl = document.createElement("div"); smolEl.className = "smol";
    var subEl = document.createElement("div"); subEl.className = "sub";
    cap.appendChild(smolEl); cap.appendChild(subEl);
    var skip = document.createElement("button"); skip.className = "introskip"; skip.textContent = "skip ▸";
    // a title card first: the tap that starts the story is also what lets the browser play sound
    var gate = document.createElement("div"); gate.className = "introgate";
    gate.innerHTML = '<h1>smol<br><span>brains</span></h1><p>▶ tap to begin</p>';
    wrap.appendChild(cv); wrap.appendChild(cap); wrap.appendChild(skip); wrap.appendChild(gate);
    root.appendChild(wrap);
    IN.covering = true;
    var started = false;
    gate.onclick = function (e) { e.stopPropagation(); if (started) return; started = true; if (SB.Music && !podFall) SB.Music.play(ending ? "bigthought" : "lanternwakes"); gate.classList.add("out"); setTimeout(function () { gate.remove(); }, 600); t0 = performance.now(); requestAnimationFrame(frame); };
    var ctx = cv.getContext("2d");
    var r = rng(3127), stars = [];
    for (var i = 0; i < 140; i++) stars.push({ x: r() * W, y: r() * H, z: 0.2 + r() * r() * 1.6, c: r() < 0.1 ? "#b59aff" : r() < 0.2 ? "#ffd84a" : "#ffffff" });
    var bolts = [], shipAt = {}, bits = [], pods = [], t0 = performance.now(), done = false, lineI = -1, typed = 0, typeT = 0;
    var cur = null;

    function finish() {
      if (done) return;
      done = true;
      IN.covering = false;
      wrap.classList.add("out");
      setTimeout(function () { wrap.remove(); }, 700);
      document.removeEventListener("keydown", key, true);
      // the battle music hands over to the island's own songs
      if (!ending && !podFall && SB.Music && SB.Music.now && SB.Music.now() && SB.Music.now().id === "lanternwakes") SB.Music.skip();
      if (opts.done) opts.done();
    }
    function key(e) { if (e.key === "Escape" || e.key === " " || e.key === "Enter") { e.preventDefault(); e.stopPropagation(); if (!started) gate.onclick(e); else if (!opts.noSkip) skipped(); } }
    function skipped() { if (opts.skipped) { var d = opts.done; opts.done = opts.skipped; finish(); void d; } else finish(); } // skipping the ark skips the whole opening (the Lantern film after it too)
    skip.onclick = function (e) { e.stopPropagation(); skipped(); };
    if (opts.noSkip) skip.remove(); // a device's first opening plays through (K-0041)
    document.addEventListener("keydown", key, true);

    var fired = {}, shake = 0;
    function sfx(name, v) { if (SB.Audio && SB.Audio.play) try { SB.Audio.play(name, { vol: v == null ? 1 : v }); } catch (e) {} }
    function once(k, name, v, sh) { if (fired[k]) return; fired[k] = 1; sfx(name, v); if (sh) shake = Math.max(shake, sh); }
    function px(x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), w, h); }
    function oval(cx, cy, rx, ry, c) { ctx.fillStyle = c; for (var y = -ry; y <= ry; y++) { var hw = Math.round(rx * Math.sqrt(Math.max(0, 1 - (y * y) / (ry * ry)))); ctx.fillRect(Math.round(cx - hw), Math.round(cy + y), hw * 2 + 1, 1); } }

    // ---- the film's pieces: a wooden ark on a sea at dusk, a storm, an island, pods on a beach (4.56) ----
    var HZ = 112; // the horizon in the sea shots
    function hex(c) { return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)]; }
    function mix(a, b, k) { k = Math.max(0, Math.min(1, k)); var A = hex(a), B = hex(b); return "rgb(" + Math.round(A[0] + (B[0] - A[0]) * k) + "," + Math.round(A[1] + (B[1] - A[1]) * k) + "," + Math.round(A[2] + (B[2] - A[2]) * k) + ")"; }
    function rgba(c, a) { var A = hex(c); return "rgba(" + A[0] + "," + A[1] + "," + A[2] + "," + Math.max(0, Math.min(1, a)) + ")"; }
    // the sky in flat pixel bands, top colour to horizon colour
    function sky(top, bot, y1) { var n = 9, h = Math.ceil(y1 / n); for (var i = 0; i < n; i++) px(0, i * h, W, h, mix(top, bot, i / (n - 1))); }
    // the sea: bands that darken toward the viewer, and foam dashes that roll with the swell
    function sea(t, y0, top, bot, foam, rough) {
      var n = 7, h = Math.ceil((H - y0) / n);
      for (var i = 0; i < n; i++) px(0, y0 + i * h, W, h, mix(top, bot, i / (n - 1)));
      for (var row = 0; row < 11; row++) {
        var yy = y0 + 2 + row * row * 0.62, sp = 6 + row * 3, len = 2 + Math.round(row * 0.6);
        for (var j = 0; j < 9; j++) {
          var xx = ((j * 41 + row * 17 + t * sp) % (W + 30)) - 15, bob = Math.sin(xx * 0.06 + t * 1.7 + row) * rough * (0.3 + row * 0.08);
          px(xx, yy + bob, len, 1, rgba(foam, 0.35 + row * 0.04));
        }
      }
    }
    function sun(x, y, rr, c, y1) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, y1); ctx.clip(); oval(x, y, rr + 4, rr + 4, rgba(c, 0.18)); oval(x, y, rr, rr, c); ctx.restore(); }
    // the island: a green hill with round trees, dark rocks at the waterline. `light` 0 is night, 1 is morning
    function island(x0, y0, light, rocks) {
      var g1 = mix("#1d2c2a", "#6fae5a", light), g2 = mix("#142220", "#4f8a46", light), tr = mix("#16261f", "#3f7a3c", light), rk = mix("#1a1a22", "#6b6a72", light);
      for (var x = 0; x < 150; x++) {
        var hgt = Math.round(30 * Math.sin(Math.min(1, x / 120) * Math.PI * 0.9) + 6 * Math.sin(x * 0.11));
        if (hgt < 1) continue;
        px(x0 + x, y0 - hgt, 1, hgt, x % 7 < 4 ? g1 : g2);
      }
      [[22, 14], [38, 22], [52, 28], [70, 30], [86, 27], [103, 20]].forEach(function (p) { px(x0 + p[0], y0 - p[1] - 2, 1, 5, rgba("#2a1a14", 0.9)); oval(x0 + p[0], y0 - p[1] - 6, 4, 4, tr); oval(x0 + p[0] - 1, y0 - p[1] - 7, 2, 2, g1); });
      if (rocks) [[-6, 3, 7, 5], [4, 5, 6, 4], [-14, 6, 4, 3]].forEach(function (q) { oval(x0 + q[0], y0 + q[1], q[2], q[3], rk); px(x0 + q[0] - q[2] + 2, y0 + q[1] - q[3] + 1, q[2], 1, mix("#2d2d38", "#9a99a0", light)); });
    }
    // the ark: a round-bellied wooden sailing ship, sails up, cabin windows warm, its great lamp at the masthead.
    // `tilt` leans it (a slope, drawn column by column so the pixels stay crisp); `lamp` 0..1 is the lamp's light
    function ark(x, y, t, tilt, lamp, broke) {
      tilt = tilt || 0;
      function sy(cx) { return Math.round(cx * tilt); }
      for (var cx = -36; cx <= 36; cx++) {
        var top = y - 2 - (cx > 24 ? (cx - 24) * 0.7 : cx < -30 ? (-30 - cx) * 0.5 : 0), bot = y + 12 - (Math.abs(cx) > 22 ? (Math.abs(cx) - 22) * 0.75 : 0), o = sy(cx);
        if (bot <= top) continue;
        px(x + cx, top - 1 + o, 1, bot - top + 2, "#2a1a14");
        px(x + cx, top + o, 1, bot - top, cx % 9 === 0 ? "#7a4829" : "#8f5733");
        px(x + cx, top + o, 1, 1, "#c99560");
        px(x + cx, y + 4 + o, 1, 1, "#6b3e24"); px(x + cx, y + 8 + o, 1, 1, "#6b3e24");
      }
      var win = lamp > 0.15 ? "#ffd27a" : "#5a4535";
      [-22, -12, -2, 8].forEach(function (c) { px(x + c, y + 5 + sy(c), 3, 2, win); });
      // the cabin on deck
      for (var c2 = -16; c2 <= 2; c2++) px(x + c2, y - 9 + sy(c2), 1, 7, c2 === -16 || c2 === 2 ? "#2a1a14" : "#b07b45");
      for (c2 = -17; c2 <= 3; c2++) px(x + c2, y - 10 + sy(c2), 1, 1, "#5b3a26");
      px(x - 10, y - 7 + sy(-10), 3, 2, win); px(x - 4, y - 7 + sy(-4), 3, 2, win);
      // masts and sails (the fore mast is snapped once the ark has struck)
      var mx = -6, top2 = broke ? 22 : 46;
      for (var m = 2; m < top2; m++) px(x + mx + Math.round(-m * tilt), y - m + sy(mx), 2, 1, "#4a2e1d");
      if (!broke) {
        for (var s = 0; s < 26; s++) {
          var wdt = Math.round(9 + Math.sin((s / 25) * Math.PI) * 6 + Math.sin(t * 2 + s * 0.3) * 0.8), yy = y - 40 + s, lean = Math.round(-(40 - s) * tilt);
          px(x + mx + 2 + lean, yy + sy(mx), wdt, 1, s % 8 === 0 ? "#d9c9a5" : "#f3e6c8");
          px(x + mx + 1 + wdt + lean, yy + sy(mx), 1, 1, "#b8a582");
        }
        px(x + mx + 2 + Math.round(-30 * tilt), y - 30 + sy(mx), 6, 2, "#e9a35a"); // a patch the smols sewed on
      }
      var fx = 18;
      for (m = 2; m < (broke ? 10 : 30); m++) px(x + fx + Math.round(-m * tilt), y - m + sy(fx), 1, 1, "#4a2e1d");
      if (!broke) for (s = 0; s < 16; s++) { var w2 = Math.round(5 + Math.sin((s / 15) * Math.PI) * 4); px(x + fx + 1 + Math.round(-(26 - s) * tilt), y - 26 + s + sy(fx), w2, 1, "#efe0be"); }
      // the great lamp at the masthead
      if (!broke) {
        var lx = x + mx + Math.round(-48 * tilt), ly = y - 51 + sy(mx), fl = lamp * (0.85 + Math.sin(t * 13) * 0.08 + Math.sin(t * 31) * 0.05);
        if (fl > 0.05) { for (var g = 4; g >= 1; g--) oval(lx + 1, ly + 3, 3 + g * 4, 3 + g * 4, rgba("#ffd98a", fl * 0.07 * (5 - g))); }
        px(lx - 2, ly, 6, 1, "#3a2416"); px(lx - 2, ly + 6, 6, 1, "#3a2416"); px(lx - 2, ly + 1, 1, 5, "#3a2416"); px(lx + 3, ly + 1, 1, 5, "#3a2416");
        px(lx - 1, ly + 1, 4, 5, fl > 0.05 ? mix("#7a5a3a", "#fff1b8", fl) : "#3b3b4a");
        if (fl > 0.3) px(lx, ly + 2, 2, 2, "#ffffff");
      }
    }
    // storm clouds roll in from the right; grump eyes blink in them
    var clouds = [];
    for (var ci = 0; ci < 9; ci++) clouds.push({ x: ci * 44 + r() * 20, y: 8 + r() * 30, rx: 26 + r() * 20, ry: 9 + r() * 7, eyes: ci % 3 === 1 });
    function storm(t, k) {
      clouds.forEach(function (c, i) {
        var x = c.x + (1 - k) * 360 - t * 3;
        oval(x, c.y + 4, c.rx, c.ry, "#1c1930"); oval(x - 6, c.y, c.rx * 0.7, c.ry * 0.8, "#2b2645"); oval(x + 8, c.y - 3, c.rx * 0.45, c.ry * 0.6, "#383257");
        if (c.eyes && k > 0.7 && Math.sin(t * 2.3 + i * 2) > -0.6) { px(x - 4, c.y + 2, 2, 1, "#ff5a6a"); px(x + 2, c.y + 2, 2, 1, "#ff5a6a"); }
      });
    }
    var rain = [];
    for (var ri = 0; ri < 90; ri++) rain.push({ x: r() * W, y: r() * H, v: 140 + r() * 80 });
    function rainy(dt, k) { ctx.fillStyle = "rgba(190,205,235,0.45)"; for (var i = 0; i < rain.length * k; i++) { var d = rain[i]; d.y += d.v * dt; d.x -= d.v * 0.35 * dt; if (d.y > H) { d.y -= H; d.x = r() * W + 40; } if (d.x < 0) d.x += W; ctx.fillRect(Math.round(d.x), Math.round(d.y), 1, 3); } }
    function bolt(x, y0, y1) { var xx = x; for (var y = y0; y < y1; y += 3) { xx += Math.round((r() - 0.5) * 6); px(xx, y, 2, 3, "#fffbe6"); } }
    // a sleeper's pod: a cream shell with a lime band, like a seed
    function pod(x, y, glow) { if (glow) for (var g = 3; g >= 1; g--) oval(x, y, 3 + g * 3, 2 + g * 3, rgba("#ffe7a0", glow * 0.12 * (4 - g))); oval(x, y, 5, 3, "#2a1a14"); oval(x, y, 4, 2, "#efe3c2"); px(x - 4, y, 9, 1, "#c5ff49"); px(x - 2, y - 2, 2, 1, "#ffffff"); }
    // you: the lamp's last little flame
    function flame(x, y, t, k) {
      for (var g = 4; g >= 1; g--) oval(x, y, 2 + g * 3, 2 + g * 3, rgba("#ffd98a", 0.08 * (5 - g) * k));
      var f = Math.round(Math.sin(t * 18) * 1);
      px(x - 1, y - 1, 3, 4, "#ff9a3c"); px(x - 1 + f, y - 3, 2, 3, "#ffc35a"); px(x, y, 1, 2, "#fff6d0");
    }
    // the lighthouse the smols build at the end (the beacon), and its turning beam
    function lighthouse(x, y, t, on) {
      for (var i = 0; i < 26; i++) { var w = Math.round(5 - i * 0.08); px(x - w, y - i, w * 2 + 1, 1, Math.floor(i / 5) % 2 ? "#c8524a" : "#f1e9dc"); }
      px(x - 5, y - 31, 11, 5, "#2a1a14"); px(x - 4, y - 30, 9, 3, on ? "#fff1b8" : "#4a4050"); px(x - 6, y - 33, 13, 2, "#3a2a33");
      if (on) {
        var a = Math.sin(t * 0.9), dir = a > 0 ? 1 : -1, len = 60 + Math.abs(a) * 220;
        for (var k = 0; k < len; k += 2) { var spread = 2 + k * 0.08; ctx.fillStyle = "rgba(255,240,180," + 0.22 * (1 - k / len) + ")"; ctx.fillRect(Math.round(x + dir * k), Math.round(y - 29 - spread / 2 - k * 0.05), 2, Math.round(spread)); }
        for (var g = 3; g >= 1; g--) oval(x, y - 29, 3 + g * 4, 3 + g * 4, rgba("#ffe7a0", 0.1 * (4 - g)));
      }
    }
    function smolDot(x, y, c, t, i) { var hop = Math.max(0, Math.sin(t * 6 + i)) * 2; px(x - 1, y - 3 - hop, 3, 3, c); px(x, y - 2 - hop, 1, 1, "#1a1222"); }

    // the ending, in three shots: the beacon lights over the sea, another ark turns for home, the smols meet it
    function drawEnd(t, dt) {
      if (t < 6.4) {
        sky("#141633", "#3a3a6a", HZ); stars.forEach(function (s) { px(s.x, s.y * 0.6, 1, 1, rgba("#ffffff", 0.5 * s.z)); });
        sea(t, HZ, "#1d3150", "#0d1828", "#9fb8d8", 1);
        island(150, HZ, 0.15, true);
        lighthouse(222, HZ - 28, t, t > 0.8);
        if (t > 0.8 && t < 1.1) boom(222, HZ - 58, 8, 30, GLOW);
        for (var i = 0; i < 7; i++) smolDot(168 + i * 7, HZ - 3, ["#c5ff49", "#ffd84a", "#8fd3ff", "#ff9fb6"][i % 4], t, i);
      } else if (t < 12.6) {
        var lt = t - 6.4;
        sky("#141633", "#4a3f6e", HZ); stars.forEach(function (s) { px(s.x, s.y * 0.6, 1, 1, rgba("#ffffff", 0.5 * s.z)); });
        sea(t, HZ, "#22375a", "#0d1828", "#9fb8d8", 1.2);
        lighthouse(W - 16, HZ - 4, t * 1.4, true);
        ctx.save(); ctx.translate(Math.round(-40 + ease(lt / 5.5) * 140), 0);
        ark(0, HZ + 1 + Math.sin(t * 1.6) * 1.5, t, Math.sin(t * 1.1) * 0.03, 1, false); ctx.restore();
      } else {
        var lt2 = t - 12.6;
        sky("#8fbfe0", "#ffd9a8", HZ);
        sun(250, HZ - 30, 12, "#fff0c0", HZ);
        sea(t, HZ, "#5d9cc0", "#2f6b8f", "#e8f4ff", 0.6);
        island(150, HZ, 1, true);
        lighthouse(222, HZ - 28, t, false);
        ark(92, HZ + 2 + Math.sin(t * 1.2), t, 0, 1, false);
        for (var j = 0; j < 9; j++) smolDot(150 + j * 6, HZ - 2, ["#c5ff49", "#ffd84a", "#8fd3ff", "#ff9fb6"][j % 4], t, j);
        if (lt2 > 6) { var a = Math.min(1, (lt2 - 6) * 0.7); ctx.fillStyle = "rgba(20,16,30," + a + ")"; ctx.fillRect(0, 0, W, H); if (a > 0.6) { ctx.fillStyle = "rgba(255,216,74," + (a - 0.6) * 2.5 + ")"; ctx.font = "bold 16px monospace"; ctx.textAlign = "center"; ctx.fillText("the end", W / 2, H / 2 - 20); ctx.font = "9px monospace"; ctx.fillStyle = "rgba(232,228,240," + (a - 0.6) * 2.5 + ")"; ctx.fillText("(of the beginning)", W / 2, H / 2 - 6); } }
      }
    }
    // a pod washes up: surf rolls it onto the sand and it settles with a glint
    var podPuff = false;
    function drawPod(t) {
      sky("#8fc3e6", "#fde2b8", 70);
      sun(60, 40, 10, "#fff3c4", 70);
      sea(t, 70, "#6aa9c9", "#3d7fa3", "#f2fbff", 0.8);
      var sandTop = 100;
      for (var x = 0; x < W; x++) { var wv = Math.round(Math.sin(x * 0.04 + t * 1.8) * 3 + Math.sin(x * 0.11) * 1.5); px(x, sandTop + wv, 1, H - sandTop - wv, x % 5 < 3 ? "#ecd39e" : "#e2c58c"); px(x, sandTop + wv, 1, 1, "#f8f1df"); }
      var k = ease(t / 3.2), x0 = 80 + k * 110, y0 = 84 + k * 26 + Math.sin(t * 5) * (1 - k) * 3;
      pod(x0, y0, t > 3 ? Math.min(1, (t - 3) * 2) : 0);
      if (t > 3.2 && !podPuff) { podPuff = true; boom(x0, y0, 14, 22, GLOW); }
      if (t > 3.2) once("podland", "pop", 0.6, 0);
      // 4.56: ease out to the letterbox dark, not to white (a full white panel read as a blank, broken frame on phones)
      if (t > 3.9) { ctx.fillStyle = "rgba(7,6,13," + Math.min(1, (t - 3.9) * 1.6) + ")"; ctx.fillRect(0, 0, W, H); }
    }
    var FIRE = ["#ffffff", "#ffd84a", "#ff9f43", "#ff4f5e", "#8fe6dc", "#3a2a33"], GLOW = ["#ffffff", "#ffd84a", "#c5ff49", "#e6dcff"];
    function boom(x, y, n, sz, pal) {
      pal = pal || FIRE;
      for (var i = 0; i < n; i++) { var a = r() * 6.283, s = (0.3 + r()) * sz; bits.push({ x: x, y: y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 0.6 + r() * 1.2, t: 0, c: pal[Math.floor(r() * pal.length)], w: r() < 0.2 ? 3 : r() < 0.5 ? 2 : 1 }); }
    }

    // the opening, in four shots. Story seconds:
    //   0-5.2   dusk at sea: the ark sails west, lamp lit, the sun going down
    //   5.2-9.8 the storm: clouds with eyes roll in, rain, the swell climbs, the lamp gutters and goes out
    //   9.8-13.8 the rocks: lightning shows an island, the ark strikes, pods tumble out into the surf
    //   13.8-    morning on the beach: the wreck on the rocks far off, pods on the sand, a little flame comes down to one
    function drawOpen(t, dt) {
      if (t < 9.8) {
        var k = ease((t - 5.2) / 2.4), lampK = t < 8.2 ? 1 : t < 9.1 ? (Math.sin(t * 40) > 0 ? 0.8 : 0.15) * (9.1 - t) / 0.9 : 0;
        sky(rgbHex(mix("#3b2f5c", "#17152b", k)), rgbHex(mix("#f2a36b", "#3a3556", k)), HZ);
        if (k < 1) sun(64, HZ - 4 + k * 14, 13, rgbHex(mix("#ffd38a", "#7a5a6a", k)), HZ);
        stars.forEach(function (s, i) { if (i % 3 === 0) px(s.x, s.y * 0.5, 1, 1, rgba("#fff6e0", 0.35 * (1 - k) * Math.min(1, t / 3))); });
        storm(t, k);
        var rough = 1 + k * 4;
        if (t > 8.6) island(214, HZ, 0.05, true);
        sea(t, HZ, rgbHex(mix("#3d6c8a", "#1c2c44", k)), rgbHex(mix("#1f3b55", "#0b1422", k)), "#cfe8f0", rough);
        var ax = 70 + t * 11, ay = HZ + 1 + Math.sin(t * 1.4) * (1 + k * 3);
        ark(ax, ay, t, Math.sin(t * 1.3) * (0.02 + k * 0.08), lampK, false);
        rainy(dt, k);
        if (t > 6.0) once("thunder1", "thunder", 0.6, 1);
        if (t > 9.0) once("lampout", "thunder", 1, 2);
        var fl = Math.max(t > 7.1 && t < 7.4 ? 1 - (t - 7.1) / 0.3 : 0, t > 9.0 && t < 9.4 ? 1 - (t - 9.0) / 0.4 : 0);
        if (fl > 0) { if (fl > 0.6) bolt(250, 20, HZ); ctx.fillStyle = "rgba(240,240,255," + fl * 0.5 + ")"; ctx.fillRect(0, 0, W, H); }
      } else if (t < 13.8) {
        var lt = t - 9.8, hit = 10.6;
        sky("#17152b", "#3a3556", HZ);
        storm(t, 1);
        island(214, HZ, 0.12, true);
        sea(t, HZ, "#1c2c44", "#0b1422", "#cfe8f0", 5 - lt);
        var sx = Math.min(200, 70 + t * 11), tilt = t < hit ? Math.sin(t * 1.3) * 0.1 : Math.min(0.28, 0.1 + (t - hit) * 0.25);
        ark(sx, HZ + 1 + (t < hit ? Math.sin(t * 1.4) * 4 : Math.min(6, (t - hit) * 4)), t, tilt, 0, t > hit);
        if (t > hit) once("hit", "boom", 0.9, 5);
        if (t > hit + 0.05 && !pods.length) for (var p = 0; p < 7; p++) pods.push({ x: sx + (r() - 0.5) * 30, y: HZ - 6, vx: -40 + r() * 70, vy: -50 - r() * 30, hero: p === 3 });
        pods.forEach(function (q) { q.vy += 90 * dt; q.x += q.vx * dt; q.y += q.vy * dt; if (q.y > HZ + 8 + (q.hero ? 6 : 0)) { q.y = HZ + 8 + (q.hero ? 6 : 0) + Math.sin(t * 3 + q.x) * 1.5; q.vy = 0; q.vx *= 0.9; } pod(q.x, q.y, 0); });
        rainy(dt, Math.max(0.2, 1 - lt / 4));
        var fl2 = t > hit && t < hit + 0.35 ? 1 - (t - hit) / 0.35 : 0;
        if (fl2 > 0) { bolt(sx + 30, 10, HZ - 10); ctx.fillStyle = "rgba(240,240,255," + fl2 * 0.55 + ")"; ctx.fillRect(0, 0, W, H); }
        if (t > 13.2) { ctx.fillStyle = "rgba(255,244,220," + Math.min(1, (t - 13.2) / 0.6) + ")"; ctx.fillRect(0, 0, W, H); }
      } else {
        var mt = t - 13.8, HB = 58; // high in the frame: the caption covers the bottom quarter
        sky("#9cc7e0", "#fde3bd", HB);
        sun(250, HB - 6, 12, "#fff0c0", HB);
        sea(t, HB, "#7fb4cf", "#4f8fb0", "#f4fbff", 0.5);
        ctx.save(); ctx.translate(-150, HB - HZ); island(214, HZ, 0.55, true); ctx.restore();
        ark(54, HB + 1, t, 0.22, 0, true); // the wreck, far off on its rocks
        var sandTop = 90;
        for (var x = 0; x < W; x++) { var wv = Math.round(Math.sin(x * 0.04 + t * 1.2) * 2 + Math.sin(x * 0.13) * 1.5); px(x, sandTop + wv, 1, H - sandTop - wv, x % 5 < 3 ? "#ecd39e" : "#e2c58c"); px(x, sandTop + wv, 1, 1, "#f8f1df"); }
        // grass and a little tree on the right, where the nest will be
        for (x = 236; x < W; x++) { var gh = Math.round(18 + Math.sin(x * 0.07) * 4 + (x - 236) * 0.25); px(x, sandTop + 6 - gh, 1, gh + 2, x % 4 < 2 ? "#7fbf5e" : "#6aa84e"); }
        px(282, 48, 3, 26, "#5b3a26"); oval(283, 44, 14, 10, "#4f8a46"); oval(280, 41, 8, 6, "#7fbf5e"); oval(292, 48, 4, 3, "#d8504a");
        pod(96, 104, 0); pod(132, 114, 0); pod(208, 110, 0);
        var arrive = Math.min(1, mt / 3.2), fx = 220 - ease(arrive) * 50, fy = 8 + ease(arrive) * 98 + Math.sin(mt * 3) * (1 - arrive) * 6;
        var hero = Math.max(0, Math.min(1, (mt - 3.0) * 1.5));
        pod(170, 110, hero);
        if (mt < 3.6) { flame(fx, fy, t, 1); if (r() < 0.6) bits.push({ x: fx, y: fy + 2, vx: (r() - 0.5) * 8, vy: 6 + r() * 6, life: 0.5 + r() * 0.5, t: 0, c: r() < 0.5 ? "#ffd84a" : "#fff6d0", w: 1 }); }
        if (mt > 3.2) once("into", "pop", 0.7, 0);
        if (mt > 3.3 && mt < 3.6) boom(170, 108, 3, 18, GLOW);
        if (mt > 3.6) { var wig = Math.round(Math.sin(t * 14) * Math.max(0, 1 - (mt - 3.6)) * 1.5); pod(170 + wig, 110, hero); }
        if (mt > 4.9) { ctx.fillStyle = "rgba(255,255,255," + Math.min(1, (mt - 4.9) * 1.4) + ")"; ctx.fillRect(0, 0, W, H); }
      }
    }
    function rgbHex(c) { var m = /rgb\((\d+),(\d+),(\d+)\)/.exec(c); return m ? "#" + [m[1], m[2], m[3]].map(function (v) { return (+v).toString(16).padStart(2, "0"); }).join("") : c; }

    var lastF = 0, lastT = 0;
    // a small "sound on" hint for the story's first seconds (K-0057): the smol voices tell half of it
    if (!ending && !podFall) {
      var snd = document.createElement("div"); snd.className = "introsound"; snd.textContent = "🔊 sound on";
      snd.style.cssText = "position:absolute;left:50%;top:14px;transform:translateX(-50%);padding:5px 12px;border-radius:999px;background:rgba(16,17,20,.72);color:#f5f3ed;font:700 13px/1.2 ui-monospace,Menlo,Consolas,monospace;letter-spacing:.02em;pointer-events:none;opacity:0;transition:opacity .5s;z-index:3";
      wrap.appendChild(snd);
      setTimeout(function () { snd.style.opacity = "1"; }, 250);
      setTimeout(function () { snd.style.opacity = "0"; setTimeout(function () { snd.remove(); }, 600); }, 4200);
    }
    function frame() {
      if (done) return;
      try { draw(); } catch (e) { if (window.console) console.warn("[smol] intro", e); finish(); } // never leave the island hidden
    }
    function draw() {
      var now = performance.now(), t = (now - t0) / 1000;
      if (!ending && !podFall) t = warp(t);
      var dt = lastF ? Math.min(0.1, Math.max(0, t - lastT)) : 1 / 60; // story time from the clock, so slow devices keep pace
      lastF = now; lastT = t;
      if (t > dur) { finish(); return; }
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = "#07060d"; ctx.fillRect(0, 0, W, H);
      // impacts shake the camera
      if (shake > 0.05) { ctx.setTransform(1, 0, 0, 1, Math.round((r() - 0.5) * shake * 2), Math.round((r() - 0.5) * shake * 2)); shake *= Math.pow(0.02, dt); } else shake = 0;
      if (ending) drawEnd(t, dt);
      else if (podFall) drawPod(t);
      else drawOpen(t, dt);
      bits = bits.filter(function (b) { b.t += dt; b.x += b.vx * dt; b.y += b.vy * dt; b.vx *= 0.97; b.vy *= 0.97; if (b.t > b.life) return false; px(b.x, b.y, b.w, b.w, b.c); return true; });
      if (t > 9.6 && t < 16) pods.forEach(function (p) { p.x += p.vx * dt; p.y += p.vy * dt; for (var k2 = 0; k2 < 5; k2++) px(p.x - p.vx * 0.02 * k2, p.y - p.vy * 0.02 * k2, 1, 1, k2 < 2 ? "#ffd84a" : "#ff9f43"); px(p.x, p.y, 3, 2, p.hero ? "#c5ff49" : "#e8e4f0"); });
      // captions: smol-speak typed out word by word (each word blipped), then the subtitle
      var li = -1;
      for (var q = 0; q < lines.length; q++) if (t >= lines[q].at) li = q;
      if (li !== lineI) { lineI = li; cur = lines[li]; typed = 0; typeT = 0; subEl.textContent = ""; smolEl.textContent = ""; cap.classList.toggle("on", !!cur); }
      if (cur) {
        var words = cur.smol.split(" ");
        var should = Math.min(words.length, Math.floor((t - cur.at) / 0.22) + 1);
        if (typed < should) {
          typed++;
          smolEl.textContent = words.slice(0, typed).join(" ");
          if (SB.Audio && SB.Audio.voice) SB.Audio.voice(words[typed - 1], /GRUMP/.test(words[typed - 1]) ? -0.4 : 0.55);
        }
        if (!subEl.textContent) subEl.textContent = cur.sub; // 4.56: the line you read is there at once; the smols' words type in under it
      }
      requestAnimationFrame(frame);
    }
    // one still frame behind the title: the ark at dusk
    try { drawOpen(0.4, 0); } catch (e) { ctx.fillStyle = "#07060d"; ctx.fillRect(0, 0, W, H); }
    if (opts.noGate) gate.onclick({ stopPropagation: function () {} });
    return { skip: finish };
  };
})();
