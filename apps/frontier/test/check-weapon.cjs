// The revolver's checks (js/features/weapon.js): holstered, drawn, aimed, fired, reloaded, holstered again.
//   node apps/frontier/test/check-weapon.cjs [--shots folder]     (software graphics: slow; long timeouts)
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../..'), i0 = process.argv.indexOf('--shots'), SHOTS = i0 > 0 ? process.argv[i0 + 1] : null;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
const server = http.createServer((qq, s) => { let p = decodeURIComponent(qq.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
const results = []; const ok = (name, pass, got) => { results.push(!!pass); console.log((pass ? 'PASS ' : 'FAIL ') + name + (pass || got == null ? '' : '  (got ' + got + ')')); };
server.listen(0, '127.0.0.1', async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await (await b.newContext({ viewport: { width: 960, height: 540 } })).newPage(), errs = [];
  p.setDefaultTimeout(240000);
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource.*404/.test(m.text())) errs.push(m.text().slice(0, 200)); }); /* (a 404 is another feature not written yet) */
  await p.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('copperCreek:quality', JSON.stringify('low')); } catch (e) {} });
  await p.goto('http://127.0.0.1:' + server.address().port + '/apps/frontier/?only=weapon', { waitUntil: 'load' });
  await p.waitForFunction(() => window.__frontier && window.__frontier.S.frames > 5, null, { timeout: 240000 });
  await p.evaluate(() => window.__frontier.featuresReady); await p.click('#play').catch(() => {});
  await p.evaluate(() => { document.getElementById('hint').hidden = true; window.__frontier.auto = false; });
  await p.waitForFunction(() => window.__frontier.player.model.ready, null, { timeout: 240000 });
  const F = () => p.evaluate(() => { const f = window.__frontier, w = f.feats.find((x) => x.name === 'weapon'), A = f.player.aim, g = w.gun, v = new f.THREE.Vector3(); g.getWorldPosition(v); return { err: f.featureErrors.weapon, ammo: w.state.ammo, where: w.state.where, drawn: w.state.drawn, k: A.k, once: A.once, shots: w.state.shots, reloading: w.state.reloading, dist: f.player.cam.cur, vis: g.visible, crosshair: +getComputedStyle(document.getElementById('crosshair')).opacity, yaw: f.player.state.yaw, camyaw: f.player.cam.yaw, gun: [v.x, v.y, v.z], pos: f.player.position.toArray(), w: f.player.model.w, shootT: A.act.shoot ? A.act.shoot.time : -1, len: (() => { const T = f.THREE, inv = g.matrixWorld.clone().invert(), bx = new T.Box3(), sc = new T.Vector3(); g.traverse((o) => { if (o.isMesh) { o.geometry.computeBoundingBox(); bx.union(o.geometry.boundingBox.clone().applyMatrix4(new T.Matrix4().multiplyMatrices(inv, o.matrixWorld))); } }); g.getWorldScale(sc); return bx.getSize(new T.Vector3()).z * sc.x; })() }; /* (the metal and wood only, muzzle to butt, in metres) */ });
  const until = (cond, ms) => p.waitForFunction(cond, null, { timeout: ms || 90000, polling: 250 }).catch(() => {}); /* (wait for the state, not the clock: frames can take seconds here) */
  const W = 'const f = window.__frontier, w = f.feats.find((x) => x.name === "weapon"), A = f.player.aim, ch = +getComputedStyle(document.getElementById("crosshair")).opacity; return ';
  const wait = (ms) => p.waitForTimeout(ms), shot = async (n) => { if (SHOTS && /^[23]-/.test(n)) { /* (two pictures only: aiming and the shot; each costs a lot on software graphics) */ fs.mkdirSync(SHOTS, { recursive: true }); await p.screenshot({ path: path.join(SHOTS, n + '.png') }); } };
  // a place with room: the street, camera turned along it
  await p.evaluate(() => { const P = window.__frontier.player; P.position.set(2, -0.5, 16); P.cam.yaw = Math.PI / 2; P.cam.pitch = 0.1; P.cam.dist = 3.4; }); /* (the street, the run-copper-creek driver's 'street' stop; the camera looks along it) */
  await until(() => window.__frontier.player.cam.cur > 3.2, 60000); let s = await F();
  ok('weapon feature loaded without error', !s.err && s.where, s.err);
  ok('revolver is in the holster at the start (parent is thigh_r)', s.where === 'holster' && s.vis, s.where);
  ok('revolver is about 0.27 m long', s.len > 0.2 && s.len < 0.4, s.len);
  const cam0 = s.dist, pos0 = s.pos; await shot('1-holstered');
  // draw and aim: right mouse button
  const events = []; await p.evaluate(() => { window.__shots = []; window.addEventListener('cc-shot', (e) => window.__shots.push({ hit: e.detail.hit, d: e.detail.distance, p: e.detail.point.toArray(), name: e.detail.object && (e.detail.object.name || e.detail.object.type) })); window.__frontier.world.onShot = (i) => { window.__onShot = (window.__onShot || 0) + 1; }; });
  await p.mouse.move(480, 270); await p.mouse.down({ button: 'right' }); await until(new Function(W + 'A.k > 0.9 && w.state.where === "hand" && ch > 0.9')); s = await F();
  ok('right button draws: aim pose in, gun in the hand', s.k > 0.9 && s.where === 'hand' && s.drawn, JSON.stringify([s.k, s.where]));
  ok('camera moves in over the shoulder to about 2.2 m', Math.abs(s.dist - 2.2) < 0.25, s.dist);
  ok('crosshair shows', s.crosshair > 0.9, s.crosshair);
  const dy = Math.atan2(Math.sin(s.yaw - (s.camyaw + Math.PI)), Math.cos(s.yaw - (s.camyaw + Math.PI)));
  ok('cowboy faces where the camera looks', Math.abs(dy) < 0.1, dy); await shot('2-aiming');
  // fire
  await p.mouse.down({ button: 'left' }); await p.mouse.up({ button: 'left' }); await wait(120); s = await F();
  ok('left button fires: ammo 5, Pistol_Shoot played', s.ammo === 5 && (s.once === 'shoot' || s.shootT > 0), JSON.stringify([s.ammo, s.once, s.shootT])); await shot('3-shot');
  const lights = await p.evaluate(() => { const l = []; window.__frontier.scene.traverse((o) => { if (o.isPointLight && o.intensity > 5) l.push(o.intensity); }); return l.length; });
  ok('muzzle flash light is on just after the shot', lights >= 1, lights);
  await wait(1500);
  const ev = await p.evaluate(() => ({ shots: window.__shots, on: window.__onShot }));
  ok('shot reported through window event cc-shot and world.onShot', ev.shots.length === 1 && ev.on === 1 && ev.shots[0].p.every(Number.isFinite), JSON.stringify(ev));
  await p.evaluate(() => { const f = window.__frontier; const w = f.feats.find((x) => x.name === 'weapon'); const T = new f.THREE.Mesh(new f.THREE.BoxGeometry(2, 2, 0.2), new f.THREE.MeshBasicMaterial()); T.name = 'target'; const d = new f.THREE.Vector3(); f.camera.getWorldDirection(d); T.position.copy(f.camera.position).addScaledVector(d, 6); T.lookAt(f.camera.position); f.scene.add(T); T.updateMatrixWorld(true); window.__T = T; });
  await p.mouse.down({ button: 'left' }); await p.mouse.up({ button: 'left' }); await wait(1200);
  const e2 = await p.evaluate(() => window.__shots[window.__shots.length - 1]); ok('ray from the centre hits an object put in front of the camera', e2 && e2.hit && e2.name === 'target' && Math.abs(e2.d - 5.9) < 0.05 /* (the box is 0.2 m thick: its front face is 5.9 m away) */, JSON.stringify(e2));
  // walking while aiming
  await p.evaluate(() => { window.__frontier.player.input.fwd = 1; }); await wait(1500); const w1 = await F(); await p.evaluate(() => { window.__frontier.player.input.fwd = 0; });
  const mv = Math.hypot(w1.pos[0] - s.pos[0], w1.pos[2] - s.pos[2]); ok('walking while aiming still works (moved, still aiming)', mv > 0.5 && w1.k > 0.9 && w1.drawn, JSON.stringify([mv, w1.k]));
  await wait(800);
  // 6 shots then automatic reload
  let n = 0; for (let i = 0; i < 12; i++) { s = await F(); if (s.ammo === 0 || s.reloading) break; await p.mouse.down({ button: 'left' }); await p.mouse.up({ button: 'left' }); await wait(1200); }
  s = await F(); const sawReload = await p.evaluate(() => window.__frontier.player.aim.once);
  ok('sixth shot: it reloads by itself (Pistol_Reload)', s.reloading || s.once === 'reload' || s.ammo === 6, JSON.stringify([s.ammo, s.once, s.reloading]));
  await wait(200); await shot('4-reload'); await p.waitForFunction(() => window.__frontier.feats.find((x) => x.name === 'weapon').state.ammo === 6 && !window.__frontier.player.aim.once, null, { timeout: 60000 }).catch(() => {});
  s = await F(); ok('after the reload there are six rounds again', s.ammo === 6, s.ammo);
  s = await F(); const sh0 = s.shots;
  await p.evaluate((q) => window.__frontier.player.position.set(q[0], q[1], q[2]), pos0); /* (back where he started, with room behind: the walk above can end by a wall that keeps the camera in) */
  await p.keyboard.up('KeyQ'); await p.mouse.up({ button: 'right' }); await until(new Function(W + 'w.state.where === "holster" && A.k < 0.05 && f.player.cam.cur > 3 && ch < 0.1')); s = await F();
  ok('letting go holsters it (gun back on the hip, camera back out, crosshair gone)', s.where === 'holster' && s.k < 0.05 && s.dist > 3 && s.crosshair < 0.1, JSON.stringify([s.where, s.k, s.dist])); await shot('5-holstered');
  // fire with the gun holstered does nothing
  await p.mouse.down({ button: 'left' }); await p.mouse.up({ button: 'left' }); await wait(300); s = await F();
  ok('left button does nothing while holstered', s.shots === sh0, s.shots);
  // the Q key draws too, and R reloads by hand
  await p.keyboard.down('KeyQ'); await until(new Function(W + 'A.k > 0.9 && w.state.where === "hand"')); s = await F(); ok('Q key draws and aims', s.k > 0.9 && s.where === 'hand', JSON.stringify([s.k, s.where]));
  await p.mouse.down({ button: 'left' }); await p.mouse.up({ button: 'left' }); await wait(1200); await p.keyboard.press('KeyR'); await until(new Function(W + 'w.state.reloading || A.once === "reload"'), 30000); s = await F(); ok('R reloads by hand', s.reloading || s.once === 'reload', JSON.stringify([s.once, s.reloading]));
  await until(new Function(W + 'w.state.ammo === 6 && !A.once')); s = await F(); ok('hand reload refills to six', s.ammo === 6, s.ammo); await p.keyboard.up('KeyQ'); await wait(1500);
  ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close(); server.close();
  const pass = results.filter(Boolean).length; console.log(pass + ' of ' + results.length + (pass === results.length ? ' PASS' : ' FAIL')); process.exit(pass === results.length ? 0 : 1);
});
