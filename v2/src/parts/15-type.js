  // ---------- type: the lettering ----------
  // Until 2.44.0 every sign asked for a face that was never loaded, so the phone's own was used, and nearly all of it
  // in the heaviest weight. Now one face is shipped with the engine and loaded by it: Inter (SIL Open Font License; see
  // fonts/), made for screens, in two weights: medium for running words, semibold for names and titles. No heavier
  // weight is used: at the sizes read through a lens, bold letters fill in and run together.
  //   VRE.type.stack     the family to draw with: Inter, then the phone's own if it could not be had
  //   VRE.type.font(weight, px) -> a canvas font string, the weight held to 500 or 600
  //   VRE.type.ready     settles when the face is in (or could not be had): draw again then
  //   VRE.type.track(ctx, em)   letter spacing, where the browser can do it (a little tighter for large words,
  //                             a little wider for small capitals); elsewhere it does nothing
  {
    const SELF = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || '';
    const base = SELF ? new URL('../fonts/', SELF).href : 'fonts/', FACE = 'Inter';
    const T = { face: FACE, base, stack: '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif', loaded: false, failed: '', weights: [500, 600] };
    T.font = (weight, px) => (weight >= 600 ? 600 : 500) + ' ' + Math.round(px) + 'px ' + T.stack;
    T.track = (x, em) => { try { if ('letterSpacing' in x) x.letterSpacing = em ? (em * 100).toFixed(1) / 100 + 'em' : '0px'; } catch (e) {} };
    T.ready = (async () => {
      try {
        if (typeof FontFace === 'undefined' || !document.fonts) throw new Error('this browser cannot load a face from a page');
        const faces = T.weights.map((w) => new FontFace(FACE, 'url(' + base + 'inter-latin-' + w + '.woff2) format("woff2")', { weight: String(w), style: 'normal', display: 'swap' }));
        const got = await Promise.all(faces.map((f) => f.load()));
        got.forEach((f) => document.fonts.add(f));
        T.loaded = true;
      } catch (e) { T.failed = String((e && e.message) || e).slice(0, 100); }
      return T.loaded;
    })();
    VRE.type = T;
  }
