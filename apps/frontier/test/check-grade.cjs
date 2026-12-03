// Checks the colour grade (key G: Technicolor, Dusty 70s, Off). node apps/frontier/test/check-grade.cjs [--shots folder]   Prints PASS or FAIL.
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../..'), i = process.argv.indexOf('--shots'), SHOTS = i > 0 ? process.argv[i + 1] : null;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
const server = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
const res = []; const ok = (n, p, got) => { res.push(!!p); console.log((p ? '  ok   ' : '  FAIL ') + n + (p || got == null ? '' : '  (got ' + got + ')')); };
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), ctxB = await b.newContext({ viewport: { width: 960, height: 540 } }), errs = [];
  const open = async (first) => { const pg = await ctxB.newPage(); pg.on('pageerror', (e) => errs.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
    if (first) await pg.addInitScript(() => { try { if (!sessionStorage.getItem('gr')) { localStorage.clear(); sessionStorage.setItem('gr', 1); } localStorage.setItem('copperCreek:quality', '"low"'); } catch (e) {} });
    await pg.goto('http://127.0.0.1:' + server.address().port + '/apps/frontier/?only=grade', { waitUntil: 'load' });
    await pg.waitForFunction(() => window.__frontier && window.__frontier.S.frames > 5, null, { timeout: 180000 });
    await pg.evaluate(() => window.__frontier.featuresReady); await pg.click('#play').catch(() => {}); await pg.waitForTimeout(300); return pg; };
  let pg = await open(true); const ev = (f, a) => pg.evaluate(f, a);
  const st = () => ev(() => { const F = window.__frontier, g = F.feats.find((f) => f.name === 'grade'), C = F.composer, ps = C ? C.passes : [];
    const gi = ps.findIndex((p) => p.uniforms && p.uniforms.sat && p.uniforms.grain), oi = ps.findIndex((p) => p.constructor.name === 'OutputPass' || (p.material && p.material.name === 'OutputShader') || p.isOutputPass);
    const gp = ps[gi], sh = F.scene.getObjectByName('shafts'), hemi = F.scene.children.find((o) => o.isHemisphereLight);
    return { has: !!g, q: F.quality, post: !!C, gi, oi, n: ps.length, en: gp ? gp.enabled : null, sat: gp ? +gp.uniforms.sat.value.toFixed(3) : null, vig: gp ? gp.uniforms.vig.value : null, grain: gp ? gp.uniforms.grain.value : null,
      frag: gp ? /lift|gamma|gain/.test(gp.material.fragmentShader) && /warm/.test(gp.material.fragmentShader) && /cool/.test(gp.material.fragmentShader) : false,
      time: gp ? gp.uniforms.time.value : null, fogC: F.scene.fog.color.getHexString(), fogD: F.scene.fog.density, sunC: F.world.sun.color.getHexString(), hemiC: hemi ? hemi.color.getHexString() : null,
      shafts: sh ? sh.children.filter((c) => c.isMesh).length : 0, shaftK: sh && sh.children[0] ? sh.children[0].material.uniforms.k.value : 0, shaftsOn: sh ? sh.visible : false,
      ls: localStorage.getItem('copperCreek:grade'), errs: F.featureErrors }; });
  const G = async () => { await pg.keyboard.press('KeyG'); await pg.waitForTimeout(400); };
  const place = (x, y, z, yaw) => ev(([x, y, z, yaw]) => { const P = window.__frontier.player; P.position.set(x, y, z); P.state.vel.set(0, 0, 0); P.cam.yaw = yaw; P.input.fwd = 0; }, [x, y, z, yaw]);
  // Low quality: no composer, the pass is skipped, yet the light and the haze follow the look and nothing errs
  let s = await st();
  ok('Low: loads with no composer and no error; the default look is Technicolor (warm tan haze, warm sun)', s.has && s.q === 'low' && !s.post && !s.errs.grade && s.ls === null && s.fogC !== 'd8b48a', JSON.stringify(s));
  await G(); s = await st(); ok('Low: G works without the pass (Dusty 70s), remembered', s.ls === '"Dusty 70s"' && !s.errs.grade, JSON.stringify(s));
  await G(); s = await st(); ok('Low: G again gives Off, the world as it was (haze d8b48a, sun ffd0a0)', s.ls === '"Off"' && s.fogC === 'd8b48a' && s.sunC === 'ffd0a0' && s.fogD === 0.0055, JSON.stringify(s));
  await G(); s = await st(); ok('Low: G a third time is back to Technicolor', s.ls === '"Technicolor"', JSON.stringify(s));
  // Medium (with effects): the pass sits before the OutputPass and carries the grade
  await ev(() => { window.__frontier.auto = false; window.__frontier.setQuality('medium'); }); await pg.waitForTimeout(800); s = await st(); /* (medium, not high: on a busy machine the full-HD target ran the browser out of memory) */
  ok('Medium: one grading pass, just before the OutputPass, on, with lift/gamma/gain, warm highlights and cool shadows', s.post && s.gi >= 0 && s.oi === s.n - 1 && s.gi === s.oi - 1 && s.en && s.frag, JSON.stringify(s));
  ok('Technicolor: saturation +20%, gentle vignette (0.1-0.25), very fine grain (under 0.03)', Math.abs(s.sat - 1.2) < 0.01 && s.vig >= 0.1 && s.vig <= 0.25 && s.grain > 0 && s.grain < 0.03, JSON.stringify(s));
  const t0 = s.time; await pg.waitForTimeout(800); s = await st(); ok('the grain moves (its time runs)', s.time > t0, t0 + ' -> ' + s.time);
  await place(-2, 0, 0, Math.PI / 2); await pg.waitForTimeout(1500); s = await st();
  ok('inside the saloon: soft light shafts from the side windows (8 planes) are lit, and faint', s.shafts === 8 && s.shaftsOn && s.shaftK > 0.02 && s.shaftK < 0.2, JSON.stringify(s));
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await pg.screenshot({ path: path.join(SHOTS, 'grade-technicolor.png'), timeout: 240000 }); }
  const dir = await ev(() => { const F = window.__frontier, sh = F.scene.getObjectByName('shafts'), m = sh.children.find((c) => c.isMesh), T = F.THREE, u = new T.Vector3().setFromMatrixColumn(m.matrix, 0).normalize(), sun = F.world.sun, d = sun.target.position.clone().sub(sun.position).normalize(); return +u.dot(d).toFixed(4); });
  ok('the shafts run the way the sunlight goes', dir > 0.999, dir);
  await G(); s = await st(); ok('Dusty 70s: saturation -10%, more grain, a dustier haze', Math.abs(s.sat - 0.9) < 0.01 && s.grain > 0.012 && s.en && s.fogD > 0.0055 && s.ls === '"Dusty 70s"', JSON.stringify(s));
  // remembered across a reload
  await pg.close(); pg = await open(false); s = await st();
  ok('reload: the look is remembered (Dusty 70s)', Math.abs((s.sat || 0) - 0.9) < 0.01 || (s.ls === '"Dusty 70s"' && !s.post), JSON.stringify(s));
  await G(); s = await st(); ok('Off: the pass is switched off and the world is as it was', s.ls === '"Off"' && (!s.post || s.en === false) && s.fogC === 'd8b48a' && s.shaftK === 0, JSON.stringify(s));
  await G(); s = await st();
  ok('no page or feature errors', errs.length === 0 && Object.keys(s.errs).length === 0, errs.join('|') + JSON.stringify(s.errs));
  await b.close(); server.close();
  console.log(res.every(Boolean) ? 'PASS' : 'FAIL'); process.exit(res.every(Boolean) ? 0 : 1);
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
