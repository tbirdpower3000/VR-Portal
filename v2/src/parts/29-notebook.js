  // ---------- notebook: a style drawn the way the owner draws ----------
  // (2.70.0; from a photograph of the owner's own drawings in a ruled spiral notebook, "can we have this be its own
  // separate style instead of replacing the other".) What the drawings do, and so what this does:
  //   - the page: off-white ruled paper, pale blue lines, a red margin, holes punched down the left (through which,
  //     here, the room shows);
  //   - the pen goes over a line twice, a little off the first time (the boat's hull, the clouds);
  //   - lines wobble gently and run on past their end; a closed shape overlaps where it meets itself (the clouds);
  //   - shading is loose diagonal strokes, not a fill (the sea, the sand); a small filled part is pressed solid;
  //   - ink, no colour plates: each sign in a dark ballpoint ink of its app's hue (the brown pen), names hand-printed.
  // The signs are the same line drawings as every other style (14-icons.js), drawn through a pen that turns each
  // straight line, arc and curve into a hand's line. The wobble is seeded by the app's name: the same every time.
  //   VRE.pen(ctx, seed, { amp, passes })   a drawing surface that draws like a hand (give it to VRE.icons.draw)
  //   VRE.notebook.ruled(x, B)  the ruled page        VRE.notebook.holes(x, B)  the punched holes
  //   VRE.notebook.badge(x, app, cx, cy, S, B)        a sign in ink with hatched shade under it
  {
    const seeded = (name) => { let h = 2166136261; for (const ch of String(name)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; };
    VRE.pen = function (real, seed, o) {
      o = o || {}; const rnd = typeof seed === 'function' ? seed : seeded(seed), AMP = o.amp != null ? o.amp : 1.6, PASSES = o.passes || 2;
      let subs = [], cur = null;
      const add = (x, y) => { if (!cur) { cur = { pts: [[x, y]], closed: false }; subs.push(cur); return; } const p = cur.pts[cur.pts.length - 1], d = Math.hypot(x - p[0], y - p[1]), n = Math.max(1, Math.ceil(d / 5)); for (let i = 1; i <= n; i++) cur.pts.push([p[0] + ((x - p[0]) * i) / n, p[1] + ((y - p[1]) * i) / n]); };
      const curve = (fx, n) => { for (let i = 0; i <= n; i++) { const q = fx(i / n); add(q[0], q[1]); } };
      // a hand's line through the points: a slow wobble along its length, running on past its ends
      const trace = (pts, closed, amp, ph, ov) => {
        if (pts.length < 2) return;
        const P = pts.slice(); if (closed) P.push(P[1] || P[0]);
        const a = P[0], b = P[1], y = P[P.length - 2], z = P[P.length - 1], la = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, lz = Math.hypot(z[0] - y[0], z[1] - y[1]) || 1;
        if (!closed) P.unshift([a[0] - ((b[0] - a[0]) / la) * ov * 0.6, a[1] - ((b[1] - a[1]) / la) * ov * 0.6]);
        P.push([z[0] + ((z[0] - y[0]) / lz) * ov, z[1] + ((z[1] - y[1]) / lz) * ov]);
        let s = 0; real.beginPath();
        P.forEach((p, i) => { if (i) s += Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]); const dx = amp * (Math.sin(s * 0.08 + ph[0]) + 0.45 * Math.sin(s * 0.21 + ph[1])), dy = amp * (Math.sin(s * 0.07 + ph[2]) + 0.45 * Math.sin(s * 0.19 + ph[3])); if (i) real.lineTo(p[0] + dx, p[1] + dy); else real.moveTo(p[0] + dx, p[1] + dy); });
        real.stroke();
      };
      const exact = () => { real.beginPath(); subs.forEach((sp) => { sp.pts.forEach((p, i) => (i ? real.lineTo(p[0], p[1]) : real.moveTo(p[0], p[1]))); if (sp.closed) real.closePath(); }); };
      const own = {
        beginPath() { subs = []; cur = null; },
        moveTo(x, y) { cur = null; add(x, y); },
        lineTo(x, y) { add(x, y); },
        closePath() { if (cur) { cur.closed = true; cur = null; } },
        arc(cx, cy, r, a0, a1, ccw) { let d = a1 - a0; if (ccw) { if (d > 0) d -= Math.PI * 2; } else if (d < 0) d += Math.PI * 2; d = Math.max(-Math.PI * 2, Math.min(Math.PI * 2, d)); const full = Math.abs(d) >= Math.PI * 2 - 1e-3; curve((t) => [cx + Math.cos(a0 + d * t) * r, cy + Math.sin(a0 + d * t) * r], Math.max(8, Math.ceil((Math.abs(d) * r) / 5))); if (full && cur) { cur.closed = true; cur = null; } },
        ellipse(cx, cy, rx, ry, rot, a0, a1, ccw) { let d = a1 - a0; if (ccw) { if (d > 0) d -= Math.PI * 2; } else if (d < 0) d += Math.PI * 2; const c = Math.cos(rot), s = Math.sin(rot); curve((t) => { const u = a0 + d * t, px = Math.cos(u) * rx, py = Math.sin(u) * ry; return [cx + px * c - py * s, cy + px * s + py * c]; }, Math.max(10, Math.ceil((Math.abs(d) * Math.max(rx, ry)) / 5))); },
        quadraticCurveTo(qx, qy, x, y) { const p = cur ? cur.pts[cur.pts.length - 1] : [qx, qy]; curve((t) => [(1 - t) * (1 - t) * p[0] + 2 * (1 - t) * t * qx + t * t * x, (1 - t) * (1 - t) * p[1] + 2 * (1 - t) * t * qy + t * t * y], 12); },
        arcTo(x1, y1) { add(x1, y1); }, /* (a hand does not round a box's corner the way a machine does) */
        stroke() {
          const lw = real.lineWidth, al = real.globalAlpha;
          for (let k = 0; k < PASSES; k++) { const ph = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28, rnd() * 6.28]; real.lineWidth = k ? lw * 0.7 : lw; real.globalAlpha = al * (k ? 0.7 : 1); subs.forEach((sp) => trace(sp.pts, sp.closed, AMP * (k ? 1.7 : 1), ph, 3 + rnd() * 3)); }
          real.lineWidth = lw; real.globalAlpha = al;
        },
        fill() { // a small part pressed solid; a larger one hatched, the way the sea is shaded
          let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; subs.forEach((sp) => sp.pts.forEach((p) => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }));
          if (x1 - x0 < 18 && y1 - y0 < 18) { const fs = real.fillStyle; real.fillStyle = real.strokeStyle; exact(); real.fill(); real.fillStyle = fs; return; }
          real.save(); exact(); real.clip(); const lw = real.lineWidth; real.lineWidth = lw * 0.5;
          for (let t = x0 - (y1 - y0); t < x1 + 6; t += 7) { real.beginPath(); real.moveTo(t + rnd() * 1.5, y1 + 2); real.lineTo(t + (y1 - y0) + 4 + rnd() * 1.5, y0 - 2); real.stroke(); }
          real.lineWidth = lw; real.restore();
        },
      };
      return new Proxy({}, { get: (t, k) => (k in own ? own[k] : typeof real[k] === 'function' ? real[k].bind(real) : real[k]), set: (t, k, v) => { real[k] = v; return true; } });
    };
    const INK = '#2a2a35';
    VRE.notebook = {
      ruled(x, B) { // pale blue rules, a red margin
        x.save(); B.rr(B.a, B.b, B.w, B.h, B.r); x.clip();
        x.strokeStyle = 'rgba(110,145,185,0.42)'; x.lineWidth = 2; for (let y = B.b + 44; y < B.b + B.h - 6; y += 30) { x.beginPath(); x.moveTo(B.a, y); x.lineTo(B.a + B.w, y); x.stroke(); }
        x.strokeStyle = 'rgba(214,92,86,0.62)'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(B.a + 66, B.b); x.lineTo(B.a + 66, B.b + B.h); x.stroke();
        x.restore();
      },
      holes(x, B) { // punched through the page, so the room shows; a faint edge round each
        [0.2, 0.5, 0.8].forEach((f) => { const cx = B.a + 30, cy = B.b + B.h * f;
          x.save(); x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.arc(cx, cy, 10, 0, Math.PI * 2); x.fill(); x.restore();
          x.beginPath(); x.arc(cx, cy, 11, 0, Math.PI * 2); x.strokeStyle = 'rgba(120,110,95,0.45)'; x.lineWidth = 2; x.stroke(); });
      },
      badge(x, app, cx, cy, S, B) {
        const rnd = seeded(app.name), key = VRE.icons ? VRE.icons.keyOf(app) : '', ink = VRE.tone(app.color, 0.55, 0.30);
        // a little hatched shade under the sign, as under the boat
        x.save(); x.strokeStyle = 'rgba(42,42,53,0.42)'; x.lineWidth = 3; x.lineCap = 'round';
        let sx = cx - S * 0.38; /* (strokes of uneven length, slant and gap, a few long, as the sea is shaded) */
        while (sx < cx + S * 0.34) { const len = S * (0.05 + rnd() * rnd() * 0.16), ang = -0.55 - rnd() * 0.45, sy = cy + S * 0.47 + (rnd() - 0.5) * S * 0.06; x.beginPath(); x.moveTo(sx, sy); x.quadraticCurveTo(sx + Math.cos(ang) * len * 0.5 + rnd() * 2, sy + Math.sin(ang) * len * 0.5, sx + Math.cos(ang) * len, sy + Math.sin(ang) * len); x.stroke(); sx += S * (0.035 + rnd() * 0.07); }
        x.restore();
        if (key) VRE.icons.draw(VRE.pen(x, rnd, { amp: 1.7 }), key, cx, cy, (S / 100) * 0.74, ink, B.glyphW || 7);
        else { x.save(); x.fillStyle = INK; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = Math.round(S * 0.5) + 'px system-ui, sans-serif'; x.fillText(app.icon, cx, cy); x.restore(); }
        if (x.canvas) { x.canvas.badge = key; x.canvas.notebook = true; }
        return key;
      },
    };
  }
