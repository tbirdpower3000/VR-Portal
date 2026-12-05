  // ---------- wall: the home's tiles as a wall of panels ----------
  // A second way of setting out the home's tiles, beside the groups in rows (06-home.js): a wide wall curving round
  // you at eye level, in three panels, each a slab of glass with its heading, and a bar beneath:
  //   CONTINUE   the thing you last opened, ready to open again, with the time and the date beneath it
  //   GAMES      the games, two across and two down
  //   TOOLS      the tools, likewise
  //   the bar    the home's own (surroundings, straight ahead, second screen, settings: four since 2.56.0), side by side under the middle
  // The rows stand either side of level, so the ring begins in the gap between them, on nothing.
  // The same tiles are used: the wall only moves them, makes them a little smaller, and adds the slabs, the headings,
  // the Continue tile and the clock. Switching it off puts every tile back where the rows had it.
  //   const wall = VRE.wall(home, { recent: 'Paint' });   wall.set(true | false);   wall.setRecent(name);   wall.on
  VRE.wall = function (home, o) {
    o = o || {};
    const K = home.kit, R = home.R, S = 0.9, STEP = K.STEP * S, ROW = K.ROW * S, GAP = 2.5 * D, TOP = (o.pitch != null ? o.pitch : 0) * D;
    const at = (yaw, pitch, r) => new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch) * r, Math.sin(pitch) * r, -Math.cos(yaw) * Math.cos(pitch) * r);
    // the columns, the whole wall centred on straight ahead: Continue | Games Games | Tools Tools; and the bar's three under the middle
    const LEFT = -(5 * STEP + 2 * GAP) / 2, C = { cont: LEFT + STEP / 2 };
    C.games = [C.cont + STEP + GAP, C.cont + 2 * STEP + GAP]; C.tools = [C.games[1] + STEP + GAP, C.games[1] + 2 * STEP + GAP]; const NB = Math.max(4, home.icons.filter((ic) => home.groupOf(ic.app) === 'home').length); C.bar = []; for (let i = 0; i < NB; i++) C.bar.push((i - (NB - 1) / 2) * STEP); /* (2.56.0: four, the Second screen among them; 2.98.0: as many as the home's own, five with the Webcam; centred) */
    // rows: two, or three when a panel has a fifth or sixth tile (then the wall is taller, and still centred on level)
    const most = Math.max.apply(null, ['games', 'tools'].map((g) => home.icons.filter((ic) => home.groupOf(ic.app) === g).length)), NR = Math.min(4, Math.max(2, Math.ceil(most / 2))); /* (2.73.0: as many rows as the fuller panel needs, two across: four for seven games) */
    const TOPW = TOP + (NR % 2 ? ROW / 2 : 0); /* (an odd number of rows is set half a row higher, so that level falls in a gap between rows and the ring begins on nothing) */
    const rowsY = Array.from({ length: NR }, (_, r) => TOPW + ((NR - 1) / 2 - r) * ROW), HEAD_Y = rowsY[0] + ROW / 2 + 2.6 * D, BAR_Y = rowsY[NR - 1] - ROW / 2 - 5.2 * D - ROW / 2;
    const W = { on: false, extras: new THREE.Group(), recent: null, places: [], moved: 0 };
    W.extras.visible = false; home.group.add(W.extras);
    // where each tile goes on the wall: by its group, in the order the rows had; a fifth game or tool has no place and is left out of sight
    const place = () => {
      const seen = { games: 0, tools: 0, home: 0 }, order = home.icons.slice().sort((a, b) => a.slot - b.slot);
      W.places = order.map((ic) => {
        const g = home.groupOf(ic.app), n = seen[g]++;
        if (g === 'home') return n < C.bar.length ? { ic, yaw: C.bar[n], pitch: BAR_Y, s: S } : { ic, hide: true };
        if (!C[g] || n >= NR * 2) return { ic, hide: true };
        return { ic, yaw: C[g][n % 2], pitch: rowsY[Math.floor(n / 2)], s: S };
      });
    };
    // a slab of glass behind a panel, and its heading
    const slab = (yaw0, yaw1, label, bar) => {
      const wide = yaw1 - yaw0 + STEP + 1.4 * D, tall = bar ? ROW + 1.6 * D : ROW * NR + 7.4 * D, mid = (yaw0 + yaw1) / 2, cy = bar ? BAR_Y : (rowsY[0] + rowsY[NR - 1]) / 2 + 1.6 * D;
      const c = document.createElement('canvas'); c.width = Math.round(120 * wide / D / 10); c.height = Math.round(120 * tall / D / 10);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * (R + 0.06) * Math.tan(wide / 2), 2 * (R + 0.06) * Math.tan(tall / 2)), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, depthWrite: false }));
      m.position.copy(at(mid, cy, R + 0.06)); m.lookAt(0, 0, 0); m.renderOrder = 23; m.userData = { c, label, kind: 'slab' };
      const h = VRE.textPlane(VRE.sizeAt(wide / D, R), VRE.sizeAt(3.2, R), Math.round(190 * wide / D / 10), 90);
      h.position.copy(at(mid, HEAD_Y, R)); h.lookAt(0, 0, 0); h.renderOrder = 24; h.material.opacity = 0.78; h.userData.label = label; h.userData.kind = 'head';
      W.extras.add(m, h); return { m, h };
    };
    const paintSlab = (m) => { const c = m.userData.c, x = c.getContext('2d'), T = VRE.style.win, w = c.width, h = c.height, r = 34;
      x.clearRect(0, 0, w, h); x.beginPath(); x.moveTo(r, 2); x.arcTo(w - 2, 2, w - 2, h - 2, r); x.arcTo(w - 2, h - 2, 2, h - 2, r); x.arcTo(2, h - 2, 2, 2, r); x.arcTo(2, 2, w - 2, 2, r); x.closePath();
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,0.10)'); g.addColorStop(0.5, 'rgba(255,255,255,0.045)'); g.addColorStop(1, 'rgba(255,255,255,0.03)'); x.fillStyle = 'rgba(8,12,22,0.34)'; x.fill(); x.fillStyle = g; x.fill();
      const rim = x.createLinearGradient(0, 0, 0, h); rim.addColorStop(0, T.rim[0]); rim.addColorStop(0.5, T.rim[1]); rim.addColorStop(1, T.rim[2]); x.lineWidth = 2; x.strokeStyle = rim; x.globalAlpha = 0.6; x.stroke(); x.globalAlpha = 1; m.material.map.needsUpdate = true; };
    const paintHead = (h) => { const u = h.userData, x = u.x; x.clearRect(0, 0, u.c.width, u.c.height); const F = (px) => (VRE.type ? VRE.type.font(600, px) : '600 ' + px + 'px system-ui, sans-serif'), words = u.label.toUpperCase(); if (VRE.type) VRE.type.track(x, 0.1); x.font = F(60); const ww = x.measureText(words).width, room = u.c.width - 44; if (ww > room) x.font = F(Math.max(42, Math.floor((60 * room) / ww))); /* (a heading too long for its panel is set smaller, never cut off) */ x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillStyle = VRE.style.win.ink; x.shadowColor = 'rgba(0,0,0,0.6)'; x.shadowBlur = 6; x.fillText(words, 22, u.c.height / 2 + 2); x.shadowColor = 'transparent'; if (VRE.type) VRE.type.track(x, 0); u.tex.needsUpdate = true; };
    const slabs = [slab(C.cont, C.cont, 'Continue'), slab(C.games[0], C.games[1], 'Games'), slab(C.tools[0], C.tools[1], 'Tools'), slab(C.bar[0], C.bar[C.bar.length - 1], '', true)];
    // the Continue tile: a tile of its own that shows, and opens, whatever was opened last
    const cont = { app: null, holder: new THREE.Group() };
    cont.mesh = new THREE.Mesh(new THREE.PlaneGeometry(K.TW, K.TH), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false })); cont.mesh.renderOrder = 25;
    cont.rim = new THREE.Mesh(new THREE.PlaneGeometry(K.TW, K.TH), new THREE.MeshBasicMaterial({ map: K.outline(), transparent: true, depthTest: false, depthWrite: false })); cont.rim.renderOrder = 26; cont.rim.visible = false;
    cont.holder.add(cont.mesh, cont.rim); cont.holder.position.copy(at(C.cont, rowsY[0], R)); cont.holder.lookAt(0, 0, 0); cont.holder.scale.setScalar(S); W.extras.add(cont.holder);
    cont.target = K.pointer.add({ object: cont.mesh, hw: K.TW / 2, hh: K.TH / 2, kind: 'icon', pri: 1, on: {
      hover(on) { cont.mesh.scale.setScalar(on ? 1.03 : 1); cont.rim.visible = on; cont.rim.scale.setScalar(on ? 1.03 : 1); cont.mesh.material.color.setScalar(on ? 1 : 0.92); },
      select() { if (cont.app) K.open(cont.app); } } });
    cont.mesh.material.color.setScalar(0.92);
    // the time and the date, beneath it: read once a minute, and only while the wall is up
    const clock = VRE.textPlane(K.TW * S, K.TH * S * 0.62, 510, 220); clock.position.copy(at(C.cont, rowsY[1] + 1.4 * D, R)); clock.lookAt(0, 0, 0); clock.renderOrder = 24; W.extras.add(clock);
    const paintClock = () => { const u = clock.userData, x = u.x, d = new Date(), F = (w, px) => (VRE.type ? VRE.type.font(w, px) : w + ' ' + px + 'px system-ui, sans-serif');
      const t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), day = d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
      if (u.last === t + day + VRE.styleName) return; u.last = t + day + VRE.styleName; W.clock = t + ' ' + day;
      x.clearRect(0, 0, u.c.width, u.c.height); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = VRE.style.win.ink; x.shadowColor = 'rgba(0,0,0,0.6)'; x.shadowBlur = 6;
      x.font = F(600, 104); x.fillText(t, u.c.width / 2, 78); x.globalAlpha = 0.74; x.font = F(500, 56); x.fillText(day, u.c.width / 2, 170); x.globalAlpha = 1; x.shadowColor = 'transparent'; u.tex.needsUpdate = true; };
    let timer = 0;
    W.setRecent = (name) => { const ic = home.icons.find((i) => i.app.name === name) || home.icons.find((i) => home.groupOf(i.app) === 'games') || home.icons[0]; if (!ic) return null; cont.app = ic.app; W.recent = ic.app.name; const was = cont.mesh.material.map; cont.mesh.material.map = K.card(ic.app); cont.mesh.material.needsUpdate = true; if (was) was.dispose(); return W.recent; };
    W.restyle = () => { slabs.forEach((s) => { paintSlab(s.m); paintHead(s.h); }); cont.rim.material.map = K.outline(); cont.rim.material.needsUpdate = true; if (cont.app) W.setRecent(cont.app.name); clock.userData.last = ''; paintClock(); };
    // up or down: the tiles are moved to the wall and made smaller, or put back in their rows as they were
    W.set = (on) => {
      on = !!on; W.on = on; W.extras.visible = on; cont.target.off = !on;
      home.heads.forEach((h) => { h.mesh.visible = !on; });
      home.locked = on; /* (tiles are not carried about while they are on the wall) */
      if (on) { place(); W.places.forEach((p) => { p.ic.holder.visible = !p.hide; if (!p.hide) { K.put(p.ic, p.yaw, p.pitch); p.ic.holder.scale.setScalar(p.s); p.ic.holder.updateMatrixWorld(true); } }); W.restyle(); clearInterval(timer); timer = setInterval(paintClock, 20000); }
      else { clearInterval(timer); home.icons.forEach((ic) => { const q = home.slot(ic.slot); ic.holder.visible = true; ic.holder.scale.setScalar(1); K.put(ic, q.yaw, q.pitch); }); }
      W.moved++; return W.on;
    };
    W.columns = C; W.rows = rowsY; W.barY = BAR_Y; W.rowsDown = NR; W.slabs = slabs; W.cont = cont; W.clockMesh = clock; W.scale = S;
    cont.target.off = true; W.setRecent(o.recent || '');
    return W;
  };
