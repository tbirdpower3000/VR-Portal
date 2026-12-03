// Checks the cinematic camera (key C). node apps/frontier/test/check-cinema.cjs [--shots folder]   Prints PASS or FAIL.
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../..'), i = process.argv.indexOf('--shots'), SHOTS = i > 0 ? process.argv[i + 1] : null;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
const server = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
const res = []; const ok = (n, p, got) => { res.push(!!p); console.log((p ? '  ok   ' : '  FAIL ') + n + (p || got == null ? '' : '  (got ' + got + ')')); };
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), pg = await (await b.newContext({ viewport: { width: 960, height: 540 } })).newPage(), errs = [];
  pg.setDefaultTimeout(240000); pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('copperCreek:quality', '"low"'); } catch (e) {} });
  await pg.goto('http://127.0.0.1:' + server.address().port + '/apps/frontier/', { waitUntil: 'load' });
  await pg.waitForFunction(() => window.__frontier && window.__frontier.S.frames > 5, null, { timeout: 120000 });
  await pg.evaluate(() => window.__frontier.featuresReady); await pg.click('#play', { noWaitAfter: true, timeout: 240000 }); await pg.waitForTimeout(300);
  const ev = (f, a) => pg.evaluate(f, a), wait = (ms) => pg.waitForTimeout(ms);
  const st = () => ev(() => { const F = window.__frontier, c = F.feats.find((f) => f.name === 'cinema'), bars = [...document.querySelectorAll('.cinema-bar')];
    return { has: !!c, on: c && c.on, w: c && c.weight, fov: F.camera.fov, bar: bars.length ? bars[0].getBoundingClientRect().height : -1, inside: F.world.solid.some((x) => x.containsPoint(F.camera.position)), ls: localStorage.getItem('copperCreek:cinema'), errs: F.featureErrors }; });
  const place = (x, z, yaw) => ev(([x, z, yaw]) => { const F = window.__frontier, P = F.player; P.position.set(x, 0, z); P.state.vel.set(0, 0, 0); P.cam.yaw = yaw; P.input.fwd = 0; }, [x, z, yaw]);
  // the street, in front of the saloon (found: open sky above, away from walls)
  const spot = await ev(() => { const F = window.__frontier, W = F.world, T = F.THREE; for (let z = 8; z < 16; z += 1) for (let x = -3; x < 4; x += 1) { const up = new T.Ray(new T.Vector3(x, 1.8, z), new T.Vector3(0, 1, 0)), h = new T.Vector3(); if (!W.solid.some((b) => up.intersectBox(b, h)) && !W.solid.some((b) => b.min.x - 4 < x && b.max.x + 4 > x && b.min.z - 4 < z && b.max.z + 4 > z && b.max.y > 1.5)) return [x, z]; } return [0, 12]; });
  let s = await st(); ok('cinema feature loaded, off by default: fov 62, no bars', s.has && !s.on && s.fov === 62 && s.bar <= 0 && !s.errs.cinema, JSON.stringify(s));
  await place(spot[0], spot[1], Math.PI); await wait(500);
  await pg.keyboard.press('KeyC');
  await pg.waitForFunction(() => document.querySelector('.cinema-bar') && document.querySelector('.cinema-bar').getBoundingClientRect().height > 50, null, { timeout: 60000 });
  await wait(2500); s = await st(); const want = (540 - 960 / 2.39) / 2;
  ok('C turns it on: bars ease to a 2.39:1 frame, remembered', s.on && Math.abs(s.bar - want) < 2 && s.ls === 'true', JSON.stringify(s) + ' want ' + want.toFixed(1));
  await ev(() => { window.__t0 = window.__frontier.S.t; });
  await pg.waitForFunction(() => window.__frontier.S.t - window.__t0 > 5.5, null, { timeout: 240000 });
  await pg.waitForFunction(() => window.__frontier.feats.find((f) => f.name === 'cinema').weight > 0.98, null, { timeout: 240000 });
  s = await st(); ok('standing still 3 s: the lens narrows to 30 and the camera is not in a wall', Math.abs(s.fov - 30) < 1.5 && !s.inside, JSON.stringify(s));
  const hz = await ev(() => { const F = window.__frontier, c = F.camera; const d = new F.THREE.Vector3(); c.getWorldDirection(d); return { pitchDeg: +(Math.asin(d.y) * 180 / Math.PI).toFixed(1), fov: c.fov, camY: +c.position.y.toFixed(2) }; });
  ok('horizon on the lower third (view tipped up by about a sixth of the lens, camera low)', Math.abs(hz.pitchDeg - Math.atan(Math.tan(15 * Math.PI / 180) / 3) * 180 / Math.PI) < 1.5 && hz.camY < 1.2, JSON.stringify(hz));
  const look = () => ev(() => { const F = window.__frontier, T = F.THREE, c = F.camera, P = F.player, f = new T.Vector3(P.position.x, P.position.y + 1.4, P.position.z), d = f.clone().sub(c.position), L = d.length(), ms = [];
    F.scene.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && o.visible) { for (let p = o; p; p = p.parent) if (p === P.root) return; ms.push(o); } });
    const h = new T.Raycaster(c.position.clone(), d.normalize(), 0.05, L - 0.4).intersectObjects(ms, false); const n = f.clone().project(c), cs = f.clone().applyMatrix4(c.matrixWorldInverse);
    return { blocked: h.length ? (h[0].object.name || h[0].object.type) + '@' + h[0].distance.toFixed(2) : '', sx: +n.x.toFixed(2), sy: +n.y.toFixed(2), dist: +L.toFixed(2), front: cs.z < 0, flat: +Math.hypot(c.position.x - P.position.x, c.position.z - P.position.z).toFixed(2), camY: +(c.position.y - P.position.y).toFixed(2), fov: +c.fov.toFixed(1), shot: F.feats.find((x) => x.name === 'cinema').shot, reel: +F.feats.find((x) => x.name === 'cinema').reel.toFixed(1), rayMs: +F.feats.find((x) => x.name === 'cinema').rayMs.toFixed(1) }; });
  const vis = await look(), seenOk = (v) => !v.blocked && v.front && Math.abs(v.sx) < 0.7 && Math.abs(v.sy) < 0.7;
  ok('the cowboy is in the picture with nothing in front of him', seenOk(vis) /* (inside the band the bars leave) */, JSON.stringify(vis));
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await pg.screenshot({ path: path.join(SHOTS, 'cinema-orbit.png'), timeout: 240000 }); }
  // the reel: hold the orbit 9 s, then a long shot, a boot-level shot, and back to the orbit (pushed in to 4.2 m); each
  // sampled once it is held for a second of game time. He stays in front, unblocked, inside the band, on a vertical third.
  const held = async (name, after) => { await pg.waitForFunction(([n, a]) => { const c = window.__frontier.feats.find((f) => f.name === 'cinema'); return c.shot === n && c.reel > a; }, [name, after], { timeout: 240000 });
    await ev(() => { window.__t2 = window.__frontier.S.t; }); await pg.waitForFunction(() => window.__frontier.S.t - window.__t2 > 1, null, { timeout: 240000 }); return look(); };
  const third = (v) => Math.abs(v.sx) > 0.2 && Math.abs(v.sx) < 0.5;
  const v1 = await held('long', 0); if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'cinema-long.png'), timeout: 240000 });
  ok('reel, long shot: 24 lens from about 11 m, him seen, on a third', v1.shot === 'long' && Math.abs(v1.fov - 24) < 1 && v1.flat > 8 && v1.flat < 11.5 && seenOk(v1) && third(v1), JSON.stringify(v1));
  const v2 = await held('boot', 0); if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'cinema-boot.png'), timeout: 240000 });
  ok('reel, boot-level shot: camera 0.25 m up, 3 m out, him seen, on a third', v2.shot === 'boot' && Math.abs(v2.camY - 0.25) < 0.05 && v2.flat > 2 && v2.flat < 3.2 && seenOk(v2) && third(v2), JSON.stringify(v2));
  const v3 = await held('orbit', 25.5); if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'cinema-orbit2.png'), timeout: 240000 });
  ok('reel, back to the orbit: 30 lens, low, pushed in to 4.2 m, him seen, on a third', Math.abs(v3.fov - 30) < 1 && v3.camY < 1.2 && v3.flat < 4.5 && v3.flat > 1.4 && seenOk(v3) && third(v3), JSON.stringify(v3));
  await ev(() => { window.__frontier.player.input.fwd = 1; window.__t1 = window.__frontier.S.t; });
  await pg.waitForFunction(() => window.__frontier.S.t - window.__t1 > 0.5, null, { timeout: 240000 });
  s = await st(); ok('walking: back to the third-person framing within 0.4 s of game time', s.w === 0 && s.fov === 62 && s.on, JSON.stringify(s));
  await ev(() => { window.__frontier.player.input.fwd = 0; });
  await place(-4.2, 2.2, Math.PI * 0.75); await wait(300);
  await ev(() => { window.__t0 = window.__frontier.S.t; }); await pg.waitForFunction(() => window.__frontier.S.t - window.__t0 > 6, null, { timeout: 240000 });
  s = await st(); ok('indoors: no orbit, only a narrower lens (46) and no camera in a wall', s.fov > 40 && s.fov < 50 && !s.inside, JSON.stringify(s));
  if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'cinema-indoors.png'), timeout: 240000 });
  await pg.keyboard.press('KeyC'); await pg.waitForFunction(() => document.querySelector('.cinema-bar').getBoundingClientRect().height === 0, null, { timeout: 60000 }); await wait(500);
  s = await st(); ok('C again turns it off: fov exactly 62, no bars, remembered off', !s.on && s.fov === 62 && s.bar === 0 && s.ls === 'false', JSON.stringify(s));
  ok('no page errors and no cinema feature error (other features\' errors are their own checks\')', errs.length === 0 && !s.errs.cinema, errs.join('|') + JSON.stringify(s.errs));
  await b.close(); server.close();
  console.log(res.every(Boolean) ? 'PASS' : 'FAIL'); process.exit(res.every(Boolean) ? 0 : 1);
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
