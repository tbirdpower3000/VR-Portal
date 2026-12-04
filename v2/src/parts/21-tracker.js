  // ---------- tracker: a box on a bird, and a line to where it will be ----------
  // For watching birds. The phone's recogniser (VRE.things: Google's object detector, on the phone, nothing sent)
  // finds a bird in the camera's picture a few times a second. Each sighting is turned into a direction in the room
  // (so turning your head is not mistaken for the bird moving), and from the last second and a half of sightings the
  // tracker works out which way and how fast it is going, whether it is turning, and whether it is coming nearer.
  // It draws, in the room, over the bird: a box of four corners, a line from it to a ring where it should be in
  // LEAD seconds, and a faint trail of where it has been. Our own drawing.
  //
  // Two pieces, so the sums can be checked without a camera:
  //   const k = VRE.lead();                      the sums alone
  //   k.see(t, dir, wide, score)                 a sighting: time in seconds, a unit vector, its width in radians, how sure
  //   k.at(t) -> unit vector                     where it is judged to be at time t (now, or ahead)
  //   k.speed -> degrees a second   k.turning -> degrees a second, each second   k.nearer -> part of its width a second
  //   k.sure -> 0..1                k.age(t) -> seconds since it was last seen     k.n -> sightings in use
  //
  //   const b = VRE.birds({ scene, camera, things, lead: 1 });
  //   b.start()  b.stop()  b.update(now, video, view) each picture  b.setLead(seconds)
  //   b.setFollow('birds' | 'animals' | 'any' | 'drones')   birds only; the ten animals the recogniser knows (bird, cat, dog, horse,
  //                                              sheep, cow, elephant, bear, zebra, giraffe); or anything it knows, to try it indoors;
  //                                              or a small dark speck moving on the sky (o.speck, VRE.speck: no recogniser needed)
  //   b.target -> { name, score, speed, turning, nearer, sure, lost } or null
  //   b.pic -> { cx, cy, w, h, t }               where the one followed was last seen in the camera's picture (parts of it), and when
  //   b.picNow, b.picLead -> { cx, cy, ok }      where it is judged to be now, and in b.lead seconds, put back into the picture (ok false: behind the camera)
  //   b.picTrail (Float32Array(32): x, y pairs), b.picTrailAt (Float32Array(16): seconds), b.picTrailN, b.picTrailHead
  //                                              its last 16 places in the picture, as a ring (the next one written at picTrailHead); emptied when it is gone
  // What goes into the judgement: every sighting's time and place, how sure the recogniser was (a surer sighting
  // counts for more), the way the head was turned, the box's size from one sighting to the next, and the time since
  // the last one. When the bird is lost the line carries on from its last course for 1.2 seconds, fading, then goes.
  {
    const D = Math.PI / 180;
    VRE.lead = function (o) {
      o = o || {};
      const SPAN = o.span || 1.5, MAXN = o.max || 10, K = { n: 0, speed: 0, turning: 0, nearer: 0, sure: 0, last: -1e9 };
      const S = []; let fit = null;
      // The sightings are laid out flat about the latest one (east and north of it, in radians along the sky), where a
      // steady course is a straight line however far it runs. Each of the two numbers is fitted against time, weighted
      // by how sure the sighting was: as a straight line, and as a curve; the curve is believed only when the sightings
      // plainly do not lie on a line (a wobble in them must not be read as a turn).
      const r = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), tmp = new THREE.Vector3();
      const flat = (v) => { const c = Math.max(-1, Math.min(1, v.dot(r))), a = Math.acos(c); if (a < 1e-9) return [0, 0]; tmp.copy(v).addScaledVector(r, -c).normalize(); return [tmp.dot(e1) * a, tmp.dot(e2) * a]; };
      const round = (x, y, out) => { const a = Math.hypot(x, y); if (a < 1e-9) return out.copy(r); return out.copy(r).multiplyScalar(Math.cos(a)).addScaledVector(e1, (x / a) * Math.sin(a)).addScaledVector(e2, (y / a) * Math.sin(a)).normalize(); };
      const fitTo = (pts, m, pick) => { const A = [], b = []; for (let i = 0; i < m; i++) { A.push(new Array(m).fill(0)); b.push(0); } pts.forEach((s) => { const p = [1, s.x, s.x * s.x]; for (let i = 0; i < m; i++) { for (let c = 0; c < m; c++) A[i][c] += s.w * p[i] * p[c]; b[i] += s.w * p[i] * pick(s); } });
        const M = A.map((row, i) => row.concat(b[i])); for (let i = 0; i < m; i++) { let p = i; for (let q = i + 1; q < m; q++) if (Math.abs(M[q][i]) > Math.abs(M[p][i])) p = q; if (Math.abs(M[p][i]) < 1e-12) return null; const sw = M[i]; M[i] = M[p]; M[p] = sw; for (let q = 0; q < m; q++) if (q !== i) { const f = M[q][i] / M[i][i]; for (let c = i; c <= m; c++) M[q][c] -= f * M[i][c]; } } return M.map((row, i) => row[m] / row[i]); };
      const val = (c, x) => c[0] + (c[1] || 0) * x + (c[2] || 0) * x * x;
      const missOf = (pts, cx, cy) => { let e = 0, ws = 0; pts.forEach((s) => { e += s.w * Math.hypot(val(cx, s.x) - s.px, val(cy, s.x) - s.py); ws += s.w; }); return ws ? e / ws : 0; };
      const solve = () => {
        const n = S.length; K.n = n; if (!n) { fit = null; K.speed = K.turning = K.nearer = K.sure = 0; return; }
        const t0 = S[n - 1].t; r.copy(S[n - 1].v); e1.set(0, 1, 0).cross(r); if (e1.lengthSq() < 1e-6) e1.set(1, 0, 0); e1.normalize(); e2.copy(r).cross(e1).normalize(); /* (east, and north) */
        const pts = S.map((s) => { const p = flat(s.v); return { x: s.t - t0, px: p[0], py: p[1], w: s.w, wide: s.wide }; });
        let cx = [0], cy = [0], miss = 0;
        if (n >= 2) { cx = fitTo(pts, 2, (s) => s.px) || [0]; cy = fitTo(pts, 2, (s) => s.py) || [0]; miss = missOf(pts, cx, cy);
          if (n >= 6 && t0 - S[0].t >= 0.6) { const near = pts.filter((s) => s.x >= -0.85), qx = fitTo(near, 3, (s) => s.px), qy = fitTo(near, 3, (s) => s.py); /* (a turn is read from the last 0.85 s: older sightings belong to a different part of the bend) */ if (qx && qy && near.length >= 5) { const m2 = missOf(near, qx, qy); if (miss > 0.4 * D && m2 < miss * 0.3) { cx = qx; cy = qy; miss = m2; } } } }
        const cw = n >= 2 ? fitTo(pts, 2, (s) => s.wide) : null;
        const vel = Math.hypot(cx[1] || 0, cy[1] || 0), acc = 2 * Math.hypot(cx[2] || 0, cy[2] || 0);
        // Looking ahead, even a believed turn is trusted only so far: it may move the ring at most 40% as far as the straight course does.
        fit = { t0, cx, cy, r: r.clone(), e1: e1.clone(), e2: e2.clone(), bend: (x) => { const bow = (acc / 2) * x * x, run = vel * x; return bow > 0.4 * run && bow > 0 ? (0.4 * run) / bow : 1; } };
        K.speed = vel / D; K.turning = acc / D; K.nearer = cw && cw[0] > 1e-6 ? (cw[1] || 0) / cw[0] : 0;
        // how sure: more sightings, surer sightings, and a course the sightings agree with
        let sc = 0; S.forEach((s) => { sc += s.score; });
        K.sure = Math.max(0, Math.min(1, (Math.min(n, 6) / 6) * (sc / n) * (1 / (1 + miss / D / 2))));
      };
      K.see = (t, dir, wide, score) => {
        if (S.length && t <= S[S.length - 1].t) return K;
        S.push({ t, v: dir.clone().normalize(), wide: wide || 0, score: score == null ? 1 : score, w: 0.3 + (score == null ? 1 : score) });
        while (S.length > MAXN || (S.length > 1 && t - S[0].t > SPAN)) S.shift();
        K.last = t; solve(); return K;
      };
      K.at = (t, out) => { out = out || new THREE.Vector3(); if (!fit) return out.set(0, 0, -1); const x = Math.max(-SPAN, Math.min(4, t - fit.t0)), bend = x > 0 ? fit.bend(x) : 1, f = (c) => c[0] + (c[1] || 0) * x + (c[2] || 0) * x * x * bend; r.copy(fit.r); e1.copy(fit.e1); e2.copy(fit.e2); return round(f(fit.cx), f(fit.cy), out); };
      K.age = (t) => t - K.last;
      K.past = () => S.map((s) => s.v);
      K.wide = () => (S.length ? S[S.length - 1].wide : 0);
      K.clear = () => { S.length = 0; solve(); K.last = -1e9; };
      return K;
    };

    VRE.birds = function (o) {
      const R = 6, COAST = 1.2, GATE = 14 * D;
      const BASE = o.every || 250, okLead = (s) => Math.max(0.25, Math.min(3, isFinite(+s) && +s > 0 ? +s : 1));
      const B = { on: false, lead: okLead(o.lead), any: false, follow: 'birds', target: null, looks: 0, seen: 0, lost: 0, every: o.every || 250, k: VRE.lead(), name: '', group: null, pic: { cx: 0.5, cy: 0.5, w: 0, h: 0, t: -1e9 },
        picNow: { cx: 0.5, cy: 0.5, ok: false }, picLead: { cx: 0.5, cy: 0.5, ok: false }, picTrail: new Float32Array(32), picTrailAt: new Float32Array(16), picTrailN: 0, picTrailHead: 0 }; /* (all made once: filled in again, never made new) */
      const T = o.things; let lastLook = -1e9, lastSeenList = [];
      const g = new THREE.Group(); g.visible = false; g.renderOrder = 40; B.group = g;
      // Strokes are thin flat strips, not lines: a line is one dot of the screen wide whatever is asked, too fine to see in a viewer.
      const THICK = R * Math.tan(0.28 * D), flat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, side: THREE.DoubleSide }), strip = new THREE.PlaneGeometry(1, 1);
      // the box: four corners, each two short strokes (placed and sized each picture, always the same thickness to the eye)
      const box = new THREE.Group(), amber = flat(0xffc94a), arms = []; box.renderOrder = 41; g.add(box);
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach((c) => { [0, 1].forEach((up) => { const m = new THREE.Mesh(strip, amber); m.renderOrder = 41; m.userData = { c, up }; box.add(m); arms.push(m); }); });
      const setBox = (size) => { const l = Math.max(size * 0.28, THICK * 2); arms.forEach((m) => { const c = m.userData.c, h = size / 2; if (m.userData.up) { m.position.set(c[0] * h, c[1] * (h - l / 2), 0); m.scale.set(THICK, l, 1); } else { m.position.set(c[0] * (h - l / 2), c[1] * h, 0); m.scale.set(l, THICK, 1); } }); };
      // the line to where it will be, and the ring there with a dot in it
      const mint = flat(0x9dffb0), line = new THREE.Mesh(strip, mint); line.renderOrder = 41; line.frustumCulled = false; g.add(line);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 1, 28), mint); ring.renderOrder = 42; g.add(ring);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.24, 12), mint); dot.renderOrder = 42; ring.add(dot);
      const ex = new THREE.Vector3(), ey = new THREE.Vector3(), seg = new THREE.Vector3();
      // the trail: where it has been
      const trailG = new THREE.BufferGeometry(); trailG.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(30), 3)); trailG.setDrawRange(0, 0);
      const trail = new THREE.Points(trailG, new THREE.PointsMaterial({ color: 0xffc94a, size: 0.16, transparent: true, opacity: 0.7, depthTest: false, depthWrite: false })); trail.renderOrder = 40; trail.frustumCulled = false; g.add(trail);
      o.scene.add(g);
      const q = new THREE.Quaternion(), v = new THREE.Vector3(), now3 = new THREE.Vector3(), then3 = new THREE.Vector3();
      // where a thing in the picture is, as a direction in the room: its place off the camera's axis, turned as the head is turned
      // (view.zoom: the home enlarges the camera's picture to fill the view, 1.34 times for a 16:9 camera; what is seen through it is that much farther from the middle, and that much wider)
      B.dirOf = (thing, view) => { const a = T.dir(thing, view.across, view.aspect, view.turn), z = view.zoom > 0 ? view.zoom : 1; v.set(Math.tan(a.yaw) * z, Math.tan(a.pitch) * z, -1).normalize(); o.camera.getWorldQuaternion(q); return { dir: v.clone().applyQuaternion(q), wide: 2 * Math.atan(Math.tan(a.wide / 2) * z) }; };
      // the other way round: a direction in the room put back into the camera's picture, by undoing each step of dirOf (for the
      // close-up window's lead line, so it allows for the head having turned since the sighting). V: the view of the last picture.
      const V = { across: 68, aspect: 0.75, turn: 0, zoom: 1 }, qi = new THREE.Quaternion(), pv = new THREE.Vector3();
      B.toPic = (dir, out) => {
        o.camera.getWorldQuaternion(qi); qi.invert(); pv.copy(dir).applyQuaternion(qi);
        if (pv.z > -1e-3) { out.ok = false; return out; } /* (behind or beside the camera: not in the picture at all) */
        const z = V.zoom > 0 ? V.zoom : 1, k = 2 * Math.tan(((V.across || 68) * D) / 2); let dx = pv.x / -pv.z / z, dy = pv.y / -pv.z / z;
        if (V.turn) { const a = -V.turn * D, c = Math.cos(a), s2 = Math.sin(a), ox = dx; dx = ox * c - dy * s2; dy = ox * s2 + dy * c; } /* (the picture's quarter turn, undone) */
        out.cx = dx / k + 0.5; out.cy = 0.5 - dy / (k * (V.aspect || 0.75)); out.ok = true; return out;
      };
      // (2.96.0) where the speck being followed should be in this picture, for the speck finder: it keeps a spot there even
      // if the spot has not moved in the picture, as happens when the wearer follows it with their head. Nothing when
      // nothing is being followed, so a new speck must still move to be believed.
      const nearAt = { cx: 0, cy: 0, ok: false }, nearDir = new THREE.Vector3();
      const nearOf = (t) => { if (!B.k.n || B.k.age(t) > 0.6) return null; B.k.at(t, nearDir); B.toPic(nearDir, nearAt); return nearAt.ok ? nearAt : null; };
      // what it will follow: birds only; or any of the ten animals the recogniser knows; or anything it knows
      const ANIMALS = ['bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe'];
      // (drones: only the speck finder's 'drone?' sightings; and the other choices never take one of those)
      const wanted = (th) => B.follow === 'drones' ? th.name === 'drone?' : th.name !== 'drone?' && (B.follow === 'any' || (B.follow === 'animals' ? ANIMALS.indexOf(th.name) >= 0 : th.name === 'bird'));
      // a look's findings: the one being followed is the sighting nearest to where it was expected (within a gate that widens with its speed); with none being followed, the surest
      B.take = (list, t, view) => {
        B.looks++; lastSeenList = list || [];
        const c = lastSeenList.filter(wanted).map((th) => Object.assign({ th }, B.dirOf(th, view)));
        let pick = null;
        if (B.k.n && B.k.age(t) < COAST) { const exp = B.k.at(t), gate = GATE + B.k.speed * D * Math.max(0.1, B.k.age(t)); let best = gate; c.forEach((x) => { if (x.th.name !== B.name) return; const d = exp.angleTo(x.dir); if (d < best) { best = d; pick = x; } }); }
        else { B.k.clear(); B.picTrailN = 0; c.forEach((x) => { if (!pick || x.th.score > pick.th.score) pick = x; }); if (pick) B.name = pick.th.name; }
        if (pick) { B.k.see(t, pick.dir, pick.wide, pick.th.score); B.seen++; B.score = pick.th.score; const P = B.pic; P.cx = pick.th.cx; P.cy = pick.th.cy; P.w = pick.th.w; P.h = pick.th.h; P.t = t; /* (where it last was in the camera's picture, for the home's close-up window and its zoom; one object, filled in again) */
          const h = B.picTrailHead; B.picTrail[h * 2] = P.cx; B.picTrail[h * 2 + 1] = P.cy; B.picTrailAt[h] = t; B.picTrailHead = (h + 1) % 16; if (B.picTrailN < 16) B.picTrailN++; /* (the trail in the picture: a ring of the last 16 places) */ }
        return pick;
      };
      B.start = () => { if (B.on) return; B.on = true; B.k.clear(); B.target = null; if (T && T.scan) T.scan(1e10); };
      B.stop = () => { B.on = false; g.visible = false; B.target = null; if (T) T.on = false; };
      B.setLead = (s) => { B.lead = okLead(s); return B.lead; };
      B.setFollow = (what) => { B.follow = what === 'any' || what === 'animals' || (what === 'drones' && o.speck) ? what : 'birds'; /* (drones only when a speck finder was given) */ B.any = B.follow === 'any'; B.k.clear(); B.target = null; return B.follow; };
      B.setAny = (on) => B.setFollow(on ? 'any' : 'birds') === 'any';
      B.animals = ANIMALS;
      // each picture: a look when one is due; then the drawing is put where the bird is judged to be at this very moment
      B.update = (nowMs, video, view) => {
        if (!B.on) return null;
        const t = nowMs / 1000;
        // following drones: the speck finder looks in place of the recogniser (it needs no model loaded, so no T.ready);
        // it is asked through o.speck each time, so a test can put its own look in place
        if (B.follow === 'drones' && o.speck) { if (nowMs - lastLook >= B.every) { lastLook = nowMs; B.every = Math.max(BASE, Math.min(700, (o.speck.ms || 0) * 6)); const aspect = video && video.videoWidth ? video.videoHeight / video.videoWidth : 0.75; B.take(o.speck.look(video, nowMs, nearOf(t)), t, Object.assign({ aspect }, view)); } }
        else if (T && T.ready && nowMs - lastLook >= B.every) { const n0 = T.looks; B.every = Math.max(BASE, Math.min(700, (T.ms || 0) * 6)); /* (a look stops the picture for as long as it takes: on a slow phone they are spaced out to six times a look's length) */ T.every = B.every; const list = T.look(video, nowMs, Object.assign({ aspect: video && video.videoWidth ? video.videoHeight / video.videoWidth : 0.75 }, view)); if (T.looks !== n0) { lastLook = nowMs; B.take(list, t, Object.assign({ aspect: video.videoHeight / video.videoWidth }, view)); } }
        const k = B.k, age = k.age(t);
        if (!k.n || age > COAST) { if (B.target) B.lost++; B.target = null; B.picTrailN = 0; B.picNow.ok = B.picLead.ok = false; g.visible = false; return null; }
        const fade = age < 0.35 ? 1 : Math.max(0.15, 1 - (age - 0.35) / (COAST - 0.35));
        k.at(t, now3); k.at(t + B.lead, then3);
        if (view) { V.across = view.across || 68; V.turn = view.turn || 0; V.zoom = view.zoom > 0 ? view.zoom : 1; } V.aspect = video && video.videoWidth ? video.videoHeight / video.videoWidth : 0.75;
        B.toPic(now3, B.picNow); B.toPic(then3, B.picLead);
        const wide = Math.max(2.5 * D, Math.min(40 * D, k.wide() * 1.25)), size = 2 * R * Math.tan(wide / 2);
        box.position.copy(now3).multiplyScalar(R); box.lookAt(0, 0, 0); setBox(size); amber.opacity = 0.95 * fade;
        // the line runs from the box's edge to the ring's edge, laid flat to you and turned along the bird's course
        const ringR = R * Math.tan(1.1 * D); seg.copy(then3).sub(now3).multiplyScalar(R); const len = seg.length(), from = Math.min(len, size * 0.6), to = Math.max(from, len - ringR);
        line.visible = to - from > THICK;
        if (line.visible) { line.position.copy(now3).multiplyScalar(R).addScaledVector(seg, (from + to) / 2 / len); line.lookAt(0, 0, 0); ex.set(1, 0, 0).applyQuaternion(line.quaternion); ey.set(0, 1, 0).applyQuaternion(line.quaternion); line.rotateZ(Math.atan2(seg.dot(ey), seg.dot(ex))); line.scale.set(to - from, THICK, 1); }
        mint.opacity = 0.95 * fade;
        ring.position.copy(then3).multiplyScalar(R); ring.lookAt(0, 0, 0); ring.scale.setScalar(ringR); /* (the ring is 2.2 degrees across whatever the bird's size) */
        const past = k.past(), tp = trailG.attributes.position; for (let i = 0; i < past.length && i < 10; i++) tp.setXYZ(i, past[i].x * R, past[i].y * R, past[i].z * R); tp.needsUpdate = true; trailG.setDrawRange(0, Math.min(10, past.length));
        g.visible = true;
        const tg = B.target || {}; tg.name = B.name; tg.score = B.score; tg.speed = k.speed; tg.turning = k.turning; tg.nearer = k.nearer; tg.sure = k.sure; tg.lost = age > 0.35; tg.age = age; tg.lead = now3.angleTo(then3) / D; B.target = tg; /* (one target, filled in again each picture) */
        return B.target;
      };
      B.parts = { box, line, ring, trail };
      return B;
    };
  }
