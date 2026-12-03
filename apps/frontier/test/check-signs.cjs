// Checks the shop signs (js/features/signs.js) in a desktop browser with software graphics. node apps/frontier/test/check-signs.cjs
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.ttf': 'font/ttf' };
const server = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
let fails = 0; const ok = (n, p, got) => { if (!p) fails++; console.log((p ? '  PASS ' : '  FAIL ') + n + (p || got == null ? '' : '  (got ' + got + ')')); };
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await (await b.newContext({ viewport: { width: 800, height: 450 } })).newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 160)); });
  /* (a 404 counts, except another feature's module not yet written: js/features/<other>.js is optional by the feature contract) */
  p.on('response', (r) => { if (r.status() >= 400) { const u = r.url(); if (!/\/js\/features\/(?!signs\.js)[a-z]+\.js/.test(u)) errs.push(r.status() + ' ' + u.replace(/^https?:\/\/[^/]+/, '')); } });
  await p.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('copperCreek:quality', '"low"'); } catch (e) {} });
  await p.goto('http://127.0.0.1:' + server.address().port + '/apps/frontier/index.html?only=town,signs', { waitUntil: 'load' });
  await p.waitForFunction(() => window.__frontier && window.__frontier.S.frames > 5, null, { timeout: 120000 });
  await p.evaluate(() => window.__frontier.featuresReady);
  const s = await p.evaluate(async () => {
    const F = window.__frontier, f = F.feats.find((x) => x.name === 'signs'); if (!f) return { err: F.featureErrors.signs || 'not loaded' };
    let list = await Promise.race([f.ready, new Promise((r) => setTimeout(() => r(null), 30000))]); if (!list) return { err: 'signs not placed in 30 s' };
    const bld = () => { let n = 0; F.scene.traverse((o) => { if (/^bld-/.test(o.name || '')) n++; }); return n; };
    for (let i = 0; i < 40 && bld() && !list.some((m) => /^bld-/.test(m.userData.anchor)); i++) await new Promise((r) => setTimeout(r, 500)); /* (the town came late: the signs move onto it) */
    const models = bld();
    const fontOk = document.fonts.check('64px Rye') && [...document.fonts].some((x) => x.family.replace(/["']/g, '') === 'Rye' && x.status === 'loaded');
    const T = F.THREE, v = new T.Vector3();
    return { err: F.featureErrors.signs || null, fontOk, models, signs: list.map((m) => { const mat = m.material[4], map = mat.map; m.getWorldPosition(v);
      const c = map.image, g = c.getContext('2d'), d = g.getImageData(0, 0, c.width, c.height).data; let lum = new Set(); for (let i = 0; i < d.length; i += 4 * 97) lum.add(d[i] >> 4 << 8 | d[i + 1] >> 4);
      return { text: m.userData.text, font: m.userData.font, anchor: m.userData.anchor, mount: m.userData.mount, x: +v.x.toFixed(2), y: +v.y.toFixed(2), z: +v.z.toFixed(2), w: m.userData.width, h: m.userData.height, nz: m.userData.normal.z,
        std: mat.isMeshStandardMaterial, srgb: map.colorSpace === T.SRGBColorSpace, aniso: map.anisotropy, cw: c.width, colours: lum.size }; }) };
  });
  ok('the feature loads with no error', s && !s.err, JSON.stringify(s));
  const L = (s && s.signs) || [];
  ok('the Rye font loaded (document.fonts) and every sign is lettered in it', s.fontOk && L.length && L.every((x) => x.font === 'Rye'), JSON.stringify(L.map((x) => x.font)) + ' fontOk=' + s.fontOk);
  const want = ['GENERAL STORE', 'BANK', 'SHERIFF', 'HOTEL'];
  ok('at least 4 signs, with GENERAL STORE, BANK, SHERIFF and HOTEL', L.length >= 4 && want.every((t) => L.some((x) => x.text === t)), JSON.stringify(L.map((x) => x.text)));
  ok('MeshStandardMaterial, sRGB canvas texture, anisotropy above 1, a detailed board (many colours)', L.every((x) => x.std && x.srgb && x.aniso > 1 && x.cw >= 1024 && x.colours > 15), JSON.stringify(L.map((x) => [x.text, x.std, x.srgb, x.aniso, x.colours])));
  ok('on the building models when they are there (bld-*), else on the box buildings', s.models ? L.filter((x) => /^bld-/.test(x.anchor)).length >= 4 : L.every((x) => x.anchor === 'box'), 'models=' + s.models + ' ' + JSON.stringify(L.map((x) => [x.text, x.anchor, x.mount])));
  const clear = (x) => Math.hypot(Math.max(-1 - x.x, 0, x.x - 1), Math.max(6 - x.z, 0, x.z - 11));
  ok('no sign within 2 m of the saloon front door', L.every((x) => clear(x) >= 2), JSON.stringify(L.map((x) => [x.text, +clear(x).toFixed(2)])));
  ok('signs face the street and hang above door height (2.6 m to 6 m up)', L.every((x) => (x.z > 17 ? x.nz < 0 : x.nz > 0) && x.y > 2.6 && x.y < 6), JSON.stringify(L.map((x) => [x.text, x.y, x.nz])));
  /* (readable from the middle of the street, (0, 17) at eye height: the letters are about half the board's height) */
  const read = L.map((x) => { const dist = Math.hypot(x.x, x.z - 17, x.y - 1.6), lettersDeg = 2 * Math.atan(x.h * 0.5 / 2 / dist) * 180 / Math.PI, facing = ((17 - x.z) * x.nz) / Math.hypot(x.x, 17 - x.z); return { t: x.text, deg: +lettersDeg.toFixed(2), facing: +facing.toFixed(2) }; });
  ok('letters readable from the middle of the street (over 1.2 degrees tall, board turned at most 75 degrees away)', read.every((r) => r.deg > 1.2 && r.facing > 0.25), JSON.stringify(read));
  // the signs show in a picture: look at one from the street and compare with it hidden
  const vis = await p.evaluate(async () => { const F = window.__frontier, G = F.scene.getObjectByName('signs'), m = G.children[0]; const P = F.player, v = m.getWorldPosition(new F.THREE.Vector3());
    P.position.set(v.x, 0, 17); P.state.vel.set(0, 0, 0); P.cam.yaw = m.userData.normal.z < 0 ? Math.PI : 0; P.cam.pitch = 0.05; P.cam.dist = 3; P.cam.cur = 3; await new Promise((r) => setTimeout(r, 2500));
    const grab = () => { F.renderer.render(F.scene, F.camera); const c = F.renderer.domElement, t = document.createElement('canvas'); t.width = 200; t.height = 112; t.getContext('2d').drawImage(c, 0, 0, 200, 112); return t.getContext('2d').getImageData(0, 0, 200, 112).data; };
    const a = grab(); G.visible = false; const b2 = grab(); G.visible = true; let diff = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b2[i]) + Math.abs(a[i + 1] - b2[i + 1]) > 30) diff++; return { text: m.userData.text, diff }; });
  ok('a sign shows in the picture from the street', vis.diff > 150, JSON.stringify(vis));
  // the small print: a second line on SHERIFF (a tacked notice), BARBER (painted) and ASSAYER (chalk), and none on the others
  const notes = await p.evaluate(() => { const F = window.__frontier, G = F.scene.getObjectByName('signs'), T = F.THREE, out = {};
    for (const m of G.children) { const u = m.userData, c = m.material[4].map.image; let r = null;
      if (u.noteRect) { const [x, y, w, h] = u.noteRect.map(Math.round), d = c.getContext('2d').getImageData(x, y, w, h).data; let paper = 0, ink = 0, chalk = 0, red = 0;
        for (let i = 0; i < d.length; i += 4) { const R = d[i], Gc = d[i + 1], B = d[i + 2]; if (R > 215 && Gc > 200 && B > 150) paper++; if (R < 90 && Gc < 60 && B < 50) ink++; if (R > 225 && Gc > 225 && B > 200) chalk++; if (R < 125 && Gc < 50 && B < 40) red++; }
        const dist = Math.hypot(m.position.z - 17, 1.6 - m.position.y), em = u.noteRect[3] / c.height * u.height; /* (the note's line is the rect's height; the letters ~0.7 of it, seen from the street straight in front) */
        r = { area: w * h, paper, ink, chalk, red, deg: 2 * Math.atan(em * 0.7 / 2 / dist) * 180 / Math.PI, titleClear: u.noteRect[1] > c.height * 0.55 }; }
      out[u.text] = { note: u.note, kind: u.noteKind, r }; }
    return out; });
  const sh = notes['SHERIFF'], ba = notes['BARBER'], as = notes['ASSAYER'];
  ok('SHERIFF has a tacked paper notice "REWARD $500 — LIGHTS IN THE SKY" (paper and dark lettering on it)', sh && sh.note === 'REWARD $500 — LIGHTS IN THE SKY' && sh.kind === 'paper' && sh.r.paper > sh.r.area * 0.4 && sh.r.ink > 100 && sh.r.titleClear, JSON.stringify(sh));
  ok('BARBER has the painted line "SHAVE 10¢ · TEETH PULLED" (ink on the board)', ba && ba.note === 'SHAVE 10¢ · TEETH PULLED' && ba.kind === 'paint' && ba.r.red > 150 && ba.r.titleClear, JSON.stringify(ba));
  ok('ASSAYER has the chalked line "NO SKY-METAL BOUGHT" (chalk-white strokes)', as && as.note === 'NO SKY-METAL BOUGHT' && as.kind === 'chalk' && as.r.chalk > 150 && as.r.titleClear, JSON.stringify(as));
  ok('the small print is readable from the street in front of its shop (over 0.3 degrees tall); no other board has a note', [sh, ba, as].every((x) => x && x.r && x.r.deg > 0.3) && Object.keys(notes).filter((t) => notes[t].note).length === 3, JSON.stringify([sh, ba, as].map((x) => x && x.r && +x.r.deg.toFixed(2))));
  // bullets: a 'cc-shot' with a sign as the object paints a hole on the canvas where it hit, and the board rocks on its nails
  const shot = await p.evaluate(() => { const F = window.__frontier, T = F.THREE, f = F.feats.find((x) => x.name === 'signs'), G = F.scene.getObjectByName('signs');
    const m = G.children.find((x) => x.userData.text === 'HOTEL') || G.children[0], map = m.material[4].map, c = map.image, u = m.userData, W = c.width, Hh = c.height;
    const grab = (x, y, r) => c.getContext('2d').getImageData(Math.round(x - r), Math.round(y - r), 2 * r, 2 * r).data;
    const diff = (a, b) => { let n = 0; for (let i = 0; i < a.length; i += 4) if (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 40) n++; return n; };
    const at = (lx, ly) => { m.updateWorldMatrix(true, false); return m.localToWorld(new T.Vector3(lx, ly, 0.035)); }; /* (a point on the painted face) */
    const px = (lx, ly) => [(lx / u.width + 0.5) * W, (0.5 - ly / u.height) * Hh];
    const shoot = (obj, pt) => window.dispatchEvent(new CustomEvent('cc-shot', { detail: { point: pt, object: obj, distance: 5, origin: new T.Vector3(), dir: new T.Vector3(0, 0, -1), hit: true, face: null } }));
    const base = m.quaternion.clone(), basePos = m.position.clone(), v0 = map.version;
    const [hx, hy] = px(0.6, 0.15), before = grab(hx, hy, 24), farBefore = grab(W * 0.5, Hh * 0.5, 24);
    shoot(m, at(0.6, 0.15));
    const hole = { version: map.version - v0, changed: diff(before, grab(hx, hy, 24)), farChanged: diff(farBefore, grab(W * 0.5, Hh * 0.5, 24)), dark: grab(hx, hy, 1)[0] < 40 };
    let peak = 0, t = 0, endedAt = null; const dt = 0.02; for (let i = 0; i < 70; i++) { f.update(dt); t += dt; const a = m.quaternion.angleTo(base) * 180 / Math.PI; peak = Math.max(peak, a); if (endedAt === null && !u.rock) endedAt = t; }
    const rest = { peak, endedAt, back: m.quaternion.angleTo(base) < 1e-6 && m.position.distanceTo(basePos) < 1e-6 };
    /* (a child of the board counts as the board; things that are not signs are ignored) */
    const kid = new T.Object3D(); m.add(kid); const v1 = map.version, [kx, ky] = px(-0.7, -0.1), kb = grab(kx, ky, 24); shoot(kid, at(-0.7, -0.1)); const child = { version: map.version - v1, changed: diff(kb, grab(kx, ky, 24)) }; m.remove(kid);
    for (let i = 0; i < 70; i++) f.update(dt);
    const v2 = map.version; shoot(F.scene, at(0.1, 0.1)); shoot(null, at(0.1, 0.1)); const ignored = map.version === v2 && !u.rock;
    /* (at most 6 holes a sign: after the two above, four more go on and the rest do nothing) */
    const spots = [[-1.2, 0.2], [-0.2, -0.25], [0.2, 0.25], [1.0, -0.2], [1.3, 0.3], [-0.9, 0.05]], v3 = map.version, marks = [];
    for (const [lx, ly] of spots) { const [x, y] = px(lx, ly), b = grab(x, y, 24); shoot(m, at(lx, ly)); marks.push(diff(b, grab(x, y, 24))); }
    return { hole, rest, child, ignored, version: map.version - v3, marks, held: f.holes.get(u.key) }; });
  ok('a shot at a sign paints a splintered hole there (dark centre, only the spot changes) and updates the texture once', shot.hole.version === 1 && shot.hole.changed > 150 && shot.hole.farChanged === 0 && shot.hole.dark, JSON.stringify(shot.hole));
  ok('the board rocks about 4 degrees on its nails and is still within 1 s', shot.rest.peak > 3.2 && shot.rest.peak < 4.8 && shot.rest.endedAt !== null && shot.rest.endedAt <= 1.02 && shot.rest.back, JSON.stringify(shot.rest));
  ok('a hit on a child of a sign counts as a hit on the sign; a hit on anything else changes nothing', shot.child.version === 1 && shot.child.changed > 150 && shot.ignored, JSON.stringify([shot.child, shot.ignored]));
  ok('at most 6 holes a sign: the extra shots leave the canvas and its texture alone', shot.held === 6 && shot.version === 4 && shot.marks.slice(0, 4).every((n) => n > 100) && shot.marks.slice(4).every((n) => n === 0), JSON.stringify([shot.held, shot.version, shot.marks]));
  ok('no page errors', errs.length === 0, errs.join('|'));
  console.log(JSON.stringify(L.map((x) => ({ text: x.text, at: [x.x, x.y, x.z], on: x.anchor, mount: x.mount }))));
  console.log(fails ? 'FAIL (' + fails + ')' : 'PASS'); await b.close(); server.close(); process.exit(fails ? 1 : 0);
})();
