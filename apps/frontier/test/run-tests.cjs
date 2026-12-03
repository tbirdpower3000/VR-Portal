// Copper Creek's checks, in a desktop browser (software graphics: it ranks costs, it does not predict a phone or a
// graphics card). node apps/frontier/test/run-tests.cjs [--shots folder]
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../..'), arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; }, SHOTS = arg('--shots');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
const results = []; const ok = (name, pass, got) => { results.push(!!pass); console.log((pass ? '  ok   ' : '  FAIL ') + name + (pass || got == null ? '' : '  (got ' + got + ')')); };
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const browser = await chromium.launch({ headless: !process.env.CC_GPU, args: [...(process.env.CC_GPU === 'win' ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : process.env.CC_GPU === 'mac' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'])] });
  const page = await (await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 })).newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('copperCreek:quality', '"low"'); } catch (e) {} }); /* (Low in the checks: on GitHub's machine, software graphics drew a picture only every half second at Medium; the pictures are taken at High) */
  await page.goto('http://127.0.0.1:' + server.address().port + '/apps/frontier/', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__frontier && window.__frontier.S.frames > 20, null, { timeout: 60000 });
  const ev = (fn, a) => page.evaluate(fn, a), wait = (ms) => page.waitForTimeout(ms);
  const s0 = await ev(() => { const F = window.__frontier; return { ver: F.VERSION, frames: F.S.frames, q: F.quality, solid: F.world.solid.length, walk: F.world.walk.length, calls: F.renderer.info.render.calls, tris: F.renderer.info.render.triangles }; });
  ok('the start card shows, the saloon is drawn behind it with no error', errors.length === 0 && s0.frames > 20 && s0.solid > 50 && s0.walk > 10, JSON.stringify(s0) + ' ' + errors.join(' | '));
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, 'card.png') }); }
  await page.click('#play'); await wait(300);
  // a helper: put the player somewhere, face the camera a way (yaw: the way the camera looks; 0 is towards -z), hold forward for ms
  // (0.2.0) ms is now the most it may take; until: stop as soon as he is there (a slower machine takes longer to get there, GitHub's among them)
  const go = (x, y, z, yaw, ms, run, until) => ev(async ([x, y, z, yaw, ms, run, until]) => { const done = until ? new Function('p', 'return ' + until) : () => false; ms = Math.max(ms * 4, 12000); const f0 = window.__frontier.S.frames, minFrames = Math.ceil(ms / 50); /* (at least as many pictures as a 20-a-second machine would draw in that time, however slow this one is) */ const F = window.__frontier, P = F.player, wait = (t) => new Promise((r) => setTimeout(r, t)); if (x != null) { P.position.set(x, y, z); P.state.vel.set(0, 0, 0); } P.cam.yaw = yaw; P.input.fwd = 1; P.input.run = !!run;
    let inside = 0; const t0 = performance.now(); while ((performance.now() - t0 < ms || F.S.frames - f0 < minFrames) && performance.now() - t0 < 120000 && !done(P.position)) { await wait(50); if (F.world.solid.some((b) => b.containsPoint(F.camera.position))) inside++; } P.input.fwd = 0; P.input.run = false; await wait(150);
    const p = P.position; return { x: +p.x.toFixed(2), y: +p.y.toFixed(2), z: +p.z.toFixed(2), inside }; }, [x, y, z, yaw, ms, run, until]);
  const a = await go(0.6, 0, 1, Math.PI, 1500, false, 'p.z > 2.6'); /* (the clear aisle down the middle of the hall: beside the bar, GitHub's machine always ended against a chair) */
  ok('pressing forward walks the cowboy the way the camera looks (towards the front door)', a.z > 2.4 && Math.abs(a.x - 0.6) < 0.3 && a.y === 0, JSON.stringify(a));
  // (0.2.0) the animated cowboy (Quaternius, CC0): loaded, the block-out hidden; idle when still, walking, running
  const cw = await ev(async () => { const F = window.__frontier, P = F.player, M = P.model, wait = (t) => new Promise((r) => setTimeout(r, t)); for (let k = 0; k < 100 && !M.ready && !M.failed; k++) await wait(100);
    const out = { ready: M.ready, failed: M.failed, clips: (M.clips || []).length }; P.position.set(-4.3, 0, -1); P.state.vel.set(0, 0, 0); P.input.fwd = 0; await wait(1200); for (let k = 0; k < 200 && M.w.idle < 0.95; k++) await wait(50);
    out.still = { idle: +M.w.idle.toFixed(2), blocks: P.blocks.visible, fig: M.fig ? M.fig.visible : null }; const h = new F.THREE.Box3().setFromObject(M.fig); out.tall = +(h.max.y - h.min.y).toFixed(2);
    P.cam.yaw = Math.PI; P.input.fwd = 1; await wait(900); for (let k = 0; k < 200 && M.w.walk < 0.6; k++) await wait(50); out.walk = +M.w.walk.toFixed(2); P.input.run = true; await wait(900); for (let k = 0; k < 200 && M.w.run < 0.6; k++) await wait(50); out.run = +M.w.run.toFixed(2); P.input.fwd = 0; P.input.run = false;
    const frames = async (n) => { const f = F.S.frames; while (F.S.frames - f < n) await wait(30); }; document.getElementById('blocks').checked = true; await frames(3); out.blocksOn = { blocks: P.blocks.visible, fig: M.fig.visible }; document.getElementById('blocks').checked = false; await wait(300); return out; });
  ok('(0.2.0) the cowboy is an animated figure (Quaternius Universal Base Characters and Animation Library, CC0), a figure of real proportions about 1.86 m tall with his hat: idle when still, walking and running as he moves, the block-out figure hidden; Block-out figure on the start card brings the blocks back', cw.ready && cw.clips >= 10 && cw.still.idle > 0.9 && !cw.still.blocks && cw.still.fig && cw.tall > 1.7 && cw.tall < 2.0 && cw.walk > 0.5 && cw.run > 0.5 && cw.blocksOn.blocks && !cw.blocksOn.fig, JSON.stringify(cw));
  const wallB = await go(0, 0, -4.5, 0, 2500, true); /* (running at the back wall, under the balcony) */
  ok('the back wall stops him (he stays inside it by his own width)', wallB.z >= -7 + 0.25 + 0.04 + 0.29 && wallB.z < -5.5, JSON.stringify(wallB));
  const bar = await go(-4, 0, 1, Math.PI / 2, 2500, true); /* (yaw a quarter turn: forward is -x, at the bar) */
  ok('the bar stops him: he cannot walk through the counter', bar.x >= -6.05 - 0.01 + 0.28 && bar.x < -5, JSON.stringify(bar));
  const st = await go(6.6, 0, 3.4, 0, 5500, false, 'p.y > 4.35 && p.z < -3.8'); /* (at the foot of the stairs on the right, facing up them) */
  ok('the stairs on the right take him up to the balcony (4.4 m up)', st.y > 4.3 && st.z < -3.4, JSON.stringify(st));
  const bal = await go(null, null, null, Math.PI / 2, 2500, true, 'p.x < 2'); /* (along the balcony, towards the gallery over the bar) */
  ok('on the balcony he walks along it at the upper floor, and the railing keeps him from falling into the hall', bal.y > 4.3 && bal.z < -3.6 + 0.01, JSON.stringify(bal));
  const out = await go(0, 0, 4.5, Math.PI, 3800, true, 'p.z > 12'); /* (out through the half-doors, across the porch, down to the street) */
  const doors = await ev(() => window.__frontier.world.doors.map((d) => +d.a.toFixed(2)));
  ok('out through the swinging half-doors (they swing as he passes), across the porch and down the step to the street', out.z > 11.5 && Math.abs(out.y + 0.5) < 0.02, JSON.stringify([out, doors]));
  ok('the camera never ended up inside a wall, a floor or the bar on any of these walks', [a, wallB, bar, st, bal, out].every((r) => r.inside === 0), JSON.stringify([a, wallB, bar, st, bal, out].map((r) => r.inside)));
  // the graphics settings
  const qs = await ev(async () => { const F = window.__frontier, wait = (t) => new Promise((r) => setTimeout(r, t)); F.auto = false; const out = {}; for (const q of ['low', 'medium', 'high', 'ultra']) { F.setQuality(q); await wait(600); out[q] = { w: F.renderer.domElement.width, post: !!F.composer, shadow: F.world.sun.shadow.mapSize.x }; } F.setQuality('medium'); return out; });
  ok('every graphics setting draws with no error; High and Ultra draw at least 1920 pixels across (full HD) with shadows of 2048 and 4096; Low draws without the effects', errors.length === 0 && qs.ultra.w >= 1920 && qs.high.w >= 1920 && qs.ultra.shadow === 4096 && qs.high.shadow === 2048 && qs.ultra.post && !qs.low.post, JSON.stringify(qs) + ' ' + errors.join(' | '));
  if (SHOTS) {
    await ev(() => window.__frontier.setQuality('high'));
    const shot = async (name, x, y, z, yaw, pitch, dist) => { await ev(([x, y, z, yaw, pitch, dist]) => { const P = window.__frontier.player; P.position.set(x, y, z); P.cam.yaw = yaw; P.cam.pitch = pitch; P.cam.dist = dist || 3.4; P.cam.cur = P.cam.dist; }, [x, y, z, yaw, pitch, dist]); await wait(1800); await page.screenshot({ path: path.join(SHOTS, name + '.png') }); };
    await shot('hall', 2, 0, 3.5, -0.6, 0.15, 4); await shot('bar', -4.6, 0, 3.2, -1.9, 0.12, 3); await shot('balcony', -1, 4.4, -5, 2.5, 0.35, 3.5); await shot('doors', 0, 0, 5.5, Math.PI + 0.25, 0.1, 3.4); await shot('street', 2, -0.5, 16, -0.3, 0.12, 4.5); await shot('town', -2, -0.5, 20, Math.PI - 0.5, 0.2, 5.5);
  }
  ok('no error on the page, start to finish', errors.length === 0, errors.join(' | '));
  console.log(results.filter(Boolean).length + ' of ' + results.length + ' Copper Creek checks passed.');
  await browser.close(); server.close(); process.exit(results.every(Boolean) ? 0 : 1);
})();
