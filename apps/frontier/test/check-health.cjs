// Checks Wade's grit (js/features/health.js) in a desktop browser with software graphics. node apps/frontier/test/check-health.cjs
// Loads only the town and this feature (?only=town,health). Times are game time (the picture clock), not the wall clock.
// Optional: SHOT=<folder> saves a picture of the grit row and the red edge there.
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
let fails = 0; const ok = (n, p, got) => { if (!p) fails++; console.log((p ? '  PASS ' : '  FAIL ') + n + (p || got == null ? '' : '  (got ' + got + ')')); };
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
  const p = await (await b.newContext({ viewport: { width: 960, height: 540 } })).newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 160)); });
  p.on('response', (r) => { if (r.status() >= 400) errs.push(r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
  await p.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('copperCreek:quality', '"low"'); } catch (e) {} });
  await p.goto('http://127.0.0.1:' + server.address().port + '/apps/frontier/?only=town,health', { waitUntil: 'load' });
  await p.waitForFunction(() => window.__frontier && window.__frontier.S.frames > 5, null, { timeout: 180000 });
  await p.evaluate(() => window.__frontier.featuresReady);
  const ev = (f, a) => p.evaluate(f, a);
  await p.click('#play').catch(() => {}); await ev(() => { window.__frontier.auto = false; document.getElementById('hint').hidden = true; });
  const waitGame = async (sec) => { const t0 = await ev(() => window.__frontier.S.t); await p.waitForFunction((t) => window.__frontier.S.t >= t, t0 + sec, { timeout: 300000, polling: 50 }); };
  const waitFrames = async (n) => { const f0 = await ev(() => window.__frontier.S.frames); await p.waitForFunction((f) => window.__frontier.S.frames >= f, f0 + n, { timeout: 300000, polling: 50 }); };
  const shot = process.env.SHOT;

  const s0 = await ev(() => { const F = window.__frontier, H = F.world.health, c = document.getElementById('cc-grit'), r = c && c.getBoundingClientRect();
    return { err: F.featureErrors.health || null, has: F.feats.some((f) => f.name === 'health'), grit: H && H.grit, max: H && H.max, rect: r && [r.left, r.top, r.width, r.height], draws: H && H.draws, api: H && typeof H.hurt }; });
  ok('the feature loads with no error; world.health { grit 5, max 5, hurt(n) }', s0.has && !s0.err && s0.grit === 5 && s0.max === 5 && s0.api === 'function', JSON.stringify(s0));
  ok('the grit row is one canvas at the top left, drawn once at the start', s0.rect && s0.rect[0] < 40 && s0.rect[1] < 40 && s0.rect[2] < 260 && s0.draws === 1, JSON.stringify(s0.rect) + ' draws ' + s0.draws);
  const src = fs.readFileSync(path.join(__dirname, '../js/features/health.js'), 'utf8'), px = [...src.matchAll(/(\d+(?:\.\d+)?)px (?:Georgia|serif)|font:\s*(\d+)px/g)].map((m) => +(m[1] || m[2]));
  ok('words are 16 px or more (the grit label 17, the come-to line 20)', px.length >= 2 && px.every((n) => n >= 16), JSON.stringify(px));

  // ---- a hit in the open street: grit down, the red edge, a 1.2 m push away from the hit ----
  await ev(() => { const F = window.__frontier, P = F.player.position; P.set(2, -0.5, 14); F.player.state.vel.set(0, 0, 0); });
  await waitFrames(3);
  const h1 = await ev(() => { const F = window.__frontier, P = F.player.position, H = F.world.health, x0 = P.x, z0 = P.z, d0 = H.draws;
    const el = document.getElementById('cc-hurt'); window.__redMax = 0; new MutationObserver(() => { const o = +el.style.opacity; if (o > window.__redMax) window.__redMax = o; }).observe(el, { attributes: true, attributeFilter: ['style'] });
    window.dispatchEvent(new CustomEvent('cc-hurt', { detail: { amount: 1, from: { x: x0 + 3, z: z0 }, by: 'test' } }));
    return { x0, z0, grit: H.grit, flash: H.flash, drew: H.draws - d0 }; });
  await waitFrames(1);
  const op1 = await ev(() => window.__redMax);
  if (shot) await p.screenshot({ path: path.join(shot, 'health-hurt.png') });
  ok("'cc-hurt' takes the amount off (5 to 4) and draws the row again once", h1.grit === 4 && h1.drew === 1, JSON.stringify(h1));
  ok('the red edge shows at full on the next picture, however long it took', op1 === 1, op1);
  await waitGame(0.6);
  const h2 = await ev(() => { const F = window.__frontier, P = F.player.position, H = F.world.health; return { x: P.x, z: P.z, knock: H.knock, flash: H.flash, op: +getComputedStyle(document.getElementById('cc-hurt')).opacity }; });
  ok('the red edge has faded by 0.6 s of game time (it fades over 0.4 s)', h2.flash === 0 && h2.op === 0, JSON.stringify(h2));
  const moved = Math.hypot(h2.x - h1.x0, h2.z - h1.z0);
  ok('the knockback moves him 1.2 m away from where the hit came from (-x here)', Math.abs(moved - 1.2) < 0.08 && h2.x < h1.x0 - 1.1, moved.toFixed(3) + ' to (' + h2.x.toFixed(2) + ',' + h2.z.toFixed(2) + ')');

  // ---- a hit that would push him into a wall: the sheriff's front wall, hit from the street ----
  const wall = await ev(() => { const F = window.__frontier, P = F.player.position, H = F.world.health, info = F.scene.userData.townInfo, rec = info && info.buildings.find((q) => q.name === 'sheriff');
    const wz = rec ? rec.wall[0][2] : null; if (wz == null) return { none: true };
    P.set(-8, -0.1, wz - 0.42); F.player.state.vel.set(0, 0, 0); return { wz }; });
  if (wall.none) ok('the sheriff building is there to push against', false, 'no town info');
  else {
    await waitFrames(3);
    const w0 = await ev(() => { const F = window.__frontier, P = F.player.position, H = F.world.health, b0 = H.blocked; window.dispatchEvent(new CustomEvent('cc-hurt', { detail: { amount: 1, from: { x: P.x, z: P.z - 4 }, by: 'test' } })); return { z: P.z, b0 }; });
    await waitGame(0.5);
    const w1 = await ev(() => { const F = window.__frontier, P = F.player.position, H = F.world.health; let inside = 0;
      for (const bx of F.world.solid) { if (bx.max.y <= P.y + 0.45 || bx.min.y >= P.y + 1.75) continue; const cx = Math.max(bx.min.x, Math.min(P.x, bx.max.x)), cz = Math.max(bx.min.z, Math.min(P.z, bx.max.z)); if (Math.hypot(P.x - cx, P.z - cz) < 0.28) inside++; }
      return { z: P.z, blocked: H.blocked, inside, grit: H.grit }; });
    ok('the knockback stops at the wall: he ends outside every solid box, short of the full 1.2 m, and the push is counted as blocked', w1.inside === 0 && w1.z <= wall.wz - 0.28 && w1.z - w0.z < 1.0 && w1.blocked === w0.b0 + 1, JSON.stringify({ wallZ: wall.wz, from: w0.z, to: w1.z, inside: w1.inside, blocked: w1.blocked }));
  }

  // ---- grit coming back: nothing for 6 s after a hit, then 1 point each 8 s (the feature's own update, driven with game time) ----
  const rg = await ev(() => { const F = window.__frontier, H = F.world.health, f = F.feats.find((q) => q.name === 'health'); H.debug.set(5); H.hurt(2); const out = { after: H.grit }; let t = 0;
    const run = (to) => { while (t < to - 1e-9) { f.update(0.1, 0, true); t += 0.1; } return H.grit; };
    out.at5_9 = run(5.9); out.at13_9 = run(13.9); out.at14_1 = run(14.1); out.at21_9 = run(21.9); out.at22_1 = run(22.1); out.at40 = run(40); return out; });
  ok('regen: none before 6 s, +1 at 14 s, +1 at 22 s, never over 5', rg.after === 3 && rg.at5_9 === 3 && rg.at13_9 === 3 && rg.at14_1 === 4 && rg.at21_9 === 4 && rg.at22_1 === 5 && rg.at40 === 5, JSON.stringify(rg));
  const rg2 = await ev(() => { const F = window.__frontier, H = F.world.health, f = F.feats.find((q) => q.name === 'health'); H.debug.set(5); H.hurt(1); let t = 0; while (t < 10) { f.update(0.1, 0, true); t += 0.1; } H.hurt(1); const a = H.grit; t = 0; while (t < 13.9) { f.update(0.1, 0, true); t += 0.1; } return { a, b: H.grit }; });
  ok('a new hit starts the 6 s wait again', rg2.a === 3 && rg2.b === 3, JSON.stringify(rg2));
  await ev(() => window.__frontier.world.health.debug.set(5)); await waitGame(0.5);

  // ---- out cold: to black over 1 s, placed at the edge of town facing the wreck, grit full, 'cc-down', the line ----
  await ev(() => { const F = window.__frontier, P = F.player.position; P.set(2, -0.5, 14); window.__down = 0; addEventListener('cc-down', () => { window.__down++; window.__downT = F.S.t; });
    window.__blackMax = 0; window.__blackSeen = []; const el = document.getElementById('cc-black');
    new MutationObserver(() => { const o = +el.style.opacity; if (o > window.__blackMax) window.__blackMax = o; window.__blackSeen.push([+F.S.t.toFixed(2), o]); }).observe(el, { attributes: true, attributeFilter: ['style'] });
    window.__t0 = F.S.t; window.dispatchEvent(new CustomEvent('cc-hurt', { detail: { amount: 9, from: { x: 0, z: 14 }, by: 'test' } })); });
  const dn0 = await ev(() => { const H = window.__frontier.world.health; return { grit: H.grit, down: H.down }; });
  const ign = await ev(() => { const H = window.__frontier.world.health; return H.hurt(1); });
  await p.waitForFunction(() => window.__down > 0, null, { timeout: 300000, polling: 50 });
  const dn = await ev(() => { const F = window.__frontier, P = F.player.position, S = F.player.state, H = F.world.health, w = document.getElementById('cc-wake');
    const want = Math.atan2(75 - 30, -75 - 0), d = Math.atan2(Math.sin(S.yaw - want), Math.cos(S.yaw - want)), cf = Math.atan2(-Math.sin(F.player.cam.yaw), -Math.cos(F.player.cam.yaw)), dc = Math.atan2(Math.sin(cf - want), Math.cos(cf - want));
    return { at: [P.x, P.y, P.z].map((v) => +v.toFixed(2)), yawErr: +Math.abs(d).toFixed(3), camErr: +Math.abs(dc).toFixed(3), grit: H.grit, downs: H.downs, cc: window.__down, line: w.hidden ? '' : w.textContent, size: parseFloat(getComputedStyle(w).fontSize), dt: +(window.__downT - window.__t0).toFixed(2), blackMax: window.__blackMax, seen: window.__blackSeen.slice(0, 30) }; });
  ok('at 0 grit he is down and a further hit does nothing', dn0.grit === 0 && dn0.down === true && ign === false, JSON.stringify([dn0, ign]));
  const mids = dn.seen.filter((q) => q[1] > 0 && q[1] < 1).length;
  ok('the screen goes fully black first, through steps between, over about 1 s of game time (a picture here can take up to 0.5 s)', dn.blackMax === 1 && dn.dt >= 0.95 && dn.dt < 1.6 && mids >= 1, JSON.stringify({ dt: dn.dt, max: dn.blackMax, steps: dn.seen.length }));
  ok("then 'cc-down' fires once, he is at (30, -0.5, 0) facing the wreck (body and camera), grit back to 5", dn.cc === 1 && dn.downs === 1 && Math.hypot(dn.at[0] - 30, dn.at[2]) < 0.6 && Math.abs(dn.at[1] + 0.5) < 0.05 && dn.yawErr < 0.05 && dn.camErr < 0.05 && dn.grit === 5, JSON.stringify(dn));
  ok('"Wade comes to on the edge of town." shows, 16 px or more', dn.line === 'Wade comes to on the edge of town.' && dn.size >= 16, dn.line + ' ' + dn.size);
  if (shot) await p.screenshot({ path: path.join(shot, 'health-down.png') });
  await p.waitForFunction(() => !window.__frontier.world.health.down, null, { timeout: 300000, polling: 100 });
  const up = await ev(() => ({ op: +getComputedStyle(document.getElementById('cc-black')).opacity, line: !document.getElementById('cc-wake').hidden, grit: window.__frontier.world.health.grit }));
  ok('then the black lifts and the line goes; hits land again', up.op === 0 && !up.line && up.grit === 5, JSON.stringify(up));

  // ---- nothing made per picture: the update, run 20,000 times through a hit, a push, the red edge, regen and a blackout ----
  // (the heap reading itself carries a fixed cost of some hundreds of KB here, so the same scene is measured over a short run
  // and a long one: what is made per update shows as the difference, per extra update)
  const mem = await ev(() => { const F = window.__frontier, H = F.world.health, f = F.feats.find((q) => q.name === 'health'), P = F.player.position; if (!window.gc || !performance.memory) return { none: true };
    const grow = (n, down) => { P.set(2, -0.5, 14); H.debug.set(5); H.hurt(down ? 9 : 1, { x: 3, z: 14 }); f.update(0.001, 0, true); window.gc(); window.gc(); const m0 = performance.memory.usedJSHeapSize;
      for (let i = 0; i < n; i++) f.update(down ? 0.0008 : 0.001, 0, true); const d = performance.memory.usedJSHeapSize - m0; if (down) for (let i = 0; i < 5000 && H.down; i++) f.update(0.01, 0, true); return d; };
    const out = { warm: [grow(20000, false), grow(4000, true)] }; /* (first: compiling the code takes heap once) */
    out.hit = [grow(2000, false), grow(20000, false)]; out.down = [grow(400, true), grow(4000, true)]; /* (20 s of game: the push, the red edge, the 6 s wait, regen; and a whole blackout) */
    out.perHit = +((out.hit[1] - out.hit[0]) / 18000).toFixed(3); out.perDown = +((out.down[1] - out.down[0]) / 3600).toFixed(3); out.downs = H.downs; out.after = H.down; return out; });
  if (mem.none) ok('the browser gives a precise heap size (for the next check)', false, 'no gc or performance.memory');
  else ok('nothing allocated per picture: once warm, 10 times as many updates (a hit, the push, the red edge, regen; a blackout) take under 16 KB more heap (one 16-byte object a picture would add 288 KB and 58 KB)', mem.hit[1] - mem.hit[0] < 16384 && mem.down[1] - mem.down[0] < 16384 && mem.downs >= 4 && mem.after === false, JSON.stringify(mem));
  const body = (src.match(/function update\(dt\) \{([\s\S]*?)\n  \}\n/) || [])[1] || '', inner = (src.match(/function inWall\(x, z\) \{([\s\S]*?)\n  \}\n/) || [])[1] || '';
  ok('and in the source: no new, no arrow functions, array or object literals in update() or the wall test', body.length > 200 && inner.length > 50 && !/\bnew\b|=>|\[\s*[^\]\s]|\{\s*\w+\s*:/.test(body.replace(/OP\[\w+\]/g, '').replace(/sol\[i\]/g, '') + inner.replace(/sol\[i\]/g, '')), body.length + '/' + inner.length);

  ok('no page errors', errs.length === 0, errs.join('|'));
  console.log(fails ? 'FAIL (' + fails + ')' : 'PASS'); await b.close(); server.close(); process.exit(fails ? 1 : 0);
})();
