// Checks the colour grade (key G: Technicolor, Dusty 70s, Off). node apps/frontier/test/check-grade.cjs [--shots folder]   Prints PASS or FAIL.
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../..'), i = process.argv.indexOf('--shots'), SHOTS = i > 0 ? process.argv[i + 1] : null;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
const server = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
const SRC = fs.readFileSync(path.join(__dirname, '../js/features/grade.js'), 'utf8'), UPD = SRC.slice(SRC.indexOf('update(dt, t)'));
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
  const gameWait = async (sec) => { const t0 = await ev(() => window.__frontier.S.t); await pg.waitForFunction((t) => window.__frontier.S.t >= t, t0 + sec, { timeout: 120000 }); }; /* (game seconds: a slow machine draws fewer frames) */
  // the picture as drawn: one fresh render, read back at once; mean luma and the blue share over a part of the frame (fractions from the top)
  /* (with pl = [x, y, z, yaw] he is placed first and one picture is drawn, all in one go: on this slow machine a round trip can take a second of game time) */
  const look = (y0, y1, pl) => ev(async ([y0, y1, pl]) => { const F = window.__frontier, C = F.composer;
    if (pl) { const P = F.player; P.position.set(pl[0], pl[1], pl[2]); P.state.vel.set(0, 0, 0); P.cam.yaw = pl[3]; P.input.fwd = 0; await new Promise((r) => requestAnimationFrame(r)); }
    const gp = C && C.passes.find((q) => q.uniforms && q.uniforms.sky), gain = gp ? +gp.uniforms.gain.value.x.toFixed(4) : null;
    if (C) C.render(0.016); else F.renderer.render(F.scene, F.camera);
    const gl = F.renderer.getContext(), W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, px = new Uint8Array(W * H * 4); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    let L = 0, B = 0, n = 0; for (let y = Math.round(H * (1 - y1)); y < Math.round(H * (1 - y0)); y += 6) for (let x = 0; x < W; x += 6) { const i = (y * W + x) * 4, r = px[i], g = px[i + 1], b = px[i + 2]; L += 0.2126 * r + 0.7152 * g + 0.0722 * b; B += b / Math.max(1, r + g + b); n++; }
    const hemi = F.scene.children.find((o) => o.isHemisphereLight); return { L: +(L / n).toFixed(2), B: +(B / n).toFixed(4), hemi: hemi ? +hemi.intensity.toFixed(4) : null, gain }; }, [y0, y1, pl || null]);
  const gainX = () => ev(() => { const p = window.__frontier.composer.passes.find((q) => q.uniforms && q.uniforms.sky); return +p.uniforms.gain.value.x.toFixed(4); });
  const place = (x, y, z, yaw) => ev(([x, y, z, yaw]) => { const P = window.__frontier.player; P.position.set(x, y, z); P.state.vel.set(0, 0, 0); P.cam.yaw = yaw; P.input.fwd = 0; }, [x, y, z, yaw]);
  // Low quality: no composer, the pass is skipped, yet the light and the haze follow the look and nothing errs
  let s = await st();
  ok('Low: loads with no composer and no error; the default look is Technicolor (warm tan haze, warm sun)', s.has && s.q === 'low' && !s.post && !s.errs.grade && s.ls === null && s.fogC !== 'd8b48a', JSON.stringify(s));
  await G(); s = await st(); ok('Low: G works without the pass (Dusty 70s), remembered', s.ls === '"Dusty 70s"' && !s.errs.grade, JSON.stringify(s));
  await G(); s = await st(); ok('Low: G again gives Off, the world as it was (haze d8b48a, sun ffd0a0)', s.ls === '"Off"' && s.fogC === 'd8b48a' && s.sunC === 'ffd0a0' && s.fogD === 0.0055, JSON.stringify(s));
  const hemi0 = await ev(() => { const h = window.__frontier.scene.children.find((o) => o.isHemisphereLight); return h ? [h.intensity, h.color.getHexString()] : null; }); /* (the world's own fill, under Off) */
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
  // eyes that adjust: stepping out blows the doorway white and it settles; the sky deepens to blue; the hall falls dark
  const g0 = (await look(0, 0.1, [0, 0, 16, Math.PI])).gain; await gameWait(2.0); const g1 = await gainX();
  ok('stepping out: the gain is boosted at the doorway and back to the look\'s own (1.05) within 2 s', g0 > 1.05 * 1.12 && Math.abs(g1 - 1.05) < 1e-4, g0 + ' -> ' + g1);
  await ev(() => { window.__frontier.player.cam.pitch = -0.25; }); await gameWait(0.3); const skyTech = await look(0, 0.25); if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'grade-sky-technicolor.png'), timeout: 240000 });
  const in0 = await look(0, 1, [-2, 0, 0, Math.PI / 2]); await gameWait(2.0); const in1 = await look(0, 1);
  ok('inside: the hall is darker after 2 s than on entry (the fill falls to 45%, the whites by 18%)', in1.L < in0.L * 0.97 && in1.hemi < in0.hemi * 0.7, JSON.stringify([in0, in1]));
  s = await st(); ok('inside, settled: the shafts are at their strongest and still faint (0.15 x the look, under 0.2)', s.shaftK > 0.13 && s.shaftK < 0.2, s.shaftK);
  await G(); s = await st(); ok('Dusty 70s: saturation -10%, more grain, a dustier haze', Math.abs(s.sat - 0.9) < 0.01 && s.grain > 0.012 && s.en && s.fogD > 0.0055 && s.ls === '"Dusty 70s"', JSON.stringify(s));
  // remembered across a reload
  await pg.close(); pg = await open(false); s = await st();
  ok('reload: the look is remembered (Dusty 70s)', Math.abs((s.sat || 0) - 0.9) < 0.01 || (s.ls === '"Dusty 70s"' && !s.post), JSON.stringify(s));
  await G(); s = await st(); ok('Off: the pass is switched off and the world is as it was', s.ls === '"Off"' && (!s.post || s.en === false) && s.fogC === 'd8b48a' && s.shaftK === 0, JSON.stringify(s));
  const hemiOff = await ev(() => { const h = window.__frontier.scene.children.find((o) => o.isHemisphereLight); return h ? [h.intensity, h.color.getHexString()] : null; });
  await place(-2, 0, 0, Math.PI / 2); await gameWait(2.0); const hemiOffIn = await ev(() => { const h = window.__frontier.scene.children.find((o) => o.isHemisphereLight); return h ? [h.intensity, h.color.getHexString()] : null; });
  ok('Off: the world\'s own fill light, exactly, outside and inside', hemiOff && JSON.stringify(hemiOff) === JSON.stringify(hemiOffIn) && hemiOff[0] === hemi0[0] && hemiOff[1] === hemi0[1], JSON.stringify([hemi0, hemiOff, hemiOffIn]));
  await ev(() => window.__frontier.setQuality('medium')); await pg.waitForTimeout(800); s = await st(); /* (the reload came back at Low) */
  if (s.post) { await place(0, 0, 16, Math.PI); await ev(() => { window.__frontier.player.cam.pitch = -0.25; }); await gameWait(2.0); const skyOff = await look(0, 0.25); if (SHOTS) await pg.screenshot({ path: path.join(SHOTS, 'grade-sky-off.png'), timeout: 240000 });
    ok('the sky is bluer under Technicolor than under Off', skyTech.B > skyOff.B + 0.01, JSON.stringify([skyTech, skyOff])); }
  else ok('the sky is bluer under Technicolor than under Off', false, 'no composer after the reload');
  ok('the update makes no Vector3 (nothing new each picture)', !/new\s+THREE\.Vector3|new\s+T\.Vector3|\.clone\(\)/.test(UPD) && /const L = [^\n]*UP = new THREE\.Vector3/.test(SRC), UPD.match(/new\s+THREE\.Vector3|\.clone\(\)/g));
  await G(); s = await st();
  ok('no page or feature errors', errs.length === 0 && Object.keys(s.errs).length === 0, errs.join('|') + JSON.stringify(s.errs));
  await b.close(); server.close();
  console.log(res.every(Boolean) ? 'PASS' : 'FAIL'); process.exit(res.every(Boolean) ? 0 : 1);
})().catch((e) => { console.log('FAIL', e.message); process.exit(1); });
