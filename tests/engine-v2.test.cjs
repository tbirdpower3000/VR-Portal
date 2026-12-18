#!/usr/bin/env node
// Checks engine v2 (the parts added on top of v1) by opening its example pages in headless Chromium. From the repo root:
//   node tests/engine-v2.test.cjs [--out DIR]
// Exits 1 if any check fails. These cannot stand in for a phone: the motion sensors here are made-up events.
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), { execSync } = require('child_process');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '..');
const outArg = process.argv.indexOf('--out'), OUT = outArg > 0 ? path.resolve(process.argv[outArg + 1]) : path.join(os.tmpdir(), 'vr-engine-test');
function threeJs() {
  const dir = path.join(os.tmpdir(), 'vr-run-three'), file = path.join(dir, 'package/build/three.min.js');
  if (!fs.existsSync(file)) { fs.mkdirSync(dir, { recursive: true }); execSync('npm pack three@0.128.0 --silent && tar xzf three-0.128.0.tgz', { cwd: dir, stdio: 'ignore' }); }
  return file;
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
const results = []; const ok = (name, pass, got) => { results.push({ name, pass: !!pass, got }); console.log((pass ? '  ok   ' : '  FAIL ') + name + (pass || got == null ? '' : '  (got ' + got + ')')); };

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] }); // a made-up camera, allowed without asking
  const open = async (init) => {
    const page = await browser.newPage({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 2 });
    page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
    await page.route('**/three.min.js', (r) => r.fulfill({ path: threeJs(), contentType: 'text/javascript' }));
    if (init) await page.addInitScript(init);
    await page.goto(base + '/examples/v2-head.html?stereo=1', { waitUntil: 'load' });
    await page.waitForFunction(() => window.__v2, null, { timeout: 15000 });
    return page;
  };
  // where the camera looks, in degrees: yaw to the right of straight ahead, pitch above the horizon
  const looking = (page) => page.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(window.__v2.camera.quaternion); res({ yaw: Math.atan2(f.x, -f.z) * 57.2958, pitch: Math.asin(f.y) * 57.2958, jumped: window.__v2.head.jumped, motion: window.__v2.head.motion }); }))));
  const sensor = (page, alpha, beta, gamma) => page.evaluate(([a, b, g]) => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: a, beta: b, gamma: g })), [alpha, beta, gamma]);
  const near = (x, y, tol) => Math.abs(x - y) <= (tol || 1);

  // ---- the parts of v1 are all still there, and the head is added ----
  // (this browser has the iPhone-style question and answers no to it; taken away here to stand for a browser that never asks)
  let page = await open('try { delete DeviceOrientationEvent.requestPermission; } catch (e) {}');
  const parts = await page.evaluate(() => ({ v: VRE.version, missing: ['mirror', 'subdivide', 'store', 'qr', 'screen', 'lens', 'textPlane', 'drawText', 'OneEuro', 'med3', 'Motion', 'camera', 'lensChoice', 'hands', 'steady', 'glide', 'handGuard', 'lookGate', 'fileStore', 'recorder', 'sound', 'head'].filter((k) => !VRE[k]) }));
  ok('v2 holds every part of v1, and the head', parts.v.startsWith('2.') && !parts.missing.length, parts.v + ' missing: ' + parts.missing.join(','));

  // ---- no motion sensors (a desktop): Start works, dragging looks around ----
  await page.click('#go');
  await page.waitForFunction(() => window.__v2.S.on);
  ok('Start shows the room; with nothing to ask, no message', (await page.isVisible('#vr')) && (await page.textContent('#status')) === '');
  await page.evaluate(() => window.__v2.head.test.look(30, -10));
  let L = await looking(page);
  ok('without sensors the view is turned by dragging', near(Math.abs(L.yaw), 30) && near(Math.abs(L.pitch), 10) && !L.motion, JSON.stringify(L));

  // ---- motion sensors: a phone held upright, then turned ----
  await sensor(page, 0, 90, 0); // upright, screen toward you
  await page.evaluate(() => window.__v2.head.recenter());
  L = await looking(page);
  ok('recenter: the way the phone faces becomes straight ahead', near(L.yaw, 0) && near(L.pitch, 0) && L.motion, JSON.stringify(L));
  await sensor(page, 40, 90, 0); // turned 40 degrees to the left (the compass angle grows anticlockwise)
  L = await looking(page);
  ok('turning the phone 40 degrees left turns the view 40 degrees left; the room stays put', near(L.yaw, -40) && near(L.pitch, 0), JSON.stringify(L));
  await sensor(page, 40, 60, 0); // tipped 30 degrees forward
  L = await looking(page);
  ok('tipping it 30 degrees turns the view 30 degrees down or up, not sideways', near(Math.abs(L.pitch), 30) && near(L.yaw, -40), JSON.stringify(L));
  await sensor(page, 40, 90, 0);
  const j = await page.evaluate(() => new Promise((res) => { const h = window.__v2.head; h.recenter(); const seen = []; let n = 0; const tick = () => { seen.push(h.jumped); if (++n < 4) requestAnimationFrame(tick); else res(seen); }; requestAnimationFrame(tick); }));
  L = await looking(page);
  ok('recenter again: facing 40 degrees left is now straight ahead', near(L.yaw, 0), JSON.stringify(L));
  ok('"jumped" is true for one picture after straight ahead is set again, then false', j.filter(Boolean).length === 1 && j[j.length - 1] === false, j.join());
  await page.mouse.click(300, 150); // the viewer's button is a tap on the screen: here it recentres
  await sensor(page, 100, 90, 0);
  L = await looking(page);
  ok('a tap recentres, and later turns are measured from there', near(L.yaw, -60), JSON.stringify(L));
  const fit = await page.evaluate(() => window.__v2.head.fit(document.getElementById('view'), window.__v2.camera && document.querySelector('#view canvas') ? { setSize() {} } : null));
  ok('fit: a page held sideways is ready and not turned', fit.ready && !fit.turned && fit.w === 852 && fit.h === 393, JSON.stringify(fit));
  fs.mkdirSync(OUT, { recursive: true });
  await page.waitForTimeout(3300); // past the count of three
  const shot = path.join(OUT, 'v2-head.png'); await page.screenshot({ path: shot });
  await page.click('#exit');
  ok('Exit goes back to the start page and says what was used', (await page.isVisible('#setup')) && /motion sensors were used/.test(await page.textContent('#status')), await page.textContent('#status'));
  ok('no errors on the page', page.errors.length === 0, page.errors.join(' | '));
  await page.close();

  // ---- an iPhone: the question is asked from the Start press; a refusal gets a plain message ----
  for (const [answer, want] of [['denied', /Motion was not allowed/], ['granted', /^$/]]) {
    page = await open(`window.__asked = 0; DeviceOrientationEvent.requestPermission = async () => { window.__asked++; return '${answer}'; };`);
    await page.click('#go');
    await page.waitForFunction(() => window.__v2.S.on);
    const asked = await page.evaluate(() => window.__asked), text = await page.textContent('#status');
    ok(`the phone is asked once on Start; "${answer}" ${answer === 'denied' ? 'shows the plain message and the room still opens' : 'shows no message'}`, asked === 1 && want.test(text) && (await page.isVisible('#vr')), asked + ' "' + text.slice(0, 50) + '"');
    await page.close();
  }


  // =================== steps 2 to 5: look and pinch, windows, the home screen, see-through, 3D sound ===================
  const openAt = async (file, init) => {
    const ctx = await browser.newContext({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 1, permissions: ['camera'] });
    const page = await ctx.newPage();
    page.errors = []; page.warns = []; page.on('pageerror', (e) => page.errors.push(e.message)); page.on('console', (m) => m.type() === 'warning' && page.warns.push(m.text()));
    await page.route('**/three.min.js', (r) => r.fulfill({ path: threeJs(), contentType: 'text/javascript' }));
    await page.route('**/vision_bundle.mjs*', (r) => r.fulfill({ path: path.join(__dirname, 'fake-hands-v2.mjs'), contentType: 'text/javascript' }));
    await page.addInitScript(() => { try { delete DeviceOrientationEvent.requestPermission; } catch (e) {} window.__fake = { on: true, pinch: false }; window.__gum = 0; if (navigator.mediaDevices) { const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = (c) => { window.__gum++; return g(c); }; } });
    if (init) await page.addInitScript(init);
    await page.goto(base + file, { waitUntil: 'load' });
    return page;
  };
  const start = async (page, hook) => { await page.waitForFunction((h) => document.getElementById('go') && window.VRE, hook); await page.click('#go'); await page.waitForFunction((h) => window[h] && window[h].sh.S.on && !window[h].sh.S.counting, hook, { timeout: 20000 }); await page.waitForTimeout(400); };
  // turn the head to look straight at an object (or a point on it, in its own units)
  const lookAt = (page, hook, pathJs, lx, ly) => page.evaluate(([h, pjs, lx, ly]) => new Promise((res) => { const K = window[h], o = new Function('K', 'return ' + pjs)(K); o.updateWorldMatrix(true, false); const p = new THREE.Vector3(lx || 0, ly || 0, 0).applyMatrix4(o.matrixWorld).normalize(); K.sh.head.test.look(-Math.atan2(p.x, -p.z) * 57.29578, Math.asin(p.y) * 57.29578); requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(res))); }), [hook, pathJs, lx, ly]);
  const lookDir = (page, hook, yaw, pitch) => page.evaluate(([h, y, p]) => new Promise((res) => { window[h].sh.head.test.look(-y, p); requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(res))); }), [hook, yaw, pitch]);
  const pinch = async (page, on, ms) => { await page.evaluate((v) => (window.__fake.pinch = v), on); await page.waitForTimeout(ms || 260); };
  const fromFlag = (await fs.promises.readFile(path.join(ROOT, 'apps.json'), 'utf8'));

  // ---- sizes by angle, the mirror rule, 3D sound, the apps list (no room needed) ----
  let pg = await openAt('/examples/v2-pointer.html?stereo=1');
  await start(pg, '__v2p');
  const pure = await pg.evaluate((appsText) => {
    const sh = window.__v2p.sh, out = {};
    out.a1 = VRE.angle(1, 1); out.a3 = VRE.angle(1, 3); out.back = VRE.angle(VRE.sizeAt(3, 1.5), 1.5);
    // the ring is one thing in the scene; each eye sees it from its own side, and the two views are mirror images
    sh.head.test.look(0, 0); sh.head.apply(); sh.stereo.aspect = 0.5; sh.stereo.update(sh.camera);
    const p = new THREE.Vector3(); sh.pointer.ring.getWorldPosition(p);
    const [l, r] = VRE.mirror((side) => p.clone().applyMatrix4((side < 0 ? sh.stereo.cameraL : sh.stereo.cameraR).matrixWorld.clone().invert()));
    out.mirror = [l.x + r.x, l.y - r.y, l.z - r.z, l.x];
    out.degs = window.__v2p.discs.map((d) => { d.mesh.scale.setScalar(1); d.mesh.updateMatrixWorld(true); return [d.deg, +sh.pointer.degOf(d.target).toFixed(2)]; }); // (a lit disc is drawn a little larger: measured unlit)
    sh.sound.tone('sine', 440, 440, 0.05, 0.05, { x: 1, y: 0, z: -1.5 }); out.placed = sh.sound.snd.placed; out.model = sh.sound.snd.model;
    const warn = console.warn; let warned = 0; console.warn = () => warned++;
    const bad = VRE.readApps([{ name: 'Good', kind: 'page', url: 'https://example.org/x' }, { name: 'No kind' }, { kind: 'page', url: 'x.html' }, { name: 'Script', kind: 'page', url: 'javascript:alert(1)' }, null, { name: 'Win', kind: 'window', app: 'w' }, { name: 'Win without app', kind: 'window' }]);
    console.warn = warn;
    out.apps = [bad.apps.length, bad.skipped.length, warned, bad.apps.map((a) => a.name).join()];
    out.real = VRE.readApps(JSON.parse(appsText)); out.realApps = out.real.apps.map((x) => ({ name: x.name, direct: x.direct, inside: x.inside })); out.real = [out.real.apps.length, out.real.skipped.length];
    out.home = VRE.fromHome('https://example.org/a') + ' ' + VRE.fromHome('b.html?x=1');
    return out;
  }, fromFlag);
  ok('angle: a thing 1 wide covers 53.13 degrees from 1 away and 18.92 from 3 away', near(pure.a1, 53.13, 0.01) && near(pure.a3, 18.92, 0.01) && near(pure.back, 3, 1e-9), pure.a1.toFixed(2) + ' ' + pure.a3.toFixed(2));
  ok('mirror: the ring is seen by the two eyes as exact mirror images', Math.abs(pure.mirror[0]) < 1e-9 && Math.abs(pure.mirror[1]) < 1e-9 && Math.abs(pure.mirror[2]) < 1e-9 && Math.abs(pure.mirror[3]) > 0.01, pure.mirror.map((v) => v.toExponential(1)).join(' '));
  ok('each disc on the wall covers the angle it claims', pure.degs.every(([want, got]) => near(want, got, 0.02)), JSON.stringify(pure.degs));
  ok('3D sound: a sound given a place in the room is placed with HRTF', pure.placed === 1 && pure.model === 'HRTF', pure.placed + ' ' + pure.model);
  ok('apps list: good entries load, bad ones are left out with a warning each, nothing crashes', pure.apps[0] === 2 && pure.apps[1] === 5 && pure.apps[2] === 5 && pure.apps[3] === 'Good,Win', JSON.stringify(pure.apps));
  { const v = pure.realApps.find((x) => x.name === 'Video'); ok('the Video tile is in the list, as a window of the home itself', !!v && v.inside === false, JSON.stringify(v)); }
  ok('apps.json in the repo: every entry is good', pure.real[0] === 19 /* (2.98.0: 18 -> 19, the Webcam tile) */ /* (2.88.0: 17 -> 18, the HVAC calculator tile) */ /* (2.56.0: 14 -> 15, the Second screen tile) CLAUDE-SAIL: 16 -> 17, the Sailing tile (2.73.0) */ && pure.real[1] === 0, JSON.stringify(pure.real)); /* CODELAB-SKY: 10 -> 11 entries, the Sky tile (apps/sky) */
  ok('a game opened from home is told so', pure.home === 'https://example.org/a?from=home b.html?x=1&from=home', pure.home);

  // ---- look and pinch ----
  const st = () => pg.evaluate(() => { const K = window.__v2p, P = K.sh.pointer.state; return { goal: K.goal.deg, hover: P.hover ? P.hover.deg : null, down: P.down, mode: P.mode, seen: K.sh.hand.seen, T: JSON.parse(JSON.stringify(K.T)), fill: P.fill }; });
  await pg.waitForFunction(() => window.__v2p.sh.hand.seen, null, { timeout: 8000 });
  let s0 = await st();
  await lookAt(pg, '__v2p', 'K.goal.mesh');
  let s1 = await st();
  ok('hover: the disc under the ring is lit before any pinch', s1.hover === s0.goal && !s1.down, JSON.stringify({ goal: s0.goal, hover: s1.hover }));
  await pinch(pg, true);
  const down = (await st()).down;
  await lookAt(pg, '__v2p', 'K.discs.find((d) => d !== K.goal).mesh'); // the head drifts onto another disc while the fingers are closed
  await pinch(pg, false);
  let s2 = await st();
  ok('the pick is locked when the pinch begins: it goes to what was lit then, not to where the head ended up', down && s2.T[s0.goal].hit === 1 && Object.values(s2.T).reduce((a, v) => a + v.miss, 0) === 0, JSON.stringify(s2.T[s0.goal]));
  // a held pinch rides through a short loss of the hand, and lets go after a long one
  {
    const goalNow = (await st()).goal, hits0 = (await st()).T[goalNow].hit;
    await lookAt(pg, '__v2p', 'K.goal.mesh'); await pinch(pg, true);
    await pg.evaluate(() => (window.__fake.on = false)); await pg.waitForTimeout(110);
    const mid = (await st()).down;
    await pg.evaluate(() => (window.__fake.on = true)); await pg.waitForTimeout(200);
    const back = (await st()).down;
    await pg.evaluate(() => (window.__fake.on = false)); await pg.waitForTimeout(600);
    const gone = (await st()).down;
    await pg.evaluate(() => { window.__fake.on = true; window.__fake.pinch = false; }); await pg.waitForTimeout(300);
    const unit = await pg.evaluate(() => { const p = VRE.pinch({ coast: 0 }), q = [{ x: 0, y: 0 }]; const pts = (g) => { const a = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 })); a[9] = { x: 0, y: 1, z: 0 }; a[8] = { x: g, y: 0, z: 0 }; return a; }; p.feed(pts(0.1)); p.feed(pts(0.1)); return [p.pinching, p.feed(null)]; });
    ok('a held pinch rides through a brief loss of the hand (still held a tenth of a second in, and when the hand is back), lets go after a long one, and with coasting set to nothing drops at once as before', mid === true && back === true && gone === false && unit[0] === true && unit[1] === false, JSON.stringify({ mid, back, gone, unit, hits0 }));
  }
  await lookDir(pg, '__v2p', 60, 40); await pinch(pg, true, 200); await pinch(pg, false);
  let s3 = await st();
  ok('a pinch on nothing is counted as a miss, against the size being aimed for', s3.T[s3.goal].miss === 1, JSON.stringify(s3.T[s3.goal]));
  await lookAt(pg, '__v2p', 'K.goal.mesh'); await pg.mouse.click(400, 150);
  let s4 = await st();
  ok('the viewer\'s button (a tap) picks what is lit', s4.T[s3.goal].hit === 1, JSON.stringify(s4.T[s3.goal]));
  await lookDir(pg, '__v2p', 70, 45); await pinch(pg, true, 1300);
  const fwdAfter = await pg.evaluate(() => { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(window.__v2p.sh.camera.quaternion); return [f.x, f.y, f.z]; });
  await pinch(pg, false);
  ok('pinch and hold on empty space for a second sets straight ahead again', near(fwdAfter[0], 0, 0.02) && near(fwdAfter[2], -1, 0.02), fwdAfter.map((v) => v.toFixed(2)).join());
  await pg.evaluate(() => (window.__fake.on = false));
  await lookDir(pg, '__v2p', 60, 40); await pg.waitForTimeout(3400);
  const gBefore = (await st()).goal;
  await lookAt(pg, '__v2p', 'K.goal.mesh'); await pg.waitForTimeout(600);
  const mid = await st();
  await pg.waitForTimeout(700);
  let s5 = await st();
  ok('no hand for three seconds: resting the ring on a disc for a second picks it, and the ring fills meanwhile', mid.mode === 'dwell' && mid.fill > 0.3 && mid.fill < 1 && s5.T[gBefore].hit >= 1, JSON.stringify({ mode: mid.mode, fill: +mid.fill.toFixed(2), hit: s5.T[gBefore].hit }));
  // Looks are spaced by the picture's own time (31 ms or more), but the moment each is made can wander by most of a
  // picture, so on a loaded machine two may fall close together now and then (this check used to count any pair under
  // 15 ms apart, and failed about one run in ten here by a single pair). What must hold is the rate: never four looks
  // inside 80 ms (that would be 50 a second, kept up), and no more than 31.5 a second over any stretch of thirty looks.
  const looks = await pg.evaluate(() => { const a = window.__looks || []; let dup = 0, burst = 0, top = 0; for (let i = 1; i < a.length; i++) { if (a[i] <= a[i - 1]) dup++; if (i >= 3 && a[i] - a[i - 3] < 80) burst++; if (i >= 30) top = Math.max(top, 30000 / (a[i] - a[i - 30])); } return [a.length, dup, burst, +top.toFixed(1)]; });
  ok('the hand is looked for at most 30 times a second (never four looks within 80 ms, never over 31.5 a second across thirty) and never with a repeated time', looks[0] > 40 && looks[1] === 0 && looks[2] === 0 && looks[3] > 5 && looks[3] <= 31.5, looks.join());
  await pg.screenshot({ path: path.join(OUT, 'v2-pointer.png') });
  ok('look and pinch: no errors on the page', pg.errors.length === 0, pg.errors.join(' | '));
  await pg.context().close();

  // ---- floating windows ----
  pg = await openAt('/examples/v2-windows.html?stereo=1');
  await start(pg, '__v2w');
  const W = () => pg.evaluate(() => { const K = window.__v2w; return { n: K.wins.list.length, ids: K.wins.list.map((w) => w.id).join(), notes: (() => { const w = K.wins.get('notes'); return w ? { yaw: w.yaw * 57.29578, pitch: w.pitch * 57.29578, s: w.s, dist: w.g.position.length(), facing: new THREE.Vector3(0, 0, 1).applyQuaternion(w.g.quaternion).dot(w.g.position.clone().normalize()) } : null; })(), count: K.count, level: K.level, saved: K.wins.layout() }; });
  let w0 = await W();
  ok('two windows open, a metre and a half away, a little below eye level, not on top of each other', w0.n === 2 && near(w0.notes.dist, 1.5, 0.01) && w0.notes.pitch < 0 && w0.saved.notes && w0.saved.clock && Math.abs(w0.saved.notes.yaw - w0.saved.clock.yaw) > 24, JSON.stringify(w0.saved));
  await lookDir(pg, '__v2w', 50, 20);
  const stay = await W();
  ok('windows stay where they are while the head turns', near(stay.notes.yaw, w0.notes.yaw, 1e-6), stay.notes.yaw.toFixed(2));
  await lookAt(pg, '__v2w', "K.wins.get('notes').targets[0].object"); await pinch(pg, true);
  const y0 = await pg.evaluate(() => { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(window.__v2w.sh.camera.quaternion); return [Math.atan2(f.x, -f.z) * 57.29578, Math.asin(f.y) * 57.29578]; });
  await lookDir(pg, '__v2w', y0[0] + 25, y0[1] + 10); await pg.waitForTimeout(200); await pinch(pg, false);
  let w1 = await W();
  ok('pinch the bar and turn the head: the window goes with you, keeps its distance and faces you', near(w1.notes.yaw - w0.notes.yaw, 25, 1.5) && near(w1.notes.pitch - w0.notes.pitch, 10, 1.5) && near(w1.notes.dist, 1.5, 0.01) && w1.notes.facing < -0.999, JSON.stringify(w1.notes));
  ok('where it was left is saved', near(w1.saved.notes.yaw, w1.notes.yaw, 0.1), JSON.stringify(w1.saved.notes));
  await lookAt(pg, '__v2w', "K.wins.get('notes').targets[2].object"); await pinch(pg, true);
  const y1 = await pg.evaluate(() => { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(window.__v2w.sh.camera.quaternion); return [Math.atan2(f.x, -f.z) * 57.29578, Math.asin(f.y) * 57.29578]; });
  await lookDir(pg, '__v2w', y1[0] + 12, y1[1]); await pg.waitForTimeout(200); await pinch(pg, false);
  let w2 = await W();
  ok('pinch the corner and turn right: the window grows', w2.notes.s > 1.2 && w2.notes.s <= 1.8, w2.notes.s.toFixed(2));
  await lookAt(pg, '__v2w', "K.wins.get('clock').panel", (60 + 180) / 1000 - 0.45, 0.3 - (84 + 200 + 55) / 1000); await pinch(pg, true); await pinch(pg, false);
  await lookAt(pg, '__v2w', "K.wins.get('clock').panel", (470 + 6 + 0.75 * 358) / 1000 - 0.45, 0.3 - (84 + 230 + 35) / 1000); await pinch(pg, true); await pinch(pg, false);
  let w3 = await W();
  ok('inside a window: the button is picked, and the slider is set where it is picked', w3.count === 1 && near(w3.level, 0.75, 0.03), w3.count + ' ' + w3.level.toFixed(3));
  await lookAt(pg, '__v2w', "K.wins.get('notes').targets[1].object"); await pinch(pg, true); await pinch(pg, false);
  let w4 = await W();
  ok('the dot closes a window, and that is remembered', w4.n === 1 && w4.ids === 'clock' && w4.saved.notes.open === false, w4.ids);
  await lookAt(pg, '__v2w', 'K.dock.icons[0].mesh'); await pinch(pg, true); await pinch(pg, false);
  let w5 = await W();
  ok('its icon opens it again where it was left', w5.n === 2 && !!w5.notes && near(w5.notes.yaw, w1.notes.yaw, 0.2) && near(w5.notes.s, w2.notes.s, 0.02), JSON.stringify(w5.notes) + ' ' + w5.ids);
  const five = await pg.evaluate(() => { const K = window.__v2w; ['a', 'b', 'c'].forEach((id) => K.wins.open({ id, title: id, w: 0.5, h: 0.3 })); return K.wins.list.map((w) => w.id).join(); });
  ok('at most four windows: a fifth closes the one used longest ago', five.split(',').length === 4 && five.endsWith('a,b,c'), five);
  await pg.screenshot({ path: path.join(OUT, 'v2-windows.png') });
  ok('windows: no errors on the page', pg.errors.length === 0, pg.errors.join(' | '));
  // a fresh visit: the windows come back where they were left
  const pg2 = await pg.context().newPage();
  await pg2.route('**/three.min.js', (r) => r.fulfill({ path: threeJs(), contentType: 'text/javascript' }));
  await pg2.route('**/vision_bundle.mjs*', (r) => r.fulfill({ path: path.join(__dirname, 'fake-hands-v2.mjs'), contentType: 'text/javascript' }));
  await pg2.addInitScript(() => { try { delete DeviceOrientationEvent.requestPermission; } catch (e) {} window.__fake = { on: true, pinch: false }; });
  await pg2.goto(base + '/examples/v2-windows.html?stereo=1', { waitUntil: 'load' });
  await start(pg2, '__v2w');
  const again = await pg2.evaluate(() => { const w = window.__v2w.wins.get('notes'); return w ? [w.yaw * 57.29578, w.s] : [NaN, NaN, window.__v2w.wins.list.map((q) => q.id).join()]; });
  ok('on the next visit the layout is read back from the store', near(again[0], w1.notes.yaw, 0.2) && near(again[1], w2.notes.s, 0.02), again.map((v) => v.toFixed(2)).join());
  await pg.context().close();

  // ---- the home screen, see-through and pacing ----
  pg = await openAt('/home.html?stereo=1');
  const asked = []; pg.on('request', (q) => { if (/Skeet-Game/.test(q.url())) asked.push(q.url()); });
  await pg.route('**/Skeet-Game/**', (r) => r.fulfill({ body: '<title>stand-in for the game</title>', contentType: 'text/html' }));
  await pg.route('**/v1/vr-engine.js', (r) => r.fulfill({ path: path.join(ROOT, 'v1/vr-engine.js'), contentType: 'text/javascript' }));
  await start(pg, '__home');
  const H = () => pg.evaluate(() => { const K = window.__home; return { icons: K.home.icons.length, names: K.home.icons.map((i) => i.app.name).join(), wins: K.wins.list.map((w) => w.id).join(), v: K.pass.value, live: K.pass.state.live, plane: K.pass.plane.visible, sky: K.pass.sky.visible, skyOp: K.pass.sky.material.opacity, bright: K.pass.plane.material.color.r, across: K.home.icons.map((i) => +K.sh.pointer.degOf(i.target).toFixed(1)), gap: Math.abs(K.home.icons[0].yaw - K.home.icons[1].yaw) * 57.29578 }; });
  await pg.waitForFunction(() => window.__home.pass.state.live, null, { timeout: 8000 });
  let h0 = await H();
  ok('home: the tiles come from apps.json, each well over 3 degrees across (10.5 by 15), in rows 16.2 degrees apart', h0.icons === 19 /* (2.98.0: 18 -> 19, the Webcam tile) */ /* (2.88.0: 17 -> 18, the HVAC calculator) */ /* CLAUDE-SAIL: 16 -> 17, the Sailing tile (2.73.0). (2.56.0: and the Second screen) CODELAB-SKY: 10 -> 11, the Sky tile */ && h0.across.every((d) => d >= 10.4) && near(h0.gap, 16.2, 0.01), h0.names + ' ' + h0.across[0] + ' ' + h0.gap.toFixed(1));
  // the look (2.31.0): see-through tiles with round corners, an outline on the one aimed at, names that fit, windows that fade in
  {
    const look = await pg.evaluate(async () => {
      const K = window.__home, ic = K.home.icons, px = (c, x, y) => c.getContext('2d').getImageData(x, y, 1, 1).data[3];
      const c0 = ic[0].mesh.material.map.image, long = ic.find((i) => i.app.name === 'Surroundings'), short = ic.find((i) => i.app.name === 'Paint');
      const out = { mid: px(c0, 300, 215), corner: px(c0, 24, 24), fitLong: long.mesh.material.map.image.fit, fitShort: short.mesh.material.map.image.fit, rim0: ic[0].rim.visible, map0: ic[0].mesh.material.map.uuid };
      ic[0].target.on.hover(true); out.rim1 = ic[0].rim.visible; out.scale1 = ic[0].mesh.scale.x; out.map1 = ic[0].mesh.material.map.uuid; out.others = ic.slice(1).filter((i) => i.rim.visible).length > 1; /* (the ring itself may be resting on one other tile) */
      ic[0].target.on.hover(false); out.rim2 = ic[0].rim.visible; out.scale2 = ic[0].mesh.scale.x;
      out.sameRim = ic.every((i) => i.rim.material.map === ic[0].rim.material.map);
      const w = K.wins.open({ id: 'lookTest', title: 'Look', w: 0.6, h: 0.4 }); out.op0 = w.panel.material.opacity;
      await new Promise((r) => setTimeout(r, 700)); out.op1 = w.panel.material.opacity; out.wmid = px(w.c, 300, 200); out.wcorner = px(w.c, 8, 8); w.close();
      return out;
    });
    ok('the look: a tile is see-through glass (its middle lets the room through, its corner is cut round); the tile aimed at wears an outline, grows by 3% only, and its name does not change; the outline is one picture shared by all; a long name is set smaller to fit, a short one is not', look.mid > 140 && look.mid < 215 && look.corner === 0 && !look.rim0 && look.rim1 && !look.others && !look.rim2 && Math.abs(look.scale1 - 1.03) < 1e-6 && look.scale2 === 1 && look.map0 === look.map1 && look.sameRim && look.fitLong < 84 && look.fitLong >= 60 && look.fitShort === 84, JSON.stringify(look));
    ok('the look: a window comes in softly (unseen as it opens, whole within a fifth of a second and a little), and is thicker glass than a tile, round at the corner', look.op0 === 0 && look.op1 === 1 && look.wmid > 215 && look.wmid < 245 && look.wcorner === 0, JSON.stringify([look.op0, look.op1, look.wmid, look.wcorner]));
  }
  // objects (2.33.0): the Objects tile scans with the phone's recogniser (a made-up one here) and labels what it finds where it is
  {
    const ob = await pg.evaluate(async () => {
      const K = window.__home, T = K.THINGS, wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = {}, f = new THREE.Vector3();
      T.forget(); out.tile = !!K.home.icons.find((i) => i.app.app === 'things');
      let asked = 0; T.use({ detectForVideo: () => { asked++; return { detections: [{ boundingBox: { originX: 0.4 * K.sh.vid.videoWidth, originY: 0.4 * K.sh.vid.videoHeight, width: 0.2 * K.sh.vid.videoWidth, height: 0.2 * K.sh.vid.videoHeight }, categories: [{ categoryName: 'chair', score: 0.9 }] }] }; } });
      const w = K.APPS.things(), sp = (id) => w.spec.spots.find((x) => x.id === id);
      out.before = { label: sp('scan').label(), marks: T.marks.length, asked };
      await sp('scan').select(); out.scanning = { on: T.on, label: sp('scan').label(), face: K.sh.cameraFace(), cam: !!K.sh.S.stream };
      await wait(1500); K.sh.camera.getWorldDirection(f);
      out.found = { asked, n: T.map.length, name: T.map[0] && T.map[0].name, off: T.map[0] ? Math.abs(T.map[0].yaw - Math.atan2(f.x, -f.z)) : 9, marks: T.marks.length, inScene: T.marks.length ? T.marks[0].parent === K.sh.scene : false, far: T.marks.length ? T.marks[0].position.length() : 0 };
      await sp('scan').select(); const a1 = asked; await wait(700); out.stopped = { on: T.on, label: sp('scan').label(), more: asked - a1, kept: VRE.things.saved().length };
      sp('forget').select(); out.forgot = { n: T.map.length, marks: T.marks.length };
      T.note([{ name: 'tv', score: 0.8, cx: 0.5, cy: 0.5, w: 0.2 }], { yaw: 0.5, pitch: 0, across: 90 }); T.sync(); out.again = T.marks.length;
      w.close(); out.closed = { marks: T.marks.length, shown: T.shown }; T.forget();
      return out;
    });
    ok('the Objects tile opens a window; Scan the room looks through the camera a few times a second and finds the chair in the middle of the picture straight ahead of the head; a label floats there, 2 m off', ob.tile && ob.before.label === 'Scan the room' && ob.before.marks === 0 && ob.before.asked === 0 && ob.scanning.on === true && ob.scanning.label === 'Stop' && ob.found.asked >= 2 && ob.found.asked <= 5 && ob.found.n === 1 && ob.found.name === 'chair' && ob.found.off < 0.02 && ob.found.marks === 1 && ob.found.inScene && near(ob.found.far, 2, 1e-6), JSON.stringify(ob));
    ok('Stop ends the looking at once and keeps what was found; Forget empties it and takes the labels away; closing the window takes its labels with it', ob.stopped.on === false && ob.stopped.label === 'Scan the room' && ob.stopped.more === 0 && ob.stopped.kept === 1 && ob.forgot.n === 0 && ob.forgot.marks === 0 && ob.again === 1 && ob.closed.marks === 0 && ob.closed.shown === false, JSON.stringify([ob.stopped, ob.forgot, ob.again, ob.closed]));
    // (2.54.0) the camera's picture is enlarged to fill the view; a thing a quarter of the picture right of the middle is labelled where it is seen, as the tracker's box is
    const oz = await pg.evaluate(async () => {
      const K = window.__home, T = K.THINGS, wait = (ms) => new Promise((r) => setTimeout(r, ms)), f = new THREE.Vector3(), pv = K.pass.view;
      T.forget(); K.sh.head.test.look(0, 0); await wait(200);
      T.use({ detectForVideo: () => ({ detections: [{ boundingBox: { originX: 0.65 * K.sh.vid.videoWidth, originY: 0.4 * K.sh.vid.videoHeight, width: 0.2 * K.sh.vid.videoWidth, height: 0.2 * K.sh.vid.videoHeight }, categories: [{ categoryName: 'cup', score: 0.9 }] }] }) });
      const w = K.APPS.things(); T.scan(1500); await wait(1200); T.stop(); K.sh.camera.getWorldDirection(f);
      const got = T.map[0] ? (T.map[0].yaw - Math.atan2(f.x, -f.z)) * 57.29578 : null, z = pv.zoom > 0 ? pv.zoom : 1, k = 2 * Math.tan((pv.across * Math.PI) / 360);
      const out = { got: got == null ? null : +got.toFixed(2), seen: +(Math.atan(0.25 * k * z) * 57.29578).toFixed(2), unzoomed: +(Math.atan(0.25 * k) * 57.29578).toFixed(2), zoom: +z.toFixed(2) };
      T.forget(); w.close(); await wait(300); return out;
    });
    ok('a thing off the middle of the picture from the camera is labelled where it is seen in the enlarged picture (' + oz.seen + ' degrees off, not ' + oz.unzoomed + ')', oz.got != null && oz.zoom > 1.05 && Math.abs(oz.got - oz.seen) < 0.5 && Math.abs(oz.got - oz.unzoomed) > 1.5, JSON.stringify(oz));
  }
  // hand shapes as orders (2.34.0), a thing to try: a shape held for six tenths of a second
  {
    const ge = await pg.evaluate(async () => {
      const K = window.__home, sh = K.sh, wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = {}, F = window.__fake, set13 = (w) => w.spec.spots.find((x) => x.id === 'set13');
      F.on = true; F.pinch = false; F.gesture = 'Open_Palm'; await wait(1200);
      const w0 = K.APPS.settings(); out.before = { on: await sh.gestures(), seen: sh.hand.seen, label: set13(w0).label(), g: sh.hand.gesture, wins: K.wins.list.length };
      F.noGestures = true; set13(w0).select(); await wait(500); out.failed = { on: await sh.gestures(), err: sh.gestureErr, seen: sh.hand.seen, lm: !!sh.hands.lm, sw: K.GEST.on, shown: set13(w0).toggle(), kept: VRE.store.get('vrHomeGestures', null) }; F.noGestures = false;
      set13(w0).select(); set13(w0).select(); await wait(900); out.quick = { sw: K.GEST.on, inForce: await sh.gestures() }; /* (on and at once off again, before the recogniser has been made) */
      F.gesture = 'None'; set13(w0).select(); await wait(600); const looks0 = sh.hand.looks;
      out.on = { label: set13(w0).label(), on: await sh.gestures(), kept: VRE.store.get('vrHomeGestures', null), made: (window.__gestMade || []).length };
      F.gesture = 'Open_Palm'; await wait(300); out.early = { g: sh.hand.gesture, wins: K.wins.list.length };
      await wait(1100); out.palm = { wins: K.wins.list.length, n: K.GEST.log.Open_Palm, last: K.GEST.last, seen: sh.hand.seen, looked: sh.hand.looks > looks0, tiles: K.home.shown };
      await wait(1200); out.once = K.GEST.log.Open_Palm;
      F.gesture = 'None'; await wait(600); F.gesture = 'Victory'; await wait(1300); out.victory = K.GEST.last;
      F.gesture = 'None'; await wait(600); K.APPS.about(); const had = K.wins.list.length; F.gesture = 'Thumb_Down'; await wait(1300); out.down = { last: K.GEST.last, had, wins: K.wins.list.length };
      F.gesture = 'None'; await wait(600); const w2 = K.APPS.settings(); set13(w2).select(); await wait(600);
      F.gesture = 'Open_Palm'; await wait(1300); out.off = { on: await sh.gestures(), wins: K.wins.list.length, g: sh.hand.gesture, seen: sh.hand.seen, n: K.GEST.log.Open_Palm, kept: VRE.store.get('vrHomeGestures', null) };
      w2.close(); F.gesture = ''; K.wins.closeAll(); await wait(100);
      return out;
    });
    ok('gestures are off until switched on in Settings, and an open palm then does nothing; if the recogniser cannot be made the hand goes on being found as before, the reason is kept, and the switch goes back to off by itself; switched on and at once off again, it ends off and nothing is left running', ge.before.on === false && ge.before.seen === true && ge.before.label === 'Gestures: off' && ge.before.g === '' && ge.before.wins === 1 && ge.failed.on === false && /no gesture recogniser/.test(ge.failed.err) && ge.failed.lm === true && ge.failed.sw === false && ge.failed.shown === false && ge.failed.kept === false && ge.quick.sw === false && ge.quick.inForce === false, JSON.stringify([ge.before, ge.failed, ge.quick]));
    ok('switched on: the hand is still found; an open palm is named at once but is no order until held six tenths of a second; held, it takes you home (the window closes, the tiles return), once only', ge.on.label === 'Gestures: on' && ge.on.on === true && ge.on.kept === true && ge.on.made >= 1 && ge.early.g === 'Open_Palm' && ge.early.wins === 1 && ge.palm.wins === 0 && ge.palm.n === 1 && ge.palm.last === 'Open_Palm: home' && ge.palm.seen && ge.palm.looked && ge.palm.tiles === true && ge.once === 1, JSON.stringify([ge.on, ge.early, ge.palm, ge.once]));
    ok('two fingers held sets straight ahead; thumbs down held closes the window last used; switched off again, a held palm does nothing and the hand is still found', ge.victory === 'Victory: straight ahead set' && ge.down.last === 'Thumb_Down: window closed' && ge.down.had === 1 && ge.down.wins === 0 && ge.off.on === false && ge.off.wins === 1 && ge.off.g === '' && ge.off.seen === true && ge.off.n === 1 && ge.off.kept === false, JSON.stringify([ge.victory, ge.down, ge.off]));
  }
  // two hands, each with its own order (2.35.0), a thing to try: the right one picks, the left one's pinch goes back, both stretch
  {
    const tw = await pg.evaluate(async () => {
      const K = window.__home, sh = K.sh, wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = {}, F = window.__fake, T = K.TWOH, set04 = (w) => w.spec.spots.find((x) => x.id === 'set04');
      K.wins.closeAll(); F.on = true; F.two = true; F.pinch = false; F.pinch2 = false; F.dx = 0.3; await wait(900);
      K.APPS.about(); F.pinch2 = true; await wait(400); F.pinch2 = false; await wait(500);
      out.off = { backs: T.backs, wins: K.wins.list.length, two: sh.hand.count, twoSeen: sh.hand.two.seen }; K.wins.closeAll();
      const w0 = K.APPS.settings(); set04(w0).select(); out.label = set04(w0).label(); out.kept = VRE.store.get('vrHomeTwoHands', null); w0.close(); await wait(700);
      // the left hand (the stand-in's first) pinches and lets go: back
      K.APPS.about(); await wait(300); const picks0 = K.LOG.picks; F.pinch = true; await wait(450); out.during = { down: sh.pointer.P ? sh.pointer.P.down : null, wins: K.wins.list.length }; F.pinch = false; await wait(600);
      out.back = { backs: T.backs, last: T.last, wins: K.wins.list.length, picks: K.LOG.picks - picks0, seen: sh.hand.two.seen };
      // both: the right first, then the left; pulled apart
      const w = K.APPS.about(); await wait(300); const s0 = w.s, backs1 = T.backs, picks1 = K.LOG.picks;
      F.pinch2 = true; await wait(350); F.pinch = true; await wait(500); out.start = { stretch: sh.hand.two.stretch, hold: sh.hand.two.hold, kind: T.t && T.t.kind, s: w.s / s0, down: sh.pointer.state.down, fill: sh.pointer.state.fill };
      F.dx = 0.45; await wait(900); out.wide = { s: w.s / s0, ratio: sh.hand.two.ratio };
      F.dx = 0.2; await wait(900); out.narrow = { s: w.s / s0 };
      F.pinch = false; await wait(500); out.half = { stretch: sh.hand.two.stretch, hold: sh.hand.two.hold, open: K.wins.list.indexOf(w) >= 0, down: sh.pointer.state.down, pinching: sh.hand.pinch };
      F.pinch2 = false; await wait(500); out.end = { hold: sh.hand.two.hold, backs: T.backs - backs1, picks: K.LOG.picks - picks1, open: K.wins.list.indexOf(w) >= 0, stretches: T.stretches, s: w.s / s0, saved: (K.wins.layout().about || {}).s / s0 };
      // the other hand goes out of sight while pinching: no order
      F.pinch = true; await wait(350); F.two = false; await wait(400); F.pinch = false; await wait(400); out.lost = { backs: T.backs - backs1, open: K.wins.list.indexOf(w) >= 0 };
      T.on = false; VRE.store.set('vrHomeTwoHands', false); F.two = false; F.dx = 0.3; K.dock.icons[0].target.on.select(); await wait(300); out.tiles = K.home.shown; /* (home, by its own button: the windows close and the tiles return) */
      return out;
    });
    ok('two hands is off until switched on in Settings: off, the other hand\'s pinch is no order; on, the left hand\'s pinch, made and let go, goes back (the window closes) and picks nothing', tw.off.backs === 0 && tw.off.wins === 1 && tw.off.two === 2 && tw.off.twoSeen === false && tw.label === 'Two hands: on' && tw.kept === true && tw.during.wins === 1 && tw.back.backs === 1 && tw.back.last === 'back: window closed' && tw.back.wins === 0 && tw.back.picks === 0 && tw.back.seen === true, JSON.stringify([tw.off, tw.label, tw.during, tw.back]));
    ok('both hands pinched is a stretch of the window (the ring lets go of what the pinch had, and holds nothing while the picking hand stays closed): pulled apart it grows, brought together it shrinks, within its limits; it is neither a pick nor a back; the picking hand must open before it can pick again; the size is kept', tw.start.stretch === true && tw.start.hold === true && tw.start.down === false && tw.start.fill === 0 && tw.half.down === false && tw.half.pinching === true && tw.start.kind === 'window' && tw.wide.s > 1.2 && tw.wide.s <= 1.8001 && tw.narrow.s < tw.wide.s - 0.3 && tw.narrow.s >= 0.5999 && tw.half.stretch === false && tw.half.hold === true && tw.half.open && tw.end.hold === false && tw.end.backs === 0 && tw.end.picks === 0 && tw.end.open && tw.end.stretches === 1 && Math.abs(tw.end.saved - tw.end.s) < 0.02, JSON.stringify([tw.start, tw.wide, tw.narrow, tw.half, tw.end]));
    ok('a second hand that goes out of sight while pinched gives no order', tw.lost.backs === 0 && tw.lost.open, JSON.stringify(tw.lost));
  }
  // a window's handles say what they are (2.40.0), and the brush on the finger as seen
  {
    const hd = await pg.evaluate(async () => {
      const K = window.__home, out = {}, w = K.APPS.about(), T = w.targets, tipM = w.g.children.find((c) => c.userData && c.userData.c && c !== w.panel && c.position.y < -w.h / 2 - 0.2);
      out.sizes = [T[0].hw, T[0].hh, T[1].hw, T[2].hw]; out.kinds = T.slice(0, 3).map((t) => t.kind).join(); out.tip0 = [w.tip || '', tipM ? tipM.visible : null];
      T[0].on.hover(true); out.bar = [w.tip, tipM && tipM.visible, tipM && tipM.userData.last]; T[0].on.hover(false); out.off = [w.tip, tipM && tipM.visible];
      T[1].on.hover(true); out.close = w.tip; T[1].on.hover(false); T[2].on.hover(true); out.size = w.tip; T[2].on.hover(false); w.close();
      // the finger brush: a place on the sheet, seen from the head, is a place in the camera's picture; that place must come back as the same place on the sheet
      const P = K.paint, opened = !P.on; if (opened) K.APPS.paint(); await new Promise((r) => setTimeout(r, 300));
      const V = K.pass.view, k = 2 * Math.tan((V.across * Math.PI) / 360), MW = 1.5, CH = P.PH + 170, MH = (MW * CH) / 1200, inv = K.sh.camera.matrixWorld.clone().invert();
      const back = (hx, hy) => { const p = new THREE.Vector3((hx - 0.5) * MW, (0.5 - (hy * P.PH) / CH) * MH, 0).applyMatrix4(P.mesh.matrixWorld).applyMatrix4(inv), u = 0.5 + p.x / -p.z / k, v = 0.5 - p.y / -p.z / (k * (V.h / V.w)); return [u, v, P.fingerAt(u, v)]; };
      out.view = [V.across, V.w, V.h, V.turn]; out.a = back(0.7, 0.3); out.b = back(0.2, 0.9); out.offSheet = P.fingerAt(0.01, 0.5); out.above = P.fingerAt(0.5, 0.01);
      out.spanOfSheet = +(back(1, 0.5)[0] - back(0, 0.5)[0]).toFixed(3);
      const ws = K.APPS.settings(), sp = ws.spec.spots.find((x) => x.id === 'set14'); out.aim0 = [P.S.aim, sp.label()]; sp.select(); out.aim1 = [P.S.aim, sp.label(), VRE.store.get('vrPaintAim', '')]; sp.select(); out.aim2 = P.S.aim; ws.close();
      if (opened) P.close(); K.dock.icons[0].target.on.select(); await new Promise((r) => setTimeout(r, 300));
      return out;
    });
    ok('a window\'s three handles are larger (the bar 0.46 m by 0.11, the cross and the corner 0.12 and 0.13 across) and each says what it is for while the ring rests on it, in words under the window: move, close, size', near(hd.sizes[0], 0.23, 1e-9) && near(hd.sizes[1], 0.055, 1e-9) && near(hd.sizes[2], 0.06, 1e-9) && near(hd.sizes[3], 0.065, 1e-9) && hd.kinds === 'bar,close,size' && hd.tip0[0] === '' && hd.tip0[1] === false && /^Move: pinch, move your hand/.test(hd.bar[0]) && hd.bar[1] === true && /Move/.test(String(hd.bar[2])) && hd.off[0] === '' && hd.off[1] === false && /^Close: pinch/.test(hd.close) && /^Size: pinch/.test(hd.size), JSON.stringify(hd));
    ok('the finger brush: a place on the sheet, looked at from the head, is a place in the camera\'s picture, and that place comes back as the same place on the sheet (to a thousandth); a finger seen off the sheet has no brush; the sheet takes up under half the picture\'s width', hd.a[2] && near(hd.a[2][0], 0.7, 1e-3) && near(hd.a[2][1], 0.3, 1e-3) && hd.b[2] && near(hd.b[2][0], 0.2, 1e-3) && near(hd.b[2][1], 0.9, 1e-3) && hd.offSheet === null && hd.above === null && hd.spanOfSheet > 0.1 && hd.spanOfSheet < 0.5, JSON.stringify([hd.view, hd.a, hd.b, hd.offSheet, hd.above, hd.spanOfSheet]));
    ok('the finger brush is off until switched on in Settings, and the choice is kept', hd.aim0[0] === 'spread' && hd.aim0[1] === 'Finger brush: off' && hd.aim1[0] === 'finger' && hd.aim1[1] === 'Finger brush: on' && hd.aim1[2] === 'finger' && hd.aim2 === 'spread', JSON.stringify([hd.aim0, hd.aim1, hd.aim2]));
  }
  // the design pass, part two (2.43.0): tiles in groups under headings; Settings as switches in sections
  {
    const gp = await pg.evaluate(async () => {
      const K = window.__home, H = K.home, out = {}, D = 180 / Math.PI;
      out.groups = H.groups.join(); out.heads = H.heads.map((h) => [h.label, +(h.pitch * D).toFixed(1), h.mesh.visible, h.mesh.parent === H.group]);
      const by = {}; H.icons.forEach((ic) => { const g = H.groupOf(ic.app); (by[g] = by[g] || []).push({ n: ic.app.name, yaw: +(ic.yaw * D).toFixed(1), pitch: +(ic.pitch * D).toFixed(1) }); });
      out.by = Object.keys(by).map((g) => [g, by[g].map((t) => t.n).join(), [...new Set(by[g].map((t) => t.pitch))], by[g].map((t) => t.yaw).sort((a, b) => a - b)]);
      out.none = { g: H.groupOf({ kind: 'page', group: '' }), w: H.groupOf({ kind: 'window', group: 'nonsense' }) };
      out.read = VRE.readApps([{ name: 'A', kind: 'page', url: './a/', group: 'home' }, { name: 'B', kind: 'page', url: './b/', group: 'Not A Group!' }, { name: 'C', kind: 'window', app: 'c' }]).apps.map((a) => a.group);
      const w = K.APPS.settings(), sps = w.spec.spots, sw = sps.filter((s) => s.toggle), px = (x, y) => Array.from(w.c.getContext('2d').getImageData(x, y + 84, 1, 1).data);
      const dp = sps.find((s) => s.id === 'set03'), knob = (s, right) => px(s.x + s.w - 22 - (right ? 26 : 70), s.y + s.h / 2);
      const was = K.DEPTH.on; if (was) dp.select();
      out.offPix = { left: knob(dp, false), right: knob(dp, true), label: dp.label(), on: dp.toggle() }; dp.select();
      out.onPix = { left: knob(dp, false), right: knob(dp, true), label: dp.label(), on: dp.toggle() }; dp.select(); if (was) dp.select();
      out.sw = { n: sw.length, names: sw.map((s) => s.name).join(), buttons: sps.filter((s) => !s.toggle).map((s) => (typeof s.label === 'function' ? s.label() : s.label).replace(/:.*/, '')).join(), sections: (w.spec.sections || []).join(), h: w.h, inside: sps.every((s) => s.y + s.h + 84 <= w.c.height && s.x + s.w <= w.c.width) };
      const cam = sps.find((sp2) => sp2.id === 'set01'); cam.select(); await new Promise((r) => setTimeout(r, 4500));
      out.cam = { on: cam.toggle(), knob: knob(cam, true)[0], label: cam.label() }; cam.select(); await new Promise((r) => setTimeout(r, 4500)); out.cam2 = { on: cam.toggle(), knob: knob(cam, false)[0] }; K.sh.dev.set(false); document.getElementById('devOn').checked = false; /* (the front camera brings the dev view on with it: put back) */
      w.close(); K.dock.icons[0].target.on.select(); await new Promise((r) => setTimeout(r, 300));
      return out;
    });
    const row = (g) => gp.by.find((r) => r[0] === g) || [];
    ok('the tiles are set out in three groups, each in a row of its own under its heading (Games, Tools, Home, from the top down): the seven games, the seven tools, and the four that are the home\'s own; in each row the tiles are 16.2 degrees apart about the middle', gp.groups === 'games,tools,home' && gp.heads.map((h) => h[0]).join() === 'Games,Tools,Home' && gp.heads.every((h) => h[2] && h[3]) && gp.heads[0][1] > gp.heads[1][1] && gp.heads[1][1] > gp.heads[2][1] && row('games')[1] === 'Skeet VR,Fruit Slicer VR,Planetary Atlas,Sky,Blocks,Zombie Siege,Sailing' /* CLAUDE-SAIL 2.73.0: and Sailing, seven to the row */ && row('tools')[1] === 'Video,Paint,Room measure,Objects,3D viewer,HVAC calculator,Bird tracker' && row('tools')[3].join() === '-48.6,-32.4,-16.2,0,16.2,32.4,48.6' /* (2.88.0: seven tools, with the HVAC calculator) */ && row('home')[1] === 'Surroundings,Recenter,Second screen,Webcam,Settings' /* (2.98.0: the Webcam tile) */ && gp.by.every((r) => r[2].length === 1) && row('games')[3].join() === '-48.6,-32.4,-16.2,0,16.2,32.4,48.6' && row('home')[3].join() === '-32.4,-16.2,0,16.2,32.4' /* (2.98.0: five, with the Webcam) */ && gp.heads[0][1] > row('games')[2][0] && row('games')[2][0] > gp.heads[1][1], JSON.stringify([gp.groups, gp.heads, gp.by]));
    ok('a tile that names no group sits with the games if it opens a page and with the tools if it opens a window; a group is read from apps.json only if it is a plain short word', gp.none.g === 'games' && gp.none.w === 'tools' && gp.read.join() === 'home,,', JSON.stringify([gp.none, gp.read]));
    ok('Settings is switches under three headings (Controls, Things to try, Look and about): eleven switches (Lead the search since 2.90.0), each showing its state by its knob (left and unlit when off, right and lit when on), and eight plain buttons (Self-test since 2.95.0, Camera picture since 2.99.8; Tuning on the row at the foot, with the Rest to pick switch beside it); all of it inside the window', gp.sw.n === 11 && gp.sw.names.split(',').sort().join() === 'Depth,Dev view,Finger brush,Floor lines,Front camera,Gestures,Hands,Lead the search,Rest to pick,Show my hand,Two hands' && gp.sw.buttons.split(',').sort().join() === 'About,Camera picture,Layout,Self-test,Status,Style,Try-out,Tuning' && gp.sw.h === 1.4 && gp.sw.sections === 'Controls,Things to try,Look and about' && gp.sw.inside && gp.offPix.on === false && gp.offPix.label === 'Depth: off' && gp.onPix.on === true && gp.onPix.label === 'Depth: on' && gp.offPix.left[0] > 180 && gp.offPix.right[0] < 140 && gp.onPix.right[0] < 60 && gp.onPix.left[0] > 150 && gp.onPix.left[0] > gp.onPix.left[2] + 40, /* (off: the pale knob on the left, the track dim; on: the dark knob on the right, the track lit gold) */ JSON.stringify([gp.sw, gp.offPix, gp.onPix]));
    ok('the Front camera switch shows the camera that is really in use once the change has been made (drawn again when the camera has changed, not only when asked), both ways', gp.cam.on === true && gp.cam.knob < 60 && gp.cam.label === 'Camera: front' && gp.cam2.on === false && gp.cam2.knob > 180, JSON.stringify([gp.cam, gp.cam2]));
  }
  // the lettering (2.44.0): one face, shipped with the engine and loaded by it, in two weights
  {
    const ty = await pg.evaluate(async () => {
      const K = window.__home, T = VRE.type, out = {}; await T.ready; await new Promise((r) => setTimeout(r, 400));
      out.t = { face: T.face, loaded: T.loaded, failed: T.failed, base: T.base.replace(location.origin, ''), stack: T.stack, f700: T.font(700, 40), f400: T.font(400, 40.4), weights: T.weights.join() };
      out.has = [document.fonts.check('600 20px Inter'), document.fonts.check('500 20px Inter')];
      out.tile = K.home.icons[0].mesh.material.map.image.face; out.head = K.home.heads[0].mesh.userData.last;
      const x = document.createElement('canvas').getContext('2d'); x.font = T.font(600, 100); const wi = x.measureText('Settings').width; x.font = '600 100px monospace'; const wm = x.measureText('Settings').width; out.widths = [Math.round(wi), Math.round(wm)];
      out.css = getComputedStyle(document.body).fontFamily;
      out.old = /Instrument Sans/.test(document.documentElement.outerHTML);
      return out;
    });
    ok('the lettering is one face, Inter, shipped with the page and loaded by the engine from its own fonts folder, in two weights (medium and semibold: a heavier one asked for is given semibold, a lighter one medium); the face that was named but never loaded is gone', ty.t.face === 'Inter' && ty.t.loaded === true && ty.t.failed === '' && /\/fonts\/$/.test(ty.t.base) && /^"Inter", system-ui/.test(ty.t.stack) && /^600 40px "Inter"/.test(ty.t.f700) && /^500 40px "Inter"/.test(ty.t.f400) && ty.t.weights === '500,600' && ty.has[0] === true && ty.has[1] === true && ty.old === false, JSON.stringify(ty.t));
    ok('the tiles\' names, the headings and the page itself are set in it (and its letters are not the stand-by face\'s: the same word is a different width); the report says which lettering was used', /^600 "Inter"/.test(ty.tile) && ty.head === 'Games' && ty.widths[0] !== ty.widths[1] && /Inter/.test(ty.css), JSON.stringify([ty.tile, ty.head, ty.widths, ty.css]));
  }
  // the page asks for its engine by an address that carries the version (2.44.1), so a phone cannot pair a new page with an engine it kept
  {
    const step = await pg.evaluate(() => ({ s: window.__engineStep, src: document.querySelector('script[src*="vr-engine.js"]').getAttribute('src'), v: VRE.version }));
    const homeSrc = fs.readFileSync(path.join(__dirname, '..', 'home.html'), 'utf8'), kept = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'older/index.json'), 'utf8')).map((e) => [e.ver, (fs.readFileSync(path.join(__dirname, '..', 'older', e.ver, 'apps.json'), 'utf8').match(/"url": "[^"]*"/g) || []).filter((u) => !/"url": "(https?:|\.\.\/\.\.\/)/.test(u))]);
    ok('home.html loads the engine as vr-engine.js?v=<this engine\'s version>, and finds itself in step with it', step.src === 'v2/vr-engine.js?v=' + step.v && step.s.ok === true && step.s.wanted === step.v && homeSrc.includes('vr-engine.js?v=' + step.v + '"'), JSON.stringify(step));
    ok('in every kept older copy, each page run inside is addressed from where the copy sits (two folders up at least): none points at a folder the copy does not have', kept.length === 3 && kept.every((k) => k[1].length === 0), JSON.stringify(kept));
  }
  // the wall of panels (2.46.0): the other way of setting the tiles out, a thing to try
  {
    const wl = await pg.evaluate(async () => {
      const K = window.__home, H = K.home, L = K.LAYOUT, W = L.w, D = 180 / Math.PI, out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const snap = () => H.icons.map((ic) => [ic.app.name, +(ic.yaw * D).toFixed(1), +(ic.pitch * D).toFixed(1), +ic.holder.scale.x.toFixed(2), ic.holder.visible]);
      const rows0 = snap(); out.start = { wall: L.wall, on: W.on, extras: W.extras.visible, heads: H.heads.every((h) => h.mesh.visible), contOff: W.cont.target.off === true, locked: H.locked };
      const w = K.APPS.settings(), sp = w.spec.spots.find((x) => x.id === 'set15'); out.label0 = sp.label(); sp.select(); await wait(200);
      out.on = { label: sp.label(), kept: VRE.store.get('vrHomeLayout', ''), on: W.on, extras: W.extras.visible, heads: H.heads.some((h) => h.mesh.visible), contOff: W.cont.target.off, locked: H.locked, slabs: W.slabs.map((q) => q.h.userData.label).join(), clock: W.clock || '' };
      const now = snap(), by = (n) => now.find((r) => r[0] === n);
      out.tiles = { all: now.every((r) => r[3] === 0.9 && r[4] === true), games: ['Skeet VR', 'Fruit Slicer VR', 'Planetary Atlas', 'Sky'].map(by).map((r) => [r[1], r[2]]), tools: ['Video', 'Paint', 'Room measure', 'Objects', '3D viewer'].map(by).map((r) => [r[1], r[2]]), bar: ['Surroundings', 'Recenter', 'Second screen', 'Webcam', 'Settings'].map(by).map((r) => [r[1], r[2]]) };
      out.ahead = now.some((r) => Math.abs(r[1]) < 6.7 && Math.abs(r[2]) < 4.7); /* (is any tile under straight ahead) */
      L.recent = ''; out.recent0 = W.setRecent(''); w.close(); /* (with nothing kept, a game) */ K.dock.icons[0].target.on.select(); await wait(300);
      H.icons.find((i) => i.app.name === 'Paint').target.on.select(); await wait(400); out.afterPaint = { recent: L.recent, wall: W.recent, kept: VRE.store.get('vrHomeRecent', ''), paint: K.paint.on, label: W.cont.mesh.material.map.image.label || '' };
      K.paint.close(); await wait(300); H.icons.find((i) => i.app.app === 'recenter').target.on.select(); await wait(300); out.afterRecenter = L.recent;
      W.cont.target.on.select(); await wait(400); out.cont = K.paint.on; K.paint.close(); K.dock.icons[0].target.on.select(); await wait(300);
      VRE.setStyle('paper'); H.restyle(); W.restyle(); out.restyled = { clock: W.clock, map: !!W.cont.mesh.material.map }; VRE.setStyle('glass'); H.restyle(); W.restyle();
      L.wall = false; VRE.store.set('vrHomeLayout', 'rows'); L.apply(); await wait(200);
      out.back = { same: JSON.stringify(snap()) === JSON.stringify(rows0), on: W.on, extras: W.extras.visible, heads: H.heads.every((h) => h.mesh.visible), contOff: W.cont.target.off, locked: H.locked };
      VRE.store.set('vrHomeRecent', ''); L.recent = '';
      return out;
    });
    ok('the tiles are in rows to begin with; the Layout button in Settings puts them up as a wall of panels (Continue, Games, Tools, and a bar beneath) and the choice is kept: every tile is there, nine tenths its size; the games and the tools are each two across (the five tools three down), the home\'s own four side by side below; the rows\' headings give way to the panels\'; nothing is under straight ahead; tiles are not carried about on the wall', wl.start.wall === false && wl.start.on === false && wl.start.extras === false && wl.start.heads && wl.start.contOff && wl.label0 === 'Layout: Rows' && wl.on.label === 'Layout: Wall' && wl.on.kept === 'wall' && wl.on.on && wl.on.extras && wl.on.heads === false && wl.on.contOff === false && wl.on.locked === true && wl.on.slabs === 'Continue,Games,Tools,' && wl.tiles.all && wl.tiles.games[0][0] === wl.tiles.games[2][0] && wl.tiles.games[1][0] === wl.tiles.games[3][0] && wl.tiles.games[0][0] < wl.tiles.games[1][0] && wl.tiles.games[0][1] > wl.tiles.games[2][1] && wl.tiles.tools[0][0] > wl.tiles.games[1][0] && wl.tiles.tools[0][0] === wl.tiles.tools[2][0] && wl.tiles.tools[4][0] === wl.tiles.tools[0][0] && wl.tiles.tools[4][1] < wl.tiles.tools[2][1] && wl.tiles.bar.map((b) => b[0]).join() === '-29.2,-14.6,0,14.6,29.2' /* (2.98.0: five, with the Webcam) */ && wl.tiles.bar.every((b) => b[1] < wl.tiles.games[2][1] - 9) && wl.ahead === false, JSON.stringify([wl.start, wl.on, wl.tiles, wl.ahead]));
    ok('the Continue panel shows the time and what was opened last (a game, until something has been): opening Paint makes it Paint, kept for next time, and its tile then opens Paint; Recenter and Settings are not "what was opened last"', /\d{1,2}:\d\d/.test(wl.on.clock) && wl.recent0 === 'Skeet VR' && wl.afterPaint.recent === 'Paint' && wl.afterPaint.wall === 'Paint' && wl.afterPaint.kept === 'Paint' && wl.afterPaint.paint === true && wl.afterRecenter === 'Paint' && wl.cont === true && wl.restyled.map, JSON.stringify([wl.on.clock, wl.recent0, wl.afterPaint, wl.afterRecenter, wl.cont]));
    ok('switched back to Rows, every tile is exactly where and as it was, the rows\' headings are back, and the wall\'s panels and its Continue tile are gone', wl.back.same && wl.back.on === false && wl.back.extras === false && wl.back.heads && wl.back.contOff === true && wl.back.locked === false, JSON.stringify(wl.back));
  }
  // the 3D viewer (2.47.0): a model in the round, pulled apart and gone through part by part
  {
    const mv = await pg.evaluate(async () => {
      const K = window.__home, out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)), count = (root) => { let n = 0; root.traverse((m) => { if (m.isMesh) n++; }); return n; };
      const lights = () => { let n = 0; K.sh.scene.traverse((o) => { if (o.isLight) n++; }); return n; }, targets = () => K.sh.pointer.state.targets.length;
      out.before = { lights: lights(), targets: targets(), models: Object.keys(VRE.models).join() };
      K.home.icons.find((i) => i.app.app === 'models').target.on.select(); await wait(500);
      const v = K.MODELS.v, w = K.wins.get('models'), sp = (id) => w.spec.spots.find((x) => x.id === id), z = (id) => +(v.groups[id].position.z).toFixed(2), op = (id) => +v.groups[id].userData.mats[0].opacity.toFixed(2);
      out.open = { on: v.on, win: !!w, parts: Object.keys(v.groups).length, meshes: count(v.root), inScene: v.root.parent === K.sh.scene, lights: lights() - out.before.lights, far: +v.root.position.length().toFixed(2), tiles: K.home.shown, t: v.t, tray: z('tray'), face: z('face'), size: +(158 * v.model.scale).toFixed(3) };
      sp('exp').select(); out.apart = { t: v.t, tray: z('tray'), frame: z('frame'), face: z('face'), strap: +v.groups.strap.children[0].position.x.toFixed(1), label: sp('pull').label() };
      sp('asm').select(); out.together = { t: v.t, tray: z('tray'), face: z('face'), strap: +v.groups.strap.children[0].position.x.toFixed(1) };
      sp('pull').slide(0.25); out.quarter = { t: v.t, tray: z('tray') };
      sp('next').select(); out.first = { sel: v.sel, name: v.part().name, tray: op('tray'), frame: op('frame') };
      for (let k = 0; k < 6; k++) sp('next').select(); out.last = { sel: v.sel, name: v.part().name }; sp('next').select(); out.all = { sel: v.sel, frame: op('frame') };
      sp('prev').select(); out.backOne = v.sel;
      v.turning(true); const y0 = v.yaw; await wait(1000); const y1 = v.yaw; sp('turn').select(); const y2 = v.yaw; await wait(600); out.turn = { moved: +(y1 - y0).toFixed(2), label: sp('turn').label(), still: Math.abs(v.yaw - y2) < 1e-9 };
      v.target.on.dragStart(); v.target.on.drag({ dyaw: 0.2, dpitch: 0.1 }); const held = { yaw: +(v.yaw - y2).toFixed(2), pitch: +v.pitch.toFixed(2) }; v.target.on.dragEnd(); out.drag = Object.assign(held, { turned: v.turned });
      w.close(); await wait(400); out.closed = { on: v.on, root: v.root, lights: lights() - out.before.lights, targets: targets() - out.before.targets, tiles: K.home.shown, win: !!K.wins.get('models') };
      return out;
    });
    ok('the 3D viewer tile puts the headset, in its seven modules (41 pieces), in the room a little over a metre off, at about two fifths life size, lit by its own light, with a window of controls beneath; the tiles step aside', mv.before.models === 'headset' && mv.open.on && mv.open.win && mv.open.parts === 7 && mv.open.meshes === 41 && mv.open.inScene && mv.open.lights === 2 && near(mv.open.far, 1.1, 0.05) && mv.open.tiles === false && near(mv.open.size, 0.379, 0.002), JSON.stringify([mv.before, mv.open]));
    ok('Apart pulls every part its full way (the tray 120 mm forward, the cushion 120 mm back, the frame staying, the strap clips each to its own side) and Together brings them home; the slider sets any place between', mv.apart.t === 1 && mv.apart.tray === -120 && mv.apart.frame === 0 && mv.apart.face === 120 && mv.apart.strap === 145 && mv.apart.label === 'Pull apart 100%' && mv.together.t === 0 && mv.together.tray === 0 && mv.together.face === 0 && mv.together.strap === 87 && mv.quarter.t === 0.25 && mv.quarter.tray === -30, JSON.stringify([mv.apart, mv.together, mv.quarter]));
    ok('Part goes through them one by one, the chosen one solid and the rest faded, and on from the last to all of them again; back steps back', mv.first.sel === 0 && mv.first.name === 'Phone tray' && mv.first.tray === 1 && mv.first.frame === 0.12 && mv.last.sel === 6 && mv.last.name === 'Rail add-ons' && mv.all.sel === -1 && mv.all.frame === 1 && mv.backOne === 6, JSON.stringify([mv.first, mv.last, mv.all, mv.backOne]));
    ok('it turns slowly by itself (about ten degrees a second, by the clock) until told to be still; pinched and carried with the head, it turns with you, twice as far', mv.turn.moved > 0.1 && mv.turn.moved < 0.26 && mv.turn.label === 'Still' && mv.turn.still && mv.drag.yaw === 0.44 && mv.drag.turned === 1, JSON.stringify([mv.turn, mv.drag]));
    ok('closing its window takes the model, its light and its hold on the ring away, and brings the tiles back', mv.closed.on === false && mv.closed.root === null && mv.closed.lights === 0 && mv.closed.targets === 0 && mv.closed.tiles === true && mv.closed.win === false, JSON.stringify(mv.closed));
  }
  // any project's model (2.47.0): written down as plain data, listed in models/index.json, stepped through with Model
  {
    const gm = await pg.evaluate(async () => {
      const K = window.__home, M = K.MODELS, out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)), idle = async () => { for (let k = 0; k < 300 && (M.busy || !M.v.on); k++) await wait(50); await wait(60); };
      const tile = () => K.home.icons.find((i) => i.app.app === 'models').target.on.select();
      VRE.store.set('vrHomeModel', 'headset'); tile(); await wait(300); await M.ready; await idle();
      if (window.__home.BENCH && window.__home.BENCH.d) { window.__home.BENCH.dims = false; window.__home.BENCH.d.set(false); window.__home.BENCH.d.update(); } /* (2.78.0: these checks measure the model alone, so its dimension lines are put away; the lines have a check of their own in the quick set) */ const v = M.v, w = () => K.wins.get('models'), sp = (id) => w().spec.spots.find((x) => x.id === id), span = () => { const q = v.root.quaternion.clone(); v.root.quaternion.set(0, 0, 0, 1); v.root.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(v.root), d = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()).sub(v.root.position); v.root.quaternion.copy(q); v.root.updateMatrixWorld(true); return [+Math.max(d.x, d.y, d.z).toFixed(2), +c.length().toFixed(2)]; };
      out.list = { n: M.list.length, titles: M.list.map((e) => e.title).join('|'), first: v.model.title, buttons: !!sp('mprev') && !!sp('mnext'), inside: w().spec.spots.every((x) => x.y + x.h <= Math.round(w().spec.h * 1000) - 100 && x.x + x.w <= 1200) }; /* (the window's own height, less its title bar: it grew by a row for the wind tunnel in 2.74.0) */
      const yaw0 = v.place.yaw; v.turning(false); v.pull(0);
      sp('mnext').select(); await idle();
      out.stand = { title: v.model.title, i: M.i, parts: v.model.parts.length, on: v.on, err: M.err, kept: VRE.store.get('vrHomeModel', ''), sameSpot: v.place.yaw === yaw0, span: span(), holes: v.groups.back.children[0].geometry.attributes.position.count > v.groups.base.children[0].geometry.attributes.position.count };
      v.pull(1); out.standApart = { base: v.groups.base.position.toArray(), lip: v.groups.lip.position.toArray(), auto: !!v.model.parts[0].auto }; v.pull(0);
      sp('mnext').select(); await idle();
      const br = v.groups.bracket.children[0];
      out.bracket = { title: v.model.title, parts: v.model.parts.length, tris: br.geometry.attributes.position.count / 3, normals: !!br.geometry.attributes.normal, span: span(), auto: v.model.parts.map((p) => !!p.auto).join(), err: M.err };
      v.pull(1); out.bracketApart = { far: +v.groups.screws.position.length().toFixed(1), away: v.groups.screws.position.dot(v.groups.bracket.position) < 0, want: +(v.span * 0.55).toFixed(1) }; v.pull(0);
      // closed and opened again, it comes back on the model last looked at
      w().close(); await wait(300); tile(); await wait(300); await idle(); await wait(200); await idle(); out.again = { title: v.model.title, i: M.i };
      // one that is not there: said in plain words, and the model on show stays
      M.list.push({ id: 'none', title: 'Missing', url: new URL('models/none/model.json', location.href).href }); await M.show(M.list.length - 1); out.missing = { err: M.err, still: v.model.title, on: v.on, i: M.i }; M.list.pop();
      await M.show(M.list.length - 1); await idle(); sp('mnext').select(); await idle(); out.round = { /* (from the last model on the list, Model goes round to the first) */ title: v.model.title, i: M.i, meshes: (() => { let n = 0; v.root.traverse((m) => { if (m.isMesh) n++; }); return n; })(), err: M.err };
      // read straight from data: a print file written in words, and descriptions that are not models
      const txt = 'solid t\nfacet normal 0 0 1\nouter loop\nvertex 0 0 0\nvertex 10 0 0\nvertex 0 10 0\nendloop\nendfacet\nendsolid t';
      out.ascii = VRE.viewer.stl(new TextEncoder().encode(txt).buffer).attributes.position.count;
      const bad = (x) => { try { VRE.viewer.read(x); return 'read'; } catch (e) { return 'refused'; } }, junk = (b) => { try { VRE.viewer.stl(b); return 'read'; } catch (e) { return 'refused'; } };
      out.bad = [bad(null), bad({ parts: [] }), bad({ title: 'x' }), junk(new ArrayBuffer(10))].join();
      const m = VRE.viewer.read({ parts: [{ shapes: [{ box: [10, 20, 30] }, { nonsense: 1 }] }, { id: 'b', colour: 'javascript:1', move: [1, 'x'], shapes: [{ ring: [10, 6, 4] }, { sphere: [5] }] }] });
      out.loose = { title: m.title, ids: m.parts.map((p) => p.id).join(), cols: m.parts.map((p) => p.col), ex: [m.parts[0].ex, m.parts[1].ex], size: m.size };
      K.report(); out.report = (document.getElementById('report').textContent.match(/^3D viewer:[^\n]*/m) || [''])[0];
      // (2.53.0, the QC review) a model that throws while it is being opened does not leave the viewer "opening" for good
      v.close(); let threw = ''; try { await v.open({ title: 'Broken', parts: null }); } catch (e) { threw = 'threw'; }
      out.broken = { threw, opening: v.opening, again: await v.open('headset'), on: v.on, title: v.model && v.model.title };
      VRE.store.set('vrHomeModel', 'headset'); v.turning(true); v.pull(0.72); w().close(); await wait(300);
      return out;
    });
    ok('the viewer lists the models there are: the one built in, then those named in models/index.json (a phone stand written as plain shapes, a shelf bracket from a print file); its window has Model buttons to step through them, all inside the window', gm.list.n === 15 && gm.list.titles === 'Modular headset|Phone stand|Shelf bracket (print file)|Robotic microscope: base kit|Robotic microscope: arm|Microscope, assembled (approx.)|Microscope with lift motor|HVAC: central air|HVAC: ductless splits|HVAC: heat pump, emergency heat|HVAC: boiler and heating coil|HVAC detailed: central air|HVAC detailed: ductless splits|HVAC detailed: heat pump|HVAC detailed: boiler' && gm.list.first === 'Modular headset' && gm.list.buttons && gm.list.inside, JSON.stringify(gm.list));
    ok('Model fetches the next and shows it where the last one was: the phone stand, four parts, fitted to the size it asks for (0.36 m across) and centred, its cable slot cut through; pulled apart, each part moves as its description says', gm.stand.title === 'Phone stand' && gm.stand.i === 1 && gm.stand.parts === 4 && gm.stand.on && gm.stand.err === '' && gm.stand.kept === 'stand' && gm.stand.sameSpot && near(gm.stand.span[0], 0.36, 0.03) && gm.stand.span[1] < 0.03 && gm.stand.holes && gm.standApart.base.join() === '0,-30,0' && gm.standApart.lip.join() === '0,10,45' && gm.standApart.auto === false, JSON.stringify([gm.stand, gm.standApart]));
    ok('a print file (STL) is read as it is: the bracket\'s 32 triangles, shaded, fitted to 0.34 m; with no moves written down, pulling apart sends each part straight out from the middle, the two opposite ways', gm.bracket.title === 'Shelf bracket' && gm.bracket.parts === 2 && gm.bracket.tris === 32 && gm.bracket.normals && near(gm.bracket.span[0], 0.34, 0.03) && gm.bracket.auto === 'true,true' && gm.bracket.err === '' && gm.bracketApart.far === gm.bracketApart.want && gm.bracketApart.away, JSON.stringify([gm.bracket, gm.bracketApart]));
    ok('closed and opened again, the viewer comes back on the model last looked at; a model that cannot be fetched is said so in plain words and the one on show stays; Model goes round to the first again', gm.again.title === 'Shelf bracket' && gm.again.i === 2 && /^Missing could not be shown/.test(gm.missing.err) && gm.missing.still === 'Shelf bracket' && gm.missing.on && gm.missing.i === 2 && gm.round.title === 'Modular headset' && gm.round.i === 0 && gm.round.meshes === 41 && gm.round.err === '', JSON.stringify([gm.again, gm.missing, gm.round]));
    ok('a model that goes wrong while it is being opened lets the viewer open the next one: the headset opens straight after', gm.broken.threw === 'threw' && gm.broken.opening === false && gm.broken.again === true && gm.broken.on === true, JSON.stringify(gm.broken));
    ok('a print file written out in words is read too; what is not a model or not a print file is refused, not shown wrong; a loose description is filled in (names, colours from the palette, a colour that is not a colour ignored, numbers that are not numbers taken as nought); the report says which model was on show', gm.ascii === 3 && gm.bad === 'refused,refused,refused,refused' && gm.loose.title === 'Model' && gm.loose.ids === 'part1,b' && gm.loose.cols[0] === 0x8fa3b8 && gm.loose.cols[1] === 0xd9601a && gm.loose.ex[0] === null && gm.loose.ex[1].join() === '1,0,0' && gm.loose.size === 0.42 && /15 models listed, showing Modular headset/.test(gm.report), JSON.stringify([gm.ascii, gm.bad, gm.loose, gm.report]));
  }
  // a kit (2.51.0): a print file of loose pieces, split into its pieces; a picked piece is shown by itself
  {
    const out0 = (b) => b && b.title === 'Microscope, assembled (approx.)' && b.kit === false && b.parts === 'base,column-left,column-right,bridge,support-left,support-right,crown,rail,carriage,arm,scope' && b.err === '' && b.all === '232,478,335' && b.baseOnDesk === 0 && b.colOnBase.join() === '12,12' && b.colTall === 343 && b.apart === 82.6 && b.topOnCols === 20 && b.levels.join() === '367,100,467,478,true' && b.rail.join() === '343,40,383,true' && b.carriageBetween && b.blockLies === '43,45,108 rail in its front end true level with the arm true' && b.armLow && b.armForward && b.scopeAtTip && b.legsForward && b.pulled.join() === '-70,230,-70,200';
    const kt = await pg.evaluate(async () => {
      const K = window.__home, M = K.MODELS, out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)), idle = async () => { for (let k = 0; k < 300 && (M.busy || !M.v.on); k++) await wait(50); await wait(60); };
      VRE.store.set('vrHomeModel', 'headset'); K.home.icons.find((i) => i.app.app === 'models').target.on.select(); await wait(300); await M.ready; await idle();
      const v = M.v, w = K.wins.get('models'), sp = (id) => w.spec.spots.find((x) => x.id === id), shown = () => v.model.parts.filter((p) => v.groups[p.id].visible).length;
      const across = () => { const q = v.root.quaternion.clone(); v.root.quaternion.set(0, 0, 0, 1); v.root.updateMatrixWorld(true); const b = new THREE.Box3(); v.model.parts.forEach((p) => { if (v.groups[p.id].visible) b.expandByObject(v.groups[p.id]); }); const d = b.getSize(new THREE.Vector3()), c = b.getCenter(new THREE.Vector3()).sub(v.root.position); v.root.quaternion.copy(q); v.root.updateMatrixWorld(true); return [+Math.max(d.x, d.y, d.z).toFixed(2), +c.length().toFixed(2)]; };
      out.headset = { kit: !!v.model.kit }; v.pick(2); out.headset.shown = shown(); out.headset.alone = !!v.alone; v.pick(-1);
      await M.show(M.list.findIndex((e) => e.id === 'robotic-microscope')); await idle(); v.pull(0);
      const names = v.model.parts.map((p) => p.name), post = names.indexOf('Post, 343 mm');
      out.kit = { title: v.model.title, kit: v.model.kit, parts: v.model.parts.length, err: M.err, plates: names.filter((n) => /^Plate/.test(n)).length, pieces: names.filter((n) => /^Piece/.test(n)).length, posts: names.filter((n) => /^Post/.test(n)).length, shown: shown(), across: across(), unit: v.unit, onLevel: v.model.parts.every((p) => Math.abs(v.boxes[p.id].mid.y - v.dims.parts[p.id][1] / 2) < 0.6) };
      v.pick(post); out.one = { shown: shown(), alone: v.alone, name: v.part().name, size: M.sizeLine(), across: across(), times: +v.times().toFixed(2) };
      sp('life').select(); out.life = { on: v.lifeOn, times: +v.times().toFixed(2), across: across() }; sp('life').select();
      sp('next').select(); out.next = { shown: shown(), name: v.part().name, across: across() };
      v.pick(-1); out.all = { shown: shown(), alone: v.alone, across: across() };
      sp('life').select(); out.lifeAll = { on: v.lifeOn, shown: shown() }; if (v.lifeOn) sp('life').select();
      // the arm: two links read from one print file and left where they are (a thing put together, not a kit)
      await M.show(M.list.findIndex((e) => e.id === 'robotic-microscope-arm')); await idle(); v.pull(0); v.pick(0); out.arm = { title: v.model.title, kit: !!v.model.kit, parts: v.model.parts.map((p) => p.name).join('|'), shown: shown(), alone: !!v.alone, size: M.sizeLine(), err: M.err }; v.pick(-1);
      // the stand put together (by eye, from the owner's photographs): what stands on what
      await M.show(M.list.findIndex((e) => e.id === 'robotic-microscope-assembled')); await idle(); v.pull(0);
      { const B = v.boxes, D2 = v.dims.parts, lo = (id) => B[id].mid.y - D2[id][1] / 2, hi = (id) => B[id].mid.y + D2[id][1] / 2, r0 = (n) => Math.round(n);
        out.built = { title: v.model.title, kit: !!v.model.kit, parts: v.model.parts.map((p) => p.id).join(), err: M.err, all: v.dims.all.map(r0).join(), baseOnDesk: r0(lo('base')), colOnBase: [r0(lo('column-left')), r0(lo('column-right'))], colTall: r0(D2['column-left'][1]), apart: +(B['column-right'].mid.x - B['column-left'].mid.x).toFixed(1), topOnCols: r0(hi('bridge')) - r0(hi('column-left')), levels: [r0(lo('support-left')), r0(D2['support-right'][1]), r0(hi('support-left')), r0(hi('crown')), B.crown.mid.z > B['column-left'].mid.z + 20 && Math.abs(B['support-right'].mid.x - B['column-right'].mid.x) < 1], carriageBetween: Math.abs(B.carriage.mid.x - (B['column-left'].mid.x + B['column-right'].mid.x) / 2) < 1 && lo('carriage') > lo('column-left') && hi('carriage') < hi('column-left'), blockLies: D2.carriage.map(r0).join() + ' rail in its front end ' + (B.rail.mid.z > B.carriage.mid.z + 30 && B.rail.mid.z < B.carriage.mid.z + D2.carriage[2] / 2) + ' level with the arm ' + (r0(lo('carriage')) === r0(lo('arm'))), armForward: B.arm.mid.z > B.carriage.mid.z + 60, scopeAtTip: B.scope.mid.z > B.arm.mid.z + 50 && hi('scope') < hi('arm') + 30 && lo('scope') >= 15 && lo('scope') < lo('arm'), legsForward: B.base.mid.z > B['column-left'].mid.z + 20, rail: [r0(D2.rail[1]), r0(lo('rail')), r0(hi('rail')), Math.abs(B.rail.mid.x - (B['column-left'].mid.x + B['column-right'].mid.x) / 2) < 1], armLow: hi('arm') < B['column-left'].mid.y && lo('arm') > hi('base') };
        v.pull(1); out.built.pulled = [r0(v.groups.base.position.y), r0(v.groups.crown.position.y), r0(v.groups['column-left'].position.x), r0(v.groups.arm.position.z)]; v.pull(0); }
      await M.show(0); w.close(); await wait(300); VRE.store.set('vrHomeModel', 'headset');
      return out;
    });
    ok('the microscope stand put together from its own pieces (a reading of the owner\'s photographs, said to be approximate): the forked foot on the desk, a 343 mm column over each of its bosses 82.6 mm apart, the bridge plate with the rail post across their tops, a 100 mm support over each of its upper bosses, the large forked plate as a crown on those with its legs forward, a 343 mm rail up between the columns, the block low on it, lying front to back with the rail up through the stepped slot at its front end and its box part reaching back behind the rail (as the owner chose from a sheet and then said), the arm reaching forward from that same end and the microscope at the arm\'s tip, its barrel down and clear of the desk; pulled apart, each goes its own way', out0(kt.built), JSON.stringify(kt.built));
    ok('a print file of loose pieces is shown as a kit of its pieces: the robotic microscope\'s base, 22 of them (7 plates, 4 other pieces, 11 posts), set out on one level as a tray and fitted to 0.55 m; a model that is one thing put together is not a kit, and picking a part of it leaves the rest in view (the microscope\'s arm, two links from one print file left where they are)', kt.kit.title === 'Robotic microscope: base kit' && kt.kit.kit === true && kt.kit.parts === 22 && kt.kit.err === '' && kt.kit.plates === 7 && kt.kit.pieces === 4 && kt.kit.posts === 11 && kt.kit.shown === 22 && near(kt.kit.across[0], 0.55, 0.03) && kt.kit.across[1] < 0.04 && kt.kit.unit === 'mm' && kt.kit.onLevel && kt.headset.kit === false && kt.headset.shown === 7 && kt.headset.alone === false && kt.arm.title === 'Robotic microscope: arm' && kt.arm.kit === false && kt.arm.parts === 'Arm link, 209 mm|Arm link, 108 mm' && kt.arm.shown === 2 && kt.arm.alone === false && /^[\d.]+ x [\d.]+ x [\d.]+ mm$/.test(kt.arm.size) && kt.arm.err === '', JSON.stringify([kt.kit, kt.headset, kt.arm]));
    ok('in a kit a picked piece is shown by itself, in the middle and as large as the whole tray was, with its own measures (a post 36 by 343 by 36 mm, 1.6 times life size); Life size shows it at 0.343 m; Part goes to the next piece, alone in its turn; no part picked, the whole tray is back; the whole tray is not over a metre, so it too may be seen life size', kt.one.shown === 1 && kt.one.alone === true && kt.one.name === 'Post, 343 mm' && /^36 x 343 x 35\.9 mm/.test(kt.one.size) && near(kt.one.across[0], 0.55, 0.02) && kt.one.across[1] < 0.02 && kt.one.times === 1.6 && kt.life.on && kt.life.times === 1 && near(kt.life.across[0], 0.343, 0.01) && kt.next.shown === 1 && kt.next.name === 'Post, 343 mm' && near(kt.next.across[0], 0.55, 0.02) && kt.all.shown === 22 && kt.all.alone === false && near(kt.all.across[0], 0.55, 0.03) && kt.lifeAll.on === true && kt.lifeAll.shown === 22, JSON.stringify([kt.one, kt.life, kt.next, kt.all, kt.lifeAll]));
  }
  // the viewer for engineering (2.49.0): measures, life size, and the square-on views of a drawing
  {
    const en = await pg.evaluate(async () => {
      const K = window.__home, M = K.MODELS, out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)), idle = async () => { for (let k = 0; k < 80 && (M.busy || !M.v.on); k++) await wait(50); await wait(60); };
      VRE.store.set('vrHomeModel', 'headset'); K.home.icons.find((i) => i.app.app === 'models').target.on.select(); await wait(300); await M.ready; await idle();
      if (window.__home.BENCH && window.__home.BENCH.d) { window.__home.BENCH.dims = false; window.__home.BENCH.d.set(false); window.__home.BENCH.d.update(); } /* (2.78.0: these checks measure the model alone, so its dimension lines are put away; the lines have a check of their own in the quick set) */ const v = M.v, w = K.wins.get('models'), sp = (id) => w.spec.spots.find((x) => x.id === id), lab = (id) => { const l = sp(id).label; return typeof l === 'function' ? l() : l; };
      const toYou = v.root.position.clone().multiplyScalar(-1).normalize(), ax = (x, y, z) => +new THREE.Vector3(x, y, z).applyQuaternion(v.root.quaternion).dot(toYou).toFixed(2);
      const across = () => { const q = v.root.quaternion.clone(); v.root.quaternion.set(0, 0, 0, 1); v.root.updateMatrixWorld(true); const d = new THREE.Box3().setFromObject(v.root).getSize(new THREE.Vector3()); v.root.quaternion.copy(q); v.root.updateMatrixWorld(true); return +Math.max(d.x, d.y, d.z).toFixed(3); };
      out.whole = { dims: v.dims.all.join(), unit: v.unit, times: +v.times().toFixed(2), size: M.sizeLine(), scale: M.scaleLine(), start: v.viewNow, right: +((w.yaw - v.place.yaw) * 180 / Math.PI).toFixed(0), buttons: ['vfront', 'vtop', 'vside', 'vcorner', 'life'].every((id) => !!sp(id)) };
      sp('vfront').select(); const y1 = v.yaw; await wait(400); out.front = { z: ax(0, 0, 1), now: v.viewNow, turn: v.turn, held: v.yaw === y1 };
      sp('vtop').select(); out.top = { y: ax(0, 1, 0), now: v.viewNow };
      sp('vside').select(); out.side = { x: ax(1, 0, 0), now: v.viewNow };
      sp('vcorner').select(); out.corner = { yaw: +(v.yaw + v.place.yaw).toFixed(2), pitch: v.pitch, now: v.viewNow };
      sp('turn').select(); out.turning = { turn: v.turn, now: v.viewNow }; sp('turn').select();
      v.target.on.dragStart(); v.target.on.dragEnd(); sp('vfront').select(); v.target.on.dragStart(); out.dragged = v.viewNow; v.target.on.dragEnd();
      v.pull(0); const a0 = across(); sp('life').select(); out.life = { on: v.lifeOn, times: +v.times().toFixed(3), across: across(), label: lab('life'), scale: M.scaleLine(), before: a0 }; sp('life').select(); out.lifeOff = { on: v.lifeOn, times: +v.times().toFixed(2), across: across(), label: lab('life') };
      v.pick(2); out.part = { name: v.part().name, dims: v.size().join(), line: M.sizeLine() }; v.pick(-1);
      // a model written in centimetres; and one too big to show life size
      const at = v.place; v.close(); await v.open(VRE.viewer.read({ unit: 'cm', parts: [{ shapes: [{ box: [10, 20, 30] }] }] }), at); v.life(true); out.cm = { unit: v.unit, dims: v.dims.all.join(), times: +v.times().toFixed(3), across: across() };
      v.close(); await v.open(VRE.viewer.read({ unit: 'furlongs', parts: [{ shapes: [{ box: [2000, 100, 100] }] }] }), at); out.big = { unit: v.unit, life: v.life(true), on: v.lifeOn, times: +v.times().toFixed(2), scale: M.scaleLine() };
      v.close(); await M.show(0); w.close(); await wait(300);
      return out;
    });
    ok('the viewer gives a model\'s measures in its own units, the whole and each part (the headset 185 by 117.5 by 87.5 mm; its main frame 166 by 100 by 44), and says how it is shown (2.4 times life size); its window stands to the right of the model', en.whole.dims === '185,117.5,87.5' && en.whole.unit === 'mm' && en.whole.times === 2.4 && /^185 x 118 x 87\.5 mm/.test(en.whole.size) && en.whole.scale === 'Shown 2.4 times life size' && en.whole.right === 40 && en.whole.buttons && en.part.name === 'Main frame' && en.part.dims === '166,100,44' && /^166 x 100 x 44 mm/.test(en.part.line), JSON.stringify([en.whole, en.part]));
    ok('Front, Top and Side turn the model square-on to you (its front, its top, its right side facing you) and hold it there, not turning; Corner is the view it opens in; turning it again, or by hand, is no longer a named view', en.whole.start === 'corner' && en.front.z > 0.99 && en.front.now === 'front' && en.front.turn === false && en.front.held && en.top.y > 0.99 && en.top.now === 'top' && en.side.x > 0.99 && en.side.now === 'side' && en.corner.yaw === -0.62 && en.corner.pitch === 0.3 && en.corner.now === 'corner' && en.turning.turn === true && en.turning.now === '' && en.dragged === '', JSON.stringify([en.front, en.top, en.side, en.corner, en.turning, en.dragged]));
    ok('Life size shows it as big as the real thing (the headset 0.185 m across, not 0.444) and says so, and off puts it back; a model in centimetres is life size at a hundredth of a metre a unit; a thing over a metre across is refused, and a unit that is not known is taken as millimetres', en.life.on === true && en.life.times === 1 && near(en.life.across, 0.185, 0.002) && near(en.life.before, 0.444, 0.003) && en.life.label === 'Life size: on' && en.life.scale === 'Shown life size' && en.lifeOff.on === false && en.lifeOff.times === 2.4 && near(en.lifeOff.across, 0.444, 0.003) && en.lifeOff.label === 'Life size: off' && en.cm.unit === 'cm' && en.cm.dims === '10,20,30' && en.cm.times === 1 && near(en.cm.across, 0.3, 0.002) && en.big.unit === 'mm' && en.big.life === false && en.big.on === false && en.big.times < 1 && /^Shown at 1 to /.test(en.big.scale), JSON.stringify([en.life, en.lifeOff, en.cm, en.big]));
  }
  // Blocks (2.49.0): a table to build on; where you look is where the block goes, an order puts it down
  {
    const bl = await pg.evaluate(async () => {
      const K = window.__home, out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)), frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
      const lights = () => { let n = 0; K.sh.scene.traverse((o) => { if (o.isLight) n++; }); return n; }, targets = () => K.sh.pointer.state.targets.length;
      const before = { lights: lights(), targets: targets() };
      VRE.store.set('vrBlocks', [[0, 0, 0, 3], [99, 0, 0, 1], 'junk', [1, 1, 9, 2]]); /* (what was kept: one good block and three things that are not) */
      K.home.icons.find((i) => i.app.app === 'blocks').target.on.select(); await wait(400);
      const b = K.BLOCKS.b, w = K.wins.get('blocks'), sp = (id) => w.spec.spots.find((x) => x.id === id), lab = (id) => { const l = sp(id).label; return typeof l === 'function' ? l() : l; }, C = b.cell, order = () => K.sh.pointer.state.targets.find((t) => t.kind === 'blocks').on.select();
      const lookAt = async (i, j, k, dx, dy, dz) => { const q = b.root.localToWorld(b.root.worldToLocal(b.cellWorld(i, j, k)).add(new THREE.Vector3(dx || 0, dy || 0, dz || 0))); K.sh.head.test.look(-Math.atan2(q.x, -q.z) * 57.29578, Math.asin(q.y / q.length()) * 57.29578); await frames(); b.update(); return b.aim; };
      out.open = { on: b.on, win: !!w, tiles: K.home.shown, lights: lights() - before.lights, targets: K.sh.pointer.state.targets.filter((t) => t.kind === 'blocks').length, kept: b.count(), keptColour: b.colourAt(0, 0, 0), far: +b.root.position.length().toFixed(2), below: +b.root.position.y.toFixed(2), right: +((w.yaw - b.place.yaw) * 180 / Math.PI).toFixed(0), mode: lab('mode'), colour: lab('colour') };
      b.take(0, 0, 0, true);
      // a square of the table; then the top of that block; then its side nearest you
      let a = await lookAt(3, 3, 0, 0, -C / 2 + 0.001, 0); out.aimTable = [a.place && a.place.join(''), a.hit]; order(); out.first = { n: b.count(), has: b.has(3, 3, 0), colour: b.colourAt(3, 3, 0), drawn: b.drawn().join(''), kept: JSON.stringify(VRE.store.get('vrBlocks', [])) };
      a = await lookAt(3, 3, 0, 0, C / 2 - 0.002, 0); out.aimTop = [a.place && a.place.join(''), a.hit && a.hit.join('')]; order();
      a = await lookAt(3, 3, 0, 0, 0, C / 2 - 0.002); out.aimSide = [a.place && a.place.join(''), a.hit && a.hit.join('')]; sp('colour').select(); order();
      out.three = { n: b.count(), top: b.has(3, 3, 1), side: b.has(3, 4, 0), sideColour: b.colourAt(3, 4, 0), drawn: b.drawn().join(''), colour: lab('colour') };
      // looking away from the table: nothing to place, and the order does nothing
      K.sh.head.test.look(0, 40); await frames(); b.update(); out.away = { place: b.aim.place, did: b.act(), n: b.count() };
      // remove: the block looked at goes; undo brings it back
      sp('mode').select(); a = await lookAt(3, 3, 1, 0, C / 2 - 0.002, 0); out.aimRemove = a.hit && a.hit.join(''); order(); out.removed = { mode: lab('mode'), n: b.count(), top: b.has(3, 3, 1), under: b.has(3, 3, 0) };
      sp('undo').select(); out.undone = { n: b.count(), top: b.has(3, 3, 1) }; sp('mode').select();
      // a column as high as it may go: nothing goes on top of it
      b.put(7, 0, 0, 0, true); for (let k = 1; k < b.K; k++) b.put(7, 0, k, 0, true); out.high = { over: b.put(7, 0, b.K, 0, true), outside: b.put(8, 0, 0, 0, true), twice: b.put(7, 0, 0, 0, true), n: b.count() };
      // clear asks twice; undo brings it all back
      sp('clear').select(); out.sure = { label: lab('clear'), n: b.count() }; sp('clear').select(); out.cleared = { n: b.count(), label: lab('clear') }; sp('undo').select(); out.back = b.count();
      K.report(); out.report = (document.getElementById('report').textContent.match(/^Blocks:[^\n]*/m) || [''])[0];
      const n = b.count(); w.close(); await wait(400); out.closed = { on: b.on, root: b.root, lights: lights() - before.lights, targets: targets() - before.targets, tiles: K.home.shown };
      K.home.icons.find((i) => i.app.app === 'blocks').target.on.select(); await wait(400); out.again = { n: b.count(), same: b.count() === n, has: b.has(3, 3, 1) && b.has(3, 4, 0) };
      b.clear(); VRE.store.set('vrBlocks', []); K.wins.get('blocks').close(); await wait(300); K.sh.head.test.look(0, 0);
      return out;
    });
    ok('the Blocks tile puts a table of squares in front of you, below eye level, lit by its own light, with its window to the right; the tiles step aside; what was built before is there again, and what was kept that is not a block is left out', bl.open.on && bl.open.win && bl.open.tiles === false && bl.open.lights === 2 && bl.open.targets === 1 && bl.open.kept === 1 && bl.open.keptColour === 3 && near(bl.open.far, 1.32, 0.03) && bl.open.below === -0.42 && bl.open.right === 42 && bl.open.mode === 'Mode: Place' && bl.open.colour === 'Colour: Orange', JSON.stringify(bl.open));
    ok('where you look is where the block goes: a square of the table, then on top of the block there, then against its side; the order (a pinch or the button) puts it down in the colour chosen, and it is kept on the phone', bl.aimTable[0] === '330' && bl.aimTable[1] === null && bl.first.n === 1 && bl.first.has && bl.first.colour === 0 && bl.first.drawn === '1000000' && bl.first.kept === '[[3,3,0,0]]' && bl.aimTop.join() === '331,330' && bl.aimSide.join() === '340,330' && bl.three.n === 3 && bl.three.top && bl.three.side && bl.three.sideColour === 1 && bl.three.drawn === '2100000' && bl.three.colour === 'Colour: Blue', JSON.stringify([bl.aimTable, bl.first, bl.aimTop, bl.aimSide, bl.three]));
    ok('looking away from the table there is nowhere to put a block and the order does nothing; nothing goes above six high, off the table, or where a block already is', bl.away.place === null && bl.away.did === false && bl.away.n === 3 && bl.high.over === false && bl.high.outside === false && bl.high.twice === false && bl.high.n === 9, JSON.stringify([bl.away, bl.high]));
    ok('Remove takes away the block looked at and leaves the one under it; Undo brings it back; Clear asks twice before it empties the table, and Undo brings it all back', bl.aimRemove === '331' && bl.removed.mode === 'Mode: Remove' && bl.removed.n === 2 && bl.removed.top === false && bl.removed.under === true && bl.undone.n === 3 && bl.undone.top === true && bl.sure.label === 'Sure? Again' && bl.sure.n === 9 && bl.cleared.n === 0 && bl.cleared.label === 'Clear the table' && bl.back === 9, JSON.stringify([bl.aimRemove, bl.removed, bl.undone, bl.sure, bl.cleared, bl.back]));
    ok('closing its window takes the table, its light and its hold on the ring away and brings the tiles back; opened again, the build is as it was left; the report says what was done', bl.closed.on === false && bl.closed.root === null && bl.closed.lights === 0 && bl.closed.targets === 0 && bl.closed.tiles === true && bl.again.same && bl.again.n === 9 && bl.again.has && /^Blocks: opened \d+ times; 3 placed, 1 removed, 2 undone; 9 on the table$/.test(bl.report), JSON.stringify([bl.closed, bl.again, bl.report]));
  }
  // the bird tracker (2.50.0): a box on a bird, and a line to where it will be
  {
    const bt = await pg.evaluate(async () => {
      const K = window.__home, D = Math.PI / 180, out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const dir = (yaw, pitch) => new THREE.Vector3(Math.sin(yaw * D) * Math.cos(pitch * D), Math.sin(pitch * D), -Math.cos(yaw * D) * Math.cos(pitch * D)), off = (a, b) => +(a.angleTo(b) / D).toFixed(2);
      // the sums alone. A straight course: 10 degrees a second to the right, seen five times a second
      let k = VRE.lead(); for (let i = 0; i <= 6; i++) k.see(i * 0.2, dir(i * 2, 0), 0.05, 0.8); /* (along the horizon, where ten degrees of turn a second is ten degrees a second across the sky) */
      out.straight = { speed: +k.speed.toFixed(1), ahead1: off(k.at(2.2), dir(22, 0)), ahead2: off(k.at(3.2), dir(32, 0)), now: off(k.at(1.2), dir(12, 0)), turning: +k.turning.toFixed(1), sure: +k.sure.toFixed(2), n: k.n };
      const one = VRE.lead().see(0, dir(0, 0), 0.05, 0.8); out.one = { speed: one.speed, sure: one.sure, at: off(one.at(1), dir(0, 0)) };
      // the same course with the sightings jittered by a third of a degree: the ring a second ahead is still within two degrees
      k = VRE.lead(); const jit = [0.3, -0.25, 0.1, -0.3, 0.28, -0.05, 0.2]; for (let i = 0; i <= 6; i++) k.see(i * 0.2, dir(i * 2 + jit[i], -jit[6 - i]), 0.05, 0.6);
      out.jitter = { ahead1: off(k.at(2.2), dir(22, 0)), turning: +k.turning.toFixed(1), speed: +k.speed.toFixed(1) };
      // a bird turning steadily (round a circle): judged as turning, and the ring nearer the truth than a straight line would put it
      k = VRE.lead(); const circ = (t) => dir(20 * Math.sin(t * 0.9), 20 * Math.cos(t * 0.9) + 20); for (let i = 0; i <= 7; i++) k.see(i * 0.2, circ(i * 0.2), 0.05, 0.8);
      { const t1 = 1.4, v0 = circ(t1), v1 = circ(t1 - 0.2), straight = v0.clone().add(v0.clone().sub(v1).multiplyScalar(0.6 / 0.2)).normalize(); out.turn = { turning: +k.turning.toFixed(1), curve: off(k.at(t1 + 0.6), circ(t1 + 0.6)), line: off(straight, circ(t1 + 0.6)) }; }
      // coming nearer: its width grows by a fifth each second
      k = VRE.lead(); for (let i = 0; i <= 6; i++) k.see(i * 0.2, dir(0, 10), 0.05 * (1 + 0.2 * i * 0.2), 0.8); out.nearer = +k.nearer.toFixed(2);
      // old sightings are let go (a second and a half); a sighting out of order is ignored
      k = VRE.lead(); for (let i = 0; i <= 20; i++) k.see(i * 0.2, dir(i * 2, 0), 0.05, 0.8); k.see(1, dir(90, 0), 0.05, 1); out.window = { n: k.n, age: +k.age(4.5).toFixed(1), speed: +k.speed.toFixed(1) };
      // the tracker, driven by hand with made-up findings: a second one of its own, so the home's is not disturbed
      const T = VRE.things({ key: 'vrTrackTest', min: 0.3 }), b = VRE.birds({ scene: K.sh.scene, camera: K.sh.camera, things: T }), view = { across: 68, aspect: 0.75, turn: 0 };
      const th = (name, cx, cy, score) => ({ name, score, x: cx - 0.03, y: cy - 0.03, w: 0.06, h: 0.06, cx, cy }), frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
      b.on = true;
      // held in the middle of the picture while the head turns ten degrees a second: the bird is moving in the room, though not in the picture
      for (let i = 0; i <= 6; i++) { K.sh.head.test.look(i * 2, 20); await frames(); b.take([th('bird', 0.5, 0.5, 0.7)], i * 0.2, view); }
      out.headTurns = { speed: +b.k.speed.toFixed(1), n: b.k.n, name: b.name };
      // and the other way about: the head still, the bird still in the picture
      b.k.clear(); K.sh.head.test.look(0, 20); await frames(); for (let i = 0; i <= 6; i++) b.take([th('bird', 0.5, 0.5, 0.7)], 10 + i * 0.2, view); out.still = +b.k.speed.toFixed(2);
      // it draws: the box on the bird, the ring ahead of it by the lead, the line between
      b.k.clear(); for (let i = 0; i <= 6; i++) b.take([th('bird', 0.3 + i * 0.03, 0.5, 0.7), th('person', 0.8, 0.8, 0.95)], 20 + i * 0.2, view);
      let t = b.update(21200, null, view); const P = b.parts, apart = +(P.box.position.angleTo(P.ring.position) / D).toFixed(1);
      out.drawn = { name: t && t.name, shown: b.group.visible, apart, lead: t && +t.lead.toFixed(1), speedLead: t && +(t.speed * b.lead).toFixed(1), line: P.line.visible, lineLen: +P.line.scale.x.toFixed(2), thick: +(Math.atan(P.line.scale.y / 6) / D).toFixed(2), ringDeg: +(2 * Math.atan(P.ring.scale.x / 6) / D).toFixed(1), trail: P.trail.geometry.drawRange.count, lost: t && t.lost, person: b.seen };
      b.setLead(2); t = b.update(21200, null, view); out.lead2 = +(P.box.position.angleTo(P.ring.position) / D / apart).toFixed(1); b.setLead(1);
      // two birds: it stays with the one it was following (the one near where it was expected), not the surer one elsewhere
      b.take([th('bird', 0.51, 0.5, 0.5), th('bird', 0.1, 0.2, 0.95)], 21.4, view); out.two = +(b.k.at(21.4).angleTo(b.dirOf(th('bird', 0.51, 0.5, 0.5), view).dir) / D).toFixed(1);
      // lost: the drawing carries on along its course, fading, for 1.2 seconds, then goes
      const a1 = b.update(21900, null, view), op1 = P.ring.material.opacity, a2 = b.update(22700, null, view);
      out.lost = { coasting: a1 && a1.lost, faded: op1 < 0.9 && op1 > 0.1, gone: a2 === null, hidden: b.group.visible === false, count: b.lost };
      // Follow: birds takes no notice of anything else; Follow: anything does
      b.k.clear(); b.take([th('person', 0.5, 0.5, 0.9)], 30, view); const none = b.k.n; b.setFollow('animals'); b.take([th('person', 0.5, 0.5, 0.9), th('dog', 0.4, 0.5, 0.5)], 30.1, view); const an = [b.k.n, b.name]; b.setAny(true); b.take([th('person', 0.5, 0.5, 0.9)], 30.2, view); out.any = { birdsOnly: none, animals: an.join(), any: b.k.n, name: b.name, old: b.any, known: b.animals.length }; b.setAny(false);
      b.stop(); K.sh.scene.remove(b.group); K.sh.head.test.look(0, 0); await frames();
      // the tile: its window, a made-up recogniser giving a bird crossing the picture, the room shown while it is open
      K.pass.set(1); const t0 = performance.now();
      K.BIRDS.t.use({ detectForVideo(video, now) { const s2 = (now - t0) / 1000, vw = video.videoWidth, vh = video.videoHeight, cx = 0.3 + 0.05 * s2, w = 0.07; return { detections: [{ boundingBox: { originX: (cx - w / 2) * vw, originY: 0.4 * vh, width: w * vw, height: 0.06 * vh }, categories: [{ categoryName: 'bird', score: 0.72 }] }] }; } });
      K.home.icons.find((i) => i.app.app === 'birds').target.on.select(); await wait(2200);
      const w = K.wins.get('birds'), sp = (id) => w.spec.spots.find((x) => x.id === id), lab = (id) => sp(id).label(), hb = K.BIRDS.b, tg = hb.target;
      out.tile = { win: !!w, on: hb.on, tiles: K.home.shown, dial: K.pass.value, target: tg && tg.name, moving: tg && tg.speed > 1, shown: hb.group.visible, looks: hb.looks, perSec: +(hb.looks / 2.2).toFixed(1), lead: lab('lead'), any: lab('any') };
      sp('lead').select(); out.leadBtn = [lab('lead'), VRE.store.get('vrBirdLead', 0)]; sp('lead').select(); sp('lead').select(); out.leadRound = lab('lead'); VRE.store.set('vrBirdFollow', 'birds'); sp('any').select(); out.anyBtn = lab('any') + '|' + VRE.store.get('vrBirdFollow', ''); sp('any').select(); out.anyBtn += '|' + lab('any'); sp('any').select(); out.anyBtn += '|' + lab('any'); sp('any').select(); out.anyBtn += '|' + lab('any'); /* (2.94.0: a fourth, drones, before birds again) */
      K.report(); out.report = (document.getElementById('report').textContent.match(/^Bird tracker:[^\n]*/m) || [''])[0];
      w.close(); await wait(400); out.closed = { on: hb.on, shown: hb.group.visible, dial: K.pass.value, tiles: K.home.shown, scanning: K.BIRDS.t.on };
      VRE.store.set('vrBirdLead', 1); hb.setLead(1); VRE.store.set('vrBirdFollow', 'birds');
      return out;
    });
    ok('the sums: from seven sightings of a steady course (10 degrees a second) the tracker has its speed, and where it will be one and two seconds on, to within a tenth of a degree; one sighting alone gives a place and no course', bt.straight.speed === 10 && bt.straight.ahead1 < 0.1 && bt.straight.ahead2 < 0.2 && bt.straight.now < 0.05 && bt.straight.turning < 1 && bt.straight.sure > 0.7 && bt.straight.n === 7 && bt.one.speed === 0 && bt.one.at === 0, JSON.stringify([bt.straight, bt.one]));
    ok('sightings a third of a degree out still put the ring within two degrees a second ahead, and are not read as a turn; a bird turning steadily is judged to be turning, and the ring is nearer the truth than a straight line would put it; a bird whose width grows a fifth each second is coming nearer; sightings over a second and a half old are let go', bt.jitter.ahead1 < 2 && bt.jitter.turning === 0 && Math.abs(bt.jitter.speed - 10) < 1.5 && bt.turn.turning > 5 && bt.turn.curve < bt.turn.line && bt.turn.curve < 2.5 && near(bt.nearer, 0.17, 0.04) && bt.window.n >= 7 && bt.window.n <= 10 && bt.window.age === 0.5 && bt.window.speed === 10, JSON.stringify([bt.jitter, bt.turn, bt.nearer, bt.window]));
    ok('turning the head is not mistaken for the bird moving: held in the middle of the picture by a head turning ten degrees a second it is moving ten degrees a second in the room, and with head and picture both still it is not moving', near(bt.headTurns.speed, 9.4, 0.8) && bt.headTurns.n === 7 && bt.headTurns.name === 'bird' && bt.still < 0.05, JSON.stringify([bt.headTurns, bt.still]));
    ok('it draws a box on the bird, a ring where it will be in a second (as far ahead as its speed says, twice as far for two seconds), a line between them a quarter of a degree thick, and a trail; it follows the bird and not the person in the picture, and stays with its bird when a surer one shows elsewhere', bt.drawn.name === 'bird' && bt.drawn.shown && bt.drawn.apart > 3 && near(bt.drawn.apart, bt.drawn.speedLead, 0.6) && near(bt.drawn.lead, bt.drawn.apart, 0.2) && bt.drawn.line && bt.drawn.lineLen > 0.1 && near(bt.drawn.thick, 0.28, 0.02) && bt.drawn.ringDeg === 2.2 && bt.drawn.trail === 7 && bt.drawn.lost === false && near(bt.lead2, 2, 0.15) && bt.two < 1, JSON.stringify([bt.drawn, bt.lead2, bt.two]));
    ok('a bird that is lost is followed along its course, fading, and after 1.2 seconds the drawing goes; Follow: birds takes no notice of anything else, Follow: animals takes the dog and not the person (ten animals are known), Follow: anything takes the person', bt.lost.coasting === true && bt.lost.faded && bt.lost.gone && bt.lost.hidden && bt.lost.count === 1 && bt.any.birdsOnly === 0 && bt.any.animals === '1,dog' && bt.any.any === 1 && bt.any.name === 'person' && bt.any.old === true && bt.any.known === 10, JSON.stringify([bt.lost, bt.any]));
    ok('the Bird tracker tile: its window opens, the room is shown while it is open (and the scene put back after), it looks about five times a second and no more, a bird crossing the picture is found and drawn; Ahead steps 1, 2, half a second and is kept; Follow steps birds, animals, anything, drones and is kept; closing stops the looking; the report says what it did', bt.tile.win && bt.tile.on && bt.tile.tiles === false && bt.tile.dial === 0 && bt.tile.target === 'bird' && bt.tile.moving && bt.tile.shown && bt.tile.perSec > 2 && bt.tile.perSec <= 5.5 && bt.tile.lead === 'Ahead: 1 s' && bt.tile.any === 'Follow: birds' && bt.leadBtn[0] === 'Ahead: 2 s' && bt.leadBtn[1] === 2 && bt.leadRound === 'Ahead: 1 s' && bt.anyBtn === 'Follow: animals|animals|Follow: anything|Follow: drones|Follow: birds' && bt.closed.on === false && bt.closed.shown === false && bt.closed.dial === 1 && bt.closed.tiles === true && bt.closed.scanning === false && /^Bird tracker: opened \d+ times; \d+ looks \(the last took \d+ ms\), \d+ sightings, a target found \d+ times and lost \d+(; followed \w+, zoom reached [\d.]+ times(; sky tracker BirdTrack .+?)?(; pictures late while it was open \d+% \(\d+ of \d+\))?)?$/.test(bt.report), JSON.stringify([bt.tile, bt.leadBtn, bt.leadRound, bt.anyBtn, bt.closed, bt.report]));
  }
  // what the independent review found (2.52.0), each as a check: the Home button, a button under a wide patch, the
  // enlarged camera picture, words too small, and bad numbers
  {
    const qc = await pg.evaluate(async () => {
      const K = window.__home, out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)), frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
      const lights = () => { let n = 0; K.sh.scene.traverse((o) => { if (o.isLight) n++; }); return n; }, kinds = () => K.sh.pointer.state.targets.map((t) => t.kind).filter((k) => k === 'model' || k === 'blocks').join(), tile = (app) => K.home.icons.find((i) => i.app.app === app).target.on.select(), homeButton = () => K.dock.icons[0].target.on.select();
      const l0 = lights();
      // the Home button, with each of the three open: all of it goes
      VRE.store.set('vrHomeModel', 'headset'); tile('models'); await wait(500); const v = K.MODELS.v, wm = K.wins.get('models'); out.viewerWin = { s: wm.s, px: null }; v.target.on.dragStart(); out.heldBefore = v.held; homeButton(); await wait(400);
      out.viewer = { on: v.on, held: v.held, lights: lights() - l0, kinds: kinds(), tiles: K.home.shown, win: !!K.wins.get('models') };
      VRE.store.set('vrBlocks', []); tile('blocks'); await wait(400); const b = K.BLOCKS.b, wb = K.wins.get('blocks'); out.blocksWin = wb.s;
      // Mode and Undo are under the table's wide patch: the ring aimed at each is on the window's button, not on the patch
      const aimAt = async (w, id) => { const sp = w.spec.spots.find((x) => x.id === id), q = w.panel.localToWorld(new THREE.Vector3((sp.x + sp.w / 2) / w.c.width * w.w - w.w / 2, w.h / 2 - (84 + sp.y + sp.h / 2) / w.c.height * w.h, 0)); K.sh.head.test.look(-Math.atan2(q.x, -q.z) * 57.29578, Math.asin(q.y / q.length()) * 57.29578); await frames(); await wait(120); const h = K.sh.pointer.state.hover; return h ? h.kind || 'window' : 'nothing'; }; /* (a window's own patch is called 'panel'; the table's is 'blocks') */
      out.aim = [await aimAt(wb, 'mode'), await aimAt(wb, 'undo'), await aimAt(wb, 'colour')].join(); out.patchPri = K.sh.pointer.state.targets.find((t) => t.kind === 'blocks').pri;
      K.sh.head.test.look(0, 0); await frames(); homeButton(); await wait(400); out.blocks = { on: b.on, lights: lights() - l0, kinds: kinds(), tiles: K.home.shown };
      K.pass.set(0.5); K.BIRDS.t.use({ detectForVideo() { return { detections: [] }; } }); tile('birds'); await wait(700); const hb = K.BIRDS.b; out.birdsWin = K.wins.get('birds').s; out.birdsOpen = { on: hb.on, dial: K.pass.value, looking: K.BIRDS.t.on }; homeButton(); await wait(400);
      out.birds = { on: hb.on, dial: K.pass.value, looking: K.BIRDS.t.on, shown: hb.group.visible, tiles: K.home.shown }; K.pass.set(1);
      // the camera's picture is enlarged to fill the view: a thing seen in it is that much farther from the middle
      const T = VRE.things({ key: 'vrTrackTest2' }), b2 = VRE.birds({ scene: K.sh.scene, camera: K.sh.camera, things: T, lead: 'abc' }), th = { name: 'bird', score: 0.7, x: 0.67, y: 0.47, w: 0.06, h: 0.06, cx: 0.7, cy: 0.5 }, f = new THREE.Vector3(); K.sh.head.test.look(0, 0); await frames(); K.sh.camera.getWorldDirection(f);
      const a1 = b2.dirOf(th, { across: 68, aspect: 0.75, turn: 0 }), a2 = b2.dirOf(th, { across: 68, aspect: 0.75, turn: 0, zoom: 1.34 });
      out.zoom = { ratio: +(Math.tan(a2.dir.angleTo(f)) / Math.tan(a1.dir.angleTo(f))).toFixed(2), wider: +(Math.tan(a2.wide / 2) / Math.tan(a1.wide / 2)).toFixed(2), home: typeof K.pass.view.zoom === 'number' && K.pass.view.zoom >= 1 };
      out.lead = [b2.lead, b2.setLead('x'), b2.setLead(2), b2.setLead(99)].join(); K.sh.scene.remove(b2.group);
      // bad numbers: a print file with an endless number in it; a model that asks to be drawn a thousand times its size
      const inf = new ArrayBuffer(84 + 50), dv = new DataView(inf); dv.setUint32(80, 1, true); dv.setFloat32(84 + 12, Infinity, true); out.inf = (() => { try { VRE.viewer.stl(inf); return 'read'; } catch (e) { return 'refused'; } })();
      out.scale = VRE.viewer.read({ scale: 1000, parts: [{ shapes: [{ box: [1, 1, 1] }] }] }).scale;
      VRE.store.set('vrBlocks', []); VRE.store.set('vrHomeModel', 'headset');
      return out;
    });
    ok('the Home button, pressed with the 3D viewer, Blocks or the Bird tracker open, clears each away as closing its window does: the model, the table, their lights and their hold on the ring go, the tracker stops looking and the scene is put back; a model put away while held is no longer held', qc.heldBefore === true && qc.viewer.on === false && qc.viewer.held === false && qc.viewer.lights === 0 && qc.viewer.kinds === '' && qc.viewer.tiles === true && qc.viewer.win === false && qc.blocks.on === false && qc.blocks.lights === 0 && qc.blocks.kinds === '' && qc.blocks.tiles === true && qc.birdsOpen.on === true && qc.birdsOpen.dial === 0 && qc.birds.on === false && qc.birds.dial === 0.5 && qc.birds.looking === false && qc.birds.shown === false && qc.birds.tiles === true, JSON.stringify([qc.viewer, qc.blocks, qc.birdsOpen, qc.birds]));
    ok('in Blocks, the ring aimed at Mode, Undo or Colour is on that button of the window, not on the wide unseen patch over the table (which now gives way to everything else); the three windows are full size, so their words are as tall as the home\'s other windows\'', qc.aim === 'panel,panel,panel' && qc.patchPri === -1 && qc.viewerWin.s === 1 && qc.blocksWin === 1 && qc.birdsWin === 1, JSON.stringify([qc.aim, qc.patchPri, qc.viewerWin, qc.blocksWin, qc.birdsWin]));
    ok('the tracker\'s box allows for the camera\'s picture being enlarged to fill the view: at 1.34 times a bird is 1.34 times as far from the middle and as wide, and the home passes its own figure; a kept lead that is not a number is taken as one second, and it stays between a quarter and three; a print file with an endless number in it is refused; a model cannot ask to be drawn more than life size a metre a unit', qc.zoom.ratio === 1.34 && qc.zoom.wider === 1.34 && qc.zoom.home === true && qc.lead === '1,1,2,3' && qc.inf === 'refused' && qc.scale === 1, JSON.stringify([qc.zoom, qc.lead, qc.inf, qc.scale]));
  }
  // styles (2.41.0): the look of tiles and windows comes from one place, and can be changed from Settings
  {
    const st = await pg.evaluate(async () => {
      const K = window.__home, out = {}, ic = K.home.icons, px = (c, x, y) => Array.from(c.getContext('2d').getImageData(x, y, 1, 1).data), tile = () => ic[0].mesh.material.map.image;
      out.names = VRE.styleNames.join(); out.first = [VRE.styleName, VRE.style.label];
      const w = K.APPS.settings(), sp = w.spec.spots.find((x) => x.id === 'set05'), look = () => ({ name: VRE.styleName, label: sp.label(), mid: px(tile(), 300, 330), corner: px(tile(), 26, 26)[3], map: ic[0].mesh.material.map.uuid, rim: ic[0].rim.material.map.uuid, sameRim: ic.every((i) => i.rim.material.map === ic[0].rim.material.map), win: px(w.c, 12, Math.round(w.c.height / 2)), kept: VRE.store.get('vrStyle', ''), fit: tile().fit, n: ic.length, fits: ic.map((i) => i.mesh.material.map.image.fit), icons: ic.map((i) => i.mesh.material.map.image.icon || ''), labels: ic.map((i) => i.mesh.material.map.image.label || '') });
      out.glass = look(); const seen = [];
      for (let k = 0; k < 8; k++) { sp.select(); seen.push(look()); } /* (eight styles since 2.70.0: Water, then Notebook) */
      out.icons = { n: VRE.icons.names.length, none: VRE.icons.keyOf({ name: 'Zzz', app: 'zzz' }), byApp: VRE.icons.keyOf({ name: 'Anything', app: 'settings' }), drawn: VRE.icons.draw(document.createElement('canvas').getContext('2d'), 'gear', 50, 50, 1, '#fff'), notDrawn: VRE.icons.draw(document.createElement('canvas').getContext('2d'), '', 50, 50, 1, '#fff') };
      out.seen = seen; out.bad = [VRE.setStyle('nonsense'), VRE.styleName];
      w.close(); K.dock.icons[0].target.on.select(); await new Promise((r) => setTimeout(r, 300)); out.tiles = K.home.shown;
      return out;
    });
    const byName = (n) => st.seen.find((x) => x.name === n) || {};
    ok('there are eight styles and Glass is the one to begin with; the Style button in Settings goes through them in turn and back to Glass, each kept on the phone, each drawing every tile and the open window again', st.names === 'glass,paper,neon,colour,plain,studio,water,notebook' && st.first[0] === 'glass' && st.glass.label === 'Style: Glass' && st.seen.map((x) => x.name).join() === 'paper,neon,colour,plain,studio,water,notebook,glass' && st.seen.every((x, i) => x.kept === x.name && x.map !== (i ? st.seen[i - 1].map : st.glass.map) && x.rim !== (i ? st.seen[i - 1].rim : st.glass.rim) && x.sameRim && x.n === st.glass.n && (x.name === 'studio' || x.fit === st.glass.fit)) && st.seen[7].label === 'Style: Glass' && st.bad[0] === 'glass' && st.bad[1] === 'glass', JSON.stringify([st.names, st.first, st.seen.map((x) => [x.name, x.label, x.kept]), st.bad]));
    ok('the styles differ where they should: Paper is a light, solid card; Neon is near black; Colour is in the app\'s own colour; Plain is solid with square-ish corners (ink where the others are cut round); the window\'s ground changes with them', byName('paper').mid[0] > 215 && byName('paper').mid[3] > 235 && byName('neon').mid[0] < 20 && byName('neon').mid[3] > 200 && byName('colour').mid[0] > byName('colour').mid[2] + 30 && byName('plain').mid[3] === 255 && byName('plain').corner > 200 && byName('paper').corner === 0 && st.glass.corner === 0 && byName('plain').win.join() !== st.glass.win.join() && byName('neon').win.join() !== byName('paper').win.join(), JSON.stringify(st.seen.map((x) => [x.name, x.mid, x.corner, x.win])));
    const sd = byName('studio');
    ok('Studio: every tile has a drawing from the one family of line icons (none is left as an emoji), every name is set in the one size (62) and none is shrunk, the long names are shortened (Skeet, Fruit Slicer, Atlas, Measure); an app with no drawing of ours keeps its own sign', sd.icons && sd.icons.every((k) => !!k) && new Set(sd.icons).size >= 10 && sd.fits.every((f) => f === 62) && ['Skeet', 'Fruit Slicer', 'Atlas', 'Measure', 'Surroundings', 'Settings'].every((n) => sd.labels.indexOf(n) >= 0) && st.icons.n === 19 /* (2.88.0: and the HVAC calculator's gauge) */ /* (2.56.0: fifteen tiles and the Home button) CLAUDE-SAIL 2.73.0: 17 -> 18, the boat */ && st.icons.none === '' && st.icons.byApp === 'gear' && st.icons.drawn === true && st.icons.notDrawn === false && byName('glass').icons.every((k) => k === ''), JSON.stringify([sd.icons, sd.fits, sd.labels, st.icons]));
  }
  // depth (2.32.0), the other thing to try: windows nearer than the tiles, the same size to the eye; the tile aimed at comes towards you
  {
    const dp = await pg.evaluate(async () => {
      const K = window.__home, out = {}, ic = K.home.icons[0], dist = (o) => { const v = new THREE.Vector3(); o.getWorldPosition(v); return v.length(); };
      const w = K.APPS.settings(), sp = w.spec.spots.find((x) => x.id === 'set03'), ang = () => 2 * Math.atan((w.w * w.g.scale.x) / 2 / dist(w.g)) * 180 / Math.PI;
      out.off = { label: sp.label(), win: dist(w.g), ang: ang(), lift: K.home.lift }; ic.target.on.hover(true); out.off.tile = dist(ic.mesh); out.off.scale = ic.mesh.scale.x; ic.target.on.hover(false);
      sp.select();
      out.on = { label: sp.label(), win: dist(w.g), ang: ang(), lift: K.home.lift, kept: VRE.store.get('vrHomeDepth', null) }; ic.target.on.hover(true); out.on.tile = dist(ic.mesh); out.on.rim = dist(ic.rim); out.on.scale = ic.mesh.scale.x; ic.target.on.hover(false); out.on.back = dist(ic.mesh);
      sp.select(); out.again = { win: dist(w.g), lift: K.home.lift }; w.close();
      return out;
    });
    ok('depth is off until switched on in Settings: off, a window and the tiles are both 1.5 m away and the tile aimed at only grows by 3%; on, the window is at 1.25 m and fills the same angle, the tile aimed at comes 7 cm nearer with its outline and does not grow, and goes back; switched off, all is as before', dp.off.label === 'Depth: off' && near(dp.off.win, 1.5, 1e-6) && near(dp.off.tile, 1.5, 1e-6) && near(dp.off.scale, 1.03, 1e-9) && dp.on.label === 'Depth: on' && dp.on.kept === true && near(dp.on.win, 1.25, 1e-6) && near(dp.on.ang, dp.off.ang, 1e-6) && near(dp.on.tile, 1.43, 1e-6) && near(dp.on.rim, 1.43, 1e-6) && dp.on.scale === 1 && near(dp.on.back, 1.5, 1e-6) && near(dp.again.win, 1.5, 1e-6) && dp.again.lift === 0, JSON.stringify(dp));
  }
  // the floor's lines of equal distance (2.32.0): a thing to try, behind a button in Settings
  {
    const fl = await pg.evaluate(async () => {
      const K = window.__home, F = K.floor, wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = {};
      const al = (wx, wz) => { const N = F.canvas.width, i = Math.floor((wx / (2 * F.ext) + 0.5) * N), j = Math.floor((wz / (2 * F.ext) + 0.5) * N); return Array.from(F.canvas.getContext('2d').getImageData(i, j, 1, 1).data); };
      out.off0 = [K.FLOOR.on, F.mesh.visible];
      const w = K.APPS.settings(), sp = w.spec.spots.find((x) => x.id === 'set12'); out.label0 = sp.label(); sp.select(); await wait(400);
      out.on1 = [K.FLOOR.on, F.mesh.visible, sp.label(), VRE.store.get('vrHomeFloor', null)];
      F.set(1.2, []); out.rings = { d: F.dist(3, 4), on: al(0, -1.0)[3], between: al(0, -1.25)[3], feet: al(0, -0.2)[3], far: al(0, -3.5)[3], y: F.mesh.position.y, wide: F.mesh.scale.x, ext: F.ext };
      F.set(1.3, [{ x: -2, z: -3 }, { x: 2, z: -3 }, { x: 2, z: 1 }, { x: -2, z: 1 }]);
      out.room = { mid: F.dist(0, -1), nearWall: F.dist(0, -2.8), outside: F.dist(0, -3.5), wall: al(0, -3.0), line: al(0, -2.5)[3], between: al(0, -2.25)[3], out: al(0, -3.3)[3], y: F.mesh.position.y, ext: F.ext, ms: F.ms };
      K.pass.dark(true); await wait(300); out.dark = F.mesh.visible; K.pass.dark(false); await wait(300); out.light = F.mesh.visible;
      sp.select(); await wait(300); out.off2 = [K.FLOOR.on, F.mesh.visible]; w.close(); F.set(K.ROOM.h, K.ROOM.pts);
      return out;
    });
    ok('the floor lines are off until switched on in Settings, and the choice is kept; in the black surrounding they are not drawn; switched off, they go', fl.off0[0] === false && fl.off0[1] === false && fl.label0 === 'Floor lines: off' && fl.on1[0] === true && fl.on1[1] === true && fl.on1[2] === 'Floor lines: on' && fl.on1[3] === true && fl.dark === false && fl.light === true && fl.off2[0] === false && fl.off2[1] === false, JSON.stringify([fl.off0, fl.on1, fl.dark, fl.light, fl.off2]));
    ok('with no room measured the lines are rings round you: the rule gives your own distance (5 m at 3 across and 4 ahead); a line at 1 m, none at 1.25 m or under your feet, fainter far off; the floor lies your eye height below you', near(fl.rings.d, 5, 1e-9) && fl.rings.on > 80 && fl.rings.between < 6 && fl.rings.feet === 0 && fl.rings.far > 3 && fl.rings.far < fl.rings.on / 2 && near(fl.rings.y, -1.2, 1e-9) && near(fl.rings.wide, 2 * fl.rings.ext, 1e-9), JSON.stringify(fl.rings));
    ok('with a room measured (4 m by 4 m) the rule gives the distance to the nearest wall (2 m in the middle, 0.2 m near a wall, minus 0.5 m outside); the wall is drawn in gold, a line half a metre in, none between, nothing outside', near(fl.room.mid, 2, 1e-9) && near(fl.room.nearWall, 0.2, 1e-9) && near(fl.room.outside, -0.5, 1e-9) && fl.room.wall[3] > 200 && fl.room.wall[0] === 255 && fl.room.wall[2] < 160 && fl.room.line > 100 && fl.room.between < 30 && fl.room.out === 0 && near(fl.room.y, -1.3, 1e-9), JSON.stringify(fl.room));
  }
  // ---- Tuning: the numbers that set how the home feels, on sliders in a window of their own (VRE.tune) ----
  {
    const srcNum = (f, re) => +new RegExp(re).exec(fs.readFileSync(path.join(ROOT, f), 'utf8'))[1];
    const consts = { rest: srcNum('v2/src/parts/03-pointer.js', 'DWELL_MS = (\\d+)'), brought: srcNum('v2/src/parts/03-pointer.js', 'APPROACH_DEG = ([\\d.]+)'), hold: srcNum('v2/src/parts/03-pointer.js', 'HOLD_MS = (\\d+)'), move: srcNum('v2/src/parts/03-pointer.js', 'HAND_GAIN = ([\\d.]+)'), reach: srcNum('v2/src/parts/11-paint.js', 'SPAN = o\\.span \\|\\| ([\\d.]+)') };
    const tu = await pg.evaluate(async () => {
      const K = window.__home, T = VRE.tune, out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms));
      const repLine = () => { K.report(); return (document.getElementById('report').textContent.match(/^Tuning:[^\n]*/m) || [''])[0]; };
      const vals = () => T.list().map((d) => d.value).join();
      out.kept0 = localStorage.getItem('vrTune');
      out.defs = T.list().map((d) => [d.key, d.name, d.unit, d.def, d.min, d.max, d.step, d.value, !!d.feel].join('|'));
      out.start = { changed: T.changed().length, line: T.line(), report: repLine(), span: K.paint.span, sheet: +K.paint.onSheet(0.25).toFixed(4) };
      // set: kept within the range, on a step, and remembered
      out.set = [T.set('rest', 840), T.set('rest', 99999), T.set('rest', 0), T.set('brought', 3.1), T.set('reach', 0.62), T.set('hold', 'soon'), T.set('nothing', 5)];
      out.setKept = JSON.stringify(VRE.store.get('vrTune', null)); out.setChanged = T.changed().map((d) => d.key).join();
      out.resetOne = [T.reset('rest'), JSON.stringify(VRE.store.get('vrTune', null))]; T.reset(); out.resetAll = [vals(), JSON.stringify(VRE.store.get('vrTune', null))];
      // what is kept is read with care: only a number inside its range counts
      VRE.store.set('vrTune', { rest: 'soon', hold: 99999, brought: 2, reach: null }); T.load(); out.bad = vals();
      VRE.store.set('vrTune', 'nonsense'); T.load(); out.worse = vals(); T.reset();
      // the pointer asks for each number at the moment it is used. A pointer of its own, a camera, one target, and a
      // made-up clock stepping a sixtieth of a second at a time: nothing here waits on the machine's own time.
      const rig = () => { const cam = new THREE.PerspectiveCamera(60, 1, 0.1, 10), sc = new THREE.Scene(), m = new THREE.Object3D(), got = { pick: null, hold: null }; sc.add(cam); m.position.set(0, 0, -1.5); sc.add(m); sc.updateMatrixWorld(true);
        const p = VRE.pointer({ camera: cam }), R = { now: performance.now() + 60000, got, p };
        p.add({ object: m, hw: 0.1, hh: 0.1, on: { select() { if (got.pick == null) got.pick = R.now; }, hold() { if (got.hold == null) got.hold = R.now; } } }); /* (the target is 3.8 degrees to each side of straight ahead) */
        R.look = (deg) => { cam.rotation.set(0, deg * Math.PI / 180, 0); cam.updateMatrixWorld(true); };
        R.run = (ms, inp) => { for (const end = R.now + ms; R.now < end; R.now += 16) p.update(R.now, inp); };
        return R; };
      const restTakes = () => { const R = rig(); R.look(20); R.run(4000, {}); R.look(0); const t0 = R.now; R.run(3000, {}); return R.got.pick == null ? null : R.got.pick - t0; }; /* (no hand: the ring is brought from 20 degrees off and rested) */
      const broughtBy = (deg) => { const R = rig(); R.look(3.5 + deg); R.run(4000, {}); R.look(3.5); R.run(3000, {}); return R.got.pick != null; }; /* (the ring comes onto the target's edge from deg degrees away, then rests) */
      const holdTakes = () => { const R = rig(); R.look(0); R.run(500, { seen: true }); const t0 = R.now; R.run(3000, { seen: true, pinch: true }); return R.got.hold == null ? null : R.got.hold - t0; };
      out.rest = [restTakes(), (T.set('rest', 600), restTakes()), (T.set('rest', 2000), restTakes()), (T.reset('rest'), restTakes())];
      out.brought = [broughtBy(3), (T.set('brought', 4), broughtBy(3)), (T.set('brought', 1.5), broughtBy(2)), (T.reset('brought'), broughtBy(2))];
      // (2.53.0, the QC review) a slow, careful turn that carries on into the target counts once it has turned far enough in
      // all, not only if it was fast at the moment of crossing; a head swaying about the edge, however long, still does not
      const slowTo = (degPerS, end) => { const R = rig(); let y = 10; R.look(y); R.run(2000, {}); while (y > end) { y = Math.max(end, y - degPerS * 0.016); R.look(y); R.now += 16; R.p.update(R.now, {}); } R.run(3000, {}); return R.got.pick != null; };
      const swayAt = (amp, hz) => { const R = rig(); R.look(3.8 + amp); R.run(2000, {}); for (let i = 0; i < 500; i++) { R.look(3.8 + amp * Math.cos(i * 0.016 * 2 * Math.PI * hz)); R.now += 16; R.p.update(R.now, {}); } return R.got.pick != null; }; /* (about the target's edge, each way by amp degrees, for eight seconds) */
      out.slow = [slowTo(1.5, 1), slowTo(1, 1.5), (T.set('brought', 4), slowTo(1.5, 0)), (T.reset('brought'), swayAt(0.75, 1)), swayAt(1.25, 1), swayAt(1.5, 1), swayAt(2, 1), swayAt(1.5, 0.7)];
      out.hold = [holdTakes(), (T.set('hold', 400), holdTakes()), (T.set('hold', 1500), holdTakes()), (T.reset('hold'), holdTakes())];
      // (2.54.0) dragging by hand: a pinch on a thing that can be moved, then a move of the hand with the head still. The
      // camera's picture is taken as 68 degrees across, 4 by 3 (no view given), so a tenth of it across is 6.8 degrees
      const RAD = Math.PI / 180;
      const handDrag = (path, headAfter) => { const R = rig(), got = { starts: 0, last: null, ends: 0, holds: 0 }; R.p.add({ object: R.p.state.targets[0].object, hw: 0.1, hh: 0.1, pri: 5, on: { dragStart() { got.starts++; }, drag(d) { got.last = d; }, dragEnd() { got.ends++; }, hold() { got.holds++; } } });
        let at = { x: 0.5, y: 0.5 }; R.look(0); R.run(500, { seen: true, at }); R.run(150, { seen: true, pinch: true, at });
        path.forEach((q) => { const a0 = at, n = Math.max(1, Math.round((q[2] || 200) / 16)); for (let k = 1; k <= n; k++) { at = { x: a0.x + ((q[0] - a0.x) * k) / n, y: a0.y + ((q[1] - a0.y) * k) / n }; R.now += 16; R.p.update(R.now, { seen: true, pinch: true, at }); } }); /* (the hand moved there steadily) */
        if (headAfter != null) { R.look(headAfter); R.run(200, { seen: true, pinch: true, at }); }
        R.run(100, { seen: true, at });
        const d = got.last; return { starts: got.starts, ends: got.ends, holds: got.holds, yaw: d ? +(d.dyaw / RAD).toFixed(1) : null, pitch: d ? +(d.dpitch / RAD).toFixed(1) : null }; };
      // (a drag starts once the hand has moved 5 degrees of the camera's view, and goes from there: so a fifth of the picture across, 13.6 degrees, moves the thing (13.6 - 5) x 1.5 = 12.9 degrees)
      out.handDrag = { right: handDrag([[0.7, 0.5, 1000]]), down: handDrag([[0.5, 0.7, 1000]]), shake: handDrag([[0.51, 0.505, 400], [0.495, 0.5, 400], [0.505, 0.495, 400]]), withHead: handDrag([[0.7, 0.5, 1000]], -5), small: handDrag([[0.56, 0.5, 600]]), swap: handDrag([[0.7, 0.5, 1000], [0.95, 0.5, 16]]) };
      T.set('move', 3); out.handDrag.gain3 = handDrag([[0.7, 0.5, 1000]]); T.reset('move');
      // the paint sheet's reach: asked for each time a hand is placed; a span given when a sheet is made comes first
      T.set('reach', 0.5); const own = VRE.paint({ span: 0.6 });
      out.reach = { span: K.paint.span, sheet: [K.paint.onSheet(0.25), K.paint.onSheet(0.5), K.paint.onSheet(0.75)], own: [own.span, own.onSheet(0.2), +own.onSheet(0.5).toFixed(4)] }; T.reset();
      // the window: opened by the Tuning button in Settings
      const ws = K.APPS.settings(), btn = ws.spec.spots.find((s) => s.id === 'set16'); out.btn = btn ? btn.label : ''; btn.select(); await wait(300);
      const w = K.wins.get('tuning'), sl = w.spec.spots.filter((s) => s.slide), panel = w.targets.find((t) => t.kind === 'panel');
      const pickAt = (px, py) => panel.on.select({ x: (px / w.c.width - 0.5) * w.w, y: (0.5 - (py + 84) / w.c.height) * w.h }); /* (a pick at a place on the window, given in its drawing points: the road a pinch or a rest takes) */
      const ink = () => { const d = w.c.getContext('2d').getImageData(40, 84 + 600, w.c.width - 80, 180).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] > 200 && d[i + 1] > 200) n++; return n; }; /* (how much lettering is drawn under the sliders) */
      { /* (2.54.0) every line of advice, wrapped as the window wraps it at the home's size (60), ends above Back to normal */
        const cx = w.c.getContext('2d'), btn = w.spec.spots.find((q) => q.id === 'tune-normal'), W = w.c.width; cx.font = VRE.type ? VRE.type.font(500, 60) : '500 60px sans-serif';
        out.adviceEnds = Math.max(...T.list().map((d) => { let n = 1, line = ''; (d.feel + ' Normal: ' + d.def + (d.unit ? ' ' + d.unit : '') + '.').split(' ').forEach((wd) => { if (line && cx.measureText(line + ' ' + wd).width > W - 80) { n++; line = wd; } else line = line ? line + ' ' + wd : wd; }); return Math.round(630 + n * 60 * 1.22); }));
        out.buttonAt = btn.y; }
      out.win = { title: w.title, n: sl.length, labels: sl.map((s) => s.label()).join(' | '), at: sl.map((s) => +s.value().toFixed(3)).join(), others: w.spec.spots.filter((s) => !s.slide).map((s) => (typeof s.label === 'function' ? s.label() : s.label)).join(), /* (2.79.0: Pinch learns, a switch beside Back to normal) */ inside: w.spec.spots.every((s) => s.y + s.h + 84 <= w.c.height && s.x + s.w <= w.c.width && s.y - 60 >= 0), last: K.TUNING.last, both: K.wins.list.map((q) => q.id).join() };
      const ink0 = ink(), rest = sl[0], reach = sl.find((s) => s.key === 'reach');
      pickAt(rest.x + 6 + ((800 - 600) / 1400) * (rest.w - 12), rest.y + rest.h / 2);
      out.moved = { v: T.get('rest'), label: rest.label(), at: +rest.value().toFixed(3), last: K.TUNING.last, kept: JSON.stringify(VRE.store.get('vrTune', null)), inkChanged: ink() !== ink0, takes: restTakes() };
      pickAt(reach.x + 6 + 0.2 * (reach.w - 12), reach.y + reach.h / 2);
      out.moved2 = { v: T.get('reach'), label: reach.label(), last: K.TUNING.last, report: repLine() };
      const back = w.spec.spots.find((s) => s.id === 'tune-normal'); pickAt(back.x + back.w / 2, back.y + back.h / 2);
      out.normal = { vals: vals(), label: rest.label(), kept: JSON.stringify(VRE.store.get('vrTune', null)), report: repLine(), last: K.TUNING.last };
      // closing it gives the tiles back
      K.home.show(false); K.dock.show(true); /* (as when Settings is opened from its tile: the tiles step aside) */ ws.close(); await wait(100);
      out.open = { wins: K.wins.list.map((q) => q.id).join(), tiles: K.home.shown }; w.close(); await wait(200);
      out.closed = { wins: K.wins.list.length, tiles: K.home.shown };
      T.reset(); localStorage.removeItem('vrTune'); T.load(); out.end = [vals(), localStorage.getItem('vrTune')]; /* (all as it was found: the checks after this one depend on the normal values) */
      return out;
    });
    const within = (got, want) => got != null && got >= want && got < want + 32; /* (the made-up clock steps 16 ms) */
    ok('Tuning holds five numbers, each with a name, a range and a step, and each begins at the value written in the part that uses it (rest 1000 ms, brought 2.5 degrees, hold 800 ms, hand move 1.5 times, paint reach 0.85): with nothing kept nothing is changed, and the report says so', tu.kept0 === null && tu.defs.join(';') === 'rest|Rest to pick|ms|' + consts.rest + '|600|2000|100|' + consts.rest + '|true;brought|Brought, not swayed|degrees|' + consts.brought + '|1.5|4|0.25|' + consts.brought + '|true;hold|Hold to carry|ms|' + consts.hold + '|400|1500|100|' + consts.hold + '|true;move|Hand move|times|' + consts.move + '|0.5|3|0.25|' + consts.move + '|true;reach|Paint reach||' + consts.reach + '|0.5|1|0.05|' + consts.reach + '|true' && consts.rest === 1000 && consts.brought === 2.5 && consts.hold === 800 && consts.move === 1.5 && consts.reach === 0.85 && tu.start.changed === 0 && tu.start.line === 'Tuning: nothing changed' && tu.start.report === 'Tuning: nothing changed' && tu.start.span === 0.85 && tu.start.sheet === 0.2059, JSON.stringify([tu.kept0, tu.defs, consts, tu.start]));
    ok('a number set is kept within its range and on its step, and remembered on the phone under one name (only what differs from normal); what is not a number changes nothing; one can be put back, or all', tu.set.join() === '800,2000,600,3,0.6,800,' && tu.setKept === '{"rest":600,"brought":3,"reach":0.6}' && tu.setChanged === 'rest,brought,reach' && tu.resetOne[0] === 1000 && tu.resetOne[1] === '{"brought":3,"reach":0.6}' && tu.resetAll[0] === '1000,2.5,800,1.5,0.85' && tu.resetAll[1] === '{}', JSON.stringify([tu.set, tu.setKept, tu.setChanged, tu.resetOne, tu.resetAll]));
    ok('what was kept is read with care: words, nothing, and a number outside its range are passed over for the normal value, a good number beside them is used; a kept thing that is not a list of numbers at all is passed over whole', tu.bad === '1000,2,800,1.5,0.85' && tu.worse === '1000,2.5,800,1.5,0.85', JSON.stringify([tu.bad, tu.worse]));
    ok('the pointer asks for Rest to pick at the moment of use: with no hand, a ring brought to a thing picks it after a second as before, after 0.6 s when set to 600, after 2 s when set to 2000, and after a second again when put back', within(tu.rest[0], 1000) && within(tu.rest[1], 600) && within(tu.rest[2], 2000) && within(tu.rest[3], 1000), JSON.stringify(tu.rest));
    ok('a slow, careful turn that carries on onto a target is counted once it has turned far enough in all (a degree and a half a second, or one, stopping inside its edge; with Brought at 4 too); a head swaying across the edge for eight seconds, three quarters of a degree to two degrees each way, still opens nothing', tu.slow.join() === 'true,true,true,false,false,false,false,false', JSON.stringify(tu.slow));
    ok('and for Brought, not swayed: a ring that came 3 degrees is picked by resting as before, and is not when the number is 4; one that came 2 degrees is picked when the number is 1.5, and not when it is put back', tu.brought.join() === 'true,false,true,false', JSON.stringify(tu.brought));
    ok('and for Hold to carry: a pinch held still becomes a hold after 0.8 s as before, after 0.4 s when set to 400, after 1.5 s when set to 1500, and after 0.8 s again when put back', within(tu.hold[0], 800) && within(tu.hold[1], 400) && within(tu.hold[2], 1500) && within(tu.hold[3], 800), JSON.stringify(tu.hold));
    ok('dragging by hand: pinch a thing that can be moved and move the hand with the head still, and once the hand has gone 5 degrees of the camera\'s view it is dragged from there, without a jump: a fifth of the picture to the right moves it about 12.9 degrees right, a fifth down about 7.8 down; with Hand move at 3, twice as far (the drag starts a little after the 5 degrees, as the place of the hand is eased, so these are within a degree); a hand that only trembles, or moves less than 5 degrees, starts no drag (and the hold still comes); head and hand together add; a sighting that leaps (the finder took the other hand) moves nothing', (() => { const h = tu.handDrag, n = (a, b) => a != null && Math.abs(a - b) <= 1; return h.right.starts === 1 && h.right.ends === 1 && n(h.right.yaw, 12.9) && n(h.right.pitch, 0) && h.down.starts === 1 && n(h.down.pitch, -7.8) && n(h.down.yaw, 0) && Math.abs(h.gain3.yaw - 2 * h.right.yaw) <= 0.4 && h.shake.starts === 0 && h.shake.holds === 1 && h.small.starts === 0 && h.withHead.starts === 1 && n(h.withHead.yaw, 17.9) && h.swap.starts === 1 && n(h.swap.yaw, h.right.yaw); })(), JSON.stringify(tu.handDrag));
    ok('and the paint sheet for Paint reach: set to 0.5, the middle half of the camera\'s picture is the whole sheet; a sheet made with a span of its own keeps that span whatever the number is', tu.reach.span === 0.5 && tu.reach.sheet.join() === '0,0.5,1' && tu.reach.own.join() === '0.6,0,0.5', JSON.stringify(tu.reach));
    ok('the Tuning button in Settings opens a window beside it with a slider for each of the five numbers, each named with its value and unit and its knob where the value is, and a Back to normal button; all of it inside the window, and every line of advice, at the size the home uses, ends above the button', tu.btn === 'Tuning' && tu.win.title === 'Tuning' && tu.win.n === 5 && tu.win.labels === 'Rest to pick: 1000 ms | Brought, not swayed: 2.5 degrees | Hold to carry: 800 ms | Hand move: 1.5 times | Paint reach: 0.85' && tu.win.at === '0.286,0.4,0.364,0.4,0.7' && tu.win.others === 'Quick pinch: off,Back to normal,Rest adds up: off,Pinch learns: off' && tu.win.inside && tu.adviceEnds <= tu.buttonAt - 10 && tu.win.last === '' && tu.win.both === 'settings,tuning', JSON.stringify([tu.btn, tu.win, tu.adviceEnds, tu.buttonAt]));
    ok('a pick on a slider sets its number at once: Rest to pick at 800 ms is on its label, kept on the phone, felt by the pointer, and the words beneath change to say what lower and higher feel like; Back to normal puts them all back', tu.moved.v === 800 && tu.moved.label === 'Rest to pick: 800 ms' && tu.moved.at === 0.143 && tu.moved.last === 'rest' && tu.moved.kept === '{"rest":800}' && tu.moved.inkChanged && within(tu.moved.takes, 800) && tu.moved2.v === 0.6 && tu.moved2.label === 'Paint reach: 0.6' && tu.moved2.last === 'reach' && tu.normal.vals === '1000,2.5,800,1.5,0.85' && tu.normal.label === 'Rest to pick: 1000 ms' && tu.normal.kept === '{}' && tu.normal.last === '', JSON.stringify([tu.moved, tu.moved2, tu.normal]));
    ok('the report says what was settled on: each number that was moved with its normal value beside it, and "nothing changed" once they are put back', tu.moved2.report === 'Tuning: Rest to pick 800 ms (normal 1000); Paint reach 0.6 (normal 0.85)' && tu.normal.report === 'Tuning: nothing changed', JSON.stringify([tu.moved2.report, tu.normal.report]));
    ok('the Tuning window stays when Settings is closed, and closing it gives the tiles back; all is left as it was found', tu.open.wins === 'tuning' && tu.open.tiles === false && tu.closed.wins === 0 && tu.closed.tiles === true && tu.end[0] === '1000,2.5,800,1.5,0.85' && tu.end[1] === null, JSON.stringify([tu.open, tu.closed, tu.end]));
  }
  ok('see-through starts as the room dimmed: the camera picture is shown darker, the sky is not', h0.live && h0.plane && !h0.sky && near(h0.v, 0.5, 1e-9) && h0.bright < 0.5 && h0.bright > 0.2, JSON.stringify({ v: h0.v, bright: +h0.bright.toFixed(2) }));
  // ---- two hands at home: both are found, one is followed, and it stays the same one ----
  {
    await pg.evaluate(() => { window.__fake.two = true; window.__fake.swap = false; }); await pg.waitForTimeout(700);
    const a = await pg.evaluate(() => { const h = window.__home.sh.hand; return [h.count, h.seen, +h.at.x.toFixed(2)]; });
    await pg.evaluate(() => (window.__fake.swap = true)); await pg.waitForTimeout(700);
    const b = await pg.evaluate(() => { const h = window.__home.sh.hand; return [h.count, h.seen, +h.at.x.toFixed(2)]; });
    await pg.evaluate(() => { window.__fake.two = false; window.__fake.swap = false; }); await pg.waitForTimeout(500);
    ok('two hands in view: both are found, the ring follows one, and it is the same one when the finder lists them the other way round', a[0] === 2 && b[0] === 2 && a[1] && b[1] && Math.abs(a[2] - b[2]) < 0.06, JSON.stringify([a, b]));
  }
  // ---- hand control at home, switched off and on by its tile ----
  {
    const looks = () => pg.evaluate(() => window.__home.sh.hand.looks);
    // (hand control, dev view and the front camera are under the Settings tile now: the tile opens a window, and the switch is a button on it)
    await lookAt(pg, '__home', "K.home.icons.find((i) => i.app.app === 'settings').mesh"); await pinch(pg, true); await pinch(pg, false); await pg.waitForTimeout(400);
    const setWin = await pg.evaluate(() => { const w = window.__home.wins.get('settings'); return w ? w.spec.spots.map((s) => (typeof s.label === 'function' ? s.label() : s.label)).join(' | ') : ''; });
    ok('the Settings tile opens a window holding what were tiles of their own: hand control, dev view, the camera, Status and About; the things to try, floor lines, gestures and depth, all off; and the Tuning button, and Rest to pick and Show my hand, on; Lead the search, off', setWin === 'Hands: on | Dev view: off | Camera: back | Status | About | Floor lines: off | Gestures: off | Style: Glass | Finger brush: off | Two hands: off | Depth: off | Layout: Rows | Tuning | Rest to pick: on | Show my hand: on | Try-out | Lead the search: off | Self-test | Camera picture: 720p', setWin);
    await lookAt(pg, '__home', "K.wins.get('settings').panel", (30 + 227) / 1000 - 0.5, 0.70 - (84 + 80 + 48) / 1000); /* (1.40 high since the Camera picture button (2.99.8), 1.29 since Lead the search (2.90.0), 1.18 before; the window was 1.07 high since the Tuning button's row: its top is 0.535 above its middle; the Hands switch is the first under the first heading) */ await pinch(pg, true); await pinch(pg, false); await pg.waitForTimeout(300);
    const a0 = await looks(); await pg.waitForTimeout(900); const a1 = await looks();
    const off = await pg.evaluate(() => { const sh = window.__home.sh; return [sh.handControl(), sh.hand.seen, VRE.store.get('vrHomeHands', true), !!(sh.hands && sh.hands.lm)]; });
    ok('the Hands button in Settings switches hand control off at home: the hand is no longer looked for, the finder stays loaded for the games, and the choice is kept', off[0] === false && off[1] === false && off[2] === false && off[3] === true && a1 === a0, off.join() + ' ' + (a1 - a0));
    await pg.mouse.click(300, 150); await pg.waitForTimeout(600); // the button still picks: the ring is on the Hands button, so this switches it back on
    const b0 = await looks(); await pg.waitForTimeout(900); const b1 = await looks();
    const on = await pg.evaluate(() => [window.__home.sh.handControl(), VRE.store.get('vrHomeHands', true)]);
    ok('with hands off the viewer\'s button still picks; picking the button again switches hand control back on', on[0] === true && on[1] === true && b1 > b0 + 5, on.join() + ' ' + (b1 - b0));
    await pg.waitForFunction(() => window.__home.sh.hand.seen, null, { timeout: 5000 });
    await pg.evaluate(() => { const w = window.__home.wins.get('settings'); if (w) w.close(); }); await pg.waitForFunction(() => window.__home.home.shown, null, { timeout: 5000 }); await pg.waitForTimeout(200); // (closed by its own dot, so the tiles come back)
  }
  // ---- moving the tiles about ----
  {
    const order0 = await pg.evaluate(() => window.__home.home.order());
    const A = order0[0], B = order0[2]; // the first tile, and the third of its own group (tiles are moved about within their group)
    await lookAt(pg, '__home', `K.home.icons.find((i) => i.app.name === '${A}').mesh`); await pinch(pg, true);
    await lookAt(pg, '__home', `K.home.icons.find((i) => i.app.name === '${B}').mesh`); await pg.waitForTimeout(250);
    const carried = await pg.evaluate((A) => { const K = window.__home, ic = K.home.icons.find((i) => i.app.name === A), f = new THREE.Vector3(0, 0, -1).applyQuaternion(K.sh.camera.quaternion), p = ic.holder.position.clone().normalize(); return [f.angleTo(p) * 57.29578, K.wins.list.length]; }, A);
    await pinch(pg, false); await pg.waitForTimeout(300);
    const order1 = await pg.evaluate(() => ({ order: window.__home.home.order(), saved: VRE.store.get('vrHomeOrder', []), wins: window.__home.wins.list.length, moves: window.__home.home.moves }));
    ok('pinch a tile and turn the head: the tile is carried along under the ring, and nothing opens', carried[0] < 3 && carried[1] === 0 && order1.wins === 0, carried.map((v) => +v.toFixed(1)).join());
    ok('let go over another tile and the two swap places; the new order is kept', order1.order[0] === B && order1.order[2] === A && order1.saved[0] === B && order1.saved[2] === A && order1.moves === 1, order1.order.join(' | '));
    await lookAt(pg, '__home', `K.home.icons.find((i) => i.app.name === '${A}').mesh`); await pinch(pg, true);
    await lookAt(pg, '__home', `K.home.icons.find((i) => i.app.name === '${B}').mesh`); await pg.waitForTimeout(250); await pinch(pg, false); await pg.waitForTimeout(300);
    const order2 = await pg.evaluate(() => window.__home.home.order());
    ok('carried back, they are as they were (so the checks below find the tiles where they expect)', order2.join() === order0.join(), order2.join(' | '));
  }
  // the scene (2.45.0): the still Sky, or Waves (VRE.backdrop) in one of three palettes, chosen in the Surroundings window
  {
    const sc = await pg.evaluate(async () => {
      const K = window.__home, S = K.SCENE, sky = K.pass.sky, out = {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)), v0 = K.pass.value;
      const frames = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r))));
      const still = sky.material;
      out.names = VRE.backdrop.names.join(); out.first = [S.now, S.label(), still.type, !!still.map, VRE.store.get('vrHomeBackdrop', '(nothing kept)')];
      const w = K.APPS.surroundings(), sp = w.spec.spots.find((x) => x.id === 'scene');
      out.fit = w.spec.spots.every((s) => s.x >= 0 && s.y >= 0 && s.x + s.w <= w.c.width && s.y + s.h <= w.c.height - 84) && !w.spec.spots.some((a) => w.spec.spots.some((b) => a !== b && a.x < b.x + b.w && b.x < a.x + a.w && a.y - (a.slide ? 70 : 0) < b.y + b.h && b.y - (b.slide ? 70 : 0) < a.y + a.h)); /* (inside the canvas, and none over another; a slider's label sits 70 above it) */
      K.pass.dark(false); K.pass.set(1); await wait(400);
      out.untouched = [S.ticks, sky.material === still, sky.visible]; /* (Sky chosen and in full view: nothing of Waves has run) */
      const look = () => ({ now: S.now, label: sp.label(), type: sky.material.type, pal: sky.material.userData.backdrop || '', kept: VRE.store.get('vrHomeBackdrop', ''), op: sky.material.opacity, same: sky.material === still, v: K.pass.value });
      out.steps = []; for (let k = 0; k < 6; k++) { sp.select(); out.steps.push(look()); } /* (six scenes since 2.71.0: the Notebook drawing) */
      // the first Waves palette, the dial at "a sky": its time follows the clock
      sp.select(); await frames(); const m = sky.material, u = m.uniforms;
      const a = [u.uTime.value, performance.now(), S.ticks]; await wait(1000); await frames(); const b = [u.uTime.value, performance.now(), S.ticks];
      out.clock = [b[0] - a[0], (b[1] - a[1]) / 1000, b[2] - a[2], 'uTime' in u];
      K.pass.set(0.75); await frames(); out.fade = [m.opacity, u.uOpacity.value]; /* (the dial fades it in over the room) */
      // a picture of it, drawn by the page's own renderer into a small sheet: looking behind and up, where no tile is
      const shot = () => { const R = K.sh.renderer, rt = new THREE.WebGLRenderTarget(48, 32), cam = new THREE.PerspectiveCamera(70, 1.5, 0.1, 200), buf = new Uint8Array(48 * 32 * 4); cam.rotation.set(0.35, Math.PI, 0, 'YXZ'); cam.updateMatrixWorld(true); R.setRenderTarget(rt); R.clear(); R.render(K.sh.scene, cam); R.readRenderTargetPixels(rt, 0, 0, 48, 32, buf); R.setRenderTarget(null); rt.dispose(); let sum = [0, 0, 0], lo = 255, hi = 0; for (let i = 0; i < buf.length; i += 4) { sum[0] += buf[i]; sum[1] += buf[i + 1]; sum[2] += buf[i + 2]; const l = buf[i] + buf[i + 1] + buf[i + 2]; lo = Math.min(lo, l); hi = Math.max(hi, l); } return { mean: sum.map((s) => +(s / (48 * 32)).toFixed(1)), lo, hi }; };
      K.pass.set(1); await frames(); out.pic1 = shot(); out.pal1 = S.now;
      // the dial at "your room": not drawn, and its time stands still
      K.pass.set(0); await frames(); const c = [u.uTime.value, S.ticks]; await wait(400); out.room = [sky.visible, u.uTime.value - c[0], S.ticks - c[1], sky.material === m];
      // the black surrounding: the same
      K.pass.set(1); K.pass.dark(true); await frames(); const d = [u.uTime.value, S.ticks]; await wait(400); out.black = [sky.visible, u.uTime.value - d[0], S.ticks - d[1]]; K.pass.dark(false);
      out.picBlack = (() => { K.pass.dark(true); const p = shot(); K.pass.dark(false); return p; })();
      // the second palette: a different picture
      sp.select(); await frames(); await wait(100); out.pic2 = shot(); out.pal2 = S.now;
      // the time by the clock alone: the same at any number of pictures a second, and unbroken when it comes round
      const f = VRE.backdrop.make('ember'); out.time = [VRE.backdrop.update(f, 1000), VRE.backdrop.update(f, 61000), VRE.backdrop.update(f, 1000 + VRE.backdrop.PERIOD * 1000), f.uniforms.uTime.value, f.transparent, f.side === THREE.BackSide, /texture2D|discard|for\s*\(/.test(f.fragmentShader), (f.fragmentShader.match(/\b(sin|cos)\(/g) || []).length, VRE.backdrop.make('nonsense').userData.backdrop, VRE.backdrop.label('heather')]; f.dispose();
      K.report(); out.report = (document.getElementById('report').textContent.match(/^Scene:[^\n]*/m) || [''])[0];
      // the hangar (2.48.0): a hall that stays put, a scene of another kind in the same list
      while (S.now !== 'hangar') sp.select(); await frames(); await wait(100);
      { const hm = sky.material, H = VRE.hangar, t0 = S.ticks; await wait(300); const picH = shot(); K.report();
        const front = (() => { const R = K.sh.renderer, rt = new THREE.WebGLRenderTarget(64, 32), cam = new THREE.PerspectiveCamera(70, 2, 0.1, 200), buf = new Uint8Array(64 * 32 * 4); cam.rotation.set(-0.5, Math.PI, 0, 'YXZ'); cam.updateMatrixWorld(true); R.setRenderTarget(rt); R.clear(); R.render(K.sh.scene, cam); R.readRenderTargetPixels(rt, 0, 0, 64, 32, buf); R.setRenderTarget(null); rt.dispose(); let lo = 255, hi = 0; for (let i = 0; i < buf.length; i += 4) { lo = Math.min(lo, buf[i]); hi = Math.max(hi, buf[i]); } return [lo, hi]; })();
        out.hall = { label: sp.label(), kept: VRE.store.get('vrHomeBackdrop', ''), type: hm.type, pal: hm.userData.backdrop, ticking: S.ticks > t0, pic: picH, floor: front, report: (document.getElementById('report').textContent.match(/^Scene:[^\n]*/m) || [''])[0],
          glow: [H.update(hm, 0), H.update(hm, 8000), H.update(hm, 24000)], op: hm.uniforms.uOpacity.value === hm.opacity, cheap: !/texture2D|discard|for\s*\(|\b(sin|cos)\(/.test(hm.fragmentShader), names: H.names.join(), lab: H.label('hangar') + '|' + H.label('x') };
        K.pass.set(0); await frames(); const t1 = S.ticks; await wait(300); out.hall.room = [sky.visible, S.ticks - t1]; K.pass.set(1); }
      // back to Sky, and everything as it was
      while (S.now !== 'sky') sp.select(); out.back = [sky.material === still, VRE.store.get('vrHomeBackdrop', ''), still.opacity];
      K.report(); out.report0 = (document.getElementById('report').textContent.match(/^Scene:[^\n]*/m) || [''])[0];
      K.pass.set(v0); w.close(); K.dock.icons[0].target.on.select(); await wait(300);
      return out;
    });
    const J = JSON.stringify;
    ok('scene: Sky is what the home starts with, nothing is kept until a choice is made, and with Sky in full view nothing of Waves runs', sc.names === 'tide,heather,ember' && sc.first.join() === 'sky,Scene: Sky,MeshBasicMaterial,true,(nothing kept)' && sc.untouched.join() === '0,true,true', J([sc.names, sc.first, sc.untouched]));
    ok('the Scene button steps Sky, Waves in Tide, Heather and Ember, the Hangar, the Notebook drawing, and back to Sky; each choice is kept on the phone; the dial is left where it was', sc.steps.map((s) => s.now + '/' + s.label + '/' + s.kept).join() === 'tide/Scene: Waves, Tide/tide,heather/Scene: Waves, Heather/heather,ember/Scene: Waves, Ember/ember,hangar/Scene: Hangar/hangar,notebook/Scene: Notebook/notebook,sky/Scene: Sky/sky' && sc.steps.every((s) => s.v === 1 && s.op === 1) && sc.steps[5].same && sc.back.join() === 'true,sky,1', J(sc.steps) + J(sc.back));
    ok('with Waves chosen the sphere is drawn by the shader, in the palette named', sc.steps.slice(0, 5).every((s) => s.type === 'ShaderMaterial' && s.pal === s.now && !s.same) && sc.steps[5].type === 'MeshBasicMaterial', J(sc.steps.map((s) => s.type + ' ' + s.pal)));
    ok('the Surroundings window holds its five old parts and the Scene button inside its sheet, none over another', sc.fit === true, String(sc.fit));
    ok('in view, the time of Waves follows the clock (as many seconds on as the clock says), and the dial fades it in over the room', sc.clock[3] && sc.clock[2] >= 2 && sc.clock[1] > 0.9 && Math.abs(sc.clock[0] - sc.clock[1]) < 0.25 && sc.fade[0] === 0.5 && sc.fade[1] === 0.5, J([sc.clock, sc.fade]));
    ok('with the dial at "your room" Waves is not drawn and its time stands still', sc.room[0] === false && sc.room[1] === 0 && sc.room[2] === 0 && sc.room[3] === true, J(sc.room));
    ok('in the black surrounding Waves is not drawn and its time stands still', sc.black[0] === false && sc.black[1] === 0 && sc.black[2] === 0 && sc.picBlack.hi === 0, J([sc.black, sc.picBlack]));
    ok('the picture: Waves is not black and not one flat colour, and two palettes give different pictures (Tide more blue than red, Heather more red than green)', sc.pal1 === 'tide' && sc.pal2 === 'heather' && sc.pic1.lo > 0 && sc.pic1.hi - sc.pic1.lo > 30 && sc.pic2.hi - sc.pic2.lo > 30 && sc.pic1.mean[2] > sc.pic1.mean[0] + 5 && sc.pic2.mean[0] > sc.pic2.mean[1] + 5, J([sc.pic1, sc.pic2]));
    ok('the time comes from the clock alone (1 s is 1, a minute later 61), comes round unbroken after its period, and the picture costs four sines and no lookups, loops or discards', near(sc.time[0], 1, 1e-9) && near(sc.time[1], 61, 1e-9) && near(sc.time[2], 1, 1e-6) && near(sc.time[3], 1, 1e-6) && sc.time[4] === true && sc.time[5] === true && sc.time[6] === false && sc.time[7] > 0 && sc.time[7] <= 6 && sc.time[8] === 'tide' && sc.time[9] === 'Heather', J(sc.time));
    ok('the Hangar is a scene of its own kind in the same list: a hall drawn by the shader, kept as the choice, named in the report; its picture is not black and not flat, warmer than it is blue (the work lights), with the lit floor much brighter in places than in others', sc.hall.label === 'Scene: Hangar' && sc.hall.kept === 'hangar' && sc.hall.type === 'ShaderMaterial' && sc.hall.pal === 'hangar' && sc.hall.names === 'hangar' && sc.hall.lab === 'Hangar|' && sc.hall.pic.lo > 0 && sc.hall.pic.hi - sc.hall.pic.lo > 30 && sc.hall.pic.mean[0] > sc.hall.pic.mean[2] && sc.hall.floor[1] - sc.hall.floor[0] > 12 && /^Scene: Hangar \(a hall that stays put/.test(sc.hall.report), J(sc.hall));
    ok('the hall does not move: only its lights breathe, two parts in a hundred over 32 seconds; it takes the dial\'s fade; it costs no lookups, loops, sines or discards; and with the dial at "your room" it is not drawn or worked out', sc.hall.ticking && near(sc.hall.glow[0], 1, 1e-9) && near(sc.hall.glow[1], 1.02, 1e-9) && near(sc.hall.glow[2], 0.98, 1e-9) && sc.hall.op && sc.hall.cheap && sc.hall.room[0] === false && sc.hall.room[1] === 0, J([sc.hall.glow, sc.hall.room, sc.hall.cheap]));
    ok('the report says which scene is chosen', /^Scene: Waves, Heather \(moving; its time was set \d+ times this visit\)$/.test(sc.report) && sc.report0 === 'Scene: Sky (the still picture)', sc.report + ' | ' + sc.report0);
  }
  await lookAt(pg, '__home', "K.home.icons.find((i) => i.app.app === 'surroundings').mesh"); await pinch(pg, true); await pinch(pg, false);
  let h1 = await H();
  const aside = await pg.evaluate(() => [window.__home.home.shown, window.__home.dock.shown]);
  ok('picking a window icon opens its window, and the icons step aside for it', h1.wins === 'surroundings' && aside[0] === false && aside[1] === true, h1.wins + ' ' + aside.join());
  await lookAt(pg, '__home', "K.wins.get('surroundings').panel", (450 + 97) / 1000 - 0.45, 0.31 /* (0.25 until 2.45.0: the window is 0.62 tall now) */ - (84 + 80 + 45) / 1000); await pinch(pg, true); await pinch(pg, false);
  let h2 = await H();
  ok('"Sky" swaps the room for the scene: the camera picture is hidden, the sky fully shown', near(h2.v, 1, 1e-9) && !h2.plane && h2.sky && near(h2.skyOp, 1, 1e-9), JSON.stringify(h2));
  await lookAt(pg, '__home', "K.wins.get('surroundings').panel", (40 + 125) / 1000 - 0.45, 0.31 - (84 + 80 + 45) / 1000); await pinch(pg, true); await pinch(pg, false);
  let h3 = await H();
  ok('"My room" shows the camera picture at full brightness', near(h3.v, 0, 1e-9) && h3.plane && !h3.sky && near(h3.bright, 1, 1e-9), JSON.stringify({ v: h3.v, bright: h3.bright }));
  const sent0 = await pg.evaluate(() => [window.__home.pass.state.sent || 0, performance.now()]); await pg.waitForTimeout(1500);
  const sent1 = await pg.evaluate(() => [window.__home.pass.state.sent || 0, performance.now()]);
  const perSec = (sent1[0] - sent0[0]) / ((sent1[1] - sent0[1]) / 1000);
  ok('the room\'s picture is sent to the graphics chip at most 30 times a second, and is still being sent', perSec > 3 && perSec <= 31, perSec.toFixed(1));
  const paced = await pg.evaluate(() => { const sh = window.__home.sh, before = sh.perf.pr; let t = performance.now(); for (let i = 0; i < 400; i++) { t += 40; sh.pace(t, 40); } return [before, sh.perf.pr]; });
  ok('with see-through on, slow pictures still lower the sharpness, but never under the floor that keeps words readable', paced[1] <= paced[0] && paced[1] >= Math.min(2.5, paced[0]), paced.join(' -> '));
  await pg.screenshot({ path: path.join(OUT, 'v2-home-window.png') });
  await lookAt(pg, '__home', 'K.dock.icons[0].mesh'); await pinch(pg, true); await pinch(pg, false);
  const back = await pg.evaluate(() => [window.__home.wins.list.length, window.__home.home.shown, window.__home.dock.shown]);
  ok('the Home icon closes the windows and brings the icons back', back[0] === 0 && back[1] === true && back[2] === false, back.join());
  await pg.screenshot({ path: path.join(OUT, 'v2-home.png') });
  const type = await pg.evaluate(() => { const K = window.__home, seen = []; const x = document.createElement('canvas').getContext('2d'); const real = x.constructor.prototype.fillText; x.constructor.prototype.fillText = function (s) { const m = /(\d+)px/.exec(this.font); if (m && String(s).trim().length > 2) seen.push(+m[1]); return real.apply(this, arguments); };
    const w = K.APPS.status(); w.redraw(); const a = K.APPS.about(); a.redraw(); x.constructor.prototype.fillText = real;
    const px = Math.min(...seen), deg = VRE.angle(px / 1000, 1.5); K.wins.closeAll(); return [px, +deg.toFixed(2), VRE.TEXT_DEG]; });
  ok('words in a window are over two degrees tall (60 pixels is 2.3 degrees at this distance)', type[0] >= 54 && type[1] >= 2.0, type.join(' '));
  const sharpness = await pg.evaluate(() => { const sh = window.__home.sh; return [sh.perf.min, sh.perf.max, window.devicePixelRatio]; });
  ok('the home screen is drawn at the screen\'s full sharpness (up to 3) and never under 2.5, or the screen\'s own if that is less', sharpness[1] === Math.min(3, sharpness[2]) && sharpness[0] === Math.min(2.5, sharpness[1]), sharpness.join(' '));
  ok('home: no errors on the page', pg.errors.length === 0, pg.errors.join(' | '));
  await lookAt(pg, '__home', "K.home.icons.find((i) => i.app.name === 'Skeet VR').mesh"); await pinch(pg, true); await pinch(pg, false);
  await pg.waitForTimeout(500);
  const card = await pg.evaluate(() => [window.__home.wins.list.map((w) => w.id).join(), window.__home.home.shown, location.pathname]);
  ok('picking a game\'s tile opens its card first; nothing is left yet', card[0] === 'card' && card[1] === false && /home\.html$/.test(card[2]) && asked.length === 0, card.join(' '));
  await lookAt(pg, '__home', "K.wins.get('card').panel", (520 + 210) / 1000 - 0.5, 0.28 - (84 + 330 + 55) / 1000); await pinch(pg, true); await pinch(pg, false);
  await pg.waitForTimeout(400);
  const notNow = await pg.evaluate(() => [window.__home.wins.list.length, window.__home.home.shown]);
  ok('"Not now" closes the card and the tiles come back', notNow[0] === 0 && notNow[1] === true && asked.length === 0, notNow.join());
  await lookAt(pg, '__home', "K.home.icons.find((i) => i.app.name === 'Skeet VR').mesh"); await pinch(pg, true); await pinch(pg, false);
  await lookAt(pg, '__home', "K.wins.get('card').panel", (60 + 210) / 1000 - 0.5, 0.28 - (84 + 330 + 55) / 1000); await pinch(pg, true); await pinch(pg, false);
  await pg.waitForTimeout(1200);
  ok('"Open" asks for the game\'s page, saying it came from home', asked.some((u) => /Skeet-Game\/\?from=home$/.test(u)), asked.join(' '));
  // ---- a game run inside the home screen: one page, one camera, nothing asked twice ----
  {
    await pg.evaluate(() => { if (window.VRE_HOST) window.VRE_HOST.back(); }); // (the stand-in opened by the check above is sent away first)
    await pg.evaluate(() => { window.__fake.on = true; window.__home.sh.dev.set(true); }); await pg.waitForTimeout(900);
    const dv = await pg.evaluate(() => { const b = document.getElementById('vreDevBox'), p = b.querySelectorAll('.vreDev'); return { shown: !b.hidden, panels: p.length, text: p[0] ? p[0].querySelector('pre').textContent : '', z: getComputedStyle(b).zIndex, fig: window.__home.sh.dev.figures() }; });
    ok('dev view: a panel in each eye shows the hand seen, how often it is looked for and found, and by whom', dv.shown && dv.panels === 2 && /HAND SEEN \(home looking\)/.test(dv.text) && /looks\/s, found \d+%/.test(dv.text) && dv.fig.perSec > 5 && dv.fig.foundPct > 80, JSON.stringify(dv.text));
    // ---- paint: a sheet to draw on; the ring or the hand is the brush, a pinch puts it down ----
    {
      const at = (px, py) => lookAt(pg, '__home', 'K.paint.mesh', (px / 1200 - 0.5) * 1.5, (0.5 - py / 890) * (1.5 * 890 / 1200));
      const pix = (px, py) => pg.evaluate(([a, b]) => Array.from(window.__home.paint.canvas.getContext('2d').getImageData(a, b, 1, 1).data).slice(0, 3).join(), [px, py]);
      const ps = () => pg.evaluate(() => { const S = window.__home.paint.S; return { on: S.on, n: S.strokes.length, col: S.col, size: S.size, mode: S.mode, erase: S.erase, tiles: window.__home.home.shown }; });
      await pg.evaluate(() => { const K = window.__home; K.wins.closeAll(); window.__fake.on = true; window.__fake.pinch = false; VRE.store.set('vrPaintMode', 'head'); K.paint.S.mode = 'head'; K.APPS.paint(); }); await pg.waitForTimeout(500);
      const p0 = await ps(), white = await pix(500, 200);
      await at(300, 200); await pinch(pg, true); await at(400, 200); await pg.waitForTimeout(120); await at(500, 200); await pg.waitForTimeout(120); await at(700, 300); await pg.waitForTimeout(120); await pinch(pg, false);
      const p1 = await ps(), ink = await pix(500, 200), far = await pix(100, 600);
      ok('Paint opens a white sheet and the tiles step aside; with the ring as the brush, a pinch held while the head turns draws one black stroke along the way, and nowhere else', p0.on && p0.tiles === false && white === '255,255,255' && p1.n === 1 && ink === '17,17,17' && far === '255,255,255', JSON.stringify({ p0, p1, white, ink, far }));
      await at(14 + 84 + 38, 765); await pinch(pg, true); await pinch(pg, false);        // the red swatch
      await at(700 + 2 * 96 + 44, 765); await pinch(pg, true); await pinch(pg, false);   // the widest brush
      const p2 = await ps();
      await at(300, 500); await pinch(pg, true); await at(600, 500); await pg.waitForTimeout(150); await pinch(pg, false);
      const red = await pix(450, 500), p3 = await ps();
      await at(14 + 236 + 113, 845); await pinch(pg, true); await pinch(pg, false);      // Undo
      const gone = await pix(450, 500), p4 = await ps(), kept = await pix(500, 200);
      ok('a pinch on a tool picks it (red, the widest brush) and draws nothing; the next stroke is red; Undo takes back that stroke alone', p2.col === 1 && p2.size === 2 && p2.n === 1 && red === '214,40,40' && p3.n === 2 && gone === '255,255,255' && p4.n === 1 && kept === '17,17,17', JSON.stringify({ p2, red, p3, gone, p4 }));
      await at(14 + 3 * 236 + 113, 845); await pinch(pg, true); await pinch(pg, false);  // Brush: hand
      const p5 = await ps();
      await at(200, 120); await pg.waitForTimeout(300); await pinch(pg, true, 500); await pinch(pg, false);
      const handSpot = await pg.evaluate(() => { const S = window.__home.paint.S, s = S.strokes[S.strokes.length - 1], L = window.__home.sh.dev.lm, cl = (v) => Math.max(0, Math.min(1, v)); const P = window.__home.paint, want = L ? [P.onSheet((L[4].x + L[8].x) / 2) * 1200, P.onSheet((L[4].y + L[8].y) / 2) * 720] : [-1, -1]; return s && s.pts ? [Math.round(s.pts[s.pts.length - 1][0]), Math.round(s.pts[s.pts.length - 1][1]), S.strokes.length, Math.round(want[0]), Math.round(want[1]), P.span, P.onSheet(0.5), P.onSheet(0.075), +(P.onSheet(0.6) - P.onSheet(0.5)).toFixed(4)] : null; });
      const handInk = handSpot ? await pix(handSpot[0], handSpot[1]) : '';
      ok('switched to the hand as the brush, a pinch draws where the hand is on the sheet (worked out from where the pinching fingers of the stand-in hand are in the picture from the camera), not where the ring is; the middle 85 hundredths of the picture is the whole sheet (a tenth of the picture moves the brush under an eighth of the sheet, where it was a sixth)', p5.mode === 'hand' && !!handSpot && handSpot[2] === 2 && Math.abs(handSpot[0] - handSpot[3]) < 40 && Math.abs(handSpot[1] - handSpot[4]) < 40 && Math.hypot(handSpot[0] - 200, handSpot[1] - 120) > 200 && handInk === '214,40,40' && handSpot[5] === 0.85 && handSpot[6] === 0.5 && handSpot[7] === 0 && handSpot[8] === 0.1176, JSON.stringify({ p5, handSpot, handInk }));
      await at(14 + 2 * 236 + 113, 845); await pinch(pg, true); await pinch(pg, false);  // Clear
      const cleared = await pix(500, 200);
      await at(14 + 4 * 236 + 113, 845); await pinch(pg, true); await pinch(pg, false);  // Close
      const p6 = await ps();
      ok('Clear wipes the sheet and Close puts it away and brings the tiles back', cleared === '255,255,255' && p6.on === false && p6.tiles === true, JSON.stringify({ cleared, p6 }));

      // a brush for each hand (2.37.0): the third way, after head and hand
      {
        const bh = await pg.evaluate(async () => {
          const K = window.__home, P = K.paint, F = window.__fake, wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = {}, tool = (id) => P.tools.find((t) => t.id === id);
          const opened = !P.on, backs0 = K.TWOH.backs; if (opened) K.APPS.paint(); P.S.mode = 'hand'; P.S.strokes.length = 0; tool('mode').pick(); out.mode = [P.S.mode, tool('mode').label(), VRE.store.get('vrPaintMode', '')];
          K.TWOH.on = true; F.on = true; F.two = true; F.pinch = false; F.pinch2 = false; F.ox = 0; F.oy = 0; F.dx = 0.3; await wait(900);
          out.seen = { L: P.both.L.seen, R: P.both.R.seen, dotL: P.both.L.dot.visible, dotR: P.both.R.dot.visible, lx: +P.both.L.hx.toFixed(2), rx: +P.both.R.hx.toFixed(2), strokes: P.S.strokes.length, oneDot: P.mesh.parent.children.filter((c) => c.visible).length };
          F.pinch2 = true; await wait(500); const first = P.both.R.cur ? 'R' : P.both.L.cur ? 'L' : '', second = first === 'R' ? 'L' : 'R'; out.right = { strokes: P.S.strokes.length, first, one: !!P.both.R.cur !== !!P.both.L.cur }; /* (which cursor the stand-in's second hand gets depends on where the stand-in puts it; VRE.handCursors' own checks cover left and right) */
          F.pinch = true; await wait(400); F.ox = 0.1; F.oy = -0.1; await wait(700);
          const sL = first ? P.both[second].cur : null, sR = first ? P.both[first].cur : null; out.both = { strokes: P.S.strokes.length, L: !!sL, R: !!sR, lPts: sL ? sL.pts.length : 0, rPts: sR ? sR.pts.length : 0, lMoved: sL ? +Math.hypot(sL.pts[sL.pts.length - 1][0] - sL.pts[0][0], sL.pts[sL.pts.length - 1][1] - sL.pts[0][1]).toFixed(0) : 0, apart: sL && sR ? Math.abs(sL.pts[0][0] - sR.pts[0][0]) > 20 : false, backs: K.TWOH.backs - backs0, open: P.on };
          F.pinch = false; await wait(500); out.leftUp = { L: first ? !!P.both[second].cur : true, R: first ? !!P.both[first].cur : false, backs: K.TWOH.backs - backs0, open: P.on };
          F.two = false; await wait(700); out.oneGone = { seen: [P.both.L.seen, P.both.R.seen], R: !!P.both.R.cur };
          F.pinch2 = false; F.pinch = false; F.ox = 0; F.oy = 0; tool('mode').pick(); out.after = [P.S.mode, P.both.L.dot.visible, P.both.R.dot.visible, !!P.both.L.cur]; K.TWOH.on = false; VRE.store.set('vrHomeTwoHands', false); if (opened) { P.close(); await wait(200); } out.tiles = K.home.shown;
          return out;
        });
        ok('Paint, a brush for each hand: the Brush button goes head, hand, both; each hand has its own dot, in its own place; neither draws until its own fingers pinch', bh.mode[0] === 'both' && bh.mode[1] === 'Brush: both' && bh.mode[2] === 'both' && bh.seen.L && bh.seen.R && bh.seen.dotL && bh.seen.dotR && Math.abs(bh.seen.lx - bh.seen.rx) > 0.02 && bh.seen.strokes === 0, JSON.stringify([bh.mode, bh.seen]));
        ok('Paint, a brush for each hand: one hand pinched draws one line, with its own brush only; the other pinched as well draws a second at the same time, in its own place, and its line follows it as it moves; with Two hands on, the pinch of the other hand is a line here and not "back"', bh.right.strokes === 1 && bh.right.one && !!bh.right.first && bh.both.strokes === 2 && bh.both.L && bh.both.R && bh.both.lPts > 2 && bh.both.lMoved > 30 && bh.both.apart && bh.both.backs === 0 && bh.both.open && bh.leftUp.L === false && bh.leftUp.R === true && bh.leftUp.backs === 0 && bh.leftUp.open, JSON.stringify([bh.right, bh.both, bh.leftUp]));
        ok('Paint, a brush for each hand: a hand that goes out of sight lifts its brush; changing the brush lifts both and hides the dots', bh.oneGone.seen.filter(Boolean).length === 1 && bh.after[0] === 'head' && bh.after[1] === false && bh.after[2] === false && bh.after[3] === false, JSON.stringify([bh.oneGone, bh.after]));
      }
      await pg.evaluate(() => { window.__home.paint.S.mode = 'head'; VRE.store.set('vrPaintMode', 'head'); window.__home.paint.S.strokes.length = 0; });
    }
    const before = await pg.evaluate(() => ({ gum: window.__gum, tracks: window.__home.sh.S.stream.getVideoTracks()[0].readyState }));
    await pg.evaluate(() => { window.__shown = 0; window.__back = 0; window.__home.sh.play('tests/fixtures/hosted.html?from=home', { onShown() { window.__shown++; }, onBack() { window.__back++; } }); });
    const early = await pg.evaluate(() => { const S = window.__home.sh.S; return { paused: !!S.paused, opacity: S.game.frame.style.opacity }; });
    await pg.waitForFunction(() => { const g = window.__home.sh.S.game; return g && g.shown; }, null, { timeout: 15000 });
    await pg.evaluate(() => { for (let i = 0; i < 5; i++) window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 10 + i, beta: 90, gamma: 0 })); });
    const during = await pg.evaluate(() => { const S = window.__home.sh.S, w = S.game.frame.contentWindow, T = w.__game; return { hosted: T.hosted, gumInGame: w.__gum, gumHome: window.__gum, sameStream: T.streamIsHosts, sameVideo: T.videoIsHosts, sameAudio: T.audioIsHosts, hands: [T.handsAreHosts, T.sawHand, T.secondLook, T.handErr || ''], one: T.oneHand, two: T.twoHands, asked2: T.asked2, twoErr: T.twoErr || '', orient: T.orient, paused: S.paused, opacity: S.game.frame.style.opacity, shown: window.__shown, err: T.err || '', cam: T.info.cam === window.__home.sh.info.cam }; });
    ok('a game opened from home runs inside the same page; the home keeps drawing until the game says it is running', early.paused === false && early.opacity === '0' && during.hosted && during.paused === true && during.opacity === '1' && during.shown === 1, JSON.stringify({ early, during }));
    ok('the camera is lent, not opened again: the game never asks for it, and gets the very same picture', during.gumInGame === 0 && during.gumHome === before.gum && during.sameStream && during.sameVideo && during.cam && !during.err, JSON.stringify(during));
    ok('the sound is the home\'s own (already awake), and the motion sensors are passed on to the game', during.sameAudio && during.orient >= 5, during.sameAudio + ' ' + during.orient);
    ok('a game that asks its own finder for two hands is lent the home\'s two-hand finder (both hands in one look), with what a page\'s own finder has; one that asks for one is lent the one-hand finder as before', during.asked2 && during.asked2[0] === true && during.asked2[1] === 2 && during.asked2[2] === 'function' && during.asked2[3] === 2 && during.asked2[4] === 'function' && during.asked2[5] === 1 && during.asked2[6] === true && !during.twoErr, JSON.stringify([during.asked2, during.twoErr]));
    ok('the hand finder is lent too: the game makes none of its own, sees the hand at once, and may give any time it likes (its clock starts again from nothing) without breaking it', during.hands[0] === true && during.hands[1] === true && during.hands[2] === true && during.hands[3] === '', JSON.stringify(during.hands));
    const dvGame = await pg.evaluate(() => { const b = document.getElementById('vreDevBox'), fr = window.__home.sh.S.game.frame; return { shown: !b.hidden, over: +getComputedStyle(b).zIndex > +fr.style.zIndex, by: window.__home.sh.dev.figures().by }; });
    ok('dev view: it stays on top while a game runs, and shows the looks the game asks for', dvGame.shown && dvGame.over && dvGame.by === 'game', JSON.stringify(dvGame));
    ok('with two hands in view a game is still lent one, and the same one when the finder lists them the other way round', during.one && during.one[0] === 1 && during.one[1] === 1 && during.one[2] === true && during.one[3] === 'Right' && !during.twoErr, JSON.stringify(during.one) + during.twoErr);
    ok('a borrower that asks is lent both hands, each in whole-picture terms, and the search widens to hold them', during.two && during.two[0] === 2 && during.two[1] === true && during.two[2] === true && during.two[3] === true, JSON.stringify(during.two));
    await pg.frameLocator('iframe').locator('#leave').click();
    await pg.waitForTimeout(300);
    const narrow = await pg.evaluate(() => window.__home.sh.hands.roi.two);
    ok('back home the search for a second hand is switched off again', narrow === false, String(narrow));
    const after = await pg.evaluate(() => { const S = window.__home.sh.S; return { game: !!S.game, frames: document.querySelectorAll('iframe').length, paused: !!S.paused, track: S.stream.getVideoTracks()[0].readyState, back: window.__back, host: !!window.VRE_HOST, tiles: window.__home.home.shown }; });
    ok('the game\'s Exit comes back to the home screen: the frame is gone, the home is drawing again, the camera is still open', !after.game && after.frames === 0 && !after.paused && after.track === 'live' && after.back === 1 && !after.host, JSON.stringify(after));
    await pg.evaluate(() => (window.__fake.on = true)); await pg.waitForTimeout(700);
    const rude = await pg.evaluate(() => { const sh = window.__home.sh; return { rude: window.__rude || 0, track: sh.S.stream.getVideoTracks()[0].readyState, video: sh.vid.srcObject === sh.S.stream, playing: !sh.vid.paused, restarts: sh.S.camRestarts || 0, asked: window.__gum }; });
    ok('a game that switches off every camera it can reach as it leaves does the home no harm: same camera, still live, never asked for again', rude.rude >= 1 && rude.track === 'live' && rude.video && rude.playing && rude.restarts === 0 && rude.asked === before.gum, JSON.stringify(rude));
    const stillSees = await pg.evaluate(() => { const sh = window.__home.sh; return [sh.hand.seen, sh.hands.handSys.fails]; });
    ok('back home, the home\'s own looking for the hand carries on with the same finder, unbroken', stillSees[0] === true && stillSees[1] === 0, stillSees.join());
    /* CODELAB-SKY: the Sky tile (apps/sky) opens inside the home and its Exit closes it, bringing the tiles back */
    {
      const skyUrl = await pg.evaluate(() => { const i = window.__home.home.icons.find((x) => x.app.name === 'Sky'); return i ? i.app.url : ''; });
      if (skyUrl) await pg.evaluate((u) => { window.__skyShown = 0; window.__home.sh.play(VRE.fromHome(u), { onShown() { window.__skyShown++; } }); }, skyUrl);
      const opened = skyUrl ? await pg.waitForFunction(() => { const g = window.__home.sh.S.game, w = g && g.shown && g.frame.contentWindow; return !!(w && w.__sky && w.__sky.S.on && w.__sky.S.frames > 2 && w.__sky.stars > 9000); }, null, { timeout: 20000 }).then(() => true, () => false) : false;
      if (opened) { await pg.frameLocator('iframe').locator('#leave').click(); await pg.waitForTimeout(400); }
      const skyAfter = await pg.evaluate(() => { const S = window.__home.sh.S; return { game: !!S.game, frames: document.querySelectorAll('iframe').length, paused: !!S.paused, tiles: window.__home.home.shown, track: S.stream.getVideoTracks()[0].readyState }; });
      ok('the Sky tile opens inside the home (its stars drawn), and its Exit closes it and brings the tiles back, the camera still live', skyUrl === 'apps/sky/' && opened && !skyAfter.game && skyAfter.frames === 0 && !skyAfter.paused && skyAfter.tiles === true && skyAfter.track === 'live', JSON.stringify({ skyUrl, opened, skyAfter }));
      if (!opened) await pg.evaluate(() => { if (window.VRE_HOST) window.VRE_HOST.back(); }); /* a Sky that never came up: shut it so the checks after start from the home as before */
    }
    // ---- the video screen in the room: YouTube's player, one for each eye, laid over the view where the lens will show it ----
    {
      await pg.route('**/iframe_api', (r) => r.fulfill({ contentType: 'text/javascript', body: `
        window.YT = { Player: function (el, o) { const P = this, f = document.createElement('div'); f.className = 'fakeYT'; f.style.cssText = 'width:' + o.width + 'px;height:' + o.height + 'px;background:#246'; el.replaceWith(f);
          P.calls = []; P.state = -1; P.t = 0; P.muted = true; P.id = o.videoId;
          P.idx = 0; P.list = (o.playerVars || {}).list || ''; P.getPlaylistIndex = () => (P.list ? P.idx : -1); P.getPlaylist = () => (/^PLwalltest/.test(P.list) ? ['listvid0001', 'listvid0002', 'listvid0003', 'listvid0004'] : null); P.getVideoData = () => ({ title: 'Film ' + P.idx, author: 'Stub Author', video_id: P.id });
          ['playVideo', 'pauseVideo', 'mute', 'unMute', 'setVolume', 'seekTo', 'destroy', 'nextVideo', 'previousVideo', 'playVideoAt'].forEach((k) => (P[k] = function (a) { P.calls.push(k); if (k === 'playVideo' && P.adv) return; if (k === 'nextVideo') P.idx++; if (k === 'previousVideo') P.idx = Math.max(0, P.idx - 1); if (k === 'playVideoAt') P.idx = a; if (k === 'playVideo') { P.state = 1; o.events.onStateChange({ data: 1 }); } if (k === 'pauseVideo') { P.state = 2; o.events.onStateChange({ data: 2 }); } if (k === 'unMute') P.muted = false; if (k === 'mute') P.muted = true; if (k === 'seekTo') P.t = a; }));
          P.getIframe = () => f; P.setSize = (w, h2) => { P.size = [w, h2]; }; P.getPlayerState = () => P.state; P.getCurrentTime = () => P.t; P.isMuted = () => P.muted; P.dur = 100; P.getDuration = () => P.dur; P.setPlaybackRate = (r) => { P.rate = r; }; P.loadVideoById = (v) => { P.calls.push('load:' + v); P.id = v; P.t = 0; P.state = 1; }; P.finish = () => { P.t = 100; P.state = 0; o.events.onStateChange({ data: 0 }); }; P.start = (o.playerVars || {}).start || 0; P.w = o.width; (window.__yt = window.__yt || []).push(P); setTimeout(() => o.events.onReady({ target: P }), 30); } };
        if (window.onYouTubeIframeAPIReady) window.onYouTubeIframeAPIReady();` }));
      const ids = await pg.evaluate(() => [window.__vid.vidId('https://www.youtube.com/watch?v=abcdefghijk&t=3'), window.__vid.vidId('https://youtu.be/ABCDEFGHIJK'), window.__vid.vidId('nonsense')]);
      ok('a pasted YouTube link is read for its video (long and short forms), and nonsense is not', ids[0] === 'abcdefghijk' && ids[1] === 'ABCDEFGHIJK' && ids[2] === '', ids.join());
      // the lens placement, checked the other way round with Google's own figures for the lens: a direction, put on the page, must come back through the lens as the same direction
      const lensOk = await pg.evaluate(() => { const L = window.__home.sh.lens, c = L.place(0, 0, -1), k1 = 0.33582564, k2 = 0.55348791; return [[0.3, 0.1], [-0.5, 0.2], [0, -0.6]].map(([vx, vy]) => { const p = L.place(vx, vy, -1), px = (p.x - c.x) / L.unit, py = (c.y - p.y) / L.unit, r2 = px * px + py * py, f = 1 + k1 * r2 + k2 * r2 * r2; return [px * f - vx, py * f - vy, p.s]; }); });
      ok('a direction placed on the page comes back through the lens as the same direction (to a thousandth), and things are drawn smaller away from the lens centre', lensOk.every((r) => Math.abs(r[0]) < 1e-3 && Math.abs(r[1]) < 1e-3 && r[2] < 1 && r[2] > 0.6), JSON.stringify(lensOk));
      await pg.evaluate(() => { VRE.store.set('vrHomeVideoQ', 0); window.__home.APPS.video(); }); await pg.waitForTimeout(900); // (the standard picture, 480 by 270, for the measurements that follow)
      const aim = (dyaw) => pg.evaluate(async (dy) => { const sh = window.__home.sh, w = window.__home.wins.get('video'), f = new THREE.Vector3(); sh.camera.getWorldDirection(f); w.yaw = Math.atan2(f.x, -f.z) + dy * Math.PI / 180; w.pitch = Math.asin(f.y) - (window.__vid.VID.off || 0.4); await new Promise((r) => setTimeout(r, 150)); const V = window.__vid.VID, c = [sh.lens.place(0, 0, -1), sh.lens.place(0, 0, 1)]; return { n: V.eyes.length, ready: V.ready, unit: sh.lens.unit, shrink: V.shrink, gs: w.g.scale.x, at: V.eyes.map((E) => E.at), vis: V.eyes.map((E) => E.hold.style.visibility), c, w: sh.S.w, rects: V.eyes.map((E) => { const r = E.hold.getBoundingClientRect(), e = E.eye.getBoundingClientRect(); return [r.left + r.width / 2 - e.left, r.width, e.left, e.width]; }), play: (window.__yt || []).map((p) => [p.state, p.muted, p.id]) }; }, dyaw);
      const v0 = await aim(0);
      ok('the Video tile puts a player in each eye, both playing the same film, silent to begin with', v0.n === 2 && v0.ready === 2 && v0.play.length === 2 && v0.play.every((p) => p[0] === 1 && p[1] === true && p[2] === v0.play[0][2]), JSON.stringify(v0.play));
      ok('straight ahead, each player sits at its own lens centre (a hair towards the nose, for a screen 2.2 m off), inside its own half, about 58 degrees wide', v0.vis.every((s) => s === 'visible') && v0.at[0].x > v0.c[0].x && v0.at[0].x - v0.c[0].x < 6 && v0.at[1].x < v0.c[1].x && v0.c[1].x - v0.at[1].x < 6 && near(v0.at[0].y, v0.c[0].y, 1) && v0.rects[0][0] + v0.rects[0][1] / 2 < v0.rects[0][3] + 1 && near(v0.rects[0][1], v0.at[0].k * 480, 2) && v0.at[0].k * 480 > 2 * 0.55 * v0.unit * 0.9, JSON.stringify({ at: v0.at, c: v0.c, rects: v0.rects }));
      // the window of buttons is small while the ring is away from it (it is here: the head is on the screen above), and full size when the ring is on it
      await pg.waitForTimeout(700); const small = await aim(0);
      const grown = await pg.evaluate(async () => { const sh = window.__home.sh, w = window.__home.wins.get('video'), f = new THREE.Vector3(); sh.camera.getWorldDirection(f); w.yaw = Math.atan2(f.x, -f.z); w.pitch = Math.asin(f.y); await new Promise((r) => setTimeout(r, 900)); return [w.g.scale.x, w.s]; });
      ok('the buttons are small while not in use, leaving the room to the screen, and grow to full size when the ring comes to them', small.gs < 0.5 && small.gs > 0.35 && near(grown[0], grown[1], 0.05), JSON.stringify({ small: small.gs, grown }));
      const v1 = await aim(15), v2 = await aim(120);
      ok('a screen 15 degrees to the right is drawn to the right in both eyes; one behind you is not drawn', v1.at[0].x > v0.at[0].x + 20 && v1.at[1].x > v0.at[1].x + 20 && v2.vis.every((s) => s === 'hidden'), JSON.stringify({ a: v1.at, hidden: v2.vis }));
      // smooth before sharp: the sharpening rests while the screen is off towards the edge of the view, and a screen at the limit is not switched on and off
      {
        const sharpAt = (dy, wait) => pg.evaluate(async ([dy, wait]) => { const sh = window.__home.sh, w = window.__home.wins.get('video'), f = new THREE.Vector3(); sh.camera.getWorldDirection(f); w.yaw = Math.atan2(f.x, -f.z) + dy * Math.PI / 180; w.pitch = Math.asin(f.y) - (window.__vid.VID.off || 0.4); await new Promise((r) => setTimeout(r, wait)); const V = window.__vid.VID; return { now: V.sharpNow, f: V.eyes.map((E) => E.hold.style.filter), vis: V.eyes.map((E) => E.hold.style.visibility), wc: V.eyes[0].hold.style.willChange, rests: V.log.rests || 0 }; }, [dy, wait]);
        await pg.evaluate(() => { const V = window.__vid.VID; V.sharp = true; V.sharpen(); });
        const s0 = await sharpAt(0, 900), s1 = await sharpAt(30, 300), s2 = await sharpAt(20, 900), s3 = await sharpAt(10, 150), s4 = await sharpAt(10, 900);
        ok('with Sharpen on, the player is sharpened while it is looked at; 30 degrees off it rests at once; coming back to 20 it still rests (it returns within 18, not 23); at 10 it returns, after four tenths of a second and not before', s0.now && s0.f.every((f) => /url/.test(f)) && !s1.now && s1.f.every((f) => f === '') && !s2.now && !s3.now && s4.now && s4.f.every((f) => /url/.test(f)) && s4.rests === s0.rests + 1 && s0.wc === 'transform', JSON.stringify([s0, s1, s2, s3, s4]));
        const e0 = await sharpAt(41, 300), e1 = await sharpAt(44, 300), e2 = await sharpAt(41, 300), e3 = await sharpAt(47, 300), e4 = await sharpAt(44, 300), e5 = await sharpAt(41, 300);
        ok('a screen going out of view is drawn to 45 degrees; coming back it is not drawn again until 43, so one held at 44 keeps whichever it had', e0.vis[0] === 'visible' && e1.vis[0] === 'visible' && e2.vis[0] === 'visible' && e3.vis[0] === 'hidden' && e4.vis[0] === 'hidden' && e5.vis[0] === 'visible', JSON.stringify([e0, e1, e2, e3, e4, e5].map((e) => e.vis)));
        await pg.evaluate(() => { const V = window.__vid.VID; V.sharp = false; V.sharpen(); }); await aim(0);
      }
      // ---- the same picture in both eyes: an eye that is not playing is dealt with, and nothing is ever paused or left waiting ----
      {
        const eyes = () => pg.evaluate(() => { const V = window.__vid.VID, Y = window.__yt; return { st: Y.map((p) => p.state), t: Y.map((p) => +p.t.toFixed(2)), blank: V.eyes.map((E) => !!E.blank), vis: V.eyes.map((E) => E.hold.style.visibility), rate: Y[1].rate || 1, out: V.out || '', ads: V.log.adverts || 0, stuck: V.log.stuck || 0, nudges: Y.map((p) => p.calls.filter((c) => c === 'playVideo').length) }; });
        await pg.evaluate(() => { const V = window.__vid.VID, Y = window.__yt; V.grace = 0; V.switchMs = 0; Y[0].playVideo(); Y[0].t = 40; Y[1].t = 40; Y[0].dur = Y[1].dur = 100; }); await aim(0); await pg.waitForTimeout(900);
        const e0 = await eyes();
        await pg.evaluate(() => { const Y = window.__yt; Y[1].adv = true; Y[1].state = -1; Y[1].t = 0; }); await pg.waitForTimeout(400); // an advert begins in the right eye: it stops "playing"
        const early = await eyes();
        await pg.waitForTimeout(1500);
        const e1 = await eyes();
        await pg.evaluate(() => { const Y = window.__yt; Y[1].adv = false; Y[1].state = 1; Y[1].t = 0; }); await pg.waitForTimeout(700);     // it ends, and the video starts in that eye
        const e2 = await eyes();
        ok('an advert in the right eye: nothing is done in the first half second; then the advert\'s eye is the one shown and the left is hidden but NOT paused; when the right eye plays again both are shown from the same moment', e0.blank.join() === 'false,false' && early.blank.join() === 'false,false' && e1.st[0] === 1 && e1.blank.join() === 'true,false' && e1.vis.join() === 'hidden,visible' && e1.out === 'b' && e1.ads === e0.ads + 1 && e2.st.join() === '1,1' && e2.blank.join() === 'false,false' && e2.vis.join() === 'visible,visible' && Math.abs(e2.t[1] - e2.t[0]) < 0.1 && e2.out === '', JSON.stringify({ early, e1, e2 }));
        await pg.waitForTimeout(3200); // (after a rejoining nothing is judged for three seconds)
        await pg.evaluate(() => { const Y = window.__yt; Y[0].adv = true; Y[0].state = -1; Y[0].t = 3; Y[1].t = 3; }); await pg.waitForTimeout(2000);
        const l1 = await eyes();
        await pg.evaluate(() => { const Y = window.__yt; Y[0].adv = false; Y[0].state = 1; Y[0].t = 0; }); await pg.waitForTimeout(700);
        const l2 = await eyes();
        ok('an advert in the left eye, as on the phone: the left is shown, the right hidden but still playing; afterwards both play from the left eye\'s moment', l1.st[1] === 1 && l1.blank.join() === 'false,true' && l1.vis.join() === 'visible,hidden' && l1.out === 'a' && l2.st.join() === '1,1' && l2.blank.join() === 'false,false' && Math.abs(l2.t[1] - l2.t[0]) < 0.1 && l2.out === '', JSON.stringify({ l1, l2 }));
        // the phone's case of 29 Nov: after an advert the left eye never starts again (a still picture), and no button helped
        await pg.waitForTimeout(3200);
        await pg.evaluate(() => { const V = window.__vid.VID, Y = window.__yt; V.switchMs = 3000; Y[0].adv = true; Y[0].state = 5; }); await pg.waitForTimeout(2200);
        const s1 = await eyes();
        await pg.waitForTimeout(2600);
        const s2 = await eyes();
        ok('an eye that never starts again: first it is the one shown (it may be an advert); once it has been out too long the playing eye is shown instead, the stuck one hidden and asked to play every two seconds; the playing eye was never paused', s1.blank.join() === 'false,true' && s1.st[1] === 1 && s2.blank.join() === 'true,false' && s2.vis.join() === 'hidden,visible' && s2.st[1] === 1 && s2.stuck === s1.stuck + 1 && s2.nudges[0] > l2.nudges[0], JSON.stringify({ s1, s2 }));
        // Play clears it all: both shown, both asked to play
        await pg.evaluate(() => { const Y = window.__yt; Y[0].adv = false; window.__vid.VID.playing = false; window.__home.wins.get('video').spec.spots.find((s) => s.id === 'play').select(); }); await pg.waitForTimeout(500);
        const s3 = await eyes();
        ok('Play clears whatever the eyes were doing: both are shown and both play', s3.blank.join() === 'false,false' && s3.st.join() === '1,1' && s3.out === '', JSON.stringify(s3));
        await pg.evaluate(() => { const V = window.__vid.VID; V.switchMs = 0; V.grace = 0; }); await pg.waitForTimeout(600);
        // loading for a moment (as after winding) is not an advert
        const g0 = await eyes();
        await pg.evaluate(() => { window.__yt[1].state = 3; }); await pg.waitForTimeout(1500); const g1 = await eyes();
        await pg.evaluate(() => { window.__yt[1].state = 1; }); await pg.waitForTimeout(400);
        ok('an eye that is only loading for a second and a half is left alone: nothing is hidden', g1.st[0] === 1 && g1.blank.join() === 'false,false' && g1.out === '' && g1.ads === g0.ads, JSON.stringify({ g0: g0.ads, g1 }));
        // the other sign: the left eye still says "playing" but its clock stands still while the right eye's runs
        await pg.evaluate(() => { const Y = window.__yt; Y[0].t = 20; Y[1].t = 20; window.__tick = setInterval(() => { if (Y[1].state === 1) Y[1].t += 0.1; }, 100); }); await pg.waitForTimeout(2600);
        const c1 = await eyes();
        await pg.evaluate(() => { clearInterval(window.__tick); const Y = window.__yt; window.__tick = setInterval(() => { Y[0].t += 0.1; if (Y[1].state === 1) Y[1].t += 0.1; }, 100); }); await pg.waitForTimeout(1500);
        const c2 = await eyes(); await pg.evaluate(() => clearInterval(window.__tick)); await pg.waitForTimeout(300);
        ok('a left eye that says it is playing while its clock stands still, as the right eye runs on, is treated as out: it is shown, the right hidden but not paused; and both are shown when the left moves again', c1.st[1] === 1 && c1.blank.join() === 'false,true' && c1.out === 'a' && c2.blank.join() === 'false,false' && c2.out === '' && c2.st.join() === '1,1', JSON.stringify({ c1, c2 }));
        await pg.evaluate(() => { const Y = window.__yt; Y[0].playVideo(); window.__keep = setInterval(() => { Y[0].t += 0.05; Y[1].t += 0.05; }, 50); }); await pg.waitForTimeout(600);
        await pg.evaluate(() => clearInterval(window.__keep));
        await pg.evaluate(() => { const Y = window.__yt; Y[0].t = 50; Y[1].t = 49.8; }); await pg.waitForTimeout(450); const d1 = await eyes();
        await pg.evaluate(() => { const Y = window.__yt; Y[1].t = 50.3; }); await pg.waitForTimeout(450); const d2 = await eyes();
        await pg.evaluate(() => { const Y = window.__yt; Y[1].t = 50; }); await pg.waitForTimeout(450); const d3 = await eyes();
        ok('a small drift is closed by running the silent eye a little fast (when behind) or slow (when ahead), with no jump; in step it runs at its own speed', d1.rate === 1.25 && d1.t[1] === 49.8 && d2.rate === 0.75 && d3.rate === 1, JSON.stringify({ d1: [d1.rate, d1.t], d2: d2.rate, d3: d3.rate }));
      }
      // a finer picture is asked for by giving YouTube a larger player, drawn at the same size in the room; the video carries on from where it was
      {
        const q0 = await pg.evaluate(() => { const V = window.__vid.VID, r = V.eyes[0].hold.getBoundingClientRect(); return { W: V.W, shown: r.width, n: window.__yt.length }; });
        await pg.evaluate(() => { window.__yt[0].t = 77; window.__home.wins.get('video').spec.spots.find((s) => s.id === 'qual').select(); }); await pg.waitForTimeout(900); await aim(0);
        const q1 = await pg.evaluate(() => { const V = window.__vid.VID, r = V.eyes[0].hold.getBoundingClientRect(), Y = window.__yt.slice(-2), s = window.__home.wins.get('video').spec.spots; s.find((x) => x.id === 'sharp').select(); const f = V.eyes.map((E) => E.hold.style.filter); return { W: V.W, H: V.H, shown: r.width, w: Y.map((p) => p.w), start: Y.map((p) => p.start), label: s.find((x) => x.id === 'qual').label(), filter: f, stored: [VRE.store.get('vrHomeVideoQ'), VRE.store.get('vrHomeVideoSharp')] }; });
        ok('Picture steps from standard to high: each eye\'s player is made 854 by 480 (884 wide with its starting Edge of 30) and drawn the same size in the room as before, the video starts again at the second it had reached, and the choice is kept; Sharpen puts the sharpening filter on both eyes', q0.W === 480 && q1.W === 854 && q1.H === 480 && q1.w.join() === '884,884' && q1.start.join() === '77,77' && near(q1.shown, q0.shown, 2) && q1.label === 'Picture: high' && q1.filter.every((f) => /vreSharp/.test(f)) && q1.stored.join() === '1,true', JSON.stringify({ q0, q1 }));
        await pg.evaluate(() => { VRE.store.set('vrHomeVideoQ', 0); VRE.store.set('vrHomeVideoSharp', false); window.__vid.closeVideo(); window.__yt = []; window.__home.APPS.video(); }); await pg.waitForTimeout(900);
      }
      // left alone with the video playing, the buttons fade away (and the page's Home button with them) and cannot be picked; looking at their place brings them back as they were
      {
        const peek = () => pg.evaluate(() => { const K = window.__home, w = K.wins.get('video'), V = window.__vid.VID; let op = 0, n = 0; w.g.traverse((o) => { if (o.material && o.material.opacity != null) { op += o.material.opacity; n++; } }); return { vis: w.g.visible, fade: V.fade, op: +(op / n).toFixed(3), dock: K.dock.shown }; });
        await pg.evaluate(() => { window.__fake.pinch = false; window.__yt[0].playVideo(); }); await aim(0); await pg.evaluate(() => { const V = window.__vid.VID; V.busyAt = performance.now(); V.fade = 1; }); await pg.waitForTimeout(100); const f0 = await peek();
        await pg.waitForTimeout(2350); const f1 = await peek();
        await pg.waitForTimeout(3000); const f2 = await peek();
        await pg.evaluate(async () => { const sh = window.__home.sh, w = window.__home.wins.get('video'), f = new THREE.Vector3(); sh.camera.getWorldDirection(f); w.yaw = Math.atan2(f.x, -f.z); w.pitch = Math.asin(f.y); await new Promise((r) => setTimeout(r, 700)); });
        const f3 = await peek();
        ok('with the video playing and nothing touched, the buttons fade (part way soon after two seconds, gone and unpickable three seconds on, the Home button with them); looking at their place brings them back exactly as they were', f0.vis && f0.fade === 1 && f0.dock === true && f1.fade < 0.9 && f1.fade > 0.15 && f1.vis && f2.vis === false && f2.fade === 0 && f2.dock === false && f3.vis === true && f3.fade === 1 && f3.dock === true && near(f3.op, f0.op, 0.02), JSON.stringify({ f0, f1, f2, f3 }));
      }
      // looking at the lower part of the picture (the captions) is not looking at the buttons: they stay small and still fade
      {
        const low = await pg.evaluate(async () => { const sh = window.__home.sh, w = window.__home.wins.get('video'), V = window.__vid.VID, f = new THREE.Vector3(); sh.camera.getWorldDirection(f); window.__yt[0].playVideo();
          w.yaw = Math.atan2(f.x, -f.z); w.pitch = Math.asin(f.y) - (V.off - Math.atan(V.half * 0.5625) + 0.05); // the ring 3 degrees above the window's top edge: on the bottom of the picture
          V.busyAt = performance.now(); V.fade = 1; await new Promise((r) => setTimeout(r, 4200)); return { near: V.near, shrink: +V.shrink.toFixed(2), fade: V.fade }; });
        ok('with the ring on the bottom of the picture, just above the buttons, they stay small and fade away all the same', low.near === false && low.shrink < 0.45 && low.fade === 0, JSON.stringify(low));
      }
      // the phone's side margin (the camera island), which YouTube's player leaves empty inside itself: the frame is widened and slid left by as much
      const nt = await pg.evaluate(async () => { const fr = () => window.__yt.map((p) => { const f = p.getIframe(), h = f.parentElement.getBoundingClientRect(), r = f.getBoundingClientRect(), k = h.width / 480; return [Math.round((r.left - h.left) / k), Math.round(r.width / k), p.size ? p.size[0] : 0]; }); window.__vid.VID.edge = 0; await new Promise((r) => setTimeout(r, 700)); const before = fr(); window.__notch = 59; await new Promise((r) => setTimeout(r, 700)); const during = fr(); window.__notch = 0; await new Promise((r) => setTimeout(r, 700)); return { before, during, after: fr() }; });
      ok('with a 59 point side margin on the phone, each player is made 59 wider and slid 59 to the left, so the strip it leaves empty falls off the screen\'s edge; with no margin it is left alone', nt.before.every((r) => r[0] === 0 && r[1] === 480) && nt.during.every((r) => r[0] === -59 && r[1] === 539 && r[2] === 539) && nt.after.every((r) => r[0] === 0 && r[1] === 480), JSON.stringify(nt));
      // Edge: the strip left after the margin (30 points on the phone at high), stepped off by the owner from the window, 10 points a pinch, kept for each picture size
      const edg = await pg.evaluate(async () => { const V = window.__vid.VID, sp = window.__home.wins.get('video').spec.spots.find((x) => x.id === 'edge'), fr = () => window.__yt.map((p) => { const f = p.getIframe(), h = f.parentElement.getBoundingClientRect(), r = f.getBoundingClientRect(), k = h.width / 480; return [Math.round((r.left - h.left) / k), Math.round(r.width / k), p.size ? p.size[0] : 0]; }); window.__notch = 59; V.edge = 0; await new Promise((r) => setTimeout(r, 700)); const out = { start: sp.label() }; sp.select(); sp.select(); sp.select(); out.three = fr(); out.label = sp.label(); out.kept = VRE.store.get('vrHomeVideoEdge' + V.q, null); for (let i = 0; i < 7; i++) sp.select(); out.round = [V.edge, VRE.store.get('vrHomeVideoEdge' + V.q, null)]; window.__notch = 0; await new Promise((r) => setTimeout(r, 700)); out.after = fr(); return out; });
      ok('Edge: three pinches slide each player 30 more points off the left on top of a 59 point margin (89 in all, the frame 569 wide), the label and the saved setting say 30, and stepping on past 90 goes back to none', edg.start === 'Edge: 0' && edg.three.every((r) => r[0] === -89 && r[1] === 569 && r[2] === 569) && edg.label === 'Edge: 30' && edg.kept === 30 && edg.round[0] === 0 && edg.round[1] === 0 && edg.after.every((r) => r[0] === 0 && r[1] === 480), JSON.stringify(edg));
      // the screen opens in front of where you are looking, wherever its window was last left; and Recenter brings it back in front
      {
        const front = await pg.evaluate(async () => { const K = window.__home, sh = K.sh, V = window.__vid.VID, D = Math.PI / 180, f = new THREE.Vector3();
          const off = () => { const w = K.wins.get('video'); sh.camera.getWorldDirection(f); const yaw = Math.atan2(f.x, -f.z), dy = Math.abs(((w.yaw - yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI); return [+(dy / D).toFixed(1), +((w.pitch + V.off - Math.asin(f.y)) / D).toFixed(1)]; };
          const w0 = K.wins.get('video'); w0.yaw += 140 * D; w0.pitch = -70 * D; window.__vid.closeVideo(); await new Promise((r) => setTimeout(r, 200)); // left far behind and far down
          window.__yt = []; K.APPS.video(); await new Promise((r) => setTimeout(r, 900)); const opened = off(); // (fresh stand-in players for the checks that follow)
          const w1 = K.wins.get('video'); w1.yaw += 90 * D; await new Promise((r) => setTimeout(r, 200)); const lost = off();
          sh.head.recenter(); await new Promise((r) => setTimeout(r, 400)); return { opened, lost, again: off() }; });
        ok('the video opens with its middle straight in front of you though its window was last left behind and far below; lost to one side, Recenter brings it back in front', front.opened[0] < 1 && Math.abs(front.opened[1]) < 9 && front.lost[0] > 80 && front.again[0] < 1 && Math.abs(front.again[1]) < 9, JSON.stringify(front));
      }
      // ---- closing the video while an eye is out leaves nothing behind ----
      {
        await pg.evaluate(() => { const V = window.__vid.VID, Y = window.__yt; V.grace = 0; Y[0].playVideo(); Y[1].adv = true; Y[1].state = -1; }); await pg.waitForTimeout(1800);
        const h3 = await pg.evaluate(() => { const V = window.__vid.VID; return { out: V.out || '', blank: V.eyes.map((E) => !!E.blank) }; });
        await pg.evaluate(() => { window.__vid.closeVideo(); window.__yt = []; window.__home.APPS.video(); }); await pg.waitForTimeout(900);
        const h4 = await pg.evaluate(() => { const V = window.__vid.VID; return { out: V.out || '', apart: !!V.apart, blank: V.eyes.map((E) => !!E.blank), st: window.__yt.map((p) => p.state) }; });
        ok('closing the video while one eye is out leaves nothing behind: opened again, both eyes play and neither is hidden', h3.out === 'b' && h3.blank.join() === 'true,false' && h4.out === '' && h4.apart === false && h4.blank.join() === 'false,false' && h4.st.join() === '1,1', JSON.stringify({ h3, h4 }));
      }
      // winding through the video: the bar along the top of the window, slid by a pinch and a turn of the head
      const wind = await pg.evaluate(async () => { const s = window.__home.wins.get('video').spec.spots.find((x) => x.id === 'wind'), P = window.__yt[0]; P.t = 10; const l0 = s.label(), v0 = s.value(); const n0 = P.calls.filter((c) => c === 'seekTo').length; for (let i = 0; i < 10; i++) s.slide(0.5 + i * 0.01); const burst = P.calls.filter((c) => c === 'seekTo').length - n0; await new Promise((r) => setTimeout(r, 900)); return { l0, v0, burst, t: P.t, other: window.__yt[1].t, label: s.label() }; });
      ok('the bar shows how far through the video is; sliding it winds the video there (the player told a few times, not at every move), and the other eye follows', wind.l0 === '0:10 of 1:40' && near(wind.v0, 0.1, 0.01) && wind.burst >= 1 && wind.burst <= 2 && near(wind.t, 59, 0.5) && near(wind.other, 59, 0.5) && wind.label === '0:59 of 1:40', JSON.stringify(wind));
      // the Room button in the video's window steps the surroundings: own room, dimmed, sky, and round again
      const rooms = await pg.evaluate(() => { const K = window.__home, s = K.wins.get('video').spec.spots.find((x) => x.id === 'room'), out = [K.pass.state.live]; K.pass.set(0); for (let i = 0; i < 4; i++) { s.select(); out.push(+K.pass.value.toFixed(2), s.label(), !!K.pass.state.dark); } out.push(VRE.store.get('vrHomeDark', null)); return out; });
      ok('the Room button at the video steps the surroundings from your room to dimmed to sky to all black and back, and black is remembered while it is on', rooms[0] === true && rooms.slice(1).join() === '0.5,Room: dim,false,1,Room: sky,false,1,Room: black,true,0,Room: mine,false,false', rooms.join());
      const blk = await pg.evaluate(() => { const p = window.__home.pass; p.set(0.5); p.dark(true); const on = [p.sky.visible, p.plane.visible]; p.dark(false); return on.concat([p.sky.visible || p.plane.visible]); });
      ok('black is black: neither the room nor the sky is drawn; switched off, the surroundings are back', blk[0] === false && blk[1] === false && blk[2] === true, blk.join());
      await pg.evaluate(() => window.__home.wins.get('video').spec.spots.find((s) => s.id === 'play').select()); await pg.waitForTimeout(700); // (paused as the owner does it, by the Pause button)
      const follow = await pg.evaluate(() => window.__yt.map((p) => p.state));
      await pg.evaluate(() => { window.__yt[0].playVideo(); window.__yt[0].t = 30; }); await pg.waitForTimeout(700);
      const step = await pg.evaluate(() => [window.__yt[1].state, window.__yt[1].t]);
      ok('the second player follows the first: paused with it, started with it, and pulled back in step when it drifts', follow[0] === 2 && follow[1] === 2 && step[0] === 1 && Math.abs(step[1] - 30) < 0.2, JSON.stringify({ follow, step }));
      // a playlist: Next in the viewer moves both eyes to the next film, and its name is shown
      await pg.evaluate(() => { window.__vid.closeVideo(); window.__yt = []; VRE.store.set('vrHomeVideo', 'https://www.youtube.com/playlist?list=PLabcdefghij012345'); window.__home.APPS.video(); }); await pg.waitForTimeout(900);
      const pl0 = await pg.evaluate(() => ({ list: window.__vid.vidList(VRE.store.get('vrHomeVideo', '')), lists: window.__yt.map((p) => p.list), spots: window.__home.wins.get('video').spec.spots.map((s) => s.id) }));
      await pg.evaluate(() => window.__home.wins.get('video').spec.spots.find((s) => s.id === 'next').select()); await pg.waitForTimeout(1300);
      const pl1 = await pg.evaluate(() => ({ idx: window.__yt.map((p) => p.idx), title: window.__vid.VID.title }));
      await pg.evaluate(() => window.__home.wins.get('video').spec.spots.find((s) => s.id === 'size').select()); await pg.waitForTimeout(200);
      const big = await pg.evaluate(() => window.__vid.VID.half);
      ok('a playlist link is read; the window has Play, Back, On, Sound, Previous, Next, Size, Close and Room; Next moves both eyes to the next film and shows its name; Size changes the screen', pl0.list === 'PLabcdefghij012345' && pl0.lists.every((l) => l === pl0.list) && pl0.spots.join() === 'wind,play,back,fwd,sound,prev,next,size,close,room,qual,sharp,edge' && pl1.idx.join() === '1,1' && pl1.title === 'Film 1' && big > 0.5, JSON.stringify({ pl0, pl1, big }));
      await pg.evaluate(() => { VRE.store.set('vrHomeVideo', ''); VRE.store.set('vrHomeVideoSize2', 0.56); });
      await pg.evaluate(() => window.__vid.closeVideo()); await pg.waitForTimeout(100);
      const shut = await pg.evaluate(() => [!!document.getElementById('vidBox'), window.__yt.every((p) => p.calls.includes('destroy')), !!window.__home.wins.get('video')]);
      ok('Close takes the players and the window away', shut[0] === false && shut[1] === true && shut[2] === false, shut.join());
      // ---- our own "what plays next": with a key, the screen plays on from the pasted video's creator and channels like it, and learns ----
      {
        const asked = [];
        await pg.route('**/youtube/v3/**', (r) => {
          const u = new URL(r.request().url()), what = u.pathname.split('/').pop(), now = new Date().toISOString(); asked.push([what, u.searchParams.get('playlistId') || u.searchParams.get('q') || u.searchParams.get('id'), u.searchParams.get('key')]);
          const vid = (id, ch, name, title) => ({ id: { videoId: id }, snippet: { resourceId: { videoId: id }, channelId: ch, channelTitle: name, title, publishedAt: now } });
          const body = what === 'videos' ? { items: [{ snippet: { channelId: 'UCseedseedseedseedseed00', channelTitle: 'Seed Flyer', title: 'Wingsuit flying over mountains', publishedAt: now } }] }
            : what === 'playlistItems' ? { items: [vid('seedup00001', 'UCseedseedseedseedseed00', 'Seed Flyer', 'Wingsuit valley run'), vid('seedup00002', 'UCseedseedseedseedseed00', 'Seed Flyer', 'Balloon jump'), vid('seedup00003', 'UCseedseedseedseedseed00', 'Seed Flyer', 'Cliff flight')] }
            : { items: [vid('other000001', 'UCotherotherotherother00', 'Other Pilot', 'Mountains from a glider'), vid('other000002', 'UCotherotherotherother00', 'Other Pilot', 'Glider landing')] };
          setTimeout(() => r.fulfill({ contentType: 'application/json', body: JSON.stringify(body) }).catch(() => {}), global.__slowYT || 0);
        });
        const pureRec = await pg.evaluate(() => { const R = window.__vid.REC, now = Date.now(); R.forget(); R.T.ch.A = { name: 'A', w: 0, follow: true }; R.T.ch.B = { name: 'B', w: 0, follow: false }; R.T.pool.push({ id: 'a1', ch: 'A', title: 'x', at: '' }, { id: 'b1', ch: 'B', title: 'x', at: '' }, { id: 'a2', ch: 'A', title: 'x', at: '' }); R.T.seen.push('a2');
          const first = R.pick(now, 1).id; R.began(R.T.pool[1]); R.went('more', 1); const followed = R.T.ch.B.follow, wB = R.T.ch.B.w; R.went('less', 0); const out = { first, followed, wB, after: [R.T.ch.B.follow, R.T.ch.B.w], on: R.on() }; R.forget(); return out; });
        ok('choosing what plays next: a followed channel\'s unseen video beats a stranger\'s, a seen one is never chosen; More follows a channel (+2), Less unfollows it (-3); with no key it is off', pureRec.first === 'a1' && pureRec.followed === true && pureRec.wB === 2 && pureRec.after[0] === false && pureRec.after[1] === -1 && pureRec.on === false, JSON.stringify(pureRec));
        await pg.evaluate(() => { window.__yt = []; VRE.store.set('vrHomeYtKey', 'TESTKEY'); VRE.store.set('vrHomeVideo', 'https://youtu.be/seedvideo01'); window.__home.APPS.video(); }); await pg.waitForTimeout(1200);
        const r0 = await pg.evaluate(() => { const R = window.__vid.REC; return { pool: R.T.pool.map((v) => v.id), follow: Object.keys(R.T.ch).filter((k) => R.T.ch[k].follow), cur: R.st.cur && R.st.cur.id, playing: window.__yt.map((p) => p.id), spots: window.__home.wins.get('video').spec.spots.map((s) => s.id), err: R.st.err }; });
        ok('with a key, opening a pasted video asks YouTube who made it, for that creator\'s uploads (the UU list of the channel) and once for videos like it; the creator is followed and everything is lined up', asked.map((q) => q[0]).join() === 'videos,playlistItems,search' && asked[1][1] === 'UUseedseedseedseedseed00' && asked.every((q) => q[2] === 'TESTKEY') && r0.pool.length === 6 && r0.follow.join() === 'UCseedseedseedseedseed00' && r0.cur === 'seedvideo01' && r0.playing.every((p) => p === 'seedvideo01') && r0.spots.includes('more') && r0.spots.includes('less') && !r0.err, JSON.stringify({ asked, r0 }));
        await pg.evaluate(() => { Math.random = () => 0.9; window.__yt[0].finish(); }); await pg.waitForTimeout(300);
        const r1 = await pg.evaluate(() => { const R = window.__vid.REC; return { ids: window.__yt.map((p) => p.id), w: R.T.ch['UCseedseedseedseedseed00'].w, cur: R.st.cur.id }; });
        ok('when a video plays out, both eyes move on to another from the same creator, and that creator gains a point for being watched to the end', r1.ids[0] === r1.ids[1] && /^seedup/.test(r1.ids[0]) && r1.cur === r1.ids[0] && r1.w === 1, JSON.stringify(r1));
        await pg.evaluate(() => window.__home.wins.get('video').spec.spots.find((s) => s.id === 'less').select()); await pg.waitForTimeout(300);
        const r2 = await pg.evaluate(() => { const R = window.__vid.REC; return { ids: window.__yt.map((p) => p.id), w: R.T.ch['UCseedseedseedseedseed00'].w, follow: R.T.ch['UCseedseedseedseedseed00'].follow, saved: !!(VRE.store.get('vrHomeTaste', {}).ch || {})['UCseedseedseedseedseed00'] }; });
        ok('Less like this moves on at once, takes three points off the channel and unfollows it; what is learned is kept on the phone', r2.ids[0] === r2.ids[1] && r2.ids[0] !== r1.ids[0] && r2.w === -2 && r2.follow === false && r2.saved, JSON.stringify(r2));
        // an answer from YouTube that comes after the profile was cleared must not refill it
        global.__slowYT = 500;
        const late = await pg.evaluate(async () => { const R = window.__vid.REC; R.T.fetched = {}; const p = R.fill('seedvideo02'); await new Promise((r) => setTimeout(r, 100)); R.forget(); await p; await new Promise((r) => setTimeout(r, 300)); return [R.T.pool.length, Object.keys(R.T.ch).length, (VRE.store.get('vrHomeTaste', {}).pool || []).length]; });
        global.__slowYT = 0;
        ok('an answer from YouTube that arrives after the profile was cleared is dropped: the profile stays empty', late.join() === '0,0,0', late.join());
        await pg.evaluate(() => { window.__vid.closeVideo(); window.__vid.REC.forget(); VRE.store.set('vrHomeYtKey', ''); VRE.store.set('vrHomeVideo', ''); });
        // ---- the wall of videos: shelves from the profile, six cards a page, a card plays on the screen, Close comes back to the wall ----
        {
          const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
          await pg.route('**/i.ytimg.com/**', (r) => (/refuseme00/.test(r.request().url()) ? r.abort() : r.fulfill({ contentType: 'image/png', headers: { 'access-control-allow-origin': '*' }, body: PNG })));
          await pg.evaluate(() => { const K = window.__home; K.wins.closeAll(); window.__vid.REC.forget(); VRE.store.set('vrHomeVideo', ''); window.__yt = []; K.APPS.wall(); }); await pg.waitForTimeout(500);
          const w0 = await pg.evaluate(() => { const V = window.__vid.video, w = window.__home.wins.get('wall'); return { open: !!w, first: V.shelf('next').map((v) => v.id), spots: w.spec.spots.map((s) => s.id).join() }; });
          await pg.evaluate(() => window.__home.wins.get('wall').spec.spots.find((s) => s.id === 'card0').select()); await pg.waitForTimeout(900);
          const w1 = await pg.evaluate(() => ({ wall: !!window.__home.wins.get('wall'), video: window.__vid.VID.on, ids: window.__yt.map((p) => p.id) }));
          await pg.evaluate(() => window.__home.wins.get('video').spec.spots.find((s) => s.id === 'close').select()); await pg.waitForTimeout(500);
          const w2 = await pg.evaluate(() => ({ wall: !!window.__home.wins.get('wall'), video: window.__vid.VID.on }));
          ok('the wall opens with a free film to try when the profile is empty; pinching its card plays it on the screen in both eyes and puts the wall away; Close on the screen comes back to the wall', w0.open && w0.first.length === 1 && w0.spots === 'tab-next,tab-again,tab-follow,prev,next,card0,card1,card2,card3,card4,card5' && w1.wall === false && w1.video === true && w1.ids.length === 2 && w1.ids.every((i) => i === w0.first[0]) && w2.wall === true && w2.video === false, JSON.stringify({ w0, w1, w2 }));
          const w3 = await pg.evaluate(async () => { const V = window.__vid.video, R = window.__vid.REC, K = window.__home;
            const text = 'channel | 2 | follow | Maker One | UCmakerone00000000000000\n' + [1, 2, 3, 4, 5, 6, 7].map((n) => 'video | ' + (n <= 2 ? 'seen' : 'new') + ' | wallvideo0' + n + ' | UCmakerone00000000000000 | 2026-11-2' + n + ' | Film number ' + n).join('\n') + '\nvideo | new | refuseme001 | | 2026-11-01 | A picture the phone refuses\n';
            R.fromText(text); const w = K.wins.get('wall'), sp = (id) => w.spec.spots.find((s) => s.id === id); w.redraw(); await new Promise((r) => setTimeout(r, 700));
            const next = V.shelf('next').map((v) => v.id), p0 = V.WALL.page; sp('next').select(); const p1 = V.WALL.page; sp('next').select(); const p2 = V.WALL.page;
            sp('tab-again').select(); const again = V.shelf('again').map((v) => v.id), tabNow = V.WALL.tab, pageNow = V.WALL.page; sp('tab-follow').select(); const follow = V.shelf('follow').length;
            sp('tab-next').select(); w.redraw(); await new Promise((r) => setTimeout(r, 500));
            let drew = true; try { w.redraw(); w.c.getContext('2d').getImageData(0, 0, 1, 1); } catch (e) { drew = String(e); }
            return { next, p: [p0, p1, p2], again, tabNow, pageNow, follow, thumbs: window.__vid.VID.log.thumbs || 0, bad: window.__vid.VID.log.thumbsBad || 0, drew }; });
          ok('the shelves come from the profile: Up next holds the six unseen (a followed maker\'s first, newest first), two pages that go round; Watch again the two seen; Following all of that maker\'s; pictures are loaded for the cards shown, and one the phone refuses leaves a plain card and no harm', w3.next.length === 6 && w3.next[0] === 'wallvideo07' && w3.next[5] === 'refuseme001' && w3.p.join() === '0,0,0' && w3.again.length === 2 && w3.tabNow === 'again' && w3.pageNow === 0 && w3.follow === 7 && w3.thumbs >= 5 && w3.drew === true, JSON.stringify(w3));
          // a pasted playlist becomes cards, in its order; and a card plays that one video, not the playlist from wherever YouTube had got to
          await pg.evaluate(() => { const K = window.__home; K.wins.closeAll(); window.__vid.REC.forget(); window.__yt = []; VRE.store.set('vrHomeVideo', 'https://www.youtube.com/watch?v=listvid0002&list=PLwalltest00001'); K.APPS.wall(); }); await pg.waitForTimeout(1500);
          const pl = await pg.evaluate(() => { const V = window.__vid.video; return { next: V.shelf('next').map((v) => v.id), helpersLeft: document.querySelectorAll('.fakeYT').length, said: window.__vid.VID.log.list }; });
          await pg.evaluate(() => { window.__yt = []; const V = window.__vid.video, i = V.shelf('next').findIndex((v) => v.id === 'listvid0003'); window.__home.wins.get('wall').spec.spots.find((s) => s.id === 'card' + i).select(); }); await pg.waitForTimeout(900);
          const pl2 = await pg.evaluate(() => ({ ids: window.__yt.map((p) => p.id), lists: window.__yt.map((p) => p.list), auto: window.__vid.VID.auto, next: window.__vid.video.shelf('next').map((v) => v.id) }));
          ok('a pasted playlist link fills the wall with the playlist\'s videos in the playlist\'s own order, read from a player made out of sight and thrown away; picking a card plays that very video in both eyes with no playlist handed to YouTube', pl.next.join() === 'listvid0001,listvid0002,listvid0003,listvid0004' && pl.helpersLeft === 0 && /4 videos/.test(pl.said) && pl2.ids.join() === 'listvid0003,listvid0003' && pl2.lists.every((l) => l === '') && pl2.auto === true && pl2.next.indexOf('listvid0003') < 0, JSON.stringify({ pl, pl2 }));
          await pg.evaluate(() => { window.__home.wins.closeAll(); window.__vid.closeVideo(true); window.__vid.REC.forget(); VRE.store.set('vrHomeVideo', ''); window.__yt = []; });
        }
        // ---- with no key: the profile is built from what the player says, plays on from the profile's own links, and goes out and back as a text file ----
        await pg.evaluate(() => { window.__yt = []; VRE.store.set('vrHomeVideo', 'https://youtu.be/nokeyvideo1'); window.__home.APPS.video(); }); await pg.waitForTimeout(1500);
        const k0 = await pg.evaluate(() => { const R = window.__vid.REC; return { pool: R.T.pool.map((v) => [v.id, v.title, v.chName]), spots: window.__home.wins.get('video').spec.spots.map((s) => s.id).join() }; });
        ok('with no key, the video being watched goes into the profile with its name and maker, as the player gives them', k0.pool.length === 1 && k0.pool[0][0] === 'nokeyvideo1' && k0.pool[0][1] === 'Film 0' && k0.pool[0][2] === 'Stub Author' && /more/.test(k0.spots), JSON.stringify(k0));
        const k1 = await pg.evaluate(() => { const R = window.__vid.REC; R.began(R.st.cur); R.went('more', 1); const text = R.toText(); const got = R.fromText(text + 'https://www.youtube.com/watch?v=addedlink01\nhttps://youtu.be/addedlink02\nnot a link\n'); return { text, got, pool: R.T.pool.map((v) => v.id), ch: R.T.ch['name:Stub Author'], seen: R.T.seen.slice(), next: R.pick(Date.now(), 1).id }; });
        ok('the profile goes out as plain text and comes back the same, with links added at its end lined up as new: channel, points and follow kept; seen stays seen', /^VR Portal video profile\n/.test(k1.text) && /channel \| 2 \| follow \| Stub Author \| name:Stub Author/.test(k1.text) && /video \| seen \| nokeyvideo1 \| name:Stub Author \| \d{4}-\d\d-\d\d \| Film 0/.test(k1.text) && k1.got.channels === 1 && k1.got.videos === 1 && k1.got.links === 2 && k1.pool.join() === 'nokeyvideo1,addedlink01,addedlink02' && k1.ch.follow === true && k1.ch.w === 2 && k1.seen.join() === 'nokeyvideo1' && /^addedlink/.test(k1.next), JSON.stringify(k1).slice(0, 900));
        await pg.evaluate(() => { Math.random = () => 0.9; window.__yt[0].finish(); }); await pg.waitForTimeout(300);
        const k2 = await pg.evaluate(() => window.__yt.map((p) => p.id));
        ok('with no key, when a video plays out both eyes move on to a link from the profile', k2[0] === k2[1] && /^addedlink/.test(k2[0]), k2.join());
        await pg.evaluate(() => { window.__vid.closeVideo(); window.__vid.REC.forget(); VRE.store.set('vrHomeVideo', ''); });
      }
    }
    // the Low Power Mode warning: told from the beat of the pictures, shown on the start page
    const lp = await pg.evaluate(() => { const L = window.__lpm, steady = (ms, n) => Array.from({ length: n }, (_, i) => ms + (i % 3) - 1), el = document.getElementById('lpm');
      const out = { half: L.from(steady(33.3, 45)), full: L.from(steady(16.7, 90)), mixed: L.from(steady(33.3, 40).concat(steady(16.7, 10))), few: L.from(steady(33.3, 8)), slow: L.from(steady(52, 30)) };
      L.show(true); out.shown = !el.hidden && /Low Power Mode/.test(el.textContent) && /Settings/.test(el.textContent); L.show(false); out.hidden = el.hidden; return out; });
    ok('Low Power Mode is told from the beat of the pictures (a steady 30 a second and none sooner; not 60, not a mix, not too few to judge, not merely slow), and the start page then shows the warning with where to switch it off', lp.half === true && lp.full === false && lp.mixed === false && lp.few === false && lp.slow === false && lp.shown && lp.hidden, JSON.stringify(lp));
    // the camera box cannot stay unticked from one showing of the page to the next
    const box = await pg.evaluate(async () => { const b = document.getElementById('useCam'); b.checked = false; window.dispatchEvent(new Event('pageshow')); return [b.checked, window.__home.sh.S.camAsked]; });
    ok('the camera box is ticked afresh each time the page is shown (a stray untick does not outlive the visit), and the room knows a camera was asked for at Start', box[0] === true && box[1] === true, box.join());
    // getting the newest version: the site is asked what it has, and a refresh fetches every part anew
    const fr = await pg.evaluate(async () => {
      const n = await window.__fresh.newest(), seen = [], f = window.fetch; let reloaded = 0;
      window.fetch = (u, o) => { seen.push([String(u), o && o.cache]); return f(u, o); };
      await window.__fresh.fresh(() => reloaded++); window.fetch = f;
      return { n, reloaded, seen, v: VRE.version };
    });
    const got = (part) => fr.seen.some((s) => s[0].indexOf(part) >= 0 && s[1] === 'reload');
    ok('the start page can fetch the newest version: it knows it is up to date here, and a refresh fetches the page, both engines, the app list and the pages run inside anew, then reloads', fr.n.engine === fr.v && fr.n.newer === false && fr.reloaded === 1 && got('home.html') && got('v2/vr-engine.js') && got('v1/vr-engine.js') && got('apps.json') && got('Skeet-Game') && got('planetary-atlas'), JSON.stringify(fr).slice(0, 600));
    // how many hands are in view is kept: none, one, two
    const cnt = async (set) => { await pg.evaluate((s) => Object.assign(window.__fake, s), set); await pg.waitForTimeout(500); return pg.evaluate(() => [window.__home.sh.hand.count, window.__home.sh.hand.tally.slice()]); };
    const c0 = await cnt({ on: false, two: false }), c1 = await cnt({ on: true, two: false }), c2 = await cnt({ on: true, two: true }), c3 = await cnt({ on: true, two: false });
    ok('the number of hands in view is kept for every look: none, then one, then two, then one again, with a running count of each', c0[0] === 0 && c1[0] === 1 && c2[0] === 2 && c3[0] === 1 && c1[1][1] > c0[1][1] && c2[1][2] > c1[1][2] && c0[1][0] > 0, JSON.stringify([c0, c1, c2, c3]));
    // the front camera, for testing with the phone out of the viewer: the back one is closed, the front one opened, and back again
    const face = await pg.evaluate(async () => {
      const sh = window.__home.sh, old = sh.S.stream.getVideoTracks()[0];
      const f1 = await sh.cameraFace(true); const mid = { f: f1, old: old.readyState, now: sh.S.stream.getVideoTracks()[0].readyState, video: sh.vid.srcObject === sh.S.stream, which: sh.cameraFace() };
      await new Promise((r) => setTimeout(r, 1500)); mid.restarts = sh.S.camRestarts || 0;
      const front = sh.S.stream.getVideoTracks()[0];
      const f2 = await sh.cameraFace(false);
      return { mid, f2, front: front.readyState, now: sh.S.stream.getVideoTracks()[0].readyState, video: sh.vid.srcObject === sh.S.stream };
    });
    ok('the camera can be switched to the front one and back: one camera open at a time, the picture follows, the health check does not interfere', face.mid.f === true && face.mid.which === true && face.mid.old === 'ended' && face.mid.now === 'live' && face.mid.video && face.mid.restarts === 0 && face.f2 === false && face.front === 'ended' && face.now === 'live' && face.video, JSON.stringify(face));
    await pg.evaluate(() => (window.__fake.on = true)); await pg.waitForTimeout(700);
    const sees2 = await pg.evaluate(() => window.__home.sh.hand.seen);
    ok('after the switch back, the hand is still found', sees2 === true, String(sees2));
    before.gum = await pg.evaluate(() => window.__gum); // (the switch asked for a camera twice, on purpose; what follows must ask no more)
    // the way home from inside a game: look down and keep looking, or hold the button
    const goIn = async () => { await pg.evaluate(() => window.__home.sh.play('tests/fixtures/hosted.html?from=home', {})); await pg.waitForFunction(() => { const g = window.__home.sh.S.game; return g && g.shown; }, null, { timeout: 15000 }); };
    const inGame = () => pg.evaluate(() => ({ game: !!window.__home.sh.S.game, card: !document.getElementById('vreWayBox').hidden, text: (document.querySelector('.vreWay span') || {}).textContent || '', bar: (document.querySelector('.vreWay b') || { style: {} }).style.width }));
    // (the made-up motion sensors were used above, so the head is turned through them: beta 90 is level, less is looking down)
    const tilt = (down) => pg.evaluate((b) => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: b, gamma: 0 })), 90 - down);
    await goIn(); await tilt(0); await pg.waitForTimeout(400);
    const hint = await inGame();
    ok('in a game, a card in each eye says how to get home', hint.game && hint.card && /look down at your feet, or hold the button/.test(hint.text) && (await pg.evaluate(() => document.querySelectorAll('.vreWay').length)) === 2, JSON.stringify(hint));
    await tilt(30); await pg.waitForTimeout(1900);
    const glance = await inGame();
    await tilt(60); await pg.waitForTimeout(700);
    const mid = await inGame();
    await tilt(0); await pg.waitForTimeout(400);
    const gaveUp = await inGame();
    ok('looking down a little does nothing; looking at your feet starts "Going home" with a bar; looking up again cancels it', glance.game && !/Going home/.test(glance.text) && mid.game && /Going home/.test(mid.text) && parseInt(mid.bar) > 20 && parseInt(mid.bar) < 80 && gaveUp.game && !/Going home/.test(gaveUp.text), JSON.stringify([glance.text, mid.text, mid.bar, gaveUp.text]));
    await tilt(60); await pg.waitForTimeout(1900); await pg.waitForFunction(() => !window.__home.sh.S.game, null, { timeout: 5000 }).catch(() => {}); await pg.waitForTimeout(200); /* (the bar is filled picture by picture: on a slow machine 1.9 s had it at 93%, so the check waits for it, up to five seconds more) */
    const home1 = await inGame();
    ok('keep looking at your feet for a second and a half and you are home', !home1.game && !home1.card && (await pg.evaluate(() => document.querySelectorAll('iframe').length)) === 0, JSON.stringify(home1));
    const camAfter = await pg.evaluate(() => { const sh = window.__home.sh; return [sh.S.stream.getVideoTracks()[0].readyState, sh.vid.srcObject === sh.S.stream, window.__gum]; });
    ok('...with the camera still on, and not asked for again', camAfter[0] === 'live' && camAfter[1] === true && camAfter[2] === before.gum, camAfter.join());
    await tilt(0); await goIn();
    await pg.frameLocator('iframe').locator('body').dispatchEvent('pointerdown'); await pg.waitForTimeout(600);
    await pg.frameLocator('iframe').locator('body').dispatchEvent('pointerup'); await pg.waitForTimeout(300);
    const tap = await inGame();
    await pg.frameLocator('iframe').locator('body').dispatchEvent('pointerdown'); await pg.waitForTimeout(1900);
    const home2 = await inGame();
    ok('a short press of the button is the game\'s own; holding it for a second and a half goes home', tap.game && !home2.game, JSON.stringify([tap.game, home2.game]));
    // VRE_HOST.lookDown (2.38.0, asked for by the Sky viewer, where looking down is looking at the lower sky): a hosted page may say that looking at your feet is not the way home from it
    {
      const inFrame = (fn) => pg.frameLocator('iframe').locator('body').evaluate(fn);
      await tilt(0); await goIn();
      const said = await inFrame(() => [typeof VRE.host.lookDown, VRE.host.lookDown(false), VRE.host.lookDown(), VRE.host.lookDown(null)]);
      await pg.waitForTimeout(400); const hint2 = await inGame();
      ok('a page run inside the home may switch off "look down to go home" for itself (it is told what is now in force); the card then says only to hold the button', said[0] === 'function' && said[1] === false && said[2] === false && said[3] === false && hint2.card && /To go home: hold the button/.test(hint2.text) && !/look down/.test(hint2.text), JSON.stringify([said, hint2.text]));
      await tilt(60); await pg.waitForTimeout(1900); const stay = await inGame();
      ok('...and then looking at your feet for well over a second and a half leaves the page open, with no "Going home"', stay.game && !/Going home/.test(stay.text), JSON.stringify(stay));
      const gumL = await pg.evaluate(() => window.__gum);
      await pg.frameLocator('iframe').locator('body').dispatchEvent('pointerdown'); await pg.waitForTimeout(1900); const heldHome = await inGame();
      const camL = await pg.evaluate(() => { const sh = window.__home.sh; return [sh.S.stream.getVideoTracks()[0].readyState, sh.vid.srcObject === sh.S.stream, document.querySelectorAll('iframe').length, window.__gum]; });
      ok('...while holding the button still goes home, the page gone and the camera still on and not asked for again', !heldHome.game && camL[0] === 'live' && camL[1] === true && camL[2] === 0 && camL[3] === gumL, JSON.stringify([heldHome.game, camL]));
      await tilt(0); await goIn(); const fresh = await inFrame(() => VRE.host.lookDown()); await pg.waitForTimeout(300); const hint3 = await inGame();
      await tilt(60); await pg.waitForTimeout(1900); const home3 = await inGame();
      ok('the next page run begins with looking down as the way home again: the card says so, and it works', fresh === true && /look down at your feet, or hold the button/.test(hint3.text) && !home3.game, JSON.stringify([fresh, hint3.text, home3.game]));
      await tilt(0); await goIn(); await pg.evaluate(() => { window.__stale = window.VRE_HOST; window.VRE_HOST.back(); }); await pg.waitForTimeout(300);
      await goIn(); const stale = await pg.evaluate(() => [window.__stale.lookDown(false), window.VRE_HOST.lookDown(), window.__stale === window.VRE_HOST]);
      await tilt(60); await pg.waitForTimeout(1900); const home4 = await inGame();
      ok('a page that has already gone cannot switch it off for the one now running', stale[0] === true && stale[1] === true && stale[2] === false && !home4.game, JSON.stringify([stale, home4.game]));
      await tilt(0); await pg.evaluate(() => { delete window.__stale; }); await pg.waitForTimeout(200);
    }
    const far = await pg.evaluate(() => [window.__home.sh.canHost('../Skeet-Game/'), window.__home.sh.canHost('https://example.org/game/')]);
    ok('only a page of this same site is run inside; any other is opened the ordinary way', far[0] === true && far[1] === false, far.join());
  }
  {
    await pg.evaluate(() => { const o = window.__home.home.order(); VRE.store.set('vrHomeOrder', [o[2], o[0], o[1]].concat(o.slice(3))); VRE.store.set('vrHomeBackdrop', 'heather'); });
    const p2 = await pg.context().newPage();
    await p2.route('**/three.min.js', (r) => r.fulfill({ path: threeJs(), contentType: 'text/javascript' }));
    await p2.goto(base + '/home.html?stereo=1', { waitUntil: 'load' }); await p2.waitForFunction(() => window.__home && window.__home.home);
    const kept = await p2.evaluate(() => [window.__home.home.order().slice(0, 3).join(' | '), VRE.store.get('vrHomeOrder', []).slice(0, 3).join(' | ')]);
    ok('on the next visit the tiles are in the order they were left in', kept[0] === kept[1] && kept[0].length > 5, kept.join(' // '));
    const scene2 = await p2.evaluate(() => { const K = window.__home; return [K.SCENE.now, K.pass.sky.material.type, K.pass.sky.material.userData.backdrop || '', K.SCENE.label()]; });
    ok('on the next visit the scene chosen is the one shown (Waves in Heather, kept on the phone)', scene2.join() === 'heather,ShaderMaterial,heather,Scene: Waves, Heather', scene2.join());
    await p2.close(); await pg.evaluate(() => { VRE.store.set('vrHomeOrder', []); VRE.store.set('vrHomeBackdrop', 'sky'); });
  }
  await pg.click('#vreExit'); await pg.waitForTimeout(200);
  const rep = await pg.textContent('#report');
  ok('the report says which lettering was used', /Lettering: Inter \(shipped with the page\)/.test(rep), (rep.match(/Lettering:[^\n]*/) || [''])[0]);
  ok('the report gives the screen as it was measured in the room (852 by 393 here), not as it is when the report is made', /Screen 852x393 points while in the room/.test(rep), (rep.match(/Screen[^;]*/) || [''])[0]);
  ok('after Exit a report is written: engine, pictures, camera, hand finder, picks, errors', /engine 2\./.test(rep) && /Pictures: \d+ a second at the end, \d+ on average/.test(rep) && /A picture takes [\d-]+ ms when the hand is looked for/.test(rep) && /Hand finder: (graphics chip|processor)/.test(rep) && /Picking: \d+ tiles moved, \d+ picks/.test(rep) && /Errors: none/.test(rep), rep.slice(0, 300));
  await pg.context().close();

  // ---- with no hand in sight, the tile straight ahead when the room first shows must not launch itself; a tile the ring is brought to still does ----
  {
    const ctx = await browser.newContext({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 2, permissions: ['camera'] });
    const pr = await ctx.newPage(); const rerr = []; pr.on('pageerror', (e) => rerr.push(e.message));
    await pr.route('**/three.min.js', (r) => r.fulfill({ path: threeJs(), contentType: 'text/javascript' }));
    await pr.route('**/vision_bundle.mjs*', (r) => r.fulfill({ path: path.join(__dirname, 'fake-hands-v2.mjs'), contentType: 'text/javascript' }));
    await pr.addInitScript(() => { try { delete DeviceOrientationEvent.requestPermission; } catch (e) {} window.__fake = { on: false }; });
    await pr.goto(base + '/home.html?stereo=1', { waitUntil: 'load' });
    await pr.waitForFunction(() => window.__home && window.__home.home); await start(pr, '__home');
    // (with the tiles in groups of four none is straight ahead at Start, so the ring begins on nothing; the case this guards is a tile that is under the ring without the ring having been brought to it, so the tiles are turned until one is)
    const start0 = await pr.evaluate(() => { const K = window.__home, P = K.sh.pointer.state; return !!P.hover; });
    // (the QC review, 30 Nov: straight ahead is a gap little over a degree wide between two tiles; a head merely held still sways across an edge, and with no hand in view the tile then opened itself)
    await pr.waitForTimeout(3700);
    const sway = [];
    for (const d of [[1.2, -1.2], [1.2, -2.45], [1.9, -2.45], [0, 0]]) { /* (2.50.0: the tools are six, so straight ahead is a gap between two of them: the head drifts down beside the gap in two small moves) */ /* (level is a heading's band, 2.3 degrees clear of the rows above and below: a nod of just under two and a half degrees comes onto the edge of the tile below, and is less than the turn that counts as bringing the ring there) */ await pr.evaluate(([y, pch]) => window.__home.sh.head.test.look(y, pch), d); await pr.waitForTimeout(2300); sway.push(await pr.evaluate(() => { const K = window.__home, P = K.sh.pointer.state; return { on: !!P.hover, armed: !!P.armed, wins: K.wins.list.length, paint: K.paint.on, game: !!K.sh.S.game, tiles: K.home.shown }; })); }
    ok('with no hand in sight, a head that only sways (a nod of two and a half degrees, a degree to the side) comes onto a tile\'s edge but opens nothing, however long it stays', sway[0].on === false && sway[1].on === true && sway[2].on === true && sway[3].on === false && sway.every((q) => !q.armed && q.wins === 0 && !q.paint && !q.game && q.tiles), JSON.stringify(sway));
    await pr.evaluate(() => { const K = window.__home, ic = K.home.icons[4], f = new THREE.Vector3(); K.sh.camera.getWorldDirection(f); K.home.group.quaternion.setFromUnitVectors(ic.holder.position.clone().normalize(), f); K.home.group.updateMatrixWorld(true); /* (the whole set of tiles is turned until one of them is where the ring points) */ }); await pr.waitForTimeout(500);
    const at0 = await pr.evaluate(() => { const K = window.__home, P = K.sh.pointer.state; return { hover: !!P.hover, mode: P.mode }; });
    await pr.waitForTimeout(6000);
    const rest = await pr.evaluate(() => { const K = window.__home, P = K.sh.pointer.state; return { wins: K.wins.list.map((w) => w.id).join(), tiles: K.home.shown, hover: !!P.hover, mode: P.mode, video: !!window.__vid.VID.on }; });
    ok('at Start the ring is on no tile (level falls on a heading, between two rows); and with no hand in sight, a tile that comes to be under the ring without the ring having been brought to it is not opened by resting: six seconds on, nothing has opened, and the tiles are still there', start0 === false && at0.hover === true && rest.hover === true && rest.mode === 'dwell' && rest.wins === '' && rest.tiles === true && rest.video === false, JSON.stringify({ at0, rest }));
    await lookAt(pr, '__home', "K.home.icons.find((i) => i.app.app === 'surroundings').mesh"); await pr.waitForTimeout(1700);
    const went = await pr.evaluate(() => window.__home.wins.list.map((w) => w.id).join());
    ok('a tile the ring is brought to and rested on is still picked, as before', went === 'surroundings' && rerr.length === 0, went + rerr.join());
    // slipping off the tile's edge for an instant does not undo having been brought to it; and tiles that come back under a still ring do not launch
    await pr.evaluate(() => { const w = window.__home.wins.get('surroundings'); if (w) w.close(); }); await pr.waitForTimeout(1900); /* (long enough that a held-up picture while the window was put up or taken down, after which nothing may be armed for a second and a half, is over: on GitHub's machine 300 ms was not) */
    await lookAt(pr, '__home', "K.home.icons.find((i) => i.app.app === 'settings').mesh"); await pr.waitForTimeout(300);
    await pr.evaluate(() => { const P = window.__home.sh.pointer.state; window.__keepT = P.armedT; }); // (the ring is on About, brought there)
    await lookAt(pr, '__home', "K.home.icons.find((i) => i.app.app === 'settings').mesh", 0.01, 0); await pr.waitForTimeout(1500);
    const slipSt = await pr.evaluate(() => { const K = window.__home, P = K.sh.pointer.state, nm = (x) => (x ? (K.home.icons.find((i) => i.target === x || i.t === x) || { app: { app: 'other' } }).app.app : null); return { hover: !!P.hover, armed: P.armed, armedT: !!P.armedT, same: P.armedT === P.hover, spentIsHover: P.spent === P.hover, moved: P.movedAt ? Math.round(performance.now() - P.movedAt) : null, mode: P.mode, fill: +P.fill.toFixed(2), cool: Math.round(P.cool - performance.now()), down: !!P.down, carry: !!P.carry, tiles: K.home.shown }; });
    const slip = await pr.evaluate(() => window.__home.wins.list.map((w) => w.id).join());
    await pr.evaluate(() => { const w = window.__home.wins.get('settings'); if (w) w.close(); }); await pr.waitForTimeout(3500);
    const back = await pr.evaluate(() => ({ wins: window.__home.wins.list.map((w) => w.id).join(), tiles: window.__home.home.shown, hover: !!window.__home.sh.pointer.state.hover }));
    ok('a small shift of the ring on the tile it was brought to still picks it; and when that window closes and the tiles come back under the still ring, nothing launches again', slip === 'settings' && back.wins === '' && back.tiles === true, JSON.stringify({ slip, back, slipSt }));
    // ---- the QC bot's cases (29 Nov): the view jumping of itself must arm nothing; a slow, careful approach must still pick ----
    const opened = () => pr.evaluate(() => window.__home.wins.list.map((w) => w.id).join());
    const closeAll = () => pr.evaluate(() => { window.__home.wins.closeAll(); });
    const dirOf = (app) => pr.evaluate((a) => { const o = window.__home.home.icons.find((i) => i.app.app === a || i.app.name === a).mesh; o.updateWorldMatrix(true, false); const q = new THREE.Vector3().applyMatrix4(o.matrixWorld).normalize(); return [-Math.atan2(q.x, -q.z) * 57.29578, Math.asin(q.y) * 57.29578]; }, app);
    const look = (y, pch) => pr.evaluate(([yy, pp]) => window.__home.sh.head.test.look(yy, pp), [y, pch]);
    await closeAll(); await pr.waitForTimeout(400); await look(70, 40); await pr.waitForTimeout(700); // off in empty space
    // (1) back after a pause (as when a game hands back): the first picture finds the ring on a tile it did not come to
    const st1 = await dirOf('surroundings');
    await pr.evaluate(() => { window.__home.sh.pointer.state.updAt -= 5000; }); await look(st1[0], st1[1]); await pr.waitForTimeout(3200);
    const q1 = await opened();
    // (2) straight ahead set again, and the view lands on a tile
    await look(70, 40); await pr.waitForTimeout(700);
    await pr.evaluate(([y, pch]) => { const sh = window.__home.sh; sh.head.recenter(); sh.head.test.look(y, pch); }, st1); await pr.waitForTimeout(3200);
    const q2 = await opened(), jumpedSeen = await pr.evaluate(() => window.__home.sh.pointer.state.noArm > 0);
    ok('the view jumping of itself arms nothing: back after a pause with the ring on a tile, and straight ahead set again onto a tile, three seconds each, and nothing has opened', q1 === '' && q2 === '' && jumpedSeen, JSON.stringify({ q1, q2 }));
    // (3) a slow, careful approach from empty space onto a tile (about four degrees a second) is picked
    await look(70, 40); await pr.waitForTimeout(2200);
    // (down onto a tile of the top row from the empty space above it, so no other tile lies on the way)
    const top = await dirOf('Skeet VR');
    for (let i = 14; i >= 0; i--) { await look(top[0], top[1] + i * 0.9); await pr.waitForTimeout(220); }
    await pr.waitForTimeout(1500);
    const q3 = await opened();
    ok('a slow, careful approach onto a tile, four degrees a second, is picked when the ring rests there', q3 === 'card', q3);
    await closeAll();
    // ---- room measure: the distance to a corner from how far below level its foot is seen, and the wall between two ----
    {
      await look(90, 0); await pr.waitForTimeout(300); // (the window opens where you are looking: off to one side here, clear of the corners to be marked)
      await pr.evaluate(() => { window.__fake.on = true; window.__fake.pinch = false; const R = window.__home.ROOM; R.pts.length = 0; R.h = 1.2; window.__home.APPS.room(); window.__home.home.group.quaternion.set(0, 0, 0, 1); window.__home.home.show(false); /* (the tiles are away while a window is open, as they are when it is opened from its tile) */ }); await pr.waitForTimeout(900);
      const mark = async (yaw, down) => { await look(yaw, -down); await pr.waitForTimeout(250); await pinch(pr, true); await pinch(pr, false); await pr.waitForTimeout(200); };
      const DOWN = Math.atan(1.2 / 3) * 180 / Math.PI; // 21.8 degrees below level is three metres off, from 1.2 m up
      await mark(0, DOWN); await mark(-60, DOWN); await mark(-120, DOWN);
      const m1 = await pr.evaluate(() => { const R = window.__home.ROOM; return { d: R.pts.map((q) => q.d), walls: R.walls(), area: R.area(), posts: R.posts.length }; });
      await mark(-30, -5); // above level: no floor there
      const m2 = await pr.evaluate(() => window.__home.ROOM.pts.length);
      await pr.evaluate(() => { const s = window.__home.wins.get('room').spec.spots.find((x) => x.id === 'higher'); s.select(); s.select(); }); await pr.waitForTimeout(200);
      const m3 = await pr.evaluate(() => { const R = window.__home.ROOM; return { h: R.h, d: R.pts.map((q) => q.d), kept: (VRE.store.get('vrRoom', {}).pts || []).length }; });
      await pr.evaluate(() => window.__home.wins.get('room').close()); await pr.waitForTimeout(300);
      const m4 = await pr.evaluate(() => ({ posts: window.__home.ROOM.posts.length, on: window.__home.ROOM.on, tiles: window.__home.home.shown }));
      const nr = (a, b, tol) => Math.abs(a - b) <= tol;
      ok('room measure: from 1.2 m up, the foot of a corner seen 21.8 degrees below level is 3 m off; two such, 60 degrees apart, are 3 m from each other; three enclose 3.9 square metres; a gold post stands at each; aiming above level marks nothing', m1.d.length === 3 && m1.d.every((d) => nr(d, 3, 0.03)) && m1.walls.every((w) => nr(w, 3, 0.05)) && nr(m1.area, 3.9, 0.1) && m1.posts === 3 && m2 === 3, JSON.stringify({ m1, m2 }));
      ok('raising the eye height by 10 cm moves every mark out in proportion (3.25 m) and it is all kept; closing the window takes the posts away and brings the tiles back', nr(m3.h, 1.3, 0.001) && m3.d.every((d) => nr(d, 3.25, 0.03)) && m3.kept === 3 && m4.posts === 0 && m4.on === false && m4.tiles === true, JSON.stringify({ m3, m4 }));
      // (the QC review: with no hand, resting the ring flipped one switch and then no other in that window until the ring had left it and come back)
      {
        await pr.evaluate(() => { window.__fake.on = false; window.__fake.pinch = false; const K = window.__home; K.wins.closeAll(); K.FLOOR.on = false; K.DEPTH.on = false; }); await look(0, 0); await pr.waitForTimeout(3400);
        await pr.evaluate(() => { const K = window.__home; K.APPS.settings(); K.home.show(false); K.dock.show(true); /* (as when Settings is opened from its tile: the tiles step aside, so none lies behind the window) */ }); await pr.waitForTimeout(700);
        const spotAt = (id) => pr.evaluate((id) => { const w = window.__home.wins.get('settings'), sp = w.spec.spots.find((x) => x.id === id); return [(sp.x + sp.w / 2) / w.c.width * w.w - w.w / 2, w.h / 2 - (84 + sp.y + sp.h / 2) / w.c.height * w.h]; }, id);
        const restOn = async (id) => { const at = await spotAt(id); await look(40, 20); await pr.waitForTimeout(300); await lookAt(pr, '__home', "K.wins.get('settings').panel", at[0], at[1]); await pr.waitForTimeout(1700); };
        const slideTo = async (id) => { const at = await spotAt(id); await lookAt(pr, '__home', "K.wins.get('settings').panel", at[0], at[1]); await pr.waitForTimeout(1700); };
        await restOn('set12'); const z1 = await pr.evaluate(() => ({ floor: window.__home.FLOOR.on, depth: window.__home.DEPTH.on, mode: window.__home.sh.pointer.state.mode }));
        await slideTo('set03'); const z2 = await pr.evaluate(() => ({ floor: window.__home.FLOOR.on, depth: window.__home.DEPTH.on }));
        await pr.waitForTimeout(2500); const z3 = await pr.evaluate(() => ({ depth: window.__home.DEPTH.on }));
        ok('with no hand, resting the ring on one switch flips it, and moving on to another switch in the same window and resting there flips that one too, without leaving the window; staying on it does not flip it back', z1.mode === 'dwell' && z1.floor === true && z1.depth === false && z2.floor === true && z2.depth === true && z3.depth === true, JSON.stringify([z1, z2, z3]));
        await pr.evaluate(() => { const K = window.__home; K.FLOOR.on = false; K.DEPTH.on = false; K.DEPTH.apply(); VRE.store.set('vrHomeFloor', false); VRE.store.set('vrHomeDepth', false); K.wins.closeAll(); K.dock.icons[0].target.on.select(); window.__fake.on = true; }); await look(0, 0); await pr.waitForTimeout(400);
      }
      await pr.evaluate(() => { const R = window.__home.ROOM; R.pts.length = 0; R.h = 1.2; VRE.store.set('vrRoom', { h: 1.2, pts: [] }); window.__fake.on = false; });
    }
    await ctx.close();
  }
  // ---- the older versions kept on the site: each a whole copy that starts by itself, linked from the start page by plain links ----
  {
    const kept = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'older', 'index.json'), 'utf8')), homeNow = fs.readFileSync(path.join(__dirname, '..', 'home.html'), 'utf8');
    const files = kept.every((e) => ['home.html', 'apps.json', 'v2/vr-engine.js'].every((f) => fs.existsSync(path.join(__dirname, '..', 'older', e.ver, f))));
    const linked = kept.every((e) => homeNow.includes(`<a href="older/${e.ver}/home.html">${e.ver}</a>`)), dirs = fs.readdirSync(path.join(__dirname, '..', 'older')).filter((d) => d !== 'index.json').sort().join();
    ok('two or three older versions are kept, each with its page, its list of apps and its engine, and the start page links to each with a plain link', kept.length >= 2 && kept.length <= 3 && files && linked && dirs === kept.map((e) => e.ver).sort().join(), JSON.stringify(kept.map((e) => e.ver)) + ' ' + dirs);
    const ran = [];
    for (const e of kept) {
      const ctx = await browser.newContext({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 1, permissions: ['camera'] });
      const po = await ctx.newPage(); const oerr = []; po.on('pageerror', (x) => oerr.push(x.message));
      await po.route('**/three.min.js', (r) => r.fulfill({ path: threeJs(), contentType: 'text/javascript' }));
      await po.route('**/vision_bundle.mjs*', (r) => r.fulfill({ path: path.join(__dirname, 'fake-hands-v2.mjs'), contentType: 'text/javascript' }));
      await po.addInitScript(() => { try { delete DeviceOrientationEvent.requestPermission; } catch (x) {} window.__fake = { on: true, pinch: false }; });
      await po.goto(base + '/older/' + e.ver + '/home.html?stereo=1', { waitUntil: 'load' });
      let got = { ver: '', on: false, tiles: 0, notice: false, inside: '' };
      try {
        await po.waitForFunction(() => window.__home && window.__home.home, null, { timeout: 15000 }); await start(po, '__home');
        got = await po.evaluate(() => ({ ver: VRE.version, on: window.__home.sh.S.on, tiles: window.__home.home.icons.length, notice: /older copy/.test(document.getElementById('setup').textContent) && !!document.querySelector('#setup a[href="../../home.html"]'), inside: (window.__home.list.apps.find((a) => a.inside) || {}).url || '' }));
      } catch (x) { oerr.push(String(x).slice(0, 120)); }
      ran.push({ want: e.ver, got, errs: oerr.length });
      await ctx.close();
    }
    ok('each older copy opens and starts by itself with its own engine, says on its start page that it is an older copy with the way back, and still reaches the games from where it sits', ran.every((r) => r.got.ver === r.want && r.got.on && r.got.tiles >= 9 && r.got.notice && r.got.inside.indexOf('../../../') === 0 && r.errs === 0), JSON.stringify(ran));
  }
  // ---- a sideways page whose browser says it is upright (an iPhone page opened from the home screen icon, phone already on its side) ----
  {
    const ctx = await browser.newContext({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, permissions: ['camera'] });
    const pl = await ctx.newPage(); const lerr = []; pl.on('pageerror', (e) => lerr.push(e.message));
    await pl.route('**/three.min.js', (r) => r.fulfill({ path: threeJs(), contentType: 'text/javascript' }));
    await pl.route('**/vision_bundle.mjs*', (r) => r.fulfill({ path: path.join(__dirname, 'fake-hands-v2.mjs'), contentType: 'text/javascript' }));
    await pl.addInitScript(() => { try { delete DeviceOrientationEvent.requestPermission; } catch (e) {} window.__fake = { on: false };
      Object.defineProperty(window, 'innerWidth', { configurable: true, get: () => 393 }); Object.defineProperty(window, 'innerHeight', { configurable: true, get: () => 852 }); });
    await pl.goto(base + '/home.html', { waitUntil: 'load' });
    await pl.waitForFunction(() => window.__home); await pl.click('#go'); await pl.waitForFunction(() => window.__home.sh.S.on);
    await pl.evaluate(() => { for (let i = 0; i < 3; i++) window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 0, gamma: -90 })); });
    await pl.waitForTimeout(300);
    const lie = await pl.evaluate(() => { const v = document.getElementById('vreView').getBoundingClientRect(), S = window.__home.sh.S; return { said: [innerWidth, innerHeight], measured: VRE.pageSize(true), turned: S.turned, rot: S.rot, ready: S.ready, vw: v.width, vh: v.height }; });
    ok('a sideways page whose browser claims it is upright is still drawn sideways: the page is measured, not asked (not turned, full width, the eyes side by side)', lie.said[0] === 393 && lie.measured[0] === 852 && lie.measured[1] === 393 && lie.turned === false && lie.rot === 0 && lie.ready && near(lie.vw, 852, 1) && near(lie.vh, 393, 1) && lerr.length === 0, JSON.stringify(lie) + lerr.join());
    await ctx.close();
  }
  // ---- rotation lock: an upright page with the phone on its side. The line between the eyes must turn with the view ----
  {
    const ctx = await browser.newContext({ viewport: { width: 393, height: 852 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true, permissions: ['camera'] }); // an iPhone 15 Pro's screen
    const pt = await ctx.newPage(); const perr = []; pt.on('pageerror', (e) => perr.push(e.message));
    await pt.route('**/three.min.js', (r) => r.fulfill({ path: threeJs(), contentType: 'text/javascript' }));
    await pt.route('**/vision_bundle.mjs*', (r) => r.fulfill({ path: path.join(__dirname, 'fake-hands-v2.mjs'), contentType: 'text/javascript' }));
    await pt.addInitScript(() => { try { delete DeviceOrientationEvent.requestPermission; } catch (e) {} window.__fake = { on: false };
      // (the page's "resize" listeners can be switched off from here, to play a browser that does not say the page changed shape)
      const add = window.addEventListener; window.addEventListener = function (t, f, o) { return add.call(this, t, t === 'resize' ? (e) => { if (!window.__noResize) f(e); } : f, o); }; });
    await pt.goto(base + '/home.html', { waitUntil: 'load' });
    await pt.waitForFunction(() => window.__home); await pt.click('#go'); await pt.waitForFunction(() => window.__home.sh.S.on);
    // the phone lying on its side: its right-hand edge points up
    await pt.evaluate(() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 0, gamma: -90 })));
    await pt.waitForTimeout(300);
    const box = await pt.evaluate(() => { const m = document.getElementById('vreMid').getBoundingClientRect(), v = document.getElementById('vreView').getBoundingClientRect(), S = window.__home.sh.S; return { turned: S.turned, rot: S.rot, mw: m.width, mh: m.height, my: m.top + m.height / 2, vy: v.top + v.height / 2, vw: v.width, vh: v.height }; });
    ok('rotation lock: the view is turned a quarter, and the line between the eyes turns with it (across the page, at its middle)', box.turned && Math.abs(box.rot) === 90 && box.mw > 300 && box.mh < 4 && near(box.my, 426, 2) && near(box.vw, 393, 1) && near(box.vh, 852, 1), JSON.stringify(box));
    fs.mkdirSync(OUT, { recursive: true }); await pt.waitForTimeout(3600); await pt.screenshot({ path: path.join(OUT, 'v2-home-turned.png') });
    // VRE.orient (the atlas's way of reading the phone's turning) tells the same quarter turn as the home's own head does
    const ori = await pt.evaluate(() => { const turns = [], o = VRE.orient({ onTurn: (r) => turns.push(r) }); o.handle({ alpha: 0, beta: 0, gamma: -90 }); o.handle({ alpha: 0, beta: 0, gamma: -90 }); return { rot: o.rot, turns, home: window.__home.sh.S.rot }; });
    ok('orient: on an upright page with the phone on its side it reports the same quarter turn as the home screen, and says so once', Math.abs(ori.rot) === 90 && ori.rot === ori.home && ori.turns.length === 1 && ori.turns[0] === ori.rot, JSON.stringify(ori));
    // the page then goes sideways and the browser does not say so (no "resize" reaches the page): the view must still be refitted
    await pt.evaluate(() => (window.__noResize = true));
    await pt.setViewportSize({ width: 852, height: 393 }); await pt.waitForTimeout(400);
    const stuck = await pt.evaluate(() => window.__home.sh.S.turned);
    await pt.evaluate(() => window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 0, beta: 0, gamma: -90 }))); await pt.waitForTimeout(200);
    const refit = await pt.evaluate(() => { const v = document.getElementById('vreView').getBoundingClientRect(), S = window.__home.sh.S; return { turned: S.turned, rot: S.rot, vw: v.width, vh: v.height }; });
    ok('a page that goes sideways without the browser saying so is refitted at the next sensor reading: not turned, full width', stuck === true && refit.turned === false && refit.rot === 0 && near(refit.vw, 852, 1) && near(refit.vh, 393, 1), JSON.stringify({ stuck, refit }));
    const sharp = await pt.evaluate(() => { const sh = window.__home.sh, L = sh.lens; return { pr: sh.perf.pr, eye: [L.ew, L.eh], perDeg: +(L.ew / (2 * Math.atan(1) * 57.29578) * 1).toFixed(1) }; });
    // at the middle of the view: points of screen to the unit of tangent (237 on this phone) times the sharpness, per degree
    const perDegree = 237 * sharp.pr * Math.PI / 180;
    ok('on a phone screen of 3 pixels a point the home is drawn at 3 and never under 2.5 (this slow test machine drops it to the floor): 10 to 12 pixels to a degree, so 2.3 degree words are 24 to 28 pixels tall', sharp.pr >= 2.5 && sharp.pr <= 3 && sharp.eye[0] > 1100 && perDegree * 2.3 > 23, JSON.stringify(sharp) + ' ' + perDegree.toFixed(1));
    ok('rotation lock: no errors on the page', perr.length === 0, perr.join(' | '));
    await ctx.close();
  }

  let failed = 0;
  for (const c of results) if (!c.pass) failed++;
  console.log(`${results.length - failed} of ${results.length} checks passed. Screenshot: ${shot}`);
  await browser.close(); server.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
