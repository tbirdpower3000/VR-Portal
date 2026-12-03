// Copper Creek's scenery check (js/features/scenery.js): the desert round the town, from Poly Haven CC0 models.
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
  const s = await p.evaluate(() => { const F = window.__frontier, I = F.scene.userData.sceneryInfo || {}, g = F.scene.getObjectByName('scenery'), sky = F.scene.getObjectByName('sky') || F.scene.children.find((o) => o.material && o.material.uniforms && o.material.uniforms.sunPosition), dome = F.scene.getObjectByName('skydome');
    const ims = []; if (g) g.traverse((o) => { if (o.isInstancedMesh) ims.push({ n: o.name, c: o.count }); });
    return { err: F.featureErrors.scenery || null, loaded: F.feats.some((f) => f.name === 'scenery'), rocks: I.rocks || [], plants: I.plants || [], cliffs: I.cliffs || [], ims, skyHidden: sky ? !sky.visible : null, dome: dome ? { vis: dome.visible, r: dome.geometry.parameters.radius } : null }; });
  ok('the scenery feature loads with no error', s.loaded && !s.err, s.err);
  const rockModels = new Set(s.rocks.map((r) => r.model));
  ok('at least 25 rocks and boulders, from 3 to 6 models', s.rocks.length >= 25 && rockModels.size >= 3 && rockModels.size <= 6, s.rocks.length + ' of ' + rockModels.size);
  ok('the rocks are half sunk (each sits below the ground at y -0.5) and of varied size', s.rocks.every((r) => r.y < -0.5) && Math.max(...s.rocks.map((r) => r.s)) > 1.5 * Math.min(...s.rocks.map((r) => r.s)));
  ok('at least 30 desert plants', s.plants.length >= 30, s.plants.length);
  ok('rocks and plants are drawn instanced (InstancedMesh)', s.ims.length > 0 && s.ims.every((m) => m.c > 0) && s.ims.reduce((n, m) => n + m.c, 0) >= 55, JSON.stringify(s.ims));
  const bad = [...s.rocks, ...s.plants].filter((o) => { const d = Math.hypot(o.x, o.z - 10); return d < 35 || d > 200 || (o.x > -40 && o.x < 40 && o.z > -15 && o.z < 45) || Math.hypot(o.x - 75, o.z + 75) < 30; });
  ok('every rock and plant lies 35 to 200 m from (0,0,10), outside the town (x -40..40, z -15..45) and 30 m or more from the crash site', bad.length === 0, JSON.stringify(bad.slice(0, 3)));
  ok('a few large cliffs on the horizon (130 m or more out), none on the crash site', s.cliffs.length >= 3 && s.cliffs.every((c) => Math.hypot(c.x, c.z - 10) > 130 && Math.hypot(c.x - 75, c.z + 75) >= 30), JSON.stringify(s.cliffs.map((c) => [Math.round(c.x), Math.round(c.z)])));
  ok('the desert sky photo is on a big dome and the procedural sky is hidden', s.dome && s.dome.vis && s.dome.r >= 1000 && s.skyHidden === true, JSON.stringify([s.dome, s.skyHidden]));
  await p.waitForTimeout(1500);
  ok('no page errors, and no scenery file missing', errs.length === 0, errs.join(' | '));
  console.log(res.every(Boolean) ? 'PASS' : 'FAIL'); await b.close(); server.close(); process.exit(res.every(Boolean) ? 0 : 1);
})().catch((e) => { console.log('FAIL ' + e.message); process.exit(1); });
