  // ---------- the self-test: a bot runs the app on this phone and measures it (2.95.0) ----------
  // (The owner: "use part of my VR for the simulation and the other for a bot on the simulation instead of just relying
  // on my cpu". The checks run on a cloud computer that draws in software; this runs on the phone itself, with its own
  // graphics chip, so its figures are the real device's.) A bot goes through a list of steps (a scene, a window, a
  // simulation), each for a set time, and while each runs it counts the pictures the phone draws: how many a second,
  // how many came late (over 25 ms), and the longest gap. It never turns the view (on a phone the view follows the head's
  // sensors alone); it opens things in front of you, the way a person's buttons do.
  //   const T = VRE.selftest()
  //   T.run(steps, { fast })   steps: [{ name, ms, start(), end(), extra() }], each start and end may return a promise;
  //                            extra() gives a few words of its own figures. fast: each step a quarter of a second (checks)
  //   T.running, T.at (the step now, from 0), T.results [{ name, fps, late, worst, extra, err }], T.lines(), T.stop()
  // The frame meter keeps only counts, so nothing is made for each picture.
  VRE.selftest = function () {
    const T = { running: false, at: -1, total: 0, results: [], when: '', stopped: false };
    const M = { on: false, n: 0, sum: 0, late: 0, worst: 0, last: 0 };
    const tick = (t) => {
      if (!M.on) return;
      if (M.last) { const g = t - M.last; M.n++; M.sum += g; if (g > 25) M.late++; if (g > M.worst) M.worst = g; }
      M.last = t; requestAnimationFrame(tick);
    };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    T.stop = () => { T.stopped = true; };
    T.run = async (steps, o) => {
      if (T.running) return T.results;
      o = o || {}; T.running = true; T.stopped = false; T.results = []; T.total = steps.length; T.when = new Date().toISOString().slice(0, 16).replace('T', ' ');
      for (let i = 0; i < steps.length && !T.stopped; i++) {
        const s = steps[i], r = { name: s.name, fps: 0, late: 0, worst: 0, extra: '', err: '' };
        T.at = i;
        try { if (s.start) await s.start(); } catch (e) { r.err = String((e && e.message) || e).slice(0, 80); }
        await wait(o.fast ? 60 : 400); /* (the first pictures after opening something are not counted: loading is not drawing) */
        M.n = M.sum = M.late = M.worst = M.last = 0; M.on = true; requestAnimationFrame(tick);
        await wait(o.fast ? 250 : s.ms || 3000);
        M.on = false;
        r.fps = M.sum > 0 ? Math.round((1000 * M.n) / M.sum) : 0; r.late = M.n ? Math.round((100 * M.late) / M.n) : 0; r.worst = Math.round(M.worst);
        try { if (s.extra) r.extra = String(s.extra() || ''); } catch (e) {}
        try { if (s.end) await s.end(); } catch (e) { r.err = r.err || String((e && e.message) || e).slice(0, 80); }
        T.results.push(r);
      }
      T.running = false; T.at = -1;
      return T.results;
    };
    T.lines = () => (T.results.length ? ['Self-test (' + T.when + ', ' + T.results.length + ' steps' + (T.stopped ? ', stopped early' : '') + '):'].concat(T.results.map((r) => '  ' + r.name + ': ' + r.fps + ' pictures a second, ' + r.late + '% late, worst gap ' + r.worst + ' ms' + (r.extra ? '; ' + r.extra : '') + (r.err ? '; ERROR ' + r.err : ''))) : ['Self-test: not run']);
    return T;
  };
