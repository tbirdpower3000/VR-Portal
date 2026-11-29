// VRE v2 version: 2.37.0
// The parts of the engine that only v2 has (the spatial home: sizes by angle, the ring, windows, tiles, the shell, paint,
// video). This is NOT a file a page loads. `node scripts/build-v2.cjs` joins it to v1/vr-engine.js to make v2/vr-engine.js.
// Change v2-only parts here, shared parts in v1/vr-engine.js, then run the build; never edit v2/vr-engine.js by hand.
  // =====================================================================================================================
  // v2: the spatial home. Look and pinch, floating windows, a home screen of icons, a see-through mode.
  // What a phone in a browser cannot do, and so what this does not try: it cannot see your eyes, so the middle of
  // your view stands in for where you are looking (a small ring marks it); and it cannot tell where you are standing,
  // only which way you are turned, so things stay put as your head turns but cannot hold their place as you walk.
  // =====================================================================================================================

  // ---------- sizes by angle ----------
  // In a viewer what matters is how much of your view a thing covers, not how many pixels: a target must cover at least
  // 3 degrees to be picked comfortably with the head. A thing w wide at distance d covers 2 atan(w / 2d).
  VRE.angle = (w, d) => (2 * Math.atan(w / (2 * d))) / D;   // degrees covered by a width w seen from d away
  VRE.sizeAt = (deg, d) => 2 * d * Math.tan((deg * D) / 2); // the width that covers deg degrees from d away
  VRE.MIN_TARGET_DEG = 3;
  // Words follow the same rule, and the sums matter. Through a 2015 Cardboard an iPhone's screen is 237 points to the
  // unit of tangent, so at the middle of the view one degree is about 4 pixels drawn at 1 pixel a point, 8 at 2, and
  // 12 at the screen's full 3. Words need about 20 pixels of height to read with ease, and the lens fitting softens
  // them a little more. Tried on the phone, 28 Nov: 1.4 degrees was hard to read, then 1.75 degrees was "still
  // unreadable", both drawn at 2 or under. So words are 2.3 degrees tall or more, and the home screen is drawn at 3.
  VRE.TEXT_DEG = 2.3;
  // keeps a picture of words sharp when it is seen at a slant or made smaller
  VRE.sharp = (tex) => { tex.anisotropy = VRE.aniso || 1; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; return tex; };

  // ---------- the pinch ----------
  // Thumb tip to index tip, measured against the hand's own size so it reads the same near and far. It closes below
  // `on` and opens above `off` (two levels, so it cannot flutter at one), and a change must be seen twice running, so a
  // single odd sighting neither pinches nor lets go. The hand can be anywhere the camera sees it, low by the waist too.
  VRE.pinch = function (opts) {
    // coast: a pinch that is being held rides through a short loss of the hand (a missed look or two, a blurred
    // picture) for this many thousandths of a second before it is let go. Without it one missed look ended a drag
    // and cancelled a pick. The big hand-tracking kits do the same; the cost is that a hand really taken away
    // counts as letting go a fifth of a second late. An open hand that is lost is not held: only a pinch is.
    const o = Object.assign({ on: 0.3, off: 0.48, twice: 2, coast: 200 }, opts || {});
    let pinch = false, n = 0, ratio = 1, lostAt = 0;
    const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
    return {
      get pinching() { return pinch; },
      get ratio() { return ratio; },
      // pts: the hand's 21 points (the 3D ones where there are any), or null when no hand is seen
      feed(pts) {
        if (!pts) {
          const now = performance.now();
          if (pinch && o.coast > 0) { lostAt = lostAt || now; if (now - lostAt <= o.coast) return true; }
          pinch = false; n = 0; lostAt = 0; return false;
        }
        lostAt = 0;
        ratio = d3(pts[4], pts[8]) / Math.max(1e-6, d3(pts[0], pts[9]));
        const says = pinch ? !(ratio > o.off) : ratio < o.on;
        if (says === pinch) n = 0;
        else if (++n >= o.twice) { pinch = says; n = 0; }
        return pinch;
      },
      reset() { pinch = false; n = 0; lostAt = 0; },
    };
  };

  // ---------- look and pinch ----------
  // The head aims, the hand acts. A ring in the middle of the view shows where you are aiming; whatever it rests on
  // lights up (hover), and a pinch picks it. The hand need not point at anything.
  //   - A target is a flat patch on an object: half-width hw and half-height hh in the object's own units, or round.
  //   - The target is LOCKED when the pinch begins: the pick goes to what was lit at that moment, wherever the head has
  //     drifted to by the time the fingers open (pinching nudges the head; the training page showed what that costs).
  //   - Pinch and let go: pick. Pinch and turn the head: drag (for targets that can be moved). Pinch and hold still:
  //     "more" for the target, or, on empty space for a second, straight ahead is set again.
  //   - No hand seen for three seconds: resting the ring on a target for a second picks it instead (the ring fills).
  //     A thing that can only be dragged is picked up that way and put down by holding the head still.
  //   - press() is the viewer's button or a tap on the screen: it picks what is lit.
  // const pointer = VRE.pointer({ camera, sound, onRecenter, onPick });
  //   const t = pointer.add({ object, hw, hh, round, on: { hover(bool), select(hit), hold(), dragStart(), drag(d), dragEnd() } })
  //   pointer.update(now, { pinch, seen })   every picture, after the head has been applied
  VRE.pointer = function (o) {
    const camera = o.camera;
    const HOLD_MS = 800, EMPTY_HOLD_MS = 1000, DRAG_DEG = 2.5, NO_HAND_MS = 3000, DWELL_MS = 1000, STICK = 1.15;
    const P = {
      targets: [], hover: null, hit: null, lock: null, lockHit: null, down: false, drag: false, held: false, t0: 0,
      mode: 'pinch', lastSeen: -1e9, dwellOn: null, dwellT: 0, spent: null, cool: 0, carry: null, fill: 0, seen: false,
      picks: 0, misses: 0,
    };
    const fwd = new THREE.Vector3(), f0 = new THREE.Vector3(), org = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), inv = new THREE.Matrix4();
    const yawOf = (v) => Math.atan2(v.x, -v.z), pitchOf = (v) => Math.asin(Math.max(-1, Math.min(1, v.y)));
    let yaw0 = 0, pitch0 = 0, stillSince = 0, stillRef = new THREE.Vector3();

    // the ring: one thing in the scene, seen by both eyes (the mirror rule does the rest). It sits at the distance of
    // whatever it rests on, so the two eyes agree about where it is.
    const ring = new THREE.Group();
    const mat = (c, op) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, depthTest: false, depthWrite: false });
    const outer = new THREE.Mesh(new THREE.RingGeometry(0.0075, 0.0105, 40), mat(0xe9eef5, 0.9));
    const fillM = new THREE.Mesh(new THREE.CircleGeometry(0.0075, 32), mat(0xffd88a, 0.95));
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0016, 12), mat(0xe9eef5, 0.9));
    [outer, fillM, dot].forEach((m) => { m.renderOrder = 60; ring.add(m); });
    fillM.scale.setScalar(0.001);
    camera.add(ring);
    const REST = 1.5;
    ring.position.set(0, 0, -REST); ring.scale.setScalar(REST);

    const shown = (obj) => { for (let x = obj; x; x = x.parent) if (!x.visible) return false; return true; };
    function cast() {
      camera.getWorldPosition(org);
      camera.getWorldDirection(fwd);
      let best = null, bs = Infinity, bx = 0, by = 0, bp = -1;
      for (const t of P.targets) {
        if (t.off || !shown(t.object)) continue;
        inv.copy(t.object.matrixWorld).invert();
        a.copy(org).applyMatrix4(inv); b.copy(org).add(fwd).applyMatrix4(inv).sub(a);
        if (Math.abs(b.z) < 1e-9) continue;
        const s = -a.z / b.z;
        if (!(s > 0)) continue;
        const x = a.x + b.x * s, y = a.y + b.y * s, k = t === P.hover ? STICK : 1; // what is lit keeps the ring a little past its edge
        if (!(t.round ? Math.hypot(x, y) <= t.hw * k : Math.abs(x) <= t.hw * k && Math.abs(y) <= t.hh * k)) continue;
        // where two things lie one over the other, a control (a window's bar, dot or corner) comes before an icon, and an
        // icon before a window's panel; among equals, the nearer one, with what is already lit holding on a little
        const pri = t.pri || 0;
        if (pri > bp || (pri === bp && s < bs + (t === P.hover ? 0.02 : 0))) { best = t; bs = s; bx = x; by = y; bp = pri; }
      }
      return best ? { t: best, s: bs, x: bx, y: by } : null;
    }
    const tick = (f) => { if (o.sound && o.sound.snd.on && o.sound.ac) o.sound.tone('sine', f, f * 0.98, 0.05, 0.12, 0); };
    function setHover(h) {
      const t = h ? h.t : null;
      if (t !== P.hover) {
        if (P.hover && P.hover.on.hover) P.hover.on.hover(false);
        P.hover = t;
        if (t && t.on.hover) t.on.hover(true);
        if (t) tick(880);
        P.dwellOn = null; P.spent = null;
      }
      P.hit = h ? { x: h.x, y: h.y, s: h.s } : null;
      if (t && t.on.move) t.on.move(P.hit);
    }
    function pick(t, hit) {
      if (t) { P.picks++; tick(1320); if (t.on.select) t.on.select(hit || P.hit); } else P.misses++;
      if (o.onPick) o.onPick(t, hit);
    }
    const dragInfo = () => ({ dyaw: ((yawOf(fwd) - yaw0 + Math.PI * 3) % (Math.PI * 2)) - Math.PI, dpitch: pitchOf(fwd) - pitch0, yaw: yawOf(fwd), pitch: pitchOf(fwd) });
    function begin() { f0.copy(fwd); yaw0 = yawOf(fwd); pitch0 = pitchOf(fwd); }

    const api = {
      state: P, ring,
      // the view has jumped of itself: what the ring was brought to is forgotten, and nothing is armed for ms
      settle(ms) { P.armedT = null; P.armed = false; P.dwellOn = null; P.noArm = performance.now() + (ms || 1500); },
      add(t) { t.on = t.on || {}; if (t.hh == null) t.hh = t.hw; P.targets.push(t); return t; },
      remove(t) { const i = P.targets.indexOf(t); if (i >= 0) P.targets.splice(i, 1); if (P.hover === t) setHover(null); if (P.lock === t) { P.lock = null; P.down = false; } if (P.carry === t) P.carry = null; },
      // how many degrees of the view a target covers (its smaller side), from where the camera is
      degOf(t) { t.object.getWorldPosition(a); camera.getWorldPosition(b); const s = new THREE.Vector3().setFromMatrixScale(t.object.matrixWorld).x; return VRE.angle(2 * Math.min(t.hw, t.hh) * s, a.distanceTo(b)); },
      press() { cast(); pick(P.hover, P.hit); },
      // let go of whatever a pinch had hold of, without picking it (the two-hand stretch takes the pinch over)
      cancel() { if (!P.down) return; P.down = false; if (P.drag && P.lock && P.lock.on.dragEnd) P.lock.on.dragEnd(); P.lock = null; P.drag = false; P.held = false; P.fill = 0; },
      update(now, inp) {
        const pinch = !!(inp && inp.pinch), seen = !!(inp && inp.seen);
        if (seen) P.lastSeen = now;
        P.seen = seen;
        P.mode = o.allowDwell !== false && now - P.lastSeen > NO_HAND_MS ? 'dwell' : 'pinch';
        const h = cast();
        // Resting the ring picks a thing only if the ring was brought to it: the ring crossed onto a thing that was
        // already there. A thing that appears under a ring that is already resting (the tile straight ahead when the
        // room first shows, tiles coming back when a window closes, a window opening) is not picked: on the phone
        // (29 Nov 2026) the tile straight ahead at Start, the video screen, launched itself every time.
        //   - "already there": in view before the ring came onto it (by a few pictures: 150 ms). A thing that appears
        //     under the ring is lit in the very picture it appears, so the two moments coincide;
        //   - it is remembered by which thing it was, so slipping off its edge and back changes nothing;
        //   - when the view jumps of itself (straight ahead set again, a game handing back, the room first
        //     appearing) nothing can be armed for a while, and what was armed is forgotten: see settle().
        // (An earlier rule judged by how fast the head was turning. It let a tile launch after a game, after Recenter
        // and while the viewer was still being seated, and missed a slow, careful approach: the QC bot's review.)
        if (P.updAt == null) api.settle(3000); else if (now - P.updAt > 1000) api.settle(1500); // (first picture; or back after a pause)
        P.updAt = now;
        for (let i = 0; i < P.targets.length; i++) { const t = P.targets[i]; if (shown(t.object)) { if (!t.since) t.since = now; } else t.since = 0; }
        const was = P.hover;
        if (!P.down && !P.carry) setHover(h);
        else P.hit = h && h.t === (P.lock || P.carry) ? { x: h.x, y: h.y, s: h.s } : P.hit;
        if (P.hover && P.hover !== was && now > (P.noArm || 0) && P.hover.since && now - P.hover.since > 150) P.armedT = P.hover;
        if (P.armedT && !shown(P.armedT.object)) P.armedT = null;
        P.armed = !!P.hover && P.armedT === P.hover;
        P.fill = 0;
        if (pinch && !P.down) { // the pinch begins: what is lit now is what it is for
          P.down = true; P.lock = P.hover; P.lockHit = P.hit; P.drag = false; P.held = false; P.t0 = now; begin();
          if (P.carry) { if (P.carry.on.dragEnd) P.carry.on.dragEnd(); P.carry = null; }
        } else if (pinch && P.down) {
          const moved = fwd.angleTo(f0) / D, L = P.lock;
          if (!P.drag && L && L.on.drag && moved > DRAG_DEG) { P.drag = true; if (L.on.dragStart) L.on.dragStart(); }
          if (P.drag) L.on.drag(dragInfo());
          else if (!P.held && moved < DRAG_DEG) {
            const need = L ? HOLD_MS : EMPTY_HOLD_MS;
            P.fill = Math.min(1, (now - P.t0) / need);
            if (now - P.t0 >= need) { P.held = true; if (L) { if (L.on.hold) L.on.hold(); } else if (o.onRecenter) o.onRecenter(); }
          }
        } else if (!pinch && P.down) { // the fingers open (or the hand was lost, and then nothing is picked)
          P.down = false;
          if (P.drag) { if (P.lock.on.dragEnd) P.lock.on.dragEnd(); }
          else if (!P.held && seen) pick(P.lock, P.lockHit);
          P.lock = null; P.drag = false;
        } else if (P.mode === 'dwell') {
          if (P.carry) { // being carried by the head: put down when the head has been still for a second
            P.carry.on.drag(dragInfo());
            if (fwd.angleTo(stillRef) / D > 1.2) { stillRef.copy(fwd); stillSince = now; }
            P.fill = Math.min(1, (now - stillSince) / DWELL_MS);
            if (now - stillSince >= DWELL_MS) { if (P.carry.on.dragEnd) P.carry.on.dragEnd(); P.carry = null; P.cool = now + 1200; }
          } else if (P.hover && P.armed && P.hover.dwell !== false && P.hover !== P.spent && now > P.cool) {
            if (P.dwellOn !== P.hover) { P.dwellOn = P.hover; P.dwellT = now; }
            P.fill = Math.min(1, (now - P.dwellT) / DWELL_MS);
            if (now - P.dwellT >= DWELL_MS) {
              const t = P.hover;
              P.spent = t; P.dwellOn = null; P.cool = now + 600; // the ring must leave and come back before it picks the same thing again
              if (t.on.drag && !t.on.select) { P.carry = t; begin(); stillRef.copy(fwd); stillSince = now; if (t.on.dragStart) t.on.dragStart(); }
              else pick(t, P.hit);
            }
          } else P.dwellOn = null;
        }
        // the ring: on the thing it rests on, gold while that thing is lit, filling as a hold or a rest runs
        const d = P.hit && (P.hover || P.lock || P.carry) ? Math.max(0.3, P.hit.s * 0.985) : REST;
        ring.position.z = -d; ring.scale.setScalar(d);
        const lit = !!(P.hover || P.lock || P.carry);
        outer.material.color.setHex(lit ? 0xffd88a : P.mode === 'dwell' ? 0x9fb0c6 : seen ? 0x7fc8ff : 0xe9eef5);
        outer.scale.setScalar(P.down ? 0.8 : 1);
        fillM.scale.setScalar(Math.max(0.001, P.fill));
      },
    };
    return api;
  };

  // ---------- floating windows ----------
  // A window is a flat panel of frosted glass about a metre and a half away, drawn from a canvas. Under it is a bar:
  // pinch the bar and turn your head, and the window goes with you, keeping its distance and turning to face you.
  // Beside the bar, a dot closes it and a corner makes it larger or smaller. Windows stay where they are put while your
  // head turns; they are never fixed to your head. (They cannot stay behind as you walk: the phone cannot tell.)
  // At most four are open; opening a fifth closes the one used longest ago. Where each was left is remembered.
  // const wins = VRE.windows({ scene, camera, pointer, sound, key: 'myLayout' });
  //   const w = wins.open({ id, title, w, h, draw(ctx, W, H, win), spots: [{ id, x, y, w, h, label, select(win), slide(frac, win) }] })
  //   w.redraw()  w.close()   wins.list   wins.layout()
  VRE.windows = function (o) {
    const R = o.R || 1.5, MAX = o.max || 4, key = o.key || 'vrWindows', scene = o.scene, camera = o.camera, pointer = o.pointer; let NEAR = o.near || R; /* (near: the distance windows float at. They are drawn for R; nearer, they are made smaller in step, so they fill the same angle and only their depth changes) */
    const list = [], saved = store.get(key, {});
    const INK = '#e9eef5', GOLD = '#ffd88a', FONT = '"Instrument Sans", system-ui, sans-serif';
    const fwd = new THREE.Vector3();
    const rr = (x, a, b, w, h, r) => { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); };
    const save = () => { const out = {}; Object.keys(saved).forEach((k) => (out[k] = saved[k])); list.forEach((w) => (out[w.id] = { yaw: +(w.yaw / D).toFixed(1), pitch: +(w.pitch / D).toFixed(1), s: +w.s.toFixed(2), open: true })); Object.assign(saved, out); store.set(key, saved); };
    const glyph = (size, drawFn) => { // a small flat sign (the bar, the dot, the corner), drawn once
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const x = c.getContext('2d'); drawFn(x);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, depthWrite: false, opacity: 0.75 }));
      m.renderOrder = 31;
      return m;
    };
    function place(w) { // on a ball round you, R away, facing you
      w.g.position.set(Math.sin(w.yaw) * Math.cos(w.pitch) * NEAR, Math.sin(w.pitch) * NEAR, -Math.cos(w.yaw) * Math.cos(w.pitch) * NEAR);
      w.g.lookAt(0, 0, 0);
      w.g.scale.setScalar((w.s * NEAR) / R);
      w.g.updateMatrixWorld(true);
    }
    function paint(w) {
      const { c, x } = w, W = c.width, H = c.height;
      x.clearRect(0, 0, W, H);
      // the same glass as the tiles, thicker: a window carries small words, so it lets less of the room through
      rr(x, 3, 3, W - 6, H - 6, 46);
      const g = x.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, 'rgba(44,60,94,0.88)'); g.addColorStop(1, 'rgba(9,14,27,0.91)'); // dark enough that white words stand clear of whatever is behind
      x.fillStyle = g; x.fill();
      x.save(); x.clip(); const sheen = x.createLinearGradient(0, 0, 0, Math.min(H * 0.4, 260)); sheen.addColorStop(0, 'rgba(255,255,255,0.12)'); sheen.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = sheen; x.fillRect(0, 0, W, Math.min(H * 0.4, 260)); x.restore();
      const rim = x.createLinearGradient(0, 0, 0, H); rim.addColorStop(0, 'rgba(255,255,255,0.62)'); rim.addColorStop(0.4, 'rgba(255,255,255,0.22)'); rim.addColorStop(1, 'rgba(255,255,255,0.14)');
      rr(x, 4, 4, W - 8, H - 8, 45); x.lineWidth = 3; x.strokeStyle = rim; x.stroke();
      x.fillStyle = INK; x.font = '700 54px ' + FONT; x.textAlign = 'left'; x.textBaseline = 'middle';
      x.fillText(w.title, 34, 44);
      x.fillStyle = 'rgba(233,238,245,0.16)'; x.fillRect(28, 76, W - 56, 2);
      x.save(); x.translate(0, 84);
      if (w.spec.draw) w.spec.draw(x, W, H - 84, w);
      (w.spec.spots || []).forEach((sp) => { // the parts of the window that can be picked
        const hot = w.hot === sp;
        rr(x, sp.x, sp.y, sp.w, sp.h, Math.min(30, sp.h / 2));
        x.fillStyle = hot ? 'rgba(255,216,138,0.26)' : 'rgba(255,255,255,0.10)'; x.fill();
        x.lineWidth = hot ? 4 : 2; x.strokeStyle = hot ? GOLD : 'rgba(233,238,245,0.35)'; x.stroke();
        if (sp.slide) { // a slider: a track with a knob at its value
          const v = Math.max(0, Math.min(1, sp.value ? sp.value(w) : 0));
          x.fillStyle = 'rgba(127,200,255,0.55)'; rr(x, sp.x + 6, sp.y + sp.h / 2 - 5, (sp.w - 12) * v, 10, 5); x.fill();
          x.fillStyle = INK; x.beginPath(); x.arc(sp.x + 6 + (sp.w - 12) * v, sp.y + sp.h / 2, Math.min(18, sp.h / 2 - 4), 0, 7); x.fill();
        }
        if (sp.paint) sp.paint(x, sp, hot, w); // (a part that draws itself: a picture card, say)
        if (sp.label) { x.fillStyle = INK; x.font = '700 52px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(typeof sp.label === 'function' ? sp.label(w) : sp.label, sp.x + sp.w / 2, sp.y + sp.h / 2 + (sp.slide ? -sp.h / 2 - 34 : 3)); }
      });
      x.restore();
      w.tex.needsUpdate = true;
    }
    function spotAt(w, hit) { // the part of the window under the ring, from where the ring is on the panel
      if (!hit) return null;
      const px = (hit.x / w.w + 0.5) * w.c.width, py = (0.5 - hit.y / w.h) * w.c.height - 84;
      return (w.spec.spots || []).find((sp) => px >= sp.x && px <= sp.x + sp.w && py >= sp.y && py <= sp.y + sp.h) || null;
    }
    const frac = (w, sp, hit) => Math.max(0, Math.min(1, ((hit.x / w.w + 0.5) * w.c.width - sp.x - 6) / (sp.w - 12)));
    function close(w, quiet) {
      const i = list.indexOf(w);
      if (i < 0) return;
      list.splice(i, 1);
      w.targets.forEach((t) => pointer.remove(t));
      scene.remove(w.g);
      w.tex.dispose();
      saved[w.id] = Object.assign(saved[w.id] || {}, { yaw: +(w.yaw / D).toFixed(1), pitch: +(w.pitch / D).toFixed(1), s: +w.s.toFixed(2), open: false });
      store.set(key, saved);
      if (!quiet && w.spec.onClose) w.spec.onClose(w);
    }
    const api = {
      list, R, MAX, place, save,
      get NEAR() { return NEAR; },
      near(n) { NEAR = n || R; list.forEach(place); return NEAR; }, /* (move every window to this distance, now and from here on; nothing: back to R) */
      // Words in a window, at a size that can be read through the lenses (60 pixels: 2.3 degrees at this distance),
      // wrapped to the window's width. Give it the lines or paragraphs; it gives back where the words ended.
      text(x, W, lines, opt) {
        const px = (opt && opt.px) || 60, left = (opt && opt.x) || 34, width = (opt && opt.w) || W - left - 34;
        let y = (opt && opt.y) || 12;
        x.fillStyle = (opt && opt.color) || INK; x.textAlign = 'left'; x.textBaseline = 'top'; x.font = '600 ' + px + 'px ' + FONT;
        (Array.isArray(lines) ? lines : [lines]).forEach((para) => {
          let line = '';
          String(para).split(' ').forEach((wd) => { if (line && x.measureText(line + ' ' + wd).width > width) { x.fillText(line, left, y); y += px * 1.22; line = wd; } else line = line ? line + ' ' + wd : wd; });
          x.fillText(line, left, y); y += px * 1.22 + ((opt && opt.gap) || 0);
        });
        return y;
      },
      layout: () => store.get(key, {}),
      get: (id) => list.find((w) => w.id === id) || null,
      closeAll() { list.slice().forEach((w) => close(w, true)); },
      open(spec) {
        let w = api.get(spec.id);
        if (w) { w.used = performance.now(); return w; }
        if (list.length >= MAX) close(list.slice().sort((p, q) => p.used - q.used)[0]); // the one used longest ago makes room
        const ww = spec.w || 0.9, hh = spec.h || 0.6, PX = spec.px || 1000; // (px: the window's drawing points to a metre; fewer makes everything on it larger)
        const c = document.createElement('canvas'); c.width = Math.round(ww * PX); c.height = Math.round(hh * PX);
        const tex = VRE.sharp(new THREE.CanvasTexture(c));
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(ww, hh), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
        panel.renderOrder = 30;
        const g = new THREE.Group();
        g.add(panel);
        w = { id: spec.id, title: spec.title || '', spec, w: ww, h: hh, c, x: c.getContext('2d'), tex, g, panel, targets: [], hot: null, used: performance.now(), yaw: 0, pitch: -8 * D, s: 1,
          redraw() { paint(w); }, close() { close(w); } };
        // where it opens: where it was left, or straight ahead of where you are looking now and a little below eye level
        const was = saved[spec.id];
        if (was && typeof was.yaw === 'number') { w.yaw = was.yaw * D; w.pitch = (was.pitch || 0) * D; w.s = Math.max(0.6, Math.min(1.8, was.s || 1)); }
        else {
          camera.getWorldDirection(fwd);
          w.yaw = Math.atan2(fwd.x, -fwd.z);
          const near = (y) => list.some((q) => Math.abs(((q.yaw - y + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 24 * D);
          for (let k = 1; near(w.yaw) && k <= 6; k++) w.yaw += (k % 2 ? 1 : -1) * k * 38 * D; // not on top of another window
        }
        // the bar, the dot that closes, the corner that sizes
        const lit = (m) => (on) => { m.material.opacity = on ? 1 : 0.75; m.scale.setScalar(on ? 1.15 : 1); };
        const bar = glyph([0.34, 0.085], (x) => { x.fillStyle = INK; rr(x, 4, 52, 120, 24, 12); x.fill(); });
        bar.position.set(0, -hh / 2 - 0.075, 0);
        const dotM = glyph([0.07, 0.07], (x) => { x.fillStyle = INK; x.beginPath(); x.arc(64, 64, 40, 0, 7); x.fill(); x.strokeStyle = '#070b14'; x.lineWidth = 10; x.beginPath(); x.moveTo(46, 46); x.lineTo(82, 82); x.moveTo(82, 46); x.lineTo(46, 82); x.stroke(); });
        dotM.position.set(-0.27, -hh / 2 - 0.075, 0);
        const corner = glyph([0.09, 0.09], (x) => { x.strokeStyle = INK; x.lineWidth = 16; x.lineCap = 'round'; x.beginPath(); x.arc(40, 40, 62, 0.15, Math.PI / 2 - 0.15); x.stroke(); });
        corner.position.set(ww / 2 + 0.01, -hh / 2 - 0.01, 0);
        g.add(bar, dotM, corner);
        let y0 = 0, p0 = 0, s0 = 1;
        // the patches that can be picked are larger than what is drawn, so each covers 3 degrees or more
        w.targets.push(pointer.add({ object: bar, hw: 0.17, hh: 0.045, kind: 'bar', pri: 2, win: w, on: {
          hover: lit(bar), dragStart() { y0 = w.yaw; p0 = w.pitch; w.used = performance.now(); },
          drag(d) { w.yaw = y0 + d.dyaw; w.pitch = Math.max(-50 * D, Math.min(50 * D, p0 + d.dpitch)); place(w); }, dragEnd: save } }));
        w.targets.push(pointer.add({ object: dotM, hw: 0.045, round: true, kind: 'close', pri: 2, win: w, on: { hover: lit(dotM), select() { close(w); } } }));
        w.targets.push(pointer.add({ object: corner, hw: 0.05, hh: 0.05, kind: 'size', pri: 2, win: w, on: {
          hover: lit(corner), dragStart() { s0 = w.s; }, drag(d) { w.s = Math.max(0.6, Math.min(1.8, s0 * Math.exp((d.dyaw - d.dpitch) * 1.6))); place(w); }, dragEnd: save } }));
        w.targets.push(pointer.add({ object: panel, hw: ww / 2, hh: hh / 2, kind: 'panel', win: w, dwell: true, on: {
          hover(on) { if (!on && w.hot) { w.hot = null; paint(w); } },
          move(hit) { const sp = spotAt(w, hit); if (sp !== w.hot) { w.hot = sp; paint(w); } },
          select(hit) { const sp = spotAt(w, hit); w.used = performance.now(); if (!sp) return; if (sp.slide) sp.slide(frac(w, sp, hit), w); else if (sp.select) sp.select(w); paint(w); },
        } }));
        list.push(w);
        scene.add(g);
        place(w);
        paint(w);
        save();
        // it comes in softly, over a fifth of a second by the clock (a thing that pops into a moving view is easily missed)
        { const t0 = performance.now(), mats = [panel, bar, dotM, corner].map((m) => [m.material, m.material.opacity]);
          mats.forEach((r) => { r[0].opacity = 0; }); w.fadeIn = 0;
          const step = () => { const f = Math.min(1, (performance.now() - t0) / 200); w.fadeIn = f; if (list.indexOf(w) < 0) return; mats.forEach((r) => { r[0].opacity = r[1] * f; }); if (f < 1) requestAnimationFrame(step); };
          requestAnimationFrame(step); }
        if (o.sound && o.sound.snd.on && o.sound.ac) o.sound.tone('sine', 520, 780, 0.12, 0.14, { x: w.g.position.x, y: w.g.position.y, z: w.g.position.z });
        return w;
      },
    };
    return api;
  };

  // ---------- the list of apps ----------
  // apps.json is a list of { name, icon, kind, url or app, color }: kind "page" opens a web page (a game), kind "window"
  // opens a window that the page itself provides, named by `app`. An entry that is not right is left out with a warning,
  // and the rest still load: adding an app never needs a change to the code.
  VRE.readApps = function (json) {
    const apps = [], skipped = [];
    (Array.isArray(json) ? json : json && Array.isArray(json.apps) ? json.apps : []).forEach((e, i) => {
      const why = !e || typeof e !== 'object' ? 'not an entry'
        : typeof e.name !== 'string' || !e.name.trim() ? 'no name'
        : e.kind !== 'page' && e.kind !== 'window' ? 'kind must be "page" or "window"'
        : e.kind === 'page' && (typeof e.url !== 'string' || !/^(https:\/\/|\.{0,2}\/|[\w-]+[\w./-]*(\?|#|$))/.test(e.url) || /^\s*javascript:/i.test(e.url)) ? 'a page needs a url (https, or a path on this site)'
        : e.kind === 'window' && (typeof e.app !== 'string' || !e.app) ? 'a window needs an app name'
        : '';
      if (why) { skipped.push({ index: i, name: e && e.name, why }); try { console.warn('apps.json: entry ' + i + ' left out (' + why + ')'); } catch (x) {} return; }
      apps.push({ direct: e.direct === true, /* direct: picked, it opens at once, with no card first */ inside: e.inside === true, about: typeof e.about === 'string' ? e.about.trim().slice(0, 90) : '', name: e.name.trim().slice(0, 24), icon: typeof e.icon === 'string' && e.icon ? [...e.icon].slice(0, 2).join('') : e.name.trim()[0].toUpperCase(), kind: e.kind, url: e.url, app: e.app, color: /^#[0-9a-f]{6}$/i.test(e.color || '') ? e.color : '#35507a' });
    });
    return { apps, skipped };
  };
  VRE.loadApps = async function (url) {
    try { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); return VRE.readApps(await r.json()); }
    catch (e) { try { console.warn('apps.json could not be read: ' + (e && e.message)); } catch (x) {} return { apps: [], skipped: [], failed: true }; }
  };
  // the address a game is opened at from the home screen: it is told where it was opened from, so it can offer the way back
  VRE.fromHome = (url) => url + (url.includes('?') ? '&' : '?') + 'from=home';

  // ---------- the home screen ----------
  // Round icons on a gentle curve a metre and a half away, a little below eye level. Each covers about 7 degrees, with
  // 11 degrees from one to the next, so the ring cannot rest on two at once. Look at one and pinch: a game opens as its
  // own page; a window app opens a window.
  // const home = VRE.home({ scene, pointer, apps, onPage(url, app), onWindow(app) });   home.show(true / false)
  // With shape: 'tile' each app is a card in place of a round icon: its sign over its name, 15 degrees wide and 10.5
  // tall, three to a row, the name in letters over 2 degrees tall.
  VRE.home = function (o) {
    const TILE = o.shape === 'tile';
    const R = o.R || 1.5, PER_ROW = o.perRow || (TILE ? 3 : 4), STEP = (TILE ? 16.2 : 11) * D, ROW = (TILE ? 11.6 : 11.5) * D, TOP = (o.pitch != null ? o.pitch : -1) * D, ICON = VRE.sizeAt(7, R) / 2;
    const TW = VRE.sizeAt(15, R), TH = VRE.sizeAt(10.5, R), LIFT0 = o.lift || 0; let LIFT = LIFT0; /* (lift: if given, the tile aimed at comes this far towards you, in metres: real depth, seen by the two eyes. The home sets it from a button in Settings: api.setLift) */
    const card = (app) => {
      // a tile carries only what can be read at a glance: its sign, and its name in letters over two degrees tall
      const c = document.createElement('canvas'); c.width = 600; c.height = 420;
      const x = c.getContext('2d'), rr = (a, b, w, h, r) => { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); };
      // Glass, as far as a phone can afford it (2.31.0; after Apple's and Google's guidance for things that float in a
      // room: see-through before solid, round before square, a light rim and a soft shadow for depth). The room is not
      // blurred behind it: that would be a second pass over the camera's picture at every frame. It is tinted, lit from
      // above and rimmed, and the words carry their own faint shadow so they stand clear of a bright room.
      const IN = 16, CW = 600 - IN * 2, CH = 420 - IN * 2 - 6, RAD = 76;
      x.save(); x.shadowColor = 'rgba(0,0,0,0.5)'; x.shadowBlur = 20; x.shadowOffsetY = 7; rr(IN, IN, CW, CH, RAD); x.fillStyle = 'rgba(8,13,26,0.35)'; x.fill(); x.restore();
      const g = x.createLinearGradient(0, IN, 0, IN + CH);
      g.addColorStop(0, 'rgba(58,76,112,0.50)'); g.addColorStop(1, 'rgba(12,18,34,0.62)');
      rr(IN, IN, CW, CH, RAD); x.fillStyle = g; x.fill();
      x.save(); x.clip(); const sheen = x.createLinearGradient(0, IN, 0, IN + CH * 0.5); sheen.addColorStop(0, 'rgba(255,255,255,0.17)'); sheen.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = sheen; x.fillRect(IN, IN, CW, CH * 0.5); x.restore();
      const rim = x.createLinearGradient(0, IN, 0, IN + CH); rim.addColorStop(0, 'rgba(255,255,255,0.78)'); rim.addColorStop(0.5, 'rgba(255,255,255,0.28)'); rim.addColorStop(1, 'rgba(255,255,255,0.16)');
      rr(IN + 2, IN + 2, CW - 4, CH - 4, RAD - 2); x.lineWidth = 4; x.strokeStyle = rim; x.stroke();
      x.fillStyle = app.color; x.beginPath(); x.arc(300, 116, 72, 0, 7); x.fill();
      { const hi = x.createRadialGradient(276, 88, 6, 300, 116, 72); hi.addColorStop(0, 'rgba(255,255,255,0.34)'); hi.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = hi; x.fill(); x.lineWidth = 3; x.strokeStyle = 'rgba(255,255,255,0.4)'; x.stroke(); }
      x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = (/[\u0000-\u00ff]/.test(app.icon[0]) ? '700 84px ' : '84px ') + 'system-ui, sans-serif'; x.fillText(app.icon, 300, 122);
      /* the name, in a size that fits: never squeezed sideways (a long single word is set smaller, down to 60) */
      const FACE = '"Instrument Sans", system-ui, sans-serif', AW = CW - 56;
      x.font = '700 84px ' + FACE;
      const words = app.name.split(' '); let l1 = '', l2 = '';
      words.forEach((wd) => { if (!l2 && x.measureText((l1 + ' ' + wd).trim()).width < AW) l1 = (l1 + ' ' + wd).trim(); else l2 = (l2 + ' ' + wd).trim(); });
      const widest = Math.max(x.measureText(l1).width, x.measureText(l2).width), px = Math.max(60, Math.min(84, Math.floor((84 * AW) / Math.max(1, widest))));
      c.fit = px; x.font = '700 ' + px + 'px ' + FACE;
      x.shadowColor = 'rgba(0,0,0,0.55)'; x.shadowBlur = 8; x.shadowOffsetY = 2;
      x.fillText(l1, 300, l2 ? 252 : 292, AW + 30); if (l2) x.fillText(l2, 300, 252 + px * 1.06, AW + 30);
      x.shadowColor = 'transparent';
      return VRE.sharp(new THREE.CanvasTexture(c));
    };
    // what you are aiming at wears an outline (after Google's guidance for glasses: an outline says "this one" more
    // plainly than a change of size, and the name on the tile does not move). One picture, shared by every tile.
    let rimTex = null;
    const outlineTex = () => {
      if (rimTex) return rimTex;
      const c = document.createElement('canvas'); c.width = 600; c.height = 420;
      const x = c.getContext('2d'), IN = 16, CW = 600 - IN * 2, CH = 420 - IN * 2 - 6, RAD = 76;
      x.beginPath(); x.moveTo(IN + RAD, IN); x.arcTo(IN + CW, IN, IN + CW, IN + CH, RAD); x.arcTo(IN + CW, IN + CH, IN, IN + CH, RAD); x.arcTo(IN, IN + CH, IN, IN, RAD); x.arcTo(IN, IN, IN + CW, IN, RAD); x.closePath();
      x.shadowColor = 'rgba(255,216,138,0.9)'; x.shadowBlur = 12; x.lineWidth = 9; x.strokeStyle = '#fff3d6'; x.stroke();
      return (rimTex = VRE.sharp(new THREE.CanvasTexture(c)));
    };
    const g = new THREE.Group(), icons = [];
    o.scene.add(g);
    const disc = (app) => {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const x = c.getContext('2d'), gr = x.createRadialGradient(96, 80, 20, 128, 128, 128);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.12, app.color); gr.addColorStop(1, '#0b1424');
      x.fillStyle = gr; x.beginPath(); x.arc(128, 128, 120, 0, 7); x.fill();
      x.lineWidth = 6; x.strokeStyle = 'rgba(233,238,245,0.55)'; x.stroke();
      x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = (/[\u0000-ÿ]/.test(app.icon[0]) ? '700 120px ' : '120px ') + 'system-ui, sans-serif';
      x.fillText(app.icon, 128, 136);
      return new THREE.CanvasTexture(c);
    };
    // Moving them about (movable: true, with a key to remember the order under). Pinch a tile and turn your head: it
    // comes with you. Let go and it settles into the nearest place on the grid, and the tile that was there takes the
    // place it left. A pinch without a turn of the head is still a pick. The order is kept on this phone.
    const MOVE = !!o.movable, orderKey = o.key || 'vrHomeOrder';
    if (MOVE) { const saved = store.get(orderKey, []); if (Array.isArray(saved) && saved.length) o.apps = o.apps.slice().sort((a, b) => { const x = saved.indexOf(a.name), y = saved.indexOf(b.name); return (x < 0 ? 1e3 : x) - (y < 0 ? 1e3 : y); }); }
    const rows = Math.ceil(o.apps.length / PER_ROW);
    const slot = (i) => { // where the i-th place on the grid is
      const r = Math.floor(i / PER_ROW), inRow = Math.min(PER_ROW, o.apps.length - r * PER_ROW), k = i - r * PER_ROW;
      return { yaw: (k - (inRow - 1) / 2) * STEP, pitch: TOP - r * ROW + ((rows - 1) * ROW) / 2 };
    };
    const put = (ic, yaw, pitch) => { ic.yaw = yaw; ic.pitch = pitch; ic.holder.position.set(Math.sin(yaw) * Math.cos(pitch) * R, Math.sin(pitch) * R, -Math.cos(yaw) * Math.cos(pitch) * R); ic.holder.lookAt(0, 0, 0); ic.holder.updateMatrixWorld(true); };
    const api = { moves: 0 };
    o.apps.forEach((app, i) => {
      const { yaw, pitch } = slot(i);
      const m = new THREE.Mesh(TILE ? new THREE.PlaneGeometry(TW, TH) : new THREE.CircleGeometry(ICON, 48), new THREE.MeshBasicMaterial({ map: TILE ? card(app) : disc(app), transparent: true, depthTest: false, depthWrite: false }));
      m.renderOrder = 25;
      const holder = new THREE.Group();
      holder.position.set(Math.sin(yaw) * Math.cos(pitch) * R, Math.sin(pitch) * R, -Math.cos(yaw) * Math.cos(pitch) * R);
      holder.lookAt(0, 0, 0);
      const label = VRE.textPlane(ICON * 3.6, ICON * 0.86, 432, 104);
      label.position.set(0, -ICON * 1.56, 0);
      VRE.drawText(label, [app.name], { bg: false });
      label.visible = !TILE; // a tile carries its own name
      holder.add(m, label);
      const rimM = TILE ? new THREE.Mesh(new THREE.PlaneGeometry(TW, TH), new THREE.MeshBasicMaterial({ map: outlineTex(), transparent: true, depthTest: false, depthWrite: false })) : null;
      if (rimM) { rimM.renderOrder = 26; rimM.visible = false; holder.add(rimM); }
      g.add(holder);
      const t = o.pointer.add({ object: m, hw: TILE ? TW / 2 : ICON * 1.08, hh: TILE ? TH / 2 : ICON * 1.08, round: !TILE, kind: 'icon', pri: 1, app, on: {
        hover(on) { m.scale.setScalar(on ? (TILE ? (LIFT ? 1 : 1.03) : 1.16) : 1); if (TILE && LIFT) { m.position.z = on ? LIFT : 0; m.updateMatrixWorld(true); } if (rimM) { rimM.visible = on; rimM.scale.setScalar(on && !LIFT ? 1.03 : 1); rimM.position.z = on ? LIFT : 0; } m.material.color.setScalar(on || !TILE ? 1 : 0.92); label.material.opacity = on ? 1 : 0.8; },
        select() { if (app.kind === 'page') { if (o.onPage) o.onPage(VRE.fromHome(app.url), app); else location.assign(VRE.fromHome(app.url)); } else if (o.onWindow) o.onWindow(app); },
      } });
      label.material.opacity = 0.8;
      if (TILE) m.material.color.setScalar(0.92);
      const ic = { app, mesh: m, rim: rimM, holder, target: t, yaw, pitch, slot: i };
      icons.push(ic);
      if (MOVE) {
        let y0 = 0, p0 = 0;
        t.on.dragStart = () => { y0 = ic.yaw; p0 = ic.pitch; m.renderOrder = 27; holder.scale.setScalar(1.12); }; // lifted a little, and drawn over the others
        t.on.drag = (d) => put(ic, y0 + d.dyaw, Math.max(-55 * D, Math.min(55 * D, p0 + d.dpitch)));
        t.on.dragEnd = () => {
          m.renderOrder = 25; holder.scale.setScalar(1);
          // the nearest place on the grid; whoever is there swaps with this one
          let best = ic.slot, bd = Infinity;
          for (let j = 0; j < icons.length; j++) { const q = slot(j), dd = Math.hypot((q.yaw - ic.yaw) * Math.cos(ic.pitch), q.pitch - ic.pitch); if (dd < bd) { bd = dd; best = j; } }
          const other = icons.find((x) => x.slot === best);
          if (other && other !== ic) { other.slot = ic.slot; const q = slot(other.slot); put(other, q.yaw, q.pitch); api.moves++; }
          ic.slot = best;
          const q = slot(best); put(ic, q.yaw, q.pitch);
          store.set(orderKey, icons.slice().sort((a, b) => a.slot - b.slot).map((x) => x.app.name));
          if (o.onMoved) o.onMoved(ic, other && other !== ic ? other : null);
        };
      }
    });
    Object.assign(api, { setLift(v) { icons.forEach((ic) => { if (ic.target.on.hover) ic.target.on.hover(false); }); LIFT = v || 0; return LIFT; }, get lift() { return LIFT; } });
    Object.assign(api, { group: g, icons, R, slot, show(on) { g.visible = on; }, order: () => icons.slice().sort((a, b) => a.slot - b.slot).map((x) => x.app.name) });
    Object.defineProperty(api, 'shown', { get: () => g.visible });
    return api;
  };

  // ---------- a sky to stand in, drawn here ----------
  // One picture of a whole surrounding (twice as wide as tall, the way a world map wraps a globe): dusk above, a soft
  // glow along the horizon, stars, and dark ground. Made by this code, so there is nothing to download.
  VRE.skyTexture = function () {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
    const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#04070f'); g.addColorStop(0.38, '#0b1730'); g.addColorStop(0.5, '#2a3f6b'); g.addColorStop(0.505, '#0a1322'); g.addColorStop(1, '#05080f');
    x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
    let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 520; i++) { const y = Math.acos(rnd()) / Math.PI * 512 * 0.98, b = 0.35 + rnd() * 0.65; x.fillStyle = `rgba(${220 + (rnd() * 35) | 0},${225 + (rnd() * 30) | 0},255,${b})`; x.fillRect(rnd() * 1024, y, rnd() < 0.12 ? 2 : 1, rnd() < 0.12 ? 2 : 1); }
    x.strokeStyle = 'rgba(127,200,255,0.10)'; x.lineWidth = 1;
    for (let k = 1; k <= 6; k++) { const y = 256 + 256 * (1 - 1 / (1 + k * 0.5)) * 0.9; x.beginPath(); x.moveTo(0, y); x.lineTo(1024, y); x.stroke(); }
    const t = new THREE.CanvasTexture(c);
    return t;
  };

  // ---------- see-through ----------
  // The rear camera's picture behind everything, the same flat picture in both eyes: it shows the room, it does not
  // give it depth. One dial blends three things: the camera as it is (0), the camera dimmed so windows stand out (0.5),
  // and a whole surrounding scene in place of the room (1).
  // The picture is the very video that the hand finder already reads, sent to the graphics chip once a picture; it is
  // never opened or decoded a second time. It is laid out by angle (the camera's view across, in degrees), so a thing
  // straight ahead in the room is straight ahead in the viewer. The widest camera sees more than the eye does through
  // the lenses, so only the middle of its picture ends up in view.
  // const pass = VRE.passthrough({ camera, scene, vid, across: 100 });   pass.set(0..1)   pass.update()  each picture
  VRE.passthrough = function (o) {
    const FAR = 90, camera = o.camera;
    // The camera gives 60 pictures a second; the room behind everything does not need them all. Each one sent to the
    // graphics chip costs time the drawing needs (the phone's report of 28 Nov: 41 pictures a second at home, 97% of
    // them late). So the picture is sent 30 times a second at most, and not at all while the sky covers it.
    const tex = new THREE.Texture(o.vid);
    tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.format = THREE.RGBFormat;
    let sentAt = 0;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, depthTest: false, depthWrite: false }));
    plane.renderOrder = -20; plane.position.z = -FAR; plane.frustumCulled = false;
    camera.add(plane);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(60, 48, 24), new THREE.MeshBasicMaterial({ map: o.sky || VRE.skyTexture(), side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false }));
    sky.renderOrder = -10; sky.frustumCulled = false; sky.scale.x = -1; // seen from inside, so flipped to read the right way round
    o.scene.add(sky);
    const P = { value: 0, across: o.across || 100, w: 0, h: 0, turn: 0, live: false };
    const api = {
      plane, sky, state: P,
      get value() { return P.value; },
      // 0 the room as the camera sees it, 0.5 the room dimmed, 1 the scene in its place
      set(v) {
        P.value = v = Math.max(0, Math.min(1, v));
        const b = v <= 0.5 ? 1 - v * 1.3 : 0.35 * (1 - (v - 0.5) * 2);
        plane.material.color.setScalar(Math.max(0, b));
        sky.material.opacity = v <= 0.5 ? 0 : (v - 0.5) * 2;
        sky.visible = v > 0.5;
        plane.visible = P.live && v < 1;
        if (!P.live) { sky.visible = true; sky.material.opacity = 1; } // no camera: the scene is all there is
        if (P.dark) { sky.visible = false; plane.visible = false; }    // black: neither the room nor the scene, nothing but what floats in it
      },
      // dark(true): a completely black surrounding, for watching a video with nothing else in sight; dark(false): back to the dial's setting
      dark(on) { P.dark = !!on; this.set(P.value); return P.dark; },
      get isDark() { return !!P.dark; },
      get view() { return { across: P.across, w: P.w, h: P.h, turn: P.turn, live: P.live }; }, /* (what the camera's picture covers: for placing what is recognised in it) */
      // the camera's view across, in degrees (the widest lens is about 100, the ordinary one about 68), and whether the
      // picture is turned a quarter with the phone (rotation lock)
      update(turnDeg) {
        const vw = o.vid.videoWidth, vh = o.vid.videoHeight, live = !!(vw && vh && o.vid.readyState >= 2);
        if (live !== P.live) { P.live = live; api.set(P.value); }
        const t = performance.now();
        if (live && plane.visible && t - sentAt >= 1000 / (o.perSecond || 30) - 2) { sentAt = t; tex.needsUpdate = true; P.sent = (P.sent || 0) + 1; }
        if (!live || (vw === P.w && vh === P.h && (turnDeg || 0) === P.turn)) return;
        P.w = vw; P.h = vh; P.turn = turnDeg || 0;
        // True size first: the picture as wide as the camera's own view. But the eye sees about 42 degrees up and down
        // through the lens, more than a sideways camera picture is tall, and bands of black above and below spoil it
        // more than a little enlargement does. So it is enlarged just enough to cover the view (P.zoom says by how much;
        // 1 is true size). Turned a quarter with the phone, width and height swap roles.
        const trueW = 2 * FAR * Math.tan((P.across * D) / 2), cover = 2 * FAR * Math.tan(42 * D), turned = Math.abs(P.turn) === 90;
        const tall = (trueW * vh) / vw, need = Math.max(cover / (turned ? trueW : tall), cover / (turned ? tall : trueW), 1);
        P.zoom = need;
        plane.scale.set(trueW * need, tall * need, 1);
        plane.rotation.z = P.turn * D;
      },
      dispose() { camera.remove(plane); o.scene.remove(sky); tex.dispose(); },
    };
    api.set(o.value != null ? o.value : 0);
    return api;
  };

  // ---------- the floor: lines of equal distance ----------
  // A flat picture has no depth; a floor with lines on it has. The lines here are level sets: each joins the places
  // that are the same distance from something. With a room measured (three or more corners marked at the foot of the
  // walls), that something is the nearest wall: the walls themselves are drawn, and inside them a line every half
  // metre in from the walls, like the contours of a map. With no room measured, it is you: rings every half metre
  // out from where you stand. The lines lie at floor height (your eye height below the eyes), so the two eyes see
  // them running away at their true distances, and what floats in the room is seen to float above a floor.
  // floor.dist(x, z) is the rule itself: inside the marks, how far to the nearest wall; outside them, the same with
  // a minus sign; with no room, how far from you.
  VRE.floor = function (o) {
    const N = o.px || 1024, c = document.createElement('canvas'); c.width = c.height = N;
    const x = c.getContext('2d'), tex = new THREE.CanvasTexture(c); tex.anisotropy = 4;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2; mesh.renderOrder = -5; mesh.frustumCulled = false; mesh.visible = false; o.scene.add(mesh);
    const F = { mesh, canvas: c, h: 1.2, pts: [], ext: 4.2, step: o.step || 0.5, drawn: 0, ms: 0 };
    F.dist = (px, pz) => {
      const P = F.pts; if (P.length < 3) return Math.sqrt(px * px + pz * pz);
      let best = 1e9, inside = false;
      for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
        const a = P[j], b = P[i], ex = b.x - a.x, ez = b.z - a.z, t = Math.max(0, Math.min(1, ((px - a.x) * ex + (pz - a.z) * ez) / (ex * ex + ez * ez || 1)));
        const dx = px - a.x - ex * t, dz = pz - a.z - ez * t, d = dx * dx + dz * dz; if (d < best) best = d;
        if ((a.z > pz) !== (b.z > pz) && px < ((b.x - a.x) * (pz - a.z)) / (b.z - a.z) + a.x) inside = !inside;
      }
      return inside ? Math.sqrt(best) : -Math.sqrt(best);
    };
    F.set = (h, pts) => {
      const t0 = performance.now();
      F.h = h || 1.2; F.pts = (pts || []).map((q) => ({ x: q.x, z: q.z })); const room = F.pts.length >= 3;
      F.ext = room ? Math.min(9, Math.max(1.5, ...F.pts.map((q) => Math.max(Math.abs(q.x), Math.abs(q.z)))) + 0.3) : 4.2;
      const img = x.createImageData(N, N), px = img.data, E = F.ext, S = F.step, SIG = 0.022;
      for (let j = 0; j < N; j++) {
        const wz = ((j + 0.5) / N - 0.5) * 2 * E; // (the top of the picture is straight ahead)
        for (let i = 0; i < N; i++) {
          const wx = ((i + 0.5) / N - 0.5) * 2 * E, d = F.dist(wx, wz), k = (j * N + i) * 4;
          let a = 0, r = 190, g = 222, b = 255;
          if (room) {
            if (d > -0.035) { const m = d - Math.floor(d / S) * S, e = Math.min(m, S - m); a = 0.06 + 0.5 * Math.exp(-(e * e) / (SIG * SIG));
              if (Math.abs(d) < 0.035) { a = 0.9; r = 255; g = 216; b = 138; } } // (the walls themselves, in the gold of the posts)
          } else if (d > 0.45 && d < E - 0.05) { const m = d - Math.floor(d / S) * S, e = Math.min(m, S - m); a = 0.55 * Math.exp(-(e * e) / (SIG * SIG)) * (1 - d / E); } // (rings, fainter further out; none under your feet)
          px[k] = r; px[k + 1] = g; px[k + 2] = b; px[k + 3] = Math.round(a * 255);
        }
      }
      x.putImageData(img, 0, 0); tex.needsUpdate = true;
      mesh.scale.set(2 * E, 2 * E, 1); mesh.position.set(0, -F.h, 0); mesh.updateMatrixWorld(true);
      F.drawn++; F.ms = performance.now() - t0; return F;
    };
    F.show = (on) => { mesh.visible = !!on; };
    return F;
  };

  // ---------- the shell: everything a spatial page needs, in one call ----------
  // Makes the drawing surface, the two eyes and the lens fitting, the head, the sound, the ring and (if asked) the
  // camera and the hand finder, and runs them every picture in the right order: the head first, then the hand, then the
  // ring, then the page's own work, then the drawing. A page built on it is a few lines: what is in the room.
  // const sh = VRE.shell({ hands: true, onFrame(now, dt, sh), onStart(sh), onExit(sh) });
  //   sh.start()   from the Start button's own press (the phone only asks about motion then)
  //   sh.scene, sh.camera, sh.head, sh.pointer, sh.sound, sh.vid, sh.hand { seen, pinch }, sh.info, sh.say(text)
  VRE.shell = function (o) {
    o = o || {};
    const $ = (id) => document.getElementById(id);
    const TOUCH = 'ontouchstart' in window || navigator.maxTouchPoints > 0, Q = new URLSearchParams(location.search);
    const STEREO = Q.has('stereo') ? Q.get('stereo') !== '0' : TOUCH;
    const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
    if (!$('vreStyle')) {
      const st = document.createElement('style'); st.id = 'vreStyle';
      st.textContent = '#vreVr{position:fixed;inset:0;background:#000;overflow:hidden;z-index:50}#vreView{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)}#vreView canvas{display:block;width:100%;height:100%}' +
        '#vreMid{position:absolute;left:50%;top:0;bottom:0;width:2px;margin-left:-1px;background:rgba(255,255,255,.35);pointer-events:none;z-index:1}#vreBtns{position:absolute;left:50%;bottom:6px;transform:translateX(-50%);display:flex;gap:8px;z-index:3}' +
        '#vreBtns button{font:500 15px system-ui,sans-serif;color:#e9eef5;background:rgba(233,238,245,.14);border:0;border-radius:10px;padding:8px 14px}' +
        '#vreTurn{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;background:rgba(7,11,20,.92);color:#e9eef5;font:1.1rem system-ui,sans-serif;z-index:2}#vreVr [hidden]{display:none!important}#vreVid{position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none}' +
        '#vreDevBox{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:70;pointer-events:none;display:flex;align-items:flex-end;justify-content:space-around;padding-bottom:9%;box-sizing:border-box}' +
        '#vreWayBox{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:75;pointer-events:none;display:flex;align-items:center;justify-content:space-around}' +
        '.vreWay{width:34%;max-width:200px;margin-top:-12%;background:rgba(7,11,20,.88);border:2px solid #ffd88a;border-radius:12px;padding:8px 10px;text-align:center;font:600 12px/1.3 system-ui,sans-serif;color:#e9eef5}.vreWay i{display:block;height:6px;margin-top:6px;border-radius:3px;background:rgba(233,238,245,.2);overflow:hidden}.vreWay i b{display:block;height:100%;width:0;background:#ffd88a}' +
        '.vreDev{width:36%;max-width:190px;background:rgba(0,0,0,.82);border:2px solid #c0392b;border-radius:8px;overflow:hidden;font:600 9px/1.25 ui-monospace,Menlo,monospace;color:#fff}.vreDev canvas{display:block;width:100%;height:auto}.vreDev pre{margin:0;padding:3px 5px;white-space:pre-wrap;font:inherit}';
      document.head.appendChild(st);
    }
    const root = document.createElement('div'); root.id = 'vreVr'; root.hidden = true;
    root.innerHTML = '<div id="vreView"><div id="vreMid"></div></div><div id="vreTurn" hidden>📱↻ Turn the phone sideways and put it in the viewer.</div><div id="vreBtns"><button id="vreRecenter">Recenter</button><button id="vreExit">Exit</button></div><div id="vreDevBox" hidden></div><div id="vreWayBox" hidden></div><video id="vreVid" playsinline muted></video>';
    (o.mount || document.body).appendChild(root);
    // the lens fitting reads its switch and size from the page; a page without them gets them, hidden, set from what was saved
    ['lensOn', 'lensSize', 'lensSizeO'].forEach((id) => { if (!$(id)) { const e = document.createElement(id === 'lensSizeO' ? 'output' : 'input'); e.id = id; if (id === 'lensOn') { e.type = 'checkbox'; e.checked = true; } if (id === 'lensSize') { e.type = 'range'; e.min = 80; e.max = 125; e.value = 100; } e.hidden = true; root.appendChild(e); } });

    const S = { on: false, ready: true, w: 1, h: 1, counting: false, count: 0, hands: false, why: '', stream: null };
    VRE.eyeCap = 2200;
    const { renderer, perf, pace } = VRE.screen(() => S.on, { max: 3, min: 2.5 });
    renderer.autoClear = false;
    // The line between the two eyes is part of the view, not of the page: with the phone's rotation lock on the view is
    // drawn a quarter turn round, and the line has to turn with it to stay between the lenses (it did not, at first:
    // it ran across both eyes, seen on the phone on 28 Nov).
    $('vreView').appendChild(renderer.domElement);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(78, 1, 0.05, 300);
    scene.add(camera);
    const stereo = new THREE.StereoCamera();
    stereo.eyeSep = 0.064;
    const { lens, lensRender } = VRE.lens({ renderer, scene, camera, stereo });
    const sound = VRE.sound(camera);
    const vid = $('vreVid'), info = {};
    const hand = { seen: false, pinch: false, looks: 0, found: 0, t: 0, count: 0, tally: [0, 0, 0], gesture: '', gestures: {}, get two() { return two; } };
    const gestHold = VRE.gestureHold({ ms: 600 });
    // How many hands are in view: none, one or two. Kept for every look, whoever asked for it (this page or a game it
    // lent the finder to, and counted before a game is handed only its one hand): hand.count is the latest answer,
    // hand.tally how many looks found none, one and two.
    const counted = (n) => { hand.count = Math.min(2, n | 0); hand.tally[hand.count]++; };
    const pinch = VRE.pinch(), gate = VRE.lookGate({ max: 30, slowMax: 20 }), guard = VRE.handGuard();
    let hands = null, cam = null, wake = null, last = 0;
    const head = VRE.head({ camera, el: renderer.domElement, onTurn: layout, onTap: () => { if (S.on) pointer.press(); } });
    const pointer = VRE.pointer({ camera, sound, allowDwell: o.dwell !== false, onRecenter: () => { head.recenter(); note('Straight ahead set', 1200); }, onPick: (t, hit) => o.onPick && o.onPick(t, hit, sh) });
    // a line of words in front of you for a moment (the count before straight ahead is set, "straight ahead set")
    const noteM = VRE.textPlane(1.1, 0.26, 880, 208);
    noteM.position.set(0, -0.32, -1.45); noteM.renderOrder = 70; noteM.visible = false;
    camera.add(noteM);
    let noteUntil = 0;
    function note(text, ms) { VRE.drawText(noteM, Array.isArray(text) ? text : [text]); noteM.visible = true; noteUntil = performance.now() + (ms || 1500); }
    // ---------- the dev view: what the hand finder sees ----------
    // A small panel in each eye, on top of everything (a game running inside this page too): the camera's picture with
    // the hand's 21 points drawn on it, the part of the picture being searched, and the figures: whether a hand is
    // seen, how often it is looked for and found, how long a look takes, the pinch. It is drawn about eight times a
    // second, so it costs little. It is not fitted to the lenses, so it sits near the middle of each eye, low down.
    const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
    const dev = {
      on: !!store.get('vrDev', false), lm: null, by: '', at: 0, ms: 0, log: [], el: null, timer: 0,
      saw(lm, by, ms) { // one look's answer: the hand's points in whole-picture terms, or nothing
        const t = performance.now();
        dev.lm = lm ? lm.map((q) => ({ x: q.x, y: q.y })) : null; dev.by = by; dev.at = t; dev.ms += ((ms || 0) - dev.ms) * 0.2;
        dev.log.push([t, lm ? 1 : 0]); while (dev.log.length && t - dev.log[0][0] > 2000) dev.log.shift();
      },
      figures() {
        const n = dev.log.length, found = dev.log.filter((r) => r[1]).length, L = dev.lm, hs = hands && hands.handSys;
        const d = (a, b) => Math.hypot(L[a].x - L[b].x, L[a].y - L[b].y);
        return { seen: !!L && performance.now() - dev.at < 500, by: dev.by, perSec: n / 2, foundPct: n ? Math.round((100 * found) / n) : 0, ms: dev.ms, palm: L ? d(5, 17) : 0, gap: L ? d(4, 8) / Math.max(1e-6, d(0, 9)) : 0, pinch: hand.pinch, finder: hs ? hs.on || 'none' : 'none', fails: hs ? hs.fails : 0, part: hands ? hands.roi.sUsed : 1, cam: vid.videoWidth + 'x' + vid.videoHeight };
      },
      draw() {
        if (!dev.el) return;
        const c = dev.el.querySelector('canvas'), x = c.getContext('2d'), W = c.width, H = c.height, F = dev.figures();
        x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
        if (vid.readyState >= 2) { try { x.drawImage(vid, 0, 0, W, H); } catch (e) {} }
        if (hands && hands.roi.sUsed < 1) { x.strokeStyle = 'rgba(127,200,255,0.9)'; x.lineWidth = 2; x.strokeRect(hands.roi.lUsed * W, hands.roi.tUsed * H, hands.roi.sUsed * W, hands.roi.sUsed * H); } // the part of the picture being searched
        if (dev.lm && F.seen) {
          x.strokeStyle = hand.pinch ? '#ffd88a' : '#7CFC8A'; x.lineWidth = 3; x.beginPath();
          BONES.forEach(([a, b]) => { x.moveTo(dev.lm[a].x * W, dev.lm[a].y * H); x.lineTo(dev.lm[b].x * W, dev.lm[b].y * H); }); x.stroke();
          x.fillStyle = '#fff'; [4, 8].forEach((i) => { x.beginPath(); x.arc(dev.lm[i].x * W, dev.lm[i].y * H, 5, 0, 7); x.fill(); });
        }
        const lines = [
          (F.seen ? 'HAND SEEN' : 'no hand') + (F.by ? ' (' + F.by + ' looking)' : ''),
          F.perSec.toFixed(0) + ' looks/s, found ' + F.foundPct + '%, ' + F.ms.toFixed(0) + ' ms each',
          'finder: ' + (F.finder === 'GPU' ? 'graphics chip' : F.finder === 'CPU' ? 'processor' : F.finder) + (F.fails ? ', failing x' + F.fails : '') + ', part ' + (F.part < 1 ? 'half' : 'whole'),
          'palm ' + (F.palm * 100).toFixed(0) + '% of picture, pinch gap ' + F.gap.toFixed(2) + (F.pinch ? ' PINCHED' : ''),
          'hands in view: ' + (hand.count === 2 ? 'TWO' : hand.count === 1 ? 'one' : 'none') + (S.front ? ' · FRONT camera: left and right are swapped' : ' · back camera'),
        ];
        dev.el.querySelector('pre').textContent = lines.join('\n');
        const twin = dev.el.nextSibling; // the same panel for the other eye
        if (twin && twin.className === 'vreDev') { const tc = twin.querySelector('canvas'); tc.getContext('2d').drawImage(c, 0, 0); twin.querySelector('pre').textContent = lines.join('\n'); twin.style.borderColor = dev.el.style.borderColor = F.seen ? '#7CFC8A' : '#c0392b'; }
        else dev.el.style.borderColor = F.seen ? '#7CFC8A' : '#c0392b';
      },
      show() {
        clearInterval(dev.timer);
        const box = $('vreDevBox');
        box.hidden = !(dev.on && S.on);
        if (box.hidden) return;
        if (!box.firstChild) {
          const one = () => { const d = document.createElement('div'); d.className = 'vreDev'; d.innerHTML = '<canvas width="320" height="180"></canvas><pre></pre>'; return d; };
          box.appendChild(one()); if (STEREO) box.appendChild(one());
        }
        dev.el = box.firstChild;
        dev.timer = setInterval(dev.draw, 125);
      },
      set(on) { dev.on = !!on; store.set('vrDev', dev.on); dev.show(); },
    };
    function layout() {
      const f = head.fit($('vreView'), renderer);
      // the dev view lies over the view, sized and turned as it is, so its two panels fall in the two eyes
      const vs = $('vreView').style;
      [$('vreDevBox').style, $('vreWayBox').style].forEach((bs) => { bs.width = vs.width; bs.height = vs.height; bs.transform = vs.transform; });
      S.w = f.w; S.h = f.h; S.ready = f.ready; S.turned = f.turned; S.rot = f.rot;
      $('vreTurn').hidden = !(S.on && !S.ready);
      $('vreMid').hidden = !STEREO || !S.ready;
    }
    addEventListener('resize', () => S.on && layout());
    // The time handed to the hand finder with each look. It must always be later than the last, or the finder refuses
    // every picture after. One clock serves every caller (this page, and a game it has lent the finder to), and if two
    // looks fall in the same thousandth of a second (a fast machine; seen in the checks, 28 Nov) the second is nudged on.
    // The front camera (the one that faces the player), for trying the hand finder with the phone out of the viewer:
    // prop the phone up, turn the dev view on, and watch your own hand being found. It is a testing aid: seen from the
    // front, left and right are swapped. A phone gives a page one camera at a time, so the back one is closed first.
    async function openFront() {
      const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      vid.srcObject = st; const pl = vid.play(); if (pl && pl.catch) pl.catch(() => {});
      const tr = st.getVideoTracks()[0];
      info.cam = tr.label || 'front camera'; info.camFps = (tr.getSettings && Math.round(tr.getSettings().frameRate || 0)) || 0;
      return st;
    }
    // cameraFace() answers at once which is in use (true: the front); cameraFace(true or false) switches, and answers when done
    function cameraFace(front) { return front == null ? !!S.front : faceTo(!!front); }
    async function faceTo(front) {
      if (!S.on || !S.stream || !cam || S.game || S.facing || front === !!S.front) return !!S.front;
      S.facing = true; S.camRetry = performance.now() + 20000; // (the camera's health check stands back meanwhile)
      S.stream.getTracks().forEach((t) => t.stop());
      try { if (front) { S.stream = await openFront(); S.front = true; } else { S.front = false; S.stream = await cam.startCamera(); } }
      catch (err) { S.front = false; try { S.stream = await cam.startCamera(); } catch (e2) {} }
      S.facing = false; S.camRetry = performance.now() + 3000; S.mutedSince = 0;
      return !!S.front;
    }
    let lastStamp = 0;
    const stamp = () => (lastStamp = Math.max(performance.now(), lastStamp + 0.05));
    // one look for the hand: at most 30 a second, never with a repeated time, fewer when the view runs slow
    function lookForHand(now) {
      // While no hand is in sight it is looked for 15 times a second, not 30: a look takes time out of the picture's
      // own, and here the head does the aiming, so nothing is lost but a fifteenth of a second in noticing a hand.
      if (!hand.seen && now - (hand.lookAt || 0) < 62) return;
      if (!hands || !hands.lm || vid.readyState < 2 || !gate(now, vid.currentTime, perf.ft > 22)) return;
      hand.lookAt = now;
      let res = null;
      const t0 = performance.now();
      try { res = hands.lm.detectForVideo(hands.roiSource(), stamp()); hands.handSys.fails = 0; }
      catch (e) { if (++hands.handSys.fails >= 20) hands.handSwap(e); return; }
      hand.looks++;
      const all = (res && res.landmarks) || []; let pi = hands.pick(all, hand.at);
      if (twoOn() && all.length === 2 && !hand.pinch && !two.stretch) pi = all[0][9].x > all[1][9].x ? 0 : 1; /* (two hands, each with its own order: the one on the right is the one that picks) */
      const lm = all[pi];
      hands.roiAfter(lm, all);
      hand.all = all; hand.worlds = (res && res.worldLandmarks) || []; hand.allAt = now; /* (every hand of this look, in whole-picture terms: for a page that gives each hand its own cursor) */
      counted(all.length);
      if (lm) hand.at = { x: lm[9].x, y: lm[9].y };
      const took = performance.now() - t0;
      hand.lookMs = (hand.lookMs || took) + (took - (hand.lookMs || took)) * 0.1; hand.lookN = (hand.lookN || 0) + 1;
      dev.saw(lm, 'home', took);
      { const gs = hands.gestures, g1 = gs && gs.on && lm ? gs.all[pi] : null; hand.gesture = g1 ? g1.name : ''; const fired = gs && gs.on ? gestHold.feed(g1 ? g1.name : '', g1 ? g1.score : 0, now) : null; if (fired) { hand.gestures[fired] = (hand.gestures[fired] || 0) + 1; if (o.onGesture) o.onGesture(fired); } } /* (a hand shape held for six tenths of a second is an order, given once) */
      if (!lm) { hand.seen = false; hand.pinch = pinch.feed(null); twoStep(now, all, pi, res); return; }
      const how = guard.sighting(now, lm[8].x, lm[8].y, Math.hypot(lm[5].x - lm[17].x, lm[5].y - lm[17].y));
      if (how === 'doubt') return; // a sighting that jumped: not believed, the hand is where it was
      hand.found++; hand.seen = true; hand.t = now;
      hand.pinch = pinch.feed((res.worldLandmarks && res.worldLandmarks[pi]) || lm);
      twoStep(now, all, pi, res);
    }
    // Two hands, each with its own order (o.twoHands() says whether; the head still does all the aiming). With both
    // hands in the picture, the right-hand one is the one that picks, as one hand does alone. The other one's pinch,
    // made and let go, is a second order (o.onSecond: the home goes back with it). Both pinched at once is a stretch:
    // o.onStretch(ratio, 'start' | 'move' | 'end'), the ratio being how far apart the hands are against how far they
    // were when the second pinch closed; pull them apart to make a thing larger, bring them together to make it
    // smaller. A stretch takes the pinch away from the ring, so nothing is picked or dragged by it, and the picking
    // hand must open before it can pick again.
    const two = { seen: false, pinch: false, stretch: false, hold: false, used: false, t0: 0, d0: 0, ratio: 1, backs: 0, stretches: 0 }, pinch2 = VRE.pinch();
    const twoOn = () => !!(o.twoHands && o.twoHands());
    function twoStep(now, all, pi, res) {
      const on = twoOn() && all.length === 2 && !!all[pi], was = two.pinch, oi = 1 - pi;
      if (!hand.pinch) two.hold = false;
      two.seen = on;
      two.pinch = pinch2.feed(on ? (res.worldLandmarks && res.worldLandmarks[oi]) || all[oi] : null);
      if (!on) { if (two.stretch) { two.stretch = false; if (o.onStretch) o.onStretch(two.ratio, 'end'); } two.used = true; return; } // (the other hand gone from sight: whatever it was doing is dropped, and is no order)
      if (two.pinch && !was) { two.t0 = now; two.used = false; }
      if (two.pinch && hand.pinch) {
        const d = Math.hypot(all[pi][9].x - all[oi][9].x, all[pi][9].y - all[oi][9].y) || 1e-6;
        if (!two.stretch) { two.stretch = true; two.hold = true; two.used = true; two.d0 = d; two.ratio = 1; two.stretches++; pointer.cancel(); if (o.onStretch) o.onStretch(1, 'start'); }
        else { two.ratio += (d / two.d0 - two.ratio) * 0.4; if (o.onStretch) o.onStretch(two.ratio, 'move'); } // (eased: the hands' places tremble)
      } else if (two.stretch) { two.stretch = false; if (o.onStretch) o.onStretch(two.ratio, 'end'); }
      if (!two.pinch && was && !two.used && now - two.t0 < 1500) { two.backs++; if (o.onSecond) o.onSecond(); } // (made and let go within a second and a half, with no stretch: the second order)
    }
    function frame(now) {
      if (!S.on) return;
      requestAnimationFrame(frame);
      if (S.paused) { last = now; return; } // a game is running in front: nothing is drawn or looked for here meanwhile
      const gap = now - last; last = now;
      pace(now, gap);
      if (S.counting && now >= S.count) { S.counting = false; head.recenter(); noteM.visible = false; if (o.onReady) o.onReady(sh); }
      head.apply();
      // the camera's own health: if it has ended (a game switched it off, the phone took it back), it is opened again,
      // quietly, at most once every five seconds. Within one visit the phone does not ask a second time.
      if (S.stream && cam && now > (S.camCheck || 0)) {
        S.camCheck = now + 1000;
        const tr = S.stream.getVideoTracks()[0];
        // a camera that has gone quiet (the phone "mutes" it when the page was out of sight, and does not always wake it):
        // first the picture is told to play again; if it is still quiet four seconds on, it is opened afresh
        if (tr && tr.readyState === 'live' && tr.muted) { S.mutedSince = S.mutedSince || now; if (vid.paused) { const pl = vid.play(); if (pl && pl.catch) pl.catch(() => {}); } } else S.mutedSince = 0;
        if ((!tr || tr.readyState === 'ended' || (S.mutedSince && now - S.mutedSince > 4000)) && now > (S.camRetry || 0)) {
          S.mutedSince = 0;
          S.camRetry = now + 5000; S.camRestarts = (S.camRestarts || 0) + 1;
          (S.front ? openFront() : cam.startCamera()).then((st) => { S.stream = st; }).catch(() => {});
        }
      }
      // (hand control can be switched off here at home: then the hand is not looked for, which leaves the picture all
      // its time, and things are picked by the button or by resting the ring. The finder stays loaded, to lend to a game.)
      if (S.hands && !S.handsOff) { lookForHand(now); if (hand.seen && now - hand.t > 500) { hand.seen = false; hand.pinch = pinch.feed(null); } }
      else if (hand.seen || hand.pinch) { hand.seen = false; hand.pinch = pinch.feed(null); }
      if (S.counting) VRE.drawText(noteM, ['Put the phone in the viewer', 'Starting in ' + Math.max(1, Math.ceil((S.count - now) / 1000))]);
      else { if (head.jumped) pointer.settle(1500); pointer.update(now, { pinch: hand.pinch && !two.hold, seen: hand.seen }); if (noteM.visible && now > noteUntil) noteM.visible = false; }
      if (sound.listen) sound.listen();
      if (o.onFrame) o.onFrame(now, Math.min(0.1, gap / 1000), sh);
      const w = S.w, h = S.h;
      renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h); renderer.clear();
      if (!STEREO) renderer.render(scene, camera);
      else if (lens.on) lensRender(w, h);
      else {
        stereo.aspect = 0.5; stereo.update(camera); renderer.setScissorTest(true);
        renderer.setScissor(0, 0, w / 2, h); renderer.setViewport(0, 0, w / 2, h); renderer.render(scene, stereo.cameraL);
        renderer.setScissor(w / 2, 0, w / 2, h); renderer.setViewport(w / 2, 0, w / 2, h); renderer.render(scene, stereo.cameraR);
      }
    }
    const say = (t) => { if (o.status) o.status.textContent = t || ''; };
    const sh = {
      renderer, scene, camera, stereo, lens, head, sound, pointer, vid, hand, info, perf, pace, S, STEREO, TOUCH, note, say, root, dev,
      get hands() { return hands; },
      // hand control at home, on or off (kept for next time under the key given, if any)
      cameraFace, // cameraFace(true): the front camera; (false): the back one; (): which is in use. Answers once the switch is made.
      // hand shapes as orders: gestures(true) asks the hand finder to name them too (see VRE.hands), gestures(false) stops it; (): are they on. o.onGesture(name) is called for a shape held.
      async gestures(on) { if (on != null && hands && hands.setGestures) { await hands.setGestures(on); gestHold.reset(); if (!on) hand.gesture = ''; } return !!(hands && hands.gestures && hands.gestures.on); },
      get gestureErr() { return (hands && hands.gestures && hands.gestures.err) || ''; },
      handControl(on, key) { if (on != null) { S.handsOff = !on; if (key) store.set(key, !!on); } return !!S.hands && !S.handsOff; },
      // Start. The sound is woken and the motion question asked at once, from the press itself; the camera comes after.
      async start() {
        if (S.on) return;
        sound.wake(); sound.sndInit();
        const answer = await head.ask();
        S.motion = answer;
        say(answer === 'refused' ? 'Motion was not allowed, so the view cannot follow your head. You can drag the picture to look around. To be asked again, reload the page.' : '');
        S.hands = false; S.why = ''; S.camErr = ''; S.camAsked = false;
        const yes = (v) => (typeof v === 'function' ? !!v() : !!v), wantHands = yes(o.hands), wantCam = yes(o.camera); // asked at Start, so a tick box on the page counts
        S.camAsked = wantHands || wantCam; // (was a camera asked for at all at this Start?)
        if (wantHands || wantCam) {
          if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) S.why = 'This browser gives no camera here';
          else {
            cam = cam || VRE.camera({ vid, plainKey: o.plainKey || 'vrHomePlainCam', info, lens: o.camLens || (() => 'auto') });
            try { S.stream = await cam.startCamera(); } catch (e) { S.why = 'The camera was not allowed or did not open'; S.camErr = String((e && (e.name || e.message)) || e).slice(0, 80); } // (camErr: the browser's own word for it, for the report)
          }
          if (S.stream && wantHands) {
            hands = hands || VRE.hands({ vid, MP, count: 2 }); // both hands are found; the ring follows one, and a borrower (the atlas) may use both
            try { if (!hands.lm) await hands.loadHands(); S.hands = true; } catch (e) { S.why = 'The hand finder could not be loaded'; }
          }
          if (S.why && answer !== 'refused') say(S.why + '. Rest the ring on a thing for a second to pick it, or press the viewer\'s button.');
        }
        root.hidden = false;
        // straight ahead is set as the count ends, with the phone already in the viewer, not when Start was pressed
        S.counting = true; S.count = performance.now() + (o.countMs != null ? o.countMs : 3000) + 400;
        S.on = true;
        layout();
        try { if (navigator.wakeLock) wake = await navigator.wakeLock.request('screen'); } catch (e) {}
        noteM.visible = true; head.recenter(); pinch.reset(); guard.reset(); gate.reset();
        dev.show();
        if (o.onStart) o.onStart(sh);
        last = performance.now();
        requestAnimationFrame(frame);
      },
      // Runs a game inside this page, in a frame over the whole screen (only a page of this same site can be: another
      // site's page is opened the ordinary way). The camera, the sound and the motion sensors stay with this page and
      // are lent to the game, so nothing is asked again. This page goes quiet when the game says it is running, and
      // wakes when the game's Exit is pressed.
      canHost(url) { try { return new URL(url, location.href).origin === location.origin; } catch (e) { return false; } },
      play(url, opt) {
        if (S.game) return S.game;
        if (VRE.host) return null; // one level only: a page that is itself running inside a home screen does not run another inside itself
        const fr = document.createElement('iframe');
        fr.allow = 'camera; microphone; gyroscope; accelerometer; magnetometer; xr-spatial-tracking; autoplay; fullscreen; screen-wake-lock';
        fr.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:60;background:#000;opacity:0;pointer-events:none';
        const G = (S.game = { frame: fr, url, shown: false, t0: performance.now() });
        // The way home from inside a game, without taking the viewer off, the same in every game and at any moment:
        // look down at your feet and keep looking for a second and a half, or hold the viewer's button for as long.
        // A card in each eye says so when the game starts, and fills while you do either. (After a round a game waits
        // for another; before this there was no way out but the Exit button on the glass.)
        const way = $('vreWayBox'), LOOK_DOWN = -48, HOLD_MS = 1500, wf = new THREE.Vector3();
        if (!way.firstChild) { const one = () => { const d = document.createElement('div'); d.className = 'vreWay'; d.innerHTML = '<span></span><i><b></b></i>'; return d; }; way.appendChild(one()); if (STEREO) way.appendChild(one()); }
        const card = (text, part) => { way.hidden = !text; if (!text) return; way.querySelectorAll('.vreWay').forEach((d) => { d.firstChild.textContent = text; d.querySelector('b').style.width = Math.round(100 * Math.max(0, Math.min(1, part))) + '%'; d.querySelector('i').style.visibility = part == null ? 'hidden' : 'visible'; }); };
        let downSince = 0, pressSince = 0, hintUntil = 0;
        const watch = () => {
          if (S.game !== G || !G.shown) return;
          const t = performance.now();
          head.apply(); // (nothing is drawn here meanwhile; this only reads which way the head is turned)
          const pitch = Math.asin(Math.max(-1, Math.min(1, wf.set(0, 0, -1).applyQuaternion(camera.quaternion).y))) / D;
          downSince = pitch < LOOK_DOWN ? downSince || t : 0;
          const held = Math.max(downSince ? t - downSince : 0, pressSince ? t - pressSince : 0);
          if (held >= HOLD_MS) return window.VRE_HOST && window.VRE_HOST.back();
          if (held > 250) card('Going home\u2026', held / HOLD_MS);
          else if (t < hintUntil) card('To go home: look down at your feet, or hold the button', null);
          else card('', 0);
        };
        const press = () => { pressSince = performance.now(); }, lift = () => { pressSince = 0; };
        const show = () => {
          if (G.shown || S.game !== G) return;
          G.shown = true; fr.style.opacity = '1'; fr.style.pointerEvents = 'auto'; S.paused = true;
          hintUntil = performance.now() + 5000;
          G.watch = setInterval(watch, 100);
          try { const w = fr.contentWindow; w.addEventListener('pointerdown', press, true); w.addEventListener('pointerup', lift, true); w.addEventListener('pointercancel', lift, true); } catch (e) {}
          if (opt && opt.onShown) opt.onShown();
        };
        const pass = (e) => { // the motion sensors, passed on: a frame is not always given them itself
          try { const w = fr.contentWindow; if (w && w.DeviceOrientationEvent && e.alpha != null) w.dispatchEvent(new w.DeviceOrientationEvent('deviceorientation', { alpha: e.alpha, beta: e.beta, gamma: e.gamma, absolute: e.absolute })); } catch (x) {}
        };
        window.addEventListener('deviceorientation', pass);
        // The hand finder, lent. It must never be handed a time earlier than one it has had, and a frame keeps its own
        // clock, which starts again from nothing; so whatever time the game gives, this page's own clock is used.
        let lent = null;
        if (hands && hands.lm) {
          let took = 0, lastAt = null;
          const look = (src, both) => {
            lent.looks++;
            const t0 = performance.now();
            try {
              const res = real().detectForVideo(src, stamp());
              counted(res && res.landmarks ? res.landmarks.length : 0);
              // a game is lent one hand, and the same one from look to look: with two in sight, the one it had
              if (!both && res && res.landmarks && res.landmarks.length > 1) {
                const i = hands.pick(res.landmarks, lastAt), one = (a) => (a && a[i] ? [a[i]] : []);
                return { landmarks: one(res.landmarks), worldLandmarks: one(res.worldLandmarks), handednesses: one(res.handednesses) };
              }
              return res;
            } finally { took = performance.now() - t0; }
          };
          const real = () => hands.lm;
          const mk = (both) => {
            const L = { handSys: hands.handSys, errText: hands.errText, loadHands: async () => {}, handSwap: hands.handSwap, roi: hands.roi, roiSource: hands.roiSource,
              roiAfter(lm, all) { if (both) hands.roi.two = true; hands.roiAfter(lm, both ? all : null); if (lm) lastAt = { x: lm[9].x, y: lm[9].y }; dev.saw(lm, 'game', took); } }; // (the dev view is told what each look found, whoever asked for it)
            Object.defineProperty(L, 'lm', { get() { return real() ? { detectForVideo: (src) => look(src, both), close() {} } : null; } });
            Object.defineProperty(L, 'looks', { get: () => lent.looks });
            return L;
          };
          lent = { looks: 0 };
          lent.one = mk(false); lent.two = mk(true);
        }
        window.VRE_HOST = {
          hands: lent ? lent.one : null,   // one hand, for a game
          hands2: lent ? lent.two : null,  // both hands, for a borrower that can use them (the atlas's two-hand zoom)
          // the home's own video element, playing the camera. A game uses this very element as its picture; a second
          // element showing the same camera, inside the frame, may sit frozen on a phone, and then nothing is looked for
          video: vid,
          // What a game is given as "the camera" is a stand-in that cannot be switched off. A game stops its camera
          // when its page goes out of sight, and being taken away by the home is going out of sight: on the phone
          // (28 Nov) that switched the home's own camera off, and the home had to ask for it again. The picture
          // itself the game gets from the video element above.
          stream: S.stream ? { active: true, id: S.stream.id, lent: true, getTracks: () => [], getAudioTracks: () => [], getVideoTracks: () => S.stream.getVideoTracks().map((t) => ({ label: t.label, kind: t.kind, readyState: t.readyState, getSettings: () => t.getSettings(), getCapabilities: () => (t.getCapabilities ? t.getCapabilities() : {}), applyConstraints: async () => {}, stop() {} })) } : null,
          audio: sound.ac, info,
          ready: show,
          back() {
            if (S.game !== G) return;
            window.removeEventListener('deviceorientation', pass);
            clearInterval(G.watch); clearTimeout(G.timer); way.hidden = true;
            if (hands) hands.roi.two = false;
            S.game = null; window.VRE_HOST = null;
            const real = S.stream;
            fr.remove();
            // whatever the game did on its way out, this page's picture is put back as it was
            if (real && vid.srcObject !== real) { vid.srcObject = real; const pl = vid.play(); if (pl && pl.catch) pl.catch(() => {}); }
            else if (real && vid.paused) { const pl = vid.play(); if (pl && pl.catch) pl.catch(() => {}); }
            S.paused = false; pinch.reset(); guard.reset(); gate.reset(); head.recenter();
            if (opt && opt.onBack) opt.onBack();
          },
        };
        G.timer = setTimeout(show, 15000); // a game that never says it is running is shown anyway
        fr.src = url;
        root.appendChild(fr);
        return G;
      },
      stop() {
        if (!S.on) return;
        if (S.game && window.VRE_HOST) window.VRE_HOST.back();
        S.on = false;
        dev.show();
        head.stop();
        root.hidden = true;
        if (S.stream) { S.stream.getTracks().forEach((t) => t.stop()); S.stream = null; vid.srcObject = null; }
        S.front = false; // the next Start opens the back camera again
        try { if (wake) wake.release(); } catch (e) {}
        wake = null;
        if (o.onExit) o.onExit(sh);
      },
    };
    $('vreRecenter').onclick = () => head.recenter();
    $('vreExit').onclick = () => sh.stop();
    return sh;
  };

  // ---------- paint: a sheet to draw on ----------
  // A white sheet floating in the room, with a strip of tools along its foot. A pinch puts the brush down; opening
  // the fingers lifts it. Where the brush is, is one of two things, switched on the strip:
  //   Head: the ring is the brush tip. Pinch and turn your head. No arm travel at all.
  //   Hand: the pinching fingers are the brush. The middle of the camera's picture is spread over the whole sheet,
  //         so a small movement of the hand covers it; a gold dot on the sheet shows where the brush is.
  //   Both: each hand is a brush of its own (VRE.handCursors says which is which): a gold dot for the right hand, a
  //         blue one for the left; each draws while its own fingers are pinched, so two lines can be drawn at once.
  // The tools are picked the usual way, by ring and pinch: eight colours, three widths, Eraser, Undo, Clear, Head or
  // Hand, Close. What is drawn is kept as strokes (so Undo is exact), for as long as the page stays open.
  //   const paint = VRE.paint({ onChange });   onChange(open): the sheet was opened or closed
  //   paint.attach(shell);   paint.open() / close() / toggle();   paint.update() each picture while paint.on
  VRE.paint = function (opts) {
    const o = opts || {};
    let sh = null, target = null;
    const PW = 1200, PH = 720, BAR = 170, CW = PW, CH = PH + BAR, MW = 1.5, MH = MW * CH / CW; // the sheet in points; the whole board in points and in metres
    const COLS = ['#111111', '#d62828', '#f77f00', '#fcbf49', '#2a9d8f', '#1d6fa5', '#6a4c93', '#ffffff'], SIZES = [6, 14, 30];
    const S = { on: false, mode: ['hand', 'both'].indexOf(store.get('vrPaintMode', 'head')) >= 0 ? store.get('vrPaintMode', 'head') : 'head', col: 0, size: 1, erase: false, strokes: [], cur: null, last: null, hx: 0.5, hy: 0.5, hseen: false, drawn: 0 };
    const c = document.createElement('canvas'); c.width = CW; c.height = CH;
    const x = c.getContext('2d'), tex = VRE.sharp(new THREE.CanvasTexture(c));
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(MW, MH), new THREE.MeshBasicMaterial({ map: tex, transparent: false, depthTest: false, depthWrite: false }));
    mesh.renderOrder = 28;
    const dot = new THREE.Mesh(new THREE.RingGeometry(0.008, 0.013, 24), new THREE.MeshBasicMaterial({ color: 0xffb000, depthTest: false, depthWrite: false, transparent: true }));
    dot.renderOrder = 29; dot.visible = false;
    const g = new THREE.Group(); g.add(mesh); g.add(dot); g.visible = false;
    // both hands: a cursor, a pinch, a dot and a stroke of its own for each
    const HC = VRE.handCursors(), B = {};
    ['L', 'R'].forEach((id) => { const d = new THREE.Mesh(new THREE.RingGeometry(0.008, 0.013, 24), new THREE.MeshBasicMaterial({ color: id === 'R' ? 0xffb000 : 0x3aa0ff, depthTest: false, depthWrite: false, transparent: true })); d.renderOrder = 29; d.visible = false; g.add(d); B[id] = { id, dot: d, pd: VRE.pinch(), pinch: false, seen: false, hx: 0.5, hy: 0.5, cur: null, last: null }; });
    const liftBoth = () => { ['L', 'R'].forEach((id) => { const b = B[id]; b.cur = null; b.last = null; b.dot.visible = false; b.seen = false; b.pinch = false; b.pd.feed(null); }); HC.reset(); };
    // the strip of tools: where each one is, in the board's points
    const tools = [];
    COLS.forEach((col, i) => tools.push({ id: 'col' + i, x: 14 + i * 84, y: PH + 10, w: 76, h: 70, pick() { S.col = i; S.erase = false; } }));
    SIZES.forEach((sz, i) => tools.push({ id: 'size' + i, x: 700 + i * 96, y: PH + 10, w: 88, h: 70, pick() { S.size = i; } }));
    [['erase', 'Eraser', () => { S.erase = !S.erase; }], ['undo', 'Undo', () => { S.strokes.pop(); redraw(); }], ['clear', 'Clear', () => { if (S.strokes.length) { S.strokes.push({ clear: true }); redraw(); } }],
      ['mode', () => (S.mode === 'head' ? 'Brush: head' : S.mode === 'hand' ? 'Brush: hand' : 'Brush: both'), () => { up(); liftBoth(); S.mode = S.mode === 'head' ? 'hand' : S.mode === 'hand' ? 'both' : 'head'; store.set('vrPaintMode', S.mode); if (sh) sh.note(S.mode === 'head' ? ['The ring is the brush', 'Pinch and turn your head'] : S.mode === 'hand' ? ['Your hand is the brush', 'Pinch to draw; the dot shows where'] : ['Each hand is a brush', 'Pinch with either to draw', 'Gold: right. Blue: left'], 2600); }],
      ['close', 'Close', () => api.close()]].forEach((t, i) => tools.push({ id: t[0], x: 14 + i * 236, y: PH + 90, w: 226, h: 70, label: t[1], pick: t[2] }));
    const toolAt = (px, py) => tools.find((t) => px >= t.x && px <= t.x + t.w && py >= t.y && py <= t.y + t.h) || null;
    function seg(s, a, b) { x.strokeStyle = s.erase ? '#ffffff' : COLS[s.col]; x.lineWidth = s.w; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); }
    function bar() {
      x.fillStyle = '#131c2e'; x.fillRect(0, PH, CW, BAR);
      tools.forEach((t) => {
        const on = (t.id === 'col' + S.col && !S.erase) || t.id === 'size' + S.size || (t.id === 'erase' && S.erase), hot = S.hot === t;
        x.fillStyle = t.id.indexOf('col') === 0 ? COLS[+t.id.slice(3)] : hot ? 'rgba(255,216,138,0.30)' : 'rgba(233,238,245,0.12)';
        x.fillRect(t.x, t.y, t.w, t.h);
        x.lineWidth = on ? 7 : hot ? 4 : 2; x.strokeStyle = on ? '#ffd88a' : hot ? '#ffd88a' : 'rgba(233,238,245,0.45)'; x.strokeRect(t.x + 1, t.y + 1, t.w - 2, t.h - 2);
        if (t.id.indexOf('size') === 0) { x.fillStyle = '#e9eef5'; x.beginPath(); x.arc(t.x + t.w / 2, t.y + t.h / 2, SIZES[+t.id.slice(4)] / 2 + 2, 0, 7); x.fill(); }
        if (t.label) { x.fillStyle = '#e9eef5'; x.font = '700 44px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(typeof t.label === 'function' ? t.label() : t.label, t.x + t.w / 2, t.y + t.h / 2 + 2); }
      });
      tex.needsUpdate = true;
    }
    function redraw() { // the sheet, from its strokes
      x.save(); x.beginPath(); x.rect(0, 0, PW, PH); x.clip();
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, PW, PH);
      let from = 0; S.strokes.forEach((s, i) => { if (s.clear) from = i + 1; });
      S.strokes.slice(from).forEach((s) => { if (s.pts.length === 1) seg(s, s.pts[0], [s.pts[0][0] + 0.01, s.pts[0][1]]); for (let i = 1; i < s.pts.length; i++) seg(s, s.pts[i - 1], s.pts[i]); });
      x.restore(); bar();
    }
    // the brush is put down at, moved to, or lifted from a place on the sheet (in the sheet's points)
    // (h: whose brush: the sheet's own single one, or one hand's when each hand has its own)
    function down(px, py, h) { h = h || S; h.cur = { col: S.col, w: S.erase ? SIZES[S.size] * 2.4 : SIZES[S.size], erase: S.erase, pts: [[px, py]] }; S.strokes.push(h.cur); if (S.strokes.length > 600) S.strokes.shift(); h.last = [px, py]; S.drawn++; x.save(); x.beginPath(); x.rect(0, 0, PW, PH); x.clip(); seg(h.cur, h.last, [px + 0.01, py]); x.restore(); tex.needsUpdate = true; }
    function move(px, py, h) { h = h || S; if (!h.cur || Math.hypot(px - h.last[0], py - h.last[1]) < 1.5) return; x.save(); x.beginPath(); x.rect(0, 0, PW, PH); x.clip(); seg(h.cur, h.last, [px, py]); x.restore(); h.cur.pts.push([px, py]); h.last = [px, py]; tex.needsUpdate = true; }
    function up(h) { h = h || S; h.cur = null; h.last = null; }
    const toPx = (hit) => [(hit.x / MW + 0.5) * CW, (0.5 - hit.y / MH) * CH];
    function front() { // in front of where you are looking, a little below the line of sight
      const f = new THREE.Vector3(); sh.camera.getWorldDirection(f);
      const yaw = Math.atan2(f.x, -f.z), pitch = Math.max(-12, Math.min(14, Math.asin(Math.max(-1, Math.min(1, f.y))) * 180 / Math.PI)) * Math.PI / 180 - 0.03;
      g.position.set(Math.sin(yaw) * Math.cos(pitch) * 1.5, Math.sin(pitch) * 1.5, -Math.cos(yaw) * Math.cos(pitch) * 1.5); g.lookAt(0, 0, 0); g.updateMatrixWorld(true);
    }
    const api = {
      S, mesh, canvas: c, tools, PW, PH, both: B, cursors: HC,
      get on() { return S.on; },
      attach(shell) {
        sh = shell; sh.scene.add(g);
        target = sh.pointer.add({ object: mesh, hw: MW / 2, hh: MH / 2, kind: 'paint', pri: 1, dwell: true, on: {
          hover(on) { if (!on && S.hot) { S.hot = null; bar(); } },
          move(hit) { const p = toPx(hit), t = toolAt(p[0], p[1]); if (t !== S.hot) { S.hot = t; bar(); } },
          select(hit) { const p = toPx(hit), t = toolAt(p[0], p[1]); if (t && !S.strokeHere) { t.pick(); bar(); } }, // (a pinch let go on a tool picks it, unless that pinch was a stroke)
        } });
      },
      open() { if (S.on || !sh) return; S.on = true; g.visible = true; front(); redraw(); if (o.onChange) o.onChange(true); sh.note(S.mode === 'head' ? ['Paint', 'Pinch and turn your head to draw'] : S.mode === 'hand' ? ['Paint', 'Pinch and move your hand to draw'] : ['Paint', 'Pinch with either hand to draw'], 2800); },
      close() { if (!S.on) return; S.on = false; g.visible = false; dot.visible = false; up(); liftBoth(); if (o.onChange) o.onChange(false); },
      toggle() { if (S.on) api.close(); else api.open(); },
      // each picture while the sheet is open
      update() {
        if (!S.on) return;
        if (sh.head.jumped) front(); // (straight ahead was set again: the sheet comes with it)
        const P = sh.pointer.state, onMe = P.lock === target || (!P.down && P.hover === target), hit = onMe && P.hit ? toPx(P.hit) : null, onBar = !!hit && hit[1] > PH;
        let pen = null; // where the brush is, when it is down
        if (S.mode === 'both') {
          // each hand: its fingertip's place in the middle six tenths of the picture, spread over the sheet and eased; its own pinch puts its own brush down
          const H = sh.hand, fresh = !!(H.all && sh.handControl() && performance.now() - (H.allAt || 0) < 400), ringOnBar = P.hover === target && onBar;
          if (fresh && H.allAt !== S.fedAt) { S.fedAt = H.allAt; HC.feed(H.all, H.allAt); ['L', 'R'].forEach((id) => { const cu = HC[id], b = B[id]; b.pinch = b.pd.feed(cu.ok ? (H.worlds && H.worlds[cu.i]) || H.all[cu.i] : null); }); }
          ['L', 'R'].forEach((id) => {
            const cu = HC[id], b = B[id], seen = fresh && cu.ok;
            if (seen) { const hx = (cu.u - 0.2) / 0.6, hy = (cu.v - 0.2) / 0.6, k = b.seen ? 0.45 : 1; b.hx += (Math.max(0, Math.min(1, hx)) - b.hx) * k; b.hy += (Math.max(0, Math.min(1, hy)) - b.hy) * k; }
            b.seen = seen; b.dot.visible = seen; if (seen) b.dot.position.set((b.hx - 0.5) * MW, (0.5 - b.hy * PH / CH) * MH, 0.002);
            if (seen && b.pinch && !ringOnBar) { if (!b.cur) { down(b.hx * PW, b.hy * PH, b); S.strokeHere = true; } else move(b.hx * PW, b.hy * PH, b); }
            else if (b.cur) up(b);
          });
          dot.visible = false; if (S.cur) up();
          if (!P.down && !sh.hand.pinch && !B.L.pinch && !B.R.pinch) S.strokeHere = false;
          return;
        }
        if (S.mode === 'head') { if (P.down && P.lock === target && hit && !onBar) pen = hit; }
        else {
          // the hand: midway between thumb tip and finger tip, the middle six tenths of the picture spread over the sheet, eased
          const L = sh.dev && sh.dev.lm, seen = !!(L && sh.hand.seen);
          if (seen) { const hx = ((L[4].x + L[8].x) / 2 - 0.2) / 0.6, hy = ((L[4].y + L[8].y) / 2 - 0.2) / 0.6, k = S.hseen ? 0.45 : 1; S.hx += (Math.max(0, Math.min(1, hx)) - S.hx) * k; S.hy += (Math.max(0, Math.min(1, hy)) - S.hy) * k; }
          S.hseen = seen;
          dot.visible = seen; if (seen) dot.position.set((S.hx - 0.5) * MW, (0.5 - S.hy * PH / CH) * MH, 0.002);
          if (seen && sh.hand.pinch && !(P.hover === target && onBar)) pen = [S.hx * PW, S.hy * PH];
        }
        if (S.mode === 'head') dot.visible = false;
        if (pen) { if (!S.cur) { down(pen[0], pen[1]); S.strokeHere = true; } else move(pen[0], pen[1]); }
        else { if (S.cur) up(); if (!P.down && !sh.hand.pinch) S.strokeHere = false; }
      },
    };
    redraw();
    return api;
  };

  // ---------- a video screen in the room, and what plays next ----------
  // Moved here whole from the home page in 2.17.0, so any page built on the shell can have it.
  //   const video = VRE.video({ room, onFade });   room (optional): { label(), step() } for the Room button: the page's own choice of surroundings;
  //                                           onFade(shown): the video's buttons have faded away or come back, so the page can do the same with its own
  //   video.attach(shell, windows);           once the shell and its windows exist
  //   video.open() / video.close() / video.place()   place() each picture while video.VID.on
  //   video.REC: the profile and the choosing (works before attach: it needs only the phone's store)
  // Kept on the phone under: vrHomeVideo (the pasted link), vrHomeYtKey (the owner's key), vrHomeTaste (the profile), vrHomeVideoSize2.
  VRE.video = function (opts) {
    const room = (opts && opts.room) || null;
    let sh = null, wins = null;
    // ---------- what plays next: our own recommendations ----------
    // With a YouTube key (the owner's own, pasted on the start page and kept on this phone only), the video screen plays
    // on by itself. Where the videos come from: (1) the creator of the pasted video, and every channel since followed:
    // their newest uploads; (2) one search for videos like the pasted one, which brings in other channels.
    // How the next one is chosen: each video not yet seen gets a score, and the best plays (one time in seven, the
    // second or third best, so it does not get stuck in a rut):
    //     2 for a followed channel + what has been learned about that channel + half of what has been learned about
    //     each word of its title + up to 1 for being new (fading over 30 days)
    // What is learned, from what is done and not said: watched to the end (70% or more), +1 for the channel and a
    // little for the title's words; left in the first 30%, -1; "More like this" +2 and the channel is followed;
    // "Less like this" -3 and it is unfollowed. Everything learned stays on the phone (vrHomeTaste).
    // YouTube's free allowance is 10,000 points a day: a creator's uploads cost 1, a search 100. So uploads are asked
    // for again at most every 6 hours a channel, and a search at most every 12 hours unless little is lined up.
    const REC = (() => {
      const key = () => String(VRE.store.get('vrHomeYtKey', '') || '').trim();
      const T = Object.assign({ ch: {}, words: {}, seen: [], pool: [], fetched: {} }, VRE.store.get('vrHomeTaste', {}));
      let gen = 0; // (counts each forgetting: an answer from YouTube that arrives after the profile was cleared or replaced is dropped)
      const st = { calls: 0, err: '', cur: null }, session = {}; // (session: what has played in this visit, so nothing comes round twice)
      const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
      const save = () => {
        T.seen = T.seen.slice(-400); T.pool = T.pool.filter((v) => !v.bad).slice(-250);
        const w = Object.keys(T.words); if (w.length > 300) w.sort((a, b) => Math.abs(T.words[a]) - Math.abs(T.words[b])).slice(0, w.length - 300).forEach((k) => delete T.words[k]);
        VRE.store.set('vrHomeTaste', T);
      };
      const api = async (path, q) => {
        st.calls++;
        const r = await fetch('https://www.googleapis.com/youtube/v3/' + path + '?' + new URLSearchParams(Object.assign({ key: key() }, q)));
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error((j.error && j.error.message) || 'YouTube answered ' + r.status);
        return j;
      };
      const wordsOf = (title) => [...new Set(String(title || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3))].slice(0, 12);
      const chOf = (id, name) => { const c = (T.ch[id] = T.ch[id] || { name: name || '', w: 0, follow: false }); if (name && !c.name) c.name = name; return c; };
      const add = (v) => { if (v.id && !T.pool.some((p) => p.id === v.id)) T.pool.push(v); };
      const fresh = () => T.pool.filter((v) => !v.bad && T.seen.indexOf(v.id) < 0);
      function score(v, now) {
        const c = T.ch[v.ch] || { w: 0, follow: false }, age = (now - (Date.parse(v.at || '') || 0)) / 864e5;
        let s = (c.follow ? 2 : 0) + c.w + (age >= 0 && age < 30 ? 1 - age / 30 : 0);
        wordsOf(v.title).forEach((w) => (s += (T.words[w] || 0) * 0.5));
        if (v.ord != null) s += 3 - Math.min(2.5, v.ord * 0.02); // (from the playlist the owner pasted: in its own order, and ahead of what was merely found)
        return s;
      }
      function pick(now, chance) {
        let list = fresh().map((v) => [score(v, now), v]).sort((a, b) => b[0] - a[0]);
        // nothing new is lined up (always so without a key, once the profile's own links are used up): then something
        // from the profile that went down well before and has not played in this visit
        if (!list.length) list = T.pool.filter((v) => !v.bad && !session[v.id]).map((v) => [score(v, now), v]).filter((r) => r[0] >= 0).sort((a, b) => b[0] - a[0]);
        if (!list.length) return null;
        const top = list.slice(0, 3);
        return (chance < 1 / 7 && top.length > 1 ? top[1 + Math.floor(chance * 7 * (top.length - 1))] : top[0])[1];
      }
      async function fill(seedId) {
        const now = Date.now(), g = gen, stale = () => g !== gen;
        try {
          let seed = null;
          if (seedId) {
            const known = T.pool.find((v) => v.id === seedId);
            if (known) seed = known;
            else {
              const j = await api('videos', { part: 'snippet', id: seedId }), s = j.items && j.items[0] && j.items[0].snippet;
              if (stale()) return st;
              if (s) { seed = { id: seedId, ch: s.channelId, chName: s.channelTitle, title: s.title, at: s.publishedAt }; add(seed); }
            }
            if (seed) chOf(seed.ch, seed.chName).follow = true; // the creator of a video the owner chose is followed
          }
          const follows = Object.keys(T.ch).filter((id) => T.ch[id].follow).sort((a, b) => T.ch[b].w - T.ch[a].w).slice(0, 6);
          for (const id of follows) {
            if (now - (T.fetched[id] || 0) < 6 * 36e5 || !/^UC/.test(id)) continue;
            const j = await api('playlistItems', { part: 'snippet', playlistId: 'UU' + id.slice(2), maxResults: 25 }); // (a channel's uploads list has the channel's own id with UU for UC)
            if (stale()) return st;
            (j.items || []).forEach((it) => { const s = it.snippet || {}; add({ id: s.resourceId && s.resourceId.videoId, ch: id, chName: s.channelTitle, title: s.title, at: s.publishedAt }); });
            T.fetched[id] = now;
          }
          if (seed && (now - (T.fetched.search || 0) > 12 * 36e5 || fresh().length < 8)) {
            const q = wordsOf(seed.title).slice(0, 4).join(' ') || seed.chName || '';
            if (q) {
              const j = await api('search', { part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: 15, q });
              if (stale()) return st;
              (j.items || []).forEach((it) => { const s = it.snippet || {}; chOf(s.channelId, s.channelTitle); add({ id: it.id && it.id.videoId, ch: s.channelId, chName: s.channelTitle, title: s.title, at: s.publishedAt }); });
              T.fetched.search = now;
            }
          }
          st.err = '';
        } catch (e) { st.err = String((e && e.message) || e).slice(0, 120); }
        if (!stale()) save();
        return st;
      }
      function began(v) { st.cur = v; session[v.id] = true; add(v); v.last = new Date().toISOString().slice(0, 10); if (T.seen.indexOf(v.id) < 0) T.seen.push(v.id); save(); }
      // what the player itself says about the video now playing (its name, who made it): all there is to go on without a key
      function meta(title, author) {
        const v = st.cur; if (!v || (v.title && v.ch)) return false;
        if (!v.title && title) v.title = title;
        if (!v.ch && author) { v.ch = 'name:' + author; v.chName = author; chOf(v.ch, author); }
        save(); return true;
      }
      // ---- the profile as a text file: what has been watched, what is followed, what is lined up; plain, and editable ----
      function toText() {
        const now = Date.now(), L = ['VR Portal video profile', '# Saved ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC. A plain text file: you may read and edit it.',
          '# To line up more videos, add YouTube links at the end, one to a line, and load the file again.', '#', '# channel | points | follow or - | name | id'];
        Object.keys(T.ch).sort((a, b) => (T.ch[b].follow - T.ch[a].follow) || T.ch[b].w - T.ch[a].w).forEach((id) => { const c = T.ch[id]; L.push(['channel', (+c.w.toFixed(1)), c.follow ? 'follow' : '-', (c.name || '').replace(/\|/g, '/'), id].join(' | ')); });
        L.push('#', '# What would play next, as things stand:');
        fresh().map((v) => [score(v, now), v]).sort((a, b) => b[0] - a[0]).slice(0, 8).forEach((r, i) => L.push('#   ' + (i + 1) + '. ' + (r[1].title || r[1].id) + (r[1].chName ? ' (' + r[1].chName + ')' : '') + '  [' + r[0].toFixed(1) + ' points]'));
        L.push('#', '# video | seen or new | id | channel id | date | title');
        T.pool.filter((v) => !v.bad).forEach((v) => L.push(['video', T.seen.indexOf(v.id) >= 0 ? 'seen' : 'new', v.id, v.ch || '', (v.last || v.at || '').slice(0, 10), (v.title || '').replace(/\n/g, ' ')].join(' | ')));
        L.push('#', '# word | points | word (words from the names of videos, and how they have gone down)');
        Object.keys(T.words).sort((a, b) => Math.abs(T.words[b]) - Math.abs(T.words[a])).slice(0, 60).forEach((w) => L.push(['word', +T.words[w].toFixed(1), w].join(' | ')));
        L.push('#', '# Add YouTube links below, one to a line:');
        return L.join('\n') + '\n';
      }
      function fromText(text) {
        const got = { channels: 0, videos: 0, words: 0, links: 0 };
        forget();
        String(text || '').split(/\r?\n/).forEach((line) => {
          const t = line.trim(); if (!t || t[0] === '#' || /^VR Portal video profile/i.test(t)) return;
          const p = t.split('|').map((x) => x.trim());
          if (p[0] === 'channel' && p.length >= 5 && p[4]) { T.ch[p[4]] = { name: p[3], w: clamp(+p[1] || 0, -6, 6), follow: p[2] === 'follow' }; got.channels++; }
          else if (p[0] === 'video' && p.length >= 6 && /^[\w-]{11}$/.test(p[2])) { add({ id: p[2], ch: p[3], chName: (T.ch[p[3]] || {}).name || '', at: p[4], last: p[4], title: p.slice(5).join(' | ') }); if (p[1] === 'seen') T.seen.push(p[2]); got.videos++; }
          else if (p[0] === 'word' && p.length >= 3 && p[2]) { T.words[p[2].toLowerCase()] = clamp(+p[1] || 0, -3, 3); got.words++; }
          else { const id = vidId(t); if (id && !T.pool.some((v) => v.id === id)) { add({ id, ch: '', title: '', at: '' }); got.links++; } }
        });
        save();
        return got;
      }
      // how the last one went: 'end' (it played out), 'skip' (Next), 'more', 'less', 'bad' (it would not play); frac: how much of it was watched
      function went(how, frac) {
        const v = st.cur; if (!v || !v.ch) return 0;
        if (how === 'bad') { v.bad = true; save(); return 0; }
        const c = chOf(v.ch, v.chName), d = how === 'more' ? 2 : how === 'less' ? -3 : frac >= 0.7 ? 1 : frac < 0.3 ? -1 : 0;
        c.w = clamp(c.w + d, -6, 6);
        if (how === 'more') c.follow = true; if (how === 'less') c.follow = false;
        wordsOf(v.title).forEach((w) => (T.words[w] = clamp((T.words[w] || 0) + d * 0.3, -3, 3)));
        save();
        return d;
      }
      function forget() { gen++; T.ch = {}; T.words = {}; T.seen = []; T.pool = []; T.fetched = {}; st.cur = null; Object.keys(session).forEach((k) => delete session[k]); save(); }
      const summary = () => { const f = Object.keys(T.ch).filter((id) => T.ch[id].follow).map((id) => T.ch[id].name || id); return (f.length ? 'Following: ' + f.slice(0, 8).join(', ') + '. ' : '') + fresh().length + ' videos lined up.'; };
      // the videos of a playlist, in its order (ids are all the player gives; names come as each is played)
      function addList(listId, ids) { let n = 0; (ids || []).slice(0, 200).forEach((id, i) => { if (!/^[\w-]{11}$/.test(id)) return; const had = T.pool.find((v) => v.id === id); if (had) { had.ord = i; had.list = listId; } else { T.pool.push({ id, ch: '', title: '', at: '', ord: i, list: listId }); n++; } }); T.fetched['list:' + listId] = Date.now(); save(); return n; }
      return { on: () => !!key(), T, st, fill, pick, began, went, meta, score, fresh, forget, summary, wordsOf, toText, fromText, addList };
    })();
    // ---------- a video screen in the room ----------
    // A YouTube video on a screen that stays put in the room, the way a headset's own video app shows one. A web page
    // cannot draw another site's video into its 3D picture (the browser forbids reading it), so the video is YouTube's
    // own player, laid over the view: one player for each eye, kept in step, each put where the lens will show it at
    // the same place in the room. Left alone by this: 360 and VR videos (the player shows them flat on a phone).
    // The left player carries the sound; the right one is silent. It starts silent: a phone lets a video start by
    // itself only without sound, and Sound is then tried from the window's button.
    const VID = { on: false, box: null, eyes: [], players: [], ready: 0, timer: 0, W: 480, H: 270, shrink: 1, half: +VRE.store.get('vrHomeVideoSize2', 0.56) || 0.56 /* half the screen's width as a tangent: 0.56 is 58 degrees across */, log: { opened: 0, ready: 0, played: false, sound: '', err: '' } };
    const vidId = (text) => { const t = String(text || '').trim(), m = /(?:[?&]v=|youtu\.be\/|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/.exec(t); return m ? m[1] : /^[\w-]{11}$/.test(t) ? t : ''; };
    const vidList = (text) => { const m = /[?&]list=([\w-]{10,})/.exec(String(text || '')); return m ? m[1] : ''; }; // a playlist link: Next and Previous then work in the viewer
    const VID_FIRST = 'aqz-KE-bpKQ'; // a free film (Big Buck Bunny, from the Blender Foundation), until the owner pastes a link
    function closeVideo(stay) {
      if (!VID.on) return;
      const back = VID.fromWall && !stay; VID.fromWall = false;
      VID.out = ''; VID.apart = false; VID.offAt = 0; VID.grace = 0; VID.mv = null; VID.userPaused = false; VID.rate = 1; // (nothing of one video's troubles is carried to the next)
      VID.inFront = null; VID.fade = null; VID.busyAt = null; VID.dim = false; if (VID.btns === false && opts && opts.onFade) opts.onFade(true); VID.btns = true;
      VID.on = false; VID.closedAt = performance.now(); clearInterval(VID.timer);
      VID.players.forEach((p) => { try { p.destroy(); } catch (e) {} });
      VID.players = []; VID.eyes = []; VID.ready = 0;
      if (VID.box) { VID.box.remove(); VID.box = null; }
      const w = wins.get('video'); if (w) w.close();
      if (back && sh && sh.S.on && !sh.S.game) setTimeout(() => { if (!VID.on && !wins.get('wall') && sh.S.on && !sh.S.game) openWall(); }, 60); // (back to the wall it was chosen from)
    }
    // How fine a picture YouTube sends is its own choice, made from the size of the player it is given. So a finer
    // picture is asked for by making each player larger (in its own points) and drawing it smaller: the same size in
    // the room, more detail in it. Three steps; the larger ones take more of the connection and of the phone.
    const QUAL = [['standard', 480, 270], ['high', 854, 480], ['top', 1280, 720]];
    const SHARP = 'vreSharp';
    const EDGE0 = [17, 30, 45], EDGE_STEP = 10, EDGE_MAX = 90; // (the starting Edge for each picture size: 30 measured at high, the others scaled to their width, unmeasured)
    function openVideo() {
      if (VID.on) { closeVideo(); sh.note('Video closed', 1200); return; }
      VID.q = Math.max(0, Math.min(2, Math.round(+store.get('vrHomeVideoQ', 1)) || 0)); VID.W = QUAL[VID.q][1]; VID.H = QUAL[VID.q][2];
      VID.sharp = !!store.get('vrHomeVideoSharp', false);
      // "Edge": how much more of the player's left side to slide off the screen, on top of the phone's margin, in the
      // player's own points. The phone (29 Nov 2026, Picture: high) still showed a black strip of about 30 points after
      // the margin was taken off, so the margin alone is not the whole of it. The page cannot see inside YouTube's frame
      // to measure the strip, so the owner steps it from the window until the strip is gone; kept for each picture size.
      VID.edge = Math.max(0, Math.min(EDGE_MAX, Math.round(+store.get('vrHomeVideoEdge' + VID.q, EDGE0[VID.q])) || 0));
      // "Sharpen": the nearest a page can come to the sharpening pass of a game upscaler. The video's own pixels cannot
      // be read (it is another site's), so nothing can be rebuilt from them; but the browser can be asked to run a
      // small sharpening filter over the player as it draws it, at the player's full size, before it is scaled down.
      if (!document.getElementById(SHARP)) { const d = document.createElement('div'); d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'; d.innerHTML = '<svg width="0" height="0"><filter id="' + SHARP + '" x="0" y="0" width="100%" height="100%"><feConvolveMatrix order="3" preserveAlpha="true" kernelMatrix="0 -0.6 0 -0.6 3.4 -0.6 0 -0.6 0"/></filter></svg>'; document.body.appendChild(d); }
      const sharpen = () => VID.eyes.forEach((E) => { const f = VID.sharp && VID.sharpNow !== false ? 'url(#' + SHARP + ') contrast(1.04) saturate(1.06)' : ''; if (E.hold.style.filter !== f) E.hold.style.filter = f; }); /* (sharpNow: the sharpening rests while the screen is off towards the edge of the view; see placeVideo) */
      VID.sharpen = sharpen; VID.sharpNow = true; VID.sharpAt = 0;
      const resume = VID.resume; VID.resume = null;
      const link = VRE.store.get('vrHomeVideo', ''), list = resume && resume.single ? '' : vidList(link), auto = !list; // (a card picked on the wall plays that one video: the pasted playlist is not handed to YouTube, which would start wherever it had last got to)
      // // (resume: reopened at another quality: the same video, from where it was) // (it plays on by itself unless a playlist was pasted, which runs its own order)
      const lined = auto && !vidId(link) ? REC.pick(Date.now(), 1) : null; // (no link, but things are lined up from before: start with the best of them)
      const id = (resume && resume.id) || vidId(link) || (list ? '' : lined ? lined.id : VID_FIRST);
      VID.list = list; VID.title = ''; VID.auto = auto; VID.asked = {};
      // on to the next video, chosen by REC; how: why this one is being left
      const advance = (how) => {
        const a = VID.players[0]; if (!a || !a.loadVideoById) return;
        let frac = 0; try { const d = a.getDuration ? a.getDuration() : 0; frac = how === 'end' ? 1 : d > 0 ? a.getCurrentTime() / d : 0; } catch (e) {}
        REC.went(how, frac);
        const v = REC.pick(Date.now(), Math.random());
        if (!v) { sh.note(['Nothing more is lined up', REC.st.err || (REC.on() ? 'Paste another link to start from' : 'Add links to your video profile')], 2800); return; }
        VID.players.forEach((p) => { try { p.loadVideoById(v.id); } catch (e) {} });
        REC.began(v); VID.log.auto = (VID.log.auto || 0) + 1;
        if (REC.on() && REC.fresh().length < 5) REC.fill(v.id); // (little left: ask for more, starting from this one)
      };
      VID.advance = advance;
      // The black strip down the left of the video (the phone, 28 Nov 2026: a strip about 59 points wide in both eyes, the
      // picture pushed right by as much and cut off at the right). On an iPhone held sideways the screen has a margin kept
      // clear of the camera island, and a page that draws under it (as this one must) can read its width. YouTube's
      // player reads the same figure from inside its frame and leaves that much of its own left edge empty, though the
      // frame is nowhere near the island. So the frame is made that much wider and slid that much to the left: the empty
      // strip falls outside the screen's edge, where it is cut off, and the picture fills the screen.
      const notch = () => {
        if (typeof window.__notch === 'number') return window.__notch; // (for the checks)
        if (!VID.probe) { VID.probe = document.createElement('div'); VID.probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; document.body.appendChild(VID.probe); }
        try { const cs = getComputedStyle(VID.probe); VID.margins = [cs.paddingLeft, cs.paddingRight, cs.paddingTop, cs.paddingBottom].map((v) => Math.round(parseFloat(v) || 0)); } catch (err) {} // (all four, for the report)
        return Math.max(0, Math.round(parseFloat(getComputedStyle(VID.probe).paddingLeft) || 0));
      };
      const fitNotch = () => {
        VID.notch = notch(); const n = VID.notch + (VID.edge || 0);
        VID.players.forEach((p) => { try { const f = p.getIframe && p.getIframe(); if (!f || f.__notch === n) return; f.__notch = n; f.style.display = 'block'; f.style.maxWidth = 'none'; f.style.width = VID.W + n + 'px'; f.style.height = VID.H + 'px'; f.style.marginLeft = -n + 'px'; if (p.setSize) p.setSize(VID.W + n, VID.H); } catch (e) {} });
      };
      VID.on = true; VID.log.opened++; VID.log.err = '';
      const box = (VID.box = document.createElement('div'));
      box.id = 'vidBox'; box.style.cssText = 'position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none;overflow:hidden;z-index:1';
      const n = sh.STEREO ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const eye = document.createElement('div'), hold = document.createElement('div'), slot = document.createElement('div');
        eye.style.cssText = 'position:absolute;top:0;bottom:0;overflow:hidden;' + (n === 2 ? 'width:50%;left:' + (i ? '50%' : '0') : 'left:0;right:0');
        hold.style.cssText = 'position:absolute;left:0;top:0;width:' + VID.W + 'px;height:' + VID.H + 'px;transform-origin:50% 50%;visibility:hidden;background:#000;border-radius:6px;overflow:hidden;will-change:transform';
        hold.appendChild(slot); eye.appendChild(hold); box.appendChild(eye); VID.eyes.push({ eye, hold, slot });
      }
      document.getElementById('vreView').appendChild(box);
      sharpen();
      const P0 = () => { const a = VID.players[0]; return a && a.playVideo ? a : null; };
      const B = (id, col, row, label, select) => ({ id, x: 30 + col * 312, y: 125 + row * 120, w: 290, h: 100, label, select });
      // the bar along the top: how far through the video is; pinch on it and turn your head to wind through it
      const clock = (s) => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
      const span = () => { const a = P0(); let d = 0, t = 0; try { d = a && a.getDuration ? a.getDuration() || 0 : 0; t = a ? a.getCurrentTime() || 0 : 0; } catch (e) {} return [VID.windTo != null && performance.now() - VID.windAt < 1500 ? VID.windTo : t, d]; };
      const bar = { id: 'wind', x: 30, y: 30, w: 1226, h: 75, label: () => { const s = span(); return s[1] ? clock(s[0]) + ' of ' + clock(s[1]) : 'Pinch here and turn your head to wind'; }, value: () => { const s = span(); return s[1] ? Math.max(0, Math.min(1, s[0] / s[1])) : 0; },
        slide(f) { const a = P0(), s = span(); if (!a || !s[1]) return; VID.windTo = Math.max(0, Math.min(s[1] - 1, f * s[1])); VID.windAt = performance.now(); if (VID.windAt - (VID.windSent || 0) > 220) { VID.windSent = VID.windAt; a.seekTo(VID.windTo, true); } clearTimeout(VID.windT); VID.windT = setTimeout(() => { const p = P0(); if (p && VID.windTo != null) p.seekTo(VID.windTo, true); }, 260); } }; // (the player is told at most four times a second while winding, and once more where the winding stopped)
      const from = () => { const v = REC.st.cur, c = v && REC.T.ch[v.ch]; return VID.auto && c ? 'From ' + (c.name || 'this channel') + (c.follow ? ' (following)' : '') : ''; };
      const win = wins.open({ id: 'video', title: 'Video', w: 1.3, h: 0.8,
        draw(x, W) { wins.text(x, W, [VID.log.err || (VID.ready < VID.eyes.length ? 'Loading the video' : VID.title || ''), from()], { px: 44, y: 610 }); },
        spots: [bar,
          B('play', 0, 0, () => (VID.playing ? 'Pause' : 'Play'), () => { const a = P0(); if (!a) return; VID.userPaused = !!VID.playing; if (VID.playing) a.pauseVideo(); else { // Play also clears whatever the eyes were doing: both shown, both asked to play, five seconds before anything is judged
            VID.apart = false; VID.offAt = 0; VID.out = ''; VID.grace = performance.now() + 5000; VID.eyes.forEach((E) => { E.blank = false; }); VID.players.forEach((pl) => { try { pl.playVideo(); } catch (err) {} }); } }), // (userPaused: paused by the owner, not held for an advert)
          B('back', 1, 0, 'Back 10 s', () => { const a = P0(); if (a) a.seekTo(Math.max(0, a.getCurrentTime() - 10), true); }),
          B('fwd', 2, 0, 'On 10 s', () => { const a = P0(); if (a) a.seekTo(a.getCurrentTime() + 10, true); }),
          B('sound', 3, 0, () => (VID.sound ? 'Sound off' : 'Sound on'), () => { const a = P0(); if (!a) return; VID.sound = !VID.sound; if (VID.sound) { a.unMute(); a.setVolume(100); a.playVideo(); VID.log.sound = 'asked'; } else a.mute(); }),
          B('prev', 0, 1, 'Previous', () => { const a = P0(); if (!a) return; if (VID.list) a.previousVideo(); else a.seekTo(0, true); }),
          B('next', 1, 1, 'Next', () => { const a = P0(); if (!a) return; if (VID.list) a.nextVideo(); else if (VID.auto) advance('skip'); else sh.note(['One video only', 'Paste a playlist link, or add a', 'YouTube key for auto-play'], 2600); }),
          B('size', 2, 1, () => 'Size ' + (VID.half < 0.5 ? 'S' : VID.half < 0.65 ? 'M' : 'L'), () => { VID.half = VID.half < 0.5 ? 0.56 : VID.half < 0.65 ? 0.7 : 0.42; VRE.store.set('vrHomeVideoSize2', VID.half); }),
          B('close', 3, 1, 'Close', () => closeVideo()),
        ].concat(auto ? [
          Object.assign(B('more', 0, 2, 'More like this', () => { const v = REC.st.cur; REC.went('more', 1); sh.note(v && v.chName ? ['Following', v.chName] : 'Noted', 1800); win.redraw(); }), { w: 446 }),
          Object.assign(B('less', 2, 2, 'Less like this', () => { sh.note('Noted: less of that', 1500); advance('less'); }), { x: 498, w: 446 }),
        ] : []).concat([
          // the room round the screen, changed from here: your own room, your room dimmed, or the dusk sky (the Surroundings window has the fine dial)
          B('room', 3, 2, () => 'Room: ' + (room ? room.label() : '-'), () => { const said = room && room.step(); if (said) sh.note(said, 1300); win.redraw(); }),
          Object.assign(B('qual', 0, 3, () => 'Picture: ' + QUAL[VID.q][0], () => { const a = P0(); let t = 0; try { t = a ? a.getCurrentTime() || 0 : 0; } catch (err) {} const nq = (VID.q + 1) % 3; store.set('vrHomeVideoQ', nq); VID.resume = { id: (REC.st.cur && REC.st.cur.id) || '', t }; sh.note(['Picture: ' + QUAL[nq][0], 'Loading it again'], 2200); const fw = VID.fromWall; closeVideo(true); VID.fromWall = fw; openVideo(); }), { w: 394 }),
          Object.assign(B('sharp', 2, 3, () => 'Sharpen: ' + (VID.sharp ? 'on' : 'off'), () => { VID.sharp = !VID.sharp; store.set('vrHomeVideoSharp', VID.sharp); sharpen(); win.redraw(); }), { x: 438, w: 394 }),
          // a black strip down the video's left: each pinch slides the picture 10 more of its points to the left, then round to none
          Object.assign(B('edge', 3, 3, () => 'Edge: ' + VID.edge, () => { VID.edge = VID.edge + EDGE_STEP > EDGE_MAX ? 0 : VID.edge + EDGE_STEP; store.set('vrHomeVideoEdge' + VID.q, VID.edge); fitNotch(); sh.note(VID.edge ? ['Edge ' + VID.edge, 'Pinch again if the black strip is still there'] : 'Edge: none', 1600); win.redraw(); }), { x: 846, w: 380 }),
        ]) });
      VID.win = win;
      // The screen opens in front of you, its middle where you are looking (kept between a little below and a little
      // above level), not where its window was last left: on the phone (29 Nov 2026) it had been left far down, opened
      // there by itself, and could not be found. Setting straight ahead again (Recenter) brings it back in front too.
      const inFront = () => {
        const f = new THREE.Vector3(); sh.camera.getWorldDirection(f);
        const up = Math.max(-8, Math.min(18, Math.asin(Math.max(-1, Math.min(1, f.y))) * 180 / Math.PI)) * Math.PI / 180;
        win.yaw = Math.atan2(f.x, -f.z);
        win.pitch = up - (Math.atan((0.8 * (win.s || 1) * 0.4) / 2 / 1.5) + Math.atan(VID.half * 0.5625) + 0.035);
      };
      inFront(); VID.inFront = inFront;
      // An iPhone in Low Power Mode draws 30 pictures a second and will not start a video by itself: said here, where it matters
      if (sh.perf && sh.perf.ft > 30 && sh.perf.ft < 37) setTimeout(() => { if (VID.on) sh.note(['Low Power Mode looks to be on', 'Videos may not start: switch it off'], 5000); }, 1200);
      const make = () => {
        if (!VID.on) return;
        VID.eyes.forEach((E, i) => {
          const vars = { playsinline: 1, controls: 0, rel: 0, fs: 0, disablekb: 1, mute: 1, autoplay: 1, iv_load_policy: 3 };
          if (list) { vars.listType = 'playlist'; vars.list = list; }
          if (resume && resume.t > 3) vars.start = Math.floor(resume.t);
          const opts = { width: VID.W + notch() + (VID.edge || 0), height: VID.H, playerVars: vars }; if (id) opts.videoId = id;
          VID.players[i] = new YT.Player(E.slot, Object.assign(opts, {
            events: {
              onReady(ev) { VID.ready++; VID.log.ready++; fitNotch(); try { ev.target.mute(); ev.target.playVideo(); } catch (e) {} if (win.redraw) win.redraw(); },
              onStateChange(ev) { if (i === 0) { VID.playing = ev.data === 1; if (ev.data === 1) VID.userPaused = false; if (VID.playing) VID.log.played = true; if (ev.data === 0 && VID.auto) advance('end'); if (win.redraw) win.redraw(); } }, // (0: the video played out: on to the next)
              onError(ev) { VID.log.err = ev.data === 101 || ev.data === 150 ? 'This video may only be played on YouTube itself' : ev.data === 100 ? 'This video was not found' : 'The video did not play (' + ev.data + ')'; if (win.redraw) win.redraw(); if (i === 0 && VID.auto) { clearTimeout(VID.badT); VID.badT = setTimeout(() => { if (VID.on) advance('bad'); }, 1200); } }, // (auto-play: one that will not play is set aside and the next tried)
            } }));
        });
        // the right-hand player follows the left: same state, and pulled back in step when it drifts a quarter of a second
        VID.timer = setInterval(() => {
          fitNotch(); // (the phone may have been turned the other way up since)
          const a = VID.players[0], b = VID.players[1];
          if (!a || !a.getPlayerState) return;
          const st = a.getPlayerState();
          if (st === 1 && VID.near && win.redraw) win.redraw(); // (the bar moves on while the buttons are in use)
          if (VID.sound && VID.log.sound === 'asked' && st === 1) VID.log.sound = a.isMuted && a.isMuted() ? 'refused' : 'on';
          try { const d = a.getVideoData ? a.getVideoData() || {} : {}, t = d.title || ''; if (t !== VID.title) { VID.title = t; VID.log.err = ''; if (win.redraw) win.redraw(); }
            if (VID.auto && t && REC.st.cur && (!d.video_id || d.video_id === REC.st.cur.id) && REC.meta(t, d.author || '') && win.redraw) win.redraw(); } catch (e) {} // (the film's name, under the buttons; and into the profile, when that is all that is known of it)
          // "channels like it": a video from a channel not yet followed that has held attention for 45 seconds is offered, once
          if (VID.auto && st === 1) { const v = REC.st.cur, c = v && REC.T.ch[v.ch]; if (c && !c.follow && !VID.asked[v.ch] && a.getCurrentTime() > 45) { VID.asked[v.ch] = true; sh.note(['This is from ' + (c.name || 'a new channel'), 'Pick More like this to follow it'], 4500); } }
          if (!b || !b.getPlayerState) return;
          if (VID.list && a.getPlaylistIndex && b.playVideoAt && a.getPlaylistIndex() >= 0 && a.getPlaylistIndex() !== b.getPlaylistIndex()) { b.playVideoAt(a.getPlaylistIndex()); return; } // (the same film of the list in both eyes)
          // ---- the same picture in both eyes ----
          // The two players are separate, and YouTube may give one of them an advert and not the other; or one may
          // simply fail to start (an iPhone in Low Power Mode will not start a video by itself). The player does not
          // say which. An earlier version paused the good eye to wait for the other; on the phone (29 Nov 2026, Low
          // Power Mode, after an advert) that left one eye on a still picture and the other blank for good, and no
          // button helped. So now NOTHING IS PAUSED here, and nothing can be left waiting:
          //   - an eye is "out" when it is not playing (unstarted, loading, cued, or the left one paused by nobody
          //     here), or says it is playing while its clock stands still and the other's runs;
          //   - one eye out, for a second (two and a half if it is only loading): for the first 20 seconds the eye
          //     that is out is the one shown and the playing eye is hidden, since it is most likely an advert, which
          //     should be seen; after 20 seconds it is taken to be stuck, and the playing eye is shown instead;
          //   - both out: the left eye, which has the sound, is shown;
          //   - an eye that is out is asked to play every two seconds;
          //   - when neither is out, both are shown and the right is brought to the left's moment.
          const now2 = performance.now(), tA = a.getCurrentTime() || 0, tB = b.getCurrentTime() || 0, sB = b.getPlayerState(), E0 = VID.eyes[0], E1 = VID.eyes[1];
          const mv = (VID.mv = VID.mv || [{ t: -1, at: 0, run: 0 }, { t: -1, at: 0, run: 0 }]);
          [tA, tB].forEach((t, i) => { const m = mv[i], d = t - m.t; if (d > 0.04 && d < 1.5) { if (++m.run >= 2) m.at = now2; } else m.run = 0; m.t = t; }); // (a clock "runs" when it has gone forward by small steps twice in a row; a jump is not running)
          const movA = now2 - mv[0].at < 1000, movB = now2 - mv[1].at < 1000, idle = (s) => s === -1 || s === 3 || s === 5;
          const aOut = idle(st) || st === 2 || (st === 1 && !movA && movB), bOut = idle(sB) || (sB === 1 && !movB && movA); // (the right eye paused is no sign: only the follower below pauses it, and starts it again)
          const slow = !aOut ? sB === 3 : !bOut ? st === 3 : false; // (only loading: given longer before anything is done)
          const off = !VID.userPaused && now2 > (VID.grace || 0) && (aOut || bOut);
          if (off) VID.offAt = VID.offAt || now2; else VID.offAt = 0;
          const since = off ? now2 - VID.offAt : 0;
          if (off && since > (slow ? 2500 : 900)) {
            if (!VID.apart) { VID.apart = true; VID.log.adverts = (VID.log.adverts || 0) + 1; VID.told = false; }
            const stuck = since > (VID.switchMs || 20000);
            VID.out = aOut && bOut ? 'ab' : aOut ? 'a' : 'b';
            if (aOut && bOut) { E0.blank = false; E1.blank = true; }
            else if (aOut) { E0.blank = stuck; E1.blank = !stuck; }
            else { E1.blank = stuck; E0.blank = !stuck; }
            if (stuck && !VID.told) { VID.told = true; VID.log.stuck = (VID.log.stuck || 0) + 1; sh.note(aOut && bOut ? ['The video has not started', 'Low Power Mode stops it: switch it off'] : ['One eye has not started', 'Showing the other'], 4000); }
            if (now2 - (VID.nudgeAt || 0) > 2000) { VID.nudgeAt = now2; try { if (aOut) a.playVideo(); if (bOut) b.playVideo(); } catch (err) {} }
            return;
          }
          if (VID.apart && !off) { // neither is out: together again
            VID.apart = false; VID.out = ''; E0.blank = false; E1.blank = false; mv[0].at = mv[1].at = now2; VID.grace = now2 + 3000; // (three seconds before anything is judged again: the jump below sets a player loading)
            if (Math.abs(tA - tB) > 0.6) b.seekTo(tA + 0.05, true);
            if (b.getPlayerState() !== 1 && st === 1) b.playVideo();
            return;
          }
          if (!VID.apart) { VID.out = ''; if (E0) E0.blank = false; if (E1) E1.blank = false; }
          if (off) return; // (not yet a second: wait and see)
          // In step to a sixteenth of a second. A small drift is closed by running the right eye a little fast or
          // slow (it is silent, so that cannot be heard, and nothing stops to reload); only a large one is jumped.
          const rate = (r) => { if (VID.rate !== r && b.setPlaybackRate) { try { b.setPlaybackRate(r); } catch (err) {} VID.rate = r; } };
          if (st === 1) {
            if (sB !== 1) b.playVideo();
            const d = tA - tB;
            if (Math.abs(d) > 0.6) { b.seekTo(tA + 0.05, true); rate(1); VID.log.jumps = (VID.log.jumps || 0) + 1; }
            else if (Math.abs(d) > 0.06) rate(d > 0 ? 1.25 : 0.75);
            else rate(1);
          } else if (st === 2 && sB === 1) b.pauseVideo();
        }, 250);
      };
      if (auto) (REC.on() ? REC.fill(id === VID_FIRST ? '' : id) : Promise.resolve()).then(() => { const v = REC.T.pool.find((p) => p.id === id); REC.began(v || { id }); if (VID.on && win.redraw) win.redraw(); if (REC.st.err) VID.log.err = 'Auto-play: ' + REC.st.err; });
      withYT(make, () => { VID.log.err = 'YouTube could not be reached'; if (win.redraw) win.redraw(); });
    }
    // YouTube's player library, loaded once; then(fn) when it is there
    function withYT(fn, fail) {
      if (window.YT && window.YT.Player) { fn(); return; }
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (prev) prev(); fn(); };
      if (!document.getElementById('ytApi')) { const s = document.createElement('script'); s.id = 'ytApi'; s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => { if (fail) fail(); }; document.head.appendChild(s); }
    }
    // A pasted playlist, turned into cards. Without a key the only thing that will say what is in a playlist is the
    // player itself: a small one is made out of sight with the list cued (not played), asked for the list's video
    // ids, and thrown away. Asked again for the same list at most every six hours.
    function fetchList(listId, done) {
      if (!listId || VID.listBusy || Date.now() - (REC.T.fetched['list:' + listId] || 0) < 6 * 36e5) return false;
      VID.listBusy = true;
      const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-4000px;top:0;width:200px;height:113px;overflow:hidden;visibility:hidden;pointer-events:none';
      const slot = document.createElement('div'); box.appendChild(slot); document.body.appendChild(box);
      let pl = null, tries = 0;
      const end = (ids) => { VID.listBusy = false; try { if (pl && pl.destroy) pl.destroy(); } catch (err) {} box.remove(); const n = ids ? REC.addList(listId, ids) : 0; VID.log.list = (ids ? ids.length : 0) + ' videos read from the playlist, ' + n + ' new'; if (!ids) VID.log.list = 'the playlist could not be read'; if (done) done(n); };
      withYT(() => {
        pl = new YT.Player(slot, { width: 200, height: 113, playerVars: { listType: 'playlist', list: listId, playsinline: 1, mute: 1, autoplay: 0 }, events: {
          onReady() { const poll = setInterval(() => { let ids = null; try { ids = pl.getPlaylist && pl.getPlaylist(); } catch (err) {} if (ids && ids.length) { clearInterval(poll); end(ids); } else if (++tries > 24) { clearInterval(poll); end(null); } }, 300); },
          onError() { end(null); } } });
      }, () => end(null));
      return true;
    }
    // ---------- the wall: videos to choose from, as a wall of pictures ----------
    // Three shelves: Up next (what the choosing rule would play, best first), Watch again (what has been watched,
    // latest first) and Following (videos of followed channels, newest first), six to a page. A card is the video's
    // picture, its name and its maker; pinch it and it plays on the screen. Closing the screen comes back here.
    // The pictures are YouTube's own small ones (i.ytimg.com), drawn into the window; if the phone will not let a
    // page use them, a card shows a plain panel with the name instead. What is on the shelves is the profile: with
    // no key, only what has been watched or added by link; with a key, the makers' newest and videos like them.
    const thumbs = {};
    const thumb = (id, again) => {
      let t = thumbs[id];
      if (!t) {
        t = thumbs[id] = { img: new Image(), ok: false, bad: false };
        t.img.crossOrigin = 'anonymous';
        t.img.onload = () => { t.ok = true; VID.log.thumbs = (VID.log.thumbs || 0) + 1; again(); };
        t.img.onerror = () => { t.bad = true; VID.log.thumbsBad = (VID.log.thumbsBad || 0) + 1; };
        t.img.src = 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg';
      }
      return t;
    };
    const WALL = { tab: 'next', page: 0 };
    const shelf = (tab) => {
      const now = Date.now(), T = REC.T, seen = (v) => T.seen.indexOf(v.id) >= 0, ok = T.pool.filter((v) => !v.bad);
      let list = tab === 'again' ? ok.filter(seen).sort((a, b) => String(b.last || '').localeCompare(String(a.last || '')))
        : tab === 'follow' ? ok.filter((v) => T.ch[v.ch] && T.ch[v.ch].follow).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
        : REC.fresh().map((v) => [REC.score(v, now), v]).sort((a, b) => b[0] - a[0]).map((r) => r[1]);
      if (tab === 'next') { // the link pasted on the start page comes first, and a free film when there is nothing at all
        const pasted = vidId(store.get('vrHomeVideo', ''));
        if (pasted && !list.some((v) => v.id === pasted)) list = [T.pool.find((v) => v.id === pasted) || { id: pasted, title: 'The video you pasted' }].concat(list);
        if (!list.length && !ok.length) list = [{ id: VID_FIRST, title: 'Big Buck Bunny (a free film, to try the screen)', chName: 'Blender Foundation' }];
      }
      return list;
    };
    function playFromWall(id) {
      const w = wins.get('wall'); if (w) w.close();
      if (VID.on) closeVideo(true);
      VID.resume = { id, t: 0, single: true }; VID.fromWall = true; openVideo();
    }
    function openWall() {
      const had = wins.get('wall'); if (had) { had.close(); return null; }
      const PER = 6, pages = () => Math.max(1, Math.ceil(shelf(WALL.tab).length / PER));
      const tab = (id, x, w, label) => ({ id: 'tab-' + id, x, y: 20, w, h: 78, label: () => label, select() { WALL.tab = id; WALL.page = 0; win.redraw(); }, paint(c, sp) { if (WALL.tab === id) { c.fillStyle = 'rgba(255,216,138,0.9)'; c.fillRect(sp.x + 18, sp.y + sp.h - 9, sp.w - 36, 5); } } });
      const lines = (c, text, max, n) => { const words = String(text || '').split(/\s+/), out = []; let cur = ''; words.forEach((wd) => { const t = cur ? cur + ' ' + wd : wd; if (c.measureText(t).width > max && cur) { out.push(cur); cur = wd; } else cur = t; }); if (cur) out.push(cur); if (out.length > n) { out.length = n; out[n - 1] = out[n - 1].replace(/.{0,3}$/, '') + '...'; } return out; };
      const card = (i) => ({ id: 'card' + i, x: 30 + (i % 3) * 515, y: 118 + Math.floor(i / 3) * 400, w: 495, h: 384,
        select() { const v = shelf(WALL.tab)[WALL.page * PER + i]; if (v) playFromWall(v.id); },
        paint(c, sp, hot) {
          const v = shelf(WALL.tab)[WALL.page * PER + i];
          if (!v) { c.clearRect(sp.x - 3, sp.y - 3, sp.w + 6, sp.h + 6); c.fillStyle = 'rgba(8,13,26,0.92)'; c.fillRect(sp.x - 3, sp.y - 3, sp.w + 6, sp.h + 6); return; } // (an empty place on the shelf: no card)
          const t = thumb(v.id, () => { const w = wins.get('wall'); if (w) w.redraw(); }), px = sp.x + 8, py = sp.y + 8, pw = sp.w - 16, ph = Math.round(pw * 9 / 16);
          if (t.ok) { try { c.drawImage(t.img, px, py, pw, ph); } catch (err) { t.ok = false; t.bad = true; } }
          if (!t.ok) { c.fillStyle = 'rgba(127,200,255,0.16)'; c.fillRect(px, py, pw, ph); c.fillStyle = INK2; c.font = '700 90px system-ui, sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('▶', px + pw / 2, py + ph / 2); }
          if (REC.T.seen.indexOf(v.id) >= 0) { c.fillStyle = 'rgba(8,13,26,0.78)'; c.fillRect(px, py + ph - 44, 170, 44); c.fillStyle = INK2; c.font = '600 36px system-ui, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText('Watched', px + 12, py + ph - 21); }
          // (words: 44 points on a wall drawn a quarter larger than its canvas, about 2.1 degrees: near the 2.3 that reads easily, the most that fits two lines to a card)
          c.fillStyle = INK2; c.font = '600 44px system-ui, sans-serif'; c.textAlign = 'left'; c.textBaseline = 'top';
          const tl = lines(c, v.title || 'A video (named when it plays)', pw - 8, 2);
          tl.forEach((ln, k) => c.fillText(ln, px + 4, py + ph + 6 + k * 48));
          if (v.chName && tl.length < 2) { c.fillStyle = 'rgba(233,238,245,0.66)'; c.font = '500 38px system-ui, sans-serif'; c.fillText(lines(c, v.chName, pw - 8, 1)[0] || '', px + 4, py + ph + 6 + 50); }
        } });
      const INK2 = '#e9eef5';
      const win = wins.open({ id: 'wall', title: 'Videos', w: 2.0, h: 1.275, px: 800,
        draw(c, W) {
          const n = shelf(WALL.tab).length;
          c.fillStyle = 'rgba(233,238,245,0.7)'; c.font = '500 40px system-ui, sans-serif'; c.textAlign = 'right'; c.textBaseline = 'middle';
          c.fillText(n ? (WALL.page + 1) + ' of ' + pages() : '', 1240, 59);
          if (!n) wins.text(c, W, WALL.tab === 'again' ? ['Nothing watched yet.'] : WALL.tab === 'follow' ? ['No channels followed yet.', 'Pick More like this while a video plays.'] : ['Nothing is lined up.', 'Add links to your profile file, or a', 'YouTube key, on the start page.'], { px: 50, y: 330 });
        },
        spots: [tab('next', 30, 300, 'Up next'), tab('again', 345, 360, 'Watch again'), tab('follow', 720, 300, 'Following'),
          { id: 'prev', x: 1260, y: 20, w: 150, h: 78, label: '‹', select() { WALL.page = (WALL.page - 1 + pages()) % pages(); win.redraw(); } },
          { id: 'next', x: 1420, y: 20, w: 150, h: 78, label: '›', select() { WALL.page = (WALL.page + 1) % pages(); win.redraw(); } },
        ].concat([0, 1, 2, 3, 4, 5].map(card)) });
      VID.log.wall = (VID.log.wall || 0) + 1;
      fetchList(vidList(store.get('vrHomeVideo', '')), () => { const w = wins.get('wall'); if (w) w.redraw(); }); // (a pasted playlist's videos become cards, in its order)
      if (REC.on() && REC.fresh().length < 6) REC.fill('').then(() => { const w = wins.get('wall'); if (w) w.redraw(); }); // (with a key: the followed makers' newest are fetched as the wall opens)
      return win;
    }
    // each picture: where the screen is in the room (above its window, so moving the window moves the screen), and so where each eye's player goes
    const vq = new THREE.Quaternion(), vc = new THREE.Vector3(), vu = new THREE.Vector3();
    function placeVideo() {
      const w = wins.get('video');
      if (!w) { closeVideo(true); return; } // (its window was closed from outside, by its own dot or by Home: no going back to the wall)
      if (sh.head.jumped && VID.inFront) VID.inFront(); // (straight ahead was set again: the screen comes with it)
      // The window of buttons is small while it is not being used, so the screen has the room, and grows to full size as
      // the ring comes near it (within 13 degrees; it stays grown until the ring is 20 degrees off). It grows downwards:
      // its top edge stays where it was, so the screen above it never moves.
      const halfH = (k) => Math.atan(((w.h || 0.45) * (w.s || 1) * k) / 2 / 1.5), pd = w.pitch - (halfH(VID.shrink) - halfH(0.4)); // (pd: where the window is drawn)
      sh.camera.getWorldDirection(vu);
      // "Near" is the window's own patch of the view, with a little to spare at the sides and below, and nothing to
      // spare above: above its top edge is the screen, and looking at the lower part of the picture (the captions)
      // must not keep the buttons awake (the phone, 29 Nov: "the buttons still stay when focusing just on the video").
      { const D2 = Math.PI / 180, cy = Math.atan2(vu.x, -vu.z), cp = Math.asin(Math.max(-1, Math.min(1, vu.y))), dy = Math.abs(((cy - w.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        const halfW = Math.atan((1.3 * (w.s || 1) * VID.shrink) / 2 / 1.5), top = w.pitch + halfH(0.4), bottom = pd - halfH(VID.shrink), slack = (VID.near ? 5 : 2) * D2;
        VID.near = dy < halfW + slack && cp < top + (VID.near ? 1 : -0.5) * D2 && cp > bottom - slack - 3 * D2; }
      { const tn = performance.now(), dt = Math.min(200, tn - (VID.lastT || tn)); VID.lastT = tn; VID.shrink += ((VID.near ? 1 : 0.4) - VID.shrink) * (1 - Math.exp(-dt / 80)); } // (eased by the clock, not by the picture count: the same third of a second on a slow phone as on a fast one)
      if (w.g) { w.g.position.set(Math.sin(w.yaw) * Math.cos(pd) * 1.5, Math.sin(pd) * 1.5, -Math.cos(w.yaw) * Math.cos(pd) * 1.5); w.g.lookAt(0, 0, 0); w.g.scale.setScalar((w.s || 1) * VID.shrink); w.g.updateMatrixWorld(true); }
      // The buttons go away when left alone: two seconds after the ring was last on them or a pinch was last made,
      // with the video playing, they fade out over a second and a half, and cannot be picked once gone. Looking at where
      // they were, or pinching, brings them back at once. While the video is paused they stay.
      {
        const tf = performance.now(), dtf = Math.min(200, tf - (VID.lastF || tf)); VID.lastF = tf;
        if (VID.near || sh.hand.pinch || !VID.playing || VID.busyAt == null) VID.busyAt = tf;
        const want = tf - VID.busyAt > 2000 ? 0 : 1;
        VID.fade = VID.fade == null ? 1 : VID.fade + (want - VID.fade) * (1 - Math.exp(-dtf / (want ? 70 : 450))); // (back in a blink; away in a second and a half)
        if (want && VID.fade > 0.995) VID.fade = 1; if (!want && VID.fade < 0.02) VID.fade = 0;
        if (w.g) {
          const each = (fn) => w.g.traverse((o) => { const m = o.material; if (m && m.opacity != null) fn(m); });
          if (VID.fade < 1) { if (!VID.dim) { each((m) => { m.userData.op = m.opacity; m.userData.tr = m.transparent; m.transparent = true; }); VID.dim = true; } each((m) => { m.opacity = (m.userData.op == null ? 1 : m.userData.op) * VID.fade; }); }
          else if (VID.dim) { each((m) => { if (m.userData.op != null) { m.opacity = m.userData.op; m.transparent = !!m.userData.tr; m.needsUpdate = true; } }); VID.dim = false; }
          w.g.visible = VID.fade > 0;
        }
        const shownNow = VID.fade > 0; if (shownNow !== VID.btns) { VID.btns = shownNow; if (opts && opts.onFade) opts.onFade(shownNow); } // (the page hides its own buttons with them)
      }
      VID.off = halfH(0.4) + Math.atan(VID.half * 0.5625) + 0.035; // (the small window's half, half the screen, and a gap: fixed, whatever the window is doing)
      const yaw = w.yaw, pitch = w.pitch + VID.off, dir = (p, out) => out.set(Math.sin(yaw) * Math.cos(p), Math.sin(p), -Math.cos(yaw) * Math.cos(p));
      vq.copy(sh.camera.quaternion).invert();
      dir(pitch, vc).applyQuaternion(vq); dir(pitch + 0.05, vu).applyQuaternion(vq);
      const front = vc.z < -0.25 && vu.z < -0.2, vx = front ? vc.x / -vc.z : 0, vy = front ? vc.y / -vc.z : 0;
      const roll = front ? Math.atan2(vu.x / -vu.z - vx, vu.y / -vu.z - vy) : 0, L = sh.lens, S = sh.S;
      // Smooth before sharp (the phone, 29 Nov 2026: with Sharpen on, the view "stays slow" for as long as the screen is
      // near the edge of it). The sharpening is worked out by the browser over the whole player, again whenever the
      // player is drawn at a new size, and towards the edge of a lens the size changes with every small movement of the
      // head; at the middle it hardly changes at all. So it is on only while the screen is being looked at: it rests
      // once the middle of the screen is 23 degrees from the middle of the view, and comes back, after four tenths of a
      // second, within 18. One switch each way, not one at every picture.
      { const r = front ? Math.hypot(vx, vy) : 9, tn = performance.now(), want = r < (VID.sharpNow ? 0.42 : 0.32);
        if (want === VID.sharpNow) VID.sharpAt = tn; else if (!want || tn - VID.sharpAt > 400) { VID.sharpNow = want; VID.sharpAt = tn; VID.log.rests = (VID.log.rests || 0) + (want ? 0 : 1); if (VID.sharpen) VID.sharpen(); } }
      VID.eyes.forEach((E, i) => {
        const side = VID.eyes.length === 2 ? (i ? 1 : -1) : 0, vxe = vx - side * (0.032 / 2.2); // (each eye sees a screen 2.2 m off a little to its own side)
        let x, y, unit, s = 1, off = 0;
        if (side && L.on && L.place && L.unit) { const p = L.place(vxe, vy, side); x = p.x; y = p.y; s = p.s; unit = L.unit; off = i ? S.w / 2 : 0; }
        else { const tanH = Math.tan((sh.camera.fov * Math.PI) / 360), ew = side ? S.w / 2 : S.w; unit = S.h / 2 / tanH; x = ew / 2 + vxe * unit; y = S.h / 2 - vy * unit; }
        // (in: once shown, a screen stays shown a little further out than where it comes back, so a head held at the limit does not switch it on and off at every picture)
        const k = (2 * VID.half * unit * s) / VID.W, show = front && Math.hypot(vxe, vy) < (E.in ? 1.0 : 0.93) && VID.ready > i && !E.blank; // (blank: this eye is held back while the other plays out an advert)
        E.in = show;
        const vis = show ? 'visible' : 'hidden'; if (E.hold.style.visibility !== vis) E.hold.style.visibility = vis;
        if (show) E.hold.style.transform = 'translate(' + (x - off - VID.W / 2).toFixed(1) + 'px,' + (y - VID.H / 2).toFixed(1) + 'px) rotate(' + roll.toFixed(4) + 'rad) scale(' + k.toFixed(4) + ')';
        E.at = show ? { x: x, y: y, k: k } : null;
      });
    }
    return { VID, REC, WALL, shelf, fetchList, vidId, vidList, open: openVideo, close: closeVideo, place: placeVideo, wall: openWall, attach(s, w) { sh = s; wins = w; } };
  };
