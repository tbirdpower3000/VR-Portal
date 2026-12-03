// The jump's checks (js/player.js, 0.6.0): Space jumps about 0.9 m and lands, onto the saloon's porch deck from the
// street, never through a wall or over the balcony railing, not while aiming, not twice in the air, not again while held;
// Jump_Start, Jump_Loop and Jump_Land play.
//   node apps/frontier/test/check-jump.cjs [--shots folder]     (software graphics: slow; it waits for the state, not the clock)
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../..'), i0 = process.argv.indexOf('--shots'), SHOTS = i0 > 0 ? process.argv[i0 + 1] : null;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
const server = http.createServer((qq, s) => { let p = decodeURIComponent(qq.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
const results = []; const ok = (name, pass, got) => { results.push(!!pass); console.log((pass ? 'PASS ' : 'FAIL ') + name + (pass || got == null ? '' : '  (got ' + got + ')')); };
server.listen(0, '127.0.0.1', async () => {
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await (await b.newContext({ viewport: { width: 960, height: 540 } })).newPage(), errs = [];
  p.setDefaultTimeout(240000);
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource.*404/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  await p.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('copperCreek:quality', JSON.stringify('low')); } catch (e) {} });
  await p.goto('http://127.0.0.1:' + server.address().port + '/apps/frontier/?only=none', { waitUntil: 'load' });
  await p.waitForFunction(() => window.__frontier && window.__frontier.S.frames > 5, null, { timeout: 240000 });
  await p.evaluate(() => window.__frontier.featuresReady); await p.click('#play').catch(() => {});
  await p.evaluate(() => { document.getElementById('hint').hidden = true; window.__frontier.auto = false; });
  await p.waitForFunction(() => window.__frontier.player.model.ready, null, { timeout: 240000 });
  const until = (cond, ms) => p.waitForFunction(cond, null, { timeout: ms || 120000, polling: 100 }).then(() => true).catch(() => false);
  const frames = (n) => p.evaluate((n) => new Promise((r) => { const F = window.__frontier.S, f0 = F.frames; (function w() { if (F.frames - f0 >= n) r(); else setTimeout(w, 30); })(); }), n);
  const J = () => p.evaluate(() => { const P = window.__frontier.player, j = P.jump; return { jumps: j.jumps, lands: j.lands, air: P.state.air, ground: P.state.ground, vy: P.state.vy, phase: j.phase, peak: j.peak, base: j.base, pos: P.position.toArray().map((v) => +v.toFixed(3)), seen: Object.assign({}, j.seen) }; });
  const place = (x, y, z, yaw) => p.evaluate(([x, y, z, yaw]) => { const P = window.__frontier.player; P.position.set(x, y, z); P.state.vel.set(0, 0, 0); P.state.air = false; P.state.ground = true; P.cam.yaw = yaw; P.cam.pitch = 0.15; P.input.fwd = 0; P.input.run = false; }, [x, y, z, yaw]);
  const landed = (n) => until(new Function('const P = window.__frontier.player; return P.jump.lands >= ' + n + ' && !P.state.air && P.jump.phase === ""'));
  // 1. a standing jump on the street, twice: the height, the landing, the same every time
  await place(2, -0.5, 16, Math.PI / 2); await frames(4);
  let s = await J(); const j0 = s.jumps, l0 = s.lands;
  await p.keyboard.press('Space'); await landed(l0 + 1); const a1 = await J();
  await p.keyboard.press('Space'); await landed(l0 + 2); const a2 = await J();
  const h1 = a1.peak - a1.base, h2 = a2.peak - a2.base;
  ok('Space jumps: the feet rise 0.8-1.0 m (aimed at 0.9)', a1.jumps === j0 + 1 && h1 >= 0.8 && h1 <= 1.0, JSON.stringify([a1.jumps - j0, h1]));
  ok('it lands back on the street (y -0.5, on the ground, Jump_Land played out)', Math.abs(a1.pos[1] + 0.5) < 0.005 && !a1.air && a1.ground && a1.lands === l0 + 1, JSON.stringify(a1));
  ok('the second jump is the same height as the first (within 2 cm)', a2.jumps === j0 + 2 && Math.abs(h2 - h1) < 0.02, JSON.stringify([h1, h2]));
  ok('Jump_Start, Jump_Loop and Jump_Land all played (each reached full weight on the figure)', a2.seen.start > 0.5 && a2.seen.loop > 0.5 && a2.seen.land > 0.3, JSON.stringify(a2.seen));
  // 2. a running jump: the speed along the ground is kept in the air
  await place(-6, -0.5, 18, Math.PI / 2); /* (forward is -x along the street) */
  await p.evaluate(() => { const P = window.__frontier.player, orig = P.update; window.__rec = { gnd: 0, airMin: 99, airMax: 0 }; P.__orig = orig; P.update = (dt) => { orig(dt); const r = window.__rec; if (P.state.air) { r.airMin = Math.min(r.airMin, P.state.speed); r.airMax = Math.max(r.airMax, P.state.speed); } else if (!P.jump.jumps || P.jump.phase === '') r.gnd = P.state.speed; }; P.input.fwd = 1; P.input.run = true; });
  await until(() => window.__frontier.player.state.speed > 4.6); s = await J();
  await p.evaluate(() => { window.__rec.take = window.__rec.gnd; }); await p.keyboard.press('Space'); await landed(s.lands + 1);
  const rec = await p.evaluate(() => { const P = window.__frontier.player; P.input.fwd = 0; P.input.run = false; P.update = P.__orig; return window.__rec; });
  ok('a running jump keeps its speed in the air (at least 90% of the take-off speed)', rec.take > 4.5 && rec.airMin >= rec.take * 0.9, JSON.stringify(rec));
  // 3. onto the saloon's porch deck (0.5 m up) from the street, at its side end where there is no step
  await place(10.6, -0.5, 8.6, Math.PI / 2); await frames(3);
  await p.evaluate(() => { window.__frontier.player.input.fwd = 1; }); await until(() => window.__frontier.player.position.x < 9.4, 20000); await frames(30); s = await J();
  ok('walking alone does not climb the deck from its side (0.5 m is above the knee)', s.pos[0] > 9.2 && Math.abs(s.pos[1] + 0.5) < 0.01, JSON.stringify(s.pos));
  await p.keyboard.press('Space'); await landed(s.lands + 1); await until(() => window.__frontier.player.position.x < 8.6, 20000); await p.evaluate(() => { window.__frontier.player.input.fwd = 0; }); await frames(4); s = await J();
  ok('a jump takes him up onto the porch deck (standing at y 0, past its edge)', Math.abs(s.pos[1]) < 0.01 && s.pos[0] < 9 && !s.air, JSON.stringify(s.pos));
  // 4. never through a wall: running at the saloon's back wall, jumping again and again
  await place(0, 0, -5, 0); await p.evaluate(() => { const P = window.__frontier.player; P.input.fwd = 1; P.input.run = true; window.__minZ = 0; const orig = P.update; P.__orig = orig; P.update = (dt) => { orig(dt); window.__minZ = Math.min(window.__minZ, P.position.z); }; });
  for (let i = 0; i < 4; i++) { s = await J(); await p.keyboard.press('Space'); await landed(s.lands + 1); }
  s = await J(); const minZ = await p.evaluate(() => { const P = window.__frontier.player; P.input.fwd = 0; P.input.run = false; P.update = P.__orig; return window.__minZ; });
  ok('jumping at the back wall never takes him into it (z stays at least -6.45; the wall is at -7)', minZ >= -6.45 && Math.abs(s.pos[1]) < 0.01 && s.jumps >= j0 + 7, JSON.stringify({ minZ, s }));
  // 5. nor over the balcony railing (1.05 m) into the hall
  await place(0, 4.4, -4.5, Math.PI); await frames(3); await p.evaluate(() => { window.__frontier.player.input.fwd = 1; window.__maxZ = -99; const P = window.__frontier.player, orig = P.update; P.__orig = orig; P.update = (dt) => { orig(dt); window.__maxZ = Math.max(window.__maxZ, P.position.z); }; });
  for (let i = 0; i < 2; i++) { s = await J(); await p.keyboard.press('Space'); await landed(s.lands + 1); }
  s = await J(); const maxZ = await p.evaluate(() => { const P = window.__frontier.player; P.input.fwd = 0; P.update = P.__orig; return window.__maxZ; });
  ok('a jump at the balcony railing does not take him over it (still on the balcony, y 4.4)', maxZ < -3.55 && Math.abs(s.pos[1] - 4.4) < 0.01, JSON.stringify({ maxZ, pos: s.pos }));
  // 6. not while aiming
  await place(2, -0.5, 16, Math.PI / 2); await p.evaluate(() => { window.__frontier.player.aim.want = true; }); await until(() => window.__frontier.player.aim.k > 0.9); s = await J();
  await p.keyboard.press('Space'); await frames(20); const ai = await J(); await p.evaluate(() => { window.__frontier.player.aim.want = false; }); await until(() => window.__frontier.player.aim.k < 0.05);
  ok('no jump while aiming', ai.jumps === s.jumps && !ai.air && Math.abs(ai.pos[1] + 0.5) < 0.005, JSON.stringify([s.jumps, ai.jumps, ai.pos]));
  // 7. no double jump: Space again in the air does nothing
  /* (the two presses in the air are sent from inside the game's own update, at the first picture going up and the first coming
     down, so a slow machine cannot let him land before they arrive; a key sent from outside sometimes came after the landing) */
  s = await J();
  await p.evaluate(() => { const P = window.__frontier.player, orig = P.update, key = (t) => dispatchEvent(new KeyboardEvent(t, { code: 'Space', key: ' ' })); P.__orig = orig; window.__dj = { up: false, down: false, airAtUp: false, airAtDown: false };
    P.update = (dt) => { const d = window.__dj; if (P.state.air && P.state.vy > 0 && !d.up) { d.up = true; d.airAtUp = P.state.air; key('keydown'); key('keyup'); } else if (P.state.air && P.state.vy < 0 && !d.down) { d.down = true; d.airAtDown = P.state.air; key('keydown'); key('keyup'); } orig(dt); }; });
  await p.keyboard.press('Space'); await until(() => window.__dj.down); await landed(s.lands + 1); await frames(15); const dj = await J();
  const djr = await p.evaluate(() => { const P = window.__frontier.player; P.update = P.__orig; return window.__dj; });
  ok('no double jump: Space pressed twice more in the air (going up, coming down), one jump only, no higher', djr.airAtUp && djr.airAtDown && dj.jumps === s.jumps + 1 && dj.peak - dj.base <= 1.0 && !dj.air, JSON.stringify([djr, dj.jumps - s.jumps, dj.peak - dj.base]));
  // 8. holding Space (with the keyboard's repeats) jumps once
  s = await J(); await p.keyboard.down('Space');
  const rep = () => p.evaluate(() => dispatchEvent(new KeyboardEvent('keydown', { code: 'Space', key: ' ', repeat: true })));
  await until(() => window.__frontier.player.state.air); for (let i = 0; i < 3; i++) { await rep(); await frames(2); }
  await landed(s.lands + 1); for (let i = 0; i < 6; i++) { await rep(); await frames(3); } const hd = await J(); await p.keyboard.up('Space');
  ok('holding Space does not bounce: one jump, then still on the ground with Space held', hd.jumps === s.jumps + 1 && !hd.air, JSON.stringify([hd.jumps - s.jumps, hd.air]));
  // a picture mid-jump: the game held still at the top of a jump (the player's update stopped for the picture)
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true }); await place(1.5, -0.5, 14.5, Math.PI * 0.85); await frames(10);
    await p.evaluate(() => { const P = window.__frontier.player, orig = P.update; P.__orig = orig; window.__held = false; P.update = (dt) => { if (window.__held) return; orig(dt); if (P.jump.phase === 'loop' && P.state.air) window.__held = true; }; P.cam.dist = 3.4; });
    s = await J(); await p.keyboard.press('Space'); await until(() => window.__held); const mid = await J();
    await p.screenshot({ path: path.join(SHOTS, 'mid-jump.png') }); console.log('picture: ' + path.join(SHOTS, 'mid-jump.png') + ' ' + JSON.stringify({ phase: mid.phase, up: +(mid.pos[1] - mid.base).toFixed(2), w: await p.evaluate(() => window.__frontier.player.model.w) }));
    await p.evaluate(() => { const P = window.__frontier.player; P.update = P.__orig; }); await landed(s.lands + 1);
  }
  ok('no page errors', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b.close(); server.close();
  const pass = results.filter(Boolean).length; console.log(pass + ' of ' + results.length + (pass === results.length ? ' PASS' : ' FAIL')); process.exit(pass === results.length ? 0 : 1);
});
