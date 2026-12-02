#!/usr/bin/env node
// Checks the VR engine by opening examples/demo.html in headless Chromium. Run from the repo root:
//   node tests/engine.test.cjs [--out DIR]
// Exits 1 if any check fails. Saves a screenshot of the demo (default: the system's temp folder).
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), { execSync } = require('child_process');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
const outArg = process.argv.indexOf('--out'), OUT = outArg > 0 ? path.resolve(process.argv[outArg + 1]) : path.join(os.tmpdir(), 'vr-engine-test');

// three.js r128 comes from cdnjs, which a sandbox may block; a copy from npm is served in its place
function threeJs() {
  const dir = path.join(os.tmpdir(), 'vr-run-three'), file = path.join(dir, 'package/build/three.min.js');
  if (!fs.existsSync(file)) { fs.mkdirSync(dir, { recursive: true }); execSync('npm pack three@0.128.0 --silent && tar xzf three-0.128.0.tgz', { cwd: dir, stdio: 'ignore' }); }
  return file;
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 2 });
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/three.min.js', (r) => r.fulfill({ path: threeJs(), contentType: 'text/javascript' }));
  await page.goto(base + '/examples/demo.html', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__demo && window.__demo.lens.fov, null, { timeout: 15000 });
  const r = await page.evaluate(() => {
    const out = [], ok = (name, pass, got) => out.push({ name, pass: !!pass, got });
    const near = (a, b, tol) => Math.abs(a - b) <= (tol || 1e-6);
    ok('engine has a version', /^\d+\.\d+\.\d+$/.test(VRE.version), VRE.version);
    ok('every part is there', ['mirror', 'subdivide', 'store', 'qr', 'screen', 'lens', 'lensKit', 'handRig', 'orient', 'textPlane', 'drawText', 'OneEuro', 'med3', 'Motion', 'camera', 'lensChoice', 'hands', 'head', 'eyes', 'homeStart', 'exitTo', 'steady', 'glide', 'handGuard', 'lookGate', 'fileStore', 'recorder', 'sound'].every((k) => VRE[k]));
    ok('mirror calls left then right', JSON.stringify(VRE.mirror((s) => s)) === '[-1,1]');
    ok('subdivide(0) is the whole picture', JSON.stringify(VRE.subdivide(0)) === '[{"s":1,"cx":0.5,"cy":0.5}]');
    const g = VRE.subdivide(1).map((c) => [c.cx, c.cy]);
    ok('subdivide(1): nine half-size parts, middle first, then below, sides, above', JSON.stringify(g) === '[[0.5,0.5],[0.5,0.75],[0.25,0.5],[0.75,0.5],[0.25,0.75],[0.75,0.75],[0.5,0.25],[0.25,0.25],[0.75,0.25]]', g.length);
    const g2 = VRE.subdivide(2);
    ok('subdivide(2): forty-nine quarter-size parts, all inside the picture', g2.length === 49 && g2.every((c) => c.s === 0.25 && c.cx - c.s / 2 >= -1e-9 && c.cx + c.s / 2 <= 1 + 1e-9 && c.cy - c.s / 2 >= -1e-9 && c.cy + c.s / 2 <= 1 + 1e-9), g2.length);
    // lens fitting, on an iPhone-sized screen (852 x 393 points)
    const L = __demo.lens, u = L.uniforms, wmm = innerWidth / (460 / 3 / 25.4);
    { // the lens fitting for a page with several drawing surfaces (the atlas's own, moved into the engine in 1.9.0)
      const K = window.__demo, D = Math.PI / 180, paced = [];
      const kit = VRE.lensKit({ size: () => 100, onPace: (ms) => paced.push(ms) });
      let threw = ''; try { kit.render(K.renderer, K.scene, K.camera, 0.032); kit.render(K.renderer, K.scene, K.camera, 0.032); } catch (e) { threw = String(e); }
      const L = kit.all()[0] || {}, f = K.lens.fov, e = L.ext || {};
      ok('lensKit draws both eyes through the lens for a scene and camera given at each picture, and keeps one set of pictures a drawing surface', !threw && kit.all().length === 1 && L.ew > 64 && L.eh > 64 && L.rt && L.rt.width === L.ew * 2, threw || [L.ew, L.eh].join());
      ok('lensKit and lens agree on how far each eye sees each way (the same viewer, the same figures)', near(Math.atan(e.outer) / D, f.outer, 0.01) && near(Math.atan(e.inner) / D, f.inner, 0.01) && near(Math.atan(e.up) / D, f.up, 0.01) && near(Math.atan(e.down) / D, f.down, 0.01), JSON.stringify([e, f]));
      const w0 = L.ew, now = performance.now(); L.ema = 30; L.last = now - 30; L.slowAt = now - 1100; kit.render(K.renderer, K.scene, K.camera, 0.032);
      ok('lensKit puts smooth before sharp: pictures late for a second and each eye is drawn a step less sharp, and the page is told the pace', L.q === 0.85 && L.ew < w0 && L.holdTo > now && paced.length >= 1, [L.q, w0, L.ew, paced.length].join());
    }
    { // the atlas's hand rig, moved into the engine in 1.10.0: the keeping going of camera and finder
      const R = VRE.handRig, calls = [];
      const live = { readyState: 'live' }, mk = (track, time) => ({ state: 'on', lm: { close() { calls.push('close'); } }, errs: 0, stream: { getVideoTracks: () => [track] }, vid: { paused: false, currentTime: time, play() {} } });
      const h1 = mk({ readyState: 'ended' }, 1), k1 = R.keeper({ hand: h1, makeFinder: () => { calls.push('finder'); return Promise.resolve(); }, stop: () => calls.push('stop'), start: () => calls.push('start') });
      k1(1000); k1(2000); const once = calls.join(); k1(7000); const twice = calls.join();
      ok('handRig: a camera that has ended gets the hands stopped and started again, and not more than once in five seconds', typeof R.openCamera === 'function' && typeof R.finder === 'function' && once === 'stop,start' && twice === 'stop,start,stop,start' && h1.restarts === 2, twice);
      calls.length = 0;
      const h2 = mk(live, 5), k2 = R.keeper({ hand: h2, makeFinder: () => { calls.push('finder'); return Promise.resolve(); }, stop: () => calls.push('stop'), start: () => calls.push('start') });
      k2(100); h2.vid.currentTime = 5.1; h2.errs = 31; k2(200); h2.vid.currentTime = 5.2; k2(300);
      ok('handRig: a finder that keeps failing while the camera is fine is closed and made afresh, once, with the camera left alone', calls.join() === 'close,finder' && h2.lm === null && h2.remakes === 1, calls.join());
      calls.length = 0;
      const h3 = mk({ readyState: 'ended' }, 1); h3.lent = true; R.keeper({ hand: h3, makeFinder: () => calls.push('finder'), stop: () => calls.push('stop'), start: () => calls.push('start') })(1000);
      const h4 = mk(live, 9), k4 = R.keeper({ hand: h4, makeFinder: () => calls.push('finder'), stop: () => calls.push('stop'), start: () => calls.push('start') }); k4(100); k4(3000); const early = calls.join(); k4(4500);
      ok('handRig: a lent camera is left to its owner; a picture that has not changed for four seconds counts as stuck', early === '' && calls.join() === 'stop,start', calls.join());
    }
    { // a cursor for each hand (1.14.0), for an app in which the hands do the pointing
      const hand = (u, v) => { const h = Array.from({ length: 21 }, () => ({ x: 0, y: 0 })); h[8] = { x: u, y: v }; return h; };
      const C = VRE.handCursors();
      C.feed([hand(0.7, 0.5), hand(0.3, 0.6)], 0);
      ok('hand cursors: two hands appearing together are told apart by side (the one on the left of the picture is L), whatever order the finder lists them in', C.L.ok && C.R.ok && near(C.L.u, 0.3) && near(C.R.u, 0.7) && C.both === 1, JSON.stringify([C.L, C.R]));
      // they cross: L moves right and R moves left, a little at a time, the finder's order changing as it likes
      let t = 0; for (let k = 1; k <= 10; k++) { t += 33; const a = hand(0.3 + 0.05 * k, 0.6), b = hand(0.7 - 0.05 * k, 0.5); C.feed(k % 2 ? [a, b] : [b, a], t); }
      ok('hand cursors: when the hands cross, each cursor stays with its own hand (L is now on the right of the picture)', near(C.L.u, 0.8) && near(C.R.u, 0.2) && near(C.L.v, 0.6) && near(C.R.v, 0.5), JSON.stringify([C.L.u, C.R.u]));
      t += 33; C.feed([hand(0.22, 0.5)], t);
      ok('hand cursors: with one hand out of sight, the other keeps its own cursor and the missing one is marked not seen', C.R.ok && near(C.R.u, 0.22) && !C.L.ok && near(C.L.u, 0.8), JSON.stringify([C.L, C.R]));
      const C2 = VRE.handCursors(); C2.feed([hand(0.8, 0.5)], 0); const side = [C2.L.ok, C2.R.ok]; C2.feed([hand(0.4, 0.5)], 33); C2.feed([], 66); C2.feed([hand(0.2, 0.5)], 1000);
      ok('hand cursors: a hand alone, with no history, takes the cursor of its side; it keeps it as it moves across; after being lost for a while it is placed by side again', side[0] === false && side[1] === true && C2.L.ok && near(C2.L.u, 0.2) && !C2.R.ok, JSON.stringify([side, C2.L.u, C2.R.ok]));
      const C3 = VRE.handCursors(); C3.feed([hand(0.2, 0.5)], 0); C3.feed([hand(0.23, 0.5)], 30); const a20 = C3.at(C3.L, 50, [0, 0])[0], a200 = C3.at(C3.L, 230, [0, 0])[0];
      ok('hand cursors: between camera pictures a cursor is carried forward by its speed (half-eased: 0.5 a second here), for a twentieth of a second at most', near(C3.L.vu, 0.5) && near(a20, 0.24) && near(a200, 0.255), [C3.L.vu, a20, a200].join());
    }
    { // hand tracks (1.18.0): each hand followed, and known as left or right by more than its side of the picture
      const hand = (u, v, lean) => { const h = Array.from({ length: 21 }, () => ({ x: u, y: v })); h[9] = { x: u, y: v }; h[0] = { x: u + (lean || 0), y: v + 0.15 }; return h; };
      const T = VRE.handTracks();
      T.feed([hand(0.3, 0.5, 0.1), hand(0.7, 0.5, -0.1)], 0); /* (arms crossed: the hand on the left of the picture has its wrist to the right of it) */
      ok('hand tracks: two hands appearing with their arms crossed are named by the lean of each arm, not by side: the one on the left of the picture, its wrist to its right, is the right hand', T.R.ok && T.L.ok && near(T.R.u, 0.3) && near(T.L.u, 0.7) && T.R.sure > 0 && T.L.sure > 0 && T.who(0) === 'R' && T.who(1) === 'L', JSON.stringify([T.L, T.R]));
      let t = 0; for (let k = 1; k <= 10; k++) { t += 33; const a = hand(0.3 + 0.04 * k, 0.5, 0.1), b = hand(0.7 - 0.04 * k, 0.5, -0.1); T.feed(k % 2 ? [a, b] : [b, a], t); }
      ok('hand tracks: as the hands uncross, each track stays with its own hand, whatever order the finder lists them in, and nothing is handed over', near(T.R.u, 0.7) && near(T.L.u, 0.3) && T.swaps === 0 && T.both === 11, JSON.stringify([T.L.u, T.R.u, T.swaps]));
      const T2 = VRE.handTracks(); T2.feed([hand(0.25, 0.5, 0)], 0, [[{ categoryName: 'Left', score: 0.95 }]]);
      ok('hand tracks: one hand alone on the left of the picture, which the hand finder calls "Left" (named as in a mirror: through a back camera, your right), is the right hand', T2.R.ok && !T2.L.ok, JSON.stringify([T2.L.ok, T2.R.ok, T2.R.sure]));
      const T3 = VRE.handTracks(); T3.feed([hand(0.3, 0.5, 0)], 0); const first = T3.who(0); let s = 0; const names = [];
      for (let k = 1; k <= 24; k++) { s += 33; T3.feed([hand(0.3, 0.5, 0.1)], s, [[{ categoryName: 'Left', score: 0.9 }]]); names.push(T3.who(0)); }
      const at = names.indexOf('R');
      ok('hand tracks: a hand first taken for the left (nothing to go on but its side) and then seen, for half a second without a break, to be a right hand, is handed over to the right track: once, not at once, and it stays', first === 'L' && at >= 15 && at <= 20 && names.slice(at).every((n) => n === 'R') && T3.swaps === 1 && near(T3.R.u, 0.3) && !T3.L.ok, JSON.stringify([first, at, T3.swaps]));
      const T4 = VRE.handTracks(); T4.feed([hand(0.3, 0.5, -0.1), hand(0.7, 0.5, 0.1)], 0); let q = 0; for (let k = 1; k <= 30; k++) { q += 33; T4.feed([hand(0.3, 0.5, -0.1), hand(0.7, 0.5, 0.1)], q); }
      ok('hand tracks: two hands each plainly its own are never handed over', T4.swaps === 0 && near(T4.L.u, 0.3) && near(T4.R.u, 0.7) && T4.L.sure > 0.5 && T4.R.sure > 0.5, JSON.stringify([T4.swaps, T4.L.sure, T4.R.sure]));
      const T5 = VRE.handTracks(); T5.feed([hand(0.2, 0.5, -0.1)], 0); T5.feed([hand(0.23, 0.5, -0.1)], 30); const a20 = T5.at(T5.L, 50, [0, 0])[0]; T5.feed([], 60); const lost = T5.L.ok; T5.feed([hand(0.8, 0.5, 0.1)], 1000);
      ok('hand tracks: between looks a track is carried forward by its speed; a hand not seen is marked so; and after a while away, a hand is placed afresh by its clues', near(T5.L.vu, 0.5) && near(a20, 0.24) && lost === false && T5.R.ok && near(T5.R.u, 0.8) && !T5.L.ok, JSON.stringify([T5.L.vu, a20, lost, T5.R.ok]));
      const T6 = VRE.handTracks({ mirrored: true }); T6.feed([hand(0.3, 0.5, 0.1)], 0, [[{ categoryName: 'Left', score: 0.9 }]]);
      ok('hand tracks: through a front camera (a mirror) every clue is read the other way round', T6.L.ok && !T6.R.ok, JSON.stringify([T6.L.ok, T6.R.ok]));
    }
    { // hand tracks grading themselves (1.19.0): only when asked, and they get better by it
      const hand = (u, v, lean) => { const h = Array.from({ length: 21 }, () => ({ x: u, y: v })); h[9] = { x: u, y: v }; h[0] = { x: u + (lean || 0), y: v + 0.15 }; return h; };
      const lab = (n) => [{ categoryName: n, score: 0.95 }];
      // a camera that gives the labels the other way round from what is assumed: the right hand (on the right, its wrist to the right) is called "Right"
      const A = VRE.handTracks({ learn: true }), B = VRE.handTracks(); let t = 0;
      for (let k = 0; k < 120; k++) { t += 33; const two = [hand(0.3, 0.5, -0.1), hand(0.7, 0.5, 0.1)], names = [lab('Left'), lab('Right')]; A.feed(two, t, names); B.feed(two, t, names); }
      const gA = A.grade(), A2 = VRE.handTracks({ learn: true, learned: A.learned() }), B2 = VRE.handTracks();
      A2.feed([hand(0.5, 0.5, 0)], 0, [lab('Right')]); B2.feed([hand(0.5, 0.5, 0)], 0, [lab('Right')]); /* (afterwards, a hand with nothing to go on but its label) */
      ok('hand tracks, grading themselves: where the hand finder\'s label is steadily the opposite of the arm and the side, its sense is turned round, and a hand then known only by its label is named rightly; what was learnt can be kept and started from; without learning, it is named as before', gA.turned === true && gA.clues.label > 0.7 && A.swaps === 0 && A2.R.ok && !A2.L.ok && A2.grade().turned === true && B2.L.ok && !B2.R.ok && B.grade().turned === false && B.grade().learning === false, JSON.stringify([gA, A2.R.ok, B2.L.ok]));
      // carrying forward: a hand that sweeps is best carried at its full speed; a hand that only trembles is best not carried at all
      const S = VRE.handTracks({ learn: true }); let q = 0; for (let k = 0; k < 80; k++) { q += 33; S.feed([hand(0.1 + 0.008 * k, 0.5, 0.1)], q); }
      const J = VRE.handTracks({ learn: true }); q = 0; for (let k = 0; k < 80; k++) { q += 33; J.feed([hand(0.6 + (k % 2 ? 0.006 : -0.006), 0.5, 0.1)], q); }
      const gs = S.grade(), gj = J.grade(), stillAt = J.at(J.R, q + 40, [0, 0])[0], N = VRE.handTracks(); q = 0; for (let k = 0; k < 80; k++) { q += 33; N.feed([hand(0.6 + (k % 2 ? 0.006 : -0.006), 0.5, 0.1)], q); } const carried = Math.abs(N.at(N.R, q + 40, [0, 0])[0] - N.R.u);
      ok('hand tracks, grading themselves: each look marks the last guess of where the hand would be; a sweeping hand is found to be best carried at full speed, a trembling one not at all (so its place holds still, where without learning it is thrown about), and the grade says how far off the guesses are', gs.carry === 1 && gs.miss < 0.004 && gj.carry === 0 && Math.abs(stillAt - J.R.u) < 1e-9 && carried > 0.004 && gs.score > gj.score && gs.looks >= 70, JSON.stringify([gs, gj, stillAt, carried]));
      // a clue that is no better than a coin loses its say: the label here is right or wrong at random, the arm is plain
      const R2 = VRE.handTracks({ learn: true }); let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff); q = 0;
      for (let k = 0; k < 300; k++) { q += 33; R2.feed([hand(0.3, 0.5, -0.1), hand(0.7, 0.5, 0.1)], q, [lab(rnd() < 0.5 ? 'Left' : 'Right'), lab(rnd() < 0.5 ? 'Left' : 'Right')]); }
      const gr = R2.grade(); const R3 = VRE.handTracks({ learn: true, learned: R2.learned() }); R3.feed([hand(0.45, 0.5, 0.05)], 0, [lab('Right')]); const U = VRE.handTracks(); U.feed([hand(0.45, 0.5, 0.05)], 0, [lab('Right')]);
      ok('hand tracks, grading themselves: a clue found to be right no more often than a coin (here the label) loses most of its say, so a hand whose arm leans a little to the right is named the right hand against a wrong label, where without learning the label wins; the two hands were never swapped meanwhile', gr.clues.label < 0.65 && gr.clues.lean > 0.5 && R2.swaps === 0 && R3.R.ok && U.L.ok, JSON.stringify([gr, R3.R.ok, U.L.ok]));
    }
    { // a hand shape, held (1.13.0)
      const got = [], H = VRE.gestureHold({ ms: 600, onGesture: (n) => got.push(n) });
      const r = [H.feed('Thumb_Up', 0.9, 0), H.feed('Thumb_Up', 0.9, 300), H.feed('Thumb_Up', 0.9, 590)], first = got.length;
      const at600 = H.feed('Thumb_Up', 0.9, 600), again = [H.feed('Thumb_Up', 0.9, 900), H.feed('Thumb_Up', 0.9, 2000)].filter(Boolean).length;
      ok('a hand shape held: nothing until it has been held 600 ms, then it is given once, and not again however long it is held', r.every((x) => x === null) && first === 0 && at600 === 'Thumb_Up' && again === 0 && got.join() === 'Thumb_Up', got.join());
      H.feed('None', 0.9, 2100); H.feed('Thumb_Up', 0.9, 2200); const tooSoon = H.feed('Thumb_Up', 0.9, 2900); // (let go for only 100 ms: still the same holding)
      H.feed('', 0, 3000); H.feed('', 0, 3300); H.feed('Thumb_Up', 0.9, 3400); const anew = H.feed('Thumb_Up', 0.9, 4000);
      ok('a hand shape held: it must be let go for a quarter of a second before it can be given again', tooSoon === null && anew === 'Thumb_Up' && got.length === 2, got.join());
      const H2 = VRE.gestureHold({ ms: 600 }); H2.feed('Open_Palm', 0.9, 0); H2.feed('Victory', 0.9, 400); const broken = H2.feed('Victory', 0.9, 700), kept = H2.feed('Victory', 0.9, 1000);
      const H3 = VRE.gestureHold({ ms: 600 }); H3.feed('Open_Palm', 0.4, 0); const unsure = H3.feed('Open_Palm', 0.4, 900); H3.feed('None', 0.99, 1000); const none = H3.feed('None', 0.99, 2000);
      ok('a hand shape held: a change of shape starts the count again; an unsure shape (under 0.6) and "None" are never given', broken === null && kept === 'Victory' && unsure === null && none === null, [broken, kept, unsure, none].join());
    }
    { // telling objects apart (1.12.0): the recogniser's answers turned into things with directions, and remembered
      VRE.store.set('vrThingsTest', []);
      const T = VRE.things({ key: 'vrThingsTest' }), box = (name, score, x, y, w, h) => ({ boundingBox: { originX: x, originY: y, width: w, height: h }, categories: [{ categoryName: name, score }] });
      let res = { detections: [box('tv', 0.8, 280, 200, 80, 80), box('cup', 0.3, 0, 0, 10, 10)] }, asked = 0;
      const vid = { readyState: 4, videoWidth: 640, videoHeight: 480 };
      T.use({ detectForVideo: () => { asked++; return res; } });
      const r = T.read(res, 640, 480), d0 = T.dir({ cx: 0.5, cy: 0.5, w: 0.125 }, 90, 0.75, 0), d1 = T.dir({ cx: 1, cy: 0.5, w: 0 }, 90, 0.75, 0), d2 = T.dir({ cx: 0.5, cy: 0, w: 0 }, 90, 0.75, 0), d3 = T.dir({ cx: 1, cy: 0.5, w: 0 }, 90, 0.75, 90);
      ok('things: an answer becomes a name, a sureness and a box in parts of the picture; an unsure one (under a half) is left out', r.length === 1 && r[0].name === 'tv' && r[0].score === 0.8 && near(r[0].cx, 0.5) && near(r[0].cy, 0.5) && near(r[0].w, 0.125), JSON.stringify(r));
      ok('things: the middle of the picture is straight ahead; its right edge is half the view across (45 of 90 degrees); its top is up by the picture\'s shape (36.9); a picture turned a quarter puts its right edge above', near(d0.yaw, 0) && near(d0.pitch, 0) && near(d1.yaw, Math.PI / 4) && near(d2.pitch, Math.atan(0.75)) && near(d3.pitch, Math.PI / 4) && near(d3.yaw, 0), JSON.stringify([d0, d1, d2, d3]));
      const idle = T.look(vid, 1000, { yaw: 0, pitch: 0, across: 90 }), a0 = asked;
      T.scan(60000); const l1 = T.look(vid, 1000, { yaw: 1, pitch: 0.1, across: 90 }), l2 = T.look(vid, 1200, { yaw: 1, pitch: 0.1, across: 90 }), a1 = asked;
      T.look(vid, 1400, { yaw: 1.1, pitch: 0.1, across: 90 }); const one = T.map.length, m = T.where('tv'), yawA = m.yaw, nA = m.n;
      T.look(vid, 1800, { yaw: 3, pitch: 0, across: 90 }); const two = T.map.length;
      ok('things: nothing is looked for until a scan is on; then one look, and not another until 400 ms have gone by', idle === null && a0 === 0 && l1 && l1.length === 1 && l2 === null && a1 === 1, [a0, a1].join());
      ok('things: a tv seen with the head turned 1 radian is remembered there; seen again 0.1 radian off it is the same tv, its place eased a third of the way (1.03); seen 2 radians off it is a second one', one === 1 && near(yawA, 1.03) && nA === 2 && two === 2 && near(T.where('tv').yaw, 1.03) && T.all().length === 2, JSON.stringify(T.map));
      T.until = 0; const after = T.look(vid, 5000, {}), kept = VRE.things.saved('vrThingsTest');
      ok('things: a scan stops by itself when its time is up, and what was found is kept on the phone for the games to read', after === null && T.on === false && kept.length === 2 && kept[0].name === 'tv' && VRE.things({ key: 'vrThingsTest' }).map.length === 2, JSON.stringify(kept));
      T.forget(); ok('things: forgetting empties the map, here and on the phone', T.map.length === 0 && VRE.things.saved('vrThingsTest').length === 0);
    }
    { // the phone's turning as a quaternion, for a page that uses it its own way (the atlas's, moved into the engine in 1.11.0)
      const turns = [], o = VRE.orient({ onTurn: (r) => turns.push(r), touch: false }), f = new THREE.Vector3();
      const dir = (alpha, beta, gamma) => { o.handle({ alpha, beta, gamma }); return f.set(0, 0, -1).applyQuaternion(o.q).toArray().map((v) => +v.toFixed(3)); };
      const before = o.motion, level = dir(0, 90, 0), left = dir(40, 90, 0), up = dir(0, 120, 0);
      o.handle({ alpha: null });
      ok('orient: a phone held upright and level looks straight ahead; turned 40 degrees it looks 40 degrees to the left; tipped back 30 it looks 30 up; and it knows the sensors have answered', before === false && o.motion === true && near(level[0], 0, 0.002) && near(level[1], 0, 0.002) && near(level[2], -1, 0.002) && near(left[0], -Math.sin(40 * Math.PI / 180), 0.002) && near(left[2], -Math.cos(40 * Math.PI / 180), 0.002) && near(up[1], 0.5, 0.002) && o.rot === 0 && turns.length === 0, JSON.stringify([level, left, up]));
    }
    ok('lens centres are 63.9 mm apart', near((u.cR.value.x - u.cL.value.x) * wmm, 63.9, 0.01), ((u.cR.value.x - u.cL.value.x) * wmm).toFixed(2));
    ok('lens centres mirror about the middle of the screen', near(u.cL.value.x + u.cR.value.x, 1) && near(u.cL.value.y, u.cR.value.y));
    ok('lens centres are 32.2 mm above the bottom edge (35 mm less the bezel)', near(u.cL.value.y * (innerHeight / (460 / 3 / 25.4)), 32.2, 0.01));
    ok('the right eye sees what the left eye sees, mirrored', near(u.fL.value.x, u.fR.value.y) && near(u.fL.value.y, u.fR.value.x) && near(u.fL.value.z, u.fR.value.z) && near(u.fL.value.w, u.fR.value.w));
    ok('the two eyes are drawn with mirrored views', near(L.eyeL.projectionMatrix.elements[8] + L.eyeR.projectionMatrix.elements[8], 0) && near(L.eyeL.projectionMatrix.elements[0], L.eyeR.projectionMatrix.elements[0]));
    ok('no eye is drawn past 45 degrees from its lens', Math.max(L.fov.outer, L.fov.inner, L.fov.up, L.fov.down) <= 45 + 1e-6, JSON.stringify(L.fov));
    ok('distortion numbers are Google\'s', near(u.k.value.x, 0.33582564) && near(u.k.value.y, 0.55348791));
    // filters
    const f = new VRE.OneEuro(0.8, 3); let v = 0; for (let i = 0; i < 60; i++) v = f.f(1, i * 16);
    ok('One Euro filter holds a steady value', near(v, 1));
    const f2 = new VRE.OneEuro(0.8, 3); f2.f(0, 0); let w = 0; for (let i = 1; i < 120; i++) w = f2.f(1, i * 16);
    ok('One Euro filter follows a step', w > 0.95 && w <= 1.0001, w.toFixed(3));
    const mo = new VRE.Motion(); let o = null; for (let i = 0; i < 40; i++) o = mo.step([0.5, 0.5], i * 33);
    ok('Motion: a still hand is not led and not fast', o.fast === 0 && near(o.lead[0], 0.5, 1e-6));
    const mv = new VRE.Motion(); let q = null; for (let i = 0; i < 40; i++) q = mv.step([0.2 + i * 0.02, 0.5], i * 33); // 0.6 pictures a second
    ok('Motion: a fast hand is led ahead of where it was last seen', q.fast > 0.9 && q.lead[0] > 0.2 + 39 * 0.02, q.fast.toFixed(2) + ' ' + q.lead[0].toFixed(3));
    const mj = new VRE.Motion(); let c = null; for (let i = 0; i < 60; i++) c = mj.step([0.5 + (i % 2 ? 0.006 : -0.006), 0.5], i * 33);
    ok('Motion: a jittery still hand asks for more smoothing', c.calm < 0.85, c.calm.toFixed(2));
    const rc = VRE.recorder(); rc.frame(0, 0, [0, 0, 0, 1], null, null); const idle = rc.frames;
    rc.start({ game: 'test' }); const pts = Array.from({ length: 21 }, (_, i) => ({ x: 0.5 + i * 0.001, y: 0.25, z: 0.01 }));
    rc.frame(performance.now(), 70, [0, 0.7071, 0, 0.7071], pts, pts, [0.6]); rc.frame(performance.now(), 70, [0, 0, 0, 1], null, null); rc.event(performance.now(), 'shot', { hits: 1 }); rc.stop(); rc.frame(performance.now(), 0, [0, 0, 0, 1], null, null);
    const J = JSON.parse(rc.json());
    ok('recorder: nothing kept before start or after stop', idle === 0 && J.f.length === 2);
    ok('recorder: a found hand is 7 + 42 + 63 + 1 + extras numbers, a lost one 7', J.f[0].length === 7 + 42 + 63 + 1 + 1 && J.f[1].length === 7, J.f[0].length + ',' + J.f[1].length);
    ok('recorder: values survive as whole numbers', J.f[0][1] === 70 && J.f[0][3] === 7071 && J.f[0][7] === 5000 && J.f[0][8] === 2500 && J.f[0][J.f[0].length - 1] === 600 && J.e[0][1] === 'shot' && J.meta.game === 'test' && J.meta.engine === VRE.version);
    const lg = VRE.lookGate({ max: 60, slowMax: 30 });
    ok('lookGate: a repeated time, an earlier time and a repeated picture are all turned away', lg(1000, 1) && !lg(1000, 2) && !lg(990, 2) && !lg(1020, 1));
    let n60 = 0, n30 = 0; const lg2 = VRE.lookGate(); for (let i = 1; i <= 120; i++) if (lg2(5000 + i * 16.67, i)) n60++; const lg3 = VRE.lookGate(); for (let i = 1; i <= 120; i++) if (lg3(5000 + i * 16.67, i, true)) n30++;
    ok('lookGate: 60 a second when the view keeps up, 30 when it is slow', n60 >= 118 && n30 >= 58 && n30 <= 62, n60 + ',' + n30);
    { const sf = VRE.steady(1, 20), gg = { x: 0.3, v: 0 }; let sd = 7, mxs = 0, pv = 0.3; const rn = () => ((sd = (sd * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
      for (let i = 0; i < 90; i++) { if (i % 2 === 0) sf.f(0.3 + rn() * 0.004 + (i === 40 ? 0.05 : 0), i * 16.67); const xx = VRE.glide(gg, sf.f ? gg.x + (0.3 - gg.x) : 0.3, 0.03, 1 / 60); if (i > 20) mxs = Math.max(mxs, Math.abs(xx - pv)); pv = xx; }
      const sf2 = VRE.steady(1, 20); let worst = 0, last = 0.3; for (let i = 0; i < 60; i++) { const y = sf2.f(0.3 + rn() * 0.004 + (i === 30 ? 0.05 : 0), i * 33.3); if (i > 10) worst = Math.max(worst, Math.abs(y - last)); last = y; }
      ok('steady: a trembling still hand with a 5% spike moves the cleaned value under 0.2% a sighting', worst < 0.002, (worst * 100).toFixed(3) + '%');
      const g1 = { x: 0, v: 0 }; let past = 0, top = 0, p1 = 0; for (let i = 0; i < 200; i++) { const xx = VRE.glide(g1, 1, 0.11, 1 / 60, 2.6); if (xx > 1 + 1e-9) past++; top = Math.max(top, (xx - p1) * 60); p1 = xx; }
      ok('glide: arrives, never passes the target, keeps under the top speed', Math.abs(g1.x - 1) < 1e-3 && past === 0 && top <= 2.6 + 1e-6, g1.x.toFixed(4) + ' ' + past + ' ' + top.toFixed(2));
      const hg = VRE.handGuard(); const seq = [hg.sighting(0, 0.5, 0.5, 0.1), hg.sighting(33, 0.51, 0.5, 0.1), hg.sighting(66, 0.9, 0.5, 0.1), hg.sighting(99, 0.52, 0.5, 0.1), hg.sighting(132, 0.9, 0.5, 0.1), hg.sighting(165, 0.9, 0.5, 0.1), hg.sighting(198, 0.9, 0.5, 0.1), hg.sighting(231, 0.91, 0.5, 0.1)];
      ok('handGuard: one false jump is refused, a hand that really moved is taken up afresh', seq.join() === 'again,ok,doubt,ok,doubt,doubt,again,ok', seq.join());
      const pp = [hg.pinch(true), hg.pinch(false), hg.pinch(true), hg.pinch(true), hg.pinch(false), hg.pinch(false)];
      ok('handGuard: a pinch, and its release, must be seen twice running', pp.join() === 'false,false,false,true,true,false', pp.join()); }
    const m = VRE.med3(); m.f(1); m.f(9); ok('median of three drops a one-frame spike', m.f(1) === 1);
    VRE.store.set('vrEngineTest', { a: 1 });
    ok('saved settings come back', VRE.store.get('vrEngineTest', null).a === 1 && VRE.store.get('vrEngineMissing', 7) === 7);
    try { localStorage.removeItem('vrEngineTest'); } catch (e) {}
    const t = VRE.textPlane(1, 0.3, 200, 60); VRE.drawText(t, ['Hello']);
    ok('a text sign is a mesh with a canvas', t.isMesh && t.userData.c.width === 200 && t.userData.last.includes('Hello'));
    // the arm, as a body (1.25.0): a stand-in hand put at a known place and shown to the model as the camera would see it
    if (VRE.armModel) {
      const ACROSS = 68, ASP = 0.75, K = 2 * Math.tan((ACROSS * Math.PI) / 360);
      const shape = [[0, -0.055], [-0.02, -0.03], [-0.03, -0.01], [-0.04, 0.01], [-0.05, 0.03], [-0.035, 0.035], [-0.035, 0.07], [-0.035, 0.09], [-0.035, 0.105], [0, 0.04], [0, 0.08], [0, 0.1], [0, 0.115], [0.02, 0.035], [0.02, 0.07], [0.02, 0.09], [0.02, 0.1], [0.04, 0.03], [0.04, 0.06], [0.04, 0.075], [0.04, 0.085]]; /* (21 points of an open right hand facing the camera, in metres: wrist, thumb, four fingers) */
      const cx = (shape[0][0] + shape[5][0] + shape[9][0] + shape[13][0] + shape[17][0]) / 5, cy = (shape[0][1] + shape[5][1] + shape[9][1] + shape[13][1] + shape[17][1]) / 5;
      const seeHand = (P, scale) => { scale = scale || 1; const lm = [], wl = [], nrm = P.clone().normalize().negate(), rt = new THREE.Vector3(0, 1, 0).cross(nrm).normalize(), upv = nrm.clone().cross(rt).normalize(); /* (the hand faces the eye, as a hand held out does) */ shape.forEach((q) => { const W3 = P.clone().addScaledVector(rt, (q[0] - cx) * scale).addScaledVector(upv, (q[1] - cy) * scale), X = W3.x, Y = W3.y, Z = W3.z; lm.push({ x: 0.5 + X / -Z / K, y: 0.5 - Y / -Z / (K * ASP), z: 0 }); wl.push({ x: q[0] * 1.3, y: q[1] * 1.3, z: 0 }); }); return { lm, wl }; }; /* (the finder's metres given 30 percent too large, as it can be: the size is the model's own) */
      const view = { across: ACROSS, aspect: ASP, q: new THREE.Quaternion() };
      const P = new THREE.Vector3(0.15, -0.2, -0.45), A1 = VRE.armModel({ side: 'R' });
      let h = seeHand(P); for (let k = 0; k < 6; k++) A1.feed(h.lm, k * 33, Object.assign({ worlds: h.wl }, view));
      ok('the arm model: a hand seen at a known place is put there (within 3 cm), as far from the eyes as it is, and the shoulder is below and to its side', A1.ok && A1.hand.distanceTo(P) < 0.03 && near(A1.dist, P.length(), 0.03) && A1.shoulder.y < -0.15 && A1.shoulder.x > 0.1, [A1.hand.toArray().map((v) => +v.toFixed(3)), +A1.dist.toFixed(3)].join(' '));
      const up = A1.elbow.distanceTo(A1.shoulder), fo = A1.wrist.distanceTo(A1.elbow), midY = (A1.shoulder.y + A1.wrist.y) / 2;
      ok('the arm model: the elbow keeps the arm\'s two lengths (0.32 and 0.25 m) and hangs below the line from shoulder to wrist; the forearm\'s way points from elbow to wrist', near(up, 0.32, 0.002) && near(fo, 0.25, 0.002) && A1.elbow.y < midY && Math.abs(A1.fore.length() - 1) < 1e-6 && A1.fore.dot(A1.wrist.clone().sub(A1.elbow).normalize()) > 0.999, [up.toFixed(3), fo.toFixed(3), A1.elbow.y.toFixed(3), midY.toFixed(3)].join(' '));
      // steadiness: the hand's size jitters by up to 12 percent a look; the distance it gives jitters far less
      const A2 = VRE.armModel({ side: 'R' }); let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
      const raw = [], got = []; for (let k = 0; k < 90; k++) { const sc = 1 + (rnd() - 0.5) * 0.24; h = seeHand(P, sc); A2.feed(h.lm, k * 33, Object.assign({ worlds: shape.map((q) => ({ x: q[0], y: q[1], z: 0 })) }, view)); raw.push(P.length() / sc); if (k > 20) got.push(A2.dist); }
      const sd = (a) => { const m = a.reduce((x, y) => x + y, 0) / a.length; return Math.sqrt(a.reduce((x, y) => x + (y - m) * (y - m), 0) / a.length); };
      ok('the arm model: with the hand\'s apparent size jittering by 12 percent a look, the distance given jitters under half as much', sd(got) < 0.5 * sd(raw.slice(21)), sd(got).toFixed(4) + ' vs ' + sd(raw.slice(21)).toFixed(4));
      // a sighting that would need the hand to move faster than a hand can is doubted, until it is seen twice
      const A3 = VRE.armModel({ side: 'R' }); h = seeHand(P); for (let k = 0; k < 10; k++) A3.feed(h.lm, k * 33, Object.assign({ worlds: h.wl }, view)); const before = A3.hand.clone();
      const far = seeHand(new THREE.Vector3(-0.25, 0.1, -0.35)); A3.feed(far.lm, 330, Object.assign({ worlds: far.wl }, view)); const once = { doubts: A3.doubts, moved: A3.hand.distanceTo(before) };
      A3.feed(far.lm, 363, Object.assign({ worlds: far.wl }, view)); const twice = A3.hand.distanceTo(before);
      ok('the arm model: one sighting that would need the hand to jump faster than a hand can is not used (the hand stays put); seen twice running it is believed', once.doubts === 1 && once.moved < 0.005 && twice > 0.1, JSON.stringify(once) + ' then ' + twice.toFixed(3));
      // the reach: a hand that looks out of reach is held at arm's length from the shoulder
      const A4 = VRE.armModel({ side: 'R' }); const FAR = new THREE.Vector3(0.1, -0.1, -1.2); h = seeHand(FAR); for (let k = 0; k < 4; k++) A4.feed(h.lm, k * 33, Object.assign({ worlds: h.wl }, view));
      ok('the arm model: a hand that looks out of reach is held at the arm\'s full length from the shoulder, and says so', A4.stretched && near(A4.hand.distanceTo(A4.shoulder), 0.57 * 1.05 + 0.07, 0.002), A4.hand.distanceTo(A4.shoulder).toFixed(3));
      // the body turns after the head, slowly
      const A5 = VRE.armModel({ side: 'R' }); h = seeHand(P); A5.feed(h.lm, 0, Object.assign({ worlds: h.wl }, view)); const s0 = A5.shoulder.clone(), turned = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI / 2);
      A5.feed(null, 100, { q: turned }); const soon = A5.shoulder.distanceTo(s0); for (let k = 1; k <= 60; k++) A5.feed(null, 100 + k * 100, { q: turned }); const later = A5.shoulder.distanceTo(s0);
      ok('the arm model: the shoulder follows the head\'s turn slowly, as the body does (hardly at once, nearly all of it after six seconds)', soon < 0.03 && later > 0.25, soon.toFixed(3) + ' then ' + later.toFixed(3));
      // it grades itself (2.89.0): a still hand grades good; instability, losses and unclear or flickering pinches grade lower
      const G = VRE.armModel({ side: 'R' }); h = seeHand(P); for (let k = 0; k < 60; k++) G.feed(h.lm, k * 33, Object.assign({ worlds: h.wl }, view));
      const still = { grade: G.grade, word: G.word, steady: +G.marks.steady.toFixed(2), pinch: +G.marks.pinch.toFixed(2) };
      ok('the arm grades itself: a hand held still, seen every look, its spans agreeing and its fingers clearly apart, grades good (75 or more), and its steadiness is near full', still.word === 'good' && still.grade >= 75 && still.steady > 0.85 && still.pinch > 0.9, JSON.stringify(still));
      ok('the arm grades itself: the hand whose size jitters by 12 percent a look is marked less steady than the still one, and some of its looks are counted as jumps', A2.marks.steady < still.steady - 0.1 && A2.tally().jumps > 0, A2.marks.steady.toFixed(2) + ', ' + A2.tally().jumps + ' jumps');
      const thumb = shape[4].slice(), setThumb = (f) => { shape[4] = [thumb[0] + (shape[8][0] - thumb[0]) * f, thumb[1] + (shape[8][1] - thumb[1]) * f]; }, feedAt = (A, k0, n, f, gapMs) => { setThumb(f); const hh = seeHand(P); for (let k = 0; k < n; k++) A.feed(hh.lm, k0 + k * (gapMs || 33), Object.assign({ worlds: hh.wl }, view)); return k0 + n * (gapMs || 33); };
      const Pn = VRE.armModel({ side: 'R' }); let tt = feedAt(Pn, 0, 20, 0); tt = feedAt(Pn, tt, 20, 0.95); const closed = Pn.pinched; tt = feedAt(Pn, tt, 20, 0);
      const clean = Object.assign({ closed, mark: +Pn.marks.pinch.toFixed(2) }, Pn.tally());
      for (let k = 0; k < 12; k++) tt = feedAt(Pn, tt, 1, k % 2 ? 0 : 0.95);
      const flick = { flickers: Pn.tally().flickers, mark: +Pn.marks.pinch.toFixed(2) };
      tt = feedAt(Pn, tt, 40, 0); tt = feedAt(Pn, tt, 30, 0.47); const band = +Pn.marks.pinch.toFixed(2); setThumb(0);
      ok('the arm grades pinches: one clean pinch, closed and opened, is counted once with no flicker and full marks; a pinch opening and closing every look flickers and loses marks; thumb and finger held in the unclear band between lose them too', clean.closed && clean.pinches === 1 && clean.flickers === 0 && clean.mark > 0.9 && flick.flickers >= 5 && flick.mark < 0.5 && band < 0.3, JSON.stringify({ clean, flick, band }));
      const Ls = VRE.armModel({ side: 'R' }); h = seeHand(P); for (let k = 0; k < 30; k++) Ls.feed(h.lm, k * 33, Object.assign({ worlds: h.wl }, view)); const g0 = Ls.grade;
      for (let k = 1; k <= 25; k++) Ls.feed(null, 990 + k * 33, view); const lost = { ok: Ls.ok, grade: Ls.grade, seen: +Ls.marks.seen.toFixed(2), losses: Ls.tally().losses };
      for (let k = 0; k < 60; k++) Ls.feed(h.lm, 1840 + k * 33, Object.assign({ worlds: h.wl }, view));
      ok('the arm grades loss of tracking: with the hand gone for most of a second it is lost once, and its grade and its seen mark fall; found again, the gap is measured and the grade comes back', !lost.ok && lost.losses === 1 && lost.grade < g0 - 10 && lost.seen < 0.3 && Ls.tally().longestLoss > 700 && Ls.tally().longestLoss < 1000 && Ls.grade >= 75 && Ls.average() > 0, JSON.stringify(lost) + ' then ' + Ls.grade + ', gap ' + Ls.tally().longestLoss);
      // (1.26.0) where the hand is going: a hand swept across at a steady pace is foretold a tenth of a second ahead
      const Ah = VRE.armModel({ side: 'R' }); let lastP = null; for (let k = 0; k < 30; k++) { lastP = new THREE.Vector3(-0.25 + k * 0.012, -0.15, -0.45); h = seeHand(lastP); Ah.feed(h.lm, k * 33, Object.assign({ worlds: h.wl }, view)); }
      const nextP = new THREE.Vector3(-0.25 + 33 * 0.012, -0.15, -0.45), wayNow = lastP.clone().normalize(), wayNext = nextP.clone().normalize(), foretold = Ah.ahead(0.1), stood = Ah.ahead(0);
      const errAhead = foretold.angleTo(wayNext) * 57.3, errStill = wayNow.angleTo(wayNext) * 57.3, turnedQ = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), 0.4); Ah.feed(null, 30 * 33 + 10, Object.assign({ q: turnedQ }, view));
      ok('the arm model foretells where the hand is going: swept across at a steady pace, its way a tenth of a second ahead is under a third as far off as where it was last seen; a turn of the head alone does not move it', errAhead < errStill / 3 && Ah.ahead(0).angleTo(stood) < 1e-6, errAhead.toFixed(2) + ' deg vs ' + errStill.toFixed(2) + ' deg');
      // (1.27.0) the joints: each set from the tracked hand, turned so that +z runs along its bone and +x along the hinge
      const J = A1.joints, zOf = (q) => new THREE.Vector3(0, 0, 1).applyQuaternion(q), xOf = (q) => new THREE.Vector3(1, 0, 0).applyQuaternion(q);
      const toElbow = A1.elbow.clone().sub(A1.shoulder).normalize(), toWrist = A1.wrist.clone().sub(A1.elbow).normalize(), toHand = A1.hand.clone().sub(A1.wrist).normalize();
      const jointsOk = J.shoulder.at.equals(A1.shoulder) && J.elbow.at.equals(A1.elbow) && J.wrist.at.equals(A1.wrist) && zOf(J.shoulder.q).angleTo(toElbow) < 1e-3 && zOf(J.elbow.q).angleTo(toWrist) < 1e-3 && zOf(J.wrist.q).angleTo(toHand) < 1e-3 && xOf(J.elbow.q).angleTo(A1.hinge) < 1e-3 && Math.abs(A1.hinge.dot(toElbow)) < 1e-3 && Math.abs(A1.hinge.dot(toWrist)) < 1e-3 && near(A1.bend, toElbow.angleTo(toWrist) * 57.29578, 0.01);
      const Jn = VRE.armModel({ side: 'R' }), Jf = VRE.armModel({ side: 'R' }); h = seeHand(new THREE.Vector3(0.12, -0.15, -0.3)); for (let k = 0; k < 6; k++) Jn.feed(h.lm, k * 33, Object.assign({ worlds: h.wl }, view)); h = seeHand(new THREE.Vector3(0.15, -0.2, -0.62)); for (let k = 0; k < 6; k++) Jf.feed(h.lm, k * 33, Object.assign({ worlds: h.wl }, view));
      ok('the arm\'s joints: shoulder, elbow and wrist sit at the arm\'s own points, each turned so its +z runs along the bone leaving it and +x along the elbow\'s hinge (square to both bones); the bend is the angle between the bones, more for a hand held close than for one at full reach', jointsOk && Jn.bend > Jf.bend + 30 && Jf.bend < 40, [A1.bend.toFixed(1), Jn.bend.toFixed(1), Jf.bend.toFixed(1)].join(' / '));
    }
    return out;
  });
  // things (1.17.0): a second VRE.things can borrow the first one's recogniser, so the phone holds one, not two; and when
  // both look in the same picture the recogniser is asked at ever later times (MediaPipe refuses a time it has had)
  const shr = await page.evaluate(async () => {
    const times = [], det = { detectForVideo: (v, t) => { times.push(t); return { detections: [] }; } }, video = { readyState: 4, videoWidth: 640, videoHeight: 480 };
    const A = VRE.things({ key: 'vrShareA', detMin: 0.3 }); A.use(det);
    const B = VRE.things({ key: 'vrShareB', share: A, min: 0.3 });
    const ready = await Promise.race([B.load(), new Promise((r) => setTimeout(() => r('timed out'), 4000))]);
    A.scan(5000); B.scan(5000); A.look(video, 1000, {}); B.look(video, 1000, {}); A.look(video, 1500, {}); A.stop(); B.stop();
    const C = VRE.things({ key: 'vrShareC' }); C.use(det); const before = times.length; C.look(video, 2000, {}); /* (not scanning: nothing asked) */ C.scan(5000); C.look(video, 2000, {}); C.stop();
    return { ready, same: B.detector() === det, times: times.join(), alone: times.slice(before).join() };
  });
  r.push({ name: 'things: one borrowed with share uses the recogniser of the other (none is fetched), and two looks in one picture are asked at 1000 and 1001; alone, a look is asked at its own time', pass: shr.ready === true && shr.same && shr.times.startsWith('1000,1001,1500') && shr.alone === '2000', got: JSON.stringify(shr) });
  // the file store: a first read downloads and keeps the file, a second is served from the store, keep() forgets the rest
  let asked = 0; page.on('request', (q) => { if (q.url().endsWith('/cell.json')) asked++; });
  const fsr = await page.evaluate(async () => {
    const f = VRE.fileStore('vr-engine-test'); await f.clear();
    const a = await (await f.get('../cell.json')).json(); await new Promise((r) => setTimeout(r, 300));
    const had = await f.has('../cell.json'); const b = await (await f.get('../cell.json')).json();
    await f.keep([]); const after = await f.has('../cell.json'); await f.clear();
    return { same: a.version === b.version && !!a.version, had, after };
  });
  r.push({ name: 'fileStore: a file is kept after its first read and served from the store after', pass: fsr.same && fsr.had, got: JSON.stringify(fsr) });
  r.push({ name: 'fileStore: keep() forgets files not on the list', pass: fsr.after === false, got: String(fsr.after) });
  fs.mkdirSync(OUT, { recursive: true });
  const shot = path.join(OUT, 'demo.png'); await page.waitForTimeout(400); await page.screenshot({ path: shot });
  let failed = 0;
  for (const c of r) { if (!c.pass) failed++; console.log((c.pass ? '  ok   ' : '  FAIL ') + c.name + (c.pass || c.got == null ? '' : '  (got ' + c.got + ')')); }
  if (errors.length) { failed++; console.log('  FAIL page errors: ' + errors.join(' | ')); }
  console.log(`${r.length - failed + (errors.length ? 1 : 0)} of ${r.length} checks passed. Screenshot: ${shot}`);
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
