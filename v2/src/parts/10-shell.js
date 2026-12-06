  // ---------- the shell: everything a spatial page needs, in one call ----------
  // Makes the drawing surface, the two eyes and the lens fitting, the head, the sound, the ring and (if asked) the
  // camera and the hand finder, and runs them every picture in the right order: the head first, then the hand, then the
  // ring, then the page's own work, then the drawing. A page built on it is a few lines: what is in the room.
  // const sh = VRE.shell({ hands: true, onFrame(now, dt, sh), onStart(sh), onExit(sh) });
  //   sh.start()   from the Start button's own press (the phone only asks about motion then)
  //   sh.scene, sh.camera, sh.head, sh.pointer, sh.sound, sh.vid, sh.hand { seen, pinch }, sh.info, sh.say(text)
  VRE.shell = function (o) {
    o = o || {};
    const $ = (id) => document.getElementById(id);
    const TOUCH = 'ontouchstart' in window || navigator.maxTouchPoints > 0, Q = new URLSearchParams(location.search);
    const STEREO = Q.has('stereo') ? Q.get('stereo') !== '0' : TOUCH;
    const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
    if (!$('vreStyle')) {
      const st = document.createElement('style'); st.id = 'vreStyle';
      st.textContent = '#vreVr{position:fixed;inset:0;background:#000;overflow:hidden;z-index:50}#vreView{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)}#vreView canvas{display:block;width:100%;height:100%}' +
        '#vreMid{position:absolute;left:50%;top:0;bottom:0;width:2px;margin-left:-1px;background:rgba(255,255,255,.35);pointer-events:none;z-index:1}#vreBtns{position:absolute;left:50%;bottom:6px;transform:translateX(-50%);display:flex;gap:8px;z-index:3}' +
        '#vreBtns button{font:500 15px system-ui,sans-serif;color:#e9eef5;background:rgba(233,238,245,.14);border:0;border-radius:10px;padding:8px 14px}' +
        '#vreTurn{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;background:rgba(7,11,20,.92);color:#e9eef5;font:1.1rem system-ui,sans-serif;z-index:2}#vreVr [hidden]{display:none!important}#vreVid{position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none}' +
        '#vreDevBox{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:70;pointer-events:none;display:flex;align-items:flex-end;justify-content:space-around;padding-bottom:9%;box-sizing:border-box}' +
        '#vreWayBox{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:75;pointer-events:none;display:flex;align-items:center;justify-content:space-around}' +
        '.vreWay{width:34%;max-width:200px;margin-top:-12%;background:rgba(7,11,20,.88);border:2px solid #ffd88a;border-radius:12px;padding:8px 10px;text-align:center;font:600 12px/1.3 system-ui,sans-serif;color:#e9eef5}.vreWay i{display:block;height:6px;margin-top:6px;border-radius:3px;background:rgba(233,238,245,.2);overflow:hidden}.vreWay i b{display:block;height:100%;width:0;background:#ffd88a}' +
        '.vreDev{width:36%;max-width:190px;background:rgba(0,0,0,.82);border:2px solid #c0392b;border-radius:8px;overflow:hidden;font:600 9px/1.25 ui-monospace,Menlo,monospace;color:#fff}.vreDev canvas{display:block;width:100%;height:auto}.vreDev pre{margin:0;padding:3px 5px;white-space:pre-wrap;font:inherit}';
      document.head.appendChild(st);
    }
    const root = document.createElement('div'); root.id = 'vreVr'; root.hidden = true;
    root.innerHTML = '<div id="vreView"><div id="vreMid"></div></div><div id="vreTurn" hidden>📱↻ Turn the phone sideways and put it in the viewer.</div><div id="vreBtns"><button id="vreRecenter">Recenter</button><button id="vreExit">Exit</button></div><div id="vreDevBox" hidden></div><div id="vreWayBox" hidden></div><video id="vreVid" playsinline muted></video>';
    (o.mount || document.body).appendChild(root);
    // the lens fitting reads its switch and size from the page; a page without them gets them, hidden, set from what was saved
    ['lensOn', 'lensSize', 'lensSizeO'].forEach((id) => { if (!$(id)) { const e = document.createElement(id === 'lensSizeO' ? 'output' : 'input'); e.id = id; if (id === 'lensOn') { e.type = 'checkbox'; e.checked = true; } if (id === 'lensSize') { e.type = 'range'; e.min = 80; e.max = 125; e.value = 100; } e.hidden = true; root.appendChild(e); } });

    const S = { on: false, ready: true, w: 1, h: 1, counting: false, count: 0, hands: false, why: '', stream: null };
    VRE.eyeCap = 2200;
    const { renderer, perf, pace } = VRE.screen(() => S.on, { max: 3, min: 2.5 });
    renderer.autoClear = false;
    // The line between the two eyes is part of the view, not of the page: with the phone's rotation lock on the view is
    // drawn a quarter turn round, and the line has to turn with it to stay between the lenses (it did not, at first:
    // it ran across both eyes, seen on the phone on 28 Nov).
    $('vreView').appendChild(renderer.domElement);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(78, 1, 0.05, 300);
    scene.add(camera);
    const stereo = new THREE.StereoCamera();
    stereo.eyeSep = 0.064;
    const { lens, lensRender } = VRE.lens({ renderer, scene, camera, stereo });
    const sound = VRE.sound(camera);
    const vid = $('vreVid'), info = {};
    const hand = { seen: false, pinch: false, looks: 0, found: 0, t: 0, count: 0, tally: [0, 0, 0], gesture: '', gestures: {}, get two() { return two; } };
    const gestHold = VRE.gestureHold({ ms: 600 });
    // How many hands are in view: none, one or two. Kept for every look, whoever asked for it (this page or a game it
    // lent the finder to, and counted before a game is handed only its one hand): hand.count is the latest answer,
    // hand.tally how many looks found none, one and two.
    const counted = (n) => { hand.count = Math.min(2, n | 0); hand.tally[hand.count]++; };
    const pinch = VRE.pinch({ side: 'main' }), gate = VRE.lookGate({ max: 30, slowMax: 20 }), guard = VRE.handGuard();
    let hands = null, cam = null, wake = null, last = 0;
    const head = VRE.head({ camera, el: renderer.domElement, onTurn: layout, onTap: () => { if (S.on) pointer.press(); } });
    const pointer = VRE.pointer({ camera, sound, allowDwell: o.dwell !== false, onRecenter: () => { head.recenter(); note('Straight ahead set', 1200); }, onPick: (t, hit) => o.onPick && o.onPick(t, hit, sh) });
    // a line of words in front of you for a moment (the count before straight ahead is set, "straight ahead set")
    const noteM = VRE.textPlane(1.1, 0.26, 880, 208);
    noteM.position.set(0, -0.32, -1.45); noteM.renderOrder = 70; noteM.visible = false;
    camera.add(noteM);
    let noteUntil = 0;
    function note(text, ms) { VRE.drawText(noteM, Array.isArray(text) ? text : [text]); noteM.visible = true; noteUntil = performance.now() + (ms || 1500); }
    // ---------- the dev view: what the hand finder sees ----------
    // A small panel in each eye, on top of everything (a game running inside this page too): the camera's picture with
    // the hand's 21 points drawn on it, the part of the picture being searched, and the figures: whether a hand is
    // seen, how often it is looked for and found, how long a look takes, the pinch. It is drawn about eight times a
    // second, so it costs little. It is not fitted to the lenses, so it sits near the middle of each eye, low down.
    const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
    const dev = {
      on: !!store.get('vrDev', false), lm: null, by: '', at: 0, ms: 0, log: [], el: null, timer: 0,
      saw(lm, by, ms) { // one look's answer: the hand's points in whole-picture terms, or nothing
        const t = performance.now();
        dev.lm = lm ? lm.map((q) => ({ x: q.x, y: q.y })) : null; dev.by = by; dev.at = t; dev.ms += ((ms || 0) - dev.ms) * 0.2;
        dev.log.push([t, lm ? 1 : 0]); while (dev.log.length && t - dev.log[0][0] > 2000) dev.log.shift();
      },
      figures() {
        const n = dev.log.length, found = dev.log.filter((r) => r[1]).length, L = dev.lm, hs = hands && hands.handSys;
        const d = (a, b) => Math.hypot(L[a].x - L[b].x, L[a].y - L[b].y);
        return { seen: !!L && performance.now() - dev.at < 500, by: dev.by, perSec: n / 2, foundPct: n ? Math.round((100 * found) / n) : 0, ms: dev.ms, palm: L ? d(5, 17) : 0, gap: L ? d(4, 8) / Math.max(1e-6, d(0, 9)) : 0, pinch: hand.pinch, finder: hs ? hs.on || 'none' : 'none', fails: hs ? hs.fails : 0, part: hands ? hands.roi.sUsed : 1, cam: vid.videoWidth + 'x' + vid.videoHeight };
      },
      draw() {
        if (!dev.el) return;
        const c = dev.el.querySelector('canvas'), x = c.getContext('2d'), W = c.width, H = c.height, F = dev.figures();
        x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
        if (vid.readyState >= 2) { try { x.drawImage(vid, 0, 0, W, H); } catch (e) {} }
        if (hands && hands.roi.sUsed < 1) { x.strokeStyle = 'rgba(127,200,255,0.9)'; x.lineWidth = 2; x.strokeRect(hands.roi.lUsed * W, hands.roi.tUsed * H, hands.roi.sUsed * W, hands.roi.sUsed * H); } // the part of the picture being searched
        if (dev.lm && F.seen) {
          x.strokeStyle = hand.pinch ? '#ffd88a' : '#7CFC8A'; x.lineWidth = 3; x.beginPath();
          BONES.forEach(([a, b]) => { x.moveTo(dev.lm[a].x * W, dev.lm[a].y * H); x.lineTo(dev.lm[b].x * W, dev.lm[b].y * H); }); x.stroke();
          x.fillStyle = '#fff'; [4, 8].forEach((i) => { x.beginPath(); x.arc(dev.lm[i].x * W, dev.lm[i].y * H, 5, 0, 7); x.fill(); });
        }
        const lines = [
          (F.seen ? 'HAND SEEN' : 'no hand') + (F.by ? ' (' + F.by + ' looking)' : ''),
          F.perSec.toFixed(0) + ' looks/s, found ' + F.foundPct + '%, ' + F.ms.toFixed(0) + ' ms each',
          'finder: ' + (F.finder === 'GPU' ? 'graphics chip' : F.finder === 'CPU' ? 'processor' : F.finder) + (F.fails ? ', failing x' + F.fails : '') + ', part ' + (F.part < 1 ? 'half' : 'whole'),
          'palm ' + (F.palm * 100).toFixed(0) + '% of picture, pinch gap ' + F.gap.toFixed(2) + (F.pinch ? ' PINCHED' : ''),
          'hands in view: ' + (hand.count === 2 ? 'TWO' : hand.count === 1 ? 'one' : 'none') + (S.front ? ' · FRONT camera: left and right are swapped' : ' · back camera'),
        ];
        dev.el.querySelector('pre').textContent = lines.join('\n');
        const twin = dev.el.nextSibling; // the same panel for the other eye
        if (twin && twin.className === 'vreDev') { const tc = twin.querySelector('canvas'); tc.getContext('2d').drawImage(c, 0, 0); twin.querySelector('pre').textContent = lines.join('\n'); twin.style.borderColor = dev.el.style.borderColor = F.seen ? '#7CFC8A' : '#c0392b'; }
        else dev.el.style.borderColor = F.seen ? '#7CFC8A' : '#c0392b';
      },
      show() {
        clearInterval(dev.timer);
        const box = $('vreDevBox');
        box.hidden = !(dev.on && S.on);
        if (box.hidden) return;
        if (!box.firstChild) {
          const one = () => { const d = document.createElement('div'); d.className = 'vreDev'; d.innerHTML = '<canvas width="320" height="180"></canvas><pre></pre>'; return d; };
          box.appendChild(one()); if (STEREO) box.appendChild(one());
        }
        dev.el = box.firstChild;
        dev.timer = setInterval(dev.draw, 125);
      },
      set(on) { dev.on = !!on; store.set('vrDev', dev.on); dev.show(); },
    };
    function layout() {
      const f = head.fit($('vreView'), renderer);
      // the dev view lies over the view, sized and turned as it is, so its two panels fall in the two eyes
      const vs = $('vreView').style;
      [$('vreDevBox').style, $('vreWayBox').style].forEach((bs) => { bs.width = vs.width; bs.height = vs.height; bs.transform = vs.transform; });
      S.w = f.w; S.h = f.h; S.ready = f.ready; S.turned = f.turned; S.rot = f.rot;
      $('vreTurn').hidden = !(S.on && !S.ready);
      $('vreMid').hidden = !STEREO || !S.ready;
    }
    addEventListener('resize', () => S.on && layout());
    // The time handed to the hand finder with each look. It must always be later than the last, or the finder refuses
    // every picture after. One clock serves every caller (this page, and a game it has lent the finder to), and if two
    // looks fall in the same thousandth of a second (a fast machine; seen in the checks, 28 Nov) the second is nudged on.
    // The front camera (the one that faces the player), for trying the hand finder with the phone out of the viewer:
    // prop the phone up, turn the dev view on, and watch your own hand being found. It is a testing aid: seen from the
    // front, left and right are swapped. A phone gives a page one camera at a time, so the back one is closed first.
    async function openFront() {
      const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      vid.srcObject = st; const pl = vid.play(); if (pl && pl.catch) pl.catch(() => {});
      const tr = st.getVideoTracks()[0];
      info.cam = tr.label || 'front camera'; info.camFps = (tr.getSettings && Math.round(tr.getSettings().frameRate || 0)) || 0;
      return st;
    }
    // cameraFace() answers at once which is in use (true: the front); cameraFace(true or false) switches, and answers when done
    function cameraFace(front) { return front == null ? !!S.front : faceTo(!!front); }
    async function faceTo(front) {
      if (!S.on || !S.stream || !cam || S.game || S.facing || front === !!S.front) return !!S.front;
      S.facing = true; S.camRetry = performance.now() + 20000; // (the camera's health check stands back meanwhile)
      S.stream.getTracks().forEach((t) => t.stop());
      try { if (front) { S.stream = await openFront(); S.front = true; } else { S.front = false; S.stream = await cam.startCamera(); } }
      catch (err) { S.front = false; try { S.stream = await cam.startCamera(); } catch (e2) {} }
      S.facing = false; S.camRetry = performance.now() + 3000; S.mutedSince = 0;
      return !!S.front;
    }
    let lastStamp = 0;
    const stamp = () => (lastStamp = Math.max(performance.now(), lastStamp + 0.05));
    // one look for the hand: at most 30 a second, never with a repeated time, fewer when the view runs slow
    function lookForHand(now) {
      // While no hand is in sight it is looked for 15 times a second, not 30: a look takes time out of the picture's
      // own, and here the head does the aiming, so nothing is lost but a fifteenth of a second in noticing a hand.
      if (!hand.seen && now - (hand.lookAt || 0) < 62) return;
      if (!hands || !hands.lm || vid.readyState < 2 || !gate(now, vid.currentTime, perf.ft > 22)) return;
      hand.lookAt = now;
      let res = null;
      const t0 = performance.now();
      if (twoOn() && hands.lookApart) { // (2.62.0) two hands, wherever they are: a place kept for each, looked at in turn; see the engine's lookApart
        let r = null;
        try { r = hands.lookApart(stamp(), now, !hand.pinch && !two.stretch); hands.handSys.fails = 0; }
        catch (e) { if (++hands.handSys.fails >= 20) hands.handSwap(e); return; }
        hand.looks++; hand.apartMode = r.mode;
        const all = r.all, lm = r.main, wr = { worldLandmarks: r.worlds };
        hand.all = all; hand.worlds = r.worlds; hand.handed = r.handed; hand.allAt = now;
        counted(all.length);
        const took = performance.now() - t0; hand.lookMs = (hand.lookMs || took) + (took - (hand.lookMs || took)) * 0.1; hand.lookN = (hand.lookN || 0) + 1;
        if (!r.looked) { if (r.otherFresh) twoStep(now, all, 0, wr); return; } /* (a look spent on the other hand, or searching for it: it says nothing new about the main hand, whose state stands) */
        dev.saw(r.fresh ? lm : null, 'home', took);
        if (!r.fresh || !lm) { hand.gesture = ''; if (!lm) { hand.seen = false; hand.pinch = pinch.feed(null); twoStep(now, all, 0, wr, true); } return; } /* (looked for and not found this once: it is kept a moment, as a hand always is) */
        hand.at = { x: lm[9].x, y: lm[9].y };
        const how = guard.sighting(now, lm[8].x, lm[8].y, Math.hypot(lm[5].x - lm[17].x, lm[5].y - lm[17].y));
        if (how === 'doubt') return;
        hand.found++; hand.seen = true; hand.t = now;
        hand.pinch = pinch.feed(r.worlds[0] || lm);
        twoStep(now, all, 0, wr, !r.otherFresh);
        return;
      }
      const leadView = o.lead ? o.lead() : null; /* (2.90.0: lead the search, when the page asks: VRE.handLead) */
      if (leadView && VRE.handLead && !hand.lead) hand.lead = VRE.handLead({ hands });
      if (leadView && hand.lead) hand.lead.before(now, leadView, camera.quaternion);
      try { res = hands.lm.detectForVideo(hands.roiSource(), stamp()); hands.handSys.fails = 0; }
      catch (e) { if (++hands.handSys.fails >= 20) hands.handSwap(e); return; }
      hand.looks++;
      const all = (res && res.landmarks) || []; let pi = hands.pick(all, hand.at);
      if (twoOn() && all.length === 2 && !hand.pinch && !two.stretch) pi = all[0][9].x > all[1][9].x ? 0 : 1; /* (two hands, each with its own order: the one on the right is the one that picks) */
      const lm = all[pi];
      hands.roiAfter(lm, all);
      if (leadView && hand.lead) hand.lead.after(lm || null, lm && res && res.worldLandmarks ? res.worldLandmarks[pi] : null, now, leadView, camera.quaternion);
      hand.all = all; hand.worlds = (res && res.worldLandmarks) || []; hand.handed = (res && (res.handednesses || res.handedness)) || []; hand.allAt = now; /* (every hand of this look, in whole-picture terms: for a page that gives each hand its own cursor) */
      counted(all.length);
      if (lm) hand.at = { x: lm[9].x, y: lm[9].y };
      const took = performance.now() - t0;
      hand.lookMs = (hand.lookMs || took) + (took - (hand.lookMs || took)) * 0.1; hand.lookN = (hand.lookN || 0) + 1;
      dev.saw(lm, 'home', took);
      { const gs = hands.gestures, g1 = gs && gs.on && lm ? gs.all[pi] : null; hand.gesture = g1 ? g1.name : ''; const fired = gs && gs.on ? gestHold.feed(g1 ? g1.name : '', g1 ? g1.score : 0, now) : null; if (fired) { hand.gestures[fired] = (hand.gestures[fired] || 0) + 1; if (o.onGesture) o.onGesture(fired); } } /* (a hand shape held for six tenths of a second is an order, given once) */
      if (!lm) { hand.seen = false; hand.pinch = pinch.feed(null); twoStep(now, all, pi, res); return; }
      const how = guard.sighting(now, lm[8].x, lm[8].y, Math.hypot(lm[5].x - lm[17].x, lm[5].y - lm[17].y));
      if (how === 'doubt') return; // a sighting that jumped: not believed, the hand is where it was
      hand.found++; hand.seen = true; hand.t = now;
      hand.pinch = pinch.feed((res.worldLandmarks && res.worldLandmarks[pi]) || lm);
      twoStep(now, all, pi, res);
    }
    // Two hands, each with its own order (o.twoHands() says whether; the head still does all the aiming). With both
    // hands in the picture, the right-hand one is the one that picks, as one hand does alone. The other one's pinch,
    // made and let go, is a second order (o.onSecond: the home goes back with it). Both pinched at once is a stretch:
    // o.onStretch(ratio, 'start' | 'move' | 'end'), the ratio being how far apart the hands are against how far they
    // were when the second pinch closed; pull them apart to make a thing larger, bring them together to make it
    // smaller. A stretch takes the pinch away from the ring, so nothing is picked or dragged by it, and the picking
    // hand must open before it can pick again.
    const two = { seen: false, pinch: false, stretch: false, hold: false, used: false, t0: 0, d0: 0, ratio: 1, backs: 0, stretches: 0 }, pinch2 = VRE.pinch({ side: 'other' });
    const twoOn = () => !!(o.twoHands && o.twoHands());
    function twoStep(now, all, pi, res, stale) { /* (stale: the other hand was not looked at this time, so its pinch is as it was: the same sighting is never counted twice) */
      const on = twoOn() && all.length === 2 && !!all[pi], was = two.pinch, oi = 1 - pi;
      if (!hand.pinch) two.hold = false;
      two.seen = on;
      if (!(stale && on)) two.pinch = pinch2.feed(on ? (res.worldLandmarks && res.worldLandmarks[oi]) || all[oi] : null);
      if (!on) { if (two.stretch) { two.stretch = false; if (o.onStretch) o.onStretch(two.ratio, 'end'); } two.used = true; return; } // (the other hand gone from sight: whatever it was doing is dropped, and is no order)
      if (two.pinch && !was) { two.t0 = now; two.used = false; }
      if (two.pinch && hand.pinch) {
        const d = Math.hypot(all[pi][9].x - all[oi][9].x, all[pi][9].y - all[oi][9].y) || 1e-6;
        if (!two.stretch) { two.stretch = true; two.hold = true; two.used = true; two.d0 = d; two.ratio = 1; two.stretches++; pointer.cancel(); if (o.onStretch) o.onStretch(1, 'start'); }
        else { two.ratio += (d / two.d0 - two.ratio) * 0.4; if (o.onStretch) o.onStretch(two.ratio, 'move'); } // (eased: the hands' places tremble)
      } else if (two.stretch) { two.stretch = false; if (o.onStretch) o.onStretch(two.ratio, 'end'); }
      if (!two.pinch && was && !two.used && now - two.t0 < 1500) { two.backs++; if (o.onSecond) o.onSecond(); } // (made and let go within a second and a half, with no stretch: the second order)
    }
    function frame(now) {
      if (!S.on) return;
      requestAnimationFrame(frame);
      if (S.paused) { last = now; return; } // a game is running in front: nothing is drawn or looked for here meanwhile
      const gap = now - last; last = now;
      pace(now, gap);
      if (S.counting && now >= S.count) { S.counting = false; head.recenter(); noteM.visible = false; if (o.onReady) o.onReady(sh); }
      head.apply();
      // the camera's own health: if it has ended (a game switched it off, the phone took it back), it is opened again,
      // quietly, at most once every five seconds. Within one visit the phone does not ask a second time.
      if (S.stream && cam && now > (S.camCheck || 0)) {
        S.camCheck = now + 1000;
        const tr = S.stream.getVideoTracks()[0];
        // a camera that has gone quiet (the phone "mutes" it when the page was out of sight, and does not always wake it):
        // first the picture is told to play again; if it is still quiet four seconds on, it is opened afresh
        if (tr && tr.readyState === 'live' && tr.muted) { S.mutedSince = S.mutedSince || now; if (vid.paused) { const pl = vid.play(); if (pl && pl.catch) pl.catch(() => {}); } } else S.mutedSince = 0;
        if ((!tr || tr.readyState === 'ended' || (S.mutedSince && now - S.mutedSince > 4000)) && now > (S.camRetry || 0)) {
          S.mutedSince = 0;
          S.camRetry = now + 5000; S.camRestarts = (S.camRestarts || 0) + 1;
          (S.front ? openFront() : cam.startCamera()).then((st) => { S.stream = st; }).catch(() => {});
        }
      }
      // (hand control can be switched off here at home: then the hand is not looked for, which leaves the picture all
      // its time, and things are picked by the button or by resting the ring. The finder stays loaded, to lend to a game.)
      if (S.hands && !S.handsOff) { lookForHand(now); if (hand.seen && now - hand.t > 500) { hand.seen = false; hand.pinch = pinch.feed(null); } }
      else if (hand.seen || hand.pinch) { hand.seen = false; hand.pinch = pinch.feed(null); }
      if (S.counting) VRE.drawText(noteM, ['Put the phone in the viewer', 'Starting in ' + Math.max(1, Math.ceil((S.count - now) / 1000))]);
      else { if (head.jumped) pointer.settle(1500); pointer.update(now, { pinch: hand.pinch && !two.hold, seen: hand.seen, at: hand.at }); /* (at: so a thing held by a pinch can be moved by the hand: 2.54.0) */ if (noteM.visible && now > noteUntil) noteM.visible = false; }
      if (sound.listen) sound.listen();
      if (o.onFrame) o.onFrame(now, Math.min(0.1, gap / 1000), sh);
      const w = S.w, h = S.h;
      renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h); renderer.clear();
      if (!STEREO) renderer.render(scene, camera);
      else if (lens.on) lensRender(w, h);
      else {
        stereo.aspect = 0.5; stereo.update(camera); renderer.setScissorTest(true);
        renderer.setScissor(0, 0, w / 2, h); renderer.setViewport(0, 0, w / 2, h); renderer.render(scene, stereo.cameraL);
        renderer.setScissor(w / 2, 0, w / 2, h); renderer.setViewport(w / 2, 0, w / 2, h); renderer.render(scene, stereo.cameraR);
      }
    }
    const say = (t) => { if (o.status) o.status.textContent = t || ''; };
    const sh = {
      renderer, scene, camera, stereo, lens, head, sound, pointer, vid, hand, info, perf, pace, S, STEREO, TOUCH, note, say, root, dev,
      get hands() { return hands; },
      // hand control at home, on or off (kept for next time under the key given, if any)
      cameraFace, // cameraFace(true): the front camera; (false): the back one; (): which is in use. Answers once the switch is made.
      // hand shapes as orders: gestures(true) asks the hand finder to name them too (see VRE.hands), gestures(false) stops it; (): are they on. o.onGesture(name) is called for a shape held.
      async gestures(on) { if (on != null && hands && hands.setGestures) { await hands.setGestures(on); gestHold.reset(); if (!on) hand.gesture = ''; } return !!(hands && hands.gestures && hands.gestures.on); },
      get gestureErr() { return (hands && hands.gestures && hands.gestures.err) || ''; },
      handControl(on, key) { if (on != null) { S.handsOff = !on; if (key) store.set(key, !!on); } return !!S.hands && !S.handsOff; },
      // Start. The sound is woken and the motion question asked at once, from the press itself; the camera comes after.
      async start() {
        if (S.on) return;
        sound.wake(); sound.sndInit();
        const answer = await head.ask();
        S.motion = answer;
        say(answer === 'refused' ? 'Motion was not allowed, so the view cannot follow your head. You can drag the picture to look around. To be asked again, reload the page.' : '');
        S.hands = false; S.why = ''; S.camErr = ''; S.camAsked = false;
        const yes = (v) => (typeof v === 'function' ? !!v() : !!v), wantHands = yes(o.hands), wantCam = yes(o.camera); // asked at Start, so a tick box on the page counts
        S.camAsked = wantHands || wantCam; // (was a camera asked for at all at this Start?)
        if (wantHands || wantCam) {
          if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) S.why = 'This browser gives no camera here';
          else {
            cam = cam || VRE.camera({ vid, plainKey: o.plainKey || 'vrHomePlainCam', info, lens: o.camLens || (() => 'auto') });
            try { S.stream = await cam.startCamera(); } catch (e) { S.why = 'The camera was not allowed or did not open'; S.camErr = String((e && (e.name || e.message)) || e).slice(0, 80); } // (camErr: the browser's own word for it, for the report)
          }
          if (S.stream && wantHands) {
            hands = hands || VRE.hands({ vid, MP, count: 2 }); // both hands are found; the ring follows one, and a borrower (the atlas) may use both
            try { if (!hands.lm) await hands.loadHands(); S.hands = true; } catch (e) { S.why = 'The hand finder could not be loaded'; }
          }
          if (S.why && answer !== 'refused') say(S.why + '. Rest the ring on a thing for a second to pick it, or press the viewer\'s button.');
        }
        root.hidden = false;
        // straight ahead is set as the count ends, with the phone already in the viewer, not when Start was pressed
        S.counting = true; S.count = performance.now() + (o.countMs != null ? o.countMs : 3000) + 400;
        S.on = true;
        layout();
        try { if (navigator.wakeLock) wake = await navigator.wakeLock.request('screen'); } catch (e) {}
        noteM.visible = true; head.recenter(); pinch.reset(); guard.reset(); gate.reset();
        dev.show();
        if (o.onStart) o.onStart(sh);
        last = performance.now();
        requestAnimationFrame(frame);
      },
      // Runs a game inside this page, in a frame over the whole screen (only a page of this same site can be: another
      // site's page is opened the ordinary way). The camera, the sound and the motion sensors stay with this page and
      // are lent to the game, so nothing is asked again. This page goes quiet when the game says it is running, and
      // wakes when the game's Exit is pressed.
      canHost(url) { try { return new URL(url, location.href).origin === location.origin; } catch (e) { return false; } },
      play(url, opt) {
        if (S.game) return S.game;
        if (VRE.host) return null; // one level only: a page that is itself running inside a home screen does not run another inside itself
        const fr = document.createElement('iframe');
        fr.allow = 'camera; microphone; gyroscope; accelerometer; magnetometer; xr-spatial-tracking; autoplay; fullscreen; screen-wake-lock';
        fr.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:60;background:#000;opacity:0;pointer-events:none';
        const G = (S.game = { frame: fr, url, shown: false, t0: performance.now(), lookDown: true }); // (lookDown: does looking at your feet go home from this page; see VRE_HOST.lookDown)
        // (2.99.14) the game's own picture: the largest canvas showing in its page, for the Webcam's "what you see" while it plays
        G.canvas = () => { try { let best = null, area = 0; fr.contentDocument.querySelectorAll('canvas').forEach((c) => { const r = c.getBoundingClientRect(), a = r.width * r.height; if (a > area && c.width > 0 && getComputedStyle(c).display !== 'none') { area = a; best = c; } }); return best; } catch (e) { return null; } };
        // The way home from inside a game, without taking the viewer off, the same in every game and at any moment:
        // look down at your feet and keep looking for a second and a half, or hold the viewer's button for as long.
        // A card in each eye says so when the game starts, and fills while you do either. (After a round a game waits
        // for another; before this there was no way out but the Exit button on the glass.)
        const way = $('vreWayBox'), LOOK_DOWN = -48, HOLD_MS = 1500, wf = new THREE.Vector3();
        if (!way.firstChild) { const one = () => { const d = document.createElement('div'); d.className = 'vreWay'; d.innerHTML = '<span></span><i><b></b></i>'; return d; }; way.appendChild(one()); if (STEREO) way.appendChild(one()); }
        const card = (text, part) => { way.hidden = !text; if (!text) return; way.querySelectorAll('.vreWay').forEach((d) => { d.firstChild.textContent = text; d.querySelector('b').style.width = Math.round(100 * Math.max(0, Math.min(1, part))) + '%'; d.querySelector('i').style.visibility = part == null ? 'hidden' : 'visible'; }); };
        let downSince = 0, pressSince = 0, hintUntil = 0;
        const watch = () => {
          if (S.game !== G || !G.shown) return;
          const t = performance.now();
          head.apply(); // (nothing is drawn here meanwhile; this only reads which way the head is turned)
          const pitch = Math.asin(Math.max(-1, Math.min(1, wf.set(0, 0, -1).applyQuaternion(camera.quaternion).y))) / D;
          downSince = G.lookDown && pitch < LOOK_DOWN ? downSince || t : 0;
          const held = Math.max(downSince ? t - downSince : 0, pressSince ? t - pressSince : 0);
          if (held >= HOLD_MS) return window.VRE_HOST && window.VRE_HOST.back();
          if (held > 250) card('Going home\u2026', held / HOLD_MS);
          else if (t < hintUntil) card(G.lookDown ? 'To go home: look down at your feet, or hold the button' : 'To go home: hold the button', null);
          else card('', 0);
        };
        const press = () => { pressSince = performance.now(); }, lift = () => { pressSince = 0; };
        const show = () => {
          if (G.shown || S.game !== G) return;
          G.shown = true; fr.style.opacity = '1'; fr.style.pointerEvents = 'auto'; S.paused = true;
          hintUntil = performance.now() + 5000;
          G.watch = setInterval(watch, 100);
          try { const w = fr.contentWindow; w.addEventListener('pointerdown', press, true); w.addEventListener('pointerup', lift, true); w.addEventListener('pointercancel', lift, true); } catch (e) {}
          if (opt && opt.onShown) opt.onShown();
        };
        const pass = (e) => { // the motion sensors, passed on: a frame is not always given them itself
          try { const w = fr.contentWindow; if (w && w.DeviceOrientationEvent && e.alpha != null) w.dispatchEvent(new w.DeviceOrientationEvent('deviceorientation', { alpha: e.alpha, beta: e.beta, gamma: e.gamma, absolute: e.absolute })); } catch (x) {}
        };
        window.addEventListener('deviceorientation', pass);
        // The hand finder, lent. It must never be handed a time earlier than one it has had, and a frame keeps its own
        // clock, which starts again from nothing; so whatever time the game gives, this page's own clock is used.
        let lent = null;
        if (hands && hands.lm) {
          let took = 0, lastAt = null;
          const look = (src, both) => {
            lent.looks++;
            const t0 = performance.now();
            try {
              const res = real().detectForVideo(src, stamp());
              counted(res && res.landmarks ? res.landmarks.length : 0);
              // a game is lent one hand, and the same one from look to look: with two in sight, the one it had
              if (!both && res && res.landmarks && res.landmarks.length > 1) {
                const i = hands.pick(res.landmarks, lastAt), one = (a) => (a && a[i] ? [a[i]] : []);
                return { landmarks: one(res.landmarks), worldLandmarks: one(res.worldLandmarks), handednesses: one(res.handednesses) };
              }
              return res;
            } finally { took = performance.now() - t0; }
          };
          const real = () => hands.lm;
          const mk = (both) => {
            const L = { handSys: hands.handSys, errText: hands.errText, loadHands: async () => {}, handSwap: hands.handSwap, roi: hands.roi, roiSource: hands.roiSource, pick: hands.pick, count: both ? 2 : 1, /* (pick and count: what a page's own finder has, so a page written for its own works with the lent one) */
              roiAfter(lm, all) { if (both) hands.roi.two = true; hands.roiAfter(lm, both ? all : null); if (lm) lastAt = { x: lm[9].x, y: lm[9].y }; dev.saw(lm, 'game', took); } }; // (the dev view is told what each look found, whoever asked for it)
            Object.defineProperty(L, 'lm', { get() { return real() ? { detectForVideo: (src) => look(src, both), close() {} } : null; } });
            Object.defineProperty(L, 'looks', { get: () => lent.looks });
            if (both && hands.lookApart) { L.apart = hands.apart; L.lookApart = (time, now, rightFirst) => { lent.looks++; const t0 = performance.now(); try { const r = hands.lookApart(stamp(), now, rightFirst); counted(r.all.length); dev.saw(r.fresh ? r.main : null, 'game', performance.now() - t0); return r; } finally { took = performance.now() - t0; } }; } /* (two hands wherever they are, lent too: a game with a thing for each hand finds them apart as the home does; this page's own clock, as for every look) */
            return L;
          };
          lent = { looks: 0 };
          lent.one = mk(false); lent.two = mk(true);
        }
        window.VRE_HOST = {
          hands: lent ? lent.one : null,   // one hand, for a game
          hands2: lent ? lent.two : null,  // both hands, for a borrower that can use them (the atlas's two-hand zoom)
          // the home's own video element, playing the camera. A game uses this very element as its picture; a second
          // element showing the same camera, inside the frame, may sit frozen on a phone, and then nothing is looked for
          video: vid,
          // What a game is given as "the camera" is a stand-in that cannot be switched off. A game stops its camera
          // when its page goes out of sight, and being taken away by the home is going out of sight: on the phone
          // (28 Nov) that switched the home's own camera off, and the home had to ask for it again. The picture
          // itself the game gets from the video element above.
          stream: S.stream ? { active: true, id: S.stream.id, lent: true, getTracks: () => [], getAudioTracks: () => [], getVideoTracks: () => S.stream.getVideoTracks().map((t) => ({ label: t.label, kind: t.kind, readyState: t.readyState, getSettings: () => t.getSettings(), getCapabilities: () => (t.getCapabilities ? t.getCapabilities() : {}), applyConstraints: async () => {}, stop() {} })) } : null,
          audio: sound.ac, info,
          ready: show,
          // For a page in which looking down is part of its use (a sky all round you, the ground under your feet):
          // lookDown(false) and looking at your feet no longer goes home from this page; holding the button still
          // does, and the card says only that. lookDown(true) puts it back; lookDown() changes nothing. All three
          // answer with what is now in force. It belongs to this one running of this one page: the next page begins
          // with it on, and a call from a page that is no longer the one running changes nothing (and is told "on").
          lookDown(on) { if (S.game !== G) return true; if (on != null) { G.lookDown = !!on; if (!G.lookDown) downSince = 0; } return G.lookDown; },
          back() {
            if (S.game !== G) return;
            window.removeEventListener('deviceorientation', pass);
            clearInterval(G.watch); clearTimeout(G.timer); way.hidden = true;
            if (hands) hands.roi.two = false;
            S.game = null; window.VRE_HOST = null;
            const real = S.stream;
            fr.remove();
            // whatever the game did on its way out, this page's picture is put back as it was
            if (real && vid.srcObject !== real) { vid.srcObject = real; const pl = vid.play(); if (pl && pl.catch) pl.catch(() => {}); }
            else if (real && vid.paused) { const pl = vid.play(); if (pl && pl.catch) pl.catch(() => {}); }
            S.paused = false; pinch.reset(); guard.reset(); gate.reset(); head.recenter();
            if (opt && opt.onBack) opt.onBack();
          },
        };
        G.timer = setTimeout(show, 15000); // a game that never says it is running is shown anyway
        fr.src = url;
        root.appendChild(fr);
        return G;
      },
      stop() {
        if (!S.on) return;
        if (S.game && window.VRE_HOST) window.VRE_HOST.back();
        S.on = false;
        dev.show();
        head.stop();
        root.hidden = true;
        if (S.stream) { S.stream.getTracks().forEach((t) => t.stop()); S.stream = null; vid.srcObject = null; }
        S.front = false; // the next Start opens the back camera again
        try { if (wake) wake.release(); } catch (e) {}
        wake = null;
        if (o.onExit) o.onExit(sh);
      },
    };
    $('vreRecenter').onclick = () => head.recenter();
    $('vreExit').onclick = () => sh.stop();
    return sh;
  };

