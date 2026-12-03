// Copper Creek's scenery check (js/features/scenery.js): the desert round the town, from Poly Haven CC0 models; the
// composed horizon (west sun gap, north-east steps, far hazy tier), the scar towards the crash, the outcrops, and the old
// block-out (world.js's mesas and cacti) hidden.
//   node apps/frontier/test/check-scenery.cjs      prints PASS or FAIL
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../..'), DIR = path.join(__dirname, '../models/scenery');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.jpg': 'image/jpeg', '.glb': 'model/gltf-binary' };
const server = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
const res = []; const ok = (name, pass, got) => { res.push(!!pass); console.log((pass ? '  ok   ' : '  FAIL ') + name + (pass || got == null ? '' : '  (got ' + got + ')')); };

// the files themselves: size, credits, every picture inside a model at most 1024 across
const files = fs.readdirSync(DIR), bytes = files.reduce((n, f) => n + fs.statSync(path.join(DIR, f)).size, 0);
ok('the scenery files add up to under 30 MB', bytes < 30e6, (bytes / 1e6).toFixed(1) + ' MB');
const cred = fs.existsSync(path.join(DIR, 'CREDITS.txt')) ? fs.readFileSync(path.join(DIR, 'CREDITS.txt'), 'utf8') : '';
const glbs = files.filter((f) => f.endsWith('.glb'));
ok('CREDITS.txt names Poly Haven, CC0 and a link for every model', /Poly Haven/.test(cred) && /CC0/.test(cred) && glbs.every((f) => cred.includes('polyhaven.com/a/' + f.replace('.glb', ''))), glbs.join(','));
const jpegSize = (d) => { let p = 2; while (p < d.length) { const mk = d[p + 1], len = d.readUInt16BE(p + 2); if (mk >= 0xc0 && mk <= 0xc2) return [d.readUInt16BE(p + 7), d.readUInt16BE(p + 5)]; p += 2 + len; } return [0, 0]; };
const big = [];
for (const f of glbs) { const b = fs.readFileSync(path.join(DIR, f)), L = b.readUInt32LE(12), j = JSON.parse(b.slice(20, 20 + L)), bin = 20 + L + 8;
  for (const im of j.images || []) { const bv = j.bufferViews[im.bufferView], d = b.slice(bin + (bv.byteOffset || 0), bin + (bv.byteOffset || 0) + bv.byteLength); const [w, h] = im.mimeType === 'image/png' ? [d.readUInt32BE(16), d.readUInt32BE(20)] : jpegSize(d); if (w > 1024 || h > 1024 || !w) big.push(f + ' ' + w + 'x' + h); } }
ok('every picture inside the models is 1K (1024) or less', big.length === 0, big.join(','));

(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await (await b.newContext({ viewport: { width: 640, height: 360 } })).newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 200)); });
  p.on('response', (r) => { if (r.status() >= 400 && /scenery/.test(r.url())) errs.push(r.status() + ' ' + r.url()); }); /* (other features' missing files are theirs to report) */
  await p.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('copperCreek:quality', '"low"'); } catch (e) {} });
  await p.goto('http://127.0.0.1:' + server.address().port + '/apps/frontier/?only=scenery', { waitUntil: 'load' });
  await p.waitForFunction(() => window.__frontier && window.__frontier.S.frames > 5, null, { timeout: 180000 });
  await p.evaluate(() => window.__frontier.featuresReady);
  const s = await p.evaluate(() => { const F = window.__frontier, THREE_V = F.THREE.Vector3, I = F.scene.userData.sceneryInfo || {}, g = F.scene.getObjectByName('scenery'), sky = F.scene.getObjectByName('sky') || F.scene.children.find((o) => o.material && o.material.uniforms && o.material.uniforms.sunPosition), dome = F.scene.getObjectByName('skydome');
    const ims = []; if (g) g.traverse((o) => { if (o.isInstancedMesh) ims.push({ n: o.name, c: o.count }); });
    const v = new THREE_V(), leftovers = { cactus: [], mesa: [] }, shown = (o) => { for (let x = o; x; x = x.parent) if (!x.visible) return false; return true; };
    F.scene.traverse((o) => { if (!o.isMesh || o.isInstancedMesh || !shown(o) || o.name === 'skydome' || (g && o.parent === g)) return; const m = o.material; if (!m || Array.isArray(m)) return;
      if (m.color && m.color.getHex() === 0x4a6a3a) leftovers.cactus.push(o.name || o.uuid.slice(0, 6));
      const pos = o.geometry.attributes.position; if (!pos || pos.count > 4000) return; o.updateMatrixWorld(true); let minR = Infinity, maxY = -Infinity;
      for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); minR = Math.min(minR, Math.hypot(v.x, v.z)); maxY = Math.max(maxY, v.y); }
      if (minR > 90 && maxY > 15) leftovers.mesa.push(o.name || o.uuid.slice(0, 6)); });
    const scorched = [], far = []; if (g) g.traverse((o) => { if (o.isInstancedMesh && /:scorched$/.test(o.name)) scorched.push(o.material.color.getHSL({}).l); if (o.isInstancedMesh && /:far$/.test(o.name)) far.push({ fog: o.material.fog, l: o.material.color.getHSL({}).l }); });
    const near = []; if (g) g.traverse((o) => { if (o.isInstancedMesh && /cliff_0\d$/.test(o.name)) near.push(o.material.color.getHSL({}).l); });
    const strip = g && g.getObjectByName('scenery:furrow'); let stripBox = null; if (strip) { const bb = new F.THREE.Box3().setFromObject(strip); stripBox = [bb.min.x, bb.min.z, bb.max.x, bb.max.z]; }
    const qt = []; if (g) g.traverse((o) => { if (o.isInstancedMesh && /quiver_tree_02$/.test(o.name)) { const m = new F.THREE.Matrix4(), up = new F.THREE.Vector3(); for (let i = 0; i < o.count; i++) { o.getMatrixAt(i, m); const pp = new F.THREE.Vector3().setFromMatrixPosition(m); up.set(0, 1, 0).transformDirection(m); qt.push({ x: pp.x, z: pp.z, tx: up.x, tz: up.z, ty: up.y }); } } });
    return { leftovers, scorched, far, near, stripBox, qt, scar: I.scar, outcrops: I.outcrops || [], hidden: I.hidden, sunA: I.sunAzimuth, err: F.featureErrors.scenery || null, loaded: F.feats.some((f) => f.name === 'scenery'), rocks: I.rocks || [], plants: I.plants || [], cliffs: I.cliffs || [], ims, skyHidden: sky ? !sky.visible : null, dome: dome ? { vis: dome.visible, r: dome.geometry.parameters.radius } : null }; });
  ok('the scenery feature loads with no error', s.loaded && !s.err, s.err);
  const rockModels = new Set(s.rocks.map((r) => r.model));
  ok('at least 25 rocks and boulders, from 3 to 6 models', s.rocks.length >= 25 && rockModels.size >= 3 && rockModels.size <= 6, s.rocks.length + ' of ' + rockModels.size);
  ok('the rocks are half sunk (each sits below the ground at y -0.5) and of varied size', s.rocks.every((r) => r.y < -0.5) && Math.max(...s.rocks.map((r) => r.s)) > 1.5 * Math.min(...s.rocks.map((r) => r.s)));
  ok('at least 30 desert plants', s.plants.length >= 30, s.plants.length);
  ok('rocks and plants are drawn instanced (InstancedMesh)', s.ims.length > 0 && s.ims.every((m) => m.c > 0) && s.ims.reduce((n, m) => n + m.c, 0) >= 55, JSON.stringify(s.ims));
  const bad = [...s.rocks, ...s.plants].filter((o) => { const d = Math.hypot(o.x, o.z - 10); return d < 35 || d > 200 || (o.x > -40 && o.x < 40 && o.z > -15 && o.z < 45) || Math.hypot(o.x - 75, o.z + 75) < 30; });
  ok('every rock and plant lies 35 to 200 m from (0,0,10), outside the town (x -40..40, z -15..45) and 30 m or more from the crash site', bad.length === 0, JSON.stringify(bad.slice(0, 3)));
  const d0 = (c) => Math.hypot(c.x, c.z - 10), t1 = s.cliffs.filter((c) => c.tier !== 'far'), t2 = s.cliffs.filter((c) => c.tier === 'far');
  ok('the first tier of cliffs stands 130 to 200 m out (8 or more), the second, hazier tier 260 to 320 m out (6 or more), paler and in the fog', t1.length >= 8 && t1.every((c) => d0(c) >= 130 && d0(c) <= 200) && t2.length >= 6 && t2.every((c) => d0(c) >= 260 && d0(c) <= 320) && s.far.length > 0 && s.far.every((f) => f.fog && f.l > Math.max(...s.near)), JSON.stringify([t1.length, t2.length, s.far, s.near]));
  // the west: from the street (0, 15), the sun's way is clear between two clusters of 3 or 4 big cliffs (scale 3 to 5)
  const ang = (c) => { const a = Math.atan2(c.x, c.z - 15) - s.sunA; return Math.atan2(Math.sin(a), Math.cos(a)); }, span = (c) => Math.atan2(c.half, Math.hypot(c.x, c.z - 15));
  const west = s.cliffs.filter((c) => c.tier === 'west'), sideA = west.filter((c) => ang(c) > 0), sideB = west.filter((c) => ang(c) < 0);
  const blocking = s.cliffs.filter((c) => Math.abs(ang(c)) - span(c) < 0.07); /* (none reaches within 4 degrees of the sun's way) */
  ok('to the west two clusters of 3 or 4 big cliffs (scale 3 to 5) leave a gap the sun shines through, seen from the street', [sideA, sideB].every((c) => c.length >= 3 && c.length <= 4 && c.every((x) => x.s >= 3 && x.s <= 5)) && blocking.length === 0, JSON.stringify([sideA.length, sideB.length, blocking.map((c) => [Math.round(c.x), Math.round(c.z), c.tier])]));
  const ne = s.cliffs.filter((c) => c.tier === 'north-east');
  ok('to the north-east a broken line of cliffs steps down towards the crash site', ne.length >= 4 && ne.slice(0, 4).every((c, i, a) => i === 0 || (c.s < a[i - 1].s && Math.hypot(c.x - 75, c.z + 75) < Math.hypot(a[i - 1].x - 75, a[i - 1].z + 75))), JSON.stringify(ne.map((c) => [Math.round(c.x), Math.round(c.z), c.s])));
  ok('a few large cliffs on the horizon (130 m or more out), none on the crash site', s.cliffs.length >= 3 && s.cliffs.every((c) => Math.hypot(c.x, c.z - 10) > 130 && Math.hypot(c.x - 75, c.z + 75) >= 30), JSON.stringify(s.cliffs.map((c) => [Math.round(c.x), Math.round(c.z)])));
  ok('the old block-out is gone: no green cactus mesh and no box mesa stays visible', s.leftovers.cactus.length === 0 && s.leftovers.mesa.length === 0 && s.hidden && s.hidden.cactus >= 1 && s.hidden.mesa >= 1, JSON.stringify([s.leftovers, s.hidden]));
  // the scar: (20, -20) to the crash site's 30 m edge
  const sc = s.scar, L = sc ? Math.hypot(sc.to[0] - sc.from[0], sc.to[1] - sc.from[1]) : 1, ux = sc ? (sc.to[0] - sc.from[0]) / L : 0, uz = sc ? (sc.to[1] - sc.from[1]) / L : 0;
  const along = (x, z) => (x - sc.from[0]) * ux + (z - sc.from[1]) * uz, across = (x, z) => (x - sc.from[0]) * -uz + (z - sc.from[1]) * ux, dist = (x, z) => { const t = Math.max(0, Math.min(L, along(x, z))); return Math.hypot(x - sc.from[0] - ux * t, z - sc.from[1] - uz * t); };
  const ridge = s.rocks.filter((r) => r.kind === 'ridge');
  ok('a scorched furrow points from about (20, -20) at the crash and stops at its 30 m edge, outside the town', sc && Math.hypot(sc.from[0] - 20, sc.from[1] + 20) < 3 && Math.abs(Math.hypot(sc.to[0] - 75, sc.to[1] + 75) - 30) < 0.5 && Math.abs(ux * (75 - sc.from[0]) + uz * (-75 - sc.from[1]) - Math.hypot(75 - sc.from[0], -75 - sc.from[1])) < 0.5 && s.stripBox && !(s.stripBox[2] > -40 && s.stripBox[0] < 40 && s.stripBox[3] > -15 && s.stripBox[1] < 45), JSON.stringify([sc, s.stripBox]));
  ok('two ridges of dark boulders lie either side of it (outside its 6 m), thrown outward', ridge.length >= 24 && ridge.filter((r) => across(r.x, r.z) > 0).length >= 10 && ridge.filter((r) => across(r.x, r.z) < 0).length >= 10 && ridge.every((r) => Math.abs(across(r.x, r.z)) >= 3 && dist(r.x, r.z) <= 12) && s.scorched.length > 0 && s.scorched.every((l) => l < 0.4), JSON.stringify([ridge.length, s.scorched]));
  const lean = s.qt.filter((t) => dist(t.x, t.z) < 14 && t.ty < 0.97 && Math.sign(across(t.x + t.tx, t.z + t.tz) - across(t.x, t.z)) === Math.sign(across(t.x, t.z)));
  const nearPlants = s.plants.filter((pl) => pl.kind !== 'leaning' && dist(pl.x, pl.z) < 12);
  ok('beside the furrow the plants are thinned (3 or fewer within 12 m) and three quiver trees lean away from it', nearPlants.length <= 3 && lean.length >= 3, JSON.stringify([nearPlants.length, lean.length]));
  const inOut = (o, r) => s.outcrops.some((c) => Math.hypot(o.x - c.x, o.z - c.z) <= r), others = s.rocks.filter((r) => r.kind !== 'ridge');
  ok('the other rocks and plants gather in 6 to 8 outcrops (most within 12 m and 20 m of one)', s.outcrops.length >= 6 && s.outcrops.length <= 8 && others.filter((r) => inOut(r, 12)).length >= 0.8 * others.length && s.plants.filter((pl) => inOut(pl, 20)).length >= 0.7 * s.plants.length, JSON.stringify([s.outcrops.length, others.filter((r) => inOut(r, 12)).length + '/' + others.length, s.plants.filter((pl) => inOut(pl, 20)).length + '/' + s.plants.length]));
  ok('the desert sky photo is on a big dome and the procedural sky is hidden', s.dome && s.dome.vis && s.dome.r >= 1000 && s.skyHidden === true, JSON.stringify([s.dome, s.skyHidden]));
  await p.waitForTimeout(1500);
  ok('no page errors, and no scenery file missing', errs.length === 0, errs.join(' | '));
  console.log(res.every(Boolean) ? 'PASS' : 'FAIL'); await b.close(); server.close(); process.exit(res.every(Boolean) ? 0 : 1);
})().catch((e) => { console.log('FAIL ' + e.message); process.exit(1); });
