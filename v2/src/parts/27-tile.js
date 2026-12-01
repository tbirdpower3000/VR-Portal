  // ---------- tile layers: the ground of a tile, built up in layers ----------
  // (2.65.0; the owner: "can we make the background tiles look more polished, add a few layers for it".) A tile was a
  // shadow, a two-colour ground, a sheen and a rim. These layers go between them, each lit from above as the badge is:
  //   contact   a second, tight shadow under the soft one     (held just off the room, not floating vaguely)
  //   grain     a fine speckle, like paper or frosted glass    (a surface, not a flat colour)
  //   glow      the app's colour, soft, behind the badge       (ties the tile to its app)
  //   wash      the app's colour, pooling towards the foot   (blends the tile with its badge)
  //   vignette  darker towards the edges                       (the tile reads as gently curved)
  //   lip       a dark line along the inside of the bottom     (the tile has a thickness)
  //   spec      a bright line where the top edge meets light   (drawn last, over the rim)
  // A style says which it wants, and how strong, in VRE.styles[..].tile.layers; a layer it leaves out is not drawn,
  // so Plain stays flat. Drawn once into the tile's picture: nothing is added to each frame.
  //   VRE.tileLayers.contact(x, T, box)            first of all, before the soft shadow
  //   VRE.tileLayers.under(x, app, T, box, badgeY)  after the ground and sheen, before the rim
  //   VRE.tileLayers.over(x, T, box)               after the rim
  //   box = { a, b, w, h, r, rr }   the tile's rectangle, its corner, and the function that traces a rounded box
  {
    const seeded = (name) => { let h = 2166136261; for (const ch of String(name)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; };
    const L = (T) => T.layers || {};
    VRE.tileLayers = {
      contact(x, T, B) {
        const c = L(T).contact; if (!c) return;
        x.save(); x.shadowColor = 'rgba(0,0,0,' + c + ')'; x.shadowBlur = 5; x.shadowOffsetY = 3; B.rr(B.a + 6, B.b + 6, B.w - 12, B.h - 6, B.r); x.fillStyle = 'rgba(0,0,0,' + c * 0.5 + ')'; x.fill(); x.restore();
        x.save(); x.globalCompositeOperation = 'destination-out'; B.rr(B.a, B.b, B.w, B.h, B.r); x.fillStyle = '#000'; x.fill(); x.restore(); /* (only what falls outside the tile is kept: a see-through tile stays as see-through as it was) */
      },
      under(x, app, T, B, badgeY) {
        const Y = L(T); if (!Y.grain && !Y.glow && !Y.vignette && !Y.lip && !Y.wash && !Y.ruled) return;
        x.save(); B.rr(B.a, B.b, B.w, B.h, B.r); x.clip();
        if (Y.grain) { const rnd = seeded(app.name), n = Math.round(B.w * B.h * 0.012); for (let i = 0; i < n; i++) { const v = rnd() < 0.5; x.fillStyle = v ? 'rgba(255,255,255,' + Y.grain + ')' : 'rgba(0,0,0,' + Y.grain + ')'; x.fillRect(B.a + rnd() * B.w, B.b + rnd() * B.h, 2, 2); } }
        if (Y.ruled && VRE.notebook) { x.restore(); VRE.notebook.ruled(x, B); x.save(); B.rr(B.a, B.b, B.w, B.h, B.r); x.clip(); } /* (2.70.0: a ruled page: 29-notebook.js) */
        if (Y.wash) { const ws = x.createLinearGradient(0, B.b + B.h * 0.25, 0, B.b + B.h); ws.addColorStop(0, VRE.tone(app.color, 0.55, 0.45, 0)); ws.addColorStop(1, VRE.tone(app.color, 0.55, 0.45, Y.wash, -12)); x.fillStyle = ws; x.fillRect(B.a, B.b, B.w, B.h); } /* (2.65.0: the app's colour pooling towards the foot of its tile, so tile and badge are one piece) */
        if (Y.glow) { const cx = B.a + B.w / 2, gl = x.createRadialGradient(cx, badgeY, 10, cx, badgeY, B.w * 0.42); gl.addColorStop(0, VRE.styleTint(app, Y.glow)); gl.addColorStop(1, VRE.styleTint(app, 0)); x.fillStyle = gl; x.fillRect(B.a, B.b, B.w, B.h); }
        if (Y.vignette) { const cx = B.a + B.w / 2, cy = B.b + B.h * 0.42, vg = x.createRadialGradient(cx, cy, B.h * 0.35, cx, cy, B.w * 0.62); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,' + Y.vignette + ')'); x.fillStyle = vg; x.fillRect(B.a, B.b, B.w, B.h); }
        if (Y.lip) { const lp = x.createLinearGradient(0, B.b + B.h - 22, 0, B.b + B.h); lp.addColorStop(0, 'rgba(0,0,0,0)'); lp.addColorStop(1, 'rgba(0,0,0,' + Y.lip + ')'); x.fillStyle = lp; x.fillRect(B.a, B.b + B.h - 22, B.w, 22); }
        x.restore();
      },
      over(x, T, B) {
        if (x.canvas) x.canvas.layers = Object.keys(L(T)).filter((k) => L(T)[k]).join(); /* (which layers the picture has: for the checks) */
        if (L(T).holes && VRE.notebook) VRE.notebook.holes(x, B); /* (2.70.0: holes punched through the page) */
        const s = L(T).spec; if (!s) return;
        x.save(); B.rr(B.a, B.b, B.w, B.h, B.r); x.clip();
        const sp = x.createLinearGradient(B.a, 0, B.a + B.w, 0); sp.addColorStop(0, 'rgba(255,255,255,0)'); sp.addColorStop(0.3, 'rgba(255,255,255,' + s + ')'); sp.addColorStop(0.7, 'rgba(255,255,255,' + s + ')'); sp.addColorStop(1, 'rgba(255,255,255,0)');
        x.beginPath(); x.moveTo(B.a + B.r, B.b + 5); x.lineTo(B.a + B.w - B.r, B.b + 5); x.lineWidth = 3; x.lineCap = 'round'; x.strokeStyle = sp; x.stroke(); x.restore();
      },
    };
  }
