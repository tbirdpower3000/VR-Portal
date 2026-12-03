// Checks the town feature (real buildings and street props). node apps/frontier/test/check-town.cjs   Prints PASS or FAIL.
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
const res = []; const ok = (n, p, got) => { res.push(!!p); console.log((p ? '  ok   ' : '  FAIL ') + n + (p || got == null ? '' : '  (got ' + got + ')')); };
(async () => {
  const kitDir = path.join(__dirname, '../models/town'), kitBytes = fs.readdirSync(kitDir).reduce((n, f) => n + fs.statSync(path.join(kitDir, f)).size, 0);
  ok('the town models are under 25 MB, with credits and the CC0 licence beside them', kitBytes < 25e6 && fs.existsSync(path.join(kitDir, 'CREDITS.txt')) && fs.existsSync(path.join(kitDir, 'LICENSE-CC0.txt')), kitBytes);
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), pg = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage(), errs = [];
  pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('copperCreek:quality', '"low"'); } catch (e) {} });
  await pg.goto('http://127.0.0.1:' + server.address().port + '/apps/frontier/?only=town', { waitUntil: 'load' });
  await pg.waitForFunction(() => window.__frontier && window.__frontier.S.frames > 5, null, { timeout: 180000 });
  await pg.evaluate(() => window.__frontier.featuresReady);
  const s = await pg.evaluate(() => {
    const F = window.__frontier, T = F.THREE, town = F.scene.getObjectByName('town'), info = window.__town || {};
    const blds = town ? town.children.filter((o) => /^bld-/.test(o.name)) : [], props = town ? town.children.filter((o) => /^prop-/.test(o.name)) : [];
    const mats = new Set(); if (town) town.traverse((o) => { if (o.isMesh) mats.add(o.material); });
    const matsOk = [...mats].every((m) => m.isMeshStandardMaterial && (!m.map || m.map.colorSpace === T.SRGBColorSpace));
    const across = blds.filter((o) => o.userData.face < 0).length, beside = blds.filter((o) => o.userData.face > 0).length;
    const wallsIn = (info.buildings || []).every((bd) => F.world.solid.some((x) => Math.abs(x.min.x - bd.wall[0][0]) < 0.01 && Math.abs(x.max.z - bd.wall[1][2]) < 0.01));
    const big = (info.props || []).filter((p) => ['wagon', 'cart', 'tower', 'barrel', 'barrelWater', 'barrelHay', 'rail', 'lamp'].includes(p.model));
    // nothing of the town's in the saloon's doorway, the street before it, or the saloon; all inside the town's bounds
    const boxes = []; if (town) town.children.forEach((o) => boxes.push([o.name, new T.Box3().setFromObject(o)]));
    const keepClear = [new T.Box3(new T.Vector3(-1, -1, 6), new T.Vector3(1, 10, 11)), new T.Box3(new T.Vector3(-4, -1, 6), new T.Vector3(5, 10, 17)), new T.Box3(new T.Vector3(-8, -1, -7), new T.Vector3(8, 12, 7))];
    const clash = boxes.filter(([, bx]) => keepClear.some((k) => k.intersectsBox(bx))).map(([n]) => n);
    const outside = boxes.filter(([, bx]) => bx.min.x < -40 || bx.max.x > 40 || bx.min.z < -15 || bx.max.z > 45).map(([n]) => n);
    // world.js's block-out props in the street (box wagon, trough, barrels near z 26, two hitching rails): no triangle of its
    // meshes left inside their boxes, and none of world.solid's boxes either
    const OLD = [[-7.6, -0.6, 12.85, -4.4, 0.65, 13.15], [4.4, -0.6, 12.85, 7.6, 0.65, 13.15], [-1.2, -0.6, 12.8, 1.2, 0.2, 13.6], [6.9, -0.6, 15.9, 9.1, 1.3, 20.1], [-3.4, -0.6, 25.6, -2.6, 0.5, 26.4], [-2.6, -0.6, 26.0, -1.8, 0.5, 26.8], [8.6, -0.6, 25.6, 9.4, 0.5, 26.4]].map((a) => new T.Box3(new T.Vector3(a[0], a[1], a[2]), new T.Vector3(a[3], a[4], a[5])));
    const pt = new T.Vector3(), inOld = () => OLD.some((k) => k.containsPoint(pt)); let oldTris = 0;
    F.scene.children.forEach((o) => { if (!o.isMesh || o.isInstancedMesh || o.name === 'town-marks') return; const P = o.geometry.attributes.position, I = o.geometry.index, n = I ? I.count : P.count;
      for (let t = 0; t < n; t += 3) { let all = true; for (let k = 0; k < 3 && all; k++) { pt.fromBufferAttribute(P, I ? I.getX(t + k) : t + k).applyMatrix4(o.matrixWorld); all = inOld(); } if (all) oldTris++; } });
    const oldSolid = F.world.solid.filter((bx) => OLD.some((k) => k.containsBox(bx))).length;
    // the ruts and hoof scuffs: none in the street before the saloon (x -4..5, z 6..17), all inside the town
    const mk = F.scene.getObjectByName('town-marks'); let marksBad = mk ? 0 : -1; if (mk) { const P = mk.geometry.attributes.position; for (let i = 0; i < P.count; i++) { const x = P.getX(i), z = P.getZ(i); if ((x > -4 && x < 5 && z > 6 && z < 17) || x < -40 || x > 40 || z < -15 || z > 45) marksBad++; } }
    return { oldTris, oldSolid, cleared: info.cleared, marksBad, marks: info.marks, strike: info.strike, n: blds.length, across, beside, names: blds.map((o) => o.name), props: props.length, bigSolid: big.every((p) => p.solid), big: big.length, matsOk, mats: mats.size, wallsIn, clash, outside, heights: (info.buildings || []).map((x) => x.height), errs: F.featureErrors };
  });
  ok('at least 5 real buildings, across from and beside the saloon, named bld-<name>', s.n >= 5 && s.across >= 3 && s.beside >= 1 && s.names.includes('bld-store') && s.names.includes('bld-sheriff'), JSON.stringify(s.names));
  ok('each building\'s walls are a box in world.solid; buildings 6 to 14 m tall (doors 2.2 m)', s.wallsIn && s.heights.every((h) => h > 6 && h < 14), JSON.stringify(s.heights));
  ok('at least 12 street props; the large ones (wagon, cart, tower, barrels, rails, lamps) are solid', s.props >= 12 && s.big >= 8 && s.bigSolid, s.props + ' ' + s.big);
  ok('every material is MeshStandardMaterial, colour pictures in sRGB', s.matsOk, s.mats);
  ok('nothing in the saloon, its doorway or the street in front of it; everything inside x -40..40, z -15..45', !s.clash.length && !s.outside.length, JSON.stringify([s.clash, s.outside]));
  ok('world.js\'s block-out props (box wagon, trough, barrels, two hitching rails) are gone from the street and from world.solid', s.cleared && s.cleared.tris > 0 && s.oldTris === 0 && s.oldSolid === 0, JSON.stringify([s.oldTris, s.oldSolid, s.cleared]));
  ok('wheel ruts and hoof scuffs down the street, none before the saloon; the livery\'s fallen shard under 400 triangles', s.marksBad === 0 && s.marks && s.marks.ruts > 100 && s.marks.scuffs > 20 && s.strike && s.strike.hit && s.strike.tris < 400, JSON.stringify([s.marksBad, s.marks, s.strike]));
  await pg.click('#play').catch(() => {}); await pg.waitForTimeout(300);
  // walk up to the bank across the street: he steps up onto its porch and its wall stops him
  const w = await pg.evaluate(async () => { const F = window.__frontier, P = F.player, wait = (t) => new Promise((r) => setTimeout(r, t)); 
    P.position.set(3.4, -0.5, 17); P.state.vel.set(0, 0, 0); P.cam.yaw = Math.PI; P.input.fwd = 1; const f0 = F.S.frames, t0 = performance.now(); let inside = 0;
    while ((performance.now() - t0 < 6000 || F.S.frames - f0 < 120) && performance.now() - t0 < 150000 && P.position.z < 24.1) { await wait(50); if (F.world.solid.some((b) => b.containsPoint(F.camera.position))) inside++; }
    P.input.fwd = 0; await wait(200); const bank = window.__town.buildings.find((b) => b.name === 'bank'); return { x: +P.position.x.toFixed(2), y: +P.position.y.toFixed(2), z: +P.position.z.toFixed(2), wallZ: bank.wall[0][2], inside }; });
  ok('walking at the bank: up the 0.4 m step onto its porch, stopped by its wall', w.y > -0.2 && w.z < w.wallZ && w.z > 22, JSON.stringify(w));
  ok('no page or feature errors', errs.length === 0 && !Object.keys(s.errs).length, errs.join('|') + JSON.stringify(s.errs));
  await b.close(); server.close();
  console.log(res.every(Boolean) ? 'PASS' : 'FAIL'); process.exit(res.every(Boolean) ? 0 : 1);
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
