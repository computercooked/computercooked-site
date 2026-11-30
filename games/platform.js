/* Player-page panel: leaderboard, feedback (thumbs + text), favorite heart, account chip.
   Needs cc-sdk.js loaded first. Mount: <div id="cc-panel" data-game="slug"></div> */
(function () {
  "use strict";
  var panel = document.getElementById("cc-panel");
  var cc = window.cc;
  if (!panel || !cc) return;
  var game = panel.dataset.game || cc._game();
  cc._apiReady().then(function (up) { if (up) mount(); });
  function mount() {
  var me = null, info = null, catalog = null, period = "day";

  function el(html) { var d = document.createElement("div"); d.innerHTML = html.trim(); return d.firstChild; }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }
  function api(path, body) {
    return fetch(path, body ? { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" } : { credentials: "same-origin" })
      .then(function (r) { return r.json().catch(function () { return { ok: false }; }); })
      .catch(function () { return { ok: false, error: "offline?" }; });
  }
  function fmt(n) { return n == null ? "" : (Math.round(n * 10) / 10).toLocaleString("en-US"); }

  panel.innerHTML =
    '<div class="about-card cc-board" hidden>' +
      '<div class="cc-head"><h2><img class="cc-trophy" src="/assets/mascot/trophy.svg" alt="" width="31" height="40">leaderboard</h2>' +
        '<div class="cc-tabs" role="tablist" aria-label="leaderboard period">' +
          '<button type="button" role="tab" data-p="day" aria-selected="true">today</button>' +
          '<button type="button" role="tab" data-p="week" aria-selected="false">week</button>' +
          '<button type="button" role="tab" data-p="all" aria-selected="false">all time</button>' +
          '<button type="button" role="tab" data-p="friends" aria-selected="false" hidden>friends</button>' +
        "</div></div>" +
      '<p class="cc-challenge" hidden></p>' +
      '<ol class="cc-rows" aria-live="polite"><li class="cc-empty">loading…</li></ol>' +
      '<p class="cc-guest" hidden><label>leaderboard name <input type="text" maxlength="16" autocomplete="off" spellcheck="false" placeholder="guest name"></label> <a href="/me/">or make an account</a></p>' +
      '<p class="cc-week-line" hidden></p>' +
      '<div class="cc-runs" hidden></div>' +
    "</div>" +
    '<div class="about-card cc-fb" id="cc-feedback">' +
      '<div class="cc-head"><h2>rate it</h2>' +
        '<button type="button" class="cc-heart" aria-pressed="false" aria-label="favorite" hidden>♡</button></div>' +
      '<div class="cc-thumbs">' +
        '<button type="button" data-r="1" aria-pressed="false" aria-label="thumbs up"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M7 11v9H3v-9zM7 11l4-8c1.7 0 3 1.3 3 3v3h5a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 20H7" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg></button>' +
        '<button type="button" data-r="-1" aria-pressed="false" aria-label="thumbs down"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true" style="transform:rotate(180deg)"><path d="M7 11v9H3v-9zM7 11l4-8c1.7 0 3 1.3 3 3v3h5a2 2 0 0 1 2 2.3l-1.2 7A2 2 0 0 1 17.8 20H7" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/></svg></button>' +
      "</div>" +
      '<label class="cc-label" for="cc-fb-text">what would make this better?</label>' +
      '<textarea id="cc-fb-text" maxlength="1000" rows="3" placeholder="be honest. the computer can take it. (it cannot)"></textarea>' +
      '<div class="cc-row"><button type="button" class="cc-send">send</button><span class="cc-msg" role="status"></span></div>' +
    "</div>";

  /* ---------- K-0030 step 1: XP for guests on this device, and a level bar for everyone ----------
     The same rules as src/xp.js (RULES, the level curve, the site badges a run can earn). For guests it's a
     preview kept in localStorage: at sign-up or log-in the server replays their plays for the real XP
     (src/xp.js replayGuest), so nothing here can be faked into an account. Keep the numbers in step with xp.js. */
  var DAILY3 = ["crash-test-daily", "desktop-jam", "fathom"], DAILY3_XP = 60;
  // game of the day (src/gotd.js): is this page's game today's pick? Then a run pays its play xp twice, as the server
  // does for accounts (and will for this device's runs when they move to an account).
  var GOTD = false;
  api("/api/gotd").then(function (d) { GOTD = !!(d && d.ok && d.game === game); });
  var XP = { base: 10, pctMax: 40, first: 25, streakStep: 5, streakMax: 10, perGameDayCap: 150, minMs: 10000 };
  var TITLES = [[1, "fresh install"], [3, "warm boot"], [5, "fan noise"], [8, "tab hoarder"], [12, "overclocked"], [16, "thermal throttled"], [20, "blue screen veteran"], [25, "fully cooked"], [30, "the kernel"]];
  var BADGES = { first_run: ["boot sequence", 10], play_5: ["sampler platter", 50], play_10: ["tab hopper", 75], play_15: ["the whole arcade", 150],
    streak_3: ["three-peat", 30], streak_7: ["seven day uptime", 100], streak_30: ["always online", 100], runs_25: ["regular", 40], runs_100: ["can't stop", 100],
    top_10: ["leaderboard material", 75], top_3: ["podium", 100], rank_1: ["king of the hill", 100], new_best: ["personal record", 15], marathon: ["marathon", 40],
    level_5: ["promoted", 50], level_10: ["senior engineer", 100] };
  function xpFor(L) { return Math.round(50 * Math.pow(Math.max(0, L - 1), 1.6)); }
  function levelOf(x) {
    var L = 1;
    while (xpFor(L + 1) <= x && L < 999) L++;
    return { level: L, title: TITLES.filter(function (t) { return t[0] <= L; }).pop()[1], xp: x, floor: xpFor(L), next: xpFor(L + 1) };
  }
  var GKEY = "cc-guest-xp";
  function gRead() { try { return JSON.parse(localStorage.getItem(GKEY) || "null") || {}; } catch (e) { return {}; } }
  function gWrite(s) { try { localStorage.setItem(GKEY, JSON.stringify(s)); } catch (e) {} }
  function dayKey(d) { return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); }
  // src/util.js streakFrom: days in a row, with one missed day forgiven per 7
  function streakOf(days, from) {
    var set = {}; days.forEach(function (d) { set[d] = 1; });
    var n = 0, t = new Date(from + "T12:00:00"), i = 0, lastSave = -Infinity;
    for (;;) {
      var prev = new Date(t); prev.setDate(prev.getDate() - 1);
      if (set[dayKey(t)]) n++;
      else if (n > 0 && i - lastSave >= 7 && set[dayKey(prev)]) lastSave = i;
      else break;
      t.setDate(t.getDate() - 1); i++;
    }
    return n;
  }
  function guestAward(d) {
    var dur = d.durationMs || 0;
    if (d.completed === false || dur < XP.minMs) return null;
    var s = gRead();
    s.xp = s.xp || 0; s.runs = s.runs || 0; s.games = s.games || {}; s.days = s.days || []; s.used = s.used || {}; s.badges = s.badges || {};
    var before = s.xp, parts = [], achs = [], day = dayKey(new Date()), r = d.result;
    var pct = r && r.accepted ? Math.round(XP.pctMax * (1 - (r.rank - 1) / Math.max(1, r.players || 1))) : 0;
    var k = day + "|" + d.game, playXp = Math.min(XP.base + pct, Math.max(0, XP.perGameDayCap - (s.used[k] || 0)));
    var used = {}; used[k] = (s.used[k] || 0) + playXp; s.used = used; // only today's caps matter
    if (playXp) parts.push({ kind: "play", xp: playXp });
    if (playXp && GOTD && d.game === game) parts.push({ kind: "gotd", xp: playXp });
    if (playXp < XP.base + pct) parts.push({ kind: "cap", xp: 0 });
    if (!s.games[d.game]) { s.games[d.game] = 1; parts.push({ kind: "first", xp: XP.first }); }
    var firstToday = s.days.indexOf(day) < 0;
    if (firstToday) { s.days.push(day); s.days = s.days.slice(-60); }
    var streak = streakOf(s.days, day);
    if (firstToday) parts.push({ kind: "streak", xp: XP.streakStep * Math.min(streak, XP.streakMax), days: streak });
    // K-0030 step 6: all three Daily 3 games finished today (same bonus the server pays accounts)
    if (DAILY3.indexOf(d.game) >= 0) {
      if (!s.d3 || s.d3.day !== day) s.d3 = { day: day, g: [] };
      if (s.d3.g.indexOf(d.game) < 0) s.d3.g.push(d.game);
      if (!s.d3.paid && DAILY3.every(function (g) { return s.d3.g.indexOf(g) >= 0; })) { s.d3.paid = 1; parts.push({ kind: "daily3", xp: DAILY3_XP }); }
    }
    s.runs++;
    var n = Object.keys(s.games).length, ok = r && r.accepted;
    function give(id) { if (s.badges[id]) return; s.badges[id] = 1; var b = BADGES[id]; achs.push({ id: id, name: b[0], xp: b[1] }); parts.push({ kind: "achievement", xp: b[1], id: id }); }
    [["first_run", true], ["play_5", n >= 5], ["play_10", n >= 10], ["play_15", n >= 15], ["streak_3", streak >= 3], ["streak_7", streak >= 7], ["streak_30", streak >= 30],
     ["runs_25", s.runs >= 25], ["runs_100", s.runs >= 100], ["top_10", ok && r.rank <= 10], ["top_3", ok && r.rank <= 3], ["rank_1", ok && r.rank === 1],
     ["new_best", ok && r.prev_best != null && d.score > r.prev_best], ["marathon", dur >= 600000]].forEach(function (e) { if (e[1]) give(e[0]); });
    function sum() { return parts.reduce(function (a, p) { return a + p.xp; }, 0); }
    if (levelOf(before + sum()).level >= 5) give("level_5");
    if (levelOf(before + sum()).level >= 10) give("level_10");
    s.xp = before + sum(); gWrite(s);
    var a = levelOf(before), b = levelOf(s.xp);
    b.gained = s.xp - before; b.parts = parts; b.achievements = achs; b.leveled_up = b.level > a.level; b.guest = true;
    return b;
  }
  var lvl = el('<div class="cc-level" hidden><div class="cc-level-row"><b class="cc-level-n"></b> <span class="cc-level-t"></span><span class="cc-level-x num"></span></div>' +
    '<div class="cc-level-bar" aria-hidden="true"><span></span></div><p class="cc-level-note" hidden>saved on this device. <a href="/me/">make an account</a> to keep it.</p></div>');
  panel.insertBefore(lvl, panel.firstChild);
  function showLevel(L, guest) {
    if (!L || !L.level) return;
    var fc = lvl.querySelector(".cc-level-face");
    if (!guest && me && me.avatar && window.ccAvatar) {
      if (!fc) { fc = document.createElement("span"); fc.className = "cc-level-face"; fc.setAttribute("aria-hidden", "true"); lvl.querySelector(".cc-level-row").insertBefore(fc, lvl.querySelector(".cc-level-n")); }
      fc.innerHTML = window.ccAvatar(me.avatar);
    } else if (fc) fc.remove();
    lvl.querySelector(".cc-level-n").textContent = "level " + L.level;
    lvl.querySelector(".cc-level-t").textContent = L.title;
    lvl.querySelector(".cc-level-x").textContent = (L.xp - L.floor) + " / " + (L.next - L.floor) + " xp";
    lvl.querySelector(".cc-level-bar span").style.width = Math.max(2, Math.min(100, 100 * (L.xp - L.floor) / Math.max(1, L.next - L.floor))) + "%";
    lvl.querySelector(".cc-level-note").hidden = !guest;
    lvl.hidden = false;
  }

  /* ---------- this device's recently played list, for "jump back in" on the hub ---------- */
  try {
    var rec = JSON.parse(localStorage.getItem("cc-recent") || "[]").filter(function (x) { return x && x.g !== game; });
    rec.unshift({ g: game, t: Date.now() });
    localStorage.setItem("cc-recent", JSON.stringify(rec.slice(0, 12)));
  } catch (e) {}
  /* K-0064: this device's play history, for the homepage's "your desk" row (assets/home.js). One shared key,
     cc-history {slug: {t: last played (ms), n: visits with a run, b: best score}}. No server, no cookie. The best is
     the board's own (MAX, from an accepted run), so it never disagrees with the leaderboard. */
  function hist(fn) {
    try {
      var h = JSON.parse(localStorage.getItem("cc-history") || "{}") || {}, e = h[game] || { t: 0, n: 0 };
      fn(e); h[game] = e;
      localStorage.setItem("cc-history", JSON.stringify(h));
    } catch (err) {}
  }
  // welcome back: coming back to a game played here before (after a break of half an hour or more), a toast says
  // when you last played and the best to beat. Read before this visit is stamped below.
  (function () {
    var e = null;
    try { e = (JSON.parse(localStorage.getItem("cc-history") || "{}") || {})[game]; } catch (err) {}
    if (!e || !e.n || !e.t) return;
    var gap = Date.now() - e.t, min = 60000, hr = 60 * min, day = 24 * hr;
    if (gap < 30 * min) return;
    var ago = gap < hr ? "half an hour ago" : gap < 2 * hr ? "an hour ago" : gap < day ? Math.floor(gap / hr) + " hours ago" : gap < 2 * day ? "yesterday" : gap < 60 * day ? Math.floor(gap / day) + " days ago" : "a while ago";
    var msg = "welcome back. last played " + ago + (typeof e.b === "number" ? ". your best to beat: " + fmt(e.b) + "." : ".");
    setTimeout(function () { if (window.ccToast) window.ccToast(msg); }, 1200);
  })();
  hist(function (e) { e.t = Date.now(); });
  var histRun = false, shortSaid = false;
  // design review 1130: n counts FINISHED runs ("played 3x" after one play counted page visits that started a run)
  document.addEventListener("cc:start", function () { if (!histRun) { histRun = true; hist(function (e) { e.t = Date.now(); }); } });
  document.addEventListener("cc:end", function (ev) { var d = ev.detail || {}; if (d.completed === false || (d.game && d.game !== game)) return; hist(function (e) { e.n = (e.n || 0) + 1; e.t = Date.now(); }); });
  document.addEventListener("cc:end", function (ev) {
    var r = ev.detail && ev.detail.result;
    if (r && r.accepted && typeof r.best === "number") hist(function (e) {
      e.b = r.best;
      // the last 12 accepted scores on this device, for the "your runs" bars under the board
      if (typeof ev.detail.score === "number" && isFinite(ev.detail.score)) e.r = (e.r || []).concat(ev.detail.score).slice(-12);
    });
    showRuns();
  });
  /* "your runs": a bar for each of your last 12 scores here, the newest on the right, your best one lit.
     Kept in cc-history on this device only. Shows from the second run on; bars are sized between your own
     lowest and highest, so it reads the same for games where a lower score wins. */
  function showRuns() {
    var box = panel.querySelector(".cc-runs"), e = null;
    try { e = (JSON.parse(localStorage.getItem("cc-history") || "{}") || {})[game]; } catch (err) {}
    var r = e && Array.isArray(e.r) ? e.r.filter(function (x) { return typeof x === "number" && isFinite(x); }) : [];
    if (!box || r.length < 2) return;
    var lo = Math.min.apply(null, r), hi = Math.max.apply(null, r), last = r[r.length - 1];
    var best = typeof e.b === "number" ? e.b : hi, off = Math.abs(best - last);
    box.innerHTML = '<p class="cc-runs-head"><b>your last ' + r.length + " runs</b> <span>" +
      (off ? esc(fmt(off)) + " off your best" : "that one is your best") + "</span></p>" +
      '<div class="cc-runs-bars" role="img" aria-label="your last ' + r.length + " scores, oldest first: " + esc(r.map(fmt).join(", ")) + '">' +
      r.map(function (x, i) {
        var h = hi > lo ? 18 + Math.round(82 * (x - lo) / (hi - lo)) : 60;
        return '<i class="' + (x === best ? "is-best" : "") + (i === r.length - 1 ? " is-last" : "") + '" style="height:' + h + '%" title="' + esc(fmt(x)) + '"></i>';
      }).join("") + "</div>";
    box.hidden = false;
  }
  showRuns();

  /* ---------- account chip: K-0031 the top bar's "log in" covers this now, so it stays off the page ---------- */
  var chip = el('<a class="cc-chip" href="/me/">log in</a>');

  /* ---------- leaderboard ---------- */
  var board = panel.querySelector(".cc-board");
  var rows = panel.querySelector(".cc-rows");
  var guestBox = panel.querySelector(".cc-guest");
  var guestInput = guestBox.querySelector("input");

  function loadBoard() {
    var friends = period === "friends";
    var url = "/api/leaderboard?game=" + encodeURIComponent(game) + "&period=" + (friends ? "all&friends=1" : period) + "&player=" + encodeURIComponent("a:" + cc._anon);
    api(url).then(function (r) {
      // design review 1130: on a board of one or two players "#1 EPIC GAMER" reads as a fake compliment (a new guest's
      // first run made them champion). The title only shows once at least 3 players are on the board
      var real = r.ok && r.rows && r.rows.length >= 3;
      if (r.ok) showEpic(real ? r.epic : null);
      if (!r.ok) { rows.innerHTML = '<li class="cc-empty cc-nap"><img src="/assets/mascot/sleep.svg" alt="" width="45" height="68">leaderboard is napping. try later.</li>'; return; }
      if (!r.rows.length) {
        rows.innerHTML = friends
          ? '<li class="cc-empty">no friend scores yet. <a href="/me/#friends">add friends</a> and dare them.</li>'
          : '<li class="cc-empty">nobody yet. be the first casualty.</li>';
        return;
      }
      rows.innerHTML = r.rows.map(function (x) {
        // K-0030 step 4: accounts show their face next to their name
        var face = x.a && window.ccAvatar ? '<span class="cc-face" aria-hidden="true">' + window.ccAvatar(x.a) + "</span>" : "";
        var name = x.u ? '<a href="/u/' + encodeURIComponent(x.u) + '">' + face + esc(x.name) + "</a>" : esc(x.name);
        return '<li class="' + (x.me ? "is-me" : "") + '"><span class="cc-rank">' + x.rank + '</span><span class="cc-name">' + name +
          "</span>" + (x.epic && real ? EPIC : "") + '<span class="cc-score">' + fmt(x.score) + '</span><button type="button" class="cc-flag" data-id="' + x.id + '" aria-label="report ' + esc(x.name) + '" title="report">⚑</button></li>';
      }).join("") + (r.you
        // not in the top rows: show where you are anyway
        ? '<li class="cc-gap" aria-hidden="true">⋯</li><li class="is-me cc-you"><span class="cc-rank">' + r.you.rank + '</span><span class="cc-name">you</span><span class="cc-score">' + fmt(r.you.score) + '</span></li>'
        : "");
    });
  }
  // K-0053: EPIC GAMER, the all-time #1 on this game. The server works it out from the live board on every load,
  // so the title moves by itself; it rides on that player's row and sits at the end of the breadcrumb line
  // (a line that is already there, so nothing below it moves)
  var EPIC = '<span class="cc-epic" title="#1 all time on this game">EPIC GAMER</span>';
  var crumbs = document.querySelector(".player-page .crumbs");
  var champ = null;
  function showEpic(e) {
    if (!crumbs) return;
    if (!e) { if (champ) champ.hidden = true; return; }
    if (!champ) { champ = el('<span class="cc-epic-champ"></span>'); crumbs.appendChild(champ); }
    var who = e.me ? "you" : esc(e.name);
    // catalog review 1130: a bare "EPIC GAMER guest-1234" next to the breadcrumb read as the viewer's own name
    champ.innerHTML = EPIC + ' <span class="cc-epic-who">#1 all time:</span> ' + (e.u && !e.me ? '<a href="/u/' + encodeURIComponent(e.u) + '">' + who + "</a>" : "<b>" + who + "</b>");
    champ.title = (e.me ? "you are" : e.name + " is") + " #1 all time on this game with " + fmt(e.score);
    champ.hidden = false;
  }
  panel.querySelectorAll(".cc-tabs button").forEach(function (b) {
    b.addEventListener("click", function () {
      period = b.dataset.p;
      panel.querySelectorAll(".cc-tabs button").forEach(function (x) { x.setAttribute("aria-selected", String(x === b)); });
      loadBoard();
    });
  });
  rows.addEventListener("click", function (e) {
    var f = e.target.closest(".cc-flag");
    if (!f || f.disabled) return;
    if (!confirm("report this name or score as offensive or fake?")) return;
    f.disabled = true;
    api("/api/report", { kind: "score", target: f.dataset.id, reason: "player report", anon: cc._anon }).then(function () { f.textContent = "✓"; });
  });
  guestInput.value = cc.guestName() || "";
  guestInput.addEventListener("change", function () { cc.guestName(guestInput.value.trim()); });

  /* ---------- feedback ---------- */
  var rating = 0;
  var fb = panel.querySelector(".cc-fb");
  var msg = fb.querySelector(".cc-msg");
  var ta = fb.querySelector("textarea");
  fb.querySelectorAll(".cc-thumbs button").forEach(function (b) {
    b.addEventListener("click", function () {
      rating = rating === +b.dataset.r ? 0 : +b.dataset.r;
      fb.querySelectorAll(".cc-thumbs button").forEach(function (x) { x.setAttribute("aria-pressed", String(+x.dataset.r === rating)); });
      fb.classList.add("is-open");
      if (rating && !ta.value.trim()) send(true);
    });
  });
  var sentThumb = false;
  function send(thumbOnly) {
    var text = thumbOnly ? "" : ta.value.trim();
    if (!rating && !text) { msg.textContent = "pick a thumb or type something."; return; }
    if (thumbOnly && sentThumb) return;
    msg.textContent = "sending…";
    api("/api/feedback", { game: game, version: cc._version(), rating: text && sentThumb ? 0 : rating, text: text, tester: cc._tester(), anon: cc._anon, play_id: cc._lastPlay() })
      .then(function (r) {
        if (!r.ok) { msg.textContent = r.error || "couldn't send. try again."; return; }
        if (thumbOnly) { sentThumb = true; msg.textContent = "noted. tell us more below?"; }
        else { ta.value = ""; sentThumb = true; msg.textContent = "got it. thank you. we read every one."; }
      });
  }
  fb.querySelector(".cc-send").addEventListener("click", function () { send(false); });

  /* ---------- favorite + account ---------- */
  var heart = fb.querySelector(".cc-heart");
  function setHeart(on) { heart.setAttribute("aria-pressed", String(on)); heart.textContent = on ? "♥" : "♡"; heart.title = on ? "unfavorite" : "favorite"; }
  heart.addEventListener("click", function () {
    var on = heart.getAttribute("aria-pressed") !== "true";
    setHeart(on);
    api("/api/me/favorite", { game: game, on: on });
  });

  /* catalog review 1130: a guest's xp is worked out in the page when the run's end comes back. A session that ends in
     a reload or a closed tab (long idle games: bellchain, overdue notice) never got that far, so 4 minutes earned 0 xp.
     While a run is going, "cc-guest-run" holds {g, t0, seen}; if the page goes away before the run's end comes back,
     the next game page a guest opens awards it then (no score part: the board result never arrived). */
  var PEND = "cc-guest-run", pendT = null, pendOld = null;
  try { pendOld = JSON.parse(localStorage.getItem(PEND) || "null"); } catch (e) {} // the last page's unfinished run, read before this page starts one
  function pendSet(v) { try { if (v) localStorage.setItem(PEND, JSON.stringify(v)); else localStorage.removeItem(PEND); } catch (e) {} }
  function pendSeen() { try { var p = JSON.parse(localStorage.getItem(PEND) || "null"); if (p && p.g === game) { p.seen = Date.now(); pendSet(p); } } catch (e) {} }
  document.addEventListener("cc:start", function (e) { pendSet({ g: game, id: (e.detail || {}).playId, t0: Date.now(), seen: Date.now() }); clearInterval(pendT); pendT = setInterval(pendSeen, 15000); });
  var leaving = false; // the SDK ends an open run as not completed when the page goes away: keep it for the next page then
  document.addEventListener("cc:end", function (e) {
    var d = e.detail || {};
    // a reload unloads the game frame before this page's pagehide, so a not-completed end waits a moment: if the page
    // is still here after that, it was a real quit and the run is dropped
    if (d.completed === false) { pendSeen(); if (!leaving) setTimeout(function () { if (!leaving) clearPend(d.playId); }, 2000); return; }
    clearPend(d.playId);
  });
  function clearPend(id) {
    try { var p = JSON.parse(localStorage.getItem(PEND) || "null"); if (p && p.id && id && p.id !== id) return; } catch (x) {} // a restart's late end for the last run
    clearInterval(pendT); pendSet(null);
  }
  addEventListener("beforeunload", function () { leaving = true; pendSeen(); });
  addEventListener("pagehide", function () { leaving = true; pendSeen(); });
  document.addEventListener("visibilitychange", function () { if (document.visibilityState === "hidden") pendSeen(); });
  function replayPending() {
    var p = pendOld; pendOld = null;
    if (!p || !p.g || !p.t0) return;
    try { var cur = JSON.parse(localStorage.getItem(PEND) || "null"); if (cur && cur.t0 === p.t0) pendSet(null); } catch (e) {}
    if (me || Date.now() - p.seen > 36 * 3600000) return; // accounts get theirs on the server; very old runs are dropped
    var x = guestAward({ game: p.g, durationMs: Math.max(0, p.seen - p.t0), completed: true, result: null });
    if (x && x.gained > 0 && window.ccToast) window.ccToast("+" + x.gained + " xp from your last run");
    if (x && x.level) showLevel(x, true);
  }

  api("/api/me").then(function (r) {
    me = r && r.user;
    replayPending();
    if (me) {
      chip.textContent = me.username;
      chip.classList.add("is-in");
      panel.querySelector('.cc-tabs [data-p="friends"]').hidden = false;
      prefetchFriends();
      heart.hidden = false;
      api("/api/me/summary").then(function (s) { if (s.ok) setHeart(s.favorites.indexOf(game) >= 0); });
      showLevel(me, false);
    } else {
      guestBox.hidden = false;
      showLevel(levelOf(gRead().xp || 0), true);
    }
  });

  if (!window.ccAvatar) {
    var avs = document.createElement("script");
    avs.src = "/assets/avatars.js"; avs.defer = true;
    avs.onload = function () { if (!board.hidden) loadBoard(); if (me) showLevel(me, false); };
    document.head.appendChild(avs);
  }

  /* ---------- does this game have a leaderboard? ---------- */
  fetch("/games/games.json").then(function (r) { return r.json(); }).then(function (d) {
    catalog = d.games || [];
    info = catalog.filter(function (g) { return g.slug === game; })[0];
    if (info && info.version) cc._setGame(game, info.version);
    if (info && info.max_score_per_sec) { board.hidden = false; loadBoard(); loadChallenge(); prefetchFriends(); }
  }).catch(function () {});

  /* ---------- this week on this device (cc-week), for "share my week" in the player card (assets/deck.js) ----------
     {wk: local Monday "YYYY-MM-DD", runs, ms, g: {slug: [runs, title, the week's best score]}, d: [days played], xp, l0/l1/lt: level at the
     week's first run / now / its title, b: {slug: [new best, the best before it or null, title]}, ch: {g, t} when a
     run met this week's challenge target, last: the week before, same shape}. A run counts when the board accepted its
     score (as the bests do) or it lasted 3 s or more; shorter unscored starts are left out. Nothing is sent. */
  var chNow = null; // this week's challenge, when it's this game (loadChallenge)
  function mondayOf(t) { var d = new Date(t); d.setHours(12, 0, 0, 0); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d; }
  function weekLog(d, x) {
    if (!d || !((d.result && d.result.accepted) || (d.durationMs || 0) >= 3000)) return;
    try {
      var w = JSON.parse(localStorage.getItem("cc-week") || "null") || {}, mon = mondayOf(Date.now()), wk = dayKey(mon);
      if (w.wk !== wk) {
        var prev = new Date(mon); prev.setDate(prev.getDate() - 7);
        var last = w.wk === dayKey(prev) && w.runs ? w : null;
        if (last) delete last.last;
        w = { wk: wk, runs: 0, ms: 0, g: {}, d: [], xp: 0, b: {}, ch: null, last: last };
      }
      var title = (info && info.title) || game, r = d.result, day = dayKey(new Date());
      w.runs++; w.ms += d.durationMs || 0;
      var gg = w.g[game] || [0, title, null];
      gg[0] = (gg[0] || 0) + 1; gg[1] = title;
      if (typeof d.score === "number" && isFinite(d.score) && (gg[2] == null || d.score > gg[2])) gg[2] = d.score;
      w.g[game] = gg;
      if (w.d.indexOf(day) < 0) w.d.push(day);
      if (x && x.gained > 0) w.xp += x.gained;
      if (x && x.level) { if (w.l0 == null) w.l0 = Math.max(1, x.level - (x.leveled_up ? 1 : 0)); w.l1 = x.level; w.lt = x.title; }
      if (r && r.accepted && typeof d.score === "number" && isFinite(d.score) && (r.prev_best == null || d.score > r.prev_best)) {
        var o = w.b[game];
        if (!o || d.score > o[0]) w.b[game] = [d.score, o ? o[1] : (r.prev_best == null ? null : r.prev_best), title];
      }
      if (chNow && chNow.game === game && r && r.accepted && typeof d.score === "number" && d.score >= chNow.target) w.ch = { g: game, t: title };
      localStorage.setItem("cc-week", JSON.stringify(w));
    } catch (err) {}
    weekLine();
  }
  // "your week here": this week's runs and best on this game (cc-week), with last week's runs beside it when there were
  // any. Shown from the week's first run on this game; a new week starts it again.
  function weekLine() {
    var p = panel.querySelector(".cc-week-line"), w = null;
    try { w = JSON.parse(localStorage.getItem("cc-week") || "null"); } catch (err) {}
    var mon = mondayOf(Date.now()), prev = new Date(mon); prev.setDate(prev.getDate() - 7);
    var cur = w && w.wk === dayKey(mon) && w.g && w.g[game];
    if (!p || !cur || !cur[0]) { if (p) p.hidden = true; return; }
    var old = w.last && w.last.wk === dayKey(prev) && w.last.g && w.last.g[game];
    p.innerHTML = "<b>your week here</b> <span>" + cur[0] + (cur[0] === 1 ? " run" : " runs") +
      (cur[2] != null ? " · best " + esc(fmt(cur[2])) : "") +
      (old && old[0] ? " · last week " + old[0] + (old[0] === 1 ? " run" : " runs") : "") + "</span>";
    p.hidden = false;
  }
  weekLine();

  /* ---------- weekly challenge line on the featured game (slice D2) ---------- */
  function loadChallenge() {
    api("/api/challenge").then(function (r) {
      var c = r && r.ok && r.challenge, p = panel.querySelector(".cc-challenge");
      if (!c || c.game !== game) return;
      chNow = c;
      p.innerHTML = "<b>weekly challenge</b> · " + esc(c.goal) + " · " + (c.done ? "done ✓" : "+" + c.xp + " xp" + (me ? "" : ' · <a href="/me/">log in</a> to earn it')) +
        ' <button type="button" class="cc-ch-share">share ↗</button>';
      p.hidden = false;
      // the challenge link unfurls with its own card (/games/<slug>/challenge/<week>.png, src/darecard.js via src/seo.js)
      p.querySelector(".cc-ch-share").addEventListener("click", function () {
        var url = location.origin + "/games/" + encodeURIComponent(game) + "/?wc=" + encodeURIComponent(c.week) +
          "&utm_source=share&utm_medium=challenge&utm_campaign=" + encodeURIComponent(game);
        var text = "this week's challenge: " + c.goal + " on " + c.title + ". can you?";
        if (navigator.share) {
          navigator.share({ title: c.title, text: text, url: url }).then(function () { cc.event("challenge_share", { how: "share", week: c.week }); }, function () {});
        } else if (navigator.clipboard) {
          navigator.clipboard.writeText(text + " " + url).then(function () {
            cc.event("challenge_share", { how: "copy", week: c.week });
            if (window.ccToast) window.ccToast("challenge link copied.");
          }, function () {});
        }
      });
    });
  }

  /* ---------- challenge-a-friend links: /games/<slug>/?vs=<score>&from=<name>&d=<id> ---------- */
  var qs = new URLSearchParams(location.search), dare = null, dareBanner = null, dareOpened = false;
  function showDare(score, from) {
    var layout = document.querySelector(".player-layout");
    if (!layout || !(score > 0)) return;
    if (dareBanner) dareBanner.remove();
    dareBanner = el('<div class="dare" role="note"><span class="dare-tag">challenge</span>' +
      '<span class="dare-text">beat <b></b> from <i></i></span>' +
      '<button type="button" class="dare-x" aria-label="dismiss challenge">✕</button></div>');
    dareBanner.querySelector("b").textContent = fmt(score);
    dareBanner.querySelector("i").textContent = from || "a friend";
    dareBanner.querySelector(".dare-x").addEventListener("click", function () { dareBanner.remove(); });
    layout.insertAdjacentElement("beforebegin", dareBanner);
    if (window.ccToast) window.ccToast("beat " + fmt(score) + " from " + (from || "a friend"));
  }
  function showRetired(text) {
    var layout = document.querySelector(".player-layout");
    if (!layout) return;
    if (dareBanner) dareBanner.remove();
    dareBanner = el('<div class="dare is-retired" role="note"><span class="dare-tag">old dare</span><span class="dare-text"></span>' +
      '<button type="button" class="dare-x" aria-label="dismiss">✕</button></div>');
    dareBanner.querySelector(".dare-text").textContent = text || "this dare is from the old rules, so it's retired.";
    dareBanner.querySelector(".dare-x").addEventListener("click", function () { dareBanner.remove(); });
    layout.insertAdjacentElement("beforebegin", dareBanner);
  }
  if (/^[A-Za-z0-9_-]{6,16}$/.test(qs.get("d") || "")) {
    var did = qs.get("d"), seenKey = "cc-dare-open:" + did, first = true;
    try { first = !sessionStorage.getItem(seenKey); sessionStorage.setItem(seenKey, "1"); } catch (e) {}
    api("/api/dare/" + did + (first ? "?open=1" : "")).then(function (r) {
      // a dare from before the game's scoring changed (src/boards.js): a note instead of "beat 100"
      if (r && r.retired && r.game === game) { showRetired(r.error); return; }
      if (!r || !r.ok || r.game !== game) return;
      dare = r;
      showDare(r.score, r.from);
      // if this player makes an account later (within 30 days), the dare's sender gets credit for bringing them in
      if (!me) { try { localStorage.setItem("cc-ref-dare", JSON.stringify({ d: did, t: Date.now() })); } catch (e) {} }
    });
  } else if (qs.get("vs")) {
    // a hand-made link without an id: show it, but nothing is verified or rewarded
    var vs = parseFloat(qs.get("vs")), from = (qs.get("from") || "").replace(/[^A-Za-z0-9 _.-]/g, "").slice(0, 24);
    if (vs > 0) showDare(vs, from);
  }
  document.addEventListener("cc:start", function () {
    if (dare && !dareOpened) { dareOpened = true; cc.event("challenge_open", { d: dare.id }); }
  });

  /* ---------- K-0055: the last seconds of a run, for the share clip ----------
     While a run is on: 10 small JPEG copies a second of the game's canvas (the biggest one in the game frame), the
     last 8 s kept (about 1 MB). The copy is 480 px at most and the JPEG is encoded off the main thread. After the
     run games/share-clip.js (loaded only then) turns them into a 9:16 video. A game drawn without a canvas, or a
     canvas that can't be read: no clip, the card still works. */
  var clipFrames = [], clipOn = false;
  function clipCanvas() {
    try {
      var f = document.getElementById("game-frame"), d = f && f.contentDocument, best = null, area = 0;
      if (!d) return null;
      Array.prototype.forEach.call(d.querySelectorAll("canvas"), function (c) {
        var a = c.width * c.height;
        if (a > area && c.offsetWidth) { best = c; area = a; }
      });
      return best && area >= 40000 ? { c: best, w: f.contentWindow } : null;
    } catch (e) { return null; }
  }
  document.addEventListener("cc:start", function () {
    clipFrames = [];
    if (clipOn || !window.MediaRecorder || !window.createImageBitmap) return;
    var src = clipCanvas();
    if (!src) return;
    clipOn = true;
    var tmp = document.createElement("canvas"), tg = tmp.getContext("2d"), lastT = 0, busy = false;
    // in the game's own animation frame, after it draws
    function grab() {
      if (!clipOn) return;
      src.w.requestAnimationFrame(grab);
      var t = performance.now();
      if (t - lastT < 100 || busy || document.hidden) return;
      lastT = t;
      var c = src.c, s = Math.min(1, 480 / c.width, 720 / c.height);
      if (!c.width || !c.height) return;
      tmp.width = Math.round(c.width * s); tmp.height = Math.round(c.height * s);
      try { tg.drawImage(c, 0, 0, tmp.width, tmp.height); } catch (e) { clipOn = false; return; }
      busy = true;
      try {
        tmp.toBlob(function (b) {
          busy = false;
          if (!b) return;
          clipFrames.push({ t: t, blob: b });
          while (clipFrames.length && clipFrames[0].t < t - 8000) clipFrames.shift();
        }, "image/jpeg", 0.72);
      } catch (e) { clipOn = false; busy = false; } // a canvas with outside images can't be read: no clip
    }
    src.w.requestAnimationFrame(grab);
  });
  document.addEventListener("cc:end", function () { clipOn = false; });
  function dareResult(e) {
    var r = e.detail && e.detail.result;
    if (!dare || !r || !r.accepted || !e.detail.playId) return;
    api("/api/dare/" + dare.id + "/beat", { play_id: e.detail.playId, anon: cc._anon }).then(function (b) {
      if (!b || !b.ok) return;
      if (b.beaten) {
        if (window.ccToast) window.ccToast("you beat " + b.from + "'s " + fmt(b.score) + ". dare someone back.");
        if (dareBanner) { dareBanner.querySelector(".dare-text").textContent = "beaten ✓ you topped " + b.from + "'s " + fmt(b.score); dareBanner.classList.add("is-beaten"); }
      } else if (b.need && window.ccToast) window.ccToast(fmt(b.need - e.detail.score) + " short of " + dare.from + "'s " + fmt(b.need) + ". again?");
    });
  }
  // after an accepted run: a button that makes a link for this exact run
  // After an accepted run: a "challenge a friend" box. After a new personal best (not a first run) it is the
  // main ask, and the dare is made up front so the tap can open the share sheet straight away (iOS only allows
  // share() directly inside the tap). A finished share or copy is reported for the funnel in admin metrics.
  // A run with no accepted score (games without a board, or a run that didn't count) gets the same box as
  // "share this game": the card without a score, and a plain link to the game (no dare). Those sends are
  // counted by POST /api/share (admin metrics game_shares).
  // A new personal best gets a burst of pixel confetti over the page (styled in games.css, .cc-confetti). It is a
  // see-through layer that removes itself; skipped for people who asked for reduced motion.
  function confetti() {
    if (document.querySelector(".cc-confetti") || (window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches)) return;
    var layer = document.createElement("div"), cols = ["var(--accent)", "#b9ff3c", "#ff6b5e", "#ffd23c", "#7ad7ff", "#f4efe2"], h = "";
    layer.className = "cc-confetti"; layer.setAttribute("aria-hidden", "true");
    for (var i = 0; i < 60; i++) {
      var size = 6 + Math.floor(Math.random() * 3) * 2;
      h += '<i style="left:' + (Math.random() * 100).toFixed(1) + "%;width:" + size + "px;height:" + size + "px;background:" + cols[i % cols.length] +
        ";animation-delay:" + (Math.random() * 0.5).toFixed(2) + "s;animation-duration:" + (1.6 + Math.random() * 1.2).toFixed(2) + "s;--dx:" + Math.round(Math.random() * 160 - 80) + 'px"></i>';
    }
    layer.innerHTML = h;
    (document.fullscreenElement || document.body).appendChild(layer);
    setTimeout(function () { layer.remove(); }, 3600);
  }
  function dareButton(e) {
    var r = e.detail && e.detail.result;
    var scored = !!(r && r.accepted && e.detail.playId);
    if (!scored && !info) return;
    // design review 1130: no "send it to a friend" after a run too short to mean anything (it showed 0.8 s into a first run)
    if (!scored && (e.detail.durationMs || 0) < XP.minMs) return;
    var best = scored && r.prev_best != null && e.detail.score > r.prev_best;
    if (best) confetti();
    var box = document.getElementById("cc-dare");
    if (!box) { box = document.createElement("div"); box.id = "cc-dare"; (document.getElementById("cc-next") || board).insertAdjacentElement("beforebegin", box); }
    box.className = "cc-levelup cc-dare-box" + (best ? " is-best" : "");
    box.innerHTML = (!scored
      ? "<p>enjoying <b>" + esc(info.title) + "</b>? send it to a friend.</p>"
      : best
      ? "<p><span class=\"cc-dare-kicker\">new best</span> <b>" + esc(fmt(e.detail.score)) + "</b> (was " + esc(fmt(r.prev_best)) + "). dare a friend to beat it.</p>"
      : "<p>scored <b>" + esc(fmt(e.detail.score)) + "</b>. think a friend can beat it?</p>") +
      "<div class=\"cc-dare-btns\"><button type=\"button\" class=\"tool cc-dare-card" + (best ? " cc-dare-go" : "") + "\">share card ▶</button>" +
      "<button type=\"button\" class=\"tool cc-dare-link\">" + (!scored ? "share link" : best ? "just the link" : "challenge a friend") + "</button></div>" +
      "<p class=\"cc-dare-say\" role=\"status\"></p>" +
      "<div class=\"cc-card-out\" hidden><img alt=\"your run as a share card\" width=\"108\" height=\"192\">" +
      "<div><a class=\"tool cc-card-dl\" download>download card</a><button type=\"button\" class=\"tool cc-card-copy\">copy link</button>" +
      "<p class=\"cc-card-tip\">post the card, paste the link.</p></div></div>";
    if (best) pbTip(box);
    stageShare(box);
    var playId = e.detail.playId, out = box.querySelector(".cc-dare-say");
    // what gets sent: a dare for this exact run, or (no score) just the game
    var make = !scored
      ? function () { return Promise.resolve({ ok: true, text: "come play " + info.title + " with me. no download.", url: location.origin + "/games/" + game + "/?utm_source=share&utm_medium=player&utm_campaign=" + game }); }
      : function () { return api("/api/dare", { play_id: playId, anon: cc._anon, source: best ? "best" : "button" }); };
    var ready = best || !scored ? make() : null, dare = null;
    if (ready) ready.then(function (d) { if (d && d.ok) dare = d; });
    function getDare() {
      return (ready || (ready = make())).then(function (d) {
        if (!d || !d.ok) { ready = null; out.textContent = (d && d.error) || "couldn't make a link. try again."; return null; }
        return (dare = d);
      });
    }
    function sent(how) {
      if (scored) api("/api/dare/" + dare.id + "/shared", { how: how });
      else api("/api/share", { game: game, how: how, anon: cc._anon });
    }
    function done() { out.textContent = !scored ? "sent. thanks for passing it on." : me ? "sent. you'll see it in your feed if they beat it." : "sent. good luck to them."; }

    // the link on its own (as before): share sheet, else copy
    box.querySelector(".cc-dare-link").addEventListener("click", function () {
      if (dare) { sendLink(dare); return; }
      getDare().then(function (d) { if (d) sendLink(d); });
    });
    function sendLink(d) {
      if (navigator.share) {
        navigator.share({ title: info && info.title, text: d.text, url: d.url }).then(function () { sent("share"); done(); }, function () {});
        return;
      }
      copy(d);
    }
    function copy(d) {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(d.text + " " + d.url).then(function () { sent("copy"); out.textContent = scored ? "link copied. send it to someone who thinks they're good." : "link copied."; }, function () { out.textContent = d.url; });
      } else out.textContent = d.url;
    }

    // the share card (share-card.js, loaded now): a story-size image of this run + the dare link, drawn while
    // the player looks at their score so the tap can open the share sheet straight away
    var file = null, cardUrl = null;
    // a dare made straight away (a new best) puts its short link on the card; otherwise the card shows the game's address
    var link = ready && scored ? Promise.race([
      ready.then(function (d) { return d && d.ok && d.id ? "computercooked.com/d/" + d.id : null; }, function () { return null; }),
      new Promise(function (res) { setTimeout(function () { res(null); }, 1500); })
    ]) : Promise.resolve(null);
    var card = loadCardMaker().then(function (draw) {
      return link.then(function (l) {
        return draw(scored
          ? { title: info && info.title, slug: game, art: info && info.thumbnail, score: e.detail.score, rank: r.rank, best: best, prev: r.prev_best, link: l }
          : { title: info.title, slug: game, art: info.thumbnail, score: null });
      });
    }).then(function (blob) {
      var name = game + (scored ? "-" + String(Math.round(e.detail.score)) : "") + ".png";
      try { file = new File([blob], name, { type: "image/png" }); } catch (err) { file = null; }
      if (box._cardUrl) URL.revokeObjectURL(box._cardUrl);
      cardUrl = box._cardUrl = URL.createObjectURL(blob);
      var dl = box.querySelector(".cc-card-dl");
      dl.href = cardUrl; dl.setAttribute("download", name);
      box.querySelector(".cc-card-out img").src = cardUrl;
      return blob;
    });
    card.catch(function () {});
    var canFiles = function () { try { return !!(file && navigator.canShare && navigator.canShare({ files: [file] })); } catch (err) { return false; } };
    box.querySelector(".cc-dare-card").addEventListener("click", function () {
      // both ready: share inside this tap (iOS only allows share() straight from the tap)
      if (file && dare) { sendCard(dare); return; }
      out.textContent = "making your card…";
      Promise.all([card, getDare()]).then(function (v) {
        if (!v[1]) return;
        out.textContent = "";
        sendCard(v[1]);
      }, function () { out.textContent = "couldn't draw the card. the link still works."; box.querySelector(".cc-dare-link").focus(); });
    });
    function sendCard(d) {
      if (canFiles()) {
        navigator.share({ files: [file], title: info && info.title, text: d.text + " " + d.url }).then(function () { sent("card"); done(); }, function (err) {
          // the browser wanted a fresh tap (the card or link took a moment): everything's ready now
          if (err && err.name === "NotAllowedError") out.textContent = "card ready. tap share card again.";
          else if (!err || err.name !== "AbortError") showCard(d);
        });
        return;
      }
      showCard(d);
    }
    // no file sharing here (most desktops): show the card with download + copy link
    function showCard(d) {
      var o = box.querySelector(".cc-card-out");
      o.hidden = false;
      out.textContent = "";
      o.querySelector(".cc-card-dl").onclick = function () { sent("download"); };
      o.querySelector(".cc-card-copy").onclick = function () { copy(d); };
    }

    // K-0055: the clip, the run's last seconds as a 9:16 video (games/share-clip.js, loaded now the run is over).
    // Share sheet with the video where the browser takes files, else it downloads, with the link to paste.
    var frames = clipFrames;
    clipFrames = [];
    if (box._clipUrl) { URL.revokeObjectURL(box._clipUrl); box._clipUrl = null; }
    if (frames.length < 15) return;
    var cb = el('<button type="button" class="tool cc-dare-clip" disabled>making clip…</button>'), clipFile = null, clipName = "";
    box.querySelector(".cc-dare-btns").appendChild(cb);
    loadClipMaker().then(function (make) {
      return make({ frames: frames, title: info && info.title, slug: game, score: scored ? e.detail.score : null, best: best });
    }).then(function (v) {
      if (!v || !cb.isConnected) { cb.remove(); return; }
      clipName = game + (scored ? "-" + String(Math.round(e.detail.score)) : "") + "." + v.ext;
      try { clipFile = new File([v.blob], clipName, { type: v.type }); } catch (err) { clipFile = null; }
      box._clipUrl = URL.createObjectURL(v.blob);
      cb.disabled = false;
      cb.textContent = "share clip ▶";
    }, function () { cb.remove(); });
    cb.addEventListener("click", function () {
      if (cb.disabled) return;
      if (dare) { sendClip(dare); return; }
      out.textContent = "one sec…";
      getDare().then(function (d) { if (d) sendClip(d); });
    });
    function sendClip(d) {
      // the share sheet on phones and tablets; a download on desktop (K-0055)
      var files = false;
      try { files = !!(clipFile && matchMedia("(pointer: coarse)").matches && navigator.canShare && navigator.canShare({ files: [clipFile] })); } catch (err) {}
      if (files) {
        navigator.share({ files: [clipFile], title: info && info.title, text: d.text + " " + d.url }).then(function () { sent("clip"); done(); }, function (err) {
          if (err && err.name === "NotAllowedError") out.textContent = "clip ready. tap share clip again.";
          else if (!err || err.name !== "AbortError") saveClip(d);
        });
        return;
      }
      saveClip(d);
    }
    function saveClip(d) {
      var a = document.createElement("a");
      a.href = box._clipUrl; a.download = clipName;
      document.body.appendChild(a); a.click(); a.remove();
      sent("clip-download");
      out.textContent = "clip saved. post it with this link: " + d.url;
    }
  }
  var follow = null;
  function loadFollow() {
    if (!follow) follow = new Promise(function (ok, bad) {
      if (window.ccFollow) return ok(window.ccFollow);
      var s = document.createElement("script");
      s.src = "/assets/follow.js";
      s.onload = function () { window.ccFollow ? ok(window.ccFollow) : bad(new Error("no follow")); };
      s.onerror = function () { follow = null; bad(new Error("no follow")); };
      document.head.appendChild(s);
    });
    return follow;
  }
  var clipMaker = null;
  function loadClipMaker() {
    if (!clipMaker) clipMaker = new Promise(function (ok, bad) {
      if (window.ccShareClip) return ok(window.ccShareClip);
      var s = document.createElement("script");
      s.src = "/games/share-clip.js";
      s.onload = function () { window.ccShareClip ? ok(window.ccShareClip) : bad(new Error("no clip")); };
      s.onerror = function () { clipMaker = null; bad(new Error("no clip")); };
      document.head.appendChild(s);
    });
    return clipMaker;
  }
  // K-0055: follow links on every game-over screen: a compact row under the share box (tiktok, instagram, x,
  // youtube; clicks counted by deck.js). It replaces the rail's follow card, so the links show once.
  function followRow() {
    loadFollow().then(function (f) {
      var host = document.getElementById("cc-dare") || document.getElementById("cc-next");
      if (!host || host.querySelector(".cc-follow-row")) return;
      var card = document.querySelector("#cc-next .cc-follow");
      if (card) card.remove();
      host.insertAdjacentHTML("beforeend", f.row("post-run"));
      f.bind(host);
    }, function () {});
  }
  var cardMaker = null;
  function loadCardMaker() {
    if (!cardMaker) cardMaker = new Promise(function (ok, bad) {
      if (window.ccShareCard) return ok(window.ccShareCard);
      var s = document.createElement("script");
      s.src = "/games/share-card.js";
      s.onload = function () { window.ccShareCard ? ok(window.ccShareCard) : bad(new Error("no card")); };
      s.onerror = function () { cardMaker = null; bad(new Error("no card")); };
      document.head.appendChild(s);
    });
    return cardMaker;
  }

  // tip jar (off until TIP_URL is a buy.stripe.com Payment Link): a plain link out, no payment here. A click is
  // counted as tip_click (slot post-run, this game) via assets/deck.js → POST /api/hit.
  function tipLine(url) {
    return '<p class="cc-tip"><a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" data-tip="post-run">keep the computer running: tip it ↗</a> <small>18+ / ask a parent</small></p>';
  }
  // after a new personal best (the happiest moment of a run): a small coffee chip under the dare, once per visit.
  // Non-blocking, a plain link out; a click is tip_click slot post-best.
  function pbTip(box) {
    try { if (sessionStorage.getItem("cc-tip-pb")) return; } catch (e) { return; }
    tipUrl().then(function (url) {
      if (!url || !box.isConnected || box.querySelector(".cc-tip-pb")) return;
      try { sessionStorage.setItem("cc-tip-pb", "1"); } catch (e) {}
      box.insertAdjacentHTML("beforeend", '<p class="cc-tip cc-tip-pb"><a href="' + esc(url) + '" target="_blank" rel="noopener noreferrer" referrerpolicy="no-referrer" data-tip="post-best">new best? buy the computer a coffee ↗</a> <small>18+ / ask a parent</small></p>');
      box.querySelector(".cc-tip-pb a").addEventListener("click", function () { if (window.ccHit) window.ccHit("tip_click", { slot: "post-best", game: game }); });
    });
  }
  // the ad layer (assets/ads.js + consent.js): caps and consent only, no network yet; loaded on the first run end
  var adsP = null;
  function adsReady() {
    if (!adsP) adsP = new Promise(function (ok) {
      var n = 0, one = function () { if (++n === 2) ok(window.ccAds || null); };
      ["/assets/consent.js", "/assets/ads.js"].forEach(function (src) {
        var s = document.createElement("script"); s.src = src; s.onload = one; s.onerror = one; document.head.appendChild(s);
      });
    });
    return adsP;
  }
  var tip = null;
  function tipUrl() {
    if (!tip) tip = fetch("/api/tip").then(function (r) { return r.ok ? r.json() : null; })
      .then(function (j) { return j && typeof j.url === "string" && j.url.indexOf("https://buy.stripe.com/") === 0 ? j.url : null; })
      .catch(function () { return null; });
    return tip;
  }

  /* ---------- "play next" rail after a run: the weekly challenge game, one like this, one you haven't tried ---------- */
  // Links carry ?src=next&slot=…; cc-sdk.js tags the next page's first run with it (admin metrics: next).
  function nextRail() {
    if (!catalog || document.getElementById("cc-next")) return;
    var others = catalog.filter(function (g) { return g.slug !== game; });
    if (others.length < 3) return;
    var seen = {};
    try { JSON.parse(localStorage.getItem("cc-recent") || "[]").forEach(function (x, i) { if (x && x.g) seen[x.g] = i + 1; }); } catch (e) {}
    var tags = (info && info.tags) || [];
    var shared = function (g) { return (g.tags || []).filter(function (t) { return tags.indexOf(t) >= 0; }).length; };
    // most shared tags first; then ones not played on this device; then newest
    var alike = others.slice().sort(function (a, b) {
      return shared(b) - shared(a) || (seen[a.slug] ? 1 : 0) - (seen[b.slug] ? 1 : 0) || String(b.added || "").localeCompare(String(a.added || ""));
    });
    var fresh = others.filter(function (g) { return !seen[g.slug]; });
    var taken = {};
    var take = function (g, slot, label) { taken[g.slug] = 1; return { g: g, slot: slot, label: label }; };
    var free = function (g) { return g && !taken[g.slug]; };
    return api("/api/challenge").then(function (r) {
      var c = r && r.ok && r.challenge, picks = [];
      var cg = c && c.game !== game && others.filter(function (g) { return g.slug === c.game; })[0];
      if (cg) picks.push(take(cg, "challenge", "weekly challenge"));
      var nw = fresh.filter(free);
      nw = nw[Math.floor(Math.random() * nw.length)];
      var like = alike.filter(function (g) { return free(g) && g !== nw; })[0];
      if (like) picks.push(take(like, "similar", "more like this"));
      if (nw) picks.push(take(nw, "new", "you haven't tried"));
      // short of three (no challenge card, or everything played): more like this, unplayed first
      alike.filter(free).sort(function (a, b) { return (seen[a.slug] ? 1 : 0) - (seen[b.slug] ? 1 : 0); }).slice(0, 3 - picks.length).forEach(function (g) {
        picks.push(seen[g.slug] ? take(g, "similar", "play again") : take(g, "new", "you haven't tried"));
      });
      if (document.getElementById("cc-next")) return;
      var rail = el('<nav class="cc-next" id="cc-next" aria-label="play next"><h2>play next</h2><div class="cc-next-row">' +
        picks.slice(0, 3).map(function (p) {
          return '<a class="cc-next-card" href="/games/' + encodeURIComponent(p.g.slug) + '/?src=next&amp;slot=' + p.slot + '">' +
            '<img src="' + esc(p.g.thumbnail || "") + '" alt="" loading="lazy" width="160" height="90">' +
            '<span class="cc-next-k">' + esc(p.label) + "</span><b>" + esc(p.g.title) + "</b></a>";
        }).join("") + "</div></nav>");
      rail.addEventListener("click", function (e) {
        var a = e.target.closest && e.target.closest("a[data-tip]");
        if (a && window.ccHit) window.ccHit("tip_click", { slot: "post-run", game: game });
      });
      houseAsk(rail);
      var dareBox = document.getElementById("cc-dare");
      if (dareBox) dareBox.insertAdjacentElement("afterend", rail);
      else board.insertAdjacentElement("beforebegin", rail);
    });
  }

  // daily 3 (assets/daily3.js, /games/daily/): a run in one of the three counts for today
  function daily3(slug) {
    if (["crash-test-daily", "desktop-jam", "fathom"].indexOf(slug) < 0) return;
    var go = function () {
      var r = window.ccDaily3 && window.ccDaily3.mark(slug);
      if (r && window.ccToast) window.ccToast(r.done < r.of ? "daily 3: " + r.done + "/" + r.of + " today" : "daily 3 done" + (r.streak ? " · " + r.streak + "-day streak" : ""));
    };
    if (window.ccDaily3) return go();
    var s = document.createElement("script"); s.src = "/assets/daily3.js"; s.onload = go; document.head.appendChild(s);
  }

  // the end of the rail holds one house ask. From the 3rd run of a visit (someone who's hooked): the follow card,
  // "this game came from a tiktok trend" (audit P1 #24). Before that: the tip jar when it's on, else the follow card.
  // Never on top of a new-best dare, which is the ask then.
  function visitRuns() { try { return +sessionStorage.getItem("cc-runs") || 0; } catch (e) { return 0; } }
  function houseAsk(rail) {
    if (!rail || rail.querySelector(".cc-follow")) return;
    var d = document.getElementById("cc-dare");
    var follow = function () {
      if (d && d.classList.contains("is-best")) return;
      loadFollow().then(function (f) {
        if (rail.querySelector(".cc-follow") || document.querySelector(".cc-follow-row")) return; // K-0055 row has them
        var t = rail.querySelector(".cc-tip"); if (t) t.remove();
        rail.insertAdjacentHTML("beforeend", f.card("post-run", visitRuns() >= 3 ? "this game came from a tiktok trend. follow for the next one" : null));
        f.bind(rail);
      }, function () {});
    };
    if (visitRuns() >= 3) return follow();
    tipUrl().then(function (url) {
      if (!url) return follow();
      if (!rail.querySelector(".cc-tip")) rail.insertAdjacentHTML("beforeend", tipLine(url));
    });
  }

  /* ---------- K-0030 step 2: "save your level": after a proud moment, a guest signs up right here ----------
     Same sign-up as /me/ (13+ check, username rules, hashed password, no email). The server replays this
     device's guest plays for real xp (step 1). "not now" hides it for 3 days. */
  var MONTHS = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
  function claimCard(why) {
    if (me || document.getElementById("cc-claim")) return;
    try {
      if (Date.now() - (+localStorage.getItem("cc-claim-later") || 0) < 3 * 86400000) return;
      if (Date.now() - (+localStorage.getItem("cc-noacct") || 0) < 86400000) return;
    } catch (e) {}
    var L = levelOf(gRead().xp || 0), y = new Date().getFullYear(), years = "";
    for (var i = y - 5; i >= y - 100; i--) years += '<option value="' + i + '">' + i + "</option>";
    var guess = "";
    try { guess = (localStorage.getItem("cc-guest-name") || "").replace(/[^A-Za-z0-9_]/g, "").slice(0, 16); } catch (e) {}
    if (guess.length < 3) guess = "";
    var box = el('<div class="about-card cc-claim" id="cc-claim" role="region" aria-labelledby="cc-claim-h">' +
      '<h2 id="cc-claim-h">save your level ' + L.level + '</h2>' +
      '<p class="cc-claim-why">' + esc(why) + ". right now it only lives on this device.</p>" +
      '<p class="cc-claim-acts"><button type="button" class="play-btn cc-claim-go">claim it</button> <button type="button" class="cc-claim-later">not now</button></p>' +
      '<form class="cc-claim-form" hidden novalidate>' +
        '<fieldset><legend>when were you born?</legend><div class="cc-claim-two">' +
          '<label>month <select name="birth_month" required><option value="" selected disabled>month</option>' + MONTHS.map(function (m, j) { return '<option value="' + (j + 1) + '">' + m + "</option>"; }).join("") + "</select></label>" +
          '<label>year <select name="birth_year" required><option value="" selected disabled>year</option>' + years + "</select></label></div></fieldset>" +
        '<label>username <input name="username" autocomplete="username" required minlength="3" maxlength="16" pattern="[A-Za-z0-9_]{3,16}" spellcheck="false" autocapitalize="off" value="' + esc(guess) + '"><small>3-16 letters, numbers or _. not your real name.</small></label>' +
        '<label>password <input name="password" type="password" autocomplete="new-password" required minlength="8" maxlength="200"><small>8+ characters. no email needed.</small></label>' +
        '<button class="play-btn" type="submit">save my level</button>' +
        '<p class="cc-claim-msg" role="alert"></p>' +
        '<p class="cc-claim-fine">we store your username, a scrambled (hashed) password and your plays. <a href="/terms/">terms</a> · <a href="/privacy/">privacy</a> · have an account? <a href="/me/">log in</a></p>' +
      "</form></div>");
    var lvlEl = document.querySelector(".cc-level");
    if (lvlEl && lvlEl.nextSibling) panel.insertBefore(box, lvlEl.nextSibling); else panel.insertBefore(box, panel.firstChild);
    var form = box.querySelector("form"), msg = box.querySelector(".cc-claim-msg");
    box.querySelector(".cc-claim-go").addEventListener("click", function () {
      box.querySelector(".cc-claim-acts").hidden = true; form.hidden = false; form.querySelector("select").focus();
    });
    box.querySelector(".cc-claim-later").addEventListener("click", function () {
      try { localStorage.setItem("cc-claim-later", String(Date.now())); } catch (e) {}
      box.remove();
    });
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var d = Object.fromEntries(new FormData(form).entries());
      if (!d.birth_month || !d.birth_year) { msg.textContent = "pick your birth month and year."; return; }
      if (!/^[A-Za-z0-9_]{3,16}$/.test(d.username || "")) { msg.textContent = "usernames are 3-16 letters, numbers or _."; return; }
      if ((d.password || "").length < 8) { msg.textContent = "passwords need 8+ characters."; return; }
      var refDare;
      try { var rd = JSON.parse(localStorage.getItem("cc-ref-dare") || "null"); refDare = rd && Date.now() - rd.t < 30 * 86400000 ? rd.d : undefined; } catch (e) {}
      d.anon_id = cc._anon || (function () { try { return localStorage.getItem("cc-anon"); } catch (e) { return null; } })();
      d.ref_dare = refDare;
      var btn = form.querySelector("button[type=submit]");
      btn.disabled = true; msg.textContent = "…";
      api("/api/auth/signup", d).then(function (res) {
        btn.disabled = false;
        if (res.under13) {
          try { localStorage.setItem("cc-noacct", String(Date.now())); } catch (e) {}
          box.innerHTML = "<h2>keep playing</h2><p>accounts are for 13 and up, so we didn't save anything. your level stays on this device, and every game still works.</p>";
          return;
        }
        if (!res.ok) { msg.textContent = res.error || "that didn't work."; return; }
        try { localStorage.removeItem(GKEY); localStorage.setItem("cc-user-change", String(Date.now())); } catch (e) {}
        api("/api/me").then(function (m) {
          me = m && m.user;
          if (!me) return;
          guestBox.hidden = true;
          showLevel(me, false);
          box.innerHTML = "<h2>saved</h2><p>you're <b>" + esc(me.username) + "</b>, level " + me.level + ". your xp now follows you to any device. <a href=\"/me/\">your profile</a></p>";
          // K-0030 step 5: the recovery codes, shown once (there's no email reset)
          var codes = res.recovery_codes || [];
          if (codes.length) {
            box.insertAdjacentHTML("beforeend", '<p class="cc-claim-why"><b>save these recovery codes.</b> if you forget your password, one gets you back in. each works once and we cannot show them again.</p>' +
              '<ol class="cc-codes">' + codes.map(function (c) { return "<li><code>" + esc(c) + "</code></li>"; }).join("") + "</ol>" +
              '<p class="cc-claim-acts"><button type="button" class="play-btn cc-codes-copy">copy codes</button></p>');
            box.querySelector(".cc-codes-copy").addEventListener("click", function () {
              var b = this, text = "computer cooked recovery codes for " + me.username + "\n" + codes.join("\n") + "\n";
              (navigator.clipboard ? navigator.clipboard.writeText(text) : Promise.reject()).then(function () { b.textContent = "copied"; }, function () { b.textContent = "write them down"; });
            });
          }
          if (window.ccToast) window.ccToast("level " + me.level + " saved to " + me.username);
          if (!board.hidden) loadBoard();
        });
      });
    });
  }

  // K-0057: the share card was only in the box under the game, so phone players never scrolled to it. At game over
  // a "share" button sits on the game itself (every game, top centre, clear of its own "play again"); it presses the
  // box's share card button inside the same tap (so the share sheet can open), and where there's no share sheet it
  // brings the box into view with the card. It goes when the next run starts.
  // design review 1130: it sat on top of the game and covered every game's results title. It now lights up in the
  // player bar, next to the other tools, so nothing is ever drawn over the game.
  function stageShare(box) {
    var bar = document.querySelector(".player-bar");
    if (!bar) return;
    // a restart ends the last run and starts the next at once; that run's cc:end lands after the new cc:start (cc-sdk
    // waits for the flush), so check a run is not already going before lighting the button (catalog review, Thin Ice)
    if (window.cc && cc._active && cc._active()) return;
    var b = bar.querySelector(".cc-stage-share");
    if (!b) {
      b = el('<button type="button" class="tool cc-stage-share" aria-label="share this run"><span aria-hidden="true">📤</span> <span class="tool-text">share run</span></button>');
      var fs = bar.querySelector("#btn-fs"); if (fs) bar.insertBefore(b, fs); else bar.appendChild(b);
      document.addEventListener("cc:start", function () { b.hidden = true; var p = bar.querySelector("#btn-share"); if (p) p.hidden = false; });
    }
    b.hidden = false;
    var plain = bar.querySelector("#btn-share"); if (plain) plain.hidden = true; // one share button in the bar at a time
    b.onclick = function () {
      var c = box.isConnected && box.querySelector(".cc-dare-card");
      if (c) c.click();
      if (!navigator.share || !(navigator.canShare && matchMedia("(pointer: coarse)").matches)) box.scrollIntoView({ behavior: "smooth", block: "center" });
    };
  }

  /* ---------- after a run ---------- */
  document.addEventListener("cc:end", function (e) {
    try { sessionStorage.setItem("cc-runs", String(visitRuns() + 1)); } catch (err) {}
    daily3(game);
    houseAsk(document.getElementById("cc-next"));
    if (!board.hidden) setTimeout(loadBoard, 300);
    fb.classList.add("cc-pulse");
    setTimeout(function () { fb.classList.remove("cc-pulse"); }, 2400);
    var r = e.detail && e.detail.result;
    var say = window.ccToast || function () {};
    if (r && r.accepted) say(r.today && r.today.of > 1
      ? "#" + r.today.rank + " of " + r.today.of + " today" + (r.best === e.detail.score ? " · new best" : "") + " · #" + r.rank + " all-time"
      : "#" + r.rank + " on the all-time board" + (r.best === e.detail.score ? " · new best" : ""));
    if (r && r.accepted && me) friendNudge(say);
    dareResult(e);
    dareButton(e);
    nextRail();
    followRow();
    adsReady().then(function (a) { if (a) a.runEnded(game); });
    var x = r && r.xp;
    if (!x && !me) x = guestAward(e.detail); // K-0030 step 1: guests earn xp on this device
    if (x && x.level) showLevel(x, !!x.guest);
    weekLog(e.detail, x);
    // design review 1130: a run under 10 s earned nothing and nothing said why ("xp stays 0/50"). Say it once a visit
    if ((!x || !x.gained) && e.detail && e.detail.completed !== false && (e.detail.durationMs || 0) < XP.minMs && !shortSaid) { shortSaid = true; say("runs under 10 seconds don't earn xp"); }
    if (x && x.gained > 0) {
      say("+" + x.gained + " xp" + (x.parts && x.parts.some(function (p) { return p.kind === "first"; }) ? " · first time playing" : ""));
      if (x.parts && x.parts.some(function (p) { return p.kind === "challenge"; })) { say("weekly challenge done ✓"); loadChallenge(); }
      if (x.parts && x.parts.some(function (p) { return p.kind === "daily3"; })) say("daily 3 done: +" + DAILY3_XP + " xp");
      x.parts && x.parts.forEach(function (p) { if (p.kind === "gotd") say("2x xp: game of the day +" + p.xp); });
      if (x.guest) (x.achievements || []).forEach(function (a) { say("unlocked: " + a.name + " · +" + a.xp + " xp"); });
      if (x.leveled_up) levelUp(x);
      if (x.guest) {
        // K-0030 step 2: a proud moment is when we ask
        var bestNow = r && r.accepted && r.prev_best != null && e.detail.score > r.prev_best;
        var why = x.leveled_up ? "you just hit level " + x.level : x.achievements && x.achievements.length ? "you unlocked " + x.achievements[0].name : bestNow ? "new personal best" : "";
        if (why) claimCard(why);
        else if (!nudged()) say("your xp is saved on this device. make an account to keep it.");
      }
    } else if (x && x.parts && x.parts.some(function (p) { return p.kind === "cap"; })) {
      say("daily xp for this game maxed. try another one.");
    }
  });
  document.addEventListener("cc:achieve", function (e) {
    var a = e.detail;
    if (a && window.ccToast) window.ccToast("unlocked: " + a.name + (a.xp ? " · +" + a.xp + " xp" : ""));
  });
  // friends board before/after a run: "you passed sam" or "sam is 40 ahead"
  var friendsBefore = null;
  function friendRows() {
    return api("/api/leaderboard?game=" + encodeURIComponent(game) + "&period=all&friends=1").then(function (r) { return r && r.ok ? r.rows : null; });
  }
  var prefetched = false;
  function prefetchFriends() {
    if (prefetched || !me || !info || !info.max_score_per_sec) return;
    prefetched = true;
    friendRows().then(function (rows) { if (rows && !friendsBefore) friendsBefore = rows; });
  }
  function friendNudge(say) {
    var before = friendsBefore;
    setTimeout(function () {
      friendRows().then(function (rows) {
        if (!rows || rows.length < 2) return; // no friends with scores here yet
        friendsBefore = rows;
        var mine = rows.filter(function (x) { return x.me; })[0];
        if (!mine) return;
        // friends who were above you before this run (or anyone, if you had no score) and are now below
        var meBefore = before && before.filter(function (b) { return b.me; })[0];
        var passed = before && before.filter(function (b) {
          return !b.me && (!meBefore || b.rank < meBefore.rank) && b.score < mine.score;
        });
        if (passed && passed.length) { say("you passed " + passed[0].name + " on your friends board"); return; }
        var above = rows.filter(function (x) { return x.rank === mine.rank - 1; })[0];
        if (above) say(above.name + " is " + fmt(above.score - mine.score) + " ahead of you. go get them.");
        else say("top of your friends board on this one.");
      });
    }, 400);
  }
  function nudged() {
    try { if (sessionStorage.getItem("cc-xp-nudge")) return true; sessionStorage.setItem("cc-xp-nudge", "1"); } catch (e) {}
    return false;
  }
  // level up: a toast, plus a share button on the panel for the rest of the visit
  function levelUp(x) {
    if (window.ccToast) window.ccToast("level " + x.level + " · " + x.title);
    (x.unlocks || []).forEach(function (u) { if (window.ccToast) window.ccToast("unlocked: " + u.name + " · wear it from your profile"); });
    var box = document.getElementById("cc-levelup");
    if (!box) { box = document.createElement("div"); box.id = "cc-levelup"; box.className = "cc-levelup"; panel.insertBefore(box, panel.firstChild); }
    box.innerHTML = '<p><b>level ' + x.level + '</b> · ' + esc(x.title) + '</p><button type="button" class="tool">share</button>';
    box.querySelector("button").addEventListener("click", function () {
      var text = "just hit level " + x.level + " (" + x.title + ") on computer cooked games.";
      var url = "https://computercooked.com/games/";
      if (navigator.share) navigator.share({ text: text, url: url }).catch(function () {});
      else if (navigator.clipboard) navigator.clipboard.writeText(text + " " + url).then(function () { window.ccToast && window.ccToast("copied."); });
    });
  }
  }
})();
