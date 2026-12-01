  // ---------- ink world: a scene drawn the way the owner draws ----------
  // (2.71.0; the owner, of their notebook drawing: "can we also make a scene based off this".) You stand inside the
  // drawing: a ruled page all round you, a horizon drawn in pen, the sea below it shaded in loose hatching, outlined
  // clouds, gulls, a rock with an arch, a sun half set with its lines on the water, a sailing boat with its sail filled,
  // and, round behind you, a headland and the rocket from the facing page climbing on a trail of dots. Every line goes
  // through VRE.pen (29-notebook.js), so it is gone over twice, wobbles and runs on past its ends, as the owner's do.
  // How it is drawn: the band about the horizon (from 35 degrees below to 40 above) is one picture of ink only, 4096 by
  // 1024, drawn once, laid round you as on the inside of a drum so the horizon stays a straight level line; the paper
  // and its faint blue rules, everywhere, are worked out by a short shader. It never moves; nothing is done each
  // picture but to pass on the surroundings dial's fade.
  //   VRE.inkWorld.names ['notebook']   .label(name)   .make(name) -> a material for the inside of the sky's sphere
  //   VRE.inkWorld.update(mat, ms)      each picture while in view: takes the material's opacity, and moves the boat and gulls
  //   VRE.inkWorld.attach(sky, on)      the home calls this when a scene is chosen: the boat and gulls are shown with it
  // (2.72.0; the owner: "can the gulls and boat move in the scene".) The boat and the gulls are no longer in the still
  // picture: each is a small pen drawing of its own, standing just inside the sky. The boat rocks and bobs on the
  // water and drifts along the horizon, round you in about a quarter of an hour; the gulls glide in slow loops and
  // flap now and then (two drawings, wings up and wings out). Everything moves slowly, a degree or two a second at
  // most, and only while the scene is in view.
  {
    const W = 4096, H = 1024, H0 = -0.70, H1 = 0.84; /* (the band, as heights on a drum of radius 1: tan of 35 below and 40 above) */
    const M = 320; /* (drawn with a margin each side, then wrapped, so a stroke crossing the join behind you carries on unbroken) */
    const yOf = (h) => H * (1 - (h - H0) / (H1 - H0)), xOf = (deg) => M + W * (0.5 + deg / 360); /* (straight ahead is the middle; positive to the right) */
    const draw = () => {
      const c = document.createElement('canvas'); c.width = W + 2 * M; c.height = H;
      const x = c.getContext('2d'), INK = 'rgba(38,38,48,0.92)', rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
      const pen = (amp, passes) => VRE.pen(x, rnd, { amp: amp || 2.5, passes: passes || 2 });
      x.lineCap = 'round'; x.lineJoin = 'round';
      const line = (pts, w, col, amp, closed) => { const p = pen(amp); p.strokeStyle = col || INK; p.lineWidth = w || 4; p.beginPath(); pts.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); if (closed) p.closePath(); p.stroke(); };
      const hz = yOf(0);
      // the horizon, all the way round, in pieces as a hand draws a long line
      for (let a = -180; a < 180;) { const len = 25 + rnd() * 40, b = Math.min(180, a + len); line([[xOf(a) - 6, hz + (rnd() - 0.5) * 3], [xOf(b) + 6, hz + (rnd() - 0.5) * 3]], 4); a = b; }
      // the sea: loose strokes, nearer ones longer and steeper; short wavy ripples between
      for (let row = 0; row < 18; row++) { /* (sparse, as the owner's sea is: strokes in loose groups with paper between) */
        const h = -0.03 - row * row * 0.0016 - row * 0.012, y = yOf(h); if (y > H - 40) break;
        const n = 16 + row * 2;
        for (let i = 0; i < n; i++) { if (rnd() < 0.4) continue; const xx = M + rnd() * W, len = 16 + Math.min(row, 10) * 3 + rnd() * 30, slope = 0.3 + rnd() * 0.35; const p = pen(1.6, 1); p.strokeStyle = 'rgba(38,38,48,' + (0.35 + rnd() * 0.3) + ')'; p.lineWidth = 2.5 + Math.min(row, 10) * 0.06; p.beginPath(); p.moveTo(xx, y + len * slope * 0.5); p.lineTo(xx + len, y - len * slope * 0.5); p.stroke(); }
        if (row % 3 === 1) for (let i = 0; i < 8; i++) { const xx = M + rnd() * W, wv = 30 + rnd() * 50; line([[xx, y], [xx + wv * 0.33, y - 4], [xx + wv * 0.66, y + 2], [xx + wv, y - 2]], 2.5, 'rgba(38,38,48,0.45)', 1.2); }
      }
      // a cloud: a lumpy outline, closed with an overlap, as the owner's are
      const cloud = (deg, h, wDeg, hgt) => { const cx = xOf(deg), cy = yOf(h), w = (W / 360) * wDeg, pts = []; for (let i = 0; i <= 28; i++) { const t = (i / 28) * Math.PI * 2, bump = 1 + 0.12 * Math.sin(t * 5 + deg) + 0.06 * Math.sin(t * 9); pts.push([cx + Math.cos(t) * w * 0.5 * bump, cy + Math.sin(t) * hgt * 0.5 * bump * (Math.sin(t) > 0 ? 0.7 : 1)]); } line(pts, 4, INK, 3, true); };
      [[-70, 0.5, 26, 150], [-20, 0.62, 30, 170], [28, 0.5, 22, 130], [95, 0.56, 28, 160], [150, 0.46, 24, 130], [-130, 0.6, 30, 150], [-160, 0.42, 18, 110]].forEach((k) => cloud(k[0], k[1], k[2], k[3]));
      // the sun, half set, and its lines on the water
      { const sx = xOf(22), r = 62; const pts = []; for (let i = 0; i <= 18; i++) { const t = Math.PI + (i / 18) * Math.PI; pts.push([sx + Math.cos(t) * r, hz + Math.sin(t) * r]); } line(pts, 4);
        for (let i = 0; i < 5; i++) { const y = hz + 10 + i * 12, w = 70 - i * 11; line([[sx - w, y], [sx + w, y]], 3, 'rgba(38,38,48,0.7)', 1.2); } }
      // a rock with an arch through it, on the horizon to the left
      { const rx = xOf(-48), s = 90; line([[rx - s, hz], [rx - s * 0.9, hz - s * 0.55], [rx - s * 0.5, hz - s * 0.95], [rx + s * 0.1, hz - s], [rx + s * 0.55, hz - s * 0.7], [rx + s * 0.75, hz]], 4);
        line([[rx - s * 0.35, hz], [rx - s * 0.25, hz - s * 0.4], [rx + s * 0.1, hz - s * 0.45], [rx + s * 0.3, hz]], 3.5);
        const p = pen(1.4, 1); p.strokeStyle = 'rgba(38,38,48,0.6)'; p.lineWidth = 2.5; for (let i = 0; i < 9; i++) { const xx = rx - s * 0.85 + i * s * 0.19; p.beginPath(); p.moveTo(xx, hz - 4); p.lineTo(xx + s * 0.2, hz - s * (0.3 + rnd() * 0.35)); p.stroke(); } }
      // behind you: a headland sloping into the sea, hatched
      { const x0 = xOf(140), x1 = xOf(215); line([[x0, hz], [x0 + 120, hz - 70], [x0 + 300, hz - 110], [x1 - 260, hz - 120], [x1 - 80, hz - 60], [x1, hz]], 4);
        const p = pen(1.4, 1); p.strokeStyle = 'rgba(38,38,48,0.55)'; p.lineWidth = 2.5; for (let xx = x0 + 40; xx < x1 - 40; xx += 26 + rnd() * 18) { p.beginPath(); p.moveTo(xx, hz - 6); p.lineTo(xx + 34, hz - 50 - rnd() * 40); p.stroke(); } }
      // and, high behind you, the rocket from the facing page, climbing on its dots
      { const ry = yOf(0.27); [xOf(-176)].forEach((X) => {
          line([[X - 14, ry + 70], [X - 14, ry - 40], [X, ry - 80], [X + 14, ry - 40], [X + 14, ry + 70]], 4, 'rgba(110,60,40,0.9)', 1.5, true); line([[X - 14, ry + 10], [X + 14, ry + 10]], 3, 'rgba(110,60,40,0.9)');
          [[-10, 96], [0, 104], [10, 96]].forEach((k) => line([[X + k[0] * 0.5, ry + 74], [X + k[0], ry + k[1]]], 2.5, 'rgba(110,60,40,0.8)', 1));
          for (let i = 0; i < 40; i++) { const a = rnd() * Math.PI * 2, d = 40 + rnd() * 140; x.fillStyle = 'rgba(38,38,48,0.7)'; x.beginPath(); x.arc(X + Math.cos(a) * d * 0.6, ry + 60 + Math.abs(Math.sin(a)) * d, 2.5 + rnd() * 2, 0, Math.PI * 2); x.fill(); } }); }
      const o = document.createElement('canvas'); o.width = W; o.height = H; const ox = o.getContext('2d');
      ox.drawImage(c, M, 0, W, H, 0, 0, W, H); ox.drawImage(c, 0, 0, M, H, W - M, 0, M, H); ox.drawImage(c, W + M, 0, M, H, 0, 0, M, H); /* (what ran past either end is laid in at the other) */
      const t = new THREE.CanvasTexture(o); t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.wrapS = THREE.RepeatWrapping; /* (no smaller copies: they would show a seam where the picture meets itself behind you) */
      return t;
    };
    const VERT = 'varying vec3 vDir; void main() { vDir = (modelMatrix * vec4(position, 0.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const FRAG = [
      'precision mediump float;',
      'uniform sampler2D uInk; uniform float uOpacity;',
      'varying vec3 vDir;',
      'void main() {',
      '  vec3 d = normalize(vDir);',
      '  float h = d.y / max(length(d.xz), 0.05);',
      '  float u = atan(d.x, -d.z) / 6.2831853 + 0.5;',
      '  vec3 col = vec3(0.955, 0.94, 0.90);',
      '  float g = abs(fract(h / 0.065 + 0.5) - 0.5) * 0.065;',
      '  float rule = smoothstep(0.0035, 0.0012, g) * 0.32 * smoothstep(2.2, 0.5, abs(h));',
      '  col = mix(col, vec3(0.50, 0.64, 0.80), rule);',
      '  float v = (h - (' + H0.toFixed(2) + ')) / (' + (H1 - H0).toFixed(2) + ');',
      '  if (v > 0.0 && v < 1.0) { vec4 ink = texture2D(uInk, vec2(u, v)); col = mix(col, ink.rgb, ink.a * smoothstep(0.0, 0.16, v)); }',
      '  col *= 0.90 + 0.10 * smoothstep(3.0, 0.3, abs(h));',
      '  gl_FragColor = vec4(col, uOpacity);',
      '}'].join('\n');
    // the boat and the gulls, each drawn once in pen on a picture of its own
    const PAPER = 'rgb(244,240,230)', INK2 = 'rgba(38,38,48,0.92)', PX = W / 360; /* (pixels of the band to a degree across: the same scale here) */
    const sketch = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.lineCap = 'round'; x.lineJoin = 'round'; fn(x, VRE.pen(x, 'ink world ' + w + h, { amp: 2.2 })); const t = new THREE.CanvasTexture(c); t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; return t; };
    const boatTex = () => sketch(512, 512, (x, p) => {
      const bx = 256, by = 420, L = 330, D = 54, mx = bx - L * 0.05, top = by - 360;
      const hull = [[bx - L * 0.5, by], [bx + L * 0.5, by], [bx + L * 0.42, by + D * 0.8], [bx + L * 0.3, by + D], [bx - L * 0.3, by + D], [bx - L * 0.45, by + D * 0.6]];
      x.fillStyle = PAPER; x.beginPath(); hull.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.closePath(); x.fill(); /* (paper inside, so the sea's strokes do not show through) */
      x.beginPath(); x.moveTo(mx + 4, top); x.quadraticCurveTo(mx + L * 0.2, top + 120, mx + L * 0.48, by - 18); x.lineTo(mx + 4, by - 18); x.closePath(); x.fill();
      p.strokeStyle = INK2; p.lineWidth = 5; p.beginPath(); hull.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); p.closePath(); p.stroke();
      p.lineWidth = 3; p.beginPath(); p.moveTo(bx - L * 0.47, by + 10); p.lineTo(bx + L * 0.47, by + 10); p.stroke();
      p.lineWidth = 5; p.beginPath(); p.moveTo(mx, by + 2); p.lineTo(mx, top); p.stroke();
      p.lineWidth = 4.5; p.beginPath(); p.moveTo(mx + 4, top); p.lineTo(mx + 4, by - 18); p.lineTo(mx + L * 0.48, by - 18); p.stroke();
      p.beginPath(); p.moveTo(mx + 4, top); p.quadraticCurveTo(mx + L * 0.2, top + 120, mx + L * 0.48, by - 18); p.stroke();
      p.strokeStyle = 'rgba(38,38,48,0.6)'; p.lineWidth = 3; [[-0.55, 0.3], [0.5, 0.3], [-0.6, 0.7], [0.58, 0.8]].forEach((k) => { p.beginPath(); p.moveTo(bx + L * k[0], by + D * k[1]); p.lineTo(bx + L * (k[0] + 0.15 * Math.sign(k[0])), by + D * k[1] + 6); p.stroke(); });
    });
    const gullTex = (up) => sketch(128, 64, (x, p) => { const s = 46, gx = 64, gy = 40; p.strokeStyle = INK2; p.lineWidth = 4; const lift = up ? 0.55 : 0.18, tip = up ? 0.2 : 0.05;
      p.beginPath(); p.moveTo(gx - s, gy - s * tip); p.quadraticCurveTo(gx - s * 0.5, gy - s * lift * 1.4, gx, gy); p.stroke();
      p.beginPath(); p.moveTo(gx, gy); p.quadraticCurveTo(gx + s * 0.5, gy - s * lift * 1.4, gx + s, gy - s * tip); p.stroke(); });
    // where things are: a direction from the head, by degrees across and up, at a set distance inside the sky
    const DIST = 50, up3 = new THREE.Vector3(0, 1, 0), ORIGIN = new THREE.Vector3(), M4 = new THREE.Matrix4();
    const place = (mesh, yawDeg, pitchDeg, rollDeg) => { const y = (yawDeg * Math.PI) / 180, pt = (pitchDeg * Math.PI) / 180; mesh.position.set(Math.sin(y) * Math.cos(pt) * DIST, Math.sin(pt) * DIST, -Math.cos(y) * Math.cos(pt) * DIST); mesh.quaternion.setFromRotationMatrix(M4.lookAt(ORIGIN, mesh.position, up3)); if (rollDeg) mesh.rotateZ((rollDeg * Math.PI) / 180); };
    const sizeOf = (deg) => 2 * DIST * Math.tan((deg * Math.PI) / 360);
    const GULLS = [[-8, 13, 1.2, 0.0], [6, 9, -0.9, 1.3], [-30, 5, 1.4, 2.1], [40, 14, -1.1, 3.0], [60, 9, 1.0, 4.2], [-95, 12, -1.3, 5.1], [120, 11, 1.1, 0.7], [-150, 13, -1.0, 2.6]]; /* (start across, height, drift in degrees a second (the sign is the way round), phase) */
    let actors = null;
    const makeActors = () => {
      const g = new THREE.Group(), mat = (t) => new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false });
      const bw = sizeOf(512 / PX), bgeo = new THREE.PlaneGeometry(bw, bw); bgeo.translate(0, (bw * (420 - 256)) / 512, 0); /* (the boat turns and bobs about its waterline) */
      const boat = new THREE.Mesh(bgeo, mat(boatTex())); boat.renderOrder = -9; boat.frustumCulled = false; g.add(boat);
      const frames = [gullTex(false), gullTex(true)], gw = sizeOf(128 / PX * 0.8), ggeo = new THREE.PlaneGeometry(gw, gw / 2);
      const gulls = GULLS.map((k) => { const m = new THREE.Mesh(ggeo, mat(frames[0])); m.renderOrder = -8; m.frustumCulled = false; g.add(m); return { m, k }; });
      return { g, boat, gulls, frames, mats: [boat.material].concat(gulls.map((q) => q.m.material)) };
    };
    const move = (A, ms) => {
      const t = ms / 1000;
      place(A.boat, 10 + ((t * 0.4) % 360), -6.8 + 0.12 * Math.sin(t * 1.1), 2.2 * Math.sin(t * 0.8)); /* (drifts a degree every two and a half seconds; rises and dips a tenth of a degree; rocks two degrees each way) */
      A.gulls.forEach((q) => { const k = q.k, ph = k[3]; place(q.m, k[0] + k[2] * t + 4 * Math.sin(t * 0.25 + ph), k[1] + 1.5 * Math.sin(t * 0.33 + ph), 6 * Math.sin(t * 0.25 + ph + 1.57));
        const flapping = Math.sin(t * 0.4 + ph * 2) > 0.2, f = flapping && Math.sin(t * 7 + ph) > 0 ? 1 : 0; if (q.m.material.map !== A.frames[f]) { q.m.material.map = A.frames[f]; q.m.material.needsUpdate = true; } });
    };
    let tex = null;
    VRE.inkWorld = {
      names: ['notebook'],
      label: (name) => (name === 'notebook' ? 'Notebook' : ''),
      make() {
        tex = tex || draw();
        const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, uniforms: { uInk: { value: tex }, uOpacity: { value: 1 } } });
        m.userData.backdrop = 'notebook';
        return m;
      },
      update(m, ms) { m.uniforms.uOpacity.value = m.opacity; if (actors && actors.g.visible) { actors.mats.forEach((a) => { a.opacity = m.opacity; }); move(actors, ms || 0); } return 0; },
      attach(sky, on) { if (!on && !actors) return; actors = actors || makeActors(); if (actors.g.parent !== sky) { sky.add(actors.g); actors.g.scale.set(1 / sky.scale.x, 1 / sky.scale.y, 1 / sky.scale.z); } actors.g.visible = !!on; if (on) move(actors, performance.now()); }, /* (carried by the sky, so hidden whenever it is; the sky is mirrored to be seen from inside, and this undoes it) */
      get actors() { return actors; },
    };
  }
