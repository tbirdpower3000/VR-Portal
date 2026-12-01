  // ---------- sim: a heating run worked out beforehand, shown in the 3D viewer: the warmth in a slice, the air moving ----------
  // (2.84.0; the owner: "bring the simulation into the vr view".) A model may name simulation data lying beside it
  // ("sim": "sim.json" in its description; models/hvac-detailed/sim_hvac.py writes it). The data is the house's air on a
  // grid of 20 cm cells: its temperature every 40 seconds of a twenty-minute heating run (sim-T.bin, a byte a cell:
  // 0..250 is 0..50 C, 255 a solid cell), the air's mean velocity while the system runs (sim-U.bin, three floats a cell),
  // and which zones were heating at each moment (sim.json). It was worked out from the equations of moving, warming air
  // (Navier-Stokes with buoyancy, and the heat equation) before it was shipped: nothing is calculated here but where the
  // drawn things go. Drawn inside the model, in its own millimetres, like the layers' moving dots (33-site.js).
  //   const sm = VRE.sim(viewer);
  //   sm.has()               the model in the viewer names simulation data
  //   sm.slice(kind)         '' (none) | 'floor' | 'head' | 'along'; no kind: the next. Fetches the data the first time.
  //   sm.air(on)             points carried by the air; no argument: switch. Fetches the data the first time.
  //   sm.play(on)            time running (about eight seconds for the twenty minutes); no argument: switch
  //   sm.clock()             "3:20"   sm.running()  the names of the zones heating now   sm.rooms()  [{ name, c }]
  //   sm.update(now)         each picture while the viewer is on
  // A model with no simulation is left exactly as it was: this part does nothing to it.
  VRE.sim = function (viewer) {
    const S = { model: null, data: null, loading: null, err: '', kind: '', airOn: false, playing: false, f: 0, group: null, plane: null, points: null };
    const KINDS = ['', 'floor', 'head', 'along'], HEIGHT = { floor: 500, head: 1500 }, ALONG_Z = -1400; /* (mm: the slices' heights, and the vertical one through the front rooms, near the supply registers) */
    const N = 500, STEP_MS = 250; /* (points carried by the air; and how long each 40-second frame is shown while time runs) */
    // the colour of a temperature, once for each of the 256 bytes: blue below the set point, white at it, orange to red above. No gold: gold means "aimed at".
    const STOPS = [[5, 0x1e3a8a], [12, 0x3b82f6], [17, 0x93c5fd], [21, 0xf8fafc], [25, 0xfb923c], [31, 0xea580c], [40, 0xb91c1c]];
    const LUT = new Uint8Array(256 * 3);
    { const c = new THREE.Color(), a = new THREE.Color(), b = new THREE.Color();
      for (let v = 0; v < 256; v++) { const t = v * 0.2; let i = 1; while (i < STOPS.length - 1 && t > STOPS[i][0]) i++;
        const lo = STOPS[i - 1], hi = STOPS[i], f = Math.max(0, Math.min(1, (t - lo[0]) / (hi[0] - lo[0])));
        c.copy(a.setHex(lo[1])).lerp(b.setHex(hi[1]), f); LUT[v * 3] = c.r * 255; LUT[v * 3 + 1] = c.g * 255; LUT[v * 3 + 2] = c.b * 255; } }
    const fresh = () => { if (S.model === viewer.model) return; S.model = viewer.model; clear(); S.data = null; S.loading = null; S.err = ''; S.kind = ''; S.airOn = false; S.playing = false; S.f = 0; };
    const clear = () => { if (S.group && S.group.parent) S.group.parent.remove(S.group); if (S.plane) { S.plane.material.map && S.plane.material.map.dispose(); S.plane.geometry.dispose(); S.plane.material.dispose(); } if (S.points) { S.points.geometry.dispose(); S.points.material.dispose(); } S.group = S.plane = S.points = null; S.drawn = -1; };
    S.has = () => !!(viewer.model && typeof viewer.model.sim === 'string' && viewer.model.sim);
    const load = () => {
      fresh(); if (S.data) return Promise.resolve(true); if (!S.has()) return Promise.resolve(false); if (S.loading) return S.loading;
      S.err = ''; /* (a new try: the last failure's words go) */
      const base = new URL(viewer.model.sim, viewer.model.from || location.href), model = viewer.model, get = (f) => fetch(new URL(f, base).href).then((r) => { if (!r.ok) throw new Error(f + ' could not be fetched (' + r.status + ')'); return r; });
      S.loading = get(base.href).then((r) => r.json()).then((m) => {
        const n = m && m.grid && m.grid.n; if (!Array.isArray(n) || n.length !== 3 || !(m.grid.dx_mm > 0) || !Array.isArray(m.on)) throw new Error('not simulation data that can be read');
        return Promise.all([get('sim-T.bin').then((r) => r.arrayBuffer()), get('sim-U.bin').then((r) => r.arrayBuffer())]).then(([tb, ub]) => {
          const cells = n[0] * n[1] * n[2], frames = m.on.length;
          if (tb.byteLength !== cells * frames || ub.byteLength !== cells * 12) throw new Error('the simulation files do not match their description');
          if (viewer.model !== model) return false; /* (another model came while it was fetched) */
          S.data = { m, nx: n[0], ny: n[1], nz: n[2], cells, frames, T: new Uint8Array(tb), U: new Float32Array(ub), o: m.grid.origin_mm, d: m.grid.dx_mm, inlets: (m.inlets || []).filter((q) => Array.isArray(q) && q.length === 3) };
          return true; }); })
        .catch((e) => { if (viewer.model !== model) return false; /* (a fetch for a model no longer shown fails quietly: it must not mark or unhook the one shown now) */ S.err = String((e && e.message) || e).slice(0, 80); S.loading = null; S.kind = ''; S.airOn = false; return false; });
      return S.loading; };
    const D = () => S.data;
    const byte = (i, j, k) => { const d = D(); return d.T[S.f * d.cells + (i * d.ny + j) * d.nz + k]; };
    const holder = () => { if (S.group && S.group.parent === viewer.inner) return S.group; if (S.group && S.group.parent) S.group.parent.remove(S.group); S.group = new THREE.Group(); viewer.inner.add(S.group); return S.group; };
    // the slice: one flat picture of the temperatures, a pixel a cell, redrawn only when the frame or the slice changes
    const drawSlice = () => {
      const d = D(); if (!d || !S.kind) { if (S.plane) S.plane.visible = false; return; }
      const horiz = S.kind !== 'along', w = d.nx, h = horiz ? d.nz : d.ny;
      if (!S.plane || S.plane.userData.w !== w || S.plane.userData.h !== h) {
        if (S.plane) { S.group.remove(S.plane); S.plane.material.map.dispose(); S.plane.material.dispose(); S.plane.geometry.dispose(); }
        const tex = new THREE.DataTexture(new Uint8Array(w * h * 4), w, h, THREE.RGBAFormat); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
        S.plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false }));
        S.plane.renderOrder = 13; S.plane.userData = { w, h }; holder().add(S.plane); }
      const px = S.plane.material.map.image.data, L = horiz ? (HEIGHT[S.kind] - d.o[1]) / d.d - 0.5 : (ALONG_Z - d.o[2]) / d.d - 0.5;
      const top = (horiz ? d.ny : d.nz) - 1, l0 = Math.max(0, Math.min(top, Math.floor(L))), l1 = Math.min(top, l0 + 1), fr = Math.max(0, Math.min(1, L - l0));
      for (let r = 0; r < h; r++) for (let i = 0; i < w; i++) {
        const a = horiz ? byte(i, l0, d.nz - 1 - r) : byte(i, r, l0), b = horiz ? byte(i, l1, d.nz - 1 - r) : byte(i, r, l1), q = (r * w + i) * 4;
        const v = a === 255 ? b : b === 255 ? a : Math.round(a + (b - a) * fr);
        if (v === 255) { px[q + 3] = 0; continue; } px[q] = LUT[v * 3]; px[q + 1] = LUT[v * 3 + 1]; px[q + 2] = LUT[v * 3 + 2]; px[q + 3] = 255; }
      S.plane.material.map.needsUpdate = true;
      const W = d.nx * d.d, H = h * d.d, at = (l0 + fr + 0.5) * d.d;
      S.plane.scale.set(W, H, 1); S.plane.rotation.set(horiz ? -Math.PI / 2 : 0, 0, 0);
      S.plane.position.set(d.o[0] + W / 2, horiz ? d.o[1] + at : d.o[1] + H / 2, horiz ? d.o[2] + H / 2 : d.o[2] + at); S.plane.visible = true; S.drawn = S.f + S.kind; };
    S.slice = (kind) => { fresh(); if (!S.has()) { S.kind = ''; return Promise.resolve(''); }
      S.kind = kind === undefined ? KINDS[(KINDS.indexOf(S.kind) + 1) % KINDS.length] : KINDS.indexOf(kind) >= 0 ? kind : '';
      if (!S.kind) { drawSlice(); return Promise.resolve(''); }
      viewer.pull(0); /* (the house put together: the slice is through the rooms where they stand) */
      const want = S.kind; return load().then((ok) => { if (!ok || S.kind !== want) return S.kind; holder(); drawSlice(); return S.kind; }); };
    // the air: points carried along the velocity field, coloured by the temperature where they are; a new one starts at a register or anywhere in the air
    const VEL = [0, 0, 0];
    const vel = (x, y, z) => { const d = D(), q0 = (x - d.o[0]) / d.d - 0.5, q1 = (y - d.o[1]) / d.d - 0.5, q2 = (z - d.o[2]) / d.d - 0.5;
      const b0 = Math.max(0, Math.min(d.nx - 2, Math.floor(q0))), b1 = Math.max(0, Math.min(d.ny - 2, Math.floor(q1))), b2 = Math.max(0, Math.min(d.nz - 2, Math.floor(q2)));
      const f0 = Math.max(0, Math.min(1, q0 - b0)), f1 = Math.max(0, Math.min(1, q1 - b1)), f2 = Math.max(0, Math.min(1, q2 - b2)); VEL[0] = VEL[1] = VEL[2] = 0;
      for (let c = 0; c < 8; c++) { const i = b0 + (c & 1), j = b1 + ((c >> 1) & 1), k = b2 + ((c >> 2) & 1), w = (c & 1 ? f0 : 1 - f0) * ((c >> 1) & 1 ? f1 : 1 - f1) * ((c >> 2) & 1 ? f2 : 1 - f2), u = ((i * d.ny + j) * d.nz + k) * 3;
        VEL[0] += w * d.U[u]; VEL[1] += w * d.U[u + 1]; VEL[2] += w * d.U[u + 2]; } return VEL; };
    const cellAt = (x, y, z) => { const d = D(), i = Math.round((x - d.o[0]) / d.d - 0.5), j = Math.round((y - d.o[1]) / d.d - 0.5), k = Math.round((z - d.o[2]) / d.d - 0.5);
      return i < 0 || j < 0 || k < 0 || i >= d.nx || j >= d.ny || k >= d.nz ? 255 : byte(i, j, k); };
    const spawn = (p, n, life, anywhere) => { const d = D();
      for (let tries = 0; tries < 12; tries++) { let x, y, z;
        if (!anywhere && d.inlets.length && Math.random() < 0.5) { const c = d.inlets[(Math.random() * d.inlets.length) | 0]; x = d.o[0] + (c[0] + 0.5 + (Math.random() - 0.5) * 2) * d.d; y = d.o[1] + (c[1] + 0.5 - Math.random() * 1.5) * d.d; z = d.o[2] + (c[2] + 0.5 + (Math.random() - 0.5) * 2) * d.d; }
        else { x = d.o[0] + Math.random() * d.nx * d.d; y = d.o[1] + Math.random() * d.ny * d.d; z = d.o[2] + Math.random() * d.nz * d.d; }
        p[n * 3] = x; p[n * 3 + 1] = y; p[n * 3 + 2] = z; if (cellAt(x, y, z) !== 255) break; }
      life[n] = 3 + Math.random() * 7; };
    const makePoints = () => { if (S.points) { if (S.points.parent) S.points.parent.remove(S.points); S.points.geometry.dispose(); S.points.material.dispose(); S.points = null; } /* (never two sets, never one left unfreed) */
      const geo = new THREE.BufferGeometry(), p = new Float32Array(N * 3), col = new Float32Array(N * 3), life = new Float32Array(N);
      geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      S.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 4, sizeAttenuation: false, vertexColors: true, depthWrite: false })); /* (4 pixels: wider than a line in a drawing, so it does not shimmer) */
      S.points.renderOrder = 14; S.points.frustumCulled = false; S.points.userData.life = life; holder().add(S.points); for (let n = 0; n < N; n++) spawn(p, n, life, true); };
    S.air = (on) => { fresh(); on = on === undefined ? !S.airOn : !!on; if (!on || !S.has()) { S.airOn = false; if (S.points) S.points.visible = false; return Promise.resolve(false); }
      S.airOn = true; viewer.pull(0); return load().then((ok) => { if (!ok || !S.airOn) { S.airOn = false; return false; } if (!S.points || S.points.parent !== holder()) makePoints(); S.points.visible = true; return true; }); };
    S.play = (on) => { fresh(); on = on === undefined ? !S.playing : !!on; if (on && !S.data) { S.playing = false; return false; } if (on && S.f >= S.data.frames - 1) S.f = 0; S.playing = on; S.lastStep = 0; return on; };
    S.clock = () => { const d = D(); if (!d) return '0:00'; const s = Math.round(S.f * (d.m.frame_s || 40)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
    S.running = () => { const d = D(); if (!d) return []; const on = d.m.on[S.f] || []; return (d.m.zones || []).filter((z, i) => on[i]); };
    S.rooms = () => { const d = D(); return d ? (d.m.rooms || []).map((r) => ({ name: r.name, c: r.temps[S.f] })) : []; };
    let last = 0;
    S.update = (now) => {
      if (!viewer.on) { if (S.group || S.kind || S.airOn) { clear(); S.kind = ''; S.airOn = false; S.playing = false; } S.model = null; return; }
      fresh(); const d = D(), dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now; if (!d) return;
      if (S.group && S.group.parent !== viewer.inner) { clear(); if (S.kind) drawSlice(); if (S.airOn) makePoints(); } /* (the viewer was opened again: draw into its new model) */
      const apart = viewer.t > 0.02; /* (pulled apart, the walls and rooms are no longer where the air was worked out) */
      if (S.playing && now - S.lastStep >= STEP_MS) { S.lastStep = now; if (S.f < d.frames - 1) S.f++; else S.playing = false; }
      if (S.plane) S.plane.visible = !!S.kind && !apart; if (S.kind && S.drawn !== S.f + S.kind) drawSlice();
      if (!S.points) return; S.points.visible = S.airOn && !apart; if (!S.points.visible) return;
      const p = S.points.geometry.attributes.position.array, col = S.points.geometry.attributes.color.array, life = S.points.userData.life, k = dt * 1000;
      for (let n = 0; n < N; n++) { const x = p[n * 3], y = p[n * 3 + 1], z = p[n * 3 + 2]; vel(x, y, z);
        p[n * 3] = x + VEL[0] * k; p[n * 3 + 1] = y + VEL[1] * k; p[n * 3 + 2] = z + VEL[2] * k; life[n] -= dt;
        let v = cellAt(p[n * 3], p[n * 3 + 1], p[n * 3 + 2]); if (v === 255 || life[n] < 0) { spawn(p, n, life, false); v = cellAt(p[n * 3], p[n * 3 + 1], p[n * 3 + 2]); if (v === 255) v = 105; }
        col[n * 3] = LUT[v * 3] / 255; col[n * 3 + 1] = LUT[v * 3 + 1] / 255; col[n * 3 + 2] = LUT[v * 3 + 2] / 255; }
      S.points.geometry.attributes.position.needsUpdate = true; S.points.geometry.attributes.color.needsUpdate = true; };
    return S;
  };
