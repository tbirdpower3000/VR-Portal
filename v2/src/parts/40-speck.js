  // ---------- the speck finder: a small dark thing moving against the sky ----------
  // A drone far off is a few dark dots on a bright sky, too small for the recogniser to name. This finds such a speck
  // without one: it shrinks the camera's picture to 160 small pixels across, finds the plain bright sky in its upper
  // part, finds small dark spots with sky all round them, and keeps only the spots that move from look to look (a
  // dark mark on the lens, or a still bird on a wire, does not move, so it is left out). What it cannot do: it cannot
  // tell a drone from a high bird, or from anything else small and dark that crosses the sky; it only says "something
  // small is moving up there", so its sightings are named 'drone?' with a question mark. Head turning is not allowed
  // for here: when the head turns, a still speck moves across the picture as if it were flying, and a moving one may
  // seem still. The tracker's room directions handle that, after this has said where in the picture the speck is.
  //   const S = VRE.speck({ w: 160 })   w: how many small pixels across the shrunken picture is
  //   S.look(source, nowMs, near)  source, a video or a canvas; gives a list of sightings in the recogniser's own form,
  //                          { name: 'drone?', score, x, y, w, h, cx, cy }, all in parts of the picture (0..1).
  //                          near (2.96.0), { cx, cy } in parts of the picture or nothing: where the tracker expects the
  //                          speck it is already following. A spot there is given even if it has not moved in the picture:
  //                          a drone followed with the head stays near the middle of the picture, and was let go as still.
  //                          A new spot anywhere else must still move first (a mark on the lens never moves in the picture).
  // The sky (2.96.0): bright for its own height in this picture, not bright by a fixed number. A clear sky is a deeper
  // blue high up than near the horizon, and in a phone's picture its top can be darker than 110 of 255, where nothing
  // was found; now each row's sky is what is at least 0.8 of the brightness of that row's brighter quarter (never below
  // 60, never asked to be above 110).
  //   S.looks, S.ms (how long the last look took), S.found (sightings given, all told)
  VRE.speck = function (o) {
    o = o || {};
    const W = Math.max(16, Math.round(o.w || 160));
    // the numbers it goes by, in one place (so they can be tuned without reading the rest)
    const SKY_PART = 0.7; /* (the sky is looked for in the upper 70% of the picture only) */
    const SKY_BRIGHT = 110, SKY_FLOOR = 60, SKY_SHARE = 0.8; /* (sky is at least 0.8 of the brightness of the upper part's brighter quarter, between 60 and 110 of 255) */
    const SKY_EVEN = 12; /* (and differs from its neighbours by no more than this: plain sky, not a tree or a roof) */
    const DARKER = 25; /* (a spot is at least this much darker than the sky round it) */
    const AREA_MIN = 1, AREA_MAX = 40; /* (a spot is 1 to 40 small pixels: bigger is a cloud's edge or a bird close by) */
    const PATCH_MAX = 120; /* (a patch of not-sky bigger than this is not looked at for spots at all) */
    const MATCH = 12; /* (a spot is the same spot as last look's if it is within this many small pixels) */
    const MOVED = 1.5; /* (and it counts as moving if it has gone this far over the last looks) */
    const BACK = 4; /* (how many looks back the move is measured over) */
    const MAX = 16; /* (spots kept from one look; more than this and the rest are let go) */
    const S = { looks: 0, ms: 0, found: 0 };
    // kept between looks (nothing new is made for each picture, except what the browser makes inside getImageData)
    let cv = null, cx2 = null, H = 0, lum = null, sky = null, seen = null, stack = null, comp = null;
    const hist = new Uint32Array(256), rowCut = new Uint8Array(4096); /* (how many small pixels of a row at each brightness; each row's sky cut) */
    const out = [], pool = [];
    for (let i = 0; i < MAX; i++) pool.push({ name: 'drone?', score: 0, x: 0, y: 0, w: 0, h: 0, cx: 0, cy: 0 });
    // the spots of this look: where, how big, how dark
    const spots = []; for (let i = 0; i < MAX; i++) spots.push({ x: 0, y: 0, bw: 0, bh: 0, contrast: 0, track: -1 });
    let nSpots = 0;
    // the spots followed from look to look: their last few places (a ring of BACK + 1 places each)
    const tracks = [];
    for (let i = 0; i < MAX; i++) tracks.push({ live: false, held: 0, hx: new Float32Array(BACK + 1), hy: new Float32Array(BACK + 1), head: 0, used: false });
    // the size of the shrunken picture: made once, and again only if the camera's shape changes
    const fit = (sw, sh) => {
      const h = Math.max(8, Math.round((W * sh) / sw));
      if (cv && h === H) return true;
      if (!cv) {
        if (typeof document === 'undefined') return false;
        cv = document.createElement('canvas'); cv.width = W;
        cx2 = cv.getContext('2d', { willReadFrequently: true }); /* (it is read every look: tell the browser so it keeps it in memory, not on the graphics chip) */
        if (!cx2) { cv = null; return false; }
      }
      H = h; cv.height = H;
      lum = new Uint8Array(W * H); sky = new Uint8Array(W * H); seen = new Uint8Array(W * H); stack = new Int32Array(W * H); comp = new Int32Array(W * H);
      for (let i = 0; i < MAX; i++) tracks[i].live = false; /* (a new shape of picture: what was followed no longer lines up) */
      return true;
    };
    // the spots of this picture: plain sky first, then the dark patches inside it
    const findSpots = () => {
      const top = Math.floor(H * SKY_PART);
      // how bright each small pixel is (the usual weights for red, green and blue as the eye sees them)
      const px = cx2.getImageData(0, 0, W, H).data;
      for (let i = 0, j = 0; i < W * H; i++, j += 4) lum[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;
      // how bright the sky is at each height: the brightness three quarters of the way up each row's small pixels
      for (let y = 0; y < top && y < 4096; y++) { hist.fill(0); for (let x = 0; x < W; x++) hist[lum[y * W + x]]++;
        let q = 0, at = Math.floor(W * 0.75), b75 = 255; for (let v = 0; v < 256; v++) { q += hist[v]; if (q > at) { b75 = v; break; } }
        rowCut[y] = Math.max(SKY_FLOOR, Math.min(SKY_BRIGHT, Math.round(b75 * SKY_SHARE))); }
      // plain sky: bright, and even with the small pixels beside it
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x; let ok = y < top && lum[i] >= rowCut[y];
        if (ok) {
          const v = lum[i];
          if (x > 0 && Math.abs(v - lum[i - 1]) > SKY_EVEN) ok = false;
          else if (x < W - 1 && Math.abs(v - lum[i + 1]) > SKY_EVEN) ok = false;
          else if (y > 0 && Math.abs(v - lum[i - W]) > SKY_EVEN) ok = false;
          else if (y < H - 1 && Math.abs(v - lum[i + W]) > SKY_EVEN) ok = false;
        }
        sky[i] = ok ? 1 : 0; seen[i] = 0;
      }
      // each patch of not-sky in the sky part, filled out from one small pixel to the ones joined to it
      nSpots = 0;
      for (let y0 = 1; y0 < top - 1; y0++) for (let x0 = 1; x0 < W - 1; x0++) {
        const i0 = y0 * W + x0; if (sky[i0] || seen[i0]) continue;
        let sp = 0, n = 0, inside = true, x1 = x0, x2 = x0, y1 = y0, y2 = y0;
        stack[sp++] = i0; seen[i0] = 1;
        while (sp > 0) {
          const i = stack[--sp], x = i % W, y = (i / W) | 0;
          if (n < PATCH_MAX) comp[n] = i; n++;
          if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y;
          if (x === 0 || x === W - 1 || y === 0 || y >= top - 1) { inside = false; } /* (it reaches the edge of the sky part: not sky on all sides) */
          if (x > 0 && !sky[i - 1] && !seen[i - 1] && y < top) { seen[i - 1] = 1; stack[sp++] = i - 1; }
          if (x < W - 1 && !sky[i + 1] && !seen[i + 1] && y < top) { seen[i + 1] = 1; stack[sp++] = i + 1; }
          if (y > 0 && !sky[i - W] && !seen[i - W]) { seen[i - W] = 1; stack[sp++] = i - W; }
          if (y < top - 1 && !sky[i + W] && !seen[i + W]) { seen[i + W] = 1; stack[sp++] = i + W; }
        }
        if (!inside || n > PATCH_MAX || nSpots >= MAX) continue;
        // the ring of sky round the patch, one small pixel out from the box that holds it: all of it must be sky
        let sum = 0, cnt = 0, ringOk = true;
        for (let y = y1 - 1; y <= y2 + 1 && ringOk; y++) for (let x = x1 - 1; x <= x2 + 1; x++) {
          if (y !== y1 - 1 && y !== y2 + 1 && x !== x1 - 1 && x !== x2 + 1) continue;
          const i = y * W + x; if (!sky[i]) { ringOk = false; break; } sum += lum[i]; cnt++;
        }
        if (!ringOk || !cnt) continue;
        const ring = sum / cnt, cut = ring - DARKER;
        // the spot itself: the small pixels of the patch clearly darker than that ring (the rest is its soft edge)
        let a = 0, wx = 0, wy = 0, wt = 0, darkest = 255, sx1 = W, sx2 = -1, sy1 = H, sy2 = -1;
        for (let k = 0; k < n; k++) {
          const i = comp[k], v = lum[i]; if (v > cut) continue;
          const x = i % W, y = (i / W) | 0, wgt = ring - v; /* (darker pixels pull the centre harder) */
          a++; wx += (x + 0.5) * wgt; wy += (y + 0.5) * wgt; wt += wgt; if (v < darkest) darkest = v;
          if (x < sx1) sx1 = x; if (x > sx2) sx2 = x; if (y < sy1) sy1 = y; if (y > sy2) sy2 = y;
        }
        if (a < AREA_MIN || a > AREA_MAX || wt <= 0) continue;
        const s = spots[nSpots++]; s.x = wx / wt; s.y = wy / wt; s.bw = sx2 - sx1 + 1; s.bh = sy2 - sy1 + 1; s.contrast = ring - darkest; s.track = -1;
      }
    };
    // each spot to the nearest spot followed from the last looks (the closest pairs first, so two near spots do not swap)
    const follow = () => {
      for (let t = 0; t < MAX; t++) tracks[t].used = false;
      for (;;) {
        let best = MATCH * MATCH, bs = -1, bt = -1;
        for (let s = 0; s < nSpots; s++) {
          if (spots[s].track >= 0) continue;
          for (let t = 0; t < MAX; t++) {
            const T = tracks[t]; if (!T.live || T.used) continue;
            const dx = spots[s].x - T.hx[T.head], dy = spots[s].y - T.hy[T.head], d = dx * dx + dy * dy;
            if (d <= best) { best = d; bs = s; bt = t; }
          }
        }
        if (bs < 0) break;
        const T = tracks[bt]; T.used = true; spots[bs].track = bt;
        T.head = (T.head + 1) % (BACK + 1); T.hx[T.head] = spots[bs].x; T.hy[T.head] = spots[bs].y; T.held++;
      }
      // a followed spot not seen this look is let go; a new spot starts to be followed
      for (let t = 0; t < MAX; t++) if (tracks[t].live && !tracks[t].used) tracks[t].live = false;
      for (let s = 0; s < nSpots; s++) {
        if (spots[s].track >= 0) continue;
        for (let t = 0; t < MAX; t++) {
          const T = tracks[t]; if (T.live) continue;
          T.live = true; T.used = true; T.held = 1; T.head = 0; T.hx[0] = spots[s].x; T.hy[0] = spots[s].y; spots[s].track = t; break;
        }
      }
    };
    S.look = (source, nowMs, near) => {
      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      out.length = 0; S.looks++;
      try {
        const sw = (source && (source.videoWidth || source.width)) || 0, sh = (source && (source.videoHeight || source.height)) || 0;
        if (!(sw > 0 && sh > 0) || !fit(sw, sh)) return out; /* (no picture yet: nothing to find, and nothing thrown) */
        cx2.drawImage(source, 0, 0, W, H);
        findSpots(); follow();
        for (let s = 0; s < nSpots && out.length < MAX; s++) {
          const sp = spots[s], T = tracks[sp.track]; if (!T) continue;
          const kept = !!near && near.cx >= 0 && near.cx <= 1 && Math.hypot(sp.x - near.cx * W, sp.y - near.cy * H) <= MATCH; /* (where the one followed should be) */
          if (!kept) {
            if (T.held < 2) continue; /* (seen once only: it cannot have moved yet) */
            const back = Math.min(BACK, T.held - 1), old = (T.head - back + BACK + 1) % (BACK + 1);
            const dx = T.hx[T.head] - T.hx[old], dy = T.hy[T.head] - T.hy[old];
            if (dx * dx + dy * dy < MOVED * MOVED) continue; /* (still: a mark on the lens, or something not flying) */
          }
          const c = Math.min(1, Math.max(0, (sp.contrast - DARKER) / 75)), held = Math.max(0, Math.min(1, (T.held - 2) / 6));
          const g = pool[out.length];
          g.score = Math.min(0.95, 0.3 + 0.4 * c + 0.25 * held); /* (clearer and longer held, more sure; never quite sure) */
          g.cx = sp.x / W; g.cy = sp.y / H;
          g.w = Math.max(0.03, (sp.bw + 2) / W); g.h = Math.max(0.03, (sp.bh + 2) / H);
          g.x = g.cx - g.w / 2; g.y = g.cy - g.h / 2;
          out.push(g);
        }
        S.found += out.length;
      } catch (e) {
        out.length = 0; /* (a picture the browser will not let us read, or one not ready: an empty list, never a fault) */
      } finally {
        S.ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
      }
      return out;
    };
    return S;
  };
