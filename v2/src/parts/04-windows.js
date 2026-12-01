  // ---------- floating windows ----------
  // A window is a flat panel of frosted glass about a metre and a half away, drawn from a canvas. Under it is a bar:
  // pinch the bar and move your hand (or turn your head), and the window goes with it, keeping its distance and turning to face you.
  // Beside the bar, a dot closes it and a corner makes it larger or smaller. Windows stay where they are put while your
  // head turns; they are never fixed to your head. (They cannot stay behind as you walk: the phone cannot tell.)
  // At most four are open; opening a fifth closes the one used longest ago. Where each was left is remembered.
  // const wins = VRE.windows({ scene, camera, pointer, sound, key: 'myLayout' });
  //   const w = wins.open({ id, title, w, h, draw(ctx, W, H, win), spots: [{ id, x, y, w, h, label, select(win), slide(frac, win) }] })
  //   w.redraw()  w.close()   wins.list   wins.layout()
  //   wins.onDrop = (w) => {}   wins.onOpen = (w) => {}   told when a window is let go by its bar, and when one opens (the second screen uses both)
  VRE.windows = function (o) {
    const R = o.R || 1.5, MAX = o.max || 4, key = o.key || 'vrWindows', scene = o.scene, camera = o.camera, pointer = o.pointer; let NEAR = o.near || R; /* (near: the distance windows float at. They are drawn for R; nearer, they are made smaller in step, so they fill the same angle and only their depth changes) */
    const list = [], saved = store.get(key, {});
    const INK = '#e9eef5', GOLD = '#ffd88a', F = (w, px) => (VRE.type ? VRE.type.font(w, px) : w + ' ' + px + 'px system-ui, sans-serif'); // (the lettering comes from VRE.type: one face, two weights)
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
      const T = VRE.style.win; // (the colours, corners and rim come from the style in use: see VRE.styles)
      rr(x, 3, 3, W - 6, H - 6, T.rad);
      const g = x.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, T.body[0]); g.addColorStop(1, T.body[1]); // dark enough that light words stand clear of whatever is behind
      x.fillStyle = g; x.fill();
      x.save(); x.clip(); if (T.sheen) { const sheen = x.createLinearGradient(0, 0, 0, Math.min(H * 0.4, 260)); sheen.addColorStop(0, 'rgba(255,255,255,' + T.sheen + ')'); sheen.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = sheen; x.fillRect(0, 0, W, Math.min(H * 0.4, 260)); } x.restore();
      const rim = x.createLinearGradient(0, 0, 0, H); rim.addColorStop(0, T.rim[0]); rim.addColorStop(0.4, T.rim[1]); rim.addColorStop(1, T.rim[2]);
      rr(x, 4, 4, W - 8, H - 8, Math.max(2, T.rad - 1)); x.lineWidth = 3; x.strokeStyle = rim; x.stroke();
      x.fillStyle = T.ink; x.font = F(600, 54); x.textAlign = 'left'; x.textBaseline = 'middle';
      x.fillText(w.title, 34, 44);
      x.fillStyle = T.rule; x.fillRect(28, 76, W - 56, 2);
      x.save(); x.translate(0, 84);
      if (w.spec.draw) w.spec.draw(x, W, H - 84, w);
      (w.spec.spots || []).forEach((sp) => { // the parts of the window that can be picked
        if (sp.hide && sp.hide(w)) return; /* (2.78.0: a part put away for now, as the buttons of a menu that is not the one open: not drawn, and not picked) */
        const hot = w.hot === sp;
        rr(x, sp.x, sp.y, sp.w, sp.h, Math.min(30, T.rad, sp.h / 2));
        x.fillStyle = hot ? T.hot[0] : T.spot[0]; x.fill();
        x.lineWidth = hot ? 4 : 2; x.strokeStyle = hot ? T.hot[1] : T.spot[1]; x.stroke();
        if (sp.slide) { // a slider: a track with a knob at its value
          const v = Math.max(0, Math.min(1, sp.value ? sp.value(w) : 0));
          x.fillStyle = 'rgba(127,200,255,0.55)'; rr(x, sp.x + 6, sp.y + sp.h / 2 - 5, (sp.w - 12) * v, 10, 5); x.fill();
          x.fillStyle = T.ink; x.beginPath(); x.arc(sp.x + 6 + (sp.w - 12) * v, sp.y + sp.h / 2, Math.min(18, sp.h / 2 - 4), 0, 7); x.fill();
        }
        if (sp.paint) sp.paint(x, sp, hot, w); // (a part that draws itself: a picture card, say)
        if (sp.toggle) { // a switch (2.43.0; Norman: show the state, do not spell it): its name on the left, and on the right a track with a knob, lit and to the right when on
          const on = !!sp.toggle(w), tw = 96, th = 52, tx = sp.x + sp.w - tw - 22, ty = sp.y + (sp.h - th) / 2;
          rr(x, tx, ty, tw, th, th / 2); x.fillStyle = on ? T.hot[1] : 'rgba(255,255,255,0.14)'; x.fill(); x.lineWidth = 2; x.strokeStyle = on ? T.hot[1] : T.spot[1]; x.stroke();
          x.fillStyle = on ? '#10141f' : T.ink; x.beginPath(); x.arc(on ? tx + tw - th / 2 : tx + th / 2, ty + th / 2, th / 2 - 7, 0, 7); x.fill();
          x.fillStyle = T.ink; x.textAlign = 'left'; x.textBaseline = 'middle'; x.font = F(500, 52); const room = sp.w - tw - 62, nw = x.measureText(sp.name || '').width; if (nw > room) x.font = F(500, Math.max(40, Math.floor((52 * room) / nw))); /* (a name too long is set smaller, never squeezed sideways) */ x.fillText(sp.name || '', sp.x + 24, sp.y + sp.h / 2 + 2);
        }
        if (sp.label && !sp.toggle) { x.fillStyle = T.ink; x.font = F(600, 52); x.textAlign = 'center'; x.textBaseline = 'middle'; const words = typeof sp.label === 'function' ? sp.label(w) : sp.label, room = sp.w - 22, wide = sp.slide ? 0 : x.measureText(words).width; if (wide > room) x.font = F(600, Math.max(42, Math.floor((52 * room) / wide))); /* (2.78.0: words too long for their button are set smaller, never run over its edge) */ x.fillText(words, sp.x + sp.w / 2, sp.y + sp.h / 2 + (sp.slide ? -sp.h / 2 - 34 : 3)); }
      });
      x.restore();
      w.tex.needsUpdate = true;
    }
    function spotAt(w, hit) { // the part of the window under the ring, from where the ring is on the panel
      if (!hit) return null;
      const px = (hit.x / w.w + 0.5) * w.c.width, py = (0.5 - hit.y / w.h) * w.c.height - 84;
      return (w.spec.spots || []).find((sp) => !(sp.hide && sp.hide(w)) && px >= sp.x && px <= sp.x + sp.w && py >= sp.y && py <= sp.y + sp.h) || null;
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
      if (w.spec.onGone) { try { w.spec.onGone(w); } catch (e) {} } /* (2.52.0: called however the window went, closed by its dot or cleared away with the rest (closeAll is quiet and skips onClose): for what a window put in the room and must take out again) */
      if (!quiet && w.spec.onClose) w.spec.onClose(w);
    }
    const api = {
      list, R, MAX, place, save,
      restyle() { list.forEach(paint); }, // (the style was changed: every open window is painted again in it)
      get NEAR() { return NEAR; },
      near(n) { NEAR = n || R; list.forEach(place); return NEAR; }, /* (move every window to this distance, now and from here on; nothing: back to R) */
      // Words in a window, at a size that can be read through the lenses (60 pixels: 2.3 degrees at this distance),
      // wrapped to the window's width. Give it the lines or paragraphs; it gives back where the words ended.
      text(x, W, lines, opt) {
        const px = (opt && opt.px) || 60, left = (opt && opt.x) || 34, width = (opt && opt.w) || W - left - 34;
        let y = (opt && opt.y) || 12;
        x.fillStyle = (opt && opt.color) || VRE.style.win.ink; x.textAlign = 'left'; x.textBaseline = 'top'; x.font = F(500, px);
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
        // The three handles under a window, made larger and made to say what they are (2.40.0; the owner, 29 Nov 2026:
        // "I haven't figured how to use the pinch controls to manipulate the windows"). Rest the ring on one and a line
        // of words appears beneath: what it is for and what to do. The cross closes; the long bar moves; the corner sizes.
        const tip = VRE.textPlane(1.0, 0.225, 800, 180); tip.position.set(0, -hh / 2 - 0.27, 0); /* (two lines: what it is, in large letters, and what to do) */ tip.renderOrder = 31; tip.visible = false;
        const lit = (m, words) => (on) => { m.material.opacity = on ? 1 : 0.8; m.scale.setScalar(on ? 1.12 : 1); if (on) VRE.drawText(tip, words); tip.visible = on; w.tip = on ? words.join(': ') : ''; };
        const bar = glyph([0.46, 0.1], (x) => { x.fillStyle = 'rgba(9,14,27,0.85)'; rr(x, 2, 30, 124, 68, 34); x.fill(); x.strokeStyle = INK; x.lineWidth = 5; x.stroke(); x.fillStyle = INK; rr(x, 26, 56, 76, 16, 8); x.fill(); });
        bar.position.set(0, -hh / 2 - 0.08, 0);
        const dotM = glyph([0.1, 0.1], (x) => { x.fillStyle = INK; x.beginPath(); x.arc(64, 64, 52, 0, 7); x.fill(); x.strokeStyle = '#070b14'; x.lineWidth = 12; x.lineCap = 'round'; x.beginPath(); x.moveTo(42, 42); x.lineTo(86, 86); x.moveTo(86, 42); x.lineTo(42, 86); x.stroke(); });
        dotM.position.set(-0.33, -hh / 2 - 0.08, 0);
        const corner = glyph([0.12, 0.12], (x) => { x.fillStyle = 'rgba(9,14,27,0.85)'; x.beginPath(); x.arc(64, 64, 58, 0, 7); x.fill(); x.strokeStyle = INK; x.lineWidth = 5; x.stroke(); x.lineWidth = 12; x.lineCap = 'round'; x.beginPath(); x.moveTo(40, 40); x.lineTo(88, 88); x.moveTo(88, 60); x.lineTo(88, 88); x.lineTo(60, 88); x.moveTo(40, 68); x.lineTo(40, 40); x.lineTo(68, 40); x.stroke(); });
        corner.position.set(ww / 2 + 0.01, -hh / 2 - 0.02, 0);
        g.add(tip);
        g.add(bar, dotM, corner);
        let y0 = 0, p0 = 0, s0 = 1;
        // the patches that can be picked are larger than what is drawn, so each covers 3 degrees or more
        w.targets.push(pointer.add({ object: bar, hw: 0.23, hh: 0.055, kind: 'bar', pri: 2, win: w, on: {
          hover: lit(bar, ['Move', 'pinch, move your hand, let go']), dragStart() { y0 = w.yaw; p0 = w.pitch; w.used = performance.now(); },
          drag(d) { w.yaw = y0 + d.dyaw; w.pitch = Math.max(-50 * D, Math.min(50 * D, p0 + d.dpitch)); place(w); }, dragEnd() { if (api.onDrop) api.onDrop(w); save(); } } })); /* (onDrop, 2.56.0: the second screen takes a window let go on it) */
        w.targets.push(pointer.add({ object: dotM, hw: 0.06, round: true, kind: 'close', pri: 2, win: w, on: { hover: lit(dotM, ['Close', 'pinch']), select() { close(w); } } }));
        w.targets.push(pointer.add({ object: corner, hw: 0.065, hh: 0.065, kind: 'size', pri: 2, win: w, on: {
          hover: lit(corner, ['Size', 'pinch; right or down to grow']), dragStart() { s0 = w.s; }, drag(d) { w.s = Math.max(0.6, Math.min(1.8, s0 * Math.exp((d.dyaw - d.dpitch) * 1.6))); place(w); }, dragEnd: save } }));
        w.targets.push(pointer.add({ object: panel, hw: ww / 2, hh: hh / 2, kind: 'panel', win: w, dwell: true, on: {
          zone(hit) { const sp = spotAt(w, hit); return sp ? 's' + (w.spec.spots || []).indexOf(sp) : ''; }, /* (each switch or button is its own place to rest the ring on) */
          hover(on) { if (!on && w.hot) { w.hot = null; paint(w); } },
          move(hit) { const sp = spotAt(w, hit); if (sp !== w.hot) { w.hot = sp; paint(w); } },
          select(hit) { const sp = spotAt(w, hit); w.used = performance.now(); if (!sp) return; if (sp.slide) sp.slide(frac(w, sp, hit), w); else if (sp.select) sp.select(w); paint(w); },
        } }));
        list.push(w);
        if (api.onOpen) api.onOpen(w); /* (2.56.0: the second screen, when it is up, gives a new window a place on it) */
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

