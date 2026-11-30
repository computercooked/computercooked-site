/* smol brains 2 — input.js
   Touch first, mouse and keyboard too. One finger: drag empty ground to pan, drag a smol or a thing to
   carry and throw it, tap to use the current tool. Two fingers: pinch to zoom, twist to rotate.
   Mouse: wheel zooms at the cursor, right-drag (or shift-drag) rotates and tilts, middle-drag pans. With the hand (grab) a
   left-drag that misses doesn't pan: it reaches, and only pans when pushed to the screen edge (K-0057). Keys: WASD/arrows pan, Q/E rotate, R/V tilt,
   +/- zoom, 1-6 tools, space pause, [ ] speed, F follow, B brain, Esc closes things. */
(function () {
  "use strict";
  var SB = window.SB;
  var IN = (SB.Input = {});
  var R = SB.Render;
  var el = null, game = null;
  var ptrs = {}, nPtr = 0;
  var drag = null, pinch = null, keys = {}, lastTap = { t: 0, x: 0, y: 0 };
  var tickleRub = 0;

  IN.init = function (element, g) {
    el = element; game = g;
    el.addEventListener("pointerdown", function () { IN.touchedT = performance.now(); }, true); // when the player last took the camera (UI.autoFly waits)
    // round 3 (motion3.js): the hand's menu, and sketching on the ground. these only listen, except while a sketch is on
    el.addEventListener("pointerdown", function (e) { if (SB.Motion3) SB.Motion3.ptr("down", local(e), e); });
    window.addEventListener("pointermove", function (e) { if (SB.Motion3 && el) SB.Motion3.ptr("move", local(e), e); });
    window.addEventListener("pointerup", function (e) { if (SB.Motion3 && el) SB.Motion3.ptr("up", local(e), e); });
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    el.addEventListener("wheel", function () { IN.touchedT = performance.now(); }, { passive: true });
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("contextmenu", function (e) { e.preventDefault(); });
    window.addEventListener("keydown", keydown);
    window.addEventListener("keyup", function (e) { keys[e.key.toLowerCase()] = false; });
    window.addEventListener("blur", function () { keys = {}; });
  };
  IN.setGame = function (g) { game = g; };
  // "god" (the hand, the camera) or "pov" (possess.js has the controls; everything here stands down)
  IN.mode = "god";
  function god() { return IN.mode === "god"; }

  /* ---------------- picking ---------------- */
  var pp = {};
  // the thing under a screen point: {type: "creature"|"item"|"struct"|"node", ref} or null
  IN.pick = function (sx, sy, opts) {
    opts = opts || {};
    var best = null, bd = 1e9, cam = R.camera, ppu = cam.pxPerUnit;
    function test(type, ref, x, y, z, rad, pri) {
      if (!(ref.heldBy != null) && !SB.World.isSeen(game.world, x, z)) return; // nothing to touch under the fog
      R.project(x, y, z, pp);
      if (!pp.on) return;
      var d = Math.hypot(pp.x - sx, pp.y - sy), lim = Math.max(opts.touch ? 26 : 16, rad * ppu * 1.25);
      if (d < lim && d - pri < bd) { bd = d - pri; best = { type: type, ref: ref }; }
    }
    // creatures: anywhere on the body counts, plus a forgiving ring around it. a tap right on the body
    // beats a nearby item; a tap in the ring loses to an item that's actually under the finger.
    var cs = game.creatures, pad = opts.pad || (opts.touch ? 24 : 14);
    // a walking smol counts where it was over the last moment too (K-0063: misses on fast walkers): the eye and the
    // hand both run a little behind the body, so the press is tested against its recent trail as well
    function body(c, x, y, z) {
      R.project(x, y + (R.voxel && c._vdy ? c._vdy : 0), z, pp);
      if (!pp.on) return 1e9;
      var r = SB.Creature.radius(c), fx = pp.x, fy = pp.y;
      var hpx = R.pixel && c._pxH ? c._pxH : r * (2.4 + (c.look.legs ? 1.2 : 0)) * ppu;
      hpx = Math.max(hpx, opts.touch ? 22 : 14);
      var hw = Math.max(hpx * 0.38, 8), ox = Math.max(0, Math.abs(sx - fx) - hw);
      var oy = sy > fy + 2 ? sy - fy - 2 : sy < fy - hpx ? fy - hpx - sy : 0, d = Math.hypot(ox, oy);
      if (d > pad) return 1e9;
      return d === 0 ? Math.hypot(sx - fx, sy - (fy - hpx / 2)) * 0.3 - 40 : d - 6;
    }
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i]; if (!c.alive || c.far || (c.heldBy == null && !SB.World.isSeen(game.world, c.x, c.z))) continue;
      var score = body(c, c.x, c.y, c.z), tr = c.heldBy == null && c._trail;
      if (tr) for (var k = 0; k < tr.length; k++) score = Math.min(score, body(c, tr[k].x, tr[k].y, tr[k].z) + 4); // the live body wins a tie
      if (score < bd) { bd = score; best = { type: "creature", ref: c }; }
    }
    if (opts.creaturesOnly) return best;
    var its = game.world.items;
    // things are drawn where the look puts them (the voxel look lifts them onto the blocks), so test there: taps on the
    // first pod used to miss it in the voxel look (K-0057: "46% then 68% after lots of fast taps"). A pod is big
    for (i = 0; i < its.length; i++) {
      var o = its[i]; if (o.inBag && o.heldBy != null) continue; if (o.heldBy != null && o.heldBy !== "hand") continue;
      var oy = o.y + (o.heldBy == null && R.vdy ? R.vdy(o.x, o.z) : 0), pod = o.data && o.data.pod;
      test("item", o, o.x, oy + (pod ? 0.45 : 0.15), o.z, pod ? 1.1 : Math.max(0.25, o.r * 1.5), pod ? 30 : 12);
    }
    if (opts.carryable) return best;
    var sts = game.world.structures;
    for (i = 0; i < sts.length; i++) { var s = sts[i]; test("struct", s, s.x, SB.World.heightAt(game.world, s.x, s.z) + 0.5, s.z, SB.STRUCTS[s.kind].r, 0); }
    var g = R.pickGround(sx, sy);
    if (g && !best) {
      var n = SB.World.nearestNode(game.world, g.x, g.z, 1.6);
      if (n) best = { type: "node", ref: n };
    }
    return best;
  };

  // what the hand would take from here: the thing under it, else the nearest smol close by (smols are small and
  // wander: about 40 px with a mouse at the default zoom, more for a finger) (K-0056, K-0057)
  function grabHit(x, y, touch) {
    var hit = IN.pick(x, y, { touch: touch, carryable: true });
    if (!hit) hit = IN.pick(x, y, { touch: touch, creaturesOnly: true, pad: touch ? 80 : 60 }); // K-0058: wider again
    return hit && (hit.type === "creature" || hit.type === "item") ? hit : null;
  }
  function setHover(hit) {
    game.hand.hoverId = hit && hit.type === "creature" ? hit.ref.id : null;
    var cur = SB.UI && SB.UI.armed ? "crosshair" : game.hand.heldId ? "grabbing" : hit ? "grab" : ""; // the cursor says it too (K-0058: no highlight before grabbing; K-0063: a crosshair while a miracle is armed)
    if (el && el.style.cursor !== cur) el.style.cursor = cur;
  }
  IN.LATE_GRAB_MS = 450; IN.LATE_GRAB_PX = 90; // a drag this young and this short can still turn into a grab
  IN.TRAIL_MS = 150; // how far back a walking smol's body still counts for a grab (K-0063, as Elevator 1.2 does)
  // each frame: where every walking smol has just been, newest last
  function trail(now) {
    var cs = game.creatures;
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i]; if (!c.alive || c.far || c.species !== "smol" && c.species !== "grump") { c._trail = null; continue; }
      var tr = c._trail || (c._trail = []), last = tr[tr.length - 1];
      if (!last || Math.abs(last.x - c.x) + Math.abs(last.z - c.z) > 0.02) tr.push({ x: c.x, y: c.y, z: c.z, t: now });
      while (tr.length && now - tr[0].t > IN.TRAIL_MS) tr.shift();
      if (tr.length > 12) tr.shift();
    }
  }
  IN.EDGE_DWELL = 0.4; // seconds a reaching hand rests at the screen edge before the view follows it
  IN.THROW_MIN = 3.5; // a release slower than this (ground units/s) just sets it down: only a real flick throws (K-0058: 4 of 6 drags threw)
  // when the input happened (the event's own time): on a slow frame, moves and the release are handled late and
  // bunched together, and handler times made every throw look like "held still, just drop it" (K-0056)
  function ts(e) { var t = e && e.timeStamp; return t > 0 && t < 1e12 ? t : performance.now(); }
  function local(e) {
    var r = el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }
  function setHand(sx, sy, show) {
    var g = R.pickGround(sx, sy);
    var h = game.hand;
    if (!g) { h.visible = false; return null; }
    h.x = g.x; h.z = g.z; h.y = g.y + 1.0; h.visible = show !== false; h.marker = h.visible;
    h.sx = sx; h.sy = sy;
    return g;
  }

  /* ---------------- pointer events ---------------- */

  function down(e) {
    if (!game || !god() || (SB.UI && SB.UI.modalOpen)) return;
    try { if (el.setPointerCapture) el.setPointerCapture(e.pointerId); } catch (err) { }
    var p = local(e);
    ptrs[e.pointerId] = { x: p.x, y: p.y, x0: p.x, y0: p.y, t0: performance.now(), type: e.pointerType, button: e.button };
    nPtr = Object.keys(ptrs).length;
    SB.Audio && SB.Audio.init && SB.Audio.init();
    if (SB.UI && SB.UI.userActed) SB.UI.userActed();
    R.camera.vx = R.camera.vz = 0;
    if (R.camera.intro && R.camera.intro.skippable) { R.camera.intro.t = R.camera.intro.dur; ptrs = {}; nPtr = 0; drag = null; return; }
    if (nPtr === 2) { startPinch(); drag = null; return; }
    if (nPtr > 2) return;
    var touch = e.pointerType !== "mouse";
    var rotate = e.button === 2 || e.shiftKey, mpan = e.button === 1;
    drag = { id: e.pointerId, mode: rotate ? "rotate" : mpan ? "pan" : "pending", touch: touch, hist: [{ x: p.x, y: p.y, t: ts(e) }] };
    if (R.camera.follow && !rotate) R.camera.follow = null; // 4.56 (QA round 3): a press lets go of the followed smol, so the view holds still under the click
    var tool = game.hand.tool;
    if (!rotate && !mpan && tool === "grab") {
      // a smol walking out from under the finger still gets picked up: the nearest one close by, rather than a pan
      var hit = grabHit(p.x, p.y, touch);
      if (hit) { drag.target = hit; setHover(hit); } // fingers have no hover: the ring shows on the press
      else if (SB.FirstHour) { // grabbing a tree: wiggle it side to side to shake fruit loose
        var gp = R.pickGround(p.x, p.y), tn = gp && SB.World.nearestNode(game.world, gp.x, gp.z, 1.4, SB.FirstHour.canShake);
        if (tn && SB.World.isSeen(game.world, tn.x, tn.z)) drag.shake = { n: tn, dir: 0, flips: 0, t: performance.now() };
      }
    }
    // a mouse drag with the hand that starts on bare ground reaches instead of panning (K-0057: misses flew the
    // camera off the island). Fingers still pan: two fingers do too, but one is what phones expect
    if (!rotate && !mpan && tool === "grab" && !touch && !drag.target && !drag.shake) drag.reach = true;
    if (!rotate && !mpan && (tool === "tickle")) {
      var hc = IN.pick(p.x, p.y, { touch: touch, creaturesOnly: true });
      if (hc) drag.rub = hc.ref;
    }
    setHand(p.x, p.y, true);
    e.preventDefault();
  }

  function move(e) {
    if (!game || !god()) return;
    var p = local(e), ptr = ptrs[e.pointerId];
    if (!ptr) {
      // hover (mouse only): the hand follows the cursor
      // (the stage is a box of canvases: the event lands on one of them)
      if (e.pointerType === "mouse" && !(SB.UI && SB.UI.modalOpen) && (e.target === el || el.contains(e.target))) {
        setHand(p.x, p.y, true); game.hand.hover = true;
        setHover(game.hand.tool === "grab" && !game.hand.heldId ? grabHit(p.x, p.y, false) : null); // a ring on the smol a press would take
      } else if (e.pointerType === "mouse") setHover(null);
      return;
    }
    var dx = p.x - ptr.x, dy = p.y - ptr.y;
    ptr.x = p.x; ptr.y = p.y;
    if (pinch) { updatePinch(); return; }
    if (!drag || drag.id !== e.pointerId) return;
    drag.hist.push({ x: p.x, y: p.y, t: ts(e) });
    if (drag.hist.length > 10) drag.hist.shift();
    var moved = Math.hypot(p.x - ptr.x0, p.y - ptr.y0);
    var cre = drag.target && drag.target.type === "creature", held = performance.now() - ptr.t0;
    if (drag.mode === "pending" && moved > (drag.touch ? 10 : 5) && (!cre || moved > (drag.touch ? 16 : 12) || held > 180)) {
      if (!drag.target && !drag.rub && game.hand.tool === "grab") { var late = grabHit(p.x, p.y, drag.touch); if (late) { drag.target = late; drag.shake = null; } } // it walked under the drag: take it rather than pan
      drag.mode = drag.target ? "carry" : drag.rub ? "rub" : drag.shake ? "shake" : drag.reach ? "reach" : "pan";
      if (drag.mode === "carry") { pickUp(drag.target); setHover(null); }
      if (drag.mode === "pan" && R.camera.follow) R.camera.follow = null;
    }
    if (drag.mode === "pan") {
      // a finger that missed but runs onto a smol in the first moments of the drag takes it, and the view goes back to
      // where it was (K-0062: "a missed grab still pans the camera sometimes"): a miss only pans once it's clearly a pan
      if (drag.touch && game.hand.tool === "grab" && !game.hand.heldId && held < IN.LATE_GRAB_MS && moved < IN.LATE_GRAB_PX) {
        var late2 = grabHit(p.x, p.y, true);
        if (late2) { R.panBy(-(drag.px || 0), -(drag.py || 0)); drag.target = late2; drag.mode = "carry"; pickUp(late2); setHover(null); setHand(p.x, p.y, true); return; }
      }
      R.panBy(dx, dy); drag.px = (drag.px || 0) + dx; drag.py = (drag.py || 0) + dy;
    }
    else if (drag.mode === "rotate") { R.camera.tYaw += dx * 0.008; R.camera.yaw = R.camera.tYaw; tiltBy(dy * 0.004); }
    else if (drag.mode === "carry") { setHand(p.x, p.y, true); carryUpdate(); var held = SB.Game.byId(game, game.hand.heldId); if (held) aimArc(held, flick(drag.hist, ts(e))); }
    else if (drag.mode === "shake") shakeMove(p, ptr, dx);
    else if (drag.mode === "reach") {
      setHand(p.x, p.y, true); drag.at = p;
      // a mouse press that just missed and runs onto a smol in the first moments takes it (K-0063: 2 of 4 drags)
      if (!game.hand.heldId && held < IN.LATE_GRAB_MS && moved < IN.LATE_GRAB_PX) { var late3 = grabHit(p.x, p.y, false); if (late3) { drag.target = late3; drag.mode = "carry"; drag.edgeT = 0; pickUp(late3); setHover(null); } }
    }
    else if (drag.mode === "rub") {
      setHand(p.x, p.y, true);
      tickleRub += Math.hypot(dx, dy);
      if (tickleRub > 90 && drag.rub && drag.rub.alive) { tickleRub = 0; SB.Creature.tickle(drag.rub, game); if (SB.FX) SB.FX.burst("hearts", drag.rub.x, drag.rub.y + 0.8, drag.rub.z, 2); }
    }
    else setHand(p.x, p.y, true);
  }

  function up(e) {
    if (!god()) { ptrs = {}; nPtr = 0; drag = null; pinch = null; return; }
    var ptr = ptrs[e.pointerId];
    if (!ptr) return;
    delete ptrs[e.pointerId];
    nPtr = Object.keys(ptrs).length;
    if (pinch) { if (nPtr < 2) pinch = null; drag = null; return; }
    if (!drag || drag.id !== e.pointerId) return;
    var p = local(e);
    if (drag.mode === "pending") tap(p.x, p.y, drag.touch);
    else if (drag.mode === "pan") {
      // fling
      var h = drag.hist, a = h[0], b = h[h.length - 1], dt = (b.t - a.t) / 1000;
      if (dt > 0 && dt < 0.25 && h.length > 2) R.panVelocity((b.x - a.x) / dt * 0.6, (b.y - a.y) / dt * 0.6);
    } else if (drag.mode === "carry") {
      var hl = drag.hist[drag.hist.length - 1];
      if (Math.hypot(p.x - hl.x, p.y - hl.y) > 2) drag.hist.push({ x: p.x, y: p.y, t: ts(e) }); // the last bit of the flick
      release(drag, ts(e));
    }
    drag = null;
    setHover(null);
    if (ptr.type !== "mouse") { game.hand.visible = false; game.hand.marker = false; }
  }

  /* ---------------- tools ---------------- */

  function tap(sx, sy, touch) {
    var now = performance.now();
    var dbl = now - lastTap.t < 320 && Math.hypot(sx - lastTap.x, sy - lastTap.y) < 30;
    lastTap = { t: now, x: sx, y: sy };
    var tool = game.hand.tool;
    var g = setHand(sx, sy, true);
    if (SB.UI && SB.UI.armed) { if (g) SB.UI.castAt(g.x, g.z); return; }
    var hit = IN.pick(sx, sy, { touch: touch });
    if (tool === "orders" && SB.UI && SB.UI.orderTap && !dbl) { SB.UI.orderTap(g, hit); return; } // a sign from the sky (orders.js)
    if (hit && hit.type === "creature") SB.Creature.hold(hit.ref, game, 3); // hold still so you can work with it
    if (dbl && hit && hit.type === "creature") { SB.Game.select(game, hit.ref.id); R.camera.follow = followFn(hit.ref); if (R.camera.tZoom > 9) R.camera.tZoom = 7; return; }
    // a double tap on bare ground zooms in there, but not two quick clicks that just missed a smol (K-0063: the camera
    // moved on a miss): with a smol close by, or the hand out, the view holds still
    if (dbl && !hit && g && !(tool === "grab" && grabHit(sx, sy, touch))) { R.flyTo(g.x, g.z, Math.max(R.camera.minZoom, R.camera.tZoom * 0.6), 0.5); return; }
    if (hit && hit.type === "item" && hit.ref.kind === "egg" && hit.ref.data.starter && !hit.ref.data.progress) {
      SB.World.warmEgg(game.world, game, hit.ref); if (SB.FX) SB.FX.burst("sparkle", hit.ref.x, hit.ref.y + 0.4, hit.ref.z, 8); return;
    }
    if (tool === "grab") {
      if (hit && hit.type === "creature") { SB.Game.select(game, hit.ref.id); }
      else if (hit && hit.type === "item" && hit.ref.kind === "egg") { SB.World.warmEgg(game.world, game, hit.ref, hit.ref.data.starter ? SB.World.POD_TAP : 0.06); if (SB.FX) SB.FX.burst("sparkle", hit.ref.x, hit.ref.y + 0.4, hit.ref.z, 5); }
      else if (hit) { if (SB.UI) SB.UI.inspect(hit); }
      else { SB.Game.select(game, null); if (SB.UI) SB.UI.inspect(null); }
    } else if (tool === "tickle" || tool === "tap") {
      if (hit && hit.type === "creature") {
        if (tool === "tickle") { SB.Creature.tickle(hit.ref, game); if (SB.FX) SB.FX.burst("hearts", hit.ref.x, hit.ref.y + 0.8, hit.ref.z, 3); }
        else { SB.Creature.tap(hit.ref, game); if (SB.FX) SB.FX.burst("crumbs", hit.ref.x, hit.ref.y + 0.5, hit.ref.z, 4, { col: [1, 0.4, 0.4] }); }
        if (!game.selectedId) SB.Game.select(game, hit.ref.id);
      }
    } else if (tool === "talk") {
      if (!hit && g && SB.World.depthAt(game.world, g.x, g.z) > 0.1) hit = { type: "water", ref: { x: g.x, z: g.z, noun: "water", id: null } }; // water isn't an object, but you can point at it
      if (hit && SB.UI) SB.UI.teachAt(hit);
    }
  }
  IN.tap = tap;

  function followFn(c) { return function () { return c.alive ? { x: c.x, z: c.z } : null; }; }
  IN.follow = function (c) { R.camera.follow = c ? followFn(c) : null; };

  function pickUp(t) {
    var h = game.hand, ref = t.ref;
    if (t.type === "creature") {
      if (ref.species === "grump") { /* you can carry grumps too, they hate it */ }
      ref.heldBy = "hand"; ref.asleep = false; ref.action = null;
      if (ref.plan) SB.Creature.endPlan(ref, game, false);
    } else {
      if (ref.heldBy != null && ref.heldBy !== "hand") { var cc = SB.Game.byId(game, ref.heldBy); if (cc) SB.Creature.release(cc, ref); }
      ref.heldBy = "hand"; ref.onGround = false; ref.inBag = false; ref.onBelt = false;
    }
    h.heldId = ref.id; h.heldType = t.type;
    if (SB.Audio) SB.Audio.play("whoosh", { vol: 0.5 });
    SB.bus.emit("handGrab", { ref: ref });
  }
  function carryUpdate() {
    var h = game.hand, ref = SB.Game.byId(game, h.heldId);
    if (!ref) { h.heldId = null; return; }
    ref.x = h.x; ref.z = h.z; ref.y = h.y + 0.2;
    if (ref.type === "creature") { ref.px = ref.x; ref.pz = ref.z; ref.py = ref.y; ref.onGround = false; }
  }
  // the flick's screen velocity as ground velocity (same mapping as panning, so it flies where you threw it)
  function flick(hist, now) {
    // the speed over the last ~60 ms of the drag (older history is a slow carry, not the throw)
    var b = hist[hist.length - 1], a = hist[0];
    for (var i = hist.length - 2; i >= 0; i--) { a = hist[i]; if (b.t - a.t >= 60) break; }
    var dt = Math.max(0.016, (b.t - a.t) / 1000);
    var gv = R.groundDelta((b.x - a.x) / dt, (b.y - a.y) / dt), gx = gv[0], gz = gv[1];
    if (b.t - a.t < 1 || (now != null ? now : performance.now()) - b.t > 90) { gx = 0; gz = 0; } // held still before letting go: just drop it
    var sp = Math.hypot(gx, gz), cap = 9;
    if (sp < IN.THROW_MIN) { gx = 0; gz = 0; sp = 0; } // a carry that drifts as you let go is a set-down, not a throw
    if (sp > cap) { gx *= cap / sp; gz *= cap / sp; sp = cap; }
    return { gx: gx, gz: gz, sp: sp };
  }
  // 4.56 (QA first look: the grab hand flung Pip across the water): a smol thrown toward deep water is thrown short,
  // onto the last dry ground on the way, or just set down. things and other animals still fly as thrown
  function landAt(ref, gx, gz, sp) {
    var vx = gx * 0.8, vz = gz * 0.8, vy = 2 + Math.min(6, sp * 0.3), x = ref.x, y = ref.y, z = ref.z, st = 1 / 30;
    for (var i = 0; i < 120; i++) { vy -= 20 * st; x += vx * st; z += vz * st; y += vy * st; if (y <= SB.World.groundY(game.world, x, z)) break; }
    return [x, z];
  }
  function safeFlick(ref, f) {
    if (ref.type !== "creature" || ref.species !== "smol" || !f.sp || !SB.World.depthAt) return f;
    if (f.sp > IN.SMOL_THROW_MAX) { var k0 = IN.SMOL_THROW_MAX / f.sp; f = { gx: f.gx * k0, gz: f.gz * k0, sp: IN.SMOL_THROW_MAX }; } // a smol is tossed, not hurled over a creek
    for (var k = 0; k < 5; k++) {
      var at = landAt(ref, f.gx, f.gz, f.sp);
      if (!(SB.World.depthAt(game.world, at[0], at[1]) > 0.5) || (SB.World.bridgeAt && SB.World.bridgeAt(game.world, at[0], at[1]))) return f;
      f = { gx: f.gx * 0.6, gz: f.gz * 0.6, sp: f.sp * 0.6 };
    }
    return { gx: 0, gz: 0, sp: 0 };
  }
  IN.safeFlick = safeFlick; IN.SMOL_THROW_MAX = 5.5;
  // where a throw would land, as dotted points for bodies.js (same launch numbers and gravity as the sim)
  function aimArc(ref, f) {
    var h = game.hand;
    f = safeFlick(ref, f);
    if (f.sp < 1.5) { h.aim = null; return; }
    var cr = ref.type === "creature", vx = f.gx * (cr ? 0.8 : 0.9), vz = f.gz * (cr ? 0.8 : 0.9), vy = 2 + Math.min(6, f.sp * (cr ? 0.3 : 0.35)), gr = cr ? 20 : 18;
    var x = ref.x, y = ref.y, z = ref.z, pts = [], st = 1 / 30;
    for (var i = 0; i < 90; i++) {
      vy -= gr * st; x += vx * st; z += vz * st; y += vy * st;
      var gy = SB.World.groundY(game.world, x, z);
      if (y <= gy) { pts.push([x, gy, z]); break; }
      if (i % 3 === 2) pts.push([x, y, z]);
    }
    h.aim = { pts: pts, t: performance.now() };
  }
  function release(d, now) {
    var h = game.hand, ref = SB.Game.byId(game, h.heldId);
    h.heldId = null; h.aim = null;
    if (!ref) return;
    var f = safeFlick(ref, flick(d.hist, now)), gx = f.gx, gz = f.gz, sp = f.sp;
    if (ref.type === "creature") {
      ref.heldBy = null; ref.vx = gx * 0.8; ref.vz = gz * 0.8; ref.vy = 2 + Math.min(6, sp * 0.3); ref.onGround = false; ref._handDrop = true; // the landing knows you let go (K-0063: a dunk gets a beat)
      if (sp > 6 && ref.species === "smol") { SB.Chem.apply(ref.chem, { fear: 0.15 }); }
      if (ref.species === "smol") { SB.Chem.apply(ref.chem, { lonely: -0.05 }); }
    } else {
      ref.heldBy = null; SB.World.toss(ref, gx * 0.9, gz * 0.9, sp ? 2 + Math.min(6, sp * 0.35) : 0.5);
      // dropped right in front of a hungry smol? it'll notice
      if (ref.noun === "food") game.creatures.forEach(function (c) { if (c.alive && c.species === "smol" && SB.dist(c.x, c.z, ref.x, ref.z) < 4 && !c.plan && c.chem.hunger > 0.3) { c.action = null; c.thinkT = 0.3; } });
    }
    SB.bus.emit("handDrop", { ref: ref });
  }

  // shaking: count side-to-side swings; a long drag away from the tree turns back into panning
  var shakeNoteT = 0;
  function shakeMove(p, ptr, dx) {
    var s = drag.shake;
    setHand(p.x, p.y, true);
    var dir = dx > 1.5 ? 1 : dx < -1.5 ? -1 : 0;
    if (dir && dir !== s.dir) { if (s.dir) s.flips++; s.dir = dir; }
    // heading off without wiggling back (or a long drag away): it was a pan after all, so catch the camera up
    var far = Math.hypot(p.x - ptr.x0, p.y - ptr.y0);
    if ((!s.flips && !s.shook && far > 40) || far > 110) {
      var hit = grabHit(p.x, p.y, drag.touch);
      if (hit) { drag.target = hit; drag.mode = "carry"; pickUp(hit); setHover(null); return; } // a straight drag past a tree to a smol: the smol
      if (!drag.touch) { drag.mode = "reach"; drag.at = p; return; } // a mouse drag with the hand never pans (K-0058: quick straight drags still panned)
      drag.mode = "pan"; if (R.camera.follow) R.camera.follow = null;
      R.panBy(p.x - ptr.x0, p.y - ptr.y0);
      return;
    }
    if (s.flips >= 4) {
      s.flips = 1; s.shook = true;
      var o = SB.FirstHour.handShake(game, s.n);
      if (SB.FX) SB.FX.burst("leaves", s.n.x, SB.World.heightAt(game.world, s.n.x, s.n.z) + 1.6, s.n.z, o ? 10 : 4);
      if (!o && SB.UI && SB.UI.toast && performance.now() - shakeNoteT > 6000) { shakeNoteT = performance.now(); SB.UI.toast("🌳 nothing left to shake down. give it a little while."); }
    }
  }

  function tiltBy(d) { R.camera.tilt = SB.clamp((R.camera.tilt || 0) + d, -0.22, 0.32); }
  IN.tiltBy = tiltBy;
  /* ---------------- pinch / rotate ---------------- */
  function startPinch() {
    var ids = Object.keys(ptrs), a = ptrs[ids[0]], b = ptrs[ids[1]];
    pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), ang: Math.atan2(b.y - a.y, b.x - a.x), mx: (a.x + b.x) / 2, my: (a.y + b.y) / 2, zoom: R.camera.tZoom, yaw: R.camera.tYaw, mode: null };
    pinch.mx0 = pinch.mx; pinch.my0 = pinch.my;
    if (game.hand.heldId) { var ref = SB.Game.byId(game, game.hand.heldId); if (ref) { ref.heldBy = null; ref.onGround = false; } game.hand.heldId = null; }
  }
  function updatePinch() {
    var ids = Object.keys(ptrs);
    if (ids.length < 2) return;
    var a = ptrs[ids[0]], b = ptrs[ids[1]];
    var d = Math.hypot(a.x - b.x, a.y - b.y), ang = Math.atan2(b.y - a.y, b.x - a.x);
    var mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2;
    // two fingers sliding up or down together (not spreading, not twisting): tilt the camera
    if (!pinch.mode) {
      var mdy = my - pinch.my0, mdx = mx - pinch.mx0, dd = Math.abs(d - pinch.d);
      if (Math.abs(mdy) > 14 && dd < 18 && Math.abs(mdx) < Math.abs(mdy) * 0.6) pinch.mode = "tilt";
      else if (dd > 18 || Math.abs(mdx) > 14 || Math.abs(SB.angDiff(pinch.ang, ang)) > 0.08) pinch.mode = "pinch";
    }
    if (pinch.mode === "tilt") { tiltBy((my - pinch.my) * 0.005); pinch.mx = mx; pinch.my = my; return; }
    R.camera.tZoom = SB.clamp(pinch.zoom * pinch.d / Math.max(20, d), R.camera.minZoom, R.camera.maxZoom);
    R.camera.zoom = R.camera.tZoom;
    var da = SB.angDiff(pinch.ang, ang);
    if (Math.abs(da) > 0.08 || pinch.rotating) { pinch.rotating = true; R.camera.tYaw = pinch.yaw - da; R.camera.yaw = R.camera.tYaw; }
    R.panBy(mx - pinch.mx, my - pinch.my);
    pinch.mx = mx; pinch.my = my;
  }

  function wheel(e) {
    if (!game || !god() || (SB.UI && SB.UI.modalOpen)) return;
    e.preventDefault();
    var p = local(e);
    var f = Math.exp((e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY) * 0.0016);
    if (e.ctrlKey) f = Math.exp(e.deltaY * 0.01); // trackpad pinch
    R.zoomAt(f, p.x, p.y);
  }

  /* ---------------- keyboard ---------------- */
  function keydown(e) {
    if (!game || !god()) return;
    var t = e.target;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA")) return;
    var k = e.key.toLowerCase();
    keys[k] = true;
    if (SB.UI && SB.UI.key && SB.UI.key(e)) return;
    if (k === "r") tiltBy(-0.08);
    else if (k === "v") tiltBy(0.08);
    else if (k === "q") R.rotateBy(-Math.PI / 4);
    else if (k === "e") R.rotateBy(Math.PI / 4);
    else if (k === "+" || k === "=" || k === "z") R.zoomAt(0.8);
    else if (k === "-" || k === "_" || k === "x") R.zoomAt(1.25);
  }
  // continuous WASD panning (called every frame)
  IN.frame = function (dt) {
    if (!game || !god()) return;
    trail(performance.now());
    var px = 0, py = 0, s = 520 * dt;
    if (keys.w || keys.arrowup) py += s;
    if (keys.s || keys.arrowdown) py -= s;
    if (keys.a || keys.arrowleft) px += s;
    if (keys.d || keys.arrowright) px -= s;
    // a hand reaching past the screen edge drags the view along (K-0057: mouse pan with the hand out)
    if (drag && drag.mode === "reach" && drag.at && el) {
      var EW = 36, ew = el.clientWidth, eh = el.clientHeight, ax = drag.at.x, ay = drag.at.y, es = 700 * dt;
      var edge = ax < EW || ax > ew - EW || ay < EW || ay > eh - EW;
      drag.edgeT = edge ? (drag.edgeT || 0) + dt : 0; // only a hand held at the edge (K-0060: a quick miss flung past it still panned)
      if (drag.edgeT < IN.EDGE_DWELL) es = 0;
      if (ax < EW) px += es * (1 - ax / EW); else if (ax > ew - EW) px -= es * (1 - (ew - ax) / EW);
      if (ay < EW) py += es * (1 - ay / EW); else if (ay > eh - EW) py -= es * (1 - (eh - ay) / EW);
    }
    if (px || py) { R.camera.follow = null; R.panBy(px, py); }
  };
})();
