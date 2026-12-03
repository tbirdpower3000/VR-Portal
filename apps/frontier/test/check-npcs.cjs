// Checks the townsfolk (js/features/npcs.js) in a desktop browser with software graphics. node apps/frontier/test/check-npcs.cjs
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
let fails = 0; const ok = (n, p, got) => { if (!p) fails++; console.log((p ? '  PASS ' : '  FAIL ') + n + (p || got == null ? '' : '  (got ' + got + ')')); };
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await (await b.newContext({ viewport: { width: 960, height: 540 } })).newPage(), errs = [], reqs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 160)); });
  p.on('request', (r) => reqs.push(r.url().replace(/^https?:\/\/[^/]+/, '')));
  /* (a 404 counts, except another feature's module not yet written, and models/people/ while those figures are still being made) */
  p.on('response', (r) => { if (r.status() >= 400) { const u = r.url(); if (!/\/js\/features\/(?!npcs\.js)[a-z]+\.js/.test(u) && !/\/models\/people\//.test(u)) errs.push(r.status() + ' ' + u.replace(/^https?:\/\/[^/]+/, '')); } });
  await p.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('copperCreek:quality', '"low"'); } catch (e) {} });
  await p.goto('http://127.0.0.1:' + server.address().port + '/apps/frontier/?only=npcs', { waitUntil: 'load' });
  await p.waitForFunction(() => window.__frontier && window.__frontier.S.frames > 5, null, { timeout: 120000 });
  await p.evaluate(() => window.__frontier.featuresReady);
  const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.click('#play').catch(() => {}); await ev(() => { window.__frontier.auto = false; });
  await wait(1500);
  const s = await ev(() => { const F = window.__frontier, N = F.world.npcs; return { err: F.featureErrors.npcs || null, has: F.feats.some((f) => f.name === 'npcs'), n: N && N.list.length, roles: N && N.list.map((q) => q.role), people: N && N.people, files: N && N.list.map((q) => q.file) }; });
  ok('the feature loads with no error', s.has && !s.err, JSON.stringify(s));
  const R = (r) => s.roles.filter((x) => x === r).length;
  ok('a barman, 2-3 card players, 3-4 on the street (2 talking, 1-2 walking)', R('barman') === 1 && R('cards') >= 2 && R('cards') <= 3 && R('talk') === 2 && R('walk') >= 1 && R('walk') <= 2, JSON.stringify(s.roles));
  console.log('    figures from: ' + [...new Set(s.files)].join(', ') + (s.people ? '' : ' (models/people/ not there yet: the cowboy, re-tinted)'));
  const g = await ev(() => { const F = window.__frontier, THREE = F.THREE, N = F.world.npcs; F.scene.updateMatrixWorld(true);
    return N.list.map((q) => { const bb = new THREE.Box3(); let culled = 0, skinned = 0, geo = [];
      q.fig.traverse((o) => { if (o.isSkinnedMesh) { skinned++; if (o.frustumCulled) culled++; o.computeBoundingBox(); bb.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld)); geo.push(o.geometry.uuid); } });
      return { role: q.role, file: q.file, clip: q.clip(), x: +q.root.position.x.toFixed(2), y: +q.root.position.y.toFixed(2), z: +q.root.position.z.toFixed(2), yaw: q.yaw, lo: +bb.min.y.toFixed(3), hi: +bb.max.y.toFixed(3), tall: +(bb.max.y - bb.min.y).toFixed(2), skinned, culled, geo: geo.join(','), seat: q.seat || null }; }); });
  console.log('    ' + g.map((q) => q.role + '@(' + q.x + ',' + q.y + ',' + q.z + ') ' + q.clip + ' ' + q.tall + 'm').join('\n    '));
  console.log('    renderer: ' + JSON.stringify(await ev(() => window.__frontier.renderer.info.memory)));
  ok('every skinned mesh has frustumCulled = false', g.every((q) => q.skinned > 0 && q.culled === 0), JSON.stringify(g.map((q) => [q.skinned, q.culled])));
  const byFile = {}; g.forEach((q) => { (byFile[q.file] = byFile[q.file] || new Set()).add(q.geo); });
  const loads = (f) => reqs.filter((u) => u.includes('/models/' + f)).length;
  ok('one load per file: figures from one file share its geometry; anims.glb and cowboy.glb fetched no more than the player and this feature do', Object.values(byFile).every((st) => st.size === 1) && loads('anims.glb') <= 2 && loads('cowboy.glb') <= 2 && reqs.filter((u) => u.includes('/models/people/')).length <= 6, JSON.stringify({ geos: Object.fromEntries(Object.entries(byFile).map(([k, v]) => [k, v.size])), anims: loads('anims.glb'), cowboy: loads('cowboy.glb') }));
  const standing = g.filter((q) => q.role !== 'cards');
  ok('standing heights 1.7-1.9 m', standing.every((q) => q.tall >= 1.7 && q.tall <= 1.9), JSON.stringify(standing.map((q) => q.tall)));
  const bar = g.find((q) => q.role === 'barman');
  const barFit = await ev(() => { const F = window.__frontier, THREE = F.THREE, q = F.world.npcs.list.find((x) => x.role === 'barman'), bb = new THREE.Box3(); F.scene.updateMatrixWorld(true);
    q.fig.traverse((o) => { if (o.isSkinnedMesh) { o.computeBoundingBox(); bb.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
    const shrink = bb.clone().expandByVector(new THREE.Vector3(-0.03, 0, -0.03)); /* (a hand's breadth of leeway) */
    const bar = F.world.solid.filter((b) => b.max.x > -7.8 && b.min.x < -5.9 && b.max.x < -5.5 && b.max.y > 0.8 && b.max.y < 1.25 && b.max.z - b.min.z > 5);
    return { into: bar.filter((b) => b.intersectsBox(shrink)).map((b) => [b.min.x, b.max.x, b.min.z, b.max.z, b.max.y].map((v) => +v.toFixed(2))), box: [bb.min.x, bb.max.x, bb.min.z, bb.max.z].map((v) => +v.toFixed(2)), barEnd: Math.max(...bar.map((b) => b.max.z)) }; });
  ok('the barman stands at the bar (just past the counter\'s end, by the back bar), on the floor, his body not in the counter or the cupboards', bar.x > -7.5 && bar.x < -7.0 && bar.z > barFit.barEnd && bar.z < barFit.barEnd + 0.8 && Math.abs(bar.y) < 0.01 && Math.abs(bar.lo - bar.y) < 0.08 && barFit.into.length === 0, JSON.stringify([bar, barFit]));
  const cards = g.filter((q) => q.role === 'cards');
  ok('card players seated (Sitting_Idle_Loop) round one table, hips at the seat, no feet through the floor, not sunk in the seat', cards.every((q) => q.clip === 'Sitting_Idle_Loop' && Math.hypot(q.x + 2.5, q.z - 0.5) < 1.3 && q.seat && q.seat.hipY > 0.55 && q.seat.hipY < 0.72 && q.seat.footY >= 0 && q.lo > -0.02 && q.hi > 1.1 && q.hi < 1.6), JSON.stringify(cards.map((q) => [q.clip, q.seat, q.lo, q.hi])));
  const tk = g.filter((q) => q.role === 'talk'); const face = (a, b2) => { const d = Math.atan2(b2.x - a.x, b2.z - a.z) - a.yaw; return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); };
  ok('two in the street facing each other, at least one talking', tk.length === 2 && face(tk[0], tk[1]) < 0.2 && face(tk[1], tk[0]) < 0.2 && tk.some((q) => q.clip === 'Idle_Talking_Loop') && tk.every((q) => q.z > 11 && Math.abs(q.lo - q.y) < 0.08), JSON.stringify(tk));
  const inDoor = (x, z) => x > -1 && x < 1 && z > 6 && z < 11, onStairs = (x, z, y) => x > 5.4 && x < 7.8 && z > -3.7 && z < 2.7 && y < 4.5;
  ok('nobody on the stairs or in the doorway', g.every((q) => !inDoor(q.x, q.z) && !onStairs(q.x, q.z, q.y)), JSON.stringify(g.map((q) => [q.x, q.z])));
  // walkers: walk, move, keep clear of the door for 8 s
  const wk = await ev(async () => { const N = window.__frontier.world.npcs, W = N.list.filter((q) => q.role === 'walk'), t0 = W.map((q) => [q.root.position.x, q.root.position.z]), seen = new Set(); let door = 0, maxStep = 0, last = t0.map((a) => a.slice());
    window.__frontier.player.position.set(0, 0, -4);
    for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 200)); W.forEach((q, j) => { seen.add(q.clip()); const x = q.root.position.x, z = q.root.position.z; if (x > -1.3 && x < 1.3 && z > 6 && z < 11) door++; maxStep = Math.max(maxStep, Math.hypot(x - last[j][0], z - last[j][1])); last[j] = [x, z]; }); }
    return { moved: W.map((q, j) => +Math.hypot(q.root.position.x - t0[j][0], q.root.position.z - t0[j][1]).toFixed(2)), seen: [...seen], door, maxStep: +maxStep.toFixed(2) }; });
  ok('walkers walk (Walk_Loop) slowly along the porches, never through the saloon door', wk.seen.includes('Walk_Loop') && wk.moved.every((m) => m > 1) && wk.door === 0 && wk.maxStep < 0.6, JSON.stringify(wk));
  // the barman: talks now and then; turns to face the player within 4 m
  const bm = await ev(async () => { const F = window.__frontier, P = F.player, q = F.world.npcs.list.find((x) => x.role === 'barman'), seen = new Set(), sl = (t) => new Promise((r) => setTimeout(r, t));
    const y0 = q.yaw; P.position.set(-5.0, 0, 4.4); P.state.vel.set(0, 0, 0); for (let i = 0; i < 12; i++) { await sl(250); seen.add(q.clip()); }
    const want = Math.atan2(P.position.x - q.root.position.x, P.position.z - q.root.position.z), err = Math.abs(Math.atan2(Math.sin(want - q.yaw), Math.cos(want - q.yaw)));
    q.t = 99; await sl(600); seen.add(q.clip()); q.t = 99; await sl(600); seen.add(q.clip());
    P.position.set(2, 0, 4.4); await sl(3000); const back = Math.abs(Math.atan2(Math.sin(q.yaw - Math.PI / 2), Math.cos(q.yaw - Math.PI / 2)));
    return { y0, near: q.yaw, err: +err.toFixed(2), back: +back.toFixed(2), seen: [...seen] }; });
  ok('the barman turns to face a player within 4 m, and back to the room when he leaves', bm.err < 0.25 && bm.back < 0.15, JSON.stringify(bm));
  ok('the barman idles (Idle_Loop) and now and then talks (Idle_Talking_Loop)', bm.seen.includes('Idle_Loop') && bm.seen.includes('Idle_Talking_Loop'), JSON.stringify(bm.seen));
  // collision: the player cannot stand inside anyone
  const col = await ev(async () => { const F = window.__frontier, P = F.player, out = [];
    for (const q of F.world.npcs.list.filter((x) => x.role !== 'walk')) { const c = q.role === 'cards' ? q.centre : q.root.position; P.position.set(c.x + 0.05, q.root.position.y > -0.1 ? 0 : -0.5, c.z + 0.05); P.state.vel.set(0, 0, 0); await new Promise((r) => setTimeout(r, 250)); out.push(+(Math.hypot(P.position.x - c.x, P.position.z - c.z) - q.radius).toFixed(2)); }
    return out; });
  ok('the player is pushed out of each person', col.every((d) => d > 0.2), JSON.stringify(col));
  ok('no page errors', errs.length === 0, errs.join('|'));
  console.log(fails ? 'FAIL (' + fails + ')' : 'PASS'); await b.close(); server.close(); process.exit(fails ? 1 : 0);
})();
