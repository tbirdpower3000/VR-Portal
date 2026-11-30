  // ---------- a second screen: one wide panel beside the tiles, to put the windows on side by side ----------
  // (2.56.0; the owner: "can we make a tile that can work as a second screen for windows", meaning a second wall for the
  // home's own windows.) Until now a window opened in front of you and the tiles stepped aside for it, so in practice one
  // window was open at a time. The second screen is a wide, gently curved sheet of glass beside the tiles (to the right of
  // them, as a second monitor sits beside the first), with four places on it in two rows of two (the home keeps at most
  // four windows open). While it is up the tiles stay where they are: open a tile in front, and its window goes to a free
  // place on the screen; let a window go on it by its bar, and it goes to the nearest free place there; Gather here
  // brings every open window onto it. A window is sized to fit its place (never below the smallest a window can be).
  // Pinch its Gather here button and move the hand (or turn the head) to move the screen round you, its windows with it.
  // Taking the screen down leaves the windows where they are. Whether it is up, and where it was left, is kept on the phone.
  // It is a curved band, not a flat board, so every part of it is the same distance off and faces you; it is a little
  // farther off than the windows, so they sit in front of it; and it is drawn see-through, so it is drawn after the scene
  // behind (a solid thing is drawn over by the Sky, Waves and Hangar: the lesson of 2.54.0).
  //   const scr = VRE.secondScreen({ scene, pointer, wins, at: () => yaw })    at: where its middle goes up the first time
  //   scr.show(on)   scr.on   scr.gather()   scr.slots: [{ yaw, pitch }]   scr.slotOf(w) -> index or -1
  VRE.secondScreen = function (o) {
    const wins = o.wins, pointer = o.pointer, key = o.key || 'vrSecondScreen', WR = wins.R || 1.5;
    const R = WR + 0.15, SPAN = 104 * D, TOP = 20 * D, BOT = -44 * D, COLS = 2, ROWS = 2, GAP = 4 * D, BAR = 0.2;
    const SW = SPAN / COLS, SH = (TOP - BOT) / ROWS; // (each place: its share of the sheet; the gap is kept clear round a window)
    const turn = (a) => ((a + Math.PI * 3) % (Math.PI * 2)) - Math.PI, changed = () => { if (o.onChange) o.onChange(); }; /* (onChange: windows came onto it or left it: the home tidies its tiles) */
    const S = { on: false, yaw: 0, slots: [], gathered: 0, dropped: 0, opened: 0 };
    const g = new THREE.Group(); g.visible = false; o.scene.add(g);
    const yTop = R * Math.tan(TOP), yBot = R * Math.tan(BOT);
    const sheet = new THREE.Mesh(new THREE.CylinderGeometry(R, R, yTop - yBot, 48, 1, true, Math.PI - SPAN / 2, SPAN),
      new THREE.MeshBasicMaterial({ color: 0x0d1626, transparent: true, opacity: 0.34, side: THREE.BackSide, depthTest: false, depthWrite: false }));
    sheet.position.y = (yTop + yBot) / 2; sheet.renderOrder = 18; g.add(sheet);
    // each place marked by a faint outline, so the screen shows where a window will go
    const outline = (wA, hA) => {
      const c = document.createElement('canvas'); c.width = 512; c.height = Math.max(64, Math.round((512 * Math.tan(hA / 2)) / Math.tan(wA / 2)));
      const x = c.getContext('2d'); x.strokeStyle = 'rgba(233,238,245,0.34)'; x.lineWidth = 6; x.setLineDash([26, 18]);
      const r = 28, W = c.width - 8, H = c.height - 8; x.beginPath(); x.moveTo(4 + r, 4); x.arcTo(4 + W, 4, 4 + W, 4 + H, r); x.arcTo(4 + W, 4 + H, 4, 4 + H, r); x.arcTo(4, 4 + H, 4, 4, r); x.arcTo(4, 4, 4 + W, 4, r); x.closePath(); x.stroke();
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * (R - 0.02) * Math.tan(wA / 2), 2 * (R - 0.02) * Math.tan(hA / 2)), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, depthWrite: false }));
      m.renderOrder = 19; return m;
    };
    const marks = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const s = { dyaw: (c - (COLS - 1) / 2) * SW, pitch: TOP - SH * (r + 0.5), yaw: 0 };
      const m = outline(SW - GAP, SH - GAP), Rm = R - 0.02;
      m.position.set(Math.sin(s.dyaw) * Math.cos(s.pitch) * Rm, Math.sin(s.pitch) * Rm, -Math.cos(s.dyaw) * Math.cos(s.pitch) * Rm); m.lookAt(0, 0, 0); g.add(m); marks.push(m);
      S.slots.push(s);
    }
    // Gather here: a button above the middle of the screen
    const btn = VRE.textPlane(0.56, 0.13, 560, 130); const pB = TOP + 4.5 * D;
    btn.position.set(0, Math.sin(pB) * R, -Math.cos(pB) * R); btn.lookAt(0, 0, 0); btn.renderOrder = 32; g.add(btn);
    const drawBtn = (lit) => VRE.drawText(btn, [lit ? 'Pinch: gather. Move: carry' : 'Gather here']);
    drawBtn(false);
    let target = null;
    // how large a window may be to fit a place: as large as its place allows, never below 0.6 (a window's least) or above 1.8
    const fitScale = (w) => { const sw = (2 * WR * Math.tan((SW - GAP) / 2)) / w.w, sh = (2 * WR * Math.tan((SH - GAP) / 2)) / (w.h + BAR); return Math.max(0.6, Math.min(1.8, sw, sh)); };
    const near = (w, s) => Math.abs(turn(w.yaw - s.yaw)) < SW / 2 && Math.abs(w.pitch - s.pitch) < SH / 2;
    const api = {
      state: S, group: g, get on() { return S.on; }, get slots() { return S.slots; },
      // which place a window is in (its middle within the place), or -1
      slotOf(w) { return S.slots.findIndex((s) => near(w, s)); },
      // whether a direction is on the screen
      covers(yaw, pitch) { return S.on && Math.abs(turn(yaw - S.yaw)) < SPAN / 2 && pitch < TOP && pitch > BOT; },
      // put a window in a place: in the middle of it (a little high, as its bar hangs below), as large as the place allows
      fit(w, i) { const s = S.slots[i]; if (!s) return false; w.yaw = s.yaw; w.pitch = s.pitch + 1.5 * D; w.s = fitScale(w); return true; },
      // a free place: the first with no other window in it (nearest to a direction, when one is given)
      free(except, yaw, pitch) {
        const taken = (i) => wins.list.some((q) => q !== except && near(q, S.slots[i]));
        const idx = S.slots.map((s, i) => i).filter((i) => !taken(i));
        if (yaw == null) return idx.length ? idx[0] : -1;
        idx.sort((a, b) => Math.hypot(turn(S.slots[a].yaw - yaw), S.slots[a].pitch - pitch) - Math.hypot(turn(S.slots[b].yaw - yaw), S.slots[b].pitch - pitch));
        return idx.length ? idx[0] : -1;
      },
      // turn the screen to face a direction (its windows go with it when moved by its button)
      aim(yaw) { S.yaw = turn(yaw); g.rotation.y = -S.yaw; g.updateMatrixWorld(true); S.slots.forEach((s) => { s.yaw = turn(S.yaw + s.dyaw); }); return S.yaw; },
      show(on) {
        on = !!on; if (on === S.on) return S.on;
        S.on = on; g.visible = on; const kept = store.get(key, {}) || {}; store.set(key, { on, yaw: kept.yaw });
        if (on) {
          api.aim(typeof kept.yaw === 'number' ? kept.yaw * D : o.at ? o.at() : 0);
          let y0 = 0, held = [];
          target = pointer.add({ object: btn, hw: 0.28, hh: 0.065, kind: 'gather', pri: 2, on: { hover: drawBtn, select() { api.gather(); },
            dragStart() { y0 = S.yaw; held = wins.list.map((w) => [w, api.slotOf(w), turn(w.yaw - S.yaw)]).filter((h) => h[1] >= 0); },
            drag(d) { api.aim(y0 + d.dyaw); held.forEach((h) => { h[0].yaw = turn(S.yaw + h[2]); wins.place(h[0]); }); },
            dragEnd() { wins.save(); store.set(key, { on: S.on, yaw: +(S.yaw / D).toFixed(1) }); S.moved = (S.moved || 0) + 1; } } });
        } else if (target) { pointer.remove(target); target = null; }
        changed(); return S.on;
      },
      // every open window onto the screen, the one used last first, each in a place of its own
      gather() {
        if (!S.on) return 0;
        let n = 0; wins.list.slice().sort((a, b) => b.used - a.used).forEach((w, k) => { if (k < S.slots.length && api.fit(w, k)) { wins.place(w); n++; } });
        wins.save(); S.gathered++; changed(); return n;
      },
    };
    // a window let go on the screen goes to the nearest free place there (or the nearest place, when all are taken)
    wins.onDrop = (w) => { if (!api.covers(w.yaw, w.pitch)) return; let i = api.free(w, w.yaw, w.pitch); if (i < 0) i = S.slots.map((s, k) => k).sort((a, b) => Math.hypot(turn(S.slots[a].yaw - w.yaw), S.slots[a].pitch - w.pitch) - Math.hypot(turn(S.slots[b].yaw - w.yaw), S.slots[b].pitch - w.pitch))[0]; api.fit(w, i); wins.place(w); S.dropped++; changed(); };
    // a window that opens while the screen is up goes to a free place on it
    wins.onOpen = (w) => { if (!S.on) return; const i = api.free(w); if (i >= 0) { api.fit(w, i); S.opened++; } };
    return api;
  };
