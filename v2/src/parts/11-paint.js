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
    const S = { on: false, mode: ['hand', 'both'].indexOf(store.get('vrPaintMode', 'head')) >= 0 ? store.get('vrPaintMode', 'head') : 'head', col: 0, size: 1, erase: false, strokes: [], cur: null, last: null, hx: 0.5, hy: 0.5, hseen: false, drawn: 0, aim: store.get('vrPaintAim', 'spread') === 'finger' ? 'finger' : 'spread' };
    const c = document.createElement('canvas'); c.width = CW; c.height = CH;
    const x = c.getContext('2d'), tex = VRE.sharp(new THREE.CanvasTexture(c));
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(MW, MH), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false })); /* (2.54.0: marked see-through, though it is not, so it is drawn after the scene behind: as solid, the Sky, Waves and Hangar were drawn over it and Paint seemed not to open) */
    mesh.renderOrder = 28;
    const dot = new THREE.Mesh(new THREE.RingGeometry(0.008, 0.013, 24), new THREE.MeshBasicMaterial({ color: 0xffb000, depthTest: false, depthWrite: false, transparent: true }));
    dot.renderOrder = 29; dot.visible = false;
    const g = new THREE.Group(); g.add(mesh); g.add(dot); g.visible = false;
    // both hands: a cursor, a pinch, a dot and a stroke of its own for each
    const HC = VRE.handCursors(), B = {};
    ['L', 'R'].forEach((id) => { const d = new THREE.Mesh(new THREE.RingGeometry(0.008, 0.013, 24), new THREE.MeshBasicMaterial({ color: id === 'R' ? 0xffb000 : 0x3aa0ff, depthTest: false, depthWrite: false, transparent: true })); d.renderOrder = 29; d.visible = false; g.add(d); B[id] = { id, dot: d, pd: VRE.pinch(), pinch: false, seen: false, hx: 0.5, hy: 0.5, cur: null, last: null }; });
    // Where a hand is on the sheet (2.39.0; the phone, 29 Nov 2026: "too jumpy or too big"). The hand's place in the
    // camera's picture is spread over the sheet: the middle SPAN of the picture is the whole sheet. It was six tenths,
    // so a hand's width of movement crossed a sixth of the sheet; it is now eight and a half tenths (three tenths
    // less brush for the same hand). And each sighting is cleaned before it is used (VRE.steady: the middle of the
    // last three, then a filter that is heavy while the hand is slow, for a steady line, and light while it is
    // fast, so a quick stroke is not left behind), where before it was only eased by a fixed part at each picture.
    // (The reach can be changed on the phone: the home's Tuning window, VRE.tune 'reach'. It is asked for each time a
    // hand is placed; a span given when the sheet was made comes before it, and 0.85 stands when nothing was changed.)
    const SPAN = o.span || 0.85, span = () => (o.span || !VRE.tune ? SPAN : VRE.tune.get('reach')), onSheet = (u) => { const s = span(); return Math.max(0, Math.min(1, (u - (1 - s) / 2) / s)); };
    const mkSteady = () => ({ x: VRE.steady(1.3, 6), y: VRE.steady(1.3, 6) }), ST = { one: mkSteady(), L: mkSteady(), R: mkSteady() };
    // Where the hand is on the sheet, two ways (S.aim):
    //   'spread'  the middle SPAN of the camera's picture is the whole sheet (above): a place for the hand, not a sight of it.
    //   'finger'  the brush is where the finger is SEEN to be on the sheet (2.40.0). The fingertip's place in the
    //             camera's picture is a direction from the head (the picture's view across, in degrees, sets the
    //             scale: tan of half of it is half the picture's width); that line of sight is followed to the
    //             sheet, and the brush is where it lands. The room is drawn by the same directions, and the lenses
    //             bend both alike (the engine's lens fitting is the bending of light at the lens, as Google measured
    //             it for this viewer, applied to the whole view), so the dot sits on the finger you see. It is off by
    //             the few centimetres between the phone's camera and your eyes. Off the sheet's edge, no brush.
    const fa = new THREE.Vector3(), fb = new THREE.Vector3(), finv = new THREE.Matrix4();
    const fingerAt = (u, v) => {
      const V = o.view && o.view(); if (!V || !sh || !(V.w > 0) || !(V.h > 0)) return null;
      const k = 2 * Math.tan(((V.across || 68) * D) / 2); let dx = (u - 0.5) * k, dy = (0.5 - v) * k * (V.h / V.w);
      if (V.turn) { const a = V.turn * D, cs = Math.cos(a), sn = Math.sin(a), ox = dx; dx = ox * cs - dy * sn; dy = ox * sn + dy * cs; }
      sh.camera.updateMatrixWorld(); finv.copy(mesh.matrixWorld).invert();
      fa.set(0, 0, 0).applyMatrix4(sh.camera.matrixWorld); fb.set(dx, dy, -1).applyMatrix4(sh.camera.matrixWorld);
      fa.applyMatrix4(finv); fb.applyMatrix4(finv).sub(fa);
      if (Math.abs(fb.z) < 1e-9) return null; const t = -fa.z / fb.z; if (!(t > 0)) return null;
      const hx = (fa.x + fb.x * t) / MW + 0.5, hy = ((0.5 - (fa.y + fb.y * t) / MH) * CH) / PH;
      return hx < 0 || hx > 1 || hy < 0 || hy > 1 ? null : [hx, hy];
    };
    const placeOf = (u, v) => (S.aim === 'finger' ? fingerAt(u, v) : [onSheet(u), onSheet(v)]);
    const steadyAt = (st, p, now, fresh) => { if (fresh) { st.x.reset(); st.y.reset(); } return [st.x.f(p[0], now), st.y.f(p[1], now)]; };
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
        if (t.label) { x.fillStyle = '#e9eef5'; x.font = VRE.type ? VRE.type.font(600, 42) : '600 42px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(typeof t.label === 'function' ? t.label() : t.label, t.x + t.w / 2, t.y + t.h / 2 + 2); }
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
      S, mesh, canvas: c, tools, PW, PH, both: B, cursors: HC, get span() { return span(); }, onSheet, fingerAt,
      aim(a) { if (a === 'finger' || a === 'spread') { S.aim = a; store.set('vrPaintAim', a); up(); liftBoth(); S.hseen = false; } return S.aim; }, // (where a hand's brush is: 'spread' over the sheet, or on the 'finger' as seen)
      get on() { return S.on; },
      attach(shell) {
        sh = shell; sh.scene.add(g);
        target = sh.pointer.add({ object: mesh, hw: MW / 2, hh: MH / 2, kind: 'paint', pri: 1, dwell: true, on: {
          zone(hit) { const p = toPx(hit), t = toolAt(p[0], p[1]); return t ? t.id : ''; },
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
            const cu = HC[id], b = B[id], raw = fresh && cu.ok ? placeOf(cu.u, cu.v) : null, seen = !!raw; /* (seen: found, and, when the brush is on the finger, on the sheet) */
            if (seen && (cu.t !== b.fedT || !b.seen)) { const p = steadyAt(ST[id], raw, cu.t, !b.seen); b.fedT = cu.t; b.hx = p[0]; b.hy = p[1]; } /* (a new sighting of this hand: cleaned, then used) */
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
          const L = sh.dev && sh.dev.lm, raw1 = L && sh.hand.seen ? placeOf((L[4].x + L[8].x) / 2, (L[4].y + L[8].y) / 2) : null, seen = !!raw1;
          if (seen && (sh.hand.t !== S.fedT || !S.hseen)) { const p = steadyAt(ST.one, raw1, sh.hand.t, !S.hseen); S.fedT = sh.hand.t; S.hx = p[0]; S.hy = p[1]; } /* (a new sighting: cleaned, then used) */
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

