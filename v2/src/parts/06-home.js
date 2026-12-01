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
      // (the colours, corners, rim and shadow come from the style in use: see VRE.styles)
      const T = VRE.style.tile, IN = T.inset || 16, CW = 600 - IN * 2, CH = 420 - IN * 2 - 6, RAD = T.rad, tint = VRE.styleTint(app);
      const BOX = { a: IN, b: IN, w: CW, h: CH, r: RAD, rr }, TL = VRE.tileLayers; /* (2.65.0: the tile's ground in more layers: 27-tile.js) */
      if (TL) TL.contact(x, T, BOX);
      x.save(); x.shadowColor = T.shadow[0]; x.shadowBlur = T.shadow[1]; x.shadowOffsetY = T.shadow[2]; rr(IN, IN, CW, CH, RAD); x.fillStyle = T.shadow[3]; x.fill(); x.restore();
      const body = T.body(app), g = x.createLinearGradient(0, IN, 0, IN + CH);
      g.addColorStop(0, body[0]); g.addColorStop(1, body[1]);
      rr(IN, IN, CW, CH, RAD); x.fillStyle = g; x.fill();
      if (T.sheen) { x.save(); x.clip(); const sheen = x.createLinearGradient(0, IN, 0, IN + CH * 0.5); sheen.addColorStop(0, 'rgba(255,255,255,' + T.sheen + ')'); sheen.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = sheen; x.fillRect(IN, IN, CW, CH * 0.5); x.restore(); }
      if (TL) TL.under(x, app, T, BOX, T.layout === 'big' ? IN + CH * 0.40 : 108);
      { const rc = T.rimApp ? [tint, tint, tint] : T.rim, rim = x.createLinearGradient(0, IN, 0, IN + CH); rim.addColorStop(0, rc[0]); rim.addColorStop(0.5, rc[1]); rim.addColorStop(1, rc[2]);
        x.save(); if (T.glow) { x.shadowColor = tint; x.shadowBlur = T.glow; } rr(IN + 2, IN + 2, CW - 4, CH - 4, Math.max(2, RAD - 2)); x.lineWidth = T.rimW; x.strokeStyle = rim; x.stroke(); x.restore(); }
      if (TL) TL.over(x, T, BOX);
      if (T.layout === 'big') { // the sign leads, large; the name follows, one size and one weight for every tile
        const key = VRE.icons ? VRE.icons.keyOf(app) : '', cy = IN + CH * 0.40;
        if (T.badge && VRE.badge) VRE.badge.draw(x, app, 300, cy, 160, T.badge); /* (2.62.0: the sign in layers, with a halo and its own shadow: 26-badge.js) */ else if (!key || !VRE.icons.draw(x, key, 300, cy, T.iconSize || 1.4, T.icon(app), T.iconW)) { x.fillStyle = T.glyph; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = (/[\u0000-\u00ff]/.test(app.icon[0]) ? '700 120px ' : '120px ') + 'system-ui, sans-serif'; x.fillText(app.icon, 300, cy + 6); } // (an app with no drawing of ours keeps its own sign)
        const FACE2 = VRE.type ? VRE.type.stack : 'system-ui, sans-serif', AW2 = CW - 44, nm = T.short ? T.short(app.name) : app.name;
        x.font = T.nameWeight + ' ' + T.nameSize + 'px ' + FACE2;
        const wd2 = x.measureText(nm).width, px2 = wd2 > AW2 ? Math.max(44, Math.floor((T.nameSize * AW2) / wd2)) : T.nameSize; // (only a name too long even when shortened is set smaller)
        c.fit = px2; c.icon = key; c.label = nm; c.face = T.nameWeight + ' ' + FACE2; x.font = T.nameWeight + ' ' + px2 + 'px ' + FACE2; if (VRE.type) VRE.type.track(x, -0.01);
        x.fillStyle = T.text; x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = T.textShadow; x.shadowBlur = 6; x.shadowOffsetY = 2;
        x.fillText(nm, 300, IN + CH * 0.81); x.shadowColor = 'transparent'; if (VRE.type) VRE.type.track(x, 0);
        return VRE.sharp(new THREE.CanvasTexture(c));
      }
      if (T.badge && VRE.badge) VRE.badge.draw(x, app, 300 + (T.nameShift || 0), 108, T.badge.size || 156, T.badge); /* (2.62.0: the sign as a badge in layers, standing off the tile: 26-badge.js) */
      else {
        x.fillStyle = T.disc(app); x.beginPath(); x.arc(300, 116, 72, 0, 7); x.fill();
        if (T.discHi) { const hi = x.createRadialGradient(276, 88, 6, 300, 116, 72); hi.addColorStop(0, 'rgba(255,255,255,' + T.discHi + ')'); hi.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = hi; x.fill(); }
        if (T.discRing || T.discApp) { x.save(); if (T.discApp && T.glow) { x.shadowColor = tint; x.shadowBlur = T.glow * 0.7; } x.lineWidth = T.discApp || 3; x.strokeStyle = T.discApp ? tint : T.discRing; x.stroke(); x.restore(); }
        x.fillStyle = T.glyph; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.font = (/[\u0000-ÿ]/.test(app.icon[0]) ? '700 84px ' : '84px ') + 'system-ui, sans-serif'; x.fillText(app.icon, 300, 122);
      }
      x.fillStyle = T.text; x.textAlign = 'center'; x.textBaseline = 'middle';
      /* the name, in a size that fits: never squeezed sideways (a long single word is set smaller, down to 60) */
      const FACE = VRE.type ? VRE.type.stack : 'system-ui, sans-serif', AW = CW - 56 - (T.nameShift || 0) * 2, NX = 300 + (T.nameShift || 0) /* (2.70.0: a page with a margin writes its name to the right of it) */, WT = VRE.type && VRE.type.hand && VRE.type.hand.on ? '400 ' : '600 '; /* (2.68.0: the hand face's one weight) */ /* (names in semibold: the heaviest weight filled in and ran together through the lenses) */
      x.font = WT + '84px ' + FACE;
      const words = app.name.split(' '); let l1 = '', l2 = '';
      words.forEach((wd) => { if (!l2 && x.measureText((l1 + ' ' + wd).trim()).width < AW) l1 = (l1 + ' ' + wd).trim(); else l2 = (l2 + ' ' + wd).trim(); });
      const widest = Math.max(x.measureText(l1).width, x.measureText(l2).width), px = Math.max(60, Math.min(84, Math.floor((84 * AW) / Math.max(1, widest))));
      c.fit = px; c.face = WT + FACE; x.font = WT + px + 'px ' + FACE;
      x.shadowColor = T.textShadow; x.shadowBlur = 8; x.shadowOffsetY = 2;
      x.fillText(l1, NX, l2 ? 252 : 292, AW + 30); if (l2) x.fillText(l2, NX, 252 + px * 1.06, AW + 30);
      x.shadowColor = 'transparent';
      return VRE.sharp(new THREE.CanvasTexture(c));
    };
    // what you are aiming at wears an outline (after Google's guidance for glasses: an outline says "this one" more
    // plainly than a change of size, and the name on the tile does not move). One picture, shared by every tile.
    let rimTex = null;
    const outlineTex = () => {
      if (rimTex) return rimTex;
      const c = document.createElement('canvas'); c.width = 600; c.height = 420;
      const x = c.getContext('2d'), IN = VRE.style.tile.inset || 16, CW = 600 - IN * 2, CH = 420 - IN * 2 - 6, RAD = VRE.style.tile.rad, OL = VRE.style.tile.outline;
      x.beginPath(); x.moveTo(IN + RAD, IN); x.arcTo(IN + CW, IN, IN + CW, IN + CH, RAD); x.arcTo(IN + CW, IN + CH, IN, IN + CH, RAD); x.arcTo(IN, IN + CH, IN, IN, RAD); x.arcTo(IN, IN, IN + CW, IN, RAD); x.closePath();
      x.shadowColor = OL[1]; x.shadowBlur = 12; x.lineWidth = 9; x.strokeStyle = OL[0]; x.stroke();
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
    // Groups (2.43.0; the design pass, after Mueller-Brockmann's grids and the Gestalt rule that like things sit
    // together): o.groups = [{ id, label }, ...] sets the tiles out group by group, each under its own small heading,
    // each group's tiles in a row of their own (wrapping at o.groupRow, four to begin with). A tile's group is the one
    // its app names, or by its kind: a page goes with the first group, a window with the second. Tiles are moved about
    // within their own group. With no groups given, the tiles fill one grid as before.
    const GROUPS = Array.isArray(o.groups) && o.groups.length ? o.groups : null, G_ROW = o.groupRow || 4, HEAD = (o.headDeg || 3.6) * D;
    const groupOf = (app) => { if (!GROUPS) return 0; const k = GROUPS.findIndex((gr) => gr.id === app.group); return k >= 0 ? k : Math.min(GROUPS.length - 1, app.kind === 'page' ? 0 : 1); };
    if (GROUPS) o.apps = o.apps.map((a, k) => [a, k]).sort((p, q) => groupOf(p[0]) - groupOf(q[0]) || p[1] - q[1]).map((p) => p[0]); // (group by group, each in the order it had)
    const SLOTS = [], HEADS = [];
    if (GROUPS) {
      const counts = GROUPS.map((gr, k) => o.apps.filter((a) => groupOf(a) === k).length), rowsOf = (n) => Math.ceil(n / G_ROW);
      const total = counts.reduce((t, n) => t + (n ? HEAD + rowsOf(n) * ROW : 0), 0);
      let at = TOP + total / 2; // (the whole block is centred where the plain grid was)
      counts.forEach((n, k) => {
        if (!n) return;
        HEADS.push({ k, label: GROUPS[k].label, pitch: at - HEAD / 2 }); at -= HEAD;
        for (let r = 0; r < rowsOf(n); r++) { const inRow = Math.min(G_ROW, n - r * G_ROW); for (let c = 0; c < inRow; c++) SLOTS.push({ yaw: (c - (inRow - 1) / 2) * STEP, pitch: at - ROW / 2, g: k }); at -= ROW; }
      });
    }
    const rows = Math.ceil(o.apps.length / PER_ROW);
    const slot = (i) => { // where the i-th place on the grid is
      if (GROUPS) return SLOTS[i];
      const r = Math.floor(i / PER_ROW), inRow = Math.min(PER_ROW, o.apps.length - r * PER_ROW), k = i - r * PER_ROW;
      return { yaw: (k - (inRow - 1) / 2) * STEP, pitch: TOP - r * ROW + ((rows - 1) * ROW) / 2 };
    };
    const put = (ic, yaw, pitch) => { ic.yaw = yaw; ic.pitch = pitch; ic.holder.position.set(Math.sin(yaw) * Math.cos(pitch) * R, Math.sin(pitch) * R, -Math.cos(yaw) * Math.cos(pitch) * R); ic.holder.lookAt(0, 0, 0); ic.holder.updateMatrixWorld(true); };
    const api = { moves: 0, locked: false };
    const openOne = (app) => { if (o.onOpen) o.onOpen(app); if (app.kind === 'page') { if (o.onPage) o.onPage(VRE.fromHome(app.url), app); else location.assign(VRE.fromHome(app.url)); } else if (o.onWindow) o.onWindow(app); }; /* (onOpen: told of every app opened, whichever kind: for "Continue") */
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
        select() { openOne(app); },
      } });
      label.material.opacity = 0.8;
      if (TILE) m.material.color.setScalar(0.92);
      const ic = { app, mesh: m, rim: rimM, holder, target: t, yaw, pitch, slot: i };
      icons.push(ic);
      if (MOVE) {
        let y0 = 0, p0 = 0;
        t.on.dragStart = () => { if (api.locked) return; y0 = ic.yaw; p0 = ic.pitch; m.renderOrder = 27; holder.scale.setScalar(1.12); }; // lifted a little, and drawn over the others
        t.on.drag = (d) => !api.locked && put(ic, y0 + d.dyaw, Math.max(-55 * D, Math.min(55 * D, p0 + d.dpitch)));
        t.on.dragEnd = () => {
          if (api.locked) return;
          m.renderOrder = 25; holder.scale.setScalar(1);
          // the nearest place on the grid; whoever is there swaps with this one
          let best = ic.slot, bd = Infinity;
          for (let j = 0; j < icons.length; j++) { const q = slot(j); if (GROUPS && q.g !== slot(ic.slot).g) continue; /* (a tile stays in its own group) */ const dd = Math.hypot((q.yaw - ic.yaw) * Math.cos(ic.pitch), q.pitch - ic.pitch); if (dd < bd) { bd = dd; best = j; } }
          const other = icons.find((x) => x.slot === best);
          if (other && other !== ic) { other.slot = ic.slot; const q = slot(other.slot); put(other, q.yaw, q.pitch); api.moves++; }
          ic.slot = best;
          const q = slot(best); put(ic, q.yaw, q.pitch);
          store.set(orderKey, icons.slice().sort((a, b) => a.slot - b.slot).map((x) => x.app.name));
          if (o.onMoved) o.onMoved(ic, other && other !== ic ? other : null);
        };
      }
    });
    // each group's heading: small, quiet words above its row
    const headDraw = (m, label) => { const u = m.userData, x = u.x; x.clearRect(0, 0, u.c.width, u.c.height); x.font = VRE.type ? VRE.type.font(600, 62) : '600 62px system-ui, sans-serif'; if (VRE.type) VRE.type.track(x, 0.12); /* (62 of the sign's 90: letters 2.3 degrees tall, the least that reads through the lenses) */ x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = (VRE.style.tile.head || VRE.style.win.ink); x.shadowColor = 'rgba(0,0,0,0.6)'; x.shadowBlur = 6; x.fillText(label.toUpperCase(), u.c.width / 2, u.c.height / 2 + 2); x.shadowColor = 'transparent'; if (VRE.type) VRE.type.track(x, 0); u.tex.needsUpdate = true; u.last = label; }; // (small capitals, spaced out, in the style's own ink: gold is kept for the tile aimed at)
    const heads = HEADS.map((h) => { const m = VRE.textPlane(VRE.sizeAt(22.67, R), VRE.sizeAt(3.4, R), 600, 90); headDraw(m, h.label); m.material.opacity = 0.7; m.renderOrder = 24;
      m.position.set(0, Math.sin(h.pitch) * R, -Math.cos(h.pitch) * R); m.lookAt(0, 0, 0); g.add(m); return { label: h.label, pitch: h.pitch, mesh: m, k: h.k }; });
    Object.assign(api, { heads, groups: GROUPS ? GROUPS.map((gr) => gr.id) : null, groupOf: (app) => (GROUPS ? GROUPS[groupOf(app)].id : '') });
    Object.assign(api, { setLift(v) { icons.forEach((ic) => { if (ic.target.on.hover) ic.target.on.hover(false); }); LIFT = v || 0; return LIFT; }, get lift() { return LIFT; } });
    // the style was changed: every tile's picture is drawn again in it, and the outline with them
    api.restyle = () => { const old = rimTex; rimTex = null; icons.forEach((ic) => { if (!TILE) { const lb = ic.holder.children.find((ch) => ch.userData && ch.userData.c); if (lb) { lb.userData.last = ''; VRE.drawText(lb, [ic.app.name], { bg: false }); } return; } /* (a round icon's name is a sign beneath it: written again, in the lettering now in use) */ const was = ic.mesh.material.map; ic.mesh.material.map = card(ic.app); ic.mesh.material.needsUpdate = true; if (was) was.dispose(); if (ic.rim) { ic.rim.material.map = outlineTex(); ic.rim.material.needsUpdate = true; } }); if (old) old.dispose(); heads.forEach((h) => headDraw(h.mesh, h.label)); };
    api.kit = { head: headDraw, put, card, outline: outlineTex, TW, TH, STEP, ROW, TH_DEG: 10.5 * D, pointer: o.pointer, open: openOne }; /* (what another way of setting the tiles out needs: see 17-wall.js) */
    Object.assign(api, { group: g, icons, R, slot, show(on) { g.visible = on; }, order: () => icons.slice().sort((a, b) => a.slot - b.slot).map((x) => x.app.name) });
    Object.defineProperty(api, 'shown', { get: () => g.visible });
    return api;
  };

