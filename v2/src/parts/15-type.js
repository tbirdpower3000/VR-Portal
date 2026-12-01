  // ---------- type: the lettering ----------
  // Until 2.44.0 every sign asked for a face that was never loaded, so the phone's own was used, and nearly all of it
  // in the heaviest weight. Now one face is shipped with the engine and loaded by it: Inter (SIL Open Font License; see
  // fonts/), made for screens, in two weights: medium for running words, semibold for names and titles. No heavier
  // weight is used: at the sizes read through a lens, bold letters fill in and run together.
  //   VRE.type.stack     the family to draw with: Inter, then the phone's own if it could not be had
  //   VRE.type.font(weight, px) -> a canvas font string, the weight held to 500 or 600
  //   VRE.type.ready     settles when the face is in (or could not be had): draw again then
  // (2.68.0; the owner: "can we make the font look hand drawn in the paper one".) A second face, Patrick Hand (SIL Open
  // Font License; see fonts/), hand-printed but plain to read, one weight. A style that says hand: true (Paper) has
  // every word drawn in it while it is the style: names, headings, windows. Every other style keeps Inter. If it cannot
  // be had, Inter is used.
  //   VRE.type.useHand(on)   draw in the hand-printed face (on) or Inter; setStyle calls it; returns whether it is in use
  //   VRE.type.hand          { stack, loaded, failed, on }
  //   VRE.type.track(ctx, em)   letter spacing, where the browser can do it (a little tighter for large words,
  //                             a little wider for small capitals); elsewhere it does nothing
  {
    const SELF = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || '';
    const base = SELF ? new URL('../fonts/', SELF).href : 'fonts/', FACE = 'Inter';
    const T = { face: FACE, base, stack: '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif', loaded: false, failed: '', weights: [500, 600] };
    const INTER = T.stack, HAND = '"Patrick Hand", "Inter", system-ui, -apple-system, "Segoe UI", sans-serif';
    T.hand = { stack: HAND, loaded: false, failed: '', on: false };
    T.useHand = (on) => { T.hand.on = !!on; T.stack = on ? HAND : INTER; return T.hand.on; };
    T.font = (weight, px) => (T.hand.on ? 400 : weight >= 600 ? 600 : 500) + ' ' + Math.round(px) + 'px ' + T.stack; /* (the hand face has one weight: a heavier one asked for would be made up by the browser) */
    T.track = (x, em) => { try { if ('letterSpacing' in x) x.letterSpacing = em ? (em * 100).toFixed(1) / 100 + 'em' : '0px'; } catch (e) {} };
    T.ready = (async () => {
      try {
        if (typeof FontFace === 'undefined' || !document.fonts) throw new Error('this browser cannot load a face from a page');
        const faces = T.weights.map((w) => new FontFace(FACE, 'url(' + base + 'inter-latin-' + w + '.woff2) format("woff2")', { weight: String(w), style: 'normal', display: 'swap' }));
        const got = await Promise.all(faces.map((f) => f.load()));
        got.forEach((f) => document.fonts.add(f));
        T.loaded = true;
      } catch (e) { T.failed = String((e && e.message) || e).slice(0, 100); }
      try { const h = new FontFace('Patrick Hand', 'url(' + base + 'patrick-hand-latin-400.woff2) format("woff2")', { weight: '400', style: 'normal', display: 'swap' }); document.fonts.add(await h.load()); T.hand.loaded = true; } catch (e) { T.hand.failed = String((e && e.message) || e).slice(0, 100); }
      return T.loaded;
    })();
    VRE.type = T;
    T.useHand(!!(VRE.style && VRE.style.hand)); /* (a style kept from last time may be Paper) */
  }
