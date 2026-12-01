  // ---------- flow: air (or water) past a model, in one slice, worked out as you watch ----------
  // (2.74.0; the owner: "add in flow simulations", then "air or water past my 3D models", then "build live slice".)
  // A flat cut is taken through the model in the 3D viewer, and that cut is stood in a small wind tunnel: the wind
  // comes from one side, parts round the shape, and leaves a wake. Lines of smoke are let in at the mouth of the
  // tunnel and carried along, so the flow can be seen; behind them the sheet is tinted by speed (blue slow, pale at
  // the wind's own speed, orange fast). It is worked out on the phone while you watch, a little at every picture.
  //
  // WHAT IT IS, AND IS NOT. It is a true calculation of a flowing fluid (the lattice Boltzmann method, nine
  // directions on a grid of 128 by 64 squares), not an animation. But it is one flat slice, so nothing flows round
  // the ends of the part; the grid is coarse; and the wind is slow and syrupy next to real air past a real part (a
  // Reynolds number of a hundred or so, where a hand-sized part in a breeze is in the tens of thousands). It shows
  // where a shape lets the flow by and where it holds it up. It gives no figure for drag or lift, and none is shown.
  //
  //   const fl = VRE.flow(viewer);          the 3D viewer (VRE.viewer) whose model is to be stood in the wind
  //   fl.set(true | false)                  the tunnel on or off. Off costs nothing: nothing is made or worked out.
  //   fl.cut('front' | 'top' | 'side')      which way the model is cut (no name: the next); the wind is along the cut
  //   fl.slide(k)                           where the cut is, through the model: 0 one face, 1 the other (no k: the next of seven)
  //   fl.wind(k)                            0 low, 1 middle, 2 high (no k: the next)
  //   fl.update(now)                        each picture, while the viewer is on
  //   fl.on, fl.axis, fl.pos, fl.speed, fl.info()   what it is doing: squares that are solid, steps a picture, the time they take
  // The slice is made from the model's own triangles (every one that crosses the cut gives a line; the lines are
  // filled), so it is the real shape at that depth, whatever the model. The whole of it is on the processor, with
  // one small picture sent to the graphics chip each time: it needs nothing a phone may lack.
  VRE.flow = function (viewer, o) {
    o = o || {};
    const W = 128, H = 64, N = W * H, TAU = 0.56, WINDS = [0.05, 0.08, 0.11], SLIDES = 7, BUDGET = 4.5; /* (the grid; how syrupy the fluid is; the three wind speeds, in squares a step; how many places the cut can be; and how many thousandths of a second a picture may spend on it) */
    const CX = [0, 1, 0, -1, 0, 1, -1, -1, 1], CY = [0, 0, 1, 0, -1, 1, 1, -1, -1], WT = [4 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 36, 1 / 36, 1 / 36, 1 / 36], OPP = [0, 3, 4, 1, 2, 7, 8, 5, 6];
    const F = { on: false, axis: 'front', pos: 3, speed: 1, steps: 0, ms: 0, resets: 0, solid: 0, tris: 0, made: 0, err: '' };
    let fa = null, fb = null, solid = null, ux = null, uy = null, dye = null, dye2 = null, pix = null, tex = null, sheet = null, stamp = '', nSteps = 2, phase = 0;
    const eqInto = (arr, o9, r, vx, vy) => { const sq = 1.5 * (vx * vx + vy * vy); for (let i = 0; i < 9; i++) { const cu = CX[i] * vx + CY[i] * vy; arr[o9 + i] = WT[i] * r * (1 + 3 * cu + 4.5 * cu * cu - sq); } };
    const still = () => { const U = WINDS[F.speed]; for (let k = 0; k < N; k++) { eqInto(fa, k * 9, 1, solid[k] ? 0 : U, 0); ux[k] = solid[k] ? 0 : U; uy[k] = 0; } dye.fill(0); };
    // ---- the cut through the model: every triangle that crosses it gives a line, and the lines are filled ----
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), M = new THREE.Matrix4(), INV = new THREE.Matrix4(), box = new THREE.Box3();
    const AX = { front: [0, 1, 2], top: [0, 2, 1], side: [2, 1, 0] }; /* (which of the model's measures run along the wind, across it, and through the cut) */
    const slice = () => {
      const inner = viewer.inner, ax = AX[F.axis], iu = ax[0], iv = ax[1], iw = ax[2];
      inner.updateMatrixWorld(true); INV.copy(inner.matrixWorld).invert();
      // the model's measures in its own units, from its triangles as they now stand (pulled apart or not; one part or all)
      const meshes = []; box.makeEmpty();
      (viewer.model ? viewer.model.parts.map((p) => viewer.groups[p.id]) : []).forEach((grp) => grp && grp.traverse((m) => { if (!m.isMesh || !m.geometry || !m.geometry.attributes.position || m === sheet) return; /* (2.78.0: the model's own parts only; the measures and the moving dots drawn on it are not part of its shape) */ let p = m, seen = true; while (p && p !== inner) { if (!p.visible) seen = false; p = p.parent; } if (!seen) return; M.multiplyMatrices(INV, m.matrixWorld); const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox.clone().applyMatrix4(M); box.union(b); meshes.push([m, M.clone()]); }));
      if (!meshes.length || box.isEmpty()) return false;
      const lo = box.min.toArray(), hi = box.max.toArray(), eu = hi[iu] - lo[iu], ev = hi[iv] - lo[iv], ew = hi[iw] - lo[iw];
      const cell = Math.max((eu * 2.6) / W, (ev * 1.7) / H, 1e-9), w0 = lo[iw] + ew * (0.04 + 0.92 * (F.pos / (SLIDES - 1))); /* (the tunnel is two and a half times as long as the model and not quite twice as high; the cut never lies exactly on a face) */
      const u0 = (lo[iu] + hi[iu]) / 2 - W * cell * 0.3, v0 = (lo[iv] + hi[iv]) / 2 - H * cell * 0.5; /* (the model stands three tenths of the way down the tunnel) */
      // lines: for each triangle crossing the cut, the two points where its edges cross it, and which way up the tunnel the line runs
      const segs = []; let tris = 0;
      const P = [A, B, C], d = [0, 0, 0], q = [0, 0, 0, 0];
      for (const [m, mat] of meshes) { const pos = m.geometry.attributes.position, idx = m.geometry.index, n = idx ? idx.count : pos.count; tris += n / 3; if (tris > 400000) { F.err = 'too fine a model for a live slice'; return false; }
        for (let t = 0; t < n; t += 3) { for (let k = 0; k < 3; k++) { P[k].fromBufferAttribute(pos, idx ? idx.getX(t + k) : t + k).applyMatrix4(mat); d[k] = P[k].getComponent(iw) - w0; }
          if ((d[0] > 0) === (d[1] > 0) && (d[1] > 0) === (d[2] > 0)) continue; let c = 0;
          for (let k = 0; k < 3 && c < 4; k++) { const a = P[k], b = P[(k + 1) % 3], da = d[k], db = d[(k + 1) % 3]; if ((da > 0) === (db > 0)) continue; const s = da / (da - db); q[c++] = (a.getComponent(iu) + (b.getComponent(iu) - a.getComponent(iu)) * s - u0) / cell; q[c++] = (a.getComponent(iv) + (b.getComponent(iv) - a.getComponent(iv)) * s - v0) / cell; }
          if (c === 4) segs.push(q[0], q[1], q[2], q[3]); } }
      // fill: along each row of squares, between one crossing and the next (first in, then out, and so on)
      solid.fill(0); const xs = []; let count = 0;
      for (let y = 1; y < H - 1; y++) { const yc = y + 0.5; xs.length = 0;
        for (let s = 0; s < segs.length; s += 4) { const y1 = segs[s + 1], y2 = segs[s + 3]; if ((y1 > yc) === (y2 > yc)) continue; xs.push(segs[s] + ((yc - y1) / (y2 - y1)) * (segs[s + 2] - segs[s])); }
        if (xs.length < 2) continue; xs.sort((p, r) => p - r);
        for (let k = 0; k + 1 < xs.length; k += 2) { const x1 = Math.max(2, Math.ceil(xs[k] - 0.5)), x2 = Math.min(W - 3, Math.floor(xs[k + 1] - 0.5)); for (let x = x1; x <= x2; x++) { solid[y * W + x] = 1; count++; } } }
      F.solid = count; F.tris = Math.round(tris); F.err = count ? '' : 'the cut misses the model here';
      // the sheet: where the tunnel is, in the model's own measures
      const e = M.elements; e.fill(0); const col = (c0, i, len) => { e[c0 * 4 + i] = len; };
      col(0, iu, W * cell); col(1, iv, H * cell); col(2, iw, 1); e[12 + iu] = u0 + (W * cell) / 2; e[12 + iv] = v0 + (H * cell) / 2; e[12 + iw] = w0; e[15] = 1;
      sheet.matrix.copy(M); sheet.matrixAutoUpdate = false; sheet.matrixWorldNeedsUpdate = true; F.made++;
      F.at = +(w0).toFixed(2); F.cell = cell;
      return true;
    };
    // ---- one step of the fluid: each square's share going each way relaxes towards balance, then moves on one square ----
    const step = () => {
      const U = WINDS[F.speed], om = 1 / TAU;
      for (let y = 0; y < H; y++) { const edge = y === 0 || y === H - 1; for (let x = 0; x < W; x++) { const k = y * W + x, o9 = k * 9;
        if (solid[k]) continue;
        const f0 = fa[o9], f1 = fa[o9 + 1], f2 = fa[o9 + 2], f3 = fa[o9 + 3], f4 = fa[o9 + 4], f5 = fa[o9 + 5], f6 = fa[o9 + 6], f7 = fa[o9 + 7], f8 = fa[o9 + 8];
        let r = f0 + f1 + f2 + f3 + f4 + f5 + f6 + f7 + f8, vx = (f1 - f3 + f5 - f6 - f7 + f8) / r, vy = (f2 - f4 + f5 + f6 - f7 - f8) / r;
        if (x === 0 || edge) { r = 1; vx = U; vy = 0; } /* (the mouth of the tunnel, and its top and bottom: the wind as it comes) */
        ux[k] = vx; uy[k] = vy;
        const sq = 1.5 * (vx * vx + vy * vy);
        for (let i = 0; i < 9; i++) { const cu = CX[i] * vx + CY[i] * vy, eq = WT[i] * r * (1 + 3 * cu + 4.5 * cu * cu - sq), was = x === 0 || edge ? eq : fa[o9 + i], post = was + om * (eq - was);
          const nx = x + CX[i], ny = y + CY[i]; if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue; const nk = ny * W + nx; if (solid[nk]) fb[o9 + OPP[i]] = post; else fb[nk * 9 + i] = post; } } }
      for (let y = 0; y < H; y++) { const o9 = (y * W + W - 1) * 9, p9 = (y * W + W - 2) * 9; for (let i = 0; i < 9; i++) fb[o9 + i] = fb[p9 + i]; } /* (out at the far end as it came) */
      const t = fa; fa = fb; fb = t;
    };
    // ---- the smoke: carried along by the flow, let in at the mouth in lines ----
    const smoke = (n) => {
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W; x++) { const k = y * W + x; if (solid[k]) { dye2[k] = 0; continue; }
        const sx = Math.max(0, Math.min(W - 1.001, x - ux[k] * n)), sy = Math.max(0, Math.min(H - 1.001, y - uy[k] * n)), x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0, a = y0 * W + x0;
        dye2[k] = (dye[a] * (1 - fx) + dye[a + 1] * fx) * (1 - fy) + (dye[a + W] * (1 - fx) + dye[a + W + 1] * fx) * fy; }
      for (let y = 0; y < H; y++) { dye2[y * W] = ((y + 2) % 6) < 2 ? 1 : 0; dye2[y * W + W - 1] = dye2[y * W + W - 2]; } /* (a line of smoke every sixth square up the mouth, two squares thick) */
      const t = dye; dye = dye2; dye2 = t;
    };
    const paint = () => { const U = WINDS[F.speed];
      for (let k = 0; k < N; k++) { const p = k * 4; if (solid[k]) { pix[p + 3] = 0; continue; }
        const s = Math.hypot(ux[k], uy[k]) / U, d = Math.min(1, dye[k]); let r, g, b;
        if (s < 1) { const t = s; r = 40 + 150 * t; g = 90 + 130 * t; b = 200 + 40 * t; } else { const t = Math.min(1, (s - 1) / 0.6); r = 190 + 65 * t; g = 220 - 80 * t; b = 240 - 190 * t; } /* (blue slow, pale at the wind's own speed, orange fast) */
        pix[p] = r + (255 - r) * d; pix[p + 1] = g + (255 - g) * d; pix[p + 2] = b + (255 - b) * d; pix[p + 3] = 95 + 125 * d; }
      tex.needsUpdate = true; };
    const make = () => { fa = new Float32Array(N * 9); fb = new Float32Array(N * 9); solid = new Uint8Array(N); ux = new Float32Array(N); uy = new Float32Array(N); dye = new Float32Array(N); dye2 = new Float32Array(N); pix = new Uint8Array(N * 4);
      tex = new THREE.DataTexture(pix, W, H, THREE.RGBAFormat); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
      sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false })); sheet.renderOrder = 5; sheet.frustumCulled = false; };
    const key = () => F.axis + '|' + F.pos + '|' + (viewer.name || '') + '|' + viewer.sel + '|' + (viewer.t || 0).toFixed(2) + '|' + (viewer.inner ? viewer.inner.scale.x.toFixed(6) : '');
    const SMALL = 0.6; /* (the model and its tunnel are shown at six tenths of the model's usual size while the wind is on, or the tunnel would fill the view) */
    const fresh = () => { if (!viewer.on || !viewer.inner) return false; if (sheet.parent !== viewer.inner) viewer.inner.add(sheet); if (viewer.root) viewer.root.scale.setScalar(SMALL); const ok = slice(); sheet.visible = ok; still(); stamp = key(); return ok; };
    F.set = (on) => { on = !!on; if (on === F.on) return F.on; if (on && (!viewer.on || !viewer.inner)) return false; F.on = on;
      if (on) { if (!sheet) make(); F.err = ''; fresh(); }
      else { if (viewer.root) viewer.root.scale.setScalar(1); if (sheet && sheet.parent) sheet.parent.remove(sheet); if (tex) tex.dispose(); if (sheet) { sheet.geometry.dispose(); sheet.material.dispose(); } fa = fb = solid = ux = uy = dye = dye2 = pix = tex = sheet = null; stamp = ''; }
      return F.on; };
    F.cut = (name) => { const names = ['front', 'top', 'side']; F.axis = AX[name] ? name : names[(names.indexOf(F.axis) + 1) % 3]; if (F.on) fresh(); return F.axis; };
    F.slide = (k) => { F.pos = k == null ? (F.pos + 1) % SLIDES : Math.max(0, Math.min(SLIDES - 1, Math.round(k * (SLIDES - 1)))); if (F.on) fresh(); return F.pos; };
    F.wind = (k) => { F.speed = k == null ? (F.speed + 1) % WINDS.length : Math.max(0, Math.min(WINDS.length - 1, k | 0)); if (F.on) still(); return F.speed; };
    F.update = (now) => {
      if (!F.on) return;
      if (!viewer.on || !viewer.inner) { F.set(false); return; } /* (the model was put away, or changed for another: the tunnel goes with it) */
      if (key() !== stamp || sheet.parent !== viewer.inner) { fresh(); return; } /* (another model, another part, pulled apart or put back: the cut is made again) */
      if (!sheet.visible) return;
      const t0 = performance.now(); for (let s = 0; s < nSteps; s++) step(); const took = performance.now() - t0;
      F.ms += (took - F.ms) * 0.1; F.steps = nSteps; nSteps = Math.max(1, Math.min(4, took > BUDGET ? nSteps - 1 : took < BUDGET * 0.5 ? nSteps + 1 : nSteps)); /* (as many steps as the picture can spare, one to four) */
      smoke(F.steps);
      if (!(ux[(H >> 1) * W + (W >> 1)] === ux[(H >> 1) * W + (W >> 1)]) || !isFinite(fa[((H >> 1) * W + W - 3) * 9])) { F.resets++; still(); } /* (the sums have run away, as they can at the highest wind round a sharp shape: begun again rather than shown as nonsense) */
      if ((phase = 1 - phase) === 0 || F.steps < 2) paint(); /* (the sheet is painted every other picture when the fluid is keeping up) */
    };
    F.info = () => ({ on: F.on, axis: F.axis, pos: F.pos, speed: F.speed, solid: F.solid, tris: F.tris, steps: F.steps, ms: +F.ms.toFixed(2), resets: F.resets, made: F.made, err: F.err, grid: W + 'x' + H });
    F.peek = () => ({ ux, uy, dye, solid, W, H, sheet, wind: WINDS[F.speed] }); /* (for checks) */
    return F;
  };
