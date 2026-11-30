  // ---------- tuning: the numbers that set how the home feels, changed on the phone ----------
  // How long the ring must rest before it picks, how far the head must turn to count as bringing the ring to a thing,
  // how long a pinch is held before it carries, how much arm the brush needs: only the owner can judge these, and each
  // try used to cost a new version. Here each is a number with a name in plain words, a range worth trying and a
  // step; the home's Tuning window moves them, and the parts that use them read them at the moment of use.
  //   VRE.tune.list()          every number: { key, name, unit, def, min, max, step, feel, value }
  //   VRE.tune.get(key)        what it is now: what was kept, or its normal value when nothing was kept (or what
  //                            was kept is not a number in its range)
  //   VRE.tune.set(key, v)     kept within its range and on its step, remembered on this phone; gives back what was kept
  //   VRE.tune.reset(key)      back to normal (no key: all of them)
  //   VRE.tune.changed()       only those that are not at their normal value
  //   VRE.tune.line()          the same as a line of words for the report
  // Nothing kept means every number is its normal value, and the home behaves exactly as it did before this part.
  // (2.54.0: and Hand move, how far a thing held by a pinch goes for a move of the hand.)
  // The normal values here are the constants in the parts that use them (03-pointer.js, 11-paint.js): a check holds
  // the two together. Kept under one name in the phone's storage, 'vrTune': { rest: 800, ... }, only what was changed.
  VRE.tune = (function () {
    const KEY = 'vrTune';
    const DEFS = [
      { key: 'rest', name: 'Rest to pick', unit: 'ms', def: 1000, min: 600, max: 2000, step: 100, feel: 'Lower: a rest picks sooner, and more by accident. Higher: safer, and slower.' },
      { key: 'brought', name: 'Brought, not swayed', unit: 'degrees', def: 2.5, min: 1.5, max: 4, step: 0.25, feel: 'Lower: a small sway can open things. Higher: a slow, careful turn may not count.' },
      { key: 'hold', name: 'Hold to carry', unit: 'ms', def: 800, min: 400, max: 1500, step: 100, feel: 'Lower: a pinch becomes a hold sooner. Higher: a slow pinch is still a pick.' },
      { key: 'move', name: 'Hand move', unit: 'times', def: 1.5, min: 0.5, max: 3, step: 0.25, feel: 'Lower: steadier and more exact. Higher: a small move of the hand goes further.' },
      { key: 'reach', name: 'Paint reach', unit: '', def: 0.85, min: 0.5, max: 1, step: 0.05, feel: 'Lower: less arm crosses the sheet, with more jitter. Higher: more arm, a steadier line.' },
    ];
    const by = {}; DEFS.forEach((d) => { by[d.key] = d; });
    const fit = (d, v) => { const n = Math.round((Math.max(d.min, Math.min(d.max, v)) - d.min) / d.step) * d.step + d.min; return +Math.max(d.min, Math.min(d.max, n)).toFixed(4); }; /* (within the range, on a step, with no stray digits) */
    const good = (d, v) => typeof v === 'number' && isFinite(v) && v >= d.min && v <= d.max;
    let now = null; /* (what is kept, read from the phone's storage once and then held here: the pointer asks at every picture) */
    const read = () => { now = {}; let was = null; try { was = store.get(KEY, null); } catch (e) {} if (was && typeof was === 'object') DEFS.forEach((d) => { if (good(d, was[d.key])) now[d.key] = fit(d, was[d.key]); }); return now; };
    const keep = () => { const out = {}; DEFS.forEach((d) => { if (now[d.key] != null && now[d.key] !== d.def) out[d.key] = now[d.key]; }); store.set(KEY, out); };
    const get = (key) => { const d = by[key]; if (!d) return undefined; const v = (now || read())[key]; return v == null ? d.def : v; };
    const T = {
      key: KEY, get,
      list: () => DEFS.map((d) => Object.assign({}, d, { value: get(d.key) })),
      set(key, v) { const d = by[key]; if (!d) return undefined; v = +v; if (!isFinite(v)) return get(key); if (!now) read(); now[key] = fit(d, v); keep(); return now[key]; },
      reset(key) { if (!now) read(); if (key == null) now = {}; else delete now[key]; keep(); return key == null ? undefined : get(key); },
      changed: () => T.list().filter((d) => d.value !== d.def),
      load: () => { read(); return T; }, /* (read again what the phone has kept: for the checks, and for a page that changed it by another road) */
      // "Rest to pick: 800 ms", and for the report "Rest to pick 800 ms (normal 1000)"
      words: (d) => d.name + ': ' + d.value + (d.unit ? ' ' + d.unit : ''),
      line() { const c = T.changed(); return 'Tuning: ' + (c.length ? c.map((d) => d.name + ' ' + d.value + (d.unit ? ' ' + d.unit : '') + ' (normal ' + d.def + ')').join('; ') : 'nothing changed'); },
    };
    return T;
  })();
