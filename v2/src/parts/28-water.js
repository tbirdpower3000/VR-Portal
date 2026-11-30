  // ---------- water: each tile's sign sealed in a glass vial of water that answers you ----------
  // (2.66.0; the owner: "could we make a liquid water icon that has reactive water ... almost like the icons are sealed
  // glass with water in them".) In the Water style each badge is a small sealed vial. The tile's picture holds what does
  // not move: the vial's back glass and the sign on it (drawVial, called by 26-badge.js). Over it lies a small live
  // layer, one flat square per tile drawn by a short shader, with what does move:
  //   - the water, in the app's colour, deeper and darker towards the bottom, with light playing through it;
  //   - its surface: a bright meniscus line, small waves that never stop, and a tilt;
  //   - the glass in front: a glint down one side and a rim.
  // It answers you: turn your head and the water lags behind and sloshes back, damped like real water in a small jar;
  // look up or down and it bobs; rest the ring on a tile and its water rises a little and rings out in ripples.
  // The squares are children of the tiles, so they follow every layout, lift and drag. They exist only in the Water
  // style; in every other style there is nothing to draw and update() returns at once.
  //   const water = VRE.water(home);  each frame: water.update(now, camera, tilesShown)
  {
    const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const FRAG = [
      'precision mediump float;',
      'uniform vec3 uCol; uniform float uTime, uTilt, uBob, uRip, uLevel, uPhase;',
      'varying vec2 vUv;',
      'float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }',
      'void main() {',
      '  vec2 p = vUv - 0.5;',
      '  float d = box(p, vec2(0.40), 0.12);',
      '  if (d > 0.0) discard;',
      '  float t = uTime + uPhase;',
      '  float ring = uRip * 0.022 * sin(length(p - vec2(0.0, 0.1)) * 38.0 - t * 9.0);',
      '  float surf = uLevel - 0.5 + uBob + uTilt * p.x + 0.010 * sin(p.x * 17.0 + t * 2.1) + 0.006 * sin(p.x * 29.0 - t * 3.3) + ring;',
      '  float below = surf - p.y;',
      '  float inW = smoothstep(-0.008, 0.008, below);',
      '  float depth = clamp(below / 0.75, 0.0, 1.0);',
      '  vec3 top = mix(uCol, vec3(1.0), 0.38), deep = uCol * 0.62;',
      '  vec3 col = mix(top, deep, depth);',
      '  float c = sin(p.x * 23.0 + t * 1.3 + sin(p.y * 11.0 + t)) * sin(p.y * 19.0 - t * 1.7 + p.x * 7.0);',
      '  col += 0.10 * smoothstep(0.55, 1.0, c) * (1.0 - depth);',
      '  float a = 0.74 * inW;',
      '  float men = smoothstep(0.018, 0.0, abs(below));',
      '  col = mix(col, vec3(1.0), men * 0.75); a = max(a, men * 0.85);',
      '  float glint = smoothstep(0.035, 0.0, abs(p.x + 0.26 + p.y * 0.18)) * smoothstep(-0.3, 0.3, p.y);',
      '  float rim = smoothstep(-0.025, 0.0, d);',
      '  col = mix(col, vec3(1.0), glint * 0.55 + rim * 0.35);',
      '  a = max(a, glint * 0.45 + rim * 0.5);',
      '  gl_FragColor = vec4(col, a);',
      '}',
    ].join('\n');
    // the still part, in the tile's picture: the vial's back glass, the sign on it, and the vial's shadow on the tile
    const drawVial = (x, app, cx, cy, S) => {
      const h = S / 2, a = cx - h, b = cy - h, R = S * 0.24;
      const rr = (a2, b2, w, hh, r) => { x.beginPath(); x.moveTo(a2 + r, b2); x.arcTo(a2 + w, b2, a2 + w, b2 + hh, r); x.arcTo(a2 + w, b2 + hh, a2, b2 + hh, r); x.arcTo(a2, b2 + hh, a2, b2, r); x.arcTo(a2, b2, a2 + w, b2, r); x.closePath(); };
      x.save(); x.shadowColor = 'rgba(0,0,0,0.5)'; x.shadowBlur = S * 0.1; x.shadowOffsetY = S * 0.05; rr(a, b, S, S, R); x.fillStyle = 'rgba(8,14,26,0.70)'; x.fill(); x.restore();
      const g = x.createLinearGradient(0, b, 0, b + S); g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(1, 'rgba(255,255,255,0.03)'); rr(a, b, S, S, R); x.fillStyle = g; x.fill();
      x.lineWidth = Math.max(2, S * 0.025); x.strokeStyle = 'rgba(220,235,255,0.55)'; x.stroke();
      const key = VRE.icons ? VRE.icons.keyOf(app) : '';
      x.save(); x.shadowColor = 'rgba(0,0,0,0.5)'; x.shadowBlur = S * 0.03; x.shadowOffsetY = S * 0.02;
      if (key) VRE.icons.draw(x, key, cx, cy, (S / 100) * 0.6, '#ffffff', 9); else { x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = Math.round(S * 0.5) + 'px system-ui, sans-serif'; x.fillText(app.icon, cx, cy + S * 0.04); }
      x.restore();
      if (x.canvas) { x.canvas.badge = key; x.canvas.vial = true; }
      return key;
    };
    VRE.water = function (home) {
      const W = { on: false, tilt: 0, tv: 0, bob: 0, bv: 0, yaw: null, pitch: null, t0: 0, last: 0, items: [], made: false };
      const dir = new THREE.Vector3();
      const make = () => {
        const B = VRE.styles.water.tile.badge, S = B.size || 156, TW = home.kit.TW, TH = home.kit.TH;
        const geo = new THREE.PlaneGeometry((S / 600) * TW, (S / 420) * TH);
        home.icons.forEach((ic, i) => {
          const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false,
            uniforms: { uCol: { value: new THREE.Color().setStyle(VRE.tone(ic.app.color, 0.78, 0.55).replace(/hsla\((.*),[^,]*\)$/, 'hsl($1)')) } /* (the app's hue, made clear and bright: deep water in a dark colour reads as ink) */, uTime: { value: 0 }, uTilt: { value: 0 }, uBob: { value: 0 }, uRip: { value: 0 }, uLevel: { value: 0.58 }, uPhase: { value: i * 1.7 } } });
          const m = new THREE.Mesh(geo, mat); m.renderOrder = 25.5; m.position.set(0, ((210 - 108) / 420) * TH, 0.001); m.visible = false; m.userData.water = true;
          ic.mesh.add(m); W.items.push({ ic, m, rip: 0, lvl: 0.58 });
        });
        W.made = true;
      };
      const show = (on) => { W.on = on; W.items.forEach((it) => { it.m.visible = on; }); };
      W.update = (now, camera, shown) => {
        const want = VRE.styleName === 'water' && shown !== false;
        if (!want) { if (W.on) show(false); W.yaw = null; return; }
        if (!W.made) make();
        if (!W.on) show(true);
        const dt = Math.min(0.05, W.last ? (now - W.last) / 1000 : 0.016); W.last = now;
        camera.getWorldDirection(dir);
        const yaw = Math.atan2(dir.x, -dir.z), pitch = Math.asin(Math.max(-1, Math.min(1, dir.y)));
        let wy = 0, wp = 0;
        if (W.yaw != null && dt > 0) { let dy = yaw - W.yaw; if (dy > Math.PI) dy -= 2 * Math.PI; if (dy < -Math.PI) dy += 2 * Math.PI; wy = dy / dt; wp = (pitch - W.pitch) / dt; }
        W.yaw = yaw; W.pitch = pitch;
        // a damped spring: the head's turn pushes the water one way, and it settles back (about a second and a half)
        W.tv += (-38 * W.tilt - 3.2 * W.tv - 2.2 * Math.max(-3, Math.min(3, wy))) * dt; W.tilt = Math.max(-0.45, Math.min(0.45, W.tilt + W.tv * dt));
        W.bv += (-30 * W.bob - 3.0 * W.bv + 0.12 * Math.max(-3, Math.min(3, wp))) * dt; W.bob = Math.max(-0.06, Math.min(0.06, W.bob + W.bv * dt));
        const time = (now - (W.t0 || (W.t0 = now))) / 1000;
        W.items.forEach((it) => {
          const aimed = !!(it.ic.rim && it.ic.rim.visible), u = it.m.material.uniforms;
          it.rip += ((aimed ? 1 : 0) - it.rip) * Math.min(1, dt * (aimed ? 6 : 1.5)); it.lvl += ((aimed ? 0.66 : 0.58) - it.lvl) * Math.min(1, dt * 4);
          u.uTime.value = time; u.uTilt.value = W.tilt; u.uBob.value = W.bob; u.uRip.value = it.rip; u.uLevel.value = it.lvl;
        });
      };
      Object.defineProperty(W, 'shown', { get: () => W.on });
      return W;
    };
    VRE.water.drawVial = drawVial;
  }
