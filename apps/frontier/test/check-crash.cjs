// Checks the crash site (js/features/crash.js) in a desktop browser with software graphics. node apps/frontier/test/check-crash.cjs [--shots folder]
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../..'), i0 = process.argv.indexOf('--shots'), SHOTS = i0 > 0 ? process.argv[i0 + 1] : null;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
let fails = 0; const ok = (n, p, got) => { if (!p) fails++; console.log((p ? '  PASS ' : '  FAIL ') + n + (p || got == null ? '' : '  (got ' + got + ')')); };
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await (await b.newContext({ viewport: { width: 800, height: 450 } })).newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 160)); });
  /* (a 404 counts, except another feature's module not yet written: js/features/<other>.js is optional by the feature contract) */
  p.on('response', (r) => { if (r.status() >= 400) { const u = r.url(); if (!/\/js\/features\/(?!crash\.js)[a-z]+\.js/.test(u)) errs.push(r.status() + ' ' + u.replace(/^https?:\/\/[^/]+/, '')); } });
  await p.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('copperCreek:quality', '"low"'); } catch (e) {} });
  await p.goto('http://127.0.0.1:' + server.address().port + '/apps/frontier/?only=' + (SHOTS ? 'crash,town,scenery,grade' : 'crash'), { waitUntil: 'load' });
  await p.waitForFunction(() => window.__frontier && window.__frontier.S.frames > 5, null, { timeout: 120000 });
  await p.evaluate(() => window.__frontier.featuresReady);
  const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.click('#play').catch(() => {}); await ev(() => { window.__frontier.auto = false; });
  const s = await ev(() => { const F = window.__frontier, C = F.world.crash, site = F.scene.getObjectByName('crashSite'); return { err: F.featureErrors.crash || null, has: F.feats.some((f) => f.name === 'crash'), n: C && C.aliens.length, large: C && C.aliens.filter((a) => a.kind === 'large').length, fly: C && C.aliens.filter((a) => a.kind !== 'large').length, kids: site && site.children.length, solid: F.world.solid.length }; });
  ok('the feature loads with no error', s.has && !s.err && errs.length === 0, JSON.stringify(s) + ' ' + errs.join('|'));
  ok('3 large and 4-6 small or flying aliens', s.large === 3 && s.fly >= 4 && s.fly <= 6, JSON.stringify(s));
  const sm = await ev(() => { const F = window.__frontier, S = F.world.crash.spaceman; if (!S) return null; const b = new F.THREE.Box3().setFromObject(S.man); return { clip: S.clip, src: S.src, tall: +(b.max.y - b.min.y).toFixed(2), x: +S.man.position.x.toFixed(1), z: +S.man.position.z.toFixed(1) }; });
  ok('the spaceman stands by the dome, about 1.86 m, in Idle_Talking_Loop (from models/space/spaceman_talk.glb)', sm && sm.clip === 'Idle_Talking_Loop' && sm.src === 'models/space/spaceman_talk.glb' && sm.tall > 1.6 && sm.tall < 2.1, JSON.stringify(sm));
  const geo = await ev(() => { const F = window.__frontier, site = F.scene.getObjectByName('crashSite'); let debris = 0, sprites = 0, lights = 0; site.traverse((o) => { if (o.isSprite) sprites++; if (o.isPointLight) lights++; }); const d = site.children.find((c) => c.isGroup && c.children.length > 10 && c.children[0].isMesh && !c.children[0].isSkinnedMesh && c.children[0].geometry.type !== 'BufferGeometry'); debris = d ? d.children.length : 0;
    const hull = F.world.solid.filter((b) => Math.abs((b.min.x + b.max.x) / 2 - 75) < 30 && Math.abs((b.min.z + b.max.z) / 2 + 75) < 30).length; return { debris, sprites, lights, hull }; });
  ok('hull collision boxes, 10+ debris pieces, smoke sprites, flickering lights', geo.hull >= 6 && geo.debris >= 10 && geo.sprites >= 20 && geo.lights >= 2, JSON.stringify(geo));
  /* the arrival beat: first time within 40 m of the hull. Sampled on the site's own clock (beat.t), so it follows game time. */
  const arr = await ev(async () => { const F = window.__frontier, C = F.world.crash, P = F.player, c = C.shipC, wait = (t) => new Promise((r) => setTimeout(r, t)); const before = { on: C.beat.on, done: C.beat.done };
    P.position.set(c.x - 0.54 * 30, 0, c.z + 0.83 * 30); P.state.vel.set(0, 0, 0); P.input.fwd = 0; let teal = 0, ring = [], large = []; const tl = F.scene.getObjectByName('crashSite').children.filter((o) => o.isPointLight)[1]; const t0 = performance.now();
    while (performance.now() - t0 < 240000 && !C.beat.done) { const b = C.beat.t; if (C.beat.on) { teal = Math.max(teal, tl.intensity);
        if (b > 1.3 && b < 5.7) for (const a of C.aliens) if (a.kind !== 'large' && a.state !== 'dead' && a.state !== 'hurt') ring.push([Math.hypot(a.root.position.x - c.x, a.root.position.z - c.z), a.root.position.y]);
        if (b > 4 && b < 6 && !large.length) large = C.aliens.filter((a) => a.kind === 'large').map((a) => { const d = Math.atan2(P.position.x - a.root.position.x, P.position.z - a.root.position.z) - a.root.rotation.y; return [a.state, +Math.abs(Math.atan2(Math.sin(d), Math.cos(d))).toFixed(2)]; }); }
      await wait(60); }
    const done = C.beat.done; P.position.set(c.x - 0.54 * 70, 0, c.z + 0.83 * 70); await wait(1500); P.position.set(c.x - 0.54 * 30, 0, c.z + 0.83 * 30); await wait(1500);
    const rmin = ring.length ? Math.min(...ring.map((q) => q[0])) : -1, rmax = ring.length ? Math.max(...ring.map((q) => q[0])) : -1, hmin = ring.length ? Math.min(...ring.map((q) => q[1])) : -1, hmax = ring.length ? Math.max(...ring.map((q) => q[1])) : -1;
    return { before, done, again: C.beat.on, teal: +teal.toFixed(1), n: ring.length, r: [+rmin.toFixed(2), +rmax.toFixed(2)], h: [+hmin.toFixed(2), +hmax.toFixed(2)], large }; });
  ok('arrival at 40 m, once: teal flares to ~20, flyers ring 4 m at 9 m, the big three turn to the player', !arr.before.on && !arr.before.done && arr.done && !arr.again && arr.teal > 17 && arr.n >= 5 && arr.r[0] > 3.4 && arr.r[1] < 4.6 && arr.h[0] > 8.2 && arr.h[1] < 9.8 && arr.large.length === 3 && arr.large.every((q) => q[0] === 'notice' && q[1] < 0.5), JSON.stringify(arr));
  const walk = await ev(async () => { const F = window.__frontier, P = F.player, ship = F.world.solid.find((b) => b.max.y - b.min.y > 2 && Math.abs((b.min.x + b.max.x) / 2 - 75) < 20); const c = ship.getCenter(new F.THREE.Vector3()); P.position.set(c.x - 14, 0, c.z); P.state.vel.set(0, 0, 0); P.cam.yaw = -Math.PI / 2; P.input.fwd = 1; await new Promise((r) => setTimeout(r, 6000)); P.input.fwd = 0; return { x: P.position.x, cx: c.x, minx: ship.min.x, inside: ship.containsPoint(P.position) }; });
  ok('the player cannot walk through the hull', !walk.inside, JSON.stringify(walk));
  /* (the waits below go by the game's own clock, not the wall's: on a busy machine a few seconds of wall time can be a fraction of a second of game) */
  const w0 = await ev(async () => { const F = window.__frontier, P = F.player; P.position.set(0, 0, 2); P.state.vel.set(0, 0, 0); const L = F.world.crash.aliens.filter((a) => a.kind === 'large'); for (const a of L) { a.state = 'wander'; a.once = 0; a.wait = 0.2; } return L.map((a) => [a.root.position.x, a.root.position.z]); });
  await ev(async (w0) => { const L = window.__frontier.world.crash.aliens.filter((a) => a.kind === 'large'), t0 = performance.now(); while (performance.now() - t0 < 150000 && !L.some((a, i) => Math.hypot(a.root.position.x - w0[i][0], a.root.position.z - w0[i][1]) > 0.5)) await new Promise((r) => setTimeout(r, 250)); }, w0);
  const w1 = await ev(() => window.__frontier.world.crash.aliens.filter((a) => a.kind === 'large').map((a) => [a.root.position.x, a.root.position.z, a.state]));
  ok('large aliens wander', w1.some((q, i) => Math.hypot(q[0] - w0[i][0], q[1] - w0[i][1]) > 0.3), JSON.stringify([w0, w1]));
  const near = await ev(async () => { const F = window.__frontier, P = F.player, a = F.world.crash.aliens[0]; P.position.set(a.root.position.x + 8, 0, a.root.position.z + 8); P.state.vel.set(0, 0, 0); const err = () => { const d = Math.atan2(P.position.x - a.root.position.x, P.position.z - a.root.position.z), e = d - a.root.rotation.y; return Math.abs(Math.atan2(Math.sin(e), Math.cos(e))); }; const t0 = performance.now(); while (performance.now() - t0 < 120000 && !(a.state === 'notice' && err() < 0.3)) await new Promise((r) => setTimeout(r, 250)); const d = Math.atan2(P.position.x - a.root.position.x, P.position.z - a.root.position.z); let e = d - a.root.rotation.y; e = Math.abs(Math.atan2(Math.sin(e), Math.cos(e))); return { state: a.state, err: +e.toFixed(2) }; });
  ok('a large alien within 15 m turns to face the player', near.state === 'notice' && near.err < 0.5, JSON.stringify(near));
  const shot = await ev(async () => { const F = window.__frontier, a = F.world.crash.aliens[3], wait = (t) => new Promise((r) => setTimeout(r, t)), pt = a.root.position.clone(); pt.y += 0.5;
    const until = async (f, ms) => { const t0 = performance.now(); while (performance.now() - t0 < ms && !f()) await wait(200); };
    window.dispatchEvent(new CustomEvent('cc-shot', { detail: { point: pt, object: a.body.children[0] } })); await wait(300); const s1 = a.state, clip1 = a.cur && a.cur.getClip().name; await until(() => a.state !== 'hurt', 60000);
    const pt2 = a.root.position.clone(); pt2.y += 0.5; window.dispatchEvent(new CustomEvent('cc-shot', { detail: { point: pt2, object: null } })); await wait(300); const s2 = a.state, clip2 = a.cur && a.cur.getClip().name, y0 = a.root.position.y; await until(() => !a.root.visible, 150000);
    return { s1, clip1, s2, clip2, y0, y1: a.root.position.y, vis: a.root.visible }; });
  ok('first hit: HitReact; second hit: Death; then it sinks and goes', shot.s1 === 'hurt' && shot.clip1 === 'HitReact' && shot.s2 === 'dead' && shot.clip2 === 'Death' && shot.y1 < shot.y0 - 0.5 && !shot.vis, JSON.stringify(shot));
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    await ev(() => window.__frontier.setQuality('medium')); await wait(1500);
    const view = async (name, x, z, yaw, pitch, dist) => { await ev(([x, z, yaw, pitch, dist]) => { const P = window.__frontier.player; P.position.set(x, 0, z); P.state.vel.set(0, 0, 0); P.cam.yaw = yaw; P.cam.pitch = pitch; P.cam.dist = dist; P.cam.cur = dist; document.getElementById('hint').hidden = true; }, [x, z, yaw, pitch, dist]); await wait(4000); for (let k = 0; k < 3; k++) { try { await p.screenshot({ path: path.join(SHOTS, name), timeout: 240000 }); break; } catch (e) { if (k === 2) throw e; await wait(3000); } } };
    await view('close.png', 52, -50, -0.75, 0.1, 4); await view('town-edge.png', 38, -18, -0.57, 0.02, 3);
  }
  ok('no page errors', errs.length === 0, errs.join('|'));
  console.log(fails ? 'FAIL (' + fails + ')' : 'PASS'); await b.close(); server.close(); process.exit(fails ? 1 : 0);
})();
