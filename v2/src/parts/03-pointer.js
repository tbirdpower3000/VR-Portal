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
    // Three of these can be changed on the phone (the home's Tuning window, VRE.tune, a later part): each is asked for
    // at the moment it is used, and is the number written here when nothing was changed or that part is not there.
    const tuned = (key, normal) => (VRE.tune ? VRE.tune.get(key) : normal), holdMs = () => tuned('hold', HOLD_MS), dwellMs = () => tuned('rest', DWELL_MS), approachDeg = () => tuned('brought', APPROACH_DEG);
    const P = {
      targets: [], hover: null, hit: null, lock: null, lockHit: null, down: false, drag: false, held: false, t0: 0,
      mode: 'pinch', lastSeen: -1e9, dwellOn: null, dwellT: 0, spent: null, cool: 0, carry: null, fill: 0, seen: false,
      picks: 0, misses: 0,
    };
    const fwd = new THREE.Vector3(), f0 = new THREE.Vector3(), org = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), inv = new THREE.Matrix4();
    // Resting the ring picks a thing only if the ring was BROUGHT to it. With the tiles in rows of four, straight ahead
    // is a gap little over a degree wide, and a head that is merely held still sways across a tile's edge (the QC
    // review, 30 Nov 2026: with no hand in view, Paint or Room measure opened themselves seconds after Start). So a
    // crossing counts only if the ring is at least APPROACH_DEG from where it pointed nine tenths of a second before:
    // a turn of the head, however slow and careful (three degrees a second is enough), and not sway.
    const APPROACH_DEG = 2.5, trail = [];
    // (2.53.0) The turn is measured from where the ring pointed nine tenths of a second before it came onto the thing,
    // and is checked again at every picture for ARM_WINDOW_MS after that, not only at the moment it came on. A slow,
    // careful turn (under three degrees a second, or with Brought set high) that carries on into the thing now counts
    // once it has turned far enough in all; sway that stays near the edge still does not. The QC review, 30 Nov 2026:
    // before this, a turn too slow at the moment of crossing was never counted until the ring left and came back.
    // But a turn only counts while it goes one way: once the ring has come back towards where it started by more than
    // BACK_DEG, it is sway, and nothing is armed until the ring comes onto a thing afresh. (Without this, a head swaying
    // a degree and a quarter each way could reach two and a half degrees from one end of its sway to the other.)
    const ARM_WINDOW_MS = 2500, BACK_DEG = 0.6, fromV = new THREE.Vector3();
    const startFrom = (now) => {
      let k = -1; for (let i = 0; i < trail.length; i++) { if (now - trail[i].t >= 900) k = i; else break; } if (k < 0) return -1; /* (-1: no picture that old yet; 0: it came here but turned back on the way; 1: it came one way) */
      fromV.copy(trail[k].v); let max = 0;
      for (let i = k + 1; i <= trail.length; i++) { const d = (i < trail.length ? trail[i].v : fwd).angleTo(fromV) / D; if (d > max) max = d; else if (d < max - BACK_DEG) return 0; }
      P.fromMax = max; return 1;
    };
    // which part of a thing the ring is on, for things with parts (a window's switches, the paint sheet's tools)
    const zoneNow = () => (P.hover && P.hover.on.zone ? P.hover.on.zone(P.hit) : '');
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
      settle(ms) { P.armedT = null; P.armed = false; P.dwellOn = null; P.fromT = 0; P.noArm = performance.now() + (ms || 1500); },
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
        if (!trail.length || now - trail[trail.length - 1].t > 80) { const q = trail.length > 20 ? trail.shift() : { t: 0, v: new THREE.Vector3() }; q.t = now; q.v.copy(fwd); trail.push(q); } /* (where the ring has been pointing, twelve times a second, for the last second and a half) */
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
        if (P.hover !== was) { // the ring came onto a thing that was already there: brought far enough, it is armed now, as before; coming one way but not yet far enough, it is watched for a while
          P.fromT = 0;
          if (P.hover && now > (P.noArm || 0) && P.hover.since && now - P.hover.since > 150) { const way = startFrom(now); if (way >= 0 && fwd.angleTo(fromV) / D >= approachDeg()) P.armedT = P.hover; else if (way === 1) P.fromT = now; }
        }
        if (P.hover && P.fromT && P.armedT !== P.hover) { const d = fwd.angleTo(fromV) / D; if (d > P.fromMax) P.fromMax = d; else if (d < P.fromMax - BACK_DEG) P.fromT = 0; /* (turned back: sway) */ }
        if (P.hover && P.fromT && P.armedT !== P.hover && now - P.fromT <= ARM_WINDOW_MS && fwd.angleTo(fromV) / D >= approachDeg()) P.armedT = P.hover; /* (2.44.1: and it was brought there by a turn of the head, not by the head's own sway: see APPROACH_DEG; 2.53.0: checked for a while, not only at the crossing) */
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
            const need = L ? holdMs() : EMPTY_HOLD_MS;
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
            P.fill = Math.min(1, (now - stillSince) / dwellMs());
            if (now - stillSince >= dwellMs()) { if (P.carry.on.dragEnd) P.carry.on.dragEnd(); P.carry = null; P.cool = now + 1200; }
          } else if (P.hover && P.armed && P.hover.dwell !== false && (P.hover !== P.spent || zoneNow() !== P.spentZone) && now > P.cool) {
            if (P.dwellOn !== P.hover || zoneNow() !== P.dwellZone) { P.dwellOn = P.hover; P.dwellZone = zoneNow(); P.dwellT = now; } /* (a rest is on one part of a thing: moving to another part of the same window starts a new one) */
            P.fill = Math.min(1, (now - P.dwellT) / dwellMs());
            if (now - P.dwellT >= dwellMs()) {
              const t = P.hover;
              P.spent = t; P.spentZone = zoneNow(); P.dwellOn = null; P.cool = now + 600; // the ring must leave and come back before it picks the same thing again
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

