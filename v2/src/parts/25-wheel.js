  // ---------- wheel: the home's tiles on a wheel that rolls ----------
  // (2.60.0; the owner's sketch, "Tile wheel": you inside a drum lying on its side, the tiles on its inner wall.) A
  // third way of setting out the home's tiles, beside the rows (06-home.js) and the wall (17-wall.js). Each group of
  // tiles (games, tools, the home's own) is a section on the inside of a great wheel whose axle runs from your left
  // to your right through where you stand. One section at a time is in front of you and has the view to itself (the
  // owner: "per section view so each tile is larger"): its tiles a third larger than in the rows, three across, under
  // its heading. The name of the section before it stands above, and of the one after it below. The wheel has no
  // end: after the last section comes the first again.
  // It is rolled by looking, with no hand: rest your eyes on the name above (or below) for a moment and the wheel
  // rolls that section round to you; keep looking there and it rolls on, a section at a time. Only the section in
  // front can be picked, and not while the wheel is moving, so nothing is picked by a roll.
  //   const wh = VRE.wheel(home);   wh.set(true | false);   wh.update(now, dt, pitch, live)   each picture: pitch is
  //   how far above level the head is looking (radians), live whether the tiles are in use (no window, no game)
  //   wh.roll(+1 | -1)   one row on (the row below comes up) or back;   wh.on, wh.pos, wh.front, wh.rolls
  // The same tiles are used: the wheel only moves them. Switching it off puts every tile back where the rows had it.
  VRE.wheel = function (home, o) {
    o = o || {};
    const K = home.kit, R = home.R, BIG = 1.3, ACROSS = 3, RW = K.ROW * BIG, TURN = 2 * RW + 18 * D; /* (how much larger a tile is than in the rows; how many across; a row's height at that size; the angle from one section to the next round the wheel) */
    const CUE = RW + 9.5 * D, EDGE = CUE - 4 * D, REST = 450, AGAIN = 900; /* (where the next sections' names stand, above and below level; looking this far up or down is looking at one; this long there rolls the wheel, and this much longer rolls it again) */
    const ids = home.groups || [''], n = ids.length;
    const W = { on: false, pos: 0, to: 0, rolls: 0, rows: [], front: ids[0], moving: false };
    const wrap = (d) => { d = ((d % n) + n) % n; return d > n / 2 ? d - n : d; }; /* (how many sections from the front, the short way round) */
    const rowsNow = () => ids.map((id) => home.icons.filter((ic) => home.groupOf(ic.app) === id).sort((a, b) => a.slot - b.slot));
    const headOf = (k) => home.heads.find((x) => x.k === k) || home.heads[k];
    // the names of the sections before and after, which are what is looked at to roll the wheel
    const cues = [1, -1].map((up) => { const m = VRE.textPlane(VRE.sizeAt(22.67, R), VRE.sizeAt(3.4, R), 600, 90); m.material.opacity = 0.55; m.renderOrder = 24; m.visible = false; m.position.set(0, Math.sin(up * CUE) * R, -Math.cos(up * CUE) * R); m.lookAt(0, 0, 0); home.group.add(m); return { m, up, label: '' }; });
    const cueDraw = () => { const f = ((Math.round(W.to) % n) + n) % n; cues.forEach((c) => { const k = (((f - c.up) % n) + n) % n, h = headOf(k), label = (c.up > 0 ? '\u25B2  ' : '\u25BC  ') + (h ? h.label : ids[k]); if (label !== c.label) { c.label = label; K.head(c.m, label); } }); };
    const lay = () => {
      W.moving = Math.abs(W.to - W.pos) > 0.04;
      for (let k = 0; k < n; k++) {
        const d = wrap(k - W.pos), a = Math.abs(d), s = Math.max(0, 1 - a * 0.9), seen = s > 0.12, mid = -d * TURN, row = W.rows[k], front = a < 0.5, AC = Math.max(ACROSS, Math.ceil(row.length / 2)), down = Math.ceil(row.length / AC); /* (2.73.0: a section of more than six takes as many across as keeps it to two rows, so the gap between them stays at eye level: seven games, four across) */
        for (let j = 0; j < row.length; j++) { const ic = row[j]; ic.holder.visible = seen; ic.target.off = !(front && !W.moving); if (!seen) continue;
          const r = Math.floor(j / AC), inRow = Math.min(AC, row.length - r * AC), c = j - r * AC, z = BIG * (0.55 + 0.45 * s);
          K.put(ic, (c - (inRow - 1) / 2) * K.STEP * z, mid + ((down - 1) / 2 - r) * K.ROW * z); ic.holder.scale.setScalar(z); ic.holder.updateMatrixWorld(true);
          if (!front || W.moving) { ic.mesh.material.color.setScalar(0.42 + 0.5 * s); ic.dim = true; } else if (ic.dim) { ic.mesh.material.color.setScalar(0.92); ic.dim = false; } }
        const h = headOf(k);
        if (h) { const hp = mid + (down * RW) / 2 + 2.6 * D; h.mesh.visible = front; h.mesh.position.set(0, Math.sin(hp) * R, -Math.cos(hp) * R); h.mesh.lookAt(0, 0, 0); }
      }
      W.front = ids[((Math.round(W.to) % n) + n) % n];
      cues.forEach((c) => { c.m.visible = n > 1 && !W.moving; }); if (!W.moving) cueDraw();
    };
    W.roll = (by) => { if (!W.on) return W.to; W.to += by > 0 ? 1 : -1; W.rolls++; lay(); return W.to; }; /* (set out again at once, so picking is off from the instant it starts to roll, not from the next picture) */
    let at = 0, since = 0, next = 0;
    W.update = (now, dt, pitch, live) => {
      if (!W.on) return;
      const zone = !live ? 0 : pitch > EDGE ? -1 : pitch < -EDGE ? 1 : 0; /* (looking up is looking at the row before; down, the row after) */
      if (zone !== at) { at = zone; since = now; next = REST; }
      else if (zone && now - since >= next) { W.roll(zone); next += AGAIN; }
      if (W.pos !== W.to) { W.pos += (W.to - W.pos) * (1 - Math.exp(-Math.min(0.1, dt) * 9)); if (Math.abs(W.to - W.pos) < 0.004) { W.pos = W.to; if (Math.abs(W.to) >= n * 4) { W.to = W.pos = ((W.to % n) + n) % n; } } lay(); }
    };
    W.set = (on) => {
      on = !!on; if (on === W.on) return W.on;
      W.on = on; home.locked = on; /* (tiles are not carried about while they are on the wheel) */
      if (on) { W.rows = rowsNow(); W.pos = W.to = 0; at = 0; cues.forEach((c) => { c.label = ''; }); lay(); }
      else { cues.forEach((c) => { c.m.visible = false; });
        home.icons.forEach((ic) => { const q = home.slot(ic.slot); ic.holder.visible = true; ic.holder.scale.setScalar(1); ic.target.off = false; ic.mesh.material.color.setScalar(0.92); K.put(ic, q.yaw, q.pitch); });
        home.heads.forEach((h) => { h.mesh.visible = true; h.mesh.position.set(0, Math.sin(h.pitch) * R, -Math.cos(h.pitch) * R); h.mesh.lookAt(0, 0, 0); });
      }
      return W.on;
    };
    W.restyle = () => { cues.forEach((c) => { c.label = ''; }); if (W.on) cueDraw(); };
    W.turn = TURN; W.edge = EDGE; W.ids = ids; W.cues = cues; W.big = BIG;
    return W;
  };
