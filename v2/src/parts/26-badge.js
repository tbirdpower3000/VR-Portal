  // ---------- badge: a tile's sign, drawn in layers so that it stands off the tile ----------
  // (2.62.0; the owner: "give them more depth and layering".) The sign was a small flat disc with an emoji on it. It is
  // now a badge built up from the back, each layer lit from above as the tile is:
  //   1. a soft shadow on the tile beneath it              (it is held off the tile, not printed on it)
  //   2. its edge: the plate's thickness, a darker band    (it has a side, so it reads as a solid thing)
  //   3. the plate's face, lighter at the top               (light falls from above)
  //   4. a bevel: a bright inner rim at the top, a shade at the bottom
  //   5. a gloss over the upper half
  //   6. the sign itself, one of the line drawings in 14-icons.js, with a soft halo behind it and its own shadow on the
  //      plate, so it floats above the face as the plate floats above the tile.
  // A style says which layers it wants and how strong (VRE.styles[..].tile.badge); a layer at 0 is left out, so Plain
  // stays flat. Drawn once into the tile's picture when the tile is made or restyled: nothing is added to the picture
  // loop. See .claude/skills/art-director for the rules this follows.
  // (2.63.0; the owner: "for the paper icons can we make them look hand drawn".) With sketch: true (Paper) the same layers
  // are drawn by hand instead: a watercolour wash in the app's colour, printed a little off its outline as real paint
  // is; a wobbly ink outline gone over twice; pencil hatching for the shadow; the sign in ink, gone over twice. The
  // wobble comes from the app's name, so a tile looks the same every time it is drawn.
  //   VRE.badge.draw(x, app, cx, cy, S, B)   draw app's badge, S pixels across, centred on cx, cy, as B says
  {
    const rr = (x, a, b, w, h, r) => { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); };
    const val = (v, app) => (typeof v === 'function' ? v(app) : v);
    // the plate's colours, from the app's own colour brought to one strength and lightness (so a row sits together)
    const PLATES = {
      app: (app) => ({ top: VRE.tone(app.color, 0.60, 0.68, 1, 14), mid: VRE.tone(app.color, 0.58, 0.52), bottom: VRE.tone(app.color, 0.64, 0.36, 1, -16), edge: VRE.tone(app.color, 0.55, 0.20, 1, -22) }), /* (2.65.0: three stops, the hue turned warmer at the top and cooler at the foot) */
      flat: (app) => ({ top: VRE.tone(app.color, 0.55, 0.45), bottom: VRE.tone(app.color, 0.55, 0.45), edge: VRE.tone(app.color, 0.55, 0.45) }),
      frost: () => ({ top: 'rgba(255,255,255,0.34)', bottom: 'rgba(255,255,255,0.14)', edge: 'rgba(0,0,0,0.26)' }),
      dark: () => ({ top: 'rgba(16,20,30,0.96)', bottom: 'rgba(4,6,10,0.96)', edge: 'rgba(0,0,0,0.9)' }),
    };
    // (2.63.0) drawing by hand: a wobble that is the same for the same name, and a rounded box drawn with it
    const seeded = (name) => { let h = 2166136261; for (const ch of String(name)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; };
    const wobbly = (x, a, b, w, h, r, amp, rnd) => {
      const pts = [], add = (px, py) => pts.push([px + (rnd() - 0.5) * amp, py + (rnd() - 0.5) * amp]), N = 5;
      const corner = (cx, cy, a0) => { for (let i = 0; i <= 3; i++) { const t = a0 + (i / 3) * (Math.PI / 2); add(cx + Math.cos(t) * r, cy + Math.sin(t) * r); } };
      const edge = (x0, y0, x1, y1) => { for (let i = 1; i < N; i++) add(x0 + ((x1 - x0) * i) / N, y0 + ((y1 - y0) * i) / N); };
      corner(a + w - r, b + r, -Math.PI / 2); edge(a + w, b + r, a + w, b + h - r); corner(a + w - r, b + h - r, 0); edge(a + w - r, b + h, a + r, b + h);
      corner(a + r, b + h - r, Math.PI / 2); edge(a, b + h - r, a, b + r); corner(a + r, b + r, Math.PI); edge(a + r, b, a + w - r, b);
      x.beginPath(); const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; let m = mid(pts[pts.length - 1], pts[0]); x.moveTo(m[0], m[1]);
      pts.forEach((p, i) => { m = mid(p, pts[(i + 1) % pts.length]); x.quadraticCurveTo(p[0], p[1], m[0], m[1]); }); x.closePath();
    };
    const INK = '#2b2a33';
    const sketch = (x, app, cx, cy, S, B) => {
      const rnd = seeded(app.name), h = S / 2, a = cx - h, b = cy - h, R = S * 0.26, amp = S * 0.035;
      // pencil hatching below and to the right: the shadow, drawn as a hand would shade it
      x.save(); wobbly(x, a + S * 0.06, b + S * 0.09, S, S, R, amp, rnd); x.clip(); x.strokeStyle = 'rgba(60,56,70,0.45)'; x.lineWidth = Math.max(3, S * 0.022); /* (thick enough not to shimmer in the lenses) */ x.lineCap = 'round';
      for (let t = -S; t < S * 1.2; t += S * 0.1) { x.beginPath(); x.moveTo(a + t + (rnd() - 0.5) * 3, b + S * 1.2); x.lineTo(a + t + S * 1.1 + (rnd() - 0.5) * 3, b - S * 0.05); x.stroke(); } x.restore();
      // the watercolour wash: paper first (so the hatching does not show through), then the colour, a little off the line
      wobbly(x, a, b, S, S, R, amp, rnd); x.fillStyle = 'rgb(247,243,234)'; x.fill();
      const wash = x.createRadialGradient(cx - S * 0.18, cy - S * 0.2, S * 0.05, cx, cy, S * 0.75); wash.addColorStop(0, VRE.tone(app.color, 0.6, 0.84)); wash.addColorStop(1, VRE.tone(app.color, 0.62, 0.66));
      wobbly(x, a + S * 0.035, b + S * 0.03, S * 0.95, S * 0.95, R, amp * 1.4, rnd); x.fillStyle = wash; x.globalAlpha = 0.92; x.fill(); x.globalAlpha = 1;
      // the ink outline, gone over twice
      x.lineJoin = 'round'; x.lineCap = 'round';
      wobbly(x, a, b, S, S, R, amp, rnd); x.strokeStyle = INK; x.lineWidth = Math.max(2, S * 0.024); x.stroke();
      wobbly(x, a, b, S, S, R, amp * 1.2, rnd); x.globalAlpha = 0.45; x.lineWidth = Math.max(1, S * 0.012); x.stroke(); x.globalAlpha = 1;
      // the sign in ink: a light first pass a little off, then the line itself
      const key = VRE.icons ? VRE.icons.keyOf(app) : '', k = (S / 100) * 0.64, w = B.glyphW || 8;
      if (key) {
        x.save(); x.globalAlpha = 0.5; x.translate(cx, cy); x.rotate(0.04); x.translate(-cx + S * 0.012, -cy + S * 0.01); VRE.icons.draw(x, key, cx, cy, k, INK, w * 0.75); x.restore();
        x.save(); x.translate(cx, cy); x.rotate(-0.015); x.translate(-cx, -cy); VRE.icons.draw(x, key, cx, cy, k, INK, w); x.restore();
      } else { x.save(); x.fillStyle = INK; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = Math.round(S * 0.52) + 'px system-ui, sans-serif'; x.fillText(app.icon, cx, cy + S * 0.04); x.restore(); }
      return key;
    };
    const draw = (x, app, cx, cy, S, B) => {
      B = B || {};
      if (B.notebook && VRE.notebook) return VRE.notebook.badge(x, app, cx, cy, S, B); /* (2.70.0: the Notebook style, drawn as the owner draws: 29-notebook.js) */
      if (B.vial && VRE.water) return VRE.water.drawVial(x, app, cx, cy, S, B); /* (2.66.0: the Water style's sealed vial: 28-water.js) */
      if (B.sketch) { const key = sketch(x, app, cx, cy, S, B); if (x.canvas) { x.canvas.badge = key; x.canvas.sketch = true; } return key; }
      const h = S / 2, a = cx - h, b = cy - h, R = S * (B.round != null ? B.round : 0.3), D = B.plate ? B.depth || 0 : 0, tint = VRE.styleTint(app);
      const P = B.plate ? PLATES[B.plate](app) : null;
      if (P) {
        // 1 and 2: the edge, one plate's thickness lower, casting the shadow on the tile (or, in Neon, the glow)
        x.save();
        if (B.glow) { x.shadowColor = tint; x.shadowBlur = B.glow; } else if (B.ground) { x.shadowColor = 'rgba(0,0,0,' + B.ground + ')'; x.shadowBlur = S * 0.1; x.shadowOffsetY = S * 0.04; }
        rr(x, a, b + D, S, S, R); x.fillStyle = P.edge; x.fill(); x.restore();
        // 3: the face
        const g = x.createLinearGradient(a + S * 0.2, b, a + S * 0.8, b + S); g.addColorStop(0, P.top); if (P.mid) g.addColorStop(0.5, P.mid); g.addColorStop(1, P.bottom); /* (lit from above and a little to the left: the gradient runs on a slant) */
        rr(x, a, b, S, S, R); x.fillStyle = g; x.fill();
        x.save(); rr(x, a, b, S, S, R); x.clip();
        // 4: the bevel, light on the upper rim and shade on the lower
        if (B.bevel) { const bv = x.createLinearGradient(0, b, 0, b + S); bv.addColorStop(0, 'rgba(255,255,255,' + B.bevel + ')'); bv.addColorStop(0.45, 'rgba(255,255,255,0)'); bv.addColorStop(1, 'rgba(0,0,0,' + B.bevel * 0.6 + ')'); rr(x, a + 2, b + 2, S - 4, S - 4, Math.max(2, R - 2)); x.lineWidth = Math.max(2, S * 0.022); x.strokeStyle = bv; x.stroke(); }
        // 5: the gloss, a curved sheet of light over the upper half
        if (B.gloss) { const gl = x.createLinearGradient(0, b, 0, b + S * 0.5); gl.addColorStop(0, 'rgba(255,255,255,' + B.gloss + ')'); gl.addColorStop(1, 'rgba(255,255,255,0)'); x.beginPath(); x.moveTo(a, b); x.lineTo(a + S, b); x.lineTo(a + S, b + S * 0.36); x.quadraticCurveTo(cx, b + S * 0.56, a, b + S * 0.36); x.closePath(); x.fillStyle = gl; x.fill(); }
        x.restore();
        // Neon: a lit rim in the app's colour round the dark plate
        if (B.rimApp) { x.save(); x.shadowColor = tint; x.shadowBlur = B.glow || 10; rr(x, a + 1.5, b + 1.5, S - 3, S - 3, Math.max(2, R - 1.5)); x.lineWidth = B.rimApp; x.strokeStyle = tint; x.stroke(); x.restore(); }
      }
      // 6: the sign. A halo behind it, then the sign with its own shadow on the plate (or its own glow)
      const key = VRE.icons ? VRE.icons.keyOf(app) : '', k = B.k || (S / 100) * 0.68, w = B.glyphW || 9, col = val(B.glyph, app) || '#ffffff';
      if (key) {
        if (B.halo) { x.save(); x.globalAlpha = B.halo; VRE.icons.draw(x, key, cx, cy, k, val(B.haloColour, app) || col, w * 2.8); x.restore(); }
        x.save();
        if (B.glyphGlow) { x.shadowColor = tint; x.shadowBlur = B.glyphGlow; } else if (B.glyphShadow) { x.shadowColor = 'rgba(0,0,0,' + B.glyphShadow + ')'; x.shadowBlur = S * 0.035; x.shadowOffsetY = S * 0.028; }
        VRE.icons.draw(x, key, cx, cy, k, col, w); x.restore();
      } else { // an app with no drawing of ours keeps its own sign, with the same shadow
        x.save(); if (B.glyphShadow) { x.shadowColor = 'rgba(0,0,0,' + B.glyphShadow + ')'; x.shadowBlur = S * 0.035; x.shadowOffsetY = S * 0.028; }
        x.fillStyle = col; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = (/[\u0000-ÿ]/.test(app.icon[0]) ? '700 ' : '') + Math.round(S * 0.52) + 'px system-ui, sans-serif'; x.fillText(app.icon, cx, cy + S * 0.04); x.restore();
      }
      if (x.canvas) x.canvas.badge = key; /* (what the tile's picture carries: which drawing its badge is, for the checks) */
      return key;
    };
    VRE.badge = { draw, plates: Object.keys(PLATES) };
  }
