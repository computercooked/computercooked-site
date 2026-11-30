/* smol brains — povhud.js (v4.4 "first tool")
   The screen while you're inside a smol, built on the conventions every survival game shares so nobody has
   to learn them: a 9-slot hotbar along the bottom (1–9 or the wheel), rows of hearts and drumsticks above
   it (half icons, shaking when low), a bag (Tab) with a crafting panel beside it, keycap prompts on what you
   point at, a "+1 stick" when you pick something up, and a first-time quest in the corner with a marker in
   the world. Phones get a joystick, a look pad, an action button that says what it'll do, and taps instead
   of drags. The rules all live in possess.js and survival.js; this file only draws and listens. */
(function () {
  "use strict";
  var SB = window.SB;
  var HUD = (SB.PovHud = {});
  var K = SB.KINDS, SK = SB.STRUCTS, NK = SB.NODES;
  function P() { return SB.Possess; }
  function Sv() { return SB.Surv; }
  function S() { return P().state(); }

  var hud = null, keys = {}, bound = null;
  HUD.on = function () { return !!hud; };
  HUD.phone = function () { return !!(hud && hud.phone); };
  function el(tag, cls, html) { var e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (ch) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[ch]; }); }
  function phone() { try { return !!P().forcePhone || ("ontouchstart" in window) || (window.matchMedia && window.matchMedia("(pointer: coarse)").matches); } catch (e) { return false; } }
  function kl(k) { return k === "plans" ? "building plans" : K[k] ? K[k].label : k; }
  function plural(k, n) { var l = kl(k); return n > 1 && !/s$/.test(l) && k !== "leaves" ? l + "s" : l; }

  /* ---------------- pixel icons: items and vitals ---------------- */

  var itemIdx = null;
  if (typeof fetch === "function") try { fetch("art/hd/items.json").then(function (r) { return r.ok ? r.json() : null; }).then(function (j) { if (j && j.items) { itemIdx = j; if (hud) hud.hotKey = null; } }, function () {}); } catch (e) {}
  // an item as a little picture: our own pixel art for the new things, the hd sheet for the rest, else its emoji
  function icon(kind, px) {
    px = px || 32;
    var A = SB.SurvArt, u = A && A.icon ? A.icon(kind) : null;
    if (u) return "<i class='ic' style='width:" + px + "px;height:" + px + "px;background-image:url(" + u + ")'></i>";
    var e = itemIdx && itemIdx.items[kind];
    if (e && e[32]) {
      var k = px / 32;
      return "<i class='ic' style='width:" + px + "px;height:" + px + "px;background-image:url(art/hd/items.png);background-size:" + itemIdx.w * k + "px " + itemIdx.h * k + "px;background-position:-" + e[32][0] * k + "px -" + e[32][1] * k + "px'></i>";
    }
    // 4.37: 591 kinds have no picture of their own and many share a sign (eleven dyes, nine tonics, twenty-two seeds): each
    // gets a corner and a disc of its own colour, so two of them in a bag can be told apart
    var kc = K[kind] && typeof K[kind].color === "number" ? K[kind].color : null;
    var rgb3 = kc == null ? "" : (kc >> 16 & 255) + "," + (kc >> 8 & 255) + "," + (kc & 255), disc = kc == null ? "" : ";background:linear-gradient(225deg,rgb(" + rgb3 + ") 0,rgb(" + rgb3 + ") 26%,transparent 27%),radial-gradient(circle at 50% 56%,rgba(" + rgb3 + ",.4) 0,rgba(" + rgb3 + ",.4) 44%,transparent 48%)";
    return "<i class='ic em' style='font-size:" + Math.round(px * 0.72) + "px;width:" + px + "px;height:" + px + "px" + disc + "'>" + (K[kind] ? K[kind].emoji : "?") + "</i>";
  }
  HUD.icon = icon;
  // the vitals: 9×9 pixel hearts, drumsticks, flames, snowflakes and bolts, each full / half / empty
  var VPAL = { k: "#1a1222", r: "#ff4057", R: "#b8213a", w: "#ffffff", s: "#d98a4a", S: "#9c5426", o: "#ff8a2a", y: "#ffd84a", b: "#8fd8ff", B: "#3f8fd8", l: "#c5ff49", L: "#7fb82a", x: "#3a3346", X: "#2a2434" };
  var VART = {
    heart: [".kk...kk.", "krrk.krrk", "krwrkrrRk", "krrrrrrRk", "krrrrrrRk", ".krrrrRk.", "..krrRk..", "...kRk...", "....k...."],
    food: ["....kkkk.", "...kssssk", "..ksswsSk", "..kssssSk", "..kssSSk.", ".kkkSSk..", "kwkkkk...", "kwwk.....", ".kk......"],
    warm: ["....k....", "...kok...", "..koyok..", "..koyok.k", ".koyyyokk", "koyyyyyok", "koyywyyok", ".koyyyok.", "..kkkkk.."],
    cold: ["....k....", ".k.kbk.k.", "..kbbbk..", ".kbkBkbk.", "kbbBwBbbk", ".kbkBkbk.", "..kbbbk..", ".k.kbk.k.", "....k...."],
    water: ["....k....", "...kbk...", "...kbk...", "..kbbbk..", ".kbwbbBk.", ".kbwbbBk.", ".kbbbBBk.", "..kBBBk..", "...kkk..."],
    pep: ["....kkkk.", "...kllLk.", "..kllLk..", ".klllLkk.", "kllllllk.", ".kkkllLk.", "...kllk..", "..klLk...", "..kkk...."]
  };
  var vcache = {};
  function vicon(name, mode) { // mode: 2 full, 1 half, 0 empty
    var key = name + mode;
    if (vcache[key]) return vcache[key];
    var cv = document.createElement("canvas"); cv.width = cv.height = 9;
    var ctx = cv.getContext("2d");
    VART[name].forEach(function (row, y) {
      for (var x = 0; x < 9; x++) {
        var ch = row[x];
        if (ch === ".") continue;
        var empty = ch !== "k" && (mode === 0 || (mode === 1 && x >= 5));
        ctx.fillStyle = empty ? (ch === "w" ? VPAL.x : (y + x) % 3 ? VPAL.x : VPAL.X) : VPAL[ch];
        ctx.fillRect(x, y, 1, 1);
      }
    });
    return (vcache[key] = cv.toDataURL());
  }

  /* ---------------- styles ---------------- */
  var CSS = [
    "body.pov #ui{display:none!important}",
    "#pov{position:fixed;inset:0;z-index:40;pointer-events:none;font:600 14px var(--sans,system-ui);color:#f5f3ed;user-select:none;-webkit-user-select:none;touch-action:none;font-variant-ligatures:none;font-feature-settings:'liga' 0,'clig' 0,'calt' 0;--px:#1a1222;--rim:rgba(245,243,237,.22);--lime:#c5ff49}",
    "#pov *{font-variant-ligatures:none;font-feature-settings:'liga' 0,'clig' 0,'calt' 0}", // a font: shorthand turns ligatures back on, and the pixel font's fi is broken ("find" read "And")
    "#pov .panel{background:rgba(22,18,34,.8);box-shadow:0 0 0 2px var(--px),inset 0 0 0 2px var(--rim),4px 4px 0 2px rgba(0,0,0,.35)}",
    "#pov kbd{display:inline-block;min-width:20px;padding:1px 5px;margin-right:6px;font:700 12px var(--mono,monospace);text-align:center;color:#101114;background:#f5f3ed;box-shadow:0 0 0 2px var(--px),0 3px 0 2px var(--px);vertical-align:1px}",
    "#pov kbd.g{background:var(--lime)}#pov kbd.m{background:#ffd84a}",
    "#pov .ic{display:inline-block;background-repeat:no-repeat;background-size:100% 100%;image-rendering:pixelated;vertical-align:middle;font-style:normal;line-height:1;text-align:center}",
    "#pov .ic.em{display:inline-grid;place-items:center}",
    // crosshair
    "#pov .cross{position:absolute;left:50%;top:50%;width:22px;height:22px;margin:-11px 0 0 -11px;transition:width .12s,height .12s,margin .12s}",
    "#pov .cross i{position:absolute;width:6px;height:6px;border:0 solid rgba(255,255,255,.9);filter:drop-shadow(1px 1px 0 #000)}",
    "#pov .cross i:nth-child(1){left:0;top:0;border-width:2px 0 0 2px}#pov .cross i:nth-child(2){right:0;top:0;border-width:2px 2px 0 0}",
    "#pov .cross i:nth-child(3){left:0;bottom:0;border-width:0 0 2px 2px}#pov .cross i:nth-child(4){right:0;bottom:0;border-width:0 2px 2px 0}",
    "#pov .cross b{position:absolute;left:50%;top:50%;width:2px;height:2px;margin:-1px;background:#fff;box-shadow:1px 1px 0 #000}",
    "#pov .cross.on{width:34px;height:34px;margin:-17px 0 0 -17px}#pov .cross.on i{border-color:var(--lime)}#pov .cross.on b{background:var(--lime)}",
    "#pov .cross.no i{border-color:#ff8a8a}",
    "#pov .tname{position:absolute;left:50%;top:calc(50% - 44px);transform:translateX(-50%);font:700 15px var(--mono,monospace);color:var(--lime);text-shadow:2px 2px 0 #000;white-space:nowrap}",
    "#pov .tname small{color:#f5f3ed;opacity:.8;font-size:12px;margin-left:6px}",
    "#pov .prompt{position:absolute;left:50%;top:calc(50% + 28px);transform:translateX(-50%);padding:6px 10px;display:flex;flex-direction:column;gap:6px;align-items:flex-start;white-space:nowrap;font-size:14px}",
    "#pov .prompt:empty{display:none}#pov .prompt .lk{opacity:.7}#pov .prompt .lk kbd{background:#8a8496}",
    "#pov .busy{position:absolute;left:50%;top:calc(50% + 22px);width:90px;height:8px;margin-left:-45px;background:rgba(0,0,0,.5);box-shadow:0 0 0 2px var(--px);display:none}",
    "#pov .busy i{display:block;height:100%;background:var(--lime)}#pov .busy.on{display:block}",
    "#pov .needs{position:absolute;left:calc(50% + 160px);top:calc(50% - 30px);padding:8px 10px;font-size:13px;min-width:150px}",
    "#pov .needs:empty{display:none}#pov .needs h4{margin:0 0 4px;font:700 13px var(--mono,monospace);color:var(--lime)}#pov .needs div{display:flex;align-items:center;gap:6px;margin:2px 0}#pov .needs .ok{color:var(--lime)}#pov .needs .no{opacity:.75}",
    // compass, clock, portrait, leave
    "#pov .compass{position:absolute;left:50%;top:12px;width:min(420px,60vw);height:30px;transform:translateX(-50%);overflow:hidden}",
    "#pov .compass .ticks{position:absolute;left:0;right:0;bottom:3px;height:6px;background:repeating-linear-gradient(90deg,rgba(245,243,237,.45) 0 2px,transparent 2px 15px)}",
    "#pov .compass span{position:absolute;top:4px;transform:translateX(-50%);font:700 12px var(--mono,monospace);opacity:.75}",
    "#pov .compass span{font-family:system-ui,-apple-system,\"Segoe UI\",Arial,sans-serif;font-weight:800;letter-spacing:.5px}" /* 4.56 (QA): the pixel font's E reads as a backwards 3 */ + "#pov .compass span.c{color:var(--lime);opacity:1;font-size:15px;top:2px}#pov .compass span.q{opacity:1;top:1px}",
    "#pov .compass .mark{position:absolute;left:50%;top:-1px;width:0;height:0;margin-left:-6px;border:6px solid transparent;border-top-color:var(--lime)}",
    "#pov .clock{position:absolute;left:50%;top:48px;transform:translateX(-50%);padding:3px 10px;font:700 12px var(--mono,monospace);white-space:nowrap}",
    "#pov .who{position:absolute;left:14px;top:14px;padding:8px 12px 8px 10px;display:flex;gap:10px;align-items:center;max-width:40vw}",
    "#pov .who .face{width:40px;height:40px;flex:none;display:grid;place-items:center;font-size:24px;box-shadow:0 0 0 2px var(--px),inset 0 -8px 0 rgba(0,0,0,.18)}",
    "#pov .who .nm{font:700 16px var(--mono,monospace);line-height:1.1}#pov .who .tr{font-size:12px}#pov .who small{display:block;opacity:.7;font-weight:500;font-size:11px}",
    "#pov .who .learn{display:inline-block;margin-top:3px;padding:1px 6px;font-size:11px;background:rgba(181,154,255,.25);box-shadow:0 0 0 1px #b59aff;color:#d9ccff}",
    "#pov .leave{position:absolute;right:14px;top:14px;pointer-events:auto;font:700 14px var(--mono,monospace);padding:9px 12px;background:rgba(22,18,34,.85);color:var(--lime);cursor:pointer;border:0;box-shadow:0 0 0 2px var(--px),inset 0 0 0 2px var(--lime),4px 4px 0 2px rgba(0,0,0,.35)}",
    "#pov .leave:hover{background:var(--lime);color:#101114}#pov .leave kbd{margin:0 0 0 6px}",
    // the bottom: vitals rows over the hotbar
    "#pov .bottom{position:absolute;left:50%;bottom:10px;transform:translateX(-50%);display:flex;flex-direction:column;align-items:center;gap:4px}",
    "#pov .vit{display:grid;grid-template-columns:auto auto;column-gap:24px;row-gap:2px;width:100%;justify-content:space-between}",
    "#pov .vrow{display:flex;gap:0;height:clamp(26px,3.8vh,40px);align-items:center}#pov .vrow.r{flex-direction:row-reverse}",
    "#pov .vrow b{font:800 clamp(18px,3vh,26px)/1 system-ui,-apple-system,'Segoe UI',Arial,sans-serif;color:#fff;text-shadow:2px 2px 0 #000;margin:0 8px;min-width:3em;padding:2px 6px;text-align:center}#pov .vrow.low b{background:#c8233a;text-shadow:none}",
    "#pov .vrow i{width:clamp(26px,3.8vh,40px);height:clamp(26px,3.8vh,40px);background-size:100% 100%;image-rendering:pixelated;display:block;margin-right:-1px}", // K-0033: big enough to read at a glance
    "#pov .vrow.small{height:16px}#pov .vrow.small i{width:16px;height:16px}",
    "#pov .vrow.drop i{filter:brightness(2.4) saturate(.2)}",
    "#pov .vstat{display:flex;gap:4px;justify-content:flex-end;align-items:center;min-height:16px;font:700 11px/1 var(--mono,monospace);color:#fff;white-space:nowrap;width:0;min-width:100%;overflow:hidden}#pov .vstat span{background:rgba(16,17,20,.78);padding:2px 5px;box-shadow:0 0 0 1px var(--px);flex:none}#pov .vstat span i{font-style:normal}#pov .vstat.many span i:not(.pxi){display:none}#pov .vstat span.bad{color:#ffb3bd}#pov .vstat span.good{color:#c5ff49}",
    "#pov .you .st{display:flex;gap:8px;align-items:flex-start;margin:0 0 6px;font-size:12px;line-height:1.35}#pov .you .st b{white-space:nowrap}#pov .you .st.bad b{color:#ffb3bd}#pov .you .st.good b{color:#c5ff49}",
    "#pov .sk{display:grid;grid-template-columns:22px 74px 1fr 34px;gap:6px;align-items:center;font-size:12px;margin:3px 0}#pov .sk .bar{height:8px;background:rgba(255,255,255,.1);box-shadow:0 0 0 1px var(--px)}#pov .sk .bar b{display:block;height:100%;background:var(--lime)}#pov .sk em{font-style:normal;text-align:right;opacity:.85}#pov .sk.zero{opacity:.55}",
    "#pov .you .tally{display:flex;flex-wrap:wrap;gap:4px 10px;font-size:12px;opacity:.9}",
    "#pov .vrow.low{filter:drop-shadow(0 0 6px #ff4f5e)}",
    "#pov .vrow.r i.h{transform:scaleX(-1)}",
    "#pov .vrow.low i{animation:povjit .32s steps(2) infinite}#pov .vrow.low i:nth-child(odd){animation-delay:-.16s}",
    "@keyframes povjit{0%{translate:0 -2px}50%{translate:0 1px}}",
    "#pov .vrow.flash i{filter:brightness(2.2) saturate(.3)}",
    "#pov .vrow.pulse i{animation:povpulse .6s ease-out}@keyframes povpulse{30%{transform:scale(1.25)}}",
    "#pov .hot{display:flex;gap:4px;padding:4px;pointer-events:auto}",
    "#pov .slot{position:relative;width:48px;height:48px;display:grid;place-items:center;background:rgba(10,8,18,.55);box-shadow:0 0 0 2px var(--px),inset 0 0 0 2px rgba(255,255,255,.1);cursor:pointer}",
    "#pov .slot.on{box-shadow:0 0 0 2px var(--px),inset 0 0 0 3px var(--lime),0 0 0 4px var(--px);transform:translateY(-3px)}",
    "#pov .slot small{position:absolute;left:3px;top:1px;font:700 10px var(--mono,monospace);opacity:.55}",
    "#pov .slot em{position:absolute;right:3px;bottom:0;font:700 12px var(--mono,monospace);font-style:normal;text-shadow:1px 1px 0 #000,-1px 0 0 #000}",
    "#pov .slot .wear{position:absolute;left:5px;right:5px;bottom:4px;height:3px;background:#000}#pov .slot .wear b{display:block;height:100%}",
    "#pov .slot.pick{box-shadow:0 0 0 2px var(--px),inset 0 0 0 3px #ffd84a}#pov .slot.drop{background:rgba(197,255,73,.25)}",
    "#pov .slot.dim{opacity:.35}",
    "#pov .iname{position:absolute;left:50%;bottom:132px;transform:translateX(-50%);font:700 15px var(--mono,monospace);text-shadow:2px 2px 0 #000;white-space:nowrap;opacity:0;transition:opacity .4s}#pov .iname.on{opacity:1;transition:none}",
    "#pov .iname small{display:block;text-align:center;font-size:11px;opacity:.75}",
    "#pov .leave.bagbtn{top:auto;right:auto;left:calc(50% + 252px);bottom:14px}",
    // toasts and gains
    "#pov .toast{position:absolute;left:50%;top:84px;transform:translateX(-50%);padding:7px 14px;opacity:0;transition:opacity .3s;max-width:min(640px,90vw);text-align:center;line-height:1.45}#pov .toast.on{opacity:1}",
    "#pov .gains{position:absolute;left:calc(50% + 250px);bottom:70px;display:flex;flex-direction:column-reverse;gap:4px;align-items:flex-start}",
    "#pov .gain{padding:3px 10px 3px 4px;display:flex;align-items:center;gap:6px;font:700 14px var(--mono,monospace);animation:povgain 2.4s forwards}",
    "@keyframes povgain{0%{opacity:0;transform:translateX(-12px)}10%{opacity:1;transform:none}75%{opacity:1}100%{opacity:0}}",
    // the hand
    "#pov .paws{position:absolute;right:8%;bottom:-36px;width:200px;height:150px}",
    "#pov .paw{position:absolute;bottom:0;right:20px;width:86px;height:104px;border-radius:44% 44% 30% 30%;box-shadow:inset -10px -8px 0 rgba(0,0,0,.18),0 0 0 3px rgba(20,16,30,.55);transform-origin:50% 100%}",
    "#pov .paws .item{position:absolute;right:56px;bottom:84px;transform-origin:80% 90%}",
    // edges
    "#pov .edge{position:absolute;inset:0;transition:box-shadow .4s}#pov .edge.red{box-shadow:inset 0 0 130px rgba(255,40,60,.5)}#pov .edge.blue{box-shadow:inset 0 0 140px rgba(90,170,255,.55)}",
    "#pov .ouch{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;pointer-events:none;background:radial-gradient(circle,rgba(255,30,50,.15),rgba(255,20,40,.55));animation:povouch 1.1s ease-out forwards}#pov .ouch b{font:900 64px system-ui,Arial,sans-serif;color:#fff;text-shadow:3px 3px 0 #a0001a,0 0 24px #ff2040}#pov .ouch span{font:800 26px system-ui,Arial,sans-serif;color:#ffd0d6;text-shadow:2px 2px 0 #000}@keyframes povouch{0%{opacity:1;transform:scale(1.15)}60%{opacity:1;transform:scale(1)}100%{opacity:0}}",
    "#pov .edge.hit{box-shadow:inset 0 0 160px rgba(255,20,40,.75);transition:none}",
    // quest
    "#pov .quest{position:absolute;right:14px;top:64px;width:300px;padding:12px 14px;pointer-events:auto}",
    "#pov .quest h4{margin:0 0 6px;font:700 15px var(--mono,monospace);color:var(--lime);display:flex;justify-content:space-between;align-items:center}",
    "#pov .quest h4 button{font:600 11px var(--mono,monospace);background:none;border:0;color:#f5f3ed;opacity:.6;cursor:pointer;padding:0}",
    "#pov .quest .st{display:flex;gap:7px;align-items:baseline;font-size:15px;margin:4px 0;opacity:.5}",
    "#pov .quest .st b{width:14px;flex:none;font-family:var(--mono,monospace)}#pov .quest .st.done{opacity:.55;text-decoration:line-through}#pov .quest .st.now{opacity:1;color:#fff}",
    "#pov .quest .tip{margin:8px 0 0;padding:8px 10px;font-size:14px;line-height:1.45;background:rgba(197,255,73,.12);box-shadow:inset 2px 0 0 var(--lime)}",
    "#pov .quest.mini .st:not(.now){display:none}",
    "#pov .quest.mini{width:auto;max-width:300px;padding:7px 10px;cursor:pointer}#pov .quest.mini h4{float:right;margin:0 0 0 10px}#pov .quest.mini h4 span{display:none}#pov .quest.mini .st{margin:0;font-size:14px}#pov .quest.tipoff .tip{display:none}#pov .quest.mini .tip{clear:both;margin-top:7px;font-size:13px}",
    "#pov.fn .who{display:none}", // 4.32: on the first day you know who you are
    "#pov .qmark{position:absolute;width:0;height:0;display:none}#pov .qmark.on{display:block}",
    "#pov .qmark i{position:absolute;left:-9px;top:-22px;width:18px;height:18px;background:var(--lime);transform:rotate(45deg);box-shadow:0 0 0 2px var(--px);animation:povbob 1s ease-in-out infinite}",
    "#pov .qmark span{position:absolute;left:50%;top:2px;transform:translateX(-50%);font:700 13px var(--mono,monospace);white-space:nowrap;text-shadow:1px 1px 0 #000;color:var(--lime)}",
    "#pov .qmark.edge i{animation:none;clip-path:polygon(0 0,100% 0,0 100%)}",
    "#pov .qmark.nudge i{animation:povnudge .6s ease-in-out 3}@keyframes povnudge{0%,100%{transform:rotate(45deg) scale(1)}50%{transform:rotate(45deg) scale(1.7);box-shadow:0 0 0 2px var(--px),0 0 22px var(--lime)}}",
    "#pov .qmark.home i{width:28px;height:28px;left:-14px;top:-34px;box-shadow:0 0 0 3px #000,0 0 18px var(--lime)}#pov .qmark.home span{font:800 15px system-ui,Arial,sans-serif;top:4px;background:rgba(0,0,0,.6);padding:2px 6px}",
    "#pov .gmark i{background:#ff4f5e}#pov .gmark span{color:#ff4f5e}#pov .gmark.home i{background:var(--lime)}",
    // K-0068: a hot core in a dark rim, so it reads against a pale sky as well as the night
    "#pov .beam{position:absolute;width:24px;transform:translateX(-50%);pointer-events:none;display:none;border-radius:8px;background:linear-gradient(90deg,rgba(255,170,20,.95),#fff6c8 42%,#fff6c8 58%,rgba(255,170,20,.95));-webkit-mask:linear-gradient(to top,#000 55%,transparent);mask:linear-gradient(to top,#000 55%,transparent);box-shadow:0 0 0 2px rgba(20,10,0,.75),0 0 26px 8px rgba(255,170,30,.6);animation:povbeam 1.2s ease-in-out infinite}#pov .beam.on{display:block}#pov .beam.fire{background:linear-gradient(90deg,rgba(255,80,20,.95),#ffe0b0 42%,#ffe0b0 58%,rgba(255,80,20,.95));box-shadow:0 0 0 2px rgba(20,0,0,.75),0 0 26px 8px rgba(255,90,30,.6)}@keyframes povbeam{50%{opacity:.8}}",
    "#pov .nmark i{background:#ffc94a;box-shadow:0 0 0 3px #000,0 0 18px #ffc94a}#pov .nmark span{color:#ffc94a}", // the nest (or the nearest light) in a chase: its own marker (K-0058)
    "#pov .threat{position:absolute;left:50%;top:132px;transform:translateX(-50%);padding:7px 14px;font:700 15px var(--mono,monospace);color:#fff;background:rgba(150,20,35,.85);box-shadow:0 0 0 2px #ff4f5e;white-space:nowrap;display:none;animation:povbob 1s ease-in-out infinite}#pov .threat.on{display:block}",
    "@keyframes povbob{50%{translate:0 -5px}}",
    "#pov .fadein{position:absolute;inset:0;background:#000;pointer-events:none;animation:povfade 2s ease-out forwards}@keyframes povfade{from{opacity:1}to{opacity:0}}",
    "#pov .testnums{position:absolute;left:8px;bottom:130px;font:700 12px system-ui,Arial,sans-serif;color:#c5ff49;background:rgba(0,0,0,.6);padding:4px 8px;white-space:pre;pointer-events:none}",
    "#pov .qdone.beat{top:38%;font-size:30px}#pov .qdone.beat.bad{color:#ff4f5e}",
    "#pov .qdone{position:absolute;left:50%;top:30%;transform:translateX(-50%);padding:12px 22px;font:700 22px var(--mono,monospace);color:var(--lime);text-align:center;animation:povgain 2.6s forwards}#pov .qdone small{display:block;margin-top:4px;font-size:14px;color:#f5f3ed}",
    // the bag
    "#pov .bag{position:absolute;inset:0;background:rgba(8,6,14,.55);display:flex;align-items:center;justify-content:center;pointer-events:auto;z-index:3}",
    "#pov .mpath{display:flex;align-items:center;gap:6px;margin:6px 0 12px}#pov .mpstep{display:flex;flex-direction:column;align-items:center;gap:2px;padding:8px 10px;min-width:74px;font:700 12px var(--mono,monospace);background:rgba(10,8,18,.55);box-shadow:0 0 0 2px var(--px),inset 0 0 0 2px rgba(255,255,255,.08);opacity:.6}",
    "#pov .mpstep .mpi{font-size:26px}#pov .mpstep small{font-size:10px;color:var(--lime)}#pov .mpstep.here{opacity:1;box-shadow:0 0 0 2px var(--px),inset 0 0 0 2px var(--lime)}#pov .mpstep.done{opacity:.85}#pov .mparr{font:700 18px var(--mono,monospace);opacity:.7}",
    "#pov .mpbar{margin:0 0 10px}#pov .mpbar .row{display:flex;gap:6px;align-items:center;font-size:13px}#pov .mpbar .sp{flex:1}#pov .mpbar .tb{height:12px;margin:4px 0;background:rgba(10,8,18,.6);box-shadow:0 0 0 2px var(--px)}#pov .mpbar .tb i{display:block;height:100%}#pov .mpbar small{opacity:.75;font-size:11px}",
    "#pov .bag .win.panel{background:rgba(22,18,34,.96)}#pov .bag .win{display:flex;gap:14px;padding:14px;max-width:96vw;max-height:92vh;overflow:auto;align-items:flex-start}",
    "#pov .bag h3{margin:0 0 8px;font:700 16px var(--mono,monospace);color:var(--lime);display:flex;gap:12px;align-items:center}",
    "#pov .bag h3 small{color:#f5f3ed;opacity:.6;font-weight:600;font-size:12px}",
    "#pov .bag .grid{display:grid;grid-template-columns:repeat(9,48px);gap:4px;padding:2px}",
    "#pov .bag .sep{height:10px}#pov .bag .lbl{font:600 11px var(--mono,monospace);opacity:.6;margin:2px 0 4px}",
    "#pov .bag .tabs{display:flex;flex-wrap:wrap;gap:4px;margin-bottom:8px}#pov .bag .tabs button.ico{padding:6px 7px;font-size:16px;line-height:1}",
    "#pov .bag .tabs button,#pov .bag .btn{font:700 13px var(--mono,monospace);padding:7px 11px;border:0;background:rgba(255,255,255,.08);color:#f5f3ed;cursor:pointer;box-shadow:0 0 0 2px var(--px)}",
    "#pov .bag .tabs button.on{background:var(--lime);color:#101114}",
    "#pov .bag .btn.go{background:var(--lime);color:#101114}#pov .bag .btn[disabled]{background:#3a3346;color:#8a8496;cursor:default}",
    "#pov .side{width:330px;min-height:300px}",
    "#pov .cgrid{display:flex;align-items:center;gap:8px;margin-bottom:10px}#pov .cgrid .slots{display:grid;grid-template-columns:repeat(2,48px);gap:4px}",
    "#pov .cgrid .arrow{font:700 22px var(--mono,monospace);opacity:.7}",
    "#pov .rlist{display:flex;flex-direction:column;gap:2px;max-height:52vh;overflow:auto;padding-right:4px}",
    "#pov .rc{display:flex;gap:8px;align-items:center;padding:6px;background:rgba(255,255,255,.04)}",
    "#pov .rc .t{flex:1;min-width:0;font-size:13px}#pov .rc .t small{display:block;opacity:.75;font-weight:500;font-size:12px;line-height:1.35}",
    "#pov .rc .need{display:flex;flex-wrap:wrap;gap:2px 8px;margin-top:2px;font:600 12px var(--mono,monospace)}#pov .rc .need .no{color:#ff9a9a}#pov .rc .need .ok{color:var(--lime)}",
    "#pov .rc.q .t{font-style:italic}#pov .rc .big{width:36px;height:36px;display:grid;place-items:center;font:700 18px var(--mono,monospace);flex:none}",
    "#pov .detail{margin-top:10px;padding:8px;background:rgba(255,255,255,.06);font-size:13px;line-height:1.45}#pov .detail .row{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}",
    "#pov .help{font-size:12px;opacity:.65;margin-top:8px;line-height:1.5}",
    // death
    "#pov .death{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;background:rgba(60,4,14,.72);pointer-events:auto;text-align:center;padding:16px;z-index:4}",
    "#pov .death h2{margin:0;font:700 34px var(--mono,monospace);text-shadow:3px 3px 0 #000}#pov .death .how{font-size:16px;opacity:.9;max-width:460px;line-height:1.5}",
    "#pov .death .lost{padding:10px 14px;max-width:min(520px,92vw)}#pov .death .lost h4{margin:0 0 6px;font:700 13px var(--mono,monospace);opacity:.8}",
    "#pov .death .items{display:flex;flex-wrap:wrap;gap:6px;justify-content:center}#pov .death .items span{display:flex;align-items:center;gap:3px;font:700 12px var(--mono,monospace)}",
    "#pov .death button{font:700 15px var(--mono,monospace);padding:10px 18px;border:0;background:var(--lime);color:#101114;cursor:pointer;box-shadow:0 0 0 2px var(--px),0 4px 0 2px var(--px)}",
    "#pov .intro{position:absolute;left:50%;top:18%;bottom:auto;height:auto;transform:translateX(-50%);width:min(560px,calc(100% - 24px));display:flex;flex-direction:column;align-items:center;background:rgba(10,8,18,.72);box-shadow:0 0 0 2px #000;transition:opacity .8s;text-align:center;gap:6px;padding:10px 14px}",
    "@media (min-width:701px){#pov .intro{left:calc((100% - 260px)/2);width:min(560px,calc(100% - 300px))}}@media (max-width:700px){#pov .intro{top:30%}}", // 4.23: clear of the list on the right
    "#pov .intro{pointer-events:none}#pov .intro.out{opacity:0}#pov .intro h2{margin:0;font:700 24px var(--mono,monospace);color:var(--lime);text-shadow:3px 3px 0 #000}#pov .intro p{margin:0;opacity:.9;max-width:540px;line-height:1.7}",
    "#pov .lockhint{position:absolute;left:50%;bottom:150px;transform:translateX(-50%);padding:8px 14px;font:700 16px system-ui,Arial,sans-serif;white-space:nowrap;border:2px solid var(--lime);animation:povhint 1.6s ease-in-out 3}@keyframes povhint{50%{box-shadow:0 0 18px var(--lime)}}",
    // phone
    "#pov.phone .bottom{z-index:3}#pov.phone .quest{z-index:3;pointer-events:auto}#pov .touch{display:none}#pov.phone .touch{display:block}#pov.phone .lockhint{display:none}",
    "#pov .stickzone{position:absolute;left:0;bottom:0;width:40vw;height:46vh;pointer-events:auto;z-index:2}", // 4.56 (QA first look): the walk stick keeps to the lower left corner; a drag anywhere else looks
    "#pov .lookzone{position:absolute;right:0;top:60px;left:0;bottom:0;pointer-events:auto}",
    "#pov .stick{position:absolute;width:110px;height:110px;margin:-55px 0 0 -55px;border-radius:50%;border:2px solid rgba(255,255,255,.35);background:rgba(16,17,20,.3);left:80px;top:calc(100% - 110px);opacity:.4;transition:opacity .2s}#pov .stick.on{opacity:1}",
    "#pov .stick i{position:absolute;left:50%;top:50%;width:48px;height:48px;margin:-24px 0 0 -24px;border-radius:50%;background:rgba(245,243,237,.75)}",
    "#pov .pbtns{position:absolute;right:10px;bottom:96px;display:grid;grid-template-columns:repeat(3,58px);grid-template-rows:repeat(2,58px);gap:8px;pointer-events:auto}",
    "#pov .pbtns button{width:58px;height:58px;border:0;background:rgba(22,18,34,.78);color:#f5f3ed;font:700 11px var(--mono,monospace);line-height:1.1;padding:2px;box-shadow:0 0 0 2px var(--px),inset 0 0 0 2px var(--rim);overflow:hidden}",
    "#pov .pbtns button.act{grid-column:3;grid-row:1 / span 2;height:124px;background:var(--lime);color:#101114;font-size:12px}",
    "#pov .pbtns button.act[disabled],#pov .pbtns button.off{opacity:.45}",
    "#pov .pbtns button.on{color:var(--lime);box-shadow:0 0 0 2px var(--px),inset 0 0 0 2px var(--lime)}",
    "#pov.phone .bottom{bottom:6px}#pov.phone .slot{width:min(38px,calc((100vw - 34px) / 9));height:min(38px,calc((100vw - 34px) / 9))}#pov.phone .slot .ic{width:26px!important;height:26px!important}#pov.phone .hot{gap:3px;padding:2px}",
    "#pov.phone .vrow i{width:min(17px,3.4vw);height:min(17px,3.4vw)}#pov.phone .vrow{height:min(17px,3.4vw)}#pov.phone .vrow.small i{width:12px;height:12px}#pov.phone .vrow.small{height:12px}#pov.phone .vit{column-gap:8px}",
    "#pov.phone .who,#pov.phone .paws,#pov.phone .bagbtn{display:none}#pov.phone .compass{top:10px;width:46vw}#pov.phone .clock{top:44px;font-size:11px}",
    "#pov.phone .pbtns{bottom:104px}#pov.phone .quest{top:68px;right:8px;width:190px;padding:7px 9px}#pov.phone .quest .st{font-size:12px}#pov.phone .quest .tip{font-size:11px}",
    "#pov.phone .prompt{font-size:12px;top:calc(50% + 24px)}#pov.phone .prompt kbd{display:none}#pov.phone .needs{left:50%;transform:translateX(-50%);top:calc(50% + 70px)}",
    "#pov.phone .toast{top:226px;bottom:auto;max-width:84vw;font-size:13px}#pov.phone:has(.threat.on) .quest{display:none}#pov.phone .gains{left:10px;bottom:auto;top:110px}#pov.phone .iname{bottom:84px}",
    "#pov.phone .bag .grid{grid-template-columns:repeat(9,34px);gap:3px}#pov.phone .bag .slot{width:34px;height:34px}#pov.phone .bag .slot .ic{width:24px!important;height:24px!important}#pov.phone .bag h3{flex-wrap:wrap;gap:4px}#pov.phone .bag .win{flex-direction:column;padding:10px;gap:8px}#pov.phone .side{width:auto}",
    "#pov.phone .leave{padding:7px 9px;font-size:12px;right:8px;top:8px}",
    "@media (max-width:700px){#pov .needs{left:50%;transform:translateX(-50%);top:calc(50% + 70px)}#pov .gains{left:10px;bottom:auto;top:110px}}",
    // K-0068: a narrow window (a phone, or a desktop window ~400 px wide): everything fits on the screen and nothing sits on anything else
    "@media (max-width:700px){#pov .threat{white-space:normal;max-width:94vw;width:max-content;text-align:center;font-size:13px;padding:5px 10px}"
    + "#pov .bottom{max-width:100vw}#pov .vit{column-gap:8px}#pov .vrow,#pov .vrow i{height:min(17px,3.4vw)}#pov .vrow i{width:min(17px,3.4vw)}#pov .vrow.small,#pov .vrow.small i{height:12px}#pov .vrow.small i{width:12px}"
    + "#pov .vrow b{font-size:14px;min-width:2.6em;margin:0 4px;padding:1px 3px}#pov .slot{width:38px;height:38px}#pov .slot .ic{width:26px!important;height:26px!important}#pov .hot{gap:3px;padding:2px}"
    + "#pov:not(.phone) .compass{width:44vw}#pov:not(.phone) .clock{top:46px;font-size:11px}#pov:not(.phone) .leave{padding:7px 9px;font-size:12px;right:8px;top:8px}#pov:not(.phone) .leave kbd{display:none}"
    + "#pov:not(.phone) .who{left:8px;top:46px;padding:4px 8px 4px 4px;gap:6px;max-width:30vw}#pov:not(.phone) .who .face{width:26px;height:26px;font-size:16px}#pov:not(.phone) .who .nm{font-size:13px}#pov:not(.phone) .who .tr{font-size:11px}#pov:not(.phone) .who small,#pov:not(.phone) .who .learn{display:none}"
    + "#pov:not(.phone) .leave.bagbtn{left:8px;right:auto;top:94px;bottom:auto}#pov:not(.phone) .paws{display:none}"
    + "#pov .lockhint{white-space:normal;max-width:90vw;text-align:center;font-size:13px;bottom:196px}#pov .testnums{font-size:10px;white-space:pre-wrap;max-width:calc(100vw - 16px)}#pov.phone .testnums{bottom:auto;top:168px}}",
    // 4.19.1: the bag in a narrow window stacks its tabs (make · build · you) under the slots instead of off to the side
    "@media (max-width:700px){#pov .bag{align-items:flex-start;padding-top:6px}#pov .bag .win{flex-direction:column;padding:10px;gap:8px;max-width:calc(100vw - 12px);max-height:calc(100vh - 12px);box-sizing:border-box}"
    + "#pov .bag .win>*{max-width:100%;min-width:0}#pov .side{width:auto;min-height:0}#pov .bag h3{flex-wrap:wrap;gap:4px}#pov .bag .help{overflow-wrap:anywhere}"
    + "#pov .bag .grid{grid-template-columns:repeat(9,minmax(0,34px));gap:3px}#pov .bag .slot{width:auto;max-width:34px;aspect-ratio:1;height:auto}#pov .bag .slot .ic{width:24px!important;height:24px!important}"
    + "#pov .bag .tabs{position:sticky;top:-10px;z-index:1;background:rgba(22,18,34,.96);padding:6px 0;margin:-6px 0 6px}#pov .rlist{max-height:none}}",
    "@media (max-width:380px){#pov .compass,#pov.phone .compass{width:40vw}}",
    "@media (max-height:500px){#pov.phone .quest{display:none}#pov.phone .pbtns{bottom:70px;grid-template-rows:repeat(2,50px);grid-template-columns:repeat(3,50px)}#pov.phone .pbtns button{width:50px;height:50px}#pov.phone .pbtns button.act{height:108px}"
    + "#pov.phone .bottom{left:calc((100vw - 176px) / 2)}#pov.phone .vrow,#pov.phone .vrow i{height:12px}#pov.phone .vrow i{width:12px}#pov.phone .vit{column-gap:4px}#pov.phone .toast{top:70px}"
    + "#pov.phone .threat{top:68px;white-space:normal;width:max-content;max-width:calc(100vw - 390px);text-align:center;font-size:12px;padding:4px 9px}#pov.phone:has(.threat.on) .toast{top:118px}"
    + "#pov.phone .ouch{justify-content:flex-start;padding-top:62px}#pov.phone .ouch b{font-size:38px}#pov.phone .ouch span{font-size:17px}}", // 4.40, a phone held sideways: the meters sat under the nap and turn buttons, and a toast sat on the meters. the meters are centred in the room left of the buttons (176px), smaller; the toast goes under the clock
    // 4.50 (cc-lead, a 740x360 window, mouse and keys): a short window put the action card under the crosshair onto the
    // hearts and food row ("100%" over "tug off some leaves"), and the mouse hint onto the crosshair and the thing's name.
    // Under 500 px tall the card goes to the left of the crosshair and the rows shrink; under 560 the hint goes to the top left.
    "@media (max-height:500px){#pov:not(.phone) .prompt{left:auto;right:calc(50% + 50px);top:calc(50% - 4px);transform:none;font-size:13px}"
    + "#pov:not(.phone) .vrow,#pov:not(.phone) .vrow i{height:17px}#pov:not(.phone) .vrow i{width:17px}#pov:not(.phone) .vrow.small,#pov:not(.phone) .vrow.small i{height:12px}#pov:not(.phone) .vrow.small i{width:12px}"
    + "#pov:not(.phone) .vrow b{font-size:14px;min-width:2.6em;margin:0 4px;padding:1px 3px}#pov:not(.phone) .slot{width:38px;height:38px}#pov:not(.phone) .slot .ic{width:26px!important;height:26px!important}#pov:not(.phone) .hot{gap:3px;padding:2px}"
    + "#pov:not(.phone) .toast{max-width:min(420px,calc(100vw - 340px))}#pov:not(.phone) .testnums{bottom:8px;max-width:140px;font-size:9px;white-space:pre-wrap}}",
    "@media (min-width:701px) and (max-width:900px){#pov:not(.phone) .compass{width:min(420px,calc(100vw - 340px))}}", // and the compass stops short of "leave body"
    "@media (max-height:560px){#pov:not(.phone) .lockhint{left:8px;top:88px;bottom:auto;transform:none;white-space:normal;max-width:150px;font-size:12px;padding:6px 9px;text-align:left}}",
    // 4.56 the cozy skin (Ashton, Nov 30: "a stardew valley vibe"; palette from the art lane): parchment panels in a
    // wood frame, dark ink, leaf-green keys, honey for good things, the brand lime kept only for the one next-thing marker.
    // Written with "body" in front so it wins over the 4.35 skin in style.css too; the layout is unchanged.
    "body #pov{--pp:rgba(243,230,200,.92);--pp2:#e6d3a8;--wood:#8a5a34;--wood2:#5c3a22;--tx:#3b2a1e;--tx2:#7a6248;--leaf:#6fae3c;--honey:#f2b544;--bad:#d9534a;--px:var(--wood2);--rim:var(--wood)}",
    "body #pov .panel,body #pov .leave,body #pov .bag .win.panel{background:var(--pp);color:var(--tx);box-shadow:0 0 0 2px var(--wood2),inset 0 0 0 2px var(--wood),inset 0 -3px 0 2px var(--pp2),3px 3px 0 2px rgba(60,40,20,.28);text-shadow:none}",
    "body #pov kbd{color:#fff;background:var(--leaf);box-shadow:0 0 0 2px var(--wood2),0 2px 0 2px var(--wood2)}body #pov kbd.g{background:var(--leaf)}body #pov kbd.m{background:var(--honey);color:var(--tx)}",
    "body #pov .prompt .lk kbd{background:var(--tx2)}body #pov .needs h4,body #pov .quest h4,body #pov .bag h3{color:var(--wood)}body #pov .needs .ok{color:#3f7d1e}",
    "body #pov .leave{color:var(--wood2)}body #pov .leave:hover{background:var(--honey);color:var(--tx)}",
    "body #pov .quest h4 button{color:var(--tx2);opacity:1}body #pov .quest .st.now{color:var(--tx)}body #pov .quest .tip{background:rgba(111,174,60,.14);box-shadow:inset 3px 0 0 var(--leaf);color:var(--tx)}",
    "body #pov .compass .ticks{background:repeating-linear-gradient(90deg,rgba(92,58,34,.45) 0 2px,transparent 2px 15px)}body #pov .compass span{color:var(--tx);opacity:.8}body #pov .compass span.c{color:var(--wood)}body #pov .compass .mark{border-top-color:var(--wood)}",
    "body #pov .clock{color:var(--tx)}",
    "body #pov .tname{color:#fff;text-shadow:0 0 0 #000,1px 1px 0 var(--wood2),-1px -1px 0 var(--wood2),1px -1px 0 var(--wood2),-1px 1px 0 var(--wood2),2px 3px 0 rgba(60,40,20,.5)}body #pov .tname small{color:#f3e6c8}",
    // vitals: the numbers become a small chip; the three small rows fade out while they're full, so a calm day shows hearts and food only
    "body #pov .vrow b{font:700 12px/1 var(--mono,monospace);color:var(--tx);background:var(--pp);box-shadow:0 0 0 2px var(--wood2);text-shadow:none;min-width:2.6em;padding:3px 4px;margin:0 6px}body #pov .vrow.low b{background:var(--bad);color:#fff}",
    "body #pov .vrow i{filter:drop-shadow(1px 1px 0 rgba(60,40,20,.55))}body #pov .vrow.small{transition:opacity .6s}body #pov .vrow.small.full{opacity:0}",
    "body #pov .vstat span{background:var(--pp)!important;color:var(--tx)!important;box-shadow:0 0 0 1px var(--wood2)}",
    "body #pov .slot{background:rgba(243,230,200,.78);box-shadow:0 0 0 2px var(--wood2),inset 0 0 0 2px var(--pp2)}body #pov .slot.on{box-shadow:0 0 0 2px var(--wood2),inset 0 0 0 3px var(--honey),0 0 0 4px var(--wood2)}",
    "body #pov .slot small{color:var(--tx2);opacity:1}body #pov .slot em{color:#fff;text-shadow:1px 1px 0 var(--wood2),-1px 0 0 var(--wood2)}body #pov .slot.pick{box-shadow:0 0 0 2px var(--wood2),inset 0 0 0 3px var(--leaf)}",
    "body #pov .iname{color:#fff;text-shadow:1px 1px 0 var(--wood2),-1px -1px 0 var(--wood2),2px 2px 0 rgba(60,40,20,.5)}",
    "body #pov .toast,body #pov .gain{color:var(--tx)}body #pov .qdone{color:var(--leaf)}",
    // the 'look with the mouse' hint: smaller, lower, and it pulses once
    "body #pov .lockhint{font:700 13px var(--mono,monospace);padding:5px 10px;bottom:168px;border:0;animation:povhint 1.6s ease-in-out 1}",
    "body #pov .bag{background:rgba(40,28,18,.45)}body #pov .bag .tabs button,body #pov .bag .btn{background:var(--pp2);color:var(--tx);box-shadow:0 0 0 2px var(--wood2)}body #pov .bag .tabs button.on,body #pov .bag .btn.go{background:var(--leaf);color:#fff}",
    "body #pov .rc{background:rgba(92,58,34,.07)}body #pov .rc .need .ok{color:#3f7d1e}body #pov .rc .need .no{color:var(--bad)}body #pov .detail{background:rgba(92,58,34,.08)}body #pov .bag h3 small,body #pov .help{color:var(--tx2)}",
    "body #pov .pbtns button{background:var(--pp);color:var(--tx)}body #pov .pbtns button.act{background:var(--leaf);color:#fff}body #pov .pbtns button.on{color:var(--wood)}",
    // night: the same frame on a dusk-plum panel, so the parchment doesn't glare in the dark
    "body #pov.night{--pp:rgba(42,34,51,.88);--pp2:#3a2f46;--tx:#f3e6c8;--tx2:#cbb894}"
  ].join("\n");

  /* ---------------- building and removing ---------------- */

  HUD.build = function (s) {
    escLock(true); // K-0033: Esc to leave the body also left fullscreen
    HUD.remove();
    if (typeof document === "undefined" || !document.body) return;
    if (!document.getElementById("pov-css")) { var st = el("style"); st.id = "pov-css"; st.textContent = CSS; document.head.appendChild(st); }
    var c = s.c, isPhone = phone(), root = el("div", isPhone ? "phone" : "");
    root.id = "pov";
    hud = { root: root, phone: isPhone, t: 0 };
    hud.edge = root.appendChild(el("div", "edge"));
    hud.paws = root.appendChild(el("div", "paws"));
    var hue = c.look && c.look.hue != null ? c.look.hue : 40, col = "hsl(" + hue + ",55%," + (52 + ((c.look && c.look.light) || 0) * 0.2) + "%)";
    hud.paw = hud.paws.appendChild(el("div", "paw")); hud.paw.style.background = col; hud.col = col;
    hud.item = hud.paws.appendChild(el("div", "item"));
    hud.qmark = root.appendChild(el("div", "qmark", "<i></i><span></span>"));
    hud.gmark = root.appendChild(el("div", "qmark gmark", "<i></i><span></span>")); // the first minute's grump (possess.js scoutTick)
    hud.beam = root.appendChild(el("div", "beam", "")); // K-0060: a pillar of light standing on the way to safety
    hud.nmark = root.appendChild(el("div", "qmark home nmark", "<i></i><span></span>")); // and where safety is while it hunts you
    hud.threat = root.appendChild(el("div", "threat", ""));
    hud.cross = root.appendChild(el("div", "cross", "<i></i><i></i><i></i><i></i><b></b>"));
    hud.tname = root.appendChild(el("div", "tname"));
    hud.prompt = root.appendChild(el("div", "prompt panel"));
    hud.busy = root.appendChild(el("div", "busy", "<i></i>"));
    hud.needs = root.appendChild(el("div", "needs panel"));
    hud.compass = root.appendChild(el("div", "compass panel"));
    hud.clock = root.appendChild(el("div", "clock panel"));
    hud.who = root.appendChild(el("div", "who panel"));
    hud.quest = root.appendChild(el("div", "quest panel"));
    hud.quest.addEventListener("pointerdown", function (e) { if (!hud.phone || (e.target.closest && e.target.closest("button,.x,[data-skip]"))) return; e.stopPropagation(); e.preventDefault(); P().faceGoal(); }); // 4.56 (QA round 5: tapping the goal ate the berries you carried): on a phone, tapping the goal turns you to it
    hud.toast = root.appendChild(el("div", "toast panel"));
    hud.gains = root.appendChild(el("div", "gains"));
    hud.iname = root.appendChild(el("div", "iname"));
    hud.lockhint = root.appendChild(el("div", "lockhint panel", "<kbd class='g'>click</kbd> look with the mouse &nbsp;·&nbsp; <kbd class='g'>← →</kbd> turn"));
    // bottom: vitals over the hotbar
    var bot = hud.bottom = root.appendChild(el("div", "bottom"));
    var vit = bot.appendChild(el("div", "vit"));
    hud.rows = {};
    [["heart", ""], ["food", "r"], ["warm", "small"], ["pep", "r small"], ["water", "small"]].forEach(function (v) { // hearts and food big, the rest smaller
      var row = vit.appendChild(el("div", "vrow " + v[1]));
      row.title = { heart: "health", food: "food", warm: "warmth", pep: "pep (running, swinging)", water: "water (drink from any pond, river or the sea)" }[v[0]];
      for (var i = 0; i < 10; i++) row.appendChild(el("i"));
      if (v[0] === "heart" || v[0] === "food") row.appendChild(el("b", "", "")); // the number, readable at a glance (K-0035)
      hud.rows[v[0]] = { el: row, key: "" };
    });
    hud.stat = vit.appendChild(el("div", "vstat")); hud.statKey = ""; // body.js: wet, cut, bruised, sick, cosy
    hud.hot = bot.appendChild(el("div", "hot panel"));
    hud.hot.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
    var bagb = root.appendChild(el("button", "leave bagbtn", "bag<kbd>Tab</kbd>"));
    bagb.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
    bagb.addEventListener("click", function (e) { e.stopPropagation(); HUD.openBag(); });
    var leave = root.appendChild(el("button", "leave", "⬆ leave body" + (isPhone ? "" : "<kbd>Esc</kbd>")));
    leave.title = "back to god view (Esc)";
    leave.addEventListener("pointerdown", function (e) { e.stopPropagation(); });
    leave.addEventListener("click", function (e) { e.stopPropagation(); P().leave(); });
    // phone: joystick left, look pad right, buttons
    var tz = root.appendChild(el("div", "touch"));
    hud.stickZone = tz.appendChild(el("div", "stickzone"));
    hud.stick = hud.stickZone.appendChild(el("div", "stick")); hud.knob = hud.stick.appendChild(el("i"));
    hud.lookZone = tz.appendChild(el("div", "lookzone"));
    var btns = tz.appendChild(el("div", "pbtns"));
    function btn(txt, cls, fn, hold) {
      var b = btns.appendChild(el("button", cls || "", txt));
      // 4.56 (QA round 2: a look drag that started on a button pressed it): a tap button fires when the finger lifts without sliding off; "use" still acts on touch
      var dn = null;
      b.addEventListener("pointerdown", function (e) { e.preventDefault(); e.stopPropagation(); if (hold) fn(true, b); else dn = { x: e.clientX, y: e.clientY, id: e.pointerId }; });
      if (!hold) {
        b.addEventListener("pointerup", function (e) { e.preventDefault(); var d0 = dn; dn = null; if (d0 && d0.id === e.pointerId && Math.hypot(e.clientX - d0.x, e.clientY - d0.y) < 18) fn(true, b); });
        b.addEventListener("pointercancel", function () { dn = null; });
      }
      if (hold) { b.addEventListener("pointerup", function (e) { e.preventDefault(); fn(false, b); }); b.addEventListener("pointercancel", function () { fn(false, b); }); }
      return b;
    }
    hud.bUse = btn("use", "", function (on) { if (on) P().act("use"); P().input.use = on; }, true);
    hud.bPlace = btn("place", "", function () { P().act("place"); });
    hud.bAct = btn("act", "act", function () { var sn = hud.bAct._snap; hud.bAct._snap = null; if (sn) P().actSnap(sn); });
    hud.bAct.addEventListener("pointerdown", function () { hud.bAct._snap = performance.now() - (hud.bAct._at || 0) < 300 ? null : P().snapCtx(); }); // 4.56: the action is fixed when the finger lands (a label that changed a moment ago doesn't count)
    btn("🎒<br>bag", "", function () { HUD.openBag(); });
    hud.bJump = btn("hop", "", function () { P().input.jump = true; });
    if (isPhone) { // a phone has no Z or R: sleep and turn-the-building get buttons of their own
      btn("💤<br>nap", "", function () { P().sleep(); });
      hud.bTurn = btn("↻<br>turn", "off", function () { var st = P().state(); if (st && st.ghost) P().rotateGhost(); else P().faceGoal(); }); // 4.56: with nothing to turn, it faces the goal
    }
    hud.bAct2 = null;
    var intro = isPhone ? "left thumb walks · drag the right side to look · the big button does what it says · tap a hotbar slot to hold it"
      : "<kbd>WASD</kbd>walk <kbd>mouse</kbd> / <kbd>← →</kbd>look <kbd class='g'>left click</kbd>use what you hold <kbd class='m'>right click</kbd>place / eat <kbd>F</kbd>pick up <kbd>Q</kbd>drop <kbd>Tab</kbd>bag <kbd>1–9</kbd>hotbar <kbd>Esc</kbd>leave";
    var fns = s.firstNight && SB.FirstNight && SB.FirstNight.state(s.game), fnChase = !!fns && (fns.s === "lurk" || fns.s === "chase" || fns.s === "dusk");
    if (fnChase || s.nightChase) setTimeout(function () { HUD.beat("you are " + c.name, fnChase ? (fns.lit ? "get back to the fire!" : "run! grab sticks, light the nest") : "run for light: a fire, a torch, the nest", true); }, 400); // the first night and night chases: a beat, not a card over the grump
    else {
    var fnStep = s.firstNight && SB.FirstNight && SB.FirstNight.state(s.game), introP = s.firstNight && fnStep && fnStep.s !== "wake" ? "back in Pip. the list on the right says what's next." : s.firstNight ? "you've lent your light to <b>Pip</b>, the first sleeper out of the pod. Pip slept longer than anyone can count, and is starving. <b>follow the marker.</b>"
      : "no miracles down here. keep your hearts and drumsticks up, stay warm, and be somewhere safe when night comes.";
    var ist = s.game && (s.game.settings || (s.game.settings = {})), seen = ist && ist.povIntro; if (ist) ist.povIntro = 1; /* 4.56 (QA rounds 7-9: "you are Pip" on every body entry): the big panel once per island */
    if (!seen) hud.intro = root.appendChild(el("div", "intro", "<h2>" + (s.firstNight ? "you are the Lantern" : "you are " + esc(c.name)) + "</h2><p>" + introP + "</p><p style='font-size:13px;line-height:2.1'>" + intro + "</p>"));
    if (hud.intro) hud.intro.addEventListener("pointerdown", function () { fadeIntro(); });
    }
    setTimeout(fadeIntro, 4000);
    var fade = root.appendChild(el("div", "fadein")); setTimeout(function () { fade.remove(); }, (P().FADE_IN || 2) * 1000 + 100);
    if (SB.TEST) hud.nums = root.appendChild(el("div", "testnums"));
    document.body.appendChild(root);
    document.body.classList.add("pov");
    bind();
    HUD.quest();
    update(true);
  };
  HUD.fadeIntro = function () { fadeIntro(); };
  function fadeIntro() { if (hud && hud.intro) { var i = hud.intro; hud.intro = null; i.classList.add("out"); setTimeout(function () { i.remove(); }, 1300); } }
  function escLock(on) {
    try {
      var kb = navigator.keyboard;
      if (!kb || !kb.lock) return;
      if (on && document.fullscreenElement) { var pr = kb.lock(["Escape"]); if (pr && pr.catch) pr.catch(function () {}); }
      else if (!on) kb.unlock();
    } catch (e) {}
  }
  HUD.remove = function () {
    escLock(false);
    unbind();
    if (typeof document !== "undefined" && document.body && document.body.classList) document.body.classList.remove("pov");
    if (hud && hud.root) hud.root.remove();
    hud = null; keys = {};
  };

  /* ---------------- messages ---------------- */
  var toastT = null;
  var PHONE_WORDS = [[/(and |to )?press F\b/g, "$1tap the big button"], [/, then F\b/g, ", then tap the big button"], [/with F\b/g, "with the big button"], [/\s*\((B|1–9)\)/g, ""], [/[(]G sniffs, G again walks there[)]/g, "(tap sniff, then tap it again to walk there)"], [/press G again/g, "tap sniff again"], [/press G to sniff/g, "tap sniff"], [/\(?hold left click\)?/g, "(hold use)"], [/hold right click/g, "hold the big button"], [/\(any move key stops\)/g, "(push the stick to stop)"], [/right[- ]click to eat/g, "tap the big button to eat"], [/right[- ]click (them|him|her|it)\b/g, "walk up to $1 and tap the big button"], [/right[- ]click (an? |the )([^,.]+?) to (\w+) it/g, "walk up to $1$2 and tap the big button to $3 it"], [/left[- ]click food on the ground/g, "tap use on food on the ground"], [/right[- ]click/g, "tap the big button"], [/left[- ]click/g, "tap use"], [/press (E|e)\b/g, "tap the big button"], [/\s*\((Q|E|F|R|Z|G|Tab|Esc|shift)\)/g, ""], [/press Z\b/g, "tap 💤"], [/press R\b/g, "tap ↻"], [/press Q\b/g, "open the bag"], [/press Tab\b/g, "tap 🎒"], [/press Esc\b/g, "tap leave body"], [/shift-click/g, "tap"], [/\bclick it\b/g, "tap the big button"], [/\bclick\b/g, "tap"]]; // 4.41: a goal said "click it" on a touch screen
  function phoneWords(msg) { PHONE_WORDS.forEach(function (p) { msg = msg.replace(p[0], p[1]); }); return msg; }
  HUD._phoneWords = phoneWords;
  HUD.say = function (msg) {
    if (!hud) return;
    if (hud.phone && typeof msg === "string") msg = phoneWords(msg); // no keys or mouse on a phone
    hud.toast.textContent = msg; hud.toast.classList.add("on");
    clearTimeout(toastT); toastT = setTimeout(function () { if (hud) hud.toast.classList.remove("on"); }, 2800);
  };
  HUD.gain = function (kind, n) {
    if (!hud) return;
    // merge with a "+1 stick" that's still showing
    var last = hud.gains.lastChild;
    if (last && last._k === kind && hud.t - last._t < 1.6) { last._n += n; last._t = hud.t; last.querySelector("b").textContent = "+" + last._n + " " + plural(kind, last._n); last.style.animation = "none"; void last.offsetWidth; last.style.animation = ""; return; }
    var g = el("div", "gain panel", icon(kind, 22) + "<b>+" + n + " " + esc(plural(kind, n)) + "</b>");
    g._k = kind; g._n = n; g._t = hud.t;
    hud.gains.appendChild(g);
    while (hud.gains.children.length > 5) hud.gains.firstChild.remove();
    setTimeout(function () { g.remove(); }, 2500);
    hud.hotKey = null;
  };
  HUD.ouch = function (n) { // a red flash and the damage, big, so a bite reads (K-0048)
    if (!hud || !hud.edge || !hud.edge.parentNode) return;
    var o = el("div", "ouch"); o.innerHTML = "<b>OUCH!</b><span>−" + n + "% ❤</span>";
    hud.edge.parentNode.appendChild(o); setTimeout(function () { o.remove(); }, 1100);
  };
  HUD.hurt = function (amt) {
    if (!hud) return;
    hud.hurtT = 0.35 + Math.min(0.4, amt * 4);
    hud.rows.heart.el.classList.add("flash");
    hud.edge.classList.add("hit");
  };
  HUD.selected = function () {
    if (!hud) return;
    var s = S(); if (!s) return;
    var sl = Sv().held(s.c);
    hud.hotKey = null;
    if (!sl) { hud.iname.classList.remove("on"); return; }
    var def = K[sl.k], tip = sl.k === "plans" ? "right click: open your building plans" : def && def.tool ? toolTip(sl.k) : Sv().edible(sl.k) ? "right click to eat" : sl.k === "sapling" || sl.k === "seed" ? "right click on open ground to plant" : sl.k === "log" ? "right click a stump to split it into planks" : "";
    if (tip && hud.phone) tip = phoneWords(tip); // 4.56 (QA round 5): "right click to eat" on a phone
    hud.iname.innerHTML = esc(kl(sl.k)) + (tip ? "<small>" + esc(tip) + "</small>" : "");
    hud.iname.classList.remove("on"); void hud.iname.offsetWidth; hud.iname.classList.add("on");
    clearTimeout(hud.inameT); hud.inameT = setTimeout(function () { if (hud) hud.iname.classList.remove("on"); }, 1800);
  };
  function toolTip(k) {
    var p = Sv().power(k), out = [];
    if (p.wood >= 1) out.push("chops trees");
    if (p.stone >= 1) out.push("chips rock");
    if (p.ore >= 1 && k !== "hammer") out.push("mines ore");
    if (p.dmg >= 0.5) out.push("whacks grumps");
    return out.length ? out.join(" · ") : "a tool";
  }

  /* ---------------- the quest tracker ---------------- */
  HUD.quest = function () {
    if (!hud) return;
    var s = S(), q = s && s.quest;
    if (!q || (s.game && s.game.settings && s.game.settings.guide === false)) { hud.quest.style.display = "none"; if (!s || (!s.sniff && !s.night)) hud.qmark.classList.remove("on"); return; } // 4.44: "no story prompts" hides a lesson's line too
    hud.quest.style.display = "";
    var steps = P().questList(), cur = P().questText(), title = q.kind === "open" ? "🌅 the f&zwnj;irst day" : q.kind === "blob" ? "🫧 a small body's day" : "🪨 f&zwnj;irst tool";
    var html = "<h4><span>" + title + "</span><button class='skip' title='" + (q.kind === "open" ? "skip the first day: straight to morning" : "hide the guide for good") + "'>skip ✕</button></h4>";
    steps.forEach(function (st, i) {
      var cls = i < q.i ? "done" : i === q.i ? "now" : "";
      var txt = i === q.i ? cur.text : st.text;
      html += "<div class='st " + cls + "'><b>" + (i < q.i ? "✓" : i === q.i ? "▸" : "·") + "</b><span>" + esc(txt) + "</span></div>";
    });
    html += "<div class='tip'>" + esc(hud.phone ? phoneWords(cur.tip || "") : cur.tip) + "</div>";
    // 4.32: one guide line. The how-to shows for the first seconds of a step, then folds away; tap the line to see it again
    var qk = q.kind + ":" + q.i + ":" + cur.text;
    if (hud.tipKey !== qk) { hud.tipKey = qk; hud.tipUntil = Date.now() + HUD.TIP_MS; hud.tipOpen = false; }
    var tipOn = !!hud.tipOpen || Date.now() < hud.tipUntil;
    if (hud.questKey !== html) {
      hud.questKey = html;
      hud.quest.innerHTML = html;
      var b = hud.quest.querySelector(".skip");
      if (b) { b.addEventListener("pointerdown", function (e) { e.stopPropagation(); }); b.addEventListener("click", function (e) { e.stopPropagation(); P().skipQuest(); }); }
    }
    hud.quest.classList.add("mini");
    hud.quest.classList.toggle("tipoff", !tipOn);
    hud.quest.onclick = function () { hud.tipOpen = !(hud.tipOpen || Date.now() < hud.tipUntil); hud.tipUntil = 0; HUD.quest(); };
  };
  HUD.TIP_MS = 9000;
  var qQ = [], qBusy = false;
  HUD.questStep = function (done, next) {
    if (!hud) return;
    if (qBusy) { qQ.push([done, next]); return; } // two steps at once (food already eaten): one banner after the other
    qBusy = true;
    setTimeout(function () { qBusy = false; var n = qQ.shift(); if (n) HUD.questStep(n[0], n[1]); }, 2800);
    var blob = S() && S().quest && S().quest.kind === "blob";
    var nofi = function (t) { return esc(t).replace(/f(?=[il])/g, "f‌"); }; // the mono font's big sizes still join f+i / f+l ("find" read "And")
    var d = hud.root.appendChild(el("div", "qdone panel", "✓ " + nofi(done.text) + (blob ? " · +1 ✨" : "") + (next ? "<small>next: " + nofi(next.text) + "</small>" : "")));
    setTimeout(function () { d.remove(); }, 2700);
    HUD.quest();
  };
  HUD.beat = function (big, small, good) {
    if (!hud) return;
    if (hud.beatEl) hud.beatEl.remove();
    var d = hud.beatEl = hud.root.appendChild(el("div", "qdone beat panel" + (good ? "" : " bad"), esc(big) + (small ? "<small>" + esc(small) + "</small>" : "")));
    setTimeout(function () { d.remove(); if (hud && hud.beatEl === d) hud.beatEl = null; }, 2700);
  };
  // while a grump is after you: a red marker on it, a banner that says how close, and the guide points home
  function threatMarker() {
    var s = S(), g = s && !s.dead && P().scout ? P().scout() : null;
    if (!g) { hud.beam.classList.remove("on"); hud.gmark.classList.remove("on"); hud.nmark.classList.remove("on"); hud.threat.classList.remove("on"); return null; }
    var c = s.c, hm = SB.Society.home(s.game, 0), dg = SB.dist(g.x, g.z, c.x, c.z), dh = SB.dist(hm.x, hm.z, c.x, c.z), lit = null;
    if (s.nightChase) { lit = SB.World.nearestFire(s.game.world, c.x, c.z, dh); if (lit) { hm = lit; dh = SB.dist(lit.x, lit.z, c.x, c.z); } } // a night chase: the nearest light, if it's nearer than the nest
    var boss = g.boss && SB.Bosses ? SB.Bosses.of(g) : null;
    if (boss) { // 4.26: a captain's duel: its name, how much fight is left in it, and when to move
      mark(hud.gmark, { x: g.x, y: g.y + 2.2, z: g.z }, dg, 0, boss.icon + " " + boss.name + " ");
      hud.nmark.classList.remove("on"); hud.beam.classList.remove("on");
      var hp = SB.Bosses.hp(s.game, boss), bar = ""; for (var bi = 0; bi < 10; bi++) bar += bi < Math.ceil(hp * 10) ? "█" : "░";
      var btxt = boss.icon + " " + boss.name + " " + bar + " · " + (g.scout && g.scout.wind > 0 ? "it's about to pounce! MOVE!" : SB.Bosses.reeling(g) ? "it missed! hit it now: double" : g.scout && g.scout.hitT > 0.9 ? "it's glaring: get back in" : "dodge the pounce, then hit") + " · walk away to give up";
      if (hud.threat._t !== btxt) { hud.threat._t = btxt; hud.threat.textContent = btxt; }
      hud.threat.classList.add("on"); hud.threat.classList.toggle("wind", !!(g.scout && g.scout.wind > 0));
      return g;
    }
    mark(hud.gmark, { x: g.x, y: g.y + 1.3, z: g.z }, dg, 0, "👹 grump ");
    var goal = s.goal, dup = goal && SB.dist(goal.x, goal.z, hm.x, hm.z) < 3; // the first night's own goal is the nest once Pip has the sticks: one marker, not two
    if (dup) hud.nmark.classList.remove("on");
    else mark(hud.nmark, { x: hm.x, y: SB.World.groundY(s.game.world, hm.x, hm.z) + 1.6, z: hm.z }, dh, 1.4, (lit ? "🔥 light " : "🏠 nest "), s.firstNight && goal ? " · bring 2 sticks" : "");
    beam(s, P().safeGoal && P().safeGoal());
    var bites = s.firstNight || s.nightChase ? " · bites " + Math.min(3, g.scout && g.scout.hits || 0) + "/3" : ""; // K-0060: the count stays on screen
    var txt = (g.scout && g.scout.wind > 0 ? "👹 it's about to pounce! MOVE!" : g.scout && g.scout.t < 3 ? "👹 a grump spotted you! run!" : dg < 2.5 ? "👹 it's got you! run!" : "👹 a grump is after you · " + Math.round(dg) + "m") + (lit ? " · 🔥 light " : " · 🏠 nest ") + Math.round(dh) + "m" + bites;
    if (hud.threat.textContent !== txt) hud.threat.textContent = txt;
    hud.threat.classList.add("on");
    return true; // the way to safety has its own marker now; the green one is only for a goal (the first night's sticks)
  }
  function testNums() {
    if (!hud || !hud.nums || (hud.numT = (hud.numT || 0) - 1) > 0) return;
    hud.numT = 20;
    var s = S(); if (!s) return;
    var c = s.c, g = P().scout ? P().scout() : null, run = SB.Creature.runSpeed ? SB.Creature.runSpeed(c) : 0;
    hud.nums.textContent = "🧪 food " + Math.round((1 - c.chem.hunger) * 100) + "%  −" + (P().hungerRate() * 100).toFixed(2) + "%/s (full bar " + Math.round(1 / P().hungerRate()) + " s)\n" +
      "🧪 your sprint " + run.toFixed(2) + " m/s" + (g ? " · grump " + (g.scout && g.scout.speedK ? (run * g.scout.speedK).toFixed(2) + " m/s (" + Math.round(g.scout.speedK * 100) + "%)" : "chasing") + (g.scout && g.scout.wind > 0 ? " · WIND-UP" : "") : "") + "\n" +
      "🧪 pounce " + Math.round(SB.Creature.LUNGE_DMG * 100) + "% after " + SB.Creature.LUNGE_WIND + " s · fire scares at " + SB.Creature.FIRE_SCARE + " m · KO cooldown " + P().KO_COOLDOWN + " s";
  }
  function questMarker() {
    testNums();
    var chased = threatMarker();
    // 4.44: with "no story prompts" on, nothing the guide chose is pointed at: not the lesson's next thing, not a lair,
    // not the beacon. what the player chose (a map's X, a pin: goals marked small) and the way home at night stay
    var s = S(), q = s && s.quest, quiet = !!(s && s.game && s.game.settings && s.game.settings.guide === false), goal = s && s.goal && !(quiet && !s.goal.small) ? s.goal : null, t = goal || (chased ? null : s && s.sniff ? s.sniff : s && s.night ? s.night : !quiet && q && q.target), R = SB.Render, lair = null;
    // 4.28: nothing else to point at: the way to the next grump captain's lair (it's a long walk, and "to the east" isn't enough)
    var bw = !quiet && !chased && s && !s.dead && !s.goal && !s.sniff && !s.night && SB.Game.beaconWaiting ? SB.Game.beaconWaiting(s.game) : null;
    if (bw) { lair = { boss: { icon: "✨", name: "light the beacon" } }; t = { x: bw.x, z: bw.z, y: SB.World.groundY(s.game.world, bw.x, bw.z) + 3 }; } // 4.28: the last walk
    if (!t && !quiet && !chased && s && !s.dead && !s.firstNight && SB.Bosses && SB.Bosses.next) { var bn = SB.Bosses.next(s.game); if (bn) { lair = bn; t = { x: bn.x, z: bn.z, y: SB.World.groundY(s.game.world, bn.x, bn.z) + 2 }; } } // the first night's goal first // the way home from a grump, the nose, home at night, then the guide
    if (!t || !R || !R.project || s.dead) { hud.qmark.classList.remove("on"); return; }
    var c = s.c, d = SB.dist(t.x, t.z, c.x, c.z);
    hud.qmark.classList.toggle("home", !!(goal && !goal.small));
    if (d < 1.4) { hud.qmark.classList.remove("on"); return; }
    mark(hud.qmark, t, d, 1.4);
    stallCue(s, q, d);
    if (goal) { var sp = hud.qmark.querySelector("span"), lb = goal.label + " " + Math.round(d) + "m"; if (sp.textContent !== lb) sp.textContent = lb; }
    else if (lair) { var sp2 = hud.qmark.querySelector("span"), lb2 = lair.boss.icon + " " + lair.boss.name + " " + Math.round(d) + "m"; if (sp2 && sp2.textContent !== lb2) sp2.textContent = lb2; }
    else if (q && q.target && !s.sniff && !s.night) { var sp3 = hud.qmark.querySelector("span"), lb3 = P().questText().text.replace(/ \(.*$/, "") + " " + Math.round(d) + "m"; if (sp3 && sp3.textContent !== lb3) sp3.textContent = lb3; } // 4.32: the marker says what it is for, not just how far
    keepLabel(hud.qmark);
  }
  // 4.56 (sprint 1130): one quiet cue, only if you stall on the first day. no words, no card: the goal marker swells and
  // glows for a moment when the step hasn't moved and you've got no closer to it for a while, and again every 10 s after
  function stallCue(s, q, d) {
    var m = hud.qmark, now = performance.now() / 1000, k = (q ? q.i : -1) + ":" + (s.goal ? Math.round(s.goal.x) + "," + Math.round(s.goal.z) : "");
    if (!s.firstNight || (s.game && s.game.settings && s.game.settings.guide === false)) { m.classList.remove("nudge"); return; }
    var st = hud.stall || (hud.stall = {});
    var c = s.c, moved = st.x != null && SB.dist(c.x, c.z, st.x, st.z) > 3; /* QA: it fired while the tester walked to the food: walking anywhere counts as not stalled */
    if (st.k !== k || d < st.best - 1.5 || moved) { st.k = k; st.best = d; st.t0 = now; st.next = 0; st.x = c.x; st.z = c.z; m.classList.remove("nudge"); return; }
    if (now - st.t0 < 12 || now < st.next) return;
    st.next = now + 10; m.classList.remove("nudge"); void m.offsetWidth; m.classList.add("nudge");
    if (SB.PovHud) SB.PovHud.stalls = (SB.PovHud.stalls || 0) + 1;
    setTimeout(function () { m.classList.remove("nudge"); }, 1800);
  }
  // a marker's label never runs off the screen edge (K-0048: "o sticks 2m")
  function keepLabel(m) {
    var sp = m.querySelector("span"); if (!sp) return;
    var w = sp.offsetWidth, x = parseFloat(m.style.left) || 0, W = window.innerWidth, sh = 0;
    if (x - w / 2 < 6) sh = 6 - (x - w / 2); else if (x + w / 2 > W - 6) sh = W - 6 - (x + w / 2);
    var tf = "translateX(calc(-50% + " + Math.round(sh) + "px))";
    if (sp.style.transform !== tf) sp.style.transform = tf;
  }
  // the beacon: from the goal's ground up 12 m, drawn over the view so a cliff or the night fog can't swallow it
  function beam(s, goal) {
    var R = SB.Render, b = hud.beam;
    if (!goal || !R.project) { b.classList.remove("on"); return; }
    var c = s.c, gy = SB.World.groundY(s.game.world, goal.x, goal.z), bearing = Math.atan2(-(goal.x - c.x), -(goal.z - c.z));
    var lo = R.project(goal.x, gy, goal.z), hi = R.project(goal.x, gy + 12, goal.z);
    // K-0068: anywhere in front of you it stays on the screen, pinned to the side it's on (Chef: "often off the edge");
    // further round, the arrow takes over
    if (Math.abs(SB.angDiff(s.yaw, bearing)) > 1.1 || SB.dist(goal.x, goal.z, c.x, c.z) < 2.5 || lo.on === false || hi.on === false || !isFinite(lo.y + hi.y + lo.x)) { b.classList.remove("on"); return; } // 4.56: a projection from behind the eye made a screen-wide yellow wedge
    var W = window.innerWidth, H = window.innerHeight, top = SB.clamp(Math.min(lo.y, hi.y), -40, H - 60), bot = SB.clamp(Math.max(lo.y, hi.y), top + 60, H);
    b.style.left = SB.clamp(lo.x, 18, W - 18) + "px"; b.style.top = top + "px"; b.style.height = (bot - top) + "px";
    b.classList.toggle("fire", !!goal.fire);
    b.classList.add("on");
  }
  function mark(m, t, d, minD, pre, post) {
    var s = S(), c = s.c, R = SB.Render;
    if (d < minD) { m.classList.remove("on"); return; }
    var bearing = Math.atan2(-(t.x - c.x), -(t.z - c.z)), diff = SB.angDiff(s.yaw, bearing);
    var p = R.project(t.x, t.y, t.z), W = window.innerWidth, H = window.innerHeight, x, y, edge = false;
    if (Math.abs(diff) < 0.75 && p.on) { x = SB.clamp(p.x, 24, W - 24); y = SB.clamp(p.y, 60, H - 140); }
    else { edge = true; x = diff > 0 ? 26 : W - 26; y = H * (H < 520 && phone() ? 0.27 : 0.5) + (m === hud.gmark ? 46 : m === hud.nmark ? -52 : 0); } // arrows on one side: stacked
    m.classList.add("on");
    m.classList.toggle("edge", edge);
    m.style.left = x + "px"; m.style.top = y + "px";
    var sp = m.querySelector("span"), lbl = (pre || "") + Math.round(d) + "m" + (post || "");
    if (sp.textContent !== lbl) sp.textContent = lbl;
    keepLabel(m);
    var ic = m.querySelector("i");
    ic.style.transform = edge ? "rotate(" + (diff > 0 ? -45 : 135) + "deg)" : "rotate(45deg)";
  }

  /* ---------------- death ---------------- */
  HUD.death = function (info) {
    if (!hud) return;
    closeBag();
    var c = info.c, items = info.items.slice(0, 18);
    var ideas = info.ideas.map(function (id) { var d = SB.Ideas.BY_ID[id]; return d ? (d.icon || "") + " " + d.name : id; });
    var days = Math.max(0, Math.round((info.age || 0) / SB.DAY_LENGTH));
    var html = "<div style='font-size:44px'>🕯</div><h2>" + esc(c.name) + " " + esc(info.why) + "</h2>" +
      "<div class='how'>" + esc(c.name) + " lived " + (days ? days + " day" + (days > 1 ? "s" : "") : "less than a day") + ". " + (info.tip ? esc(info.tip) + "." : "") + "</div>";
    html += "<div class='lost panel'><h4>lost with " + esc(c.name) + "</h4><div class='items'>" +
      (items.length ? items.map(function (x) { return "<span>" + icon(x.k, 20) + "×" + x.n + "</span>"; }).join("") + "<span style='opacity:.7;font-weight:500'>(dropped where it fell)</span>" : "<span style='opacity:.7'>an empty pack</span>") + "</div>" +
      (ideas.length ? "<h4 style='margin-top:8px;color:#ffb0b0'>ideas nobody else knew: " + esc(ideas.join(", ")) + "</h4>" : "<h4 style='margin-top:8px'>every idea it had lives on in the others</h4>") + "</div>";
    html += "<div style='opacity:.75;font-size:13px'>it learned " + info.lessons + " of your choices. the tribe will remember " + esc(c.name) + ".</div>";
    var d = hud.root.appendChild(el("div", "death", html));
    var b = d.appendChild(el("button", null, "back to the sky"));
    var done = false, go = function () { if (done) return; done = true; P().leave("died"); };
    b.addEventListener("click", go);
    if (SB.UI && SB.UI.tipLink) SB.UI.tipLink(d, "smol-death");
    if (document.exitPointerLock && document.pointerLockElement) try { selfUnlockAt = performance.now(); document.exitPointerLock(); } catch (e) {}
    hud.deathT = setTimeout(go, 20000);
  };

  /* ---------------- the bag (inventory + crafting + building) ---------------- */
  var bag = null; // {el, tab, pick: slot index picked up by a tap, grid: [kinds], detail}
  HUD.openBag = function (tab) {
    fadeIntro(); // 4.28: the “you are …” card never sits on top of the bag
    if (!hud) return;
    var s = S(); if (!s || s.dead) return;
    if (bag && (!tab || tab === bag.tab)) { closeBag(); return; }
    if (!bag) {
      bag = { tab: tab || "make", pick: -1, grid: [], detail: -1 };
      bag.el = hud.root.appendChild(el("div", "bag fresh")); // 4.37: the pop-in plays once, on opening; it used to replay on every tab and every redraw
      (function (be) { setTimeout(function () { be.classList.remove("fresh"); }, 240); })(bag.el);
      bag.el.addEventListener("pointerdown", function (e) { if (e.target === bag.el) closeBag(); e.stopPropagation(); });
      bag.el.addEventListener("contextmenu", function (e) { e.preventDefault(); });
      if (document.exitPointerLock && document.pointerLockElement) try { selfUnlockAt = performance.now(); document.exitPointerLock(); } catch (e) {}
      P().input.fwd = P().input.side = 0; P().input.use = false; keys = {};
    } else bag.tab = tab;
    drawBag();
  };
  HUD.closeBag = closeBag;
  function closeBag() { if (bag) { returnGrid(); bag.el.remove(); bag = null; } if (hud) hud.hotKey = null; }
  HUD.bagOpen = function () { return !!bag; };
  function returnGrid() { if (bag) bag.grid = []; }
  function slotHtml(sl, i, hotN, extra) {
    var on = i < hotN && Sv().inv(S().c).sel === i;
    var h = "<div class='slot" + (on ? " on" : "") + (bag && bag.pick === i ? " pick" : "") + (extra || "") + "' data-i='" + i + "' title='" + (sl ? esc(kl(sl.k)) : "") + "'>";
    if (i < hotN) h += "<small>" + (i + 1) + "</small>";
    if (sl) {
      h += icon(sl.k, 32);
      if (sl.n > 1) h += "<em>" + sl.n + "</em>";
      if (K[sl.k] && K[sl.k].tool && sl.w != null) { var f = SB.clamp(sl.w / Sv().uses(sl.k), 0, 1); h += "<span class='wear'><b style='width:" + Math.round(f * 100) + "%;background:" + (f > 0.5 ? "#7bd860" : f > 0.2 ? "#ffd84a" : "#ff4f5e") + "'></b></span>"; }
    }
    return h + "</div>";
  }
  function inGrid(kind) { var n = 0; bag.grid.forEach(function (k) { if (k === kind) n++; }); return n; }
  function drawBag() {
    var s = S(), c = s.c, v = Sv().inv(c), hn = Sv().hotN(c), bn = Sv().bagN(c), html = "";
    html += "<div class='win panel'><div class='inv'>";
    html += "<h3>" + esc(c.name) + (bn ? "'s bag" : c.tier < 2 ? "'s mouth" : "'s hands") + (bn || hn > 1 ? " <small>" + (hud.phone ? "tap a thing, then tap where it goes · hold for details" : "drag to move · shift-click to craft with · right click to split") + "</small>" : "") + (hud.phone ? "<button class='btn' data-close style='margin-left:auto'>✕ close</button>" : "") + "</h3>"; // 4.41: on a phone the only close was at the bottom, a scroll away
    if (bn) {
      html += "<div class='grid'>";
      for (var i = hn; i < hn + bn; i++) html += slotHtml(v.s[i], i, hn);
      html += "</div><div class='sep'></div>";
    }
    html += "<div class='lbl'>" + (c.tier < 2 ? "a " + SB.TIERS[c.tier].name + " carries one thing, in its mouth" : "in your hands · the lit one is held") + "</div><div class='grid'>";
    for (i = 0; i < hn; i++) html += slotHtml(v.s[i], i, hn);
    html += "</div>";
    if (bag.detail >= 0 && v.s[bag.detail]) html += detailHtml(v.s[bag.detail], bag.detail);
    html += (c.tier >= 2 && Sv().cap(c) ? "<div class='help'>a basket adds 9 slots, and a chest at home holds 12 more</div>" : "") + "</div>";
    html += "<div class='side'><div class='tabs'><button data-tab='make' class='" + (bag.tab === "make" ? "on" : "") + "'>🛠 make</button><button data-tab='build' class='" + (bag.tab === "build" ? "on" : "") + "'>🏕 build</button>" + (SB.Body ? "<button data-tab='you' class='" + (bag.tab === "you" ? "on" : "") + "'>🐾 you</button>" : "") + (SB.Home && c.tier >= 2 ? "<button data-tab='home' class='" + (bag.tab === "home" ? "on" : "") + "'>🏠 home</button>" : "") + (SB.Loot && (bag.tab === "trade" || SB.Loot.partner(s.game, c)) ? "<button data-tab='trade' class='" + (bag.tab === "trade" ? "on" : "") + "'>" + SB.Loot.moneyIcon(s.game) + " trade</button>" : "") + (function () {
      if (!SB.Ext) return "</div>";
      var L = SB.Ext.layout(s.game, c, bag.tab), lab = function (t) { return typeof t.label === "function" ? t.label(s.game, c) : t.label; };
      var out = L.top.map(function (e) { return e.group ? "<button data-tab='" + e.first + "' data-grp='" + e.group.id + "' class='" + (e.on ? "on" : "") + "'>" + e.group.label + "</button>" : "<button data-tab='" + e.id + "' class='" + (bag.tab === e.id ? "on" : "") + "'>" + lab(e) + "</button>"; }).join("") + "</div>";
      if (L.sub.length > 1) out += "<div class='tabs sub'>" + L.sub.map(function (t) { return "<button data-tab='" + t.id + "' class='" + (bag.tab === t.id ? "on" : "") + "'>" + lab(t) + "</button>"; }).join("") + "</div>";
      return out;
    })();
    var xt = SB.Ext ? SB.Ext.tabById(bag.tab) : null;
    html += xt ? xt.html(s.game, c, icon) : bag.tab === "build" ? buildHtml() : bag.tab === "trade" && SB.Loot ? SB.Loot.html(s.game, c, icon) : bag.tab === "home" && SB.Home ? SB.Home.html(s.game, c, icon) : bag.tab === "you" && SB.Body ? youHtml() : makeHtml();
    html += "<div style='display:flex;justify-content:flex-end;margin-top:10px'><button class='btn' data-close>close " + (hud.phone ? "" : "(Tab)") + "</button></div></div></div>";
    // 4.53: a redraw of the same tab keeps where you had scrolled to. Every button redraws the bag by writing it afresh, which
    // put the page back at the top: after a shell game in the book the next click landed on a different switch
    var keepScroll = bag.drawn === bag.tab && !bag.toTop ? [".win", ".side", ".rlist"].map(function (q) { var e = bag.el.querySelector(q); return e ? e.scrollTop : 0; }) : null;
    bag.drawn = bag.tab; bag.toTop = false;
    bag.el.innerHTML = html;
    wireBag();
    if (keepScroll) [".win", ".side", ".rlist"].forEach(function (q, i) { var e = bag.el.querySelector(q); if (e && keepScroll[i]) e.scrollTop = keepScroll[i]; });
  }
  HUD.bagToTop = function () { if (bag) bag.toTop = true; }; // the next redraw starts at the top (a tab's own page changed)
  function detailHtml(sl, i) {
    var def = K[sl.k] || {}, s = S(), btns = [];
    if (i >= Sv().hotN(s.c) && Sv().hotN(s.c)) btns.push("<button class='btn' data-d='hold'>hold it</button>");
    if (Sv().edible(sl.k)) btns.push("<button class='btn' data-d='eat'>eat</button>");
    if (sl.k !== "plans") btns.push("<button class='btn' data-d='craft'>craft with</button>");
    if (sl.n > 1) btns.push("<button class='btn' data-d='split'>split</button>");
    if (sl.k !== "plans") btns.push("<button class='btn' data-d='drop'>drop</button>");
    var desc = sl.k === "plans" ? "every building you or your tribe knows. pick one to place its ghost" : def.desc || "";
    if (def.tool) desc = toolTip(sl.k) + (sl.w != null ? " · " + Math.max(0, Math.round(sl.w)) + " of " + Sv().uses(sl.k) + " uses left" : "") + (desc ? ". " + desc : "");
    return "<div class='detail'><b>" + icon(sl.k, 20) + " " + esc(kl(sl.k)) + (sl.n > 1 ? " ×" + sl.n : "") + "</b><div>" + esc(desc) + "</div><div class='row'>" + btns.join("") + "</div></div>";
  }
  function makeHtml() {
    var s = S(), c = s.c, h = "";
    if (c.tier < 2) {
      // the way to hands, drawn (K-0021: "make it a visual legs-to-hands path"): blob → critter → tool-user,
      // where this one is, and bars for the practice its kids will inherit
      var FH = SB.FirstHour, steps = [0, 1, 2].map(function (t) {
        var T = SB.TIERS[t], cls = t < c.tier ? "done" : t === c.tier ? "here" : "next";
        return "<div class='mpstep " + cls + "'><span class='mpi'>" + T.icon + "</span><span>" + esc(T.name) + "</span>" + (t === c.tier ? "<small>you</small>" : t === 2 ? "<small>hands!</small>" : "") + "</div>";
      });
      var h0 = "<div class='mpath'>" + steps.join("<span class='mparr'>→</span>") + "</div>";
      var bars = (c.tier === 0 ? ["limbs", "arms"] : ["arms"]).map(function (g) {
        var ep = FH && FH.echoProgress ? FH.echoProgress(c, g) : null;
        if (!ep) return "";
        var how = g === "limbs" ? "walk about: every walk counts" : "carry things in your mouth, tug leaves, line the nest";
        return "<div class='mpbar'><div class='row'><b>" + ep.info.icon + " " + esc(ep.info.word) + "</b><span class='sp'></span><span class='mono'>" + ep.n + "/" + ep.of + "</span></div>" +
          "<div class='tb'><i style='width:" + Math.round(ep.frac * 100) + "%;background:" + ep.info.col + "'></i></div><small>" + how + "</small></div>";
      }).join("");
      return "<div class='lbl'>the way to hands</div>" + h0 + bars +
        "<p class='help'>a " + esc(SB.TIERS[c.tier].name) + " can't make things yet. what " + esc(c.name) + " practises echoes into its kids, and kids that lean far enough are born the next step up.</p>";
    }
    // the crafting grid: put things together and see what happens
    var rc = bag.grid.length ? Sv().match(bag.grid) : null;
    h += "<div class='lbl'>put things together</div><div class='cgrid'><div class='slots'>";
    for (var i = 0; i < 4; i++) {
      var k = bag.grid[i];
      h += "<div class='slot cg' data-g='" + i + "'>" + (k ? icon(k, 32) : "") + "</div>";
    }
    h += "</div><span class='arrow'>→</span><div class='slot'>" + (rc && rc.out && (SB.Ideas.known(c, rc.id) || rc.id === "lashing") ? icon(rc.out, 32) : rc ? "<b style='font-size:22px'>?</b>" : "") + "</div>";
    h += "<button class='btn go' data-combine " + (bag.grid.length ? "" : "disabled") + ">combine</button></div>";
    if (!bag.grid.length) h += "<div class='help' style='margin:-4px 0 8px'>" + (hud.phone ? "tap a slot, then tap here" : "shift-click (or drag) things from your bag into these slots") + "</div>";
    // recipes: the ones you know, and riddles for the ones you're close to
    var list = Sv().recipes(c, s.game);
    h += "<div class='lbl'>recipes</div><div class='rlist'>";
    if (!list.length) h += "<div class='rc'><div class='t'>nothing yet. pick things up and try putting them together</div></div>";
    var riddles = 0;
    list.filter(function (r) { return r.known || riddles++ < 4; }).slice(0, 14).forEach(function (r) {
      var rc2 = r.rc;
      if (r.known) {
        var need = [];
        for (var k2 in rc2.in) { var have = Math.min(rc2.in[k2], r.have[k2] || 0); need.push("<span class='" + (have >= rc2.in[k2] ? "ok" : "no") + "'>" + icon(k2, 16) + " " + have + "/" + rc2.in[k2] + "</span>"); }
        if (rc2.tool) need.push("<span class='" + (r.have["tool:" + rc2.tool] ? "ok" : "no") + "'>" + icon(rc2.tool, 16) + " tool</span>");
        if (r.station) need.push("<span class='no'>by a " + esc(r.station) + "</span>");
        h += "<div class='rc'>" + (rc2.out ? icon(rc2.out, 32) : "<span class='big'>" + (rc2.icon || "🔥") + "</span>") + "<div class='t'>" + esc(rc2.out ? K[rc2.out].label : rc2.name) + "<div class='need'>" + need.join("") + "</div></div><button class='btn go' data-make='" + r.id + "' " + (r.ok ? "" : "disabled") + ">make</button></div>";
      } else {
        h += "<div class='rc q'><span class='big'>???</span><div class='t'>" + esc(r.hint || r.riddle) + (r.hint ? "<small>" + esc(r.lack.length ? r.riddle : "you have what it takes: try it") + "</small>" : "") + "</div></div>";
      }
    });
    h += "</div>";
    return h;
  }
  // the paw journal: how your body is doing, what it's getting good at, and what it has done
  function youHtml() {
    var s = S(), c = s.c, B = SB.Body, b = B.of(c), st = B.status(c, s.game), h = "<div class='you'>";
    h += "<div class='lbl'>" + esc(c.name) + "'s body</div>";
    if (!st.length) h += "<div class='st good'><b>🙂 fine</b><span>fed, dry and in one piece. keep it that way: drink, sleep under a roof, cook your food.</span></div>";
    st.forEach(function (x) { h += "<div class='st " + (x.bad ? "bad" : "good") + "'><b>" + x.e + " " + x.label + "</b><span>" + esc(x.tip) + "</span></div>"; });
    h += "<div class='sep'></div><div class='lbl'>skills · they grow as you do things, and " + esc(c.name) + " keeps them</div>";
    B.SKILLS.forEach(function (k) {
      var lv = B.level(c, k.id), p = B.progress(c, k.id);
      h += "<div class='sk" + (lv || p ? "" : " zero") + "' title='" + esc(k.perk) + (lv ? " (+" + Math.round(lv * B.STEP * 100) + "%)" : "") + "'><span>" + k.emoji + "</span><span>" + k.label + "</span><span class='bar'><b style='width:" + Math.round(p * 100) + "%'></b></span><em>" + (lv >= B.MAX ? "max" : "lv " + lv) + "</em></div>";
    });
    var T = [["felled", "🌳", "trees felled"], ["mined", "🪨", "rocks broken"], ["made", "🛠", "things made"], ["cooked", "🍖", "meals cooked"], ["fish", "🐟", "fish caught"], ["hunted", "🏹", "hunts"], ["grumps", "👹", "grumps chased off"], ["nights", "🌙", "safe nights"], ["cosy", "☀️", "cosy mornings"], ["drinks", "💧", "drinks"]];
    var tl = T.filter(function (t) { return b.n[t[0]]; }).map(function (t) { return "<span title='" + t[2] + "'>" + t[1] + " " + t[2] + ": " + b.n[t[0]] + "</span>"; });
    if (tl.length) h += "<div class='sep'></div><div class='lbl'>so far</div><div class='tally'>" + tl.join("") + "</div>";
    h += "<div class='help'>hover a skill to see what it gives. each level is worth 5%.</div>";
    if (SB.Wilds) h += SB.Wilds.youHtml(s.game, c);
    h += "</div>";
    return h;
  }
  function buildHtml() {
    var s = S(), c = s.c, list = P().buildable(), h = "";
    if (c.tier < 2) return "<p>building takes hands: a tool-user and up.</p>";
    if (!list.length) return "<p>nobody in the tribe knows how to build anything yet. a campfire comes from fire; fire comes from rubbing sticks on dry leaves (try it in the make tab).</p>";
    h += "<div class='lbl'>pick one, then place its ghost in the world</div><div class='rlist'>";
    list.forEach(function (b) {
      var def = SK[b.kind], need = [];
      for (var k in b.cost) { var have = Sv().count(c, k); if (k === "stick") have += Sv().count(c, "log", true) * 2 + Sv().count(c, "plank", true); need.push("<span class='" + (have >= b.cost[k] ? "ok" : "no") + "'>" + icon(k, 16) + " " + Math.min(have, b.cost[k]) + "/" + b.cost[k] + "</span>"); }
      h += "<div class='rc'><span class='big'>" + def.emoji + "</span><div class='t'>" + esc(def.label) + (b.known ? "" : b.tribe ? "<small>you've watched the others build these</small>" : "<small>a new idea… worth a try</small>") + "<div class='need'>" + need.join("") + "</div></div><button class='btn go' data-build='" + b.kind + "' " + (b.can ? "" : "disabled") + ">plan</button></div>";
    });
    h += "</div><div class='help'>you don't need everything to start: place the site, then bring it what it asks for.</div>";
    return h;
  }
  // 4.44: one press, one act, on every tab of the bag. the bag is drawn fresh each time and then wired by several
  // modules in a row (wireBag below). when two of them reach the same button with the same handler, the second is
  // dropped. HUD.dupes counts what was dropped, by the button's data- name, so the module at fault can be found
  HUD.dupes = {};
  HUD.onceEach = function (root) {
    Array.prototype.forEach.call(root.querySelectorAll("*"), function (el) {
      if (el._once) return;
      var add = el.addEventListener, seen = {};
      el._once = 1;
      el.addEventListener = function (type, fn, opt) {
        var key = type + ":" + String(fn);
        if (seen[key]) {
          var dn = el.getAttributeNames ? el.getAttributeNames().filter(function (a) { return a.slice(0, 5) === "data-"; })[0] : "", nm = dn || el.className || el.tagName || "?";
          HUD.dupes[nm] = (HUD.dupes[nm] || 0) + 1;
          return;
        }
        seen[key] = 1;
        return add.call(el, type, fn, opt);
      };
    });
  };
  function wireBag() {
    var root = bag.el, s = S(), c = s.c;
    HUD.onceEach(root);
    root.querySelectorAll("[data-tab]").forEach(function (b) { b.addEventListener("click", function () { bag.tab = b.getAttribute("data-tab"); drawBag(); }); });
    // 4.33: twelve tabs in words filled four rows. The one you are on keeps its name; the rest are their icon (the name is the tooltip)
    root.querySelectorAll(".tabs:not(.sub) button[data-tab]").forEach(function (b) { var tx = (b.textContent || "").trim(), sp = tx.indexOf(" "); if (sp > 0) { b.title = tx.slice(sp + 1); if (!b.classList.contains("on")) { b.textContent = tx.slice(0, sp); b.classList.add("ico"); } } });
    Array.prototype.forEach.call(root.querySelectorAll("[data-close]"), function (cl) { cl.addEventListener("click", closeBag); });
    if (SB.Wilds) SB.Wilds.wire(root, s.game, drawBag);
    if (SB.Home) SB.Home.wire(root, s.game, c, drawBag, HUD.say);
    if (SB.Loot) SB.Loot.wire(root, s.game, c, drawBag, HUD.say);
    var xw = SB.Ext ? SB.Ext.tabById(bag.tab) : null; if (xw && xw.wire) xw.wire(root, s.game, c, drawBag, HUD.say);
    root.querySelectorAll("[data-make]").forEach(function (b) { b.addEventListener("click", function () { P().craft(b.getAttribute("data-make")); drawBag(); }); });
    root.querySelectorAll("[data-build]").forEach(function (b) { b.addEventListener("click", function () { P().startBuild(b.getAttribute("data-build")); }); });
    var cb = root.querySelector("[data-combine]");
    if (cb) cb.addEventListener("click", function () { var r = P().combine(bag.grid.slice()); if (r && r.ok) bag.grid = []; if (bag) drawBag(); });
    root.querySelectorAll(".cg").forEach(function (g) {
      g.addEventListener("click", function () {
        var gi = +g.getAttribute("data-g");
        if (bag.pick >= 0) { addToGrid(bag.pick); bag.pick = -1; }
        else if (bag.grid[gi]) bag.grid.splice(gi, 1);
        drawBag();
      });
    });
    root.querySelectorAll("[data-d]").forEach(function (b) {
      b.addEventListener("click", function () {
        var a = b.getAttribute("data-d"), i = bag.detail, v = Sv().inv(c), sl = v.s[i];
        if (!sl) return;
        if (a === "hold") { var hn = Sv().hotN(c), to = v.sel; for (var j = 0; j < hn; j++) if (!v.s[j]) { to = j; break; } Sv().move(c, i, to); Sv().select(c, to); bag.detail = to; P().select(to); }
        else if (a === "eat") { var k = sl.k; Sv().removeAt(c, i, 1); var r = Sv().eat(c, s.game, k, null); if (r && r.msg) HUD.say(r.msg); }
        else if (a === "craft") addToGrid(i);
        else if (a === "split") Sv().splitStack(c, i);
        else if (a === "drop") { var o = Sv().removeAt(c, i, null), it = Sv().spawn(s.game, o.k, o.n, c.x - Math.sin(s.yaw) * 0.9, c.z - Math.cos(s.yaw) * 0.9, { w: o.w }); if (it) it.data.noPick = s.game.time + 3; bag.detail = -1; }
        drawBag();
      });
    });
    // slots: tap/click to pick up and put down, drag (mouse or finger) to move, long-press for details
    root.querySelectorAll(".slot[data-i]").forEach(function (d) {
      var i = +d.getAttribute("data-i"), press = null;
      d.addEventListener("pointerdown", function (e) {
        e.preventDefault();
        press = { x: e.clientX, y: e.clientY, t: Date.now(), moved: false, id: e.pointerId };
        press.lp = setTimeout(function () { if (press && !press.moved) { press.long = true; bag.detail = i; bag.pick = -1; drawBag(); } }, 480);
        if (e.button === 2) { clearTimeout(press.lp); press = null; Sv().splitStack(c, i); drawBag(); return; }
        try { d.setPointerCapture(e.pointerId); } catch (er) {}
      });
      d.addEventListener("pointermove", function (e) {
        if (!press || e.pointerId !== press.id) return;
        if (!press.moved && Math.hypot(e.clientX - press.x, e.clientY - press.y) > 8) {
          press.moved = true; clearTimeout(press.lp);
          if (!Sv().inv(c).s[i]) { press = null; return; }
          press.ghost = el("div", "slot", icon(Sv().inv(c).s[i].k, 32)); press.ghost.style.cssText = "position:fixed;pointer-events:none;z-index:9;opacity:.85";
          hud.root.appendChild(press.ghost);
        }
        if (press.ghost) { press.ghost.style.left = (e.clientX - 24) + "px"; press.ghost.style.top = (e.clientY - 24) + "px"; }
      });
      d.addEventListener("pointerup", function (e) {
        if (!press) return;
        clearTimeout(press.lp);
        var p = press; press = null;
        if (p.ghost) {
          p.ghost.remove();
          var under = document.elementFromPoint(e.clientX, e.clientY), tgt = under && under.closest ? under.closest(".slot[data-i], .cg") : null;
          if (tgt && tgt.classList.contains("cg")) addToGrid(i);
          else if (tgt) { var to = +tgt.getAttribute("data-i"); Sv().move(c, i, to); if (to < Sv().hotN(c) && i === Sv().inv(c).sel) Sv().select(c, to); }
          drawBag(); return;
        }
        if (p.long) return;
        if (e.shiftKey) { addToGrid(i); drawBag(); return; }
        tapSlot(i);
      });
      d.addEventListener("pointercancel", function () { if (press) { clearTimeout(press.lp); if (press.ghost) press.ghost.remove(); press = null; } });
    });
  }
  function tapSlot(i) {
    var c = S().c, v = Sv().inv(c);
    if (bag.pick >= 0) {
      if (bag.pick !== i) Sv().move(c, bag.pick, i);
      bag.pick = -1; bag.detail = -1;
    } else if (v.s[i]) { bag.pick = i; bag.detail = i; if (i < Sv().hotN(c)) P().select(i); }
    else if (i < Sv().hotN(c)) P().select(i);
    drawBag();
  }
  function addToGrid(i) {
    var c = S().c, sl = Sv().inv(c).s[i];
    if (!sl || sl.k === "plans" || bag.grid.length >= 4) return;
    if (inGrid(sl.k) >= Sv().count(c, sl.k, true)) { HUD.say("you've only got " + Sv().count(c, sl.k, true)); return; }
    bag.grid.push(sl.k);
    if (bag.tab !== "make") bag.tab = "make";
  }
  HUD._bag = function () { return bag; };
  HUD.redrawBag = function () { if (bag) drawBag(); };

  /* ---------------- per-frame ---------------- */
  HUD.frame = function (dt) {
    if (!hud) return;
    var s = S(); if (!s) return;
    hud.t += dt;
    if (s.mdx || s.mdy) { P().look2(s.mdx, s.mdy); s.mdx = s.mdy = 0; }
    keyLook(dt); readKeys();
    if (hud.hurtT > 0 && (hud.hurtT -= dt) <= 0) { hud.rows.heart.el.classList.remove("flash"); hud.edge.classList.remove("hit"); }
    paws(dt, s);
    questMarker();
    if ((hud.upT = (hud.upT || 0) - dt) <= 0) { hud.upT = 0.1; update(false); }
  };
  var DIRS = [["N", 0], ["NE", 45], ["E", 90], ["SE", 135], ["S", 180], ["SW", 225], ["W", 270], ["NW", 315]];
  function vrow(name, v, iconName, low) {
    var r = hud.rows[name], halves = Math.round(SB.clamp(v, 0, 1) * 20), key = halves + iconName + (low ? "L" : "");
    if (r.key === key) return;
    var prev = r.halves;
    r.key = key; r.halves = halves;
    var ch = r.el.children;
    for (var i = 0; i < 10; i++) {
      var mode = halves >= i * 2 + 2 ? 2 : halves === i * 2 + 1 ? 1 : 0;
      ch[i].style.backgroundImage = "url(" + vicon(iconName, mode) + ")";
      ch[i].className = mode === 1 ? "h" : "";
    }
    r.el.classList.toggle("low", !!low);
    r.el.classList.toggle("full", halves >= 20); // 4.56: small rows fade out while full
    if (ch[10]) ch[10].textContent = Math.round(SB.clamp(v, 0, 1) * 100) + "%";
    if (prev != null && halves > prev + 1) { r.el.classList.remove("pulse"); void r.el.offsetWidth; r.el.classList.add("pulse"); }
    if (prev != null && halves < prev && (name === "food" || name === "heart")) { r.el.classList.add("drop"); clearTimeout(r.dropT); r.dropT = setTimeout(function () { r.el.classList.remove("drop"); }, 260); } // you see it go down
  }
  function update(force) {
    var s = S(), c = s.c, game = s.game, w = game.world, ch = c.chem;
    if (hud.root && hud.nightOn !== !!w.night) { hud.nightOn = !!w.night; hud.root.classList.toggle("night", hud.nightOn); } // 4.56: the cozy skin's dusk panels
    // vitals: hearts and drumsticks like every survival game, flames that turn to snowflakes in the cold, pep
    vrow("heart", ch.health, "heart", ch.health < 0.25);
    vrow("food", 1 - ch.hunger, "food", ch.hunger > 0.78);
    var cold = ch.cold || 0, hot = ch.hot || 0, warm = 1 - Math.max(cold, hot);
    vrow("warm", warm, cold > 0.35 ? "cold" : "warm", warm < 0.3);
    vrow("pep", s.stam, "pep", s.stam < 0.2);
    if (SB.Body) {
      var bd = SB.Body.of(c), sts = SB.Body.status(c, game).concat(SB.Wilds ? SB.Wilds.chips(game, c, s) : []);
      if (SB.Loot && SB.Loot.hp(c)) sts.push({ k: "hp", e: "💗", label: "+" + SB.Loot.hp(c), tip: "a bigger heart: every hurt costs less" });
      if (SB.Ext) SB.Ext.vitals(game, c).forEach(function (v, vi) { sts.push({ k: "x" + vi, e: v.icon || "", label: v.text, bad: !!v.bad, tip: v.tip || "" }); });
      var sk = sts.map(function (x) { return x.k + x.label; }).join("|");
      vrow("water", 1 - bd.thirst, "water", bd.thirst > 0.72);
      if (sk !== hud.statKey) { hud.statKey = sk; hud.stat.innerHTML = sts.filter(function (x) { return x.k !== "thirst"; }).map(function (x) { return "<span class='" + (x.bad ? "bad" : "good") + "' title='" + esc(x.tip) + "'>" + x.e + "<i> " + x.label + "</i></span>"; }).join(""); hud.stat.classList.remove("many"); var sw = 0, sk2 = hud.stat.children; for (var si = 0; si < sk2.length; si++) sw += sk2[si].offsetWidth + 4; if (hud.stat.clientWidth > 0 && sw - 4 > hud.stat.clientWidth) hud.stat.classList.add("many"); } // 4.40: the chips take the width of the meters above them and no more (their words pushed the food row off a phone); when they do not fit they show as icons only
    } else hud.rows.water.el.style.display = "none";
    // the screen edge: red when hurt or hunted, blue when freezing
    var g = null, gd = 12;
    game.creatures.forEach(function (o) { if (o.alive && o.species === "grump") { var d = SB.dist(o.x, o.z, c.x, c.z); if (d < gd) { gd = d; g = o; } } });
    hud.edge.classList.toggle("red", ch.health < 0.3 || (!!g && gd < 7));
    hud.edge.classList.toggle("blue", cold > 0.45 && ch.health >= 0.3);
    if (g && !s.grumpWarned) { s.grumpWarned = true; if (!s.firstNight && !g.boss && !s.nightChase) HUD.say(hud.phone ? "👺 a grump! hit it with a weapon, run, or get near a fire" : "👺 a grump! left click it with a weapon, run (shift), or get near a fire"); } // 4.32: not on the first night (only light works there), not for a captain or a night chase (they have their own banner)
    if (!g) s.grumpWarned = false;
    if (w.night && !s.nightWarned) { s.nightWarned = true; if (!s.firstNight) HUD.say("🌙 night. grumps come out: find a fire or a roof"); }
    if (!w.night) s.nightWarned = false;
    if (ch.hunger > 0.75 && !s.hungryWarned) { s.hungryWarned = true; if (!s.firstNight) HUD.say("🍗 so hungry… hold food and right click to eat"); }
    if (ch.hunger > 0.78 && (s.lowT = (s.lowT || 0) - 0.1) <= 0) { s.lowT = 6; if (SB.Audio && SB.Audio.play) SB.Audio.play("sick", { vol: 0.7 }); } // a tummy rumble every few seconds while it's nearly empty
    if (ch.hunger < 0.6) s.hungryWarned = false;
    if (cold > 0.5 && !s.coldWarned) { s.coldWarned = true; HUD.say("❄ freezing! get to a fire or under a roof"); }
    if (cold < 0.3) s.coldWarned = false;
    hotbar(force);
    who(c, s);
    hud.root.classList.toggle("fn", !!s.firstNight);
    clockCompass(c, s, w, game);
    target(s);
    if (hud.lockhint) hud.lockhint.style.display = locked() || hud.phone || bag || hud.looked ? "none" : "";
    HUD.quest();
  }
  function hotbar(force) {
    var s = S(), c = s.c, v = Sv().inv(c), hn = Sv().hotN(c), key = JSON.stringify(v.s.slice(0, hn)) + v.sel + (itemIdx ? 1 : 0);
    if (!force && hud.hotKey === key) return;
    hud.hotKey = key;
    var h = "";
    if (!hn) h = "<div class='slot dim' title='a blob has no hands'>" + icon("paws", 32) + "</div>";
    for (var i = 0; i < hn; i++) h += slotHtml(v.s[i], i, hn);
    hud.hot.innerHTML = h;
    hud.hot.querySelectorAll(".slot[data-i]").forEach(function (d) {
      var i2 = +d.getAttribute("data-i"), lp = null;
      d.addEventListener("pointerdown", function (e) {
        e.preventDefault(); e.stopPropagation();
        P().select(i2);
        lp = setTimeout(function () { HUD.openBag(); if (bag) { bag.detail = i2; drawBag(); } }, 520);
      });
      d.addEventListener("pointerup", function () { clearTimeout(lp); });
      d.addEventListener("pointercancel", function () { clearTimeout(lp); });
    });
    if (bag) drawBag();
    var sl = Sv().held(c);
    hud.item.innerHTML = sl ? icon(sl.k, 56) : "";
  }
  function who(c, s) {
    var tier = SB.TIERS[c.tier];
    var face = (SB.Chem.MOOD_EMOJI || {})[SB.Chem.mood(c.chem)] || "🙂";
    var wkey = c.name + tier.name + c.stage + !!c.asleep + s.lessons + face;
    if (hud.whoKey === wkey) return;
    hud.whoKey = wkey;
    var pic = portrait(c);
    hud.who.innerHTML = "<div class='face' title='" + face + "' style='background:" + hud.col + "'>" + (pic ? "" : face) + "</div><div><div class='nm'>" + esc(c.name) + "</div><div class='tr' style='color:" + tier.color + "'>" + tier.icon + " " + tier.name + "</div><small>" + (SB.Creature.stageName ? SB.Creature.stageName(c) : SB.STAGES[c.stage].name) + (c.asleep ? " · asleep, move to wake" : "") + "</small>" + (s.lessons ? "<span class='learn'>🧠 " + s.lessons + " learned from you</span>" : "") + "</div>";
    var fbox = pic && hud.who.querySelector(".face"); if (fbox) fbox.appendChild(pic);
  }
  function portrait(c) {
    if (!SB.Pixel || !SB.Pixel.paint) return null;
    try {
      var sh = SB.Pixel.paint(c), fr = sh.frames[c.asleep ? SB.Pixel.FR.sleep : SB.Pixel.FR.idle0], hd = sh.head || { x: 16, y: 14, r: 5 };
      var n = 18, x0 = Math.max(0, Math.min(32 - n, Math.round(hd.x - n / 2))), y0 = Math.max(0, Math.min(32 - n, Math.round(hd.y - n / 2 + 1)));
      var cv = document.createElement("canvas"); cv.width = cv.height = n;
      var x = cv.getContext("2d"), img = x.createImageData(n, n);
      for (var y = 0; y < n; y++) img.data.set(fr.d.subarray(((y0 + y) * 32 + x0) * 4, ((y0 + y) * 32 + x0 + n) * 4), y * n * 4);
      x.putImageData(img, 0, 0);
      cv.style.cssText = "width:36px;height:36px;image-rendering:pixelated";
      return cv;
    } catch (e) { return null; }
  }
  function clockCompass(c, s, w, game) {
    var tday = (w.time / SB.DAY_LENGTH) % 1, ck = SB.World.clock ? SB.World.clock(w) : null, hh = ck ? ck.hour : Math.floor(tday * 24), mm = ck ? Math.floor(ck.min / 10) * 10 : Math.floor((tday * 24 - hh) * 6) * 10; // ten-minute steps: a calmer clock. 4.56: the same clock as the sky view (QA round 2: they disagreed)
    var part = w.night ? "night 🌙" : tday < 0.27 ? "dawn 🌅" : tday < 0.45 ? "morning ☀️" : tday < 0.58 ? "midday ☀️" : tday < 0.74 ? "afternoon 🌤" : "dusk 🌇";
    var wx = w.weather.rain > 0.3 ? (w.weather.snow || SB.World.tempAt(w, c.x, c.z) < 0.25 ? " · snowing ❄️" : " · raining 🌧") : w.weather.wind > 0.7 ? " · windy 💨" : "";
    var pf = SB.Render && SB.Render.perf, ct = ("0" + hh).slice(-2) + ":" + ("0" + mm).slice(-2) + " · " + part + wx + (pf && pf.show && pf.ft ? " · " + Math.round(1000 / pf.ft) + " fps" : "");
    var fnl = s.firstNight && SB.FirstNight && SB.FirstNight.state ? SB.FirstNight.state(game) : null; // 4.32: the night's countdown, in the body too (it was only in the sky)
    if (fnl && (fnl.s === "sticks" || fnl.s === "dusk") && !fnl.lit) { var left = Math.max(0, Math.ceil(SB.FirstNight.left(game) / Math.max(0.1, (game.speed || 1) * (SB.Game.pace ? SB.Game.pace(game) : 1)))); ct = "🌙 night in " + Math.floor(left / 60) + ":" + (left % 60 < 10 ? "0" : "") + left % 60; }
    if (hud.clock.textContent !== ct) hud.clock.textContent = ct;
    var head = ((-s.yaw * 180 / Math.PI) % 360 + 360) % 360, wpx = hud.compass.clientWidth || 300, span = 120, html = "";
    DIRS.forEach(function (d) {
      var off = ((d[1] - head + 540) % 360) - 180;
      if (Math.abs(off) < span / 2) html += "<span class='" + (d[0].length === 1 ? "c" : "") + "' style='left:" + (50 + off / span * 100) + "%'>" + d[0] + "</span>";
    });
    function mark(x, z, txt) {
      var a = Math.atan2(x - c.x, -(z - c.z)) * 180 / Math.PI, o = ((a - head + 540) % 360) - 180;
      if (Math.abs(o) < span / 2) html += "<span class='q' style='left:" + (50 + o / span * 100) + "%'>" + txt + "</span>";
    }
    var home = SB.Society ? SB.Society.home(game, c.tribe) : w.T.spawn;
    if (home && SB.dist(home.x, home.z, c.x, c.z) > 3) mark(home.x, home.z, "🏠");
    if (s.sniff) mark(s.sniff.x, s.sniff.z, "👃");
    else if (s.night) mark(s.night.x, s.night.z, "🌙");
    else if (s.quest && s.quest.target) mark(s.quest.target.x, s.quest.target.z, "◆");
    hud.compass.innerHTML = "<div class='ticks' style='background-position:" + (-head / span * wpx).toFixed(1) + "px 0'></div><div class='mark'></div>" + html;
  }
  function kc(which) {
    if (hud.phone) return "";
    return which === "use" ? "<kbd class='g'>LMB</kbd>" : which === "place" ? "<kbd class='m'>RMB</kbd>" : which === "pick" ? "<kbd>F</kbd>" : "<kbd>E</kbd>";
  }
  function target(s) {
    var o = s.opts || {}, t = s.target, r = o.r, lines = [];
    ["use", "place", "pick"].forEach(function (k) {
      var op = o[k];
      if (!op) return;
      if (lines.some(function (l) { return l.label === op.label; })) return;
      lines.push({ k: k, label: op.label, locked: op.locked });
    });
    if (s.ghost) lines.push({ k: "r", label: "turn it", raw: "<kbd>R</kbd>" });
    // 4.40: on a touch screen the buttons already say all of this, so the list by the crosshair is left out (one text box fewer); the hint stays
    var html = hud.phone ? "" : lines.map(function (l) { return "<div class='" + (l.locked ? "lk" : "") + "'>" + (l.raw || (l.locked ? (hud.phone ? "" : "🔒 ") : kc(l.k))) + esc(l.label) + "</div>"; }).join("");
    if (o.hint) html += "<div class='lk'>" + esc(o.hint) + "</div>";
    if (hud.promptKey !== html) { hud.promptKey = html; hud.prompt.innerHTML = html; }
    var tn = s.ghost ? SK[s.ghost.kind].label + " (ghost)" : r ? P().label(r) : "", extra = "";
    if (r && r.type === "item" && Sv().pileN(r.ref) > 1) extra = "×" + Sv().pileN(r.ref);
    if (r && r.type === "node" && r.ref.left != null && Sv().rockOf(r.ref)) extra = r.ref.left + " left";
    if (r && r.type === "node" && r.ref.hp != null && Sv().isTree(r.ref) && r.ref.state === "ok") extra = Math.max(0, Math.ceil(r.ref.hp)) + "/" + Sv().treeHP(r.ref);
    var tk = tn + extra;
    if (hud.tnKey !== tk) { hud.tnKey = tk; hud.tname.innerHTML = esc(tn) + (extra ? "<small>" + esc(extra) + "</small>" : ""); }
    hud.cross.classList.toggle("on", !!t || !!s.ghost);
    hud.cross.classList.toggle("no", !!(s.ghost && !s.ghost.ok));
    // the busy bar (pulling a vine)
    if (s.busy) { hud.busy.classList.add("on"); hud.busy.firstChild.style.width = Math.round(Math.min(1, s.busy.t / s.busy.dur) * 100) + "%"; } else hud.busy.classList.remove("on");
    // a building site: what it still needs, against what you carry
    var nh = "";
    if (r && r.type === "struct" && !r.ref.done) {
      var need = Sv().needs(r.ref), cost = SK[r.ref.kind].cost || {};
      nh = "<h4>" + esc(SK[r.ref.kind].label) + " site</h4>";
      for (var k in cost) {
        var left = r.ref.need[k] || 0, have = Sv().count(s.c, k);
        nh += "<div class='" + (left <= 0 ? "ok" : "no") + "'>" + icon(k, 18) + (left <= 0 ? "✓ " + esc(plural(k, cost[k])) : esc(left + " more " + plural(k, left)) + (have ? " · you have " + have : "")) + "</div>";
      }
      if (!need.length) nh += "<div class='ok'>ready: " + (hud.phone ? "hold use" : "hold left click") + " to build</div>";
    }
    if (hud.needsKey !== nh) { hud.needsKey = nh; hud.needs.innerHTML = nh; }
    // phone buttons say what they'll do
    if (hud.phone) {
      var ctx = o.ctx, pl = o.place && !o.place.locked ? short(o.place.label) : null, said = !!(pl && ((ctx && pl === short(ctx.label)) || (o.use && !o.use.locked && pl === short(o.use.label)))); // 4.40: the big button or "use" already says it, so "place" does not say it again
      setBtn(hud.bAct, ctx ? ctx.label : "…", !ctx);
      setBtn(hud.bUse, o.use && !o.use.locked ? short(o.use.label) : "use", !o.use || o.use.locked);
      setBtn(hud.bPlace, o.place && !o.place.locked && !said ? short(o.place.label) : "place", !o.place || o.place.locked || said);
      if (hud.bTurn) { var gh = !!(P().state() && P().state().ghost), gp = !gh && P().goalPoint(); hud.bTurn.classList.toggle("off", !gh && !gp); var bt = gh || !gp ? "↻<br>turn" : "🧭<br>face goal"; if (hud.bTurn._h !== bt) { hud.bTurn._h = bt; hud.bTurn.innerHTML = bt; } }
    }
  }
  // a label for a 58 px button: drop "the", "a" and "some" first, then keep the verb and the thing (4.13: it used to
  // keep the first two words, so "shake the berry bush" read "shake the")
  function short(l) {
    l = String(l).replace(/\s*\([^)]*\)\s*$/, ""); // 4.56 (QA round 5): "give Bo your berry (a gift)" came out as "give gift)"
    if (l.length <= 16) return l;
    var w = l.split(" ").filter(function (x) { return x !== "the" && x !== "a" && x !== "an" && x !== "some"; }), s = w.join(" ");
    return s.length <= 18 || w.length < 3 ? s : w[0] + " " + w[w.length - 1];
  }
  function setBtn(b, txt, off) { if (!b) return; if (b._t !== txt) { b._t = txt; b.textContent = txt; b._at = performance.now(); } b.classList.toggle("off", !!off); }
  function paws(dt, s) {
    var b = s.bobK || 0, sw = Math.sin(s.bob * Math.PI), sw2 = s.swing || 0, busy = s.busy || s.work ? Math.abs(Math.sin(hud.t * 9)) : 0;
    var rot = -sw2 * 55 - busy * 25, dy = sw * 7 * b + sw2 * -20;
    hud.paw.style.transform = "translateY(" + dy.toFixed(1) + "px) rotate(" + (-12 + rot * 0.4).toFixed(1) + "deg)";
    hud.item.style.transform = "translateY(" + dy.toFixed(1) + "px) rotate(" + rot.toFixed(1) + "deg)";
    hud.paws.style.opacity = s.c.asleep ? 0.2 : 1;
  }

  /* ---------------- desktop and phone controls ---------------- */
  var lockHinted = false;
  var lockAt = 0, blurAt = 0, selfUnlockAt = 0;
  function locked() { return typeof document !== "undefined" && !!document.pointerLockElement; }
  function canvasEl() { return document.getElementById("view"); }
  function bind() {
    var cv = canvasEl(), drag = null, stick = null, lookP = null;
    var h = {
      keydown: function (e) {
        var s = S(); if (!s) return;
        var k = e.key.toLowerCase();
        if (e.target && (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA")) return;
        if (k === "backspace") k = "escape"; // esc also leaves fullscreen, so backspace backs out too
        if (k === "escape") { e.preventDefault(); if (bag) closeBag(); else if (s.ghost) P().cancelBuild(); else if (!s.dead) P().leave(); return; }
        if (s.dead) return;
        if (k === "tab" || k === "i" || k === "c") { e.preventDefault(); HUD.openBag(); return; }
        if (k === "b") { e.preventDefault(); HUD.openBag("build"); return; }
        if (bag) return;
        if (!e.repeat && SB.Ext && SB.Ext.key(s.game, s.c, k, true, e)) { e.preventDefault(); return; } // 4.33: plug-ins may take a key
        keys[k] = true;
        if (k >= "1" && k <= "9") { P().select(+k - 1); return; }
        if (k === " ") { P().input.jump = true; e.preventDefault(); }
        else if (k === "e" || k === "enter") P().act("ctx");
        else if (k === "f") P().act("pick");
        else if (k === "q") P().drop(e.shiftKey || e.ctrlKey);
        else if (k === "r") { if (s.ghost) P().rotateGhost(); }
        else if (k === "z") P().sleep();
        else if (k === "g") P().sniff();
        else if (k === "o") { if (!P().faceGoal()) P().recenter(); } // 4.56: face the goal with a level view (V is third person, X brace)
        if (k.indexOf("arrow") === 0) { e.preventDefault(); if (!e.repeat && (k === "arrowleft" || k === "arrowright")) P().look2(k === "arrowright" ? 70 : -70, 0); } // one tap: about 13 degrees
      },
      keyup: function (e) { keys[e.key.toLowerCase()] = false; var su = S(); if (su && !su.dead && SB.Ext) SB.Ext.key(su.game, su.c, e.key.toLowerCase(), false, e); },
      blur: function () { keys = {}; P().input.use = false; blurAt = performance.now(); },
      down: function (e) {
        var s = S();
        if (!s || s.dead || bag || e.pointerType !== "mouse") return;
        if (!locked() && cv.requestPointerLock && !P().noLock) { try { var pr = cv.requestPointerLock(); if (pr && pr.catch) pr.catch(function () { if (h.lockErr) h.lockErr(); }); } catch (er) { if (h.lockErr) h.lockErr(); } }
        if (locked()) { press(e.button); return; }
        if (P().noLock && e.button === 0) { drag = { x: e.clientX, y: e.clientY, moved: 0, b: 0 }; return; }
        drag = { x: e.clientX, y: e.clientY, moved: 0, b: e.button };
      },
      move: function (e) {
        var s = S(); if (!s || bag) return;
        if (locked()) {
          var mx = e.movementX || 0, my = e.movementY || 0;
          if (performance.now() - lockAt < 120) return; // the lock's first jump (K-0025). big moves are real (K-0027: look didn't steer)
          s.mdx = (s.mdx || 0) + mx; s.mdy = (s.mdy || 0) + my; return;
        }
        if (drag) { var dx = e.clientX - drag.x, dy = e.clientY - drag.y; drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(dx) + Math.abs(dy); P().look2(dx * 1.4, dy * 1.4); }
      },
      up: function (e) {
        P().input.use = false;
        if (drag && drag.moved < 6) {
          var fx = e.clientX / window.innerWidth - 0.5, fy = e.clientY / window.innerHeight;
          if (SB.TEST && drag.b === 0 && (Math.abs(fx) > 0.06 || Math.abs(fy - 0.5) > 0.08)) P().walkToward(fx, fy); // ?cctest=1: a click on the crosshair uses, anywhere else walks there (K-0039)
          else press(drag.b, true);
        }
        drag = null;
        void e;
      },
      wheel: function (e) { if (!S() || bag) return; e.preventDefault(); P().scroll(e.deltaY); },
      ctx: function (e) { if (S()) e.preventDefault(); },
      stickDown: function (e) { e.preventDefault(); stick = { id: e.pointerId, x: e.clientX, y: e.clientY }; hud.stick.classList.add("on"); var r = hud.stickZone.getBoundingClientRect(); hud.stick.style.left = (e.clientX - r.left) + "px"; hud.stick.style.top = (e.clientY - r.top) + "px"; try { hud.stickZone.setPointerCapture(e.pointerId); } catch (er) {} },
      stickMove: function (e) {
        if (!stick || e.pointerId !== stick.id) return;
        var dx = e.clientX - stick.x, dy = e.clientY - stick.y, d = Math.hypot(dx, dy), mx = 44;
        P().input.run = d > mx * 1.5;
        if (d > mx) { dx *= mx / d; dy *= mx / d; }
        hud.knob.style.transform = "translate(" + dx + "px," + dy + "px)";
        P().input.side = dx / mx; P().input.fwd = -dy / mx;
      },
      // 4.41: the stick rests where your thumb last came down, in px from the zone's corner. turn the phone and that spot can be off the screen: back to its place in the corner
      resize: function () { if (!stick && hud && hud.stick) { hud.stick.style.left = ""; hud.stick.style.top = ""; } },
      stickUp: function (e) { if (!stick || e.pointerId !== stick.id) return; stick = null; hud.knob.style.transform = ""; hud.stick.classList.remove("on"); hud.stick.style.left = ""; hud.stick.style.top = ""; P().input.side = P().input.fwd = 0; P().input.run = false; },
      lookDown: function (e) { e.preventDefault(); lookP = { id: e.pointerId, x: e.clientX, y: e.clientY, t: performance.now(), moved: 0 }; try { hud.lookZone.setPointerCapture(e.pointerId); } catch (er) {} },
      lookMove: function (e) { if (!lookP || e.pointerId !== lookP.id) return; var dx = e.clientX - lookP.x, dy = e.clientY - lookP.y; lookP.x = e.clientX; lookP.y = e.clientY; lookP.moved += Math.abs(dx) + Math.abs(dy); P().look2(dx * 1.6, dy * 1.6); },
      // 4.56: a quick double tap on the look side levels the view (QA first look: a phone view stuck facing the sky)
      lookUp: function (e) { if (!lookP || e.pointerId !== lookP.id) return; if (lookP.moved < 8 && performance.now() - lookP.t < 300) { var nw = performance.now(); clearTimeout(h.tapT); if (nw - (h.lastTap || 0) < 300) { h.lastTap = 0; P().recenter(); } else { h.lastTap = nw; h.tapT = setTimeout(function () { if (h.lastTap === nw) P().act("ctx"); }, 300); } } lookP = null; } // 4.56 (QA round 3): a single tap acts once it is clearly not a double tap
    };
    function press(button, click) {
      if (button === 0) { var r = P().act("use"); if (!click) P().input.use = true; return r; }
      else if (button === 2) P().act("place");
      else if (button === 1) P().act("pick");
    }
    // the mouse can't always be locked (some browsers, iframes, a recent Esc): say how to look without it (K-0021)
    h.lockErr = function () { if (S() && !lockHinted) { lockHinted = true; HUD.say("🖱 the mouse couldn't lock here: hold a button and drag to look, or use the arrow keys"); } };
    document.addEventListener("pointerlockerror", h.lockErr);
    h.lockChange = function () {
      lockAt = performance.now();
      if (locked() || lockAt - selfUnlockAt < 400) return;
      setTimeout(function () { // the lock went without us asking: that was Esc (or the window losing focus: then stay)
        var s = S();
        if (!s || s.dead || bag || s.ghost || locked() || performance.now() - blurAt < 500 || (document.hasFocus && !document.hasFocus())) return;
        if (P().active) P().leave();
      }, 90);
    };
    document.addEventListener("pointerlockchange", h.lockChange);
    window.addEventListener("keydown", h.keydown);
    window.addEventListener("keyup", h.keyup);
    window.addEventListener("blur", h.blur);
    if (cv) { cv.addEventListener("pointerdown", h.down); cv.addEventListener("contextmenu", h.ctx); cv.addEventListener("wheel", h.wheel, { passive: false }); }
    document.addEventListener("contextmenu", h.ctx);
    window.addEventListener("pointermove", h.move);
    window.addEventListener("pointerup", h.up);
    window.addEventListener("resize", h.resize); window.addEventListener("orientationchange", h.resize);
    hud.stickZone.addEventListener("pointerdown", h.stickDown); hud.stickZone.addEventListener("pointermove", h.stickMove);
    hud.stickZone.addEventListener("pointerup", h.stickUp); hud.stickZone.addEventListener("pointercancel", h.stickUp);
    hud.lookZone.addEventListener("pointerdown", h.lookDown); hud.lookZone.addEventListener("pointermove", h.lookMove);
    hud.lookZone.addEventListener("pointerup", h.lookUp); hud.lookZone.addEventListener("pointercancel", h.lookUp);
    bound = { h: h, cv: cv };
  }
  function unbind() {
    if (!bound) return;
    var h = bound.h, cv = bound.cv;
    document.removeEventListener("pointerlockerror", h.lockErr);
    document.removeEventListener("pointerlockchange", h.lockChange);
    window.removeEventListener("keydown", h.keydown);
    window.removeEventListener("keyup", h.keyup);
    window.removeEventListener("blur", h.blur);
    if (cv) { cv.removeEventListener("pointerdown", h.down); cv.removeEventListener("contextmenu", h.ctx); cv.removeEventListener("wheel", h.wheel); }
    document.removeEventListener("contextmenu", h.ctx);
    window.removeEventListener("pointermove", h.move);
    window.removeEventListener("resize", h.resize); window.removeEventListener("orientationchange", h.resize);
    window.removeEventListener("pointerup", h.up);
    bound = null;
    if (bag) { bag = null; }
  }
  // arrow keys turn, quicker the longer they're held (K-0060: "arrow-key turning is slow"). In a chase with the mouse
  // not captured, A/D steer as well as strafe, so W+D curves right the way a run should
  var turnHeld = 0;
  function keyLook(dt) {
    var tx = (keys.arrowright ? 1 : 0) - (keys.arrowleft ? 1 : 0), ty = (keys.arrowdown ? 1 : 0) - (keys.arrowup ? 1 : 0);
    var steer = !locked() && P().scout && P().scout() ? (keys.d ? 1 : 0) - (keys.a ? 1 : 0) : 0;
    dt = Math.min(dt, 0.05); // 4.56 (QA round 3): on a slow frame a held arrow overshot by a long way
    turnHeld = tx || steer ? turnHeld + dt : 0;
    var rate = turnHeld < 0.25 && !steer ? 0 : 600 + 500 * Math.min(1, (turnHeld - 0.25) * 2); // 4.56 (QA round 5): a short tap is one small step (on keydown), holding turns smoothly
    if (tx || ty || steer) { P().look2((tx || steer * 0.75) * rate * dt, ty * 380 * dt); hud.looked = true; }
  }
  function readKeys() {
    if (!bound) return;
    if (hud.phone && !(keys.w || keys.a || keys.s || keys.d)) return;
    var f = 0, s = 0;
    if (keys.w) f += 1;
    if (keys.s) f -= 1;
    if (keys.a) s -= 1;
    if (keys.d) s += 1;
    P().input.fwd = f; P().input.side = s; P().input.run = !!keys.shift;
  }
})();
