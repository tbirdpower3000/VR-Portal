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
  //   VRE.badge.draw(x, app, cx, cy, S, B)   draw app's badge, S pixels across, centred on cx, cy, as B says
  {
    const rr = (x, a, b, w, h, r) => { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); };
    const val = (v, app) => (typeof v === 'function' ? v(app) : v);
    // the plate's colours, from the app's own colour brought to one strength and lightness (so a row sits together)
    const PLATES = {
      app: (app) => ({ top: VRE.tone(app.color, 0.56, 0.62), bottom: VRE.tone(app.color, 0.62, 0.40), edge: VRE.tone(app.color, 0.55, 0.22) }),
      flat: (app) => ({ top: VRE.tone(app.color, 0.55, 0.45), bottom: VRE.tone(app.color, 0.55, 0.45), edge: VRE.tone(app.color, 0.55, 0.45) }),
      frost: () => ({ top: 'rgba(255,255,255,0.34)', bottom: 'rgba(255,255,255,0.14)', edge: 'rgba(0,0,0,0.26)' }),
      dark: () => ({ top: 'rgba(16,20,30,0.96)', bottom: 'rgba(4,6,10,0.96)', edge: 'rgba(0,0,0,0.9)' }),
    };
    const draw = (x, app, cx, cy, S, B) => {
      B = B || {};
      const h = S / 2, a = cx - h, b = cy - h, R = S * (B.round != null ? B.round : 0.3), D = B.plate ? B.depth || 0 : 0, tint = VRE.styleTint(app);
      const P = B.plate ? PLATES[B.plate](app) : null;
      if (P) {
        // 1 and 2: the edge, one plate's thickness lower, casting the shadow on the tile (or, in Neon, the glow)
        x.save();
        if (B.glow) { x.shadowColor = tint; x.shadowBlur = B.glow; } else if (B.ground) { x.shadowColor = 'rgba(0,0,0,' + B.ground + ')'; x.shadowBlur = S * 0.1; x.shadowOffsetY = S * 0.04; }
        rr(x, a, b + D, S, S, R); x.fillStyle = P.edge; x.fill(); x.restore();
        // 3: the face
        const g = x.createLinearGradient(0, b, 0, b + S); g.addColorStop(0, P.top); g.addColorStop(1, P.bottom);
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
