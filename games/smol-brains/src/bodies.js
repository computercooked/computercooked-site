/* smol brains 2 — bodies.js
   Draws everything that moves: smols and grumps assembled from instanced parts (body, eyes, ears, legs,
   arms, tails, fins, horns, wings, big brains, halos — all driven by genes, so evolution is visible),
   items and critters, buildings under construction, flames and windmill blades, blob shadows, fire lights,
   and the 2D overlay (names, speech bubbles, emotes, prayers, building progress, village names). */
(function () {
  "use strict";
  var SB = window.SB;
  var R = SB.Render, K = SB.KINDS, SK = SB.STRUCTS;
  var B = (SB.Bodies = {});

  /* ---------------- tiny affine helpers ---------------- */
  var bm = new Float32Array(12), out = new Float32Array(12), rl = new Float32Array(9);
  // base = translate(x,y,z) * rotY(a) * rotX(lean) * uniform scale s (lean > 0 tips the top forward, toward +z)
  function setBase(x, y, z, a, s, lean) {
    var c = Math.cos(a), sn = Math.sin(a), cl = 1, sl = 0;
    if (lean) { cl = Math.cos(lean); sl = Math.sin(lean); }
    bm[0] = c * s; bm[1] = sn * sl * s; bm[2] = sn * cl * s; bm[3] = x;
    bm[4] = 0; bm[5] = cl * s; bm[6] = -sl * s; bm[7] = y;
    bm[8] = -sn * s; bm[9] = c * sl * s; bm[10] = c * cl * s; bm[11] = z;
  }

  // Secondary motion, render-side only (never saved): a couple of damped springs per creature, so bodies
  // squash when they land or get bonked and stretch in the air, lean into their stride and wobble back
  // upright when they stop, and turn smoothly even when the sim snaps their facing round.
  //   sq: squash (+ flatter, - taller)   ln: lean forward (radians)   face: the facing actually drawn
  function motion(c, x, y, z, t) {
    var m = c._mo;
    if (!m || t < m.t || t - m.t > 1 || Math.abs(x - m.x) + Math.abs(z - m.z) > 3) m = c._mo = { t: t, x: x, y: y, z: z, vy: 0, sq: 0, sv: 0, ln: 0, lv: 0, face: c.facing, air: false, turn: 0, flip: -1 };
    var dt = Math.min(0.05, t - m.t);
    if (!(dt > 0)) return m;
    m.t = t;
    var vx = (x - m.x) / dt, vz = (z - m.z) / dt, vy = (y - m.y) / dt;
    m.x = x; m.y = y; m.z = z;
    m.face += SB.angDiff(m.face, c.facing) * Math.min(1, dt * 12);
    var fwd = SB.clamp(vx * Math.sin(m.face) + vz * Math.cos(m.face), -4, 4);
    var air = c.onGround === false && !c.heldBy;
    var tsq = c.asleep ? 0.12 : (c.anim.squash || 0);
    if (air) tsq -= SB.clamp(Math.abs(vy) * 0.04, 0, 0.22);
    if (m.air && !air) m.sv += 1.6 + Math.min(3, Math.abs(m.vy) * 0.35); // landing thump
    m.air = air; m.vy = vy;
    m.sv += ((tsq - m.sq) * 170 - m.sv * 12) * dt; m.sq = SB.clamp(m.sq + m.sv * dt, -0.35, 0.45);
    var tln = c.asleep || c.heldBy ? 0 : SB.clamp(fwd * 0.08, -0.22, 0.22);
    m.lv += ((tln - m.ln) * 80 - m.lv * 8) * dt; m.ln = SB.clamp(m.ln + m.lv * dt, -0.35, 0.35);
    if (m.turn > 0) m.turn = Math.max(0, m.turn - dt * 7);
    return m;
  }
  B.motion = motion;
  // local rotation Ry(ry) * Rx(rx) * Rz(rz)
  function rot(ry, rx, rz) {
    var cy = Math.cos(ry), sy = Math.sin(ry), cx = Math.cos(rx), sx = Math.sin(rx), cz = Math.cos(rz), sz = Math.sin(rz);
    // Rx*Rz
    var a00 = cz, a01 = -sz, a02 = 0, a10 = cx * sz, a11 = cx * cz, a12 = -sx, a20 = sx * sz, a21 = sx * cz, a22 = cx;
    rl[0] = cy * a00 + sy * a20; rl[1] = cy * a01 + sy * a21; rl[2] = cy * a02 + sy * a22;
    rl[3] = a10; rl[4] = a11; rl[5] = a12;
    rl[6] = -sy * a00 + cy * a20; rl[7] = -sy * a01 + cy * a21; rl[8] = -sy * a02 + cy * a22;
  }
  // emit a part in the current base frame
  function part(key, lx, ly, lz, ry, rx, rz, sx, sy, sz, tint, ext) {
    rot(ry, rx, rz);
    for (var r = 0; r < 3; r++) {
      var b0 = bm[r * 4], b1 = bm[r * 4 + 1], b2 = bm[r * 4 + 2];
      out[r * 4] = (b0 * rl[0] + b1 * rl[3] + b2 * rl[6]) * sx;
      out[r * 4 + 1] = (b0 * rl[1] + b1 * rl[4] + b2 * rl[7]) * sy;
      out[r * 4 + 2] = (b0 * rl[2] + b1 * rl[5] + b2 * rl[8]) * sz;
      out[r * 4 + 3] = b0 * lx + b1 * ly + b2 * lz + bm[r * 4 + 3];
    }
    R.inst(key, out, tint, ext);
  }
  B.part = part; B.setBase = setBase;

  var colCache = {};
  function lookCols(c) {
    var lk = c.look, key = c.id + ":" + lk.hue + ":" + lk.hue2 + ":" + c.tier + (c.vessel === "ghost" ? ":g" : "");
    if (c._cols && c._colKey === key) return c._cols;
    var body = SB.hsl(lk.hue, lk.sat / 100, lk.light / 100);
    if (c.vessel === "ghost") body = SB.mixC(body, [0.86, 0.94, 1], 0.7); // 4.37: a ghost (helpers3.js) is pale
    var second = SB.hsl(lk.hue2, Math.min(1, lk.sat / 100 + 0.1), Math.min(0.85, lk.light / 100 + 0.12));
    var belly = SB.mixC(body, [1, 0.97, 0.92], 0.55);
    var dark = SB.mixC(body, [0.1, 0.08, 0.12], 0.45);
    c._colKey = key;
    c._cols = { body: body, second: second, belly: belly, dark: dark, cheek: [1, 0.55, 0.62], white: [1, 1, 1], mouth: [0.25, 0.08, 0.12], horn: SB.mixC(second, [0.95, 0.9, 0.8], 0.6), pink: [1, 0.62, 0.74] };
    return c._cols;
  }

  // the drawn ground or water surface (the block tops in the voxel look)
  function GY(w, x, z) { return SB.World.groundY(w, x, z) + R.vdy(x, z); }
  var EXT = [0, 0, 0], EXT_GLOW = [0, 0.7, 0], HI = [[0, 0, 0, 1], [0, 0.7, 0, 1]];
  var SEL = [0.77, 1, 0.29], HOV = [1, 0.95, 0.55]; // hover: warm and bright, so it reads on grass and sand (K-0058)

  /* ---------------- creatures ---------------- */

  function drawCreature(c, alpha, t, game) {
    if (c._pov && R.camera.pov) return; // first person: you are this one
    if (!c.heldBy && !SB.World.isSeen(game.world, c.x, c.z)) return; // hidden under the fog of war
    var x = c.px + (c.x - c.px) * alpha, z = c.pz + (c.z - c.pz) * alpha;
    var y = c.y;
    if (c.py && Math.abs(c.y - c.py) < 2) y = c.py + (c.y - c.py) * alpha;
    if (R.voxel) { var vd = R.vdy(x, z); c._vdy = c._vdy == null || c.heldBy ? vd : c._vdy + (vd - c._vdy) * 0.3; y += c._vdy; } // the voxel look: up and down the blocks, with a little ease
    var cam = R.camera;
    if (Math.abs(x - cam.x) > cam.halfW * 1.4 + 3 || Math.abs(z - cam.z) > cam.halfH * 2.2 + 3) return;
    var lk = c.look, an = c.anim, cols = lookCols(c);
    var Rr = SB.Creature.radius(c) * (c.dying ? 1 - c.fade : 1);
    if (Rr <= 0.01) return;
    var mo = motion(c, x, y, z, t);
    if (R.pixel && SB.Pixel) {
      // pixel mode: a sprite painted from its genes (pixel.js), plus the 3D shadow, glow and selection ring
      R.shadow(x, z, Rr * 1.05 * (1 + Math.max(0, mo.sq) * 0.3), 0.3);
      if (R.hd) R.shadow(x, z, Rr * 0.62, 0.34); // hd: a tight, soft contact shadow right under the feet
      // up close (first person, the hd look, or "3D smols" on) a voxel model built from the same pixel art
      if (!(SB.Voxel && SB.Voxel.creature(c, x, y, z, t, mo))) SB.Pixel.creature(c, x, y, z, t, alpha);
      if (lk.glow > 0.5 && !c.far) R.light(x, y + Rr * 2, z, 3 + Rr * 4, 0.6, 0.55, 1);
      if (game.selectedId === c.id) { setBase(x, GY(game.world, x, z) + 0.03, z, t * 0.6, 1); part("p:ring", 0, 0, 0, 0, 0, 0, Rr * 1.6, Rr * 0.6, Rr * 1.6, SEL, [0, 0.9, 0]); }
      else if (game.hand.hoverId === c.id) hoverRing(c, x, z, Rr, t, game);
      return;
    }
    if (cam.pov && SB.Voxel && SB.Voxel.creature(c, x, y, z, t, mo)) { // first person: the voxel smol (fades up close instead of clipping)
      R.shadow(x, z, Rr * 1.05, 0.3);
      if (lk.glow > 0.5 && !c.far) R.light(x, y + Rr * 2, z, 3 + Rr * 4, 0.6, 0.55, 1);
      return;
    }
    var grump = c.species === "grump";
    // tribe and on: a face that shows the mood (an.face, held steady by creature.js); grown-ups (teen and
    // older) also lose the baby look: taller and slimmer, longer legs, smaller eyes with small pupils, brows
    var moody = !grump && c.tier >= 3, grown = moody && c.stage >= 2, face = moody ? an.face || "neutral" : null;
    var legs = lk.legs, legH = legs ? (0.35 + lk.legLen * 0.9) * (grown ? 1.2 : 1) : 0;
    var moving = c.moving || (c.action && c.action.phase === "go") || !!c.plan;
    var hop = 0, sq = mo.sq;
    if (!legs && moving && !c.asleep && c.onGround) {
      var hp = Math.abs(Math.sin(an.walk * 1.1));
      hop = hp * 0.45; sq += (1 - hp) * 0.14 - 0.07; // squash on the ground, stretch at the top of each hop
    } else if (legs && moving && !c.asleep && c.onGround) hop = (1 - Math.cos(an.walk * 3.2)) * 0.035; // a soft bob with each step
    var breath = Math.sin(an.bob) * (c.asleep ? 0.05 : 0.035);
    if (c.asleep) sq = Math.max(sq, 0.2);
    var ext = an.flash > 0 ? [0, lk.glow * 0.6, an.flash] : lk.glow ? [0, lk.glow * 0.6, 0] : EXT;
    var tierGlow = lk.glow;
    setBase(x, y + hop * Rr, z, mo.face, Rr, mo.ln * 0.9);
    var cy = 1 + legH;
    var bw = 0.85 + (lk.body - 0.8) * 0.55;
    var upright = grump ? 1.05 : (1 + Math.min(4, c.tier) * 0.06) * (grown ? 1.12 : 1);
    var sy = (1 + breath) * (1 - sq) * upright, sxz = bw * (1 + sq * 0.45) / Math.sqrt(upright);
    // shadow
    R.shadow(x, z, Rr * 1.1 * bw, 0.3 * (1 - hop * 0.5));

    // legs
    if (legs) {
      var sw = moving ? Math.sin(an.walk * 1.6) * 0.65 : 0, lr = 0.13 + lk.legLen * 0.05, ll = legH * 1.05;
      if (legs === 2) {
        part("p:limb", 0.36 * bw, cy - 0.35, 0, 0, Math.PI + sw, 0.06, lr, ll, lr, cols.dark, ext);
        part("p:limb", -0.36 * bw, cy - 0.35, 0, 0, Math.PI - sw, -0.06, lr, ll, lr, cols.dark, ext);
      } else {
        for (var li = 0; li < 4; li++) {
          var lx = (li & 1 ? -0.42 : 0.42) * bw, lz = li < 2 ? 0.35 : -0.35, ph = (li === 0 || li === 3) ? sw : -sw;
          part("p:limb", lx, cy - 0.3, lz, 0, Math.PI + ph, (li & 1 ? -0.1 : 0.1), lr, ll, lr, cols.dark, ext);
        }
      }
    }
    // body
    part("p:body", 0, cy, 0, 0, 0, 0, sxz, sy, sxz * 0.96, cols.body, ext);
    if (c.carrying != null) part("p:ball", 0, cy - 0.16 * sy, 0.36, 0, 0, 0, 0.8 * sxz, 0.78 * sy, 0.74, cols.belly, ext); // 4.37: a mother carrying her egg (helpers3.js) shows it
    // belly / spots / stripes
    if (lk.pattern === 1) part("p:ball", 0, cy - 0.12 * sy, 0.32, 0, 0, 0, 0.72 * sxz, 0.72 * sy, 0.66, cols.belly, ext);
    else if (lk.pattern === 2) {
      var sr = SB.rng(lk.spotsSeed);
      for (var si = 0; si < 5; si++) {
        var sa = sr() * 6.283, se = (sr() - 0.3) * 1.2;
        var px = Math.sin(sa) * Math.cos(se) * sxz, pz = Math.cos(sa) * Math.cos(se) * sxz * 0.96, py = Math.sin(se) * sy;
        if (pz > 0.55 && py > 0) continue; // keep the face clear
        part("p:ball", px * 0.97, cy + py * 0.97, pz * 0.97, 0, 0, 0, 0.17, 0.17, 0.17, cols.second, ext);
      }
    } else if (lk.pattern === 3) {
      for (var st = 0; st < 2; st++) part("p:ball", 0, cy + (st ? 0.3 : -0.05) * sy, -0.05, 0, 0, 0, sxz * 1.012, 0.09, sxz * 0.97, cols.second, ext);
    }
    // fluff
    if (lk.fluff) for (var fi = 0; fi < 7; fi++) { var fa = fi / 7 * 6.283 + 0.3; part("p:ball", Math.sin(fa) * 0.8 * sxz, cy - 0.45 * sy, Math.cos(fa) * 0.78 * sxz, 0, 0, 0, 0.3, 0.24, 0.3, cols.belly, ext); }
    // big head for thinkers
    var top = cy + 0.92 * sy, headY = cy;
    if (lk.head > 0.4 || c.tier >= 5) {
      var hs = 0.55 + Math.min(1, lk.head) * 0.45;
      part("p:body", 0, cy + 0.62 * sy, -0.05, 0, 0, 0, hs * bw, hs * 0.9, hs * bw, cols.body, ext);
      top = cy + 0.62 * sy + hs * 0.88; headY = cy + 0.35;
      if (lk.brainy) part("p:brain", 0, top - 0.12, -0.08, 0, 0, 0, hs * 0.62, hs * 0.5, hs * 0.66, cols.pink, [0, 0.25 + tierGlow * 0.5, ext[2]]);
    }
    // face: eyes look toward the attended thing
    var look = 0, tilt = 0;
    if (c.attn && c.attn.x != null) { look = SB.clamp(SB.angDiff(mo.face, Math.atan2(c.attn.x - x, c.attn.z - z)), -0.6, 0.6); }
    var es = 0.21 * lk.eyes * (c.stage === 0 ? 1.15 : 1) * (grown ? 0.72 : 1), blink = c.asleep ? 0.12 : 1 - an.blink * 0.9;
    if (face === "tired") blink *= 0.45; // heavy lids
    else if (face === "worried") blink *= 1.12; // eyes wide
    var eyY = headY + (grown ? 0.3 : 0.25) * sy, eyZ = 0.8 * sxz, eyX = (grown ? 0.3 : 0.34) * bw;
    var eyeTint = grump ? [1, 0.35, 0.3] : null, eyeExt = grump ? [0, 0.4 + SB.Render.env.night * 0.8, 0] : ext, eyeKey = grown ? "p:eye2" : "p:eye";
    part(eyeKey, eyX, eyY, eyZ - 0.06, look + 0.25, -0.1, 0, es, es * blink, es, eyeTint, eyeExt);
    part(eyeKey, -eyX, eyY, eyZ - 0.06, look - 0.25, -0.1, 0, es, es * blink, es, eyeTint, eyeExt);
    var mth = an.mouth, mh = mth === "open" || mth === "o" ? 0.1 : mth === "chew" ? 0.04 + Math.abs(Math.sin(t * 14)) * 0.07 : 0.045; // (was "mo", which hid the motion springs from the ears and antenna below)
    if (moody) faceParts(c, an, face, grown, headY, cy, sy, sxz, eyX, eyY, eyZ, es, cols, t);
    else part("p:mouth", 0, headY - 0.02 * sy, 0.9 * sxz, 0, 0, 0, mth === "frown" ? 0.1 : 0.13, mh, 0.08, null, EXT);
    if (grump) { part("p:cone", 0.07, headY - 0.07, 0.86 * sxz, 0, Math.PI, 0, 0.04, 0.09, 0.04, cols.white, EXT); part("p:cone", -0.07, headY - 0.07, 0.86 * sxz, 0, Math.PI, 0, 0.04, 0.09, 0.04, cols.white, EXT); }
    if (lk.cheeks && !grump && (!moody || face === "smile")) { part("p:ball", 0.5 * bw, headY + 0.03, 0.66 * sxz, 0, 0, 0, 0.11, 0.07, 0.06, cols.cheek, EXT); part("p:ball", -0.5 * bw, headY + 0.03, 0.66 * sxz, 0, 0, 0, 0.11, 0.07, 0.06, cols.cheek, EXT); }
    // ears
    var ear = lk.ears, wig = Math.sin(t * 3 + c.id) * 0.08 + SB.clamp(mo.sv * 0.025, -0.3, 0.3); // ears flop when it lands
    if (ear === 1) { part("p:cone", 0.42 * bw, top - 0.2, 0, 0, 0, -0.45 + wig, 0.2, 0.42, 0.14, cols.body, ext); part("p:cone", -0.42 * bw, top - 0.2, 0, 0, 0, 0.45 - wig, 0.2, 0.42, 0.14, cols.body, ext); }
    else if (ear === 2) { part("p:leaf", 0.25 * bw, top - 0.15, 0, 0, -0.2, -0.25 + wig, 0.28, 0.85, 0.3, cols.second, ext); part("p:leaf", -0.25 * bw, top - 0.15, 0, 0, -0.2, 0.25 - wig, 0.28, 0.85, 0.3, cols.second, ext); }
    else if (ear === 3) { part("p:ball", 0.5 * bw, top - 0.2, -0.05, 0, 0, 0, 0.22, 0.22, 0.12, cols.second, ext); part("p:ball", -0.5 * bw, top - 0.2, -0.05, 0, 0, 0, 0.22, 0.22, 0.12, cols.second, ext); }
    else if (ear === 4) { part("p:leaf", 0.55 * bw, headY + 0.25, -0.1, 1.2, 0, -1.1 + wig, 0.35, 0.55, 0.3, cols.body, ext); part("p:leaf", -0.55 * bw, headY + 0.25, -0.1, -1.2, 0, 1.1 - wig, 0.35, 0.55, 0.3, cols.body, ext); }
    if (lk.antenna || grump) {
      var arx = -0.3 - mo.ln * 1.6 - mo.sv * 0.02; // the antenna trails behind the lean and springs back
      part("p:limb", 0.12, top - 0.08, 0.05, 0, arx, -0.25, 0.025, 0.45, 0.025, cols.dark, ext);
      part("p:ball", 0.12 + Math.sin(0.25) * 0.45, top - 0.08 + Math.cos(arx) * 0.45, 0.05 + Math.sin(arx) * 0.45, 0, 0, 0, 0.09, 0.09, 0.09, grump ? [0.9, 0.3, 1] : SEL, [0, 0.6, 0]);
    }
    if (lk.horns) { part("p:cone", 0.25, top - 0.15, 0.15, 0, 0.35, -0.3, 0.09, 0.32, 0.09, cols.horn, ext); part("p:cone", -0.25, top - 0.15, 0.15, 0, 0.35, 0.3, 0.09, 0.32, 0.09, cols.horn, ext); }
    if (grump) for (var gs = 0; gs < 4; gs++) part("p:cone", 0, cy + 0.6 - gs * 0.28, -0.55 - gs * 0.12 + gs * 0.05, 0, -0.5 - gs * 0.35, 0, 0.12, 0.3, 0.12, cols.dark, ext);
    // fins and wings
    if (lk.fins) {
      part("p:leaf", 0, cy + 0.65 * sy, -0.35, 0, -0.5, 0, 0.35, 0.5, 0.3, cols.second, ext);
      part("p:leaf", 0.8 * sxz, cy - 0.1, -0.1, 1.57, 0, -1.2 - Math.sin(t * 4 + c.id) * 0.2, 0.3, 0.45, 0.3, cols.second, ext);
      part("p:leaf", -0.8 * sxz, cy - 0.1, -0.1, -1.57, 0, 1.2 + Math.sin(t * 4 + c.id) * 0.2, 0.3, 0.45, 0.3, cols.second, ext);
    }
    if (lk.wings) {
      var flap = Math.sin(t * (c.tier >= 6 ? 3 : 1.5) + c.id) * 0.35;
      part("p:leaf", 0.3, cy + 0.2, -0.6, 0.6, -0.4, -0.9 - flap, 0.7, 1.2, 0.3, SB.mixC(cols.second, [1, 1, 1], 0.4), [0, tierGlow * 0.4, ext[2]]);
      part("p:leaf", -0.3, cy + 0.2, -0.6, -0.6, -0.4, 0.9 + flap, 0.7, 1.2, 0.3, SB.mixC(cols.second, [1, 1, 1], 0.4), [0, tierGlow * 0.4, ext[2]]);
    }
    // tail
    var tl = lk.tail, wag = Math.sin(t * (moving ? 9 : 3) + c.id) * 0.35 - mo.ln * 0.8;
    if (tl === 1) part("p:ball", 0, cy - 0.35, -0.92 * sxz, 0, 0, 0, 0.18, 0.18, 0.18, cols.second, ext);
    else if (tl === 2) { part("p:limb", 0, cy - 0.3, -0.85 * sxz, wag, -2.2, 0, 0.07, 0.65, 0.07, cols.body, ext); }
    else if (tl === 3) part("p:ball", Math.sin(wag) * 0.1, cy - 0.15, -1.0 * sxz, 0, 0, 0, 0.3, 0.3, 0.3, cols.belly, ext);
    // arms
    // culture shows on the body: tribe headbands with a feather, builder tool belts
    if (!grump && c.tier >= 3 && c.tier < 6) {
      var hbY = lk.head > 0.4 || c.tier >= 5 ? top - 0.35 : cy + 0.62 * sy;
      var hbR = (lk.head > 0.4 || c.tier >= 5 ? (0.55 + Math.min(1, lk.head) * 0.45) * 0.86 : 0.8 * sxz);
      part("p:ring", 0, hbY, 0, 0, -0.12, 0, hbR, 0.6, hbR, c.tier >= 4 ? [0.85, 0.35, 0.3] : [0.95, 0.75, 0.25], ext);
      part("p:leaf", -hbR * 0.7, hbY + 0.05, -hbR * 0.55, -0.6, -0.5, 0.35, 0.22, 0.6, 0.3, c.tier >= 4 ? [0.3, 0.75, 0.95] : [1, 0.45, 0.35], ext);
    }
    if (!grump && c.tier >= 4) {
      part("p:ring", 0, cy - 0.32 * sy, 0, 0, 0, 0, 0.93 * sxz, 0.8, 0.93 * sxz, [0.5, 0.33, 0.2], ext);
      part("p:ball", -0.45 * sxz, cy - 0.38 * sy, -0.65 * sxz, 0, 0, 0, 0.22, 0.2, 0.16, [0.62, 0.42, 0.25], ext);
    }
    if (lk.arms) {
      var holding = c.holding != null, armL = 0.42 + lk.armLen * 0.55, ar = 0.12;
      var swing = moving ? Math.sin(an.walk * 1.6) * 0.5 : 0, work = c.plan || (c.action && c.action.phase === "do" && (c.action.verb === SB.V.use || c.action.verb === SB.V.pickup));
      var wave = an.wave > 0 ? Math.sin(t * 9) * 0.4 : 0;
      var rA = holding ? -1.25 + (work ? Math.sin(t * 10) * 0.3 : 0) : Math.PI + swing, lA = holding ? -1.1 : Math.PI - swing;
      if (an.wave > 0) { rA = -2.6 + wave; lA = -2.6 - wave; }
      part("p:limb", 0.8 * sxz, cy + 0.05, 0.05, 0, rA, 0.25, ar, armL, ar, cols.body, ext);
      part("p:limb", -0.8 * sxz, cy + 0.05, 0.05, 0, lA, -0.25, ar, armL, ar, cols.body, ext);
    }
    // what it has on (wear.js W.look), in the smooth 3D look: a hat on top and a band of cloth round the middle
    var WL = !grump && SB.Wear && SB.Wear.look ? SB.Wear.look(c) : null;
    if (WL && WL.head) { var wsh = WL.head.sh, wtall = wsh === "cone" || wsh === "tall"; part(wsh === "band" ? "p:ring" : wtall ? "p:cone" : "p:ball", 0, top - (wtall ? 0.05 : 0.12), 0, 0, 0, 0, wtall ? 0.3 : 0.52 * bw, wtall ? 0.6 : wsh === "band" ? 0.8 : 0.3, wtall ? 0.3 : 0.52 * bw, c01(WL.head.col), ext); }
    if (WL && WL.body) part("p:ring", 0, cy - 0.1 * sy, 0, 0, 0, 0, 0.97 * sxz, 2.4, 0.97 * sxz, c01(WL.body.col), ext);
    // halo
    if (lk.halo) part("p:halo", 0, top + 0.35 + Math.sin(t * 2 + c.id) * 0.05, 0, t * 0.5, 0.15, 0, 0.42, 0.42, 0.42, [1, 0.92, 0.55], [0, 1, 0]);
    if (tierGlow > 0.5 && !c.far) R.light(x, y + Rr * 2, z, 3 + Rr * 4, 0.6, 0.55, 1);
    // selection ring
    if (game.selectedId === c.id) {
      setBase(x, GY(game.world, x, z) + 0.03, z, t * 0.6, 1);
      part("p:ring", 0, 0, 0, 0, 0, 0, Rr * 1.6, Rr * 0.6, Rr * 1.6, SEL, [0, 0.9, 0]);
    } else if (game.hand.hoverId === c.id) hoverRing(c, x, z, Rr, t, game);
  }
  function c01(v) { return [v[0] / 255, v[1] / 255, v[2] / 255]; }
  // 4.36: a little diamond over your own smol, coloured by its mood
  var MOODC = { smile: [0.35, 0.95, 0.35], neutral: [0.75, 0.95, 0.3], tired: [0.45, 0.6, 1], sad: [0.3, 0.45, 1], worried: [1, 0.7, 0.2], angry: [1, 0.25, 0.2], sick: [0.7, 0.4, 0.9] };
  B.moodCol = function (c) {
    var ch = c.chem || {}, f = c.asleep ? "tired" : (c.anim && c.anim.face) || (ch.fear > 0.5 ? "worried" : ch.sick > 0.5 ? "sick" : ch.hunger > 0.75 ? "sad" : ch.tired > 0.8 ? "tired" : "smile");
    return MOODC[f] || MOODC.neutral;
  };
  // where the marker sits: over the head, wherever the smol was last drawn
  B.markerAt = function (c, t) { var m = c._mo; return [m ? m.x : c.x, (m ? m.y : c.y) + (c._vxH || SB.Creature.radius(c) * 3) + 0.3 + Math.sin(t * 2.4) * 0.03, m ? m.z : c.z]; };
  function marker(c, t) {
    var p = B.markerAt(c, t), col = B.moodCol(c);
    setBase(p[0], p[1], p[2], t * 1.4, 1);
    part("p:cone", 0, 0, 0, 0, 0, 0, 0.09, 0.14, 0.09, col, [0, 0.7, 0]);
    part("p:cone", 0, 0, 0, 0, Math.PI, 0, 0.09, 0.14, 0.09, col, [0, 0.7, 0]);
  }
  // the smol a press of the hand would pick up (K-0057): a white ring that breathes a little
  function hoverRing(c, x, z, Rr, t, game) {
    var k = 2.1 + Math.sin(t * 6) * 0.18;
    setBase(x, GY(game.world, x, z) + 0.04, z, -t * 0.8, 1);
    Rr = Math.max(Rr, 0.3); // a blob's ring was too small to see (K-0058)
    part("p:ring", 0, 0, 0, 0, 0, 0, Rr * k, Rr * 0.6, Rr * k, HOV, [0, 0.6, 0]);
  }

  // brows and mouth for a tribe-and-on face (3D look). Brows tilt with the mood (angry: in and down; sad,
  // worried, sick: in and up); the mouth is a smile only when it feels good, a flat line at rest
  var BROW_TILT = { angry: 0.55, sad: -0.45, worried: -0.5, sick: -0.4, smile: -0.08 }; // rz of the brow over +x: > 0 lifts its outer end
  function faceParts(c, an, face, grown, headY, cy, sy, sxz, eyX, eyY, eyZ, es, cols, t) {
    var mood = an.emote === "sad" || an.emote === "ouch" || an.emote === "sick" ? "sad" : an.emote === "happy" || an.emote === "love" || an.emote === "yum" || an.emote === "proud" ? "smile" : face;
    var eating = c.action && c.action.verb === SB.V.eat && c.action.phase === "do";
    if (c.asleep) mood = "sleep";
    // brows (grown-ups always have them; babies only when they feel strongly)
    var tilt = BROW_TILT[mood] || 0, strong = mood === "angry" || mood === "sad" || mood === "worried" || mood === "sick";
    if (grown || strong) {
      var bc = c.stage >= 4 ? [0.92, 0.92, 0.9] : strong ? [0.1, 0.07, 0.1] : SB.mixC(cols.dark, [0.1, 0.07, 0.1], 0.4);
      var byy = eyY + es * (mood === "smile" ? 1.35 : 1.15) + (mood === "worried" ? 0.03 : 0), bz = eyZ - 0.04;
      part("p:ball", eyX, byy, bz, 0.25, -0.15, tilt, es * 0.95, 0.032, 0.05, bc, EXT);
      part("p:ball", -eyX, byy, bz, -0.25, -0.15, -tilt, es * 0.95, 0.032, 0.05, bc, EXT);
    }
    // mouth
    // on the body's surface (the old mouth sat just inside it), a little below the middle of the face
    var my = headY - 0.1 * sy, dy = (my - cy) / sy, mz = 0.96 * sxz * Math.sqrt(Math.max(0, 1 - dy * dy)) + 0.012;
    if (eating) part("p:mouth", 0, my, mz, 0, 0, 0, 0.11, 0.04 + Math.abs(Math.sin(t * 14)) * 0.07, 0.08, null, EXT);
    else if (mood === "smile") part("p:smile", 0, my - 0.04, mz, 0, -0.15, 0, 0.24, 0.24, 0.24, null, EXT);
    else if (mood === "sad" || mood === "sick") part("p:smile", 0, my + 0.03, mz, 0, -0.15, Math.PI, 0.2, 0.2, 0.2, null, EXT);
    else if (mood === "worried") part("p:mouth", 0, my, mz, 0, 0, 0, 0.06, 0.08, 0.08, null, EXT);
    else if (mood === "sleep") part("p:mouth", 0, my, mz, 0, 0, 0, 0.05, 0.05, 0.08, null, EXT);
    else part("p:mouth", 0, my, mz, 0, 0, 0, mood === "angry" ? 0.13 : 0.1, 0.022, 0.08, null, EXT); // neutral, tired, angry: a flat line
    if (mood === "sick") { var gx = eyX + 0.14; part("p:ball", gx, headY + 0.03, 0.68 * sxz, 0, 0, 0, 0.1, 0.06, 0.06, [0.5, 0.78, 0.4], EXT); part("p:ball", -gx, headY + 0.03, 0.68 * sxz, 0, 0, 0, 0.1, 0.06, 0.06, [0.5, 0.78, 0.4], EXT); } // a little green
  }

  /* ---------------- items ---------------- */

  function drawItems(game, t) {
    var its = game.world.items, cam = R.camera, zoomFar = cam.zoom > 30;
    var Pz = SB.Possess, me = cam.pov && Pz && Pz.active && Pz.c ? Pz.c.id : null;
    for (var i = 0; i < its.length; i++) {
      var o = its[i];
      if (o.inBag && o.heldBy != null) continue;
      if (me != null && o.heldBy === me) continue; // art-1130 (QA round 5): in first person what you carry sat as a big card in front of the eye; the hotbar shows it
      if (o.heldBy == null && !SB.World.isSeen(game.world, o.x, o.z)) continue;
      if (Math.abs(o.x - cam.x) > cam.halfW * 1.4 + 2 || Math.abs(o.z - cam.z) > cam.halfH * 2.2 + 2) continue;
      if (zoomFar && !o.heldBy && o.kind !== "egg" && !K[o.kind].glow) continue;
      var def = K[o.kind], s = 1, rx = 0, rz = 0, ry = o.rot || 0, y = o.y + R.vdy(o.x, o.z);
      var ext = def.glow ? EXT_GLOW : EXT;
      // things lying about to pick up read from the god view: a bit bigger, a slow bob, and (in the shader) a
      // bright rim, a glint every few seconds and an outline (pixel look) or a dark shell (3D look)
      var loose = o.heldBy == null && !o.inBag && !o.onBelt && !(o.data && o.data.pod);
      if (loose) {
        s = o.kind === "egg" ? 1.1 : 1.3;
        if (!def.critter && o.kind !== "egg" && o.onGround !== false) y += 0.015 + (Math.sin(t * 2.2 + o.id * 1.7) * 0.5 + 0.5) * 0.035;
        ext = HI[def.glow ? 1 : 0];
      }
      if (o.kind === "egg") {
        var wob = (o.data.wobble || 0) * Math.sin(t * 22) * 0.25;
        rz = wob; s = 1 + (o.data.progress || 0) * 0.15;
        var eg = o.data.genome, tint = eg && eg.genes ? SB.mixC([1, 1, 1], SB.hsl(eg.genes.hue * 360, 0.6, 0.7), 0.35) : null;
        if (o.data.starter && !o.data.progress) ext = [0, 0.25 + Math.sin(t * 3) * 0.15, 0, loose ? 1 : 0];
        if (o.data.pod && R.voxel && o.heldBy == null) { // the voxel look: the pod sits half-buried in its crater, wreckage all round
          y -= 0.28;
          SB.Vox.debris(o.x, o.z, o.id, 0.8).forEach(function (d) { R.instTRS(d.key, d.x, R.gh(d.x, d.z) - 0.02, d.z, d.rot, d.s); });
        }
        setBase(o.x, y, o.z, ry, 1);
        if (o.data.pod) { // the escape pod: rattles when you tap it, smokes until it opens
          part("i:pod", 0, 0, 0, 0.6, 0, rz * 0.4, 1.1, 1.1, 1.1, null, o.data.progress ? [0, 0.2 + o.data.progress * 0.5, 0] : ext);
          if (SB.FX && Math.random() < 0.06) SB.FX.burst("smoke", o.x + 0.2, y + 0.8, o.z, 1, { r: 0.2 });
        } else if (!(R.hd && SB.HD.item(o, o.x, y, o.z, s, tint, ext[1]))) part("i:egg", 0, 0, 0, 0, 0, rz, s, s, s, tint, ext);
        if (o.data.starter || o.data.wild) R.light(o.x, y + 0.6, o.z, 2.5, 1, 0.9, 0.6);
      } else {
        if (def.critter === "fly") rx = Math.sin(t * 18 + o.id) * 0.4;
        if (o.onBelt) { ry = o.rot; rz = 1.2; }
        setBase(o.x, y, o.z, ry, 1);
        // hd look: a drawn sprite instead of the mesh, when there is one (hd.js)
        // art-1130: animals in first person are small voxel models (voxel.js VX.critter), not cards
        if (def.an && cam.pov && o.heldBy == null && SB.Voxel && SB.Voxel.critter && SB.Voxel.critter(o, def, o.x, y, o.z, t)) { /* drawn */ }
        else if (!(R.hd && SB.HD.item(o, o.x, y, o.z, s, o.data.rotten ? [0.55, 0.6, 0.4] : null, ext[1]))) part("i:" + o.kind, 0, 0, 0, 0, rx, rz, s, s, s, o.data.rotten ? [0.55, 0.6, 0.4] : null, ext);
        // 4.36: a pet in a hat (wardrobe3.js)
        var ph = o.data.hat && SB.Wear && SB.Wear.HATS[o.data.hat];
        if (ph) part(ph[1] === "band" ? "p:ring" : "p:cone", 0, (o.r || 0.15) * 1.7 * s, 0, 0, 0, 0, 0.09, ph[1] === "band" ? 0.5 : 0.15, 0.09, c01(SB.Wear.rgb(ph[2])), EXT);
      }
      if (!o.heldBy && cam.zoom < 26) R.shadow(o.x, o.z, (o.r || 0.15) * 1.25 * s, 0.26);
      if (o.kind === "torch") R.light(o.x, y + 0.5, o.z, 4.5, 1, 0.6, 0.25);
      else if (def.glow && SB.Render.env.night > 0.3) R.light(o.x, y + 0.3, o.z, 1.6, 0.4, 0.8, 1);
    }
  }

  /* ---------------- structures (moving / unfinished parts) ---------------- */

  // a hut with someone home: smoke curls from the chimney (on cold days and at night) and the window throws
  // a warm glow on the ground after dark
  function hutLife(game, s, gy) {
    var cs = game.creatures, home = false, env = SB.Render.env;
    for (var i = 0; i < cs.length && !home; i++) { var c = cs[i]; if (c.alive && c.species === "smol" && Math.abs(c.x - s.x) < 2.2 && Math.abs(c.z - s.z) < 2.2) home = true; }
    if (!home) return;
    var ca = Math.cos(s.rot || 0), sa = Math.sin(s.rot || 0), sc = s.s || 1;
    if ((env.night > 0.3 || game.world.season === 3 || game.world.season === 2) && SB.FX && Math.random() < 0.035) SB.FX.burst("smoke", s.x + (-0.4 * ca - 0.34 * sa) * sc, gy + 1.9 * sc, s.z + (0.4 * sa - 0.34 * ca) * sc, 1, { scale: 0.7 });
    if (env.night > 0.5) R.light(s.x + 0.6 * sa, gy + 0.5, s.z + 0.6 * ca, 2.8, 1, 0.68, 0.32);
  }
  function drawStructures(game, t) {
    var sts = game.world.structures, cam = R.camera, w = game.world;
    for (var i = 0; i < sts.length; i++) {
      var s = sts[i];
      if (Math.abs(s.x - cam.x) > cam.halfW * 1.4 + 6 || Math.abs(s.z - cam.z) > cam.halfH * 2.2 + 6) continue;
      var gy = R.gh(s.x, s.z);
      if (!s.done) {
        var tot = 0, left = 0;
        for (var k in SK[s.kind].cost) { tot += SK[s.kind].cost[k]; left += s.need[k] || 0; }
        var prog = (tot ? (1 - left / tot) * 0.6 : 0.6) + Math.min(1, s.work / SK[s.kind].work) * 0.4;
        if (prog > 0.02) { setBase(s.x, gy, s.z, s.rot || 0, 1); part("s:" + s.kind, 0, 0, 0, 0, 0, 0, 1, 0.1 + prog * 0.9, 1, [0.85, 0.8, 0.7], EXT); }
        continue;
      }
      // 4.36: what wardrobe3.js hangs on a building: a tribe's roof piece, a chosen skin, a mural, a scarecrow's look,
      // a stand's clothes, a banner's mark, glow lichen, and a grave's light in the colour of how its smol died
      var dx = SB.Wardrobe && SB.Wardrobe.deco ? SB.Wardrobe.deco(game, s) : null;
      if (dx) {
        setBase(s.x, gy, s.z, s.rot || 0, s.s || 1);
        for (var di = 0; di < dx.length; di++) {
          var q = dx[di];
          if (q[0] === "light") { if (SB.Render.env.night > 0.3) R.light(s.x, gy + q[1], s.z, q[2], q[3], q[4], q[5]); }
          else if (!q[11] || SB.Render.env.night > 0.3) part(q[0], q[1], q[2], q[3], q[4], q[5], 0, q[6], q[7], q[8], q[9], q[10] ? EXT_GLOW : EXT);
        }
      }
      if ((s.kind === "campfire" || s.kind === "kiln") && s.data.lit) {
        var f = 0.55 + s.data.fuel * 0.6, fl = 1 + Math.sin(t * 13 + s.id) * 0.12 + Math.sin(t * 7.3) * 0.08, fin = 1;
        setBase(s.x, gy + (s.kind === "kiln" ? 0.15 : 0.05), s.z, t * 2, 1);
        if (s.kind === "campfire" && cam.pov) { // art-1130: up close, a fire of separate tongues that each flicker and sway, on a bed of glowing coals
          part("p:ball", 0, 0.02, 0, 0, 0, 0, 0.36 * f, 0.07, 0.36 * f, [1, 0.32 + 0.08 * Math.sin(t * 5 + s.id), 0.08], [0, 0.9, 0]);
          // (QA phone round 3: with the eye inside the fire the tongues filled the screen flat yellow. They sink into
          // the coals as the eye comes within reach of them, and are gone with the eye inside the fire)
          var fe = cam.eye ? Math.hypot(cam.eye[0] - s.x, cam.eye[2] - s.z) : 9;
          fin = SB.clamp01((fe - 0.45 - 0.3 * f) / 0.7);
          for (var ft = 0; ft < 5 && fin > 0.03; ft++) {
            var fa = ft * 1.257 + s.id, fr = ft ? 0.13 * f : 0, fk = 0.75 + 0.25 * Math.sin(t * (9 + ft * 2.3) + ft * 1.7) + 0.12 * Math.sin(t * 17.1 + ft);
            part("s:flame", Math.cos(fa) * fr, 0, Math.sin(fa) * fr, fa + t * 0.5, Math.sin(t * 3.1 + ft) * 0.12, Math.sin(t * 2.3 + ft * 2) * 0.14, f * (ft ? 0.5 : 0.7), f * (ft ? 1.0 : 1.45) * fk * fin, f * (ft ? 0.5 : 0.7), null, [0, 0.15, 0]); // (QA round 7: taller, so a new fire reads over its logs and stones by day)
          }
        } else if (s.kind === "campfire") { part("s:flame", 0, 0, 0, 0, 0, 0, f, f * fl, f, null, [0, 0.15, 0]); part("s:flame", 0.12, 0, -0.08, 1.3, 0, 0.15, f * 0.6, f * 0.8 * (2 - fl), f * 0.6, null, [0, 0.15, 0]); }
        else part("s:flame", 0, 0.05, 0.72, 0, 0, 0, 0.5, 0.45 * fl, 0.4, null, [0, 0.15, 0]);
        if (cam.pov && s.kind === "campfire") R.light(s.x, gy + 0.7, s.z, (6 + s.data.fuel * 2.5) * (0.94 + 0.06 * fl), 0.7 * (0.55 + 0.45 * fin), 0.34 * (0.55 + 0.45 * fin), 0.12); // art-1130: first-person nights are darker, so the fire is the warm pool that matters
        else R.light(s.x, gy + 0.9, s.z, s.kind === "kiln" ? 4 : 5 + s.data.fuel * 2.5, 0.6, 0.33, 0.13); // 4.36: was 1, 0.58, 0.25: it washed green ground to neon yellow
      }
      if (s.kind === "hut") hutLife(game, s, gy);
      if (s.kind === "windmill") { setBase(s.x, gy, s.z, s.rot || 0, 1); part("s:blades", 0, 2.6, 0.75, 0, 0, t * (0.8 + w.weather.wind * 2), 1, 1, 1, null, EXT); }
      if (s.kind === "spire") { R.light(s.x, gy + 7, s.z, 14, 0.7, 0.9, 1); }
      if (s.kind === "totem" && SB.Render.env.night > 0.5) R.light(s.x, gy + 1.5, s.z, 2, 0.8, 0.7, 1);
    }
    // burning trees
    (w.burning || []).forEach(function (n) {
      if (Math.abs(n.x - cam.x) > cam.halfW * 1.4 + 6 || Math.abs(n.z - cam.z) > cam.halfH * 2.2 + 6) return;
      var gy2 = R.gh(n.x, n.z), fl2 = 1 + Math.sin(t * 11 + n.id) * 0.15;
      setBase(n.x, gy2 + 1.2 * n.s, n.z, t * 1.5 + n.id, 1);
      part("s:flame", 0, 0, 0, 0, 0, 0, 1.6 * n.s, 2.2 * n.s * fl2, 1.6 * n.s, null, [0, 0.2, 0]);
      R.light(n.x, gy2 + 2, n.z, 9, 1, 0.5, 0.2);
    });
    // glowing plants light up the night
    if (SB.Render.env.night > 0.4) {
      SB.World.eachNodeNear(w, cam.x, cam.z, Math.max(cam.halfW, cam.halfH) + 4, function (n) {
        if (n.kind === "shroomtree" || n.kind === "crystals") R.light(n.x, SB.World.heightAt(w, n.x, n.z) + 1.5, n.z, 3.5, n.kind === "crystals" ? 0.5 : 0.7, 0.55, 1);
      });
    }
  }

  /* ---------------- per-frame hook ---------------- */

  R.addHook(function (game, alpha) {
    if (!game) return;
    var t = R.time();
    drawStructures(game, t);
    drawItems(game, t);
    var cs = game.creatures;
    var Mi = SB.Mine;
    for (var i = 0; i < cs.length; i++) if (cs[i].alive || cs[i].dying) {
      drawCreature(cs[i], alpha, t, game);
      if (Mi && Mi.is && cs[i].alive && Mi.is(game, cs[i]) && !(cs[i]._pov && R.camera.pov) && SB.World.isSeen(game.world, cs[i].x, cs[i].z)) marker(cs[i], t);
    }
    // 4.36: the float on the water while a line is out, in the style the catch count has earned (wardrobe3.js)
    var Hv = SB.Harvest, ln = Hv && Hv.line && Hv.line();
    if (ln && ln.wx != null && Hv.RODS && Hv.RODS[ln.tool]) {
      var bs = SB.Wardrobe && SB.Wardrobe.bobber ? SB.Wardrobe.bobber(game) : null, bite = ln.phase === "bite";
      setBase(ln.wx, SB.World.groundY(game.world, ln.wx, ln.wz) + (bite ? -0.05 + Math.sin(t * 20) * 0.03 : Math.sin(t * 2) * 0.015), ln.wz, 0, 1);
      part("p:ball", 0, 0.03, 0, 0, 0, 0, 0.07, 0.07, 0.07, bs ? bs[1] : [0.9, 0.25, 0.2], bs && bs[2] ? EXT_GLOW : EXT);
      part("p:ball", 0, 0.09, 0, 0, 0, 0, 0.04, 0.04, 0.04, [1, 1, 1], EXT);
    }
    var bd = game.bodies; if (bd) for (var bi = 0; bi < bd.length; bi++) if (!bd[bi].gone2 && !bd[bi].away) drawCreature(bd[bi], alpha, t, game); // the dead, waiting for their funeral
    // the god hand's ground marker
    var h = game.hand;
    if (h.visible && h.marker) {
      setBase(h.x, GY(game.world, h.x, h.z) + 0.03, h.z, t, 1);
      part("p:ring", 0, 0, 0, 0, 0, 0, 0.35, 0.2, 0.35, h.tool === "tap" ? [1, 0.4, 0.4] : h.tool === "tickle" ? [1, 0.6, 0.8] : SEL, [0, 0.9, 0]);
    }
    // K-0060: in a smol's body at night, a soft light around it so the ground reads; in a chase, a glow on the way to
    // safety (povhud.js stands the pillar of light over it, where fog and cliffs can't hide it)
    var P = SB.Possess, pc = P && P.active && P.c;
    if (pc && pc.alive) {
      if (R.env && R.env.night > 0.25) R.light(pc.x, GY(game.world, pc.x, pc.z) + 1.4, pc.z, 4.5, 0.36, 0.33, 0.3); // art-1130: a soft glow at your feet, not a daylit circle (was 6.5 at 0.78, 0.72, 0.6)
      var goal = P.safeGoal && P.safeGoal();
      if (goal) {
        var gy = GY(game.world, goal.x, goal.z), pu = 0.85 + 0.15 * Math.sin(t * 4), bt = goal.fire ? [1, 0.35, 0.08] : [1, 0.62, 0.05]; // K-0068: deep gold, not cream
        if (!goal.fire) R.light(goal.x, gy + 2.5, goal.z, 7, 1, 0.82, 0.4); // (art-1130: a fire already lights itself; doubled, the night ground round it glowed day-bright)
        // K-0066: a beacon standing in the world, not just an arrow on the screen: a pillar of light 14 m up, and a ring on the ground
        setBase(goal.x, gy, goal.z, t * 0.6, 1);
        // art-1130 (QA round 5: a flat yellow column filled a third of the screen beside the nest): the pillar thins
        // away as you reach it, gone inside 2.5 m (where povhud's beam hides too); the ring on the ground stays
        var bc = R.camera, bk = bc.pov && bc.eye ? SB.clamp01((Math.hypot(bc.eye[0] - goal.x, bc.eye[2] - goal.z) - 2.5) / 4) : 1;
        if (bk > 0.02) {
          part("p:beacon", 0, 0, 0, 0, 0, 0, 0.6 * pu * bk, 14, 0.6 * pu * bk, bt, [0, 1, 0]);
          part("p:beacon", 0, 0, 0, 0, 0, 0, 0.2 * bk, 14.2, 0.2 * bk, [1, 0.97, 0.8], [0, 1, 0]); // a white-hot core
        }
        part("p:halo", 0, 0.15, 0, 0, 0, 0, 1.6 * pu, 1, 1.6 * pu, bt, [0, 1, 0]);
        part("p:halo", 0, 14, 0, 0, 0, 0, 0.9, 1, 0.9, bt, [0, 1, 0]);
      }
    }
  });

  /* ---------------- overlay ---------------- */

  var EMOTE = { happy: "✨", love: "💕", ouch: "💢", sad: "💧", huh: "❓", idea: "💡", zzz: "💤", yum: "😋", sick: "🤢", angry: "😠", proud: "⭐", pray: "🙏" };
  var NEED_EMOJI = {};
  SB.DRIVES.forEach(function (d, i) { NEED_EMOJI[d] = SB.DRIVE_EMOJI[i]; });
  var pp = {};
  B.labels = true;

  // a chunky pixel box: 2px dark border with notched corners, like the sprites' outlines
  function pxBox(ctx, x, y, w, h, fill, line) {
    ctx.fillStyle = line;
    ctx.fillRect(x + 2, y, w - 4, h); ctx.fillRect(x, y + 2, w, h - 4); ctx.fillRect(x + 1, y + 1, w - 2, h - 2);
    ctx.fillStyle = fill;
    ctx.fillRect(x + 3, y + 2, w - 6, h - 4); ctx.fillRect(x + 2, y + 3, w - 4, h - 6);
  }
  B.pxBox = pxBox;
  var FONT = "Pixelify, ui-rounded, system-ui, sans-serif";
  B.FONT = FONT;
  // wrap a line of speech into at most 3 lines of ~200px
  function wrap(ctx, text, maxW) {
    var words = String(text).split(" "), lines = [], cur = "";
    for (var i = 0; i < words.length; i++) {
      var t = cur ? cur + " " + words[i] : words[i];
      if (cur && ctx.measureText(t).width > maxW) { lines.push(cur); cur = words[i]; } else cur = t;
    }
    if (cur) lines.push(cur);
    if (lines.length > 3) { lines.length = 3; lines[2] += "…"; }
    return lines;
  }
  function bubble(ctx, x, y, text, kind) {
    ctx.font = "700 14px " + FONT;
    var lines = wrap(ctx, text, 210), lw = 0;
    for (var li = 0; li < lines.length; li++) lw = Math.max(lw, ctx.measureText(lines[li]).width);
    var w = Math.round(lw + 18), h = 8 + lines.length * 16;
    var bx = Math.round(x - w / 2), by = Math.round(y - h - 8);
    var fill = kind === "babble" ? "#e9e4f2" : kind === "think" ? "#d8d2ea" : "#fbf8f0", line = "#1a1222";
    pxBox(ctx, bx, by, w, h, fill, line);
    // the little tail, in steps
    x = Math.round(x);
    ctx.fillStyle = line; ctx.fillRect(x - 5, by + h - 2, 10, 4); ctx.fillRect(x - 3, by + h + 2, 6, 2); ctx.fillRect(x - 1, by + h + 4, 2, 2);
    ctx.fillStyle = fill; ctx.fillRect(x - 3, by + h - 3, 6, 4); ctx.fillRect(x - 1, by + h + 1, 2, 2);
    if (kind === "think") { ctx.fillStyle = line; ctx.fillRect(x - 3, by + h - 2, 2, 2); ctx.fillRect(x + 1, by + h - 2, 2, 2); }
    ctx.fillStyle = "#1a1222"; ctx.textAlign = "center"; ctx.textBaseline = "middle";
    for (var lj = 0; lj < lines.length; lj++) SB.Icons.fillText(ctx, lines[lj], x, by + 4 + 8 + lj * 16 + 1, 14);
    return h;
  }

  R.addOverlay(function (ctx, W, H, game) {
    if (!game) return;
    var cam = R.camera, t = R.time(), cs = game.creatures, zoom = cam.zoom;
    var showNames = zoom < 16;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    // art-1130 (QA round 4: name tags floated with no body when a smol stood behind a trunk): in first person,
    // the trunks and big rocks round the eye, as circles on the ground, so a label whose owner is hidden is skipped
    var blk = null;
    if (cam.pov && cam.eye) {
      blk = [];
      var NKb = SB.NODES, SvB = SB.Surv;
      SB.World.eachNodeNear(game.world, cam.eye[0], cam.eye[2], 20, function (n) {
        if (n.state === "gone" || !NKb || !NKb[n.kind]) return;
        var r = NKb[n.kind].r * (n.s || 1), tree = SvB && SvB.isTree && SvB.isTree(n) && n.state !== "stump";
        if (tree) r = Math.min(r, 0.35); else if (r < 0.45) return; else r *= 0.8;
        blk.push(n.x, n.z, r);
      });
    }
    function hidden(x, z) { // is the line from the eye to (x, z) cut by a trunk or rock (not one the thing stands against)?
      if (!blk) return false;
      var ex = cam.eye[0], ez = cam.eye[2], dx = x - ex, dz = z - ez, L2 = dx * dx + dz * dz;
      if (L2 < 0.01) return false;
      for (var k = 0; k < blk.length; k += 3) {
        var u = ((blk[k] - ex) * dx + (blk[k + 1] - ez) * dz) / L2;
        if (u <= 0 || u >= 1) continue;
        var px = ex + dx * u - blk[k], pz = ez + dz * u - blk[k + 1], r = blk[k + 2];
        if (px * px + pz * pz < r * r && (1 - u) * Math.sqrt(L2) > r + 0.25) return true;
      }
      return false;
    }
    // villages and tribe names when zoomed out
    if (zoom > 18 && game.villages) {
      ctx.font = "800 14px ui-rounded, system-ui, sans-serif";
      game.villages.forEach(function (v) {
        R.project(v.x, SB.World.heightAt(game.world, v.x, v.z) + 3, v.z, pp);
        if (!pp.on) return;
        ctx.fillStyle = "rgba(16,17,20,0.65)"; var tw = ctx.measureText(v.name).width + 16;
        ctx.fillRect(pp.x - tw / 2, pp.y - 11, tw, 22);
        ctx.fillStyle = "#c5ff49"; SB.Icons.fillText(ctx, "🏘 " + v.name, pp.x, pp.y + 1, 14);
      });
    }
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i];
      if (!c.alive || c.far || !SB.World.isSeen(game.world, c.x, c.z)) continue;
      if (cam.pov && (c._pov || SB.dist2(c.x, c.z, cam.eye[0], cam.eye[2]) > 400)) continue; // first person: you, and the far-off, get no labels
      if (blk && hidden(c.x, c.z)) continue;
      var Rr = SB.Creature.radius(c), lk = c.look;
      var headH = Rr * (2.3 + (lk.legs ? 0.35 + lk.legLen * 0.9 : 0) + (lk.head > 0.4 ? 1 : 0) + (lk.halo ? 0.6 : 0));
      if (R.pixel && c._pxH) { R.project(c.x, c.y, c.z, pp); pp.y -= c._pxH; } // sprites: above the painted head
      else R.project(c.x, c.y + headH, c.z, pp);
      if (!pp.on) continue;
      var x = pp.x, y = pp.y;
      var ph = 0;
      if (c.speech && (zoom < 26 || game.selectedId === c.id)) { y -= bubble(ctx, x, y - 4, c.speech.text, c.speech.kind) + 10; }
      else if (SB.Mind && c.species === "smol" && (ph = SB.Mind.drawBubble(ctx, x, y - 4, c, game, zoom))) y -= ph + 10; // its plan, in pictures
      else if (c.anim.emote && zoom < 22) {
        SB.Icons.fillText(ctx, EMOTE[c.anim.emote] || "", x, Math.round(y - 10 - Math.abs(Math.sin(t * 4)) * 4), 28);
        y -= 26;
      }
      if (c.species === "smol" && (showNames || game.selectedId === c.id) && B.labels) {
        ctx.font = "700 12px " + FONT;
        var label = c.name + (c.tier ? " " + SB.TIERS[c.tier].icon : "");
        ctx.fillStyle = game.selectedId === c.id ? "#c5ff49" : "rgba(245,243,237,0.92)";
        ctx.strokeStyle = "rgba(16,17,20,0.75)"; ctx.lineWidth = 3;
        R.project(c.x, c.y - 0.05, c.z, pp);
        SB.Icons.fillText(ctx, label, pp.x, pp.y + 12, 14, true);
      }
      // starving / sick warnings so the player can help
      if (c.species === "smol" && (c.chem.hunger > 0.85 || c.chem.sick > 0.5 || c.chem.cold > 0.75) && !c.speech) {
        SB.Icons.fillText(ctx, c.chem.hunger > 0.85 ? "🍎❗" : c.chem.sick > 0.5 ? "🤢" : "🥶", x, Math.round(y - 8 + Math.sin(t * 5) * 2), 14);
      }
    }
    // the dead: a little candle and their name, until the tribe has said goodbye
    (game.bodies || []).forEach(function (b) {
      if (b.gone2 || b.away || b.drift || !SB.World.isSeen(game.world, b.x, b.z)) return;
      R.project(b.x, b.y + 1.3, b.z, pp);
      if (!pp.on) return;
      SB.Icons.fillText(ctx, "🕯", pp.x, Math.round(pp.y + Math.sin(t * 2 + b.id) * 2), 14);
      if (B.labels) { ctx.font = "700 11px " + FONT; ctx.fillStyle = "rgba(245,243,237,0.7)"; ctx.strokeStyle = "rgba(16,17,20,0.75)"; ctx.lineWidth = 3; SB.Icons.fillText(ctx, b.name, pp.x, pp.y + 16, 12, true); }
    });
    // places nobody has explored yet: a bobbing marker, so you know where to send them
    (game.sites || []).forEach(function (st) {
      if (st.kind === "pod" && !st.done && !st.gone) { // a downed pod: someone's inside, waiting
        R.project(st.x, SB.World.groundY(game.world, st.x, st.z) + 2.6, st.z, pp);
        if (!pp.on) return;
        var py = Math.round(pp.y + Math.sin(t * 3 + st.id) * 4);
        ctx.fillStyle = "rgba(16,17,20,0.75)"; ctx.fillRect(pp.x - 13, py - 13, 26, 26);
        ctx.fillStyle = Math.sin(t * 6) > 0 ? "#8fe6dc" : "#c5ff49"; ctx.fillRect(pp.x - 11, py - 11, 22, 22);
        SB.Icons.fillText(ctx, "🛸", pp.x, py, 16);
        return;
      }
      if (st.gone || st.found || !SB.World.isSeen(game.world, st.x, st.z)) return;
      var pv = SB.Possess && SB.Possess.active && SB.Possess.c; // in a smol's eyes: only the ones close by
      if (pv && (st.x - pv.x) * (st.x - pv.x) + (st.z - pv.z) * (st.z - pv.z) > 18 * 18) return;
      R.project(st.x, SB.World.groundY(game.world, st.x, st.z) + 2.4, st.z, pp);
      if (!pp.on) return;
      var by = Math.round(pp.y + Math.sin(t * 2.5 + st.id) * 4);
      ctx.fillStyle = "rgba(16,17,20,0.75)"; ctx.fillRect(pp.x - 12, by - 12, 24, 24);
      ctx.fillStyle = st.kind === "camp" ? "#ff5f5f" : "#ffd84a"; ctx.fillRect(pp.x - 10, by - 10, 20, 20);
      ctx.fillStyle = "#101114"; ctx.font = "700 16px " + FONT; ctx.textAlign = "center"; ctx.textBaseline = "middle";
      ctx.fillText(st.kind === "camp" ? "!" : "?", pp.x, by + 1);
    });
    // prayers
    (game.prayers || []).forEach(function (p) {
      var c = SB.Game.byId(game, p.id);
      if (!c || !c.alive || p.answered) return;
      R.project(c.x, c.y + SB.Creature.radius(c) * 4.4, c.z, pp);
      if (!pp.on) return;
      var a = 0.6 + Math.sin(t * 4) * 0.4;
      ctx.globalAlpha = a;
      SB.Icons.fillText(ctx, "🙏" + (NEED_EMOJI[p.need] || "✨"), pp.x, pp.y - 30, 28);
      ctx.globalAlpha = 1;
    });
    // building sites: what they still need
    if (zoom < 24) game.world.structures.forEach(function (s) {
      if (s.done) return;
      R.project(s.x, SB.World.heightAt(game.world, s.x, s.z) + 1.4, s.z, pp);
      if (!pp.on) return;
      var parts = [];
      for (var k in s.need) if (s.need[k] > 0) parts.push(K[k] ? K[k].emoji + s.need[k] : k);
      var txt = SK[s.kind].emoji + " " + (parts.length ? parts.join(" ") : Math.round(s.work / SK[s.kind].work * 100) + "%");
      ctx.font = "700 12px ui-rounded, system-ui, sans-serif";
      var tw = ctx.measureText(txt).width + 14;
      ctx.fillStyle = "rgba(16,17,20,0.7)"; ctx.fillRect(pp.x - tw / 2, pp.y - 10, tw, 20);
      ctx.fillStyle = "#f5f3ed"; ctx.fillText(txt, pp.x, pp.y + 1);
    });
    // eggs: progress rings
    game.world.items.forEach(function (o) {
      if (o.kind !== "egg" || zoom > 24) return;
      R.project(o.x, o.y + 0.65, o.z, pp);
      if (!pp.on) return;
      var pr = o.data.progress || 0;
      ctx.strokeStyle = "rgba(16,17,20,0.6)"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.arc(pp.x, pp.y, 9, 0, 6.283); ctx.stroke();
      ctx.strokeStyle = "#c5ff49"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.arc(pp.x, pp.y, 9, -1.57, -1.57 + pr * 6.283); ctx.stroke();
    });
    // the hand's words
    var hd = game.hand;
    if (hd.saying && hd.visible) { R.project(hd.x, hd.y + 0.6, hd.z, pp); bubble(ctx, pp.x, pp.y, "“" + hd.saying + "”", "say"); }
  });
  /* ---------------- the first hour: echo pips, learning chips, wishes, egg hints, the throw arc ---------------- */
  var LEAN = { arms: "255,209,102", limbs: "143,211,255", cortex: "255,126,182", social: "255,159,67", planning: "197,255,73" };
  function headAt(c, out) {
    if (R.pixel && c._pxH) { R.project(c.x, c.y, c.z, out); out.y -= c._pxH; }
    else R.project(c.x, c.y + SB.Creature.radius(c) * 3, c.z, out);
    return out.on;
  }
  R.addOverlay(function (ctx, W, H, game) {
    if (!game || !SB.FirstHour) return;
    var t = R.time(), cs = game.creatures, zoom = R.camera.zoom;
    ctx.textAlign = "center"; ctx.textBaseline = "middle";
    // eggs glow softly in the colour of what the baby leans toward
    if (zoom < 24) game.world.items.forEach(function (o) {
      if (o.kind !== "egg" || !o.data || !o.data.lean || !LEAN[o.data.lean] || !SB.World.isSeen(game.world, o.x, o.z)) return;
      R.project(o.x, o.y + 0.25, o.z, pp);
      if (!pp.on) return;
      var r = 20 + Math.sin(t * 2.2 + o.id) * 3, gr = ctx.createRadialGradient(pp.x, pp.y, 2, pp.x, pp.y, r);
      gr.addColorStop(0, "rgba(" + LEAN[o.data.lean] + ",0.55)"); gr.addColorStop(1, "rgba(" + LEAN[o.data.lean] + ",0)");
      ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(pp.x, pp.y, r, 0, 6.283); ctx.fill();
    });
    for (var i = 0; i < cs.length; i++) {
      var c = cs[i], fl = c._fl;
      if (!fl || !fl.length) continue;
      if (!c.alive || c.far || zoom > 22 || !SB.World.isSeen(game.world, c.x, c.z) || !headAt(c, pp)) { fl.length = 0; continue; }
      for (var j = fl.length - 1; j >= 0; j--) {
        var f = fl[j];
        if (f.born == null) f.born = t + (fl.length - 1 - j) * 0.18; // a burst comes out one after another
        var age = t - f.born, life = f.k === "pip" ? 1.3 : 2.2;
        if (age > life) { fl.splice(j, 1); continue; }
        if (age < 0) continue;
        var a = Math.min(1, (life - age) / 0.4), y = pp.y - 14 - age * (f.k === "pip" ? 30 : 16);
        ctx.globalAlpha = a;
        if (f.k === "pip") {
          ctx.font = "700 14px " + FONT; ctx.fillStyle = f.col || "#ffd166"; ctx.strokeStyle = "rgba(16,17,20,0.85)"; ctx.lineWidth = 3;
          SB.Icons.fillText(ctx, f.t, pp.x + 14, y, 15, true);
        } else {
          ctx.font = "700 12px " + FONT;
          var tw = ctx.measureText(f.t).width + 30;
          ctx.fillStyle = "rgba(16,17,20,0.82)"; ctx.fillRect(Math.round(pp.x - tw / 2), Math.round(y - 11), Math.round(tw), 22);
          ctx.fillStyle = f.k === "up" ? "#c5ff49" : "#ff8a8a"; ctx.fillRect(Math.round(pp.x - tw / 2), Math.round(y - 11), 3, 22);
          ctx.fillStyle = "#f5f3ed"; SB.Icons.fillText(ctx, f.t, pp.x, y + 1, 13);
        }
        ctx.globalAlpha = 1;
      }
    }
    // wishes: a thought bubble the hand can answer
    var fh = game.fh;
    if (fh && fh.wishes.length && zoom < 26) fh.wishes.forEach(function (w) {
      var c = SB.Game.byId(game, w.id);
      if (!c || !c.alive || c.far || c.speech || !SB.World.isSeen(game.world, c.x, c.z) || !headAt(c, pp)) return;
      var def = SB.FirstHour.WISHES[w.kind], left = 1 - (game.time - w.t) / SB.FirstHour.WISH_LIFE, by = Math.round(pp.y - 22 + Math.sin(t * 2.5 + c.id) * 3);
      ctx.fillStyle = "rgba(245,243,237,0.95)"; ctx.strokeStyle = "#101114"; ctx.lineWidth = 2;
      ctx.fillRect(pp.x - 21, by - 15, 42, 28); ctx.strokeRect(pp.x - 21, by - 15, 42, 28);
      ctx.fillRect(pp.x - 4, by + 15, 5, 4); ctx.fillRect(pp.x - 1, by + 21, 3, 3);
      ctx.fillStyle = "#b59aff"; ctx.fillRect(pp.x - 19, by + 9, Math.max(0, 38 * left), 2);
      SB.Icons.fillText(ctx, "💭" + def.icon, pp.x, by - 2, 16);
    });
    // the throw arc: where a flick would land
    var aim = game.hand && game.hand.aim;
    if (aim && aim.pts.length && game.hand.heldId != null && performance.now() - aim.t < 120) {
      for (var k = 0; k < aim.pts.length; k++) {
        var q = aim.pts[k];
        R.project(q[0], q[1], q[2], pp);
        if (!pp.on) continue;
        var last = k === aim.pts.length - 1;
        if (last) { ctx.strokeStyle = "rgba(16,17,20,0.7)"; ctx.lineWidth = 4; ctx.beginPath(); ctx.ellipse(pp.x, pp.y, 12, 5, 0, 0, 6.283); ctx.stroke(); ctx.strokeStyle = "#c5ff49"; ctx.lineWidth = 2; ctx.stroke(); }
        else { ctx.fillStyle = "rgba(16,17,20,0.6)"; ctx.fillRect(Math.round(pp.x) - 3, Math.round(pp.y) - 3, 6, 6); ctx.fillStyle = "#f5f3ed"; ctx.fillRect(Math.round(pp.x) - 2, Math.round(pp.y) - 2, 4, 4); }
      }
    }
  });
})();
