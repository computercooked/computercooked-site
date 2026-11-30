/* Golden gary, "Gold Guy" to players (golden.css; deck.js loads it when idle). First after 40-90 s visible, then 3+ min apart, 5 a day.
   First catch on this device: "You found Gold Guy! +25 XP" to cc-guest-xp (.xp only, same store and amount as before).
   Every catch after that (or after a reload) is a quiet hello with no XP. cc-golden {caught, firstAt, lastAt, paid};
   1 in 20 is cursed (looks different, unlocks the "cursed" secret, same one-time reward rule). Test: ?golden=now|cursed */
(function () {
  "use strict";
  var D = document;
  if (window.ccGolden || self != top || D.getElementById("game-frame")) return;
  function st(s) { return s ? sessionStorage : localStorage; }
  function rd(k, d, s) { try { return JSON.parse(st(s).getItem(k)) || d; } catch (e) { return d; } }
  function wr(k, v, s) { try { st(s).setItem(k, JSON.stringify(v)); } catch (e) {} }
  function rnd(a, b) { return a + Math.random() * (b - a); }
  var still = matchMedia("(prefers-reduced-motion: reduce)").matches, XP_FIRST = 25;
  var AGAIN = ["Gold Guy says hi again.", "Gold Guy waves. You already found him.", "Gold Guy again. Still shiny."];
  var AGAIN_CURSED = ["Cursed Gold Guy says hi. He's warm.", "Cursed Gold Guy again. Best not to ask."];
  var css = D.createElement("link"), q = /[?&]golden=(now|cursed)/.exec(location.search);
  css.rel = "stylesheet"; css.href = "/assets/golden.css";
  css.onload = function () { if (q) spawn(q[1] == "cursed" || null); };
  D.head.appendChild(css);
  var tst = D.createElement("p"), tt = 0, btn = null;
  tst.className = "gg-toast"; tst.setAttribute("role", "status");
  D.body.appendChild(tst);

  function field() {
    var a = D.activeElement;
    return a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable) ? a.getBoundingClientRect() : null;
  }
  function over(f, l, r, t, b) { return f && f.left < r && f.right > l && f.top < b && f.bottom > t; }
  function spawn(cursed) {
    if (btn) return false;
    if (cursed == null) cursed = rnd(0, 1) < .05;
    var W = innerWidth, ph = W < 768, top = ph ? 24 : 76, y = Math.round(rnd(top, Math.max(top, innerHeight - 53 - (ph ? 100 : 72)))),
      side = rnd(0, 1) < .5 ? "l" : "r", drift = !still && rnd(0, 1) < .4, f = field();
    function hits(sd) { var x = drift || sd == "l" ? 0 : W - 72; return over(f, x, drift ? W : x + 72, y - 8, y + 61); }
    if (hits(side)) side = side == "l" ? "r" : "l";
    if (hits(side)) return false;
    btn = D.createElement("button");
    btn.className = "gg gg-" + (drift ? "drift" : "peek") + " gg-" + side + (cursed ? " gg-cursed" : "") + (still ? " gg-still" : "");
    btn.setAttribute("aria-label", rd("cc-golden", {}).paid || +rd("cc-golden", {}).caught > 0 ? "Gold Guy (already found)" : "Gold Guy: click to find him");
    btn.style.top = y + "px";
    if (drift) btn.style.setProperty("--dx", (side == "l" ? 1 : -1) * (W + 72) + "px");
    btn.innerHTML = '<img src="/assets/gary.svg" alt="" width="48" height="53">';
    btn.onclick = caught;
    btn.onanimationend = function (e) { if (e.target == this) { this.remove(); btn = null; } };
    D.body.appendChild(btn);
    return true;
  }
  function caught() {
    if (this.dataset.done) return;
    this.dataset.done = 1;
    var r = this.getBoundingClientRect(), cursed = this.classList.contains("gg-cursed"), c = rd("cc-golden", {}), now = Date.now();
    if (typeof c != "object") c = {};
    // one reward per device, ever: anyone who caught him before this change (caught > 0) has already had theirs
    var first = !c.paid && !(+c.caught > 0), msg;
    this.style.cssText = "left:" + r.left + "px;top:" + r.top + "px;right:auto";
    this.classList.add("gg-caught");
    c.caught = (+c.caught || 0) + 1; c.firstAt = c.firstAt || now; c.lastAt = now;
    if (first) {
      // mark paid before adding xp, so a second click, tab or reload can never pay twice
      c.paid = now; wr("cc-golden", c);
      var g = rd("cc-guest-xp", {});
      if (typeof g != "object") g = {};
      g.xp = (+g.xp || 0) + XP_FIRST; wr("cc-guest-xp", g);
      if (!still) burst(r.left + 24, r.top + 26, cursed);
      msg = "You found Gold Guy! +" + XP_FIRST + " XP";
    } else {
      wr("cc-golden", c);
      var l = cursed ? AGAIN_CURSED : AGAIN;
      msg = l[Math.floor(Math.random() * l.length)];
    }
    D.dispatchEvent(new CustomEvent("cc:secret", { detail: "golden" })); // secrets, assets/deck.js (first time only, no xp)
    if (cursed) D.dispatchEvent(new CustomEvent("cc:secret", { detail: "cursed" }));
    tst.textContent = msg;
    tst.classList.toggle("gg-quiet", !first);
    tst.classList.add("on"); clearTimeout(tt);
    tt = setTimeout(function () { tst.classList.remove("on"); }, first ? 4200 : 2600);
  }
  function burst(x, y, cursed) {
    var b = D.createElement("div"), h = "", i, a, d;
    b.className = "gg-burst" + (cursed ? " gg-cursed" : "");
    b.style.cssText = "left:" + x + "px;top:" + y + "px";
    for (i = 0; i < 12; i++) { a = i * 0.52; d = 28 + i % 3 * 12; h += '<i style="--x:' + Math.round(Math.cos(a) * d) + "px;--y:" + Math.round(Math.sin(a) * d) + 'px"></i>'; }
    b.innerHTML = h;
    D.body.appendChild(b);
    setTimeout(function () { b.remove(); }, 800);
  }
  D.addEventListener("visibilitychange", function () { if (btn) btn.classList.toggle("gg-paused", D.hidden); });
  D.addEventListener("focusin", function () {
    var r = btn && !btn.dataset.done && btn.getBoundingClientRect();
    if (r && over(field(), r.left, r.right, r.top, r.bottom)) { btn.dataset.done = 1; btn.classList.add("gg-shoo"); }
  });

  // t: visible seconds this visit (sessionStorage); cc-golden-day: shown today, last shown (any tab)
  // the 1 s clock only runs while the tab is visible (speed pass: no wake-ups in a background tab); the count is saved
  // every 5 s and when the tab hides or the page goes, not on every tick
  var t = rd("cc-golden-t", null, 1) || { s: 0, due: Math.round(rnd(40, 90)) }, clk = 0;
  function save() { wr("cc-golden-t", t, 1); }
  function run() { if (!clk && !D.hidden) clk = setInterval(tick, 1000); }
  D.addEventListener("visibilitychange", function () { if (D.hidden) { clearInterval(clk); clk = 0; save(); } else run(); });
  addEventListener("pagehide", save);
  run();
  function tick() {
    if (D.hidden) return;
    t.s++;
    if (!btn && t.s >= t.due) {
      var d = rd("cc-golden-day", {}), now = Date.now(), k = new Date().toDateString();
      if (d.d != k) d = { d: k, n: 0, t: 0 };
      if (d.n >= 5) t.due = t.s + 600;
      else if (now - d.t < 180000) t.due = t.s + 30;
      else if (D.querySelector("dialog[open], .is-boss") || !spawn(null)) t.due = t.s + 15;
      else { d.n++; d.t = now; wr("cc-golden-day", d); t.due = t.s + Math.round(rnd(180, 300)); }
    }
    if (t.s % 5 === 0) save();
  }
  window.ccGolden = { spawn: function (c) { return spawn(c == null ? null : !!c); } };
})();
