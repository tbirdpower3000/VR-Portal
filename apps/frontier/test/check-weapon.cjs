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
  const events = []; await p.evaluate(() => { window.__shots = []; window.addEventListener('cc-shot', (e) => window.__shots.push({ star: e.detail.starshot, keys: Object.keys(e.detail).join(), hit: e.detail.hit, d: e.detail.distance, p: e.detail.point.toArray(), name: e.detail.object && (e.detail.object.name || e.detail.object.type) })); window.__frontier.world.onShot = (i) => { window.__onShot = (window.__onShot || 0) + 1; }; });
  await p.mouse.move(480, 270); await p.mouse.down({ button: 'right' }); await until(new Function(W + 'A.k > 0.9 && w.state.where === "hand" && ch > 0.9')); s = await F();
  ok('right button draws: aim pose in, gun in the hand', s.k > 0.9 && s.where === 'hand' && s.drawn, JSON.stringify([s.k, s.where]));
  ok('camera moves in over the shoulder to about 2.2 m', Math.abs(s.dist - 2.2) < 0.25, s.dist);
  ok('crosshair shows', s.crosshair > 0.9, s.crosshair);
  const dy = Math.atan2(Math.sin(s.yaw - (s.camyaw + Math.PI)), Math.cos(s.yaw - (s.camyaw + Math.PI)));
  ok('cowboy faces where the camera looks', Math.abs(dy) < 0.1, dy); await shot('2-aiming');
  // fire (note 2: the crosshair arms are watched as they move)
  await p.evaluate(() => { window.__arm = 0; new MutationObserver((ms) => { for (const m of ms) { const v = (m.target.getAttribute('transform').match(/-?[\d.]+/g) || []).map(Math.abs); window.__arm = Math.max(window.__arm, ...v); } }).observe(document.getElementById('crosshair'), { subtree: true, attributes: true, attributeFilter: ['transform'] }); });
  await p.mouse.down({ button: 'left' }); await p.mouse.up({ button: 'left' }); await wait(120); s = await F();
  ok('left button fires: ammo 5, Pistol_Shoot played', s.ammo === 5 && (s.once === 'shoot' || s.shootT > 0), JSON.stringify([s.ammo, s.once, s.shootT])); await shot('3-shot');
  const lights = await p.evaluate(() => { const l = []; window.__frontier.scene.traverse((o) => { if (o.isPointLight && o.intensity > 5) l.push(o.intensity); }); return l.length; });
  ok('muzzle flash light is on just after the shot', lights >= 1, lights);
  await wait(1500);
  const kk = await p.evaluate(() => { const f = window.__frontier, S = f.feats.find((x) => x.name === 'weapon').state; return { kickMax: S.kickMax * 180 / Math.PI, kick: f.player.aim.kick, spreadMax: S.spreadMax, arm: window.__arm, arms: [...document.querySelectorAll('#crosshair path')].map((a) => a.getAttribute('transform')) }; });
  ok('a shot kicks the camera up about 1.2 degrees, then it is eased back to level', Math.abs(kk.kickMax - 1.2) < 0.2 && kk.kick === 0, JSON.stringify(kk));
  ok('the crosshair arms spread on the shot and are closed again', kk.arm >= 5 && kk.arms.every((t) => /translate\(-?0 -?0\)/.test(t)), JSON.stringify(kk));
  const ev = await p.evaluate(() => ({ shots: window.__shots, on: window.__onShot }));
  ok('shot reported through window event cc-shot and world.onShot', ev.shots.length === 1 && ev.on === 1 && ev.shots[0].p.every(Number.isFinite), JSON.stringify(ev));
  await p.evaluate(() => { const f = window.__frontier; const w = f.feats.find((x) => x.name === 'weapon'); const T = new f.THREE.Mesh(new f.THREE.BoxGeometry(2, 2, 0.2), new f.THREE.MeshBasicMaterial()); T.name = 'target'; const d = new f.THREE.Vector3(); f.camera.getWorldDirection(d); T.position.copy(f.camera.position).addScaledVector(d, 6); T.lookAt(f.camera.position); f.scene.add(T); T.updateMatrixWorld(true); window.__T = T; });
  await p.mouse.down({ button: 'left' }); await p.mouse.up({ button: 'left' }); await wait(1200);
  const e2 = await p.evaluate(() => window.__shots[window.__shots.length - 1]); ok('ray from the centre hits an object put in front of the camera', e2 && e2.hit && e2.name === 'target' && Math.abs(e2.d - 5.9) < 0.05 /* (the box is 0.2 m thick: its front face is 5.9 m away) */, JSON.stringify(e2));
  // note 1: where the bullet lands (the shot at the target: dust and spark pushed out along the normal, a hole)
  const imp = await p.evaluate(() => { const f = window.__frontier, w = f.feats.find((x) => x.name === 'weapon'), P = w.pools, last = window.__shots[window.__shots.length - 1], T = f.THREE, V = (a) => new T.Vector3(...a), n = new T.Vector3(0, 0, 1).transformDirection(window.__T.matrixWorld), pt = V(last.p), cam = f.camera.position.clone();
    const hs = P.holes.filter((h) => h.visible).map((h) => ({ d: h.position.distanceTo(pt), q: new T.Vector3(0, 0, 1).applyQuaternion(h.quaternion).dot(n) }));
    return { holes: hs, n: w.state.impacts }; });
  ok('a shot that hits leaves a bullet hole on the face: just off the surface, turned to the normal', imp.holes.length === 1 && imp.holes[0].d > 0.004 && imp.holes[0].d < 0.02 && imp.holes[0].q > 0.99, JSON.stringify(imp.holes));
  ok('the spark was shown on exactly two updates after the real shot', await p.evaluate(() => window.__frontier.feats.find((x) => x.name === 'weapon').pools.sparks.some((o) => o.userData.shown === 2 && !o.visible)), null);
  const pool = await p.evaluate(() => { const f = window.__frontier, w = f.feats.find((x) => x.name === 'weapon'), P = w.pools, T = f.THREE, n0 = f.scene.children.length, pts = [], obj = { matrixWorld: new T.Matrix4(), isSkinnedMesh: false }, near = (o, q) => o.position.distanceTo(q);
    const hit = (i) => { const q = new T.Vector3(i * 3, 1, 3); pts.push(q); w.landed({ hit: true, object: obj, point: q, dir: new T.Vector3(0, -1, 0), face: new T.Vector3(0, 1, 0), starshot: false }); };
    P.holes.forEach((h) => { h.visible = false; }); for (let i = 0; i < 13; i++) hit(i);
    const last = pts[12], d = P.dust.find((o) => o.visible && near(o, last) < 0.2), sk = P.sparks.find((o) => o.visible && near(o, last) < 0.2), hl = P.holes.find((o) => near(o, last) < 0.02);
    const up = (o) => o && Math.round(o.position.clone().sub(last).y * 1000) / 1000;
    const has = (q) => P.holes.some((h) => h.visible && near(h, q) < 0.02);
    return { vis: P.holes.filter((h) => h.visible).length, first: has(pts[0]), second: has(pts[1]), thirteenth: has(pts[12]), size: P.holes.length, grew: f.scene.children.length - n0, dust: up(d), spark: up(sk), hole: up(hl), holeUp: hl && new T.Vector3(0, 0, 1).applyQuaternion(hl.quaternion).y, sparkFrames: sk && sk.userData.frames }; });
  ok('a hit shows a dust puff and a spark pushed out along the face normal (0.05 m, 0.03 m), the hole just off it', pool.dust === 0.05 && pool.spark === 0.03 && pool.hole === 0.008 && pool.holeUp > 0.99, JSON.stringify(pool));
  ok('bullet holes come from a pool of 12; the oldest is reused', pool.size === 12 && pool.vis === 12 && !pool.first && pool.second && pool.thirteenth, JSON.stringify(pool));
  ok('the spark is armed for two frames only', pool.sparkFrames === 2, pool.sparkFrames);
  ok('landing shots make nothing new in the scene', pool.grew === 0, pool.grew);
  await p.evaluate(() => window.__frontier.feats.find((x) => x.name === 'weapon').pools.holes.forEach((h) => { h.visible = false; })); await wait(300);
  // (0.6.0) a mesh that is itself visible, inside a hidden group, 3 m out, and a second target 6 m out behind it, both put on the
  // line of sight just before the shot (the view can drift between checks): the shot goes through the hidden one to the target
  await until(new Function(W + '!A.once && w.state.drawn'));
  await p.evaluate(() => { const f = window.__frontier, T = f.THREE, d = new T.Vector3(); f.camera.getWorldDirection(d); const box = (name, at) => { const M = new T.Mesh(new T.BoxGeometry(2, 2, 0.2), new T.MeshBasicMaterial()); M.name = name; M.position.copy(f.camera.position).addScaledVector(d, at); M.lookAt(f.camera.position); return M; };
    const G = new T.Group(); G.name = 'hidden-group'; G.visible = false; G.add(box('hidden-child', 3)); const T2 = box('target2', 6); f.scene.add(G, T2); G.updateMatrixWorld(true); T2.updateMatrixWorld(true); window.__G = G; window.__T2 = T2; });
  await p.mouse.down({ button: 'left' }); await p.mouse.up({ button: 'left' }); await until(new Function(W + 'window.__shots.length >= 3'), 30000);
  const eh = await p.evaluate(() => { const e = window.__shots[window.__shots.length - 1], G = window.__G; G.parent.remove(G); window.__T2.parent.remove(window.__T2); window.__frontier.feats.find((x) => x.name === 'weapon').pools.holes.forEach((h) => { h.visible = false; }); return Object.assign({ n: window.__shots.length, childVisible: G.children[0].visible }, e); });
  ok('a shot passes through a mesh whose group is hidden (its own visible still true) and hits the target behind it', eh.n === 3 && eh.hit && eh.name === 'target2' && eh.childVisible === true, JSON.stringify(eh)); await wait(1200);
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
  const fx6 = await p.evaluate(() => { const w = window.__frontier.feats.find((x) => x.name === 'weapon'), S = w.state, sh = window.__shots; return { tracers: S.tracers, flash: S.flashHex, star: sh.map((x) => x.star), keys: sh[0].keys, vis: w.pools.tracer.visible, n: sh.length }; });
  ok('sixth round is the sky-iron one: starshot true on it only, existing fields kept', fx6.star.filter(Boolean).length === 1 && fx6.star[fx6.star.length - 1] === true && ['point', 'object', 'distance', 'origin', 'dir', 'hit', 'face', 'starshot'].every((k) => fx6.keys.split(',').includes(k)), JSON.stringify(fx6));
  ok('sixth round flashes teal and leaves one tracer that is gone again', fx6.flash === 0x3fe8d0 && fx6.tracers === 1 && !fx6.vis, JSON.stringify(fx6));
  s = await F(); const sh0 = s.shots, spins0 = await p.evaluate(() => window.__frontier.feats.find((x) => x.name === 'weapon').state.spins);
  await p.evaluate((q) => window.__frontier.player.position.set(q[0], q[1], q[2]), pos0); /* (back where he started, with room behind: the walk above can end by a wall that keeps the camera in) */
  await p.evaluate(() => { const w = window.__frontier.feats.find((x) => x.name === 'weapon'); window.__bad = 0; window.__held = 0; setInterval(() => { if (w.state.spinning && w.state.where !== 'hand') window.__bad++; if (w.state.spinning) window.__held++; }, 15); });
  await p.keyboard.up('KeyQ'); await p.mouse.up({ button: 'right' }); await until(new Function(W + 'w.state.where === "holster" && A.k < 0.05 && f.player.cam.cur > 3 && ch < 0.1')); s = await F();
  ok('letting go holsters it (gun back on the hip, camera back out, crosshair gone)', s.where === 'holster' && s.k < 0.05 && s.dist > 3 && s.crosshair < 0.1, JSON.stringify([s.where, s.k, s.dist])); await shot('5-holstered');
  const fl = await p.evaluate(() => { const w = window.__frontier.feats.find((x) => x.name === 'weapon'), S = w.state; return { spins: S.spins, max: S.spinMax / (2 * Math.PI), t: S.spinTime, bad: window.__bad, held: window.__held, qw: w.gun.quaternion.w, spinning: S.spinning }; });
  ok('letting go after a shot spins the gun once (0.35 s) in the hand, then holsters it', fl.spins === spins0 + 1 && Math.abs(fl.max - 1) < 0.001 && fl.t >= 0.35 && fl.t < 1.5 && fl.bad === 0 && fl.held > 0 && !fl.spinning && Math.abs(fl.qw - 1) < 1e-6, JSON.stringify(fl));
  // fire with the gun holstered does nothing
  await p.mouse.down({ button: 'left' }); await p.mouse.up({ button: 'left' }); await wait(300); s = await F();
  ok('left button does nothing while holstered', s.shots === sh0, s.shots);
  // the Q key draws too, and R reloads by hand
  await p.keyboard.down('KeyQ'); await until(new Function(W + 'A.k > 0.9 && w.state.where === "hand"')); s = await F(); ok('Q key draws and aims', s.k > 0.9 && s.where === 'hand', JSON.stringify([s.k, s.where]));
  await p.mouse.down({ button: 'left' }); await p.mouse.up({ button: 'left' }); await wait(1200); await p.keyboard.press('KeyR'); await until(new Function(W + 'w.state.reloading || A.once === "reload"'), 30000); s = await F(); ok('R reloads by hand', s.reloading || s.once === 'reload', JSON.stringify([s.once, s.reloading]));
  await until(new Function(W + 'w.state.ammo === 6 && !A.once')); s = await F(); ok('hand reload refills to six', s.ammo === 6, s.ammo); await p.keyboard.up('KeyQ'); await wait(1500);
  const sp1 = await p.evaluate(() => window.__frontier.feats.find((x) => x.name === 'weapon').state.spins);
  await p.keyboard.down('KeyQ'); await until(new Function(W + 'A.k > 0.9 && w.state.where === "hand"')); await p.keyboard.up('KeyQ'); await until(new Function(W + 'w.state.where === "holster" && A.k < 0.05')); const sp2 = await p.evaluate(() => window.__frontier.feats.find((x) => x.name === 'weapon').state.spins);
  ok('letting go without having fired does not spin the gun', sp2 === sp1, JSON.stringify([sp1, sp2]));
  ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close(); server.close();
  const pass = results.filter(Boolean).length; console.log(pass + ' of ' + results.length + (pass === results.length ? ' PASS' : ' FAIL')); process.exit(pass === results.length ? 0 : 1);
});
