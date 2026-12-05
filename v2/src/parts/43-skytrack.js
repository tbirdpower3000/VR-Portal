  // ---------- sky tracking by BirdTrack (2.97.0): Follow: drones ----------
  // With "Follow: drones", the tracker (part 21) used the speck finder (part 40) for sightings and its own path sums
  // (VRE.lead) for the line ahead. Here BirdTrack (part 42) takes over both, for that choice only: it finds small things
  // moving against the sky after allowing for the head's turn when each picture was taken, also finds small dark spots on
  // plain sky, learns the camera's true width and its delay from the pictures, and follows each thing with a Kalman filter.
  // In the Bird-Tracking simulator, over the same 48 flights, it found the target in 51% of looks against 16% for the speck
  // finder, with 0.1 false sightings per 100 looks against 1.4, and its box was 0.2 degrees off against 3.7.
  // What stays as it was: the drawing (box, line, ring, trail), the close-up window, the follow choices; birds, animals and
  // anything still use the recogniser and VRE.lead. The camera's own zoom is held at 1 while BirdTrack follows (B.sky.on):
  // it learns one lens width, and a zoom changing under it would look like the whole sky moving.
  //   B.sky -> { on, bt, width, ms, report() }   on: BirdTrack is the one following; report(): a line for the home's report
  //   B.sky.source                               a canvas to look at in place of the camera's picture (for checks by script)
  // What it learnt about the camera is kept in vrSkyCal-<landscape|portrait>, so the next opening starts from it.
  if (VRE.BirdTrack && VRE.birds) {
    const D = Math.PI / 180, plainBirds = VRE.birds;
    VRE.birds = function (o) {
      if (!o.speck || o.birdtrack === false) return plainBirds(o);
      const RES = [0, 320, 640, 960, 1280, 1920]; /* (2.99.8: 1920, for a 1080p camera picture) */ // (2.99.6: the picture widths that can be chosen; 0 is Auto: 640, and 320 on a slow phone)
      const res0 = (() => { try { return +VRE.store.get('vrSkyRes', 0) || 0; } catch (e) { return 0; } })(), sky = { res: RES.indexOf(res0) >= 0 ? res0 : 0, remake: false, on: false, bt: null, width: 640, ms: 0, msList: [], slowed: false, shape: '', looks: 0, source: null, prim: null, primHits: 0, primLast: -1e9, savedAt: 0, guess: 0 };
      const q = new THREE.Quaternion(), qz = new THREE.Quaternion(), zAxis = new THREE.Vector3(0, 0, 1), V = { across: 68, turn: 0, zoom: 1 }, past = [];
      const store = (k, d) => { try { return VRE.store.get(k, d); } catch (e) { return d; } }, keep = (k, v) => { try { VRE.store.set(k, v); } catch (e) {} };
      const median = (a) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
      // the speck finder's place in part 21 is taken by this: part 21 asks it to look when a look is due, and spaces looks to six times its ms
      const finder = { look: (video, nowMs) => look(video, nowMs), get ms() { return sky.ms; }, get looks() { return sky.looks; } };
      const B = plainBirds(Object.assign({}, o, { speck: finder }));
      const leadK = B.k;
      // the tracker's path sums, as part 21 asks for them, answered from BirdTrack's target being followed
      const K = { n: 0, speed: 0, turning: 0, nearer: 0, sure: 0, last: -1e9,
        at: (t, out) => { out = out || new THREE.Vector3(); const d = sky.bt && sky.prim != null ? sky.bt.at(sky.prim, t * 1000) : null; return d ? out.set(d[0], d[1], d[2]) : out.set(0, 0, -1); },
        age: (t) => (K.n ? t - sky.primLast : 1e9), past: () => past.slice(), wide: () => K.size || 0, see() {}, clear() {}, size: 0 };
      const across = () => 2 * Math.atan(Math.tan(((V.across || 68) * D) / 2) * (V.zoom > 0 ? V.zoom : 1)) / D; // (the camera's own width: the home enlarges its picture by zoom)
      const make = (video, fresh) => {
        const vw = video.videoWidth || video.width, vh = video.videoHeight || video.height, keepCal = sky.bt && !fresh ? sky.bt.calibration : null; sky.shape = vw >= vh ? 'landscape' : 'portrait'; sky.guess = across();
        if (sky.bt && sky.bt.stop) sky.bt.stop(); /* (2.99.4: the old tracker's background thread goes with it) */
        sky.width = Math.min(sky.res || (sky.slowed ? 320 : 640), vw); /* (never wider than the camera's own picture: no more is there to see) */
        sky.bt = (o.birdtrackPlain ? VRE.BirdTrack.create : VRE.BirdTrack.worker)({ width: sky.width, across: Math.round(across()), aspect: vh / vw, lead: B.lead });
        const saved = keepCal && keepCal.learnt ? keepCal : store('vrSkyCal-' + sky.shape, null); if (saved) sky.bt.calibration = saved;
        sky.prim = null; K.n = 0; past.length = 0;
      };
      function look(video, nowMs) {
        const src = sky.source || video; if (!src || !(src.videoWidth || src.width)) return [];
        const shape = (src.videoWidth || src.width) >= (src.videoHeight || src.height) ? 'landscape' : 'portrait';
        if (!sky.bt || shape !== sky.shape || sky.remake) { sky.remake = false; make(src); sky.msList.length = 0; }
        else if (Math.abs(across() - sky.guess) > 3) make(src, true); /* (the camera's width changed under it, as when the zoom eases back to 1: start afresh, not from a width learnt for the other) */
        const t0 = performance.now(); sky.bt.frame(src, nowMs); const ms = sky.bt.inWorker ? sky.bt.lookMs || 0 : performance.now() - t0; sky.looks++; /* (2.99.4: in a background thread the view does not wait for the look; its own time is what counts for spacing the looks and for the report) */
        sky.msList.push(ms); if (sky.msList.length > 20) sky.msList.shift(); sky.ms = median(sky.msList);
        // a slower phone: at 320 across instead of 640, once, if a look takes over 80 ms (what was learnt is kept)
        if (!sky.res && !sky.slowed && sky.msList.length >= 10 && sky.ms > 80) { sky.slowed = true; make(src); sky.msList.length = 0; } /* (only on Auto: a width chosen by hand is kept) */
        // the one followed: the same as before while it lasts; else the one seen most
        const ts = sky.bt.targets(nowMs); let p = ts.find((x) => x.id === sky.prim) || null;
        if (!p && ts.length) { p = ts[0]; sky.prim = p.id; sky.primHits = 0; past.length = 0; }
        if (!p) { sky.prim = null; K.n = 0; return []; }
        const t = nowMs / 1000; K.n = 1; K.speed = p.speed; K.turning = Math.hypot(p.acceleration.across, p.acceleration.up); K.sure = p.sure; K.size = Math.max(2.5 * D, (p.size || 0) * across() * D);
        if (p.hits > sky.primHits) { // a new sighting of it: counted, and where it is in the picture kept for the close-up window and the trail
          sky.primHits = p.hits; sky.primLast = t - p.age; B.seen++; B.name = 'drone?'; B.score = p.sure;
          const pic = sky.bt.toPicture(p.dir, nowMs), P = B.pic; if (pic) { P.cx = pic.cx; P.cy = pic.cy; P.w = P.h = Math.max(p.size || 0, 0.01); P.t = t; const h = B.picTrailHead; B.picTrail[h * 2] = P.cx; B.picTrail[h * 2 + 1] = P.cy; B.picTrailAt[h] = t; B.picTrailHead = (h + 1) % 16; if (B.picTrailN < 16) B.picTrailN++; }
          past.push(new THREE.Vector3(p.dir[0], p.dir[1], p.dir[2])); if (past.length > 10) past.shift();
        }
        const c = sky.bt.calibration; if (c.learnt && Math.abs(across() - sky.guess) <= 3 && nowMs - sky.savedAt > 5000) { sky.savedAt = nowMs; keep('vrSkyCal-' + sky.shape, c); }
        return [];
      }
      // each picture: the head's turn goes to BirdTrack (turned by the picture's own quarter turn, so its picture's axes match)
      const plainUpdate = B.update;
      B.update = (nowMs, video, view) => {
        if (B.on && B.follow === 'drones') {
          if (view) { V.across = view.across || V.across; V.turn = view.turn || 0; V.zoom = view.zoom > 0 ? view.zoom : 1; }
          if (sky.bt) { o.camera.getWorldQuaternion(q); if (V.turn) q.multiply(qz.setFromAxisAngle(zAxis, V.turn * D)); sky.bt.head(nowMs, q); }
        }
        return plainUpdate(nowMs, video, view);
      };
      const plainFollow = B.setFollow, plainStart = B.start;
      B.setFollow = (what) => { const f = plainFollow(what); B.k = f === 'drones' ? K : leadK; sky.on = f === 'drones'; return f; };
      B.setAny = (on) => B.setFollow(on ? 'any' : 'birds') === 'any';
      B.start = () => { const was = B.on; plainStart(); if (!was && sky.bt) { sky.last = sky.report(); const c = sky.bt.calibration; if (sky.bt.stop) sky.bt.stop(); sky.bt = null; if (c.learnt) keep('vrSkyCal-' + sky.shape, c); } }; // (a fresh start: no old picture to compare with)
      const plainStop = B.stop; B.stop = () => { plainStop(); if (sky.bt) sky.last = sky.report(); if (sky.bt && sky.bt.stop) { const c = sky.bt.calibration; sky.bt.stop(); sky.bt = null; if (c.learnt) keep('vrSkyCal-' + sky.shape, c); } }; // (2.99.4: the tracker closed: its background thread is ended)
      sky.report = () => { if (!sky.bt) return sky.last || 'sky tracker not started'; /* (2.99.10: after the tracker is closed, what it said last) */ const c = sky.bt.calibration; return 'sky tracker BirdTrack ' + VRE.BirdTrack.version + ', ' + sky.looks + ' looks of ' + Math.round(sky.ms) + ' ms at ' + sky.width + ' across' + (sky.bt.gpu ? ' on the ' + String(sky.bt.gpu).replace(/^graphics chip/, 'graphics chip').replace(/^processor/, 'processor') : '') + (sky.res ? ' (chosen)' : sky.slowed ? ' (Auto, slowed down)' : ' (Auto)') + ', camera ' + (c.learnt ? c.across + ' degrees across and ' + c.delayMs + ' ms late, learnt' : 'not yet learnt (turn the head a little)') + (sky.bt.turnFix ? ', motion sensor put right in ' + sky.bt.turnFix.used + ' of ' + sky.bt.turnFix.tried + ' looks' : ''); }; /* (2.99.3: how often the pictures corrected the sensor's turn: often means the phone's sensor is off) */
      // (2.99.6) the width the tracker looks at, chosen by hand: Auto, 320, 640, 960, 1280 small pixels across. Wider sees smaller things
      // and takes longer; in a background thread the view does not wait, but looks come less often. What was learnt is kept.
      sky.setRes = (r) => { sky.res = RES.indexOf(+r) >= 0 ? +r : 0; keep('vrSkyRes', sky.res); sky.slowed = false; sky.remake = true; return sky.res; };
      sky.nextRes = () => sky.setRes(RES[(RES.indexOf(sky.res) + 1) % RES.length]);
      sky.resLabel = () => (sky.res ? String(sky.res) : 'Auto' + (sky.bt ? ' (' + sky.width + ')' : ''));
      B.sky = sky;
      return B;
    };
  }
