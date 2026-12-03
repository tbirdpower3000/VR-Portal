// Checks the saloon's small things (js/features/saloon.js): bottles on the back bar, kegs, glasses on the bar, cards, chips,
// glasses and bottles on the tables, lanterns; few triangles and draw calls; nothing in the walk behind the bar, on a chair,
// the stairs or in the front door; the floor kegs are the only new collision boxes; the lantern lights only at High/Ultra.
//   node apps/frontier/test/check-saloon.cjs [--shots folder]   Prints PASS or FAIL.
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../..'), i = process.argv.indexOf('--shots'), SHOTS = i > 0 ? process.argv[i + 1] : null;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
const server = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
const res = []; const ok = (n, p, got) => { res.push(!!p); console.log((p ? '  ok   ' : '  FAIL ') + n + (p || got == null ? '' : '  (got ' + got + ')')); };
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), pg = await (await b.newContext({ viewport: { width: 960, height: 540 } })).newPage(), errs = [];
  pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await pg.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('copperCreek:quality', '"low"'); } catch (e) {} });
  await pg.goto('http://127.0.0.1:' + server.address().port + '/apps/frontier/?only=saloon', { waitUntil: 'load' });
  await pg.waitForFunction(() => window.__frontier && window.__frontier.S.frames > 5, null, { timeout: 180000 });
  await pg.evaluate(() => window.__frontier.featuresReady); await pg.waitForTimeout(300);
  const s = await pg.evaluate(() => { const F = window.__frontier, g = F.scene.getObjectByName('saloonDress'), I = g && g.userData.info;
    const meshes = []; if (g) g.traverse((o) => { if (o.isMesh) meshes.push({ n: o.name, tris: o.geometry.index ? o.geometry.index.count / 3 : o.geometry.attributes.position.count / 3 }); });
    const old = F.scene.children.filter((o) => o.isInstancedMesh && !o.visible).length;
    const inSolid = I ? I.colliders.every((c) => F.world.solid.some((b) => Math.abs(b.min.x - c[0][0]) < 1e-3 && Math.abs(b.min.z - c[0][2]) < 1e-3 && Math.abs(b.max.x - c[1][0]) < 1e-3 && Math.abs(b.max.z - c[1][2]) < 1e-3)) : false;
    return { has: !!F.feats.find((f) => f.name === 'saloon'), err: F.featureErrors.saloon || null, I, meshes, old, inSolid }; });
  const I = s.I || {};
  ok('the saloon feature loads with no error and its dressing is in the scene', s.has && !s.err && !!s.I, s.err);
  const shelf = (I.bottles || []);
  ok('20+ bottles on the back shelves, world.js\'s plain ones hidden', shelf.length >= 20 && I.hidOld && s.old >= 1, shelf.length + ' hid ' + I.hidOld);
  const shapes = new Set(shelf.map((x) => x.shape)), hue = (h) => { const n = parseInt(h.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, bl = n & 255; return r > 180 && g > 180 && bl > 180 ? 'clear' : g > r ? 'green' : r > g && g > bl ? 'amber' : 'other'; };
  const fams = new Set(shelf.map((x) => hue(x.colour)));
  ok('bottles in varied shapes (4+) and colours (amber, green, clear)', shapes.size >= 4 && ['amber', 'green', 'clear'].every((f) => fams.has(f)), [...shapes] + ' / ' + [...fams]);
  const onBoards = shelf.every((x) => x.x > -7.76 && x.x < -7.44 && x.z > -2.2 && x.z < 4.2 && [1.54, 1.99, 2.44].includes(x.y) && x.y + x.h < x.y + 0.41 && !(x.y < 2.2 && x.z > 0.36 && x.z < 1.84));
  ok('every shelf bottle stands on a board, fits under the next, and the mirror stays clear', onBoards);
  ok('2-4 kegs; the floor ones are the only new collision boxes, and in world.solid', I.kegs && I.kegs.length >= 2 && I.kegs.length <= 4 && I.colliders.length === I.kegs.filter((k) => k.y < 0.5).length && s.inSolid, JSON.stringify(I.kegs));
  ok('whiskey glasses on the bar top (3+)', (I.barGlasses || []).length >= 3 && I.items.filter((x) => x.tag === 'bar').every((x) => x.box[0][1] >= 1.14 && x.box[0][0] > -7.2 && x.box[1][0] < -5.9));
  const T = I.tables || {}, sum = (k) => Object.values(T).reduce((n, t) => n + t[k], 0);
  ok('on the tables: a spread of cards, glasses, bottles and poker chips', T.felt && T.felt.cards >= 7 && T.felt.chips >= 15 && sum('glasses') >= 4 && sum('bottles') >= 2 && sum('cards') >= 20, JSON.stringify(T));
  ok('2+ lanterns (table or hanging), and frames for the lamps world.js lights', (I.lanterns || []).length >= 2 && I.lampFrames >= 5, JSON.stringify(I.lanterns));
  ok('under 40,000 extra triangles, few draw calls (8 or fewer, merged): ' + I.triangles + ' triangles, ' + s.meshes.length + ' meshes, ' + shelf.length + ' shelf bottles', I.triangles < 40000 && s.meshes.length <= 8);
  // clearances: boxes of every placed thing against the walk behind the bar, the chairs, the stairs and the doors
  const hit = (b, a) => b[0][0] < a[1][0] && b[1][0] > a[0][0] && b[0][1] < a[1][1] && b[1][1] > a[0][1] && b[0][2] < a[1][2] && b[1][2] > a[0][2];
  const keep = [['walk behind the bar', [[-7.32, 0, -2.6], [-7.16, 2.2, 4.6]]], ['the stairs', [[5.5, 0, -3.6], [7.7, 4.6, 2.6]]], ['the front door', [[-1.3, 0, 6.2], [1.3, 2.7, 7.3]]], ['the bar\'s front (stools)', [[-5.88, 0, -2.6], [-5.3, 2.2, 4.6]]]];
  for (const [x, z] of [[-2.5, 0.5], [1, -1], [2.8, 2.6], [-1.5, 4], [-2.8, -2.4]]) for (let a = 0; a < 4; a++) { const ang = a * Math.PI / 2 + 0.4 + x * 0.3, cx = x + Math.cos(ang) * 0.95, cz = z + Math.sin(ang) * 0.95; keep.push(['a chair at ' + cx.toFixed(2) + ',' + cz.toFixed(2), [[cx - 0.26, 0, cz - 0.26], [cx + 0.26, 1.05, cz + 0.26]]]); }
  const bad = []; for (const it of I.items || []) for (const [n, a] of keep) if (hit(it.box, a)) bad.push(it.tag + ' in ' + n);
  ok('nothing in the walk behind the bar, on a chair, the stairs, the front door or the stools', bad.length === 0 && (I.items || []).length > 50, bad.slice(0, 5).join('; '));
  const floor = (I.items || []).filter((x) => x.box[0][1] < 0.7 && x.tag !== 'felt' && !/^t\d/.test(x.tag));
  ok('on the floor only kegs, in the back left corner', floor.every((x) => x.tag === 'keg' && x.box[1][0] < -6.2 && x.box[1][2] < -3.9), JSON.stringify(floor.filter((x) => x.tag !== 'keg').slice(0, 3)));
  ok('the lantern lights are off at Low', I.lightsOn === false, I.lightsOn);
  await pg.evaluate(() => { window.__frontier.auto = false; window.__frontier.setQuality('high'); }); await pg.waitForTimeout(1200);
  const hi = await pg.evaluate(() => window.__saloon.lightsOn); ok('and on at High', hi === true, hi);
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await pg.screenshot({ path: path.join(SHOTS, 'saloon.png'), timeout: 240000 }); }
  ok('no page errors from the saloon, no feature error', errs.filter((e) => /saloon/i.test(e)).length === 0 && !(await pg.evaluate(() => window.__frontier.featureErrors.saloon)), errs.slice(0, 3).join('|'));
  await b.close(); server.close();
  console.log(res.every(Boolean) ? 'PASS' : 'FAIL'); process.exit(res.every(Boolean) ? 0 : 1);
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
