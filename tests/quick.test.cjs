// The quick set: the checks that matter most, in about a minute. Run before every push:
//   node tests/quick.test.cjs
// It answers: does the home still start, can a tile be opened and closed by hand and by resting, does every tile's
// window come up without an error, does nothing open by itself, and do the looks, scenes, layout and models still
// switch. The full set (tests/engine-v2.test.cjs, over two hundred checks, seven minutes) runs on GitHub after every
// push; read its result there. A fault the quick set misses and the full set finds is a reason to add one check here.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), vm = require('vm');
const { execSync, spawnSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
function threeJs() {
  const dir = path.join(os.tmpdir(), 'vr-run-three'), file = path.join(dir, 'package/build/three.min.js');
  if (!fs.existsSync(file)) { fs.mkdirSync(dir, { recursive: true }); execSync('npm pack three@0.128.0 --silent && tar xzf three-0.128.0.tgz', { cwd: dir, stdio: 'ignore' }); }
  return file;
}
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
const results = []; const ok = (name, pass, got) => { results.push({ name, pass: !!pass }); console.log((pass ? '  ok   ' : '  FAIL ') + name + (pass || got == null ? '' : '  (got ' + got + ')')); };
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
const tryIt = (fn) => { try { return fn(); } catch (e) { return 'ERROR ' + e.message; } };

(async () => {
  const t0 = Date.now();
  // ---------- before any browser: the files themselves ----------
  const home = read('home.html'), ver = (read('v2/src/spatial.js').match(/VRE v2 version: ([\d.]+)/) || [])[1];
  ok('the home page\'s script reads as whole statements', tryIt(() => { for (const x of home.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(x[1]); return true; }) === true);
  ok('both engines read as whole statements', tryIt(() => { new vm.Script(read('v1/vr-engine.js')); new vm.Script(read('v2/vr-engine.js')); return true; }) === true);
  const built = spawnSync('node', [path.join(ROOT, 'scripts/build-v2.cjs'), '--check'], { encoding: 'utf8' });
  ok('v2/vr-engine.js is what its sources make', built.status === 0, (built.stdout + built.stderr).trim().split('\n').pop());
  ok('the home asks for the engine by this version (' + ver + ')', home.includes('v2/vr-engine.js?v=' + ver + '"'));
  const apps = tryIt(() => JSON.parse(read('apps.json')).apps);
  ok('apps.json is a list of tiles, each with a name and a kind, and a url or an app', Array.isArray(apps) && apps.length >= 10 && apps.every((a) => a.name && (a.kind === 'page' ? a.url : a.kind === 'window' && a.app)), Array.isArray(apps) ? apps.length : apps);
  const models = tryIt(() => JSON.parse(read('models/index.json')).map((m) => { const j = JSON.parse(read('models/' + m.url)); j.parts.forEach((p) => p.shapes.forEach((s) => { if (s.stl && !fs.existsSync(path.join(ROOT, 'models', path.dirname(m.url), s.stl))) throw new Error(s.stl + ' is missing'); })); return m.id; }));
  ok('every model listed for the 3D viewer is there, with the print files it names', Array.isArray(models) && models.length >= 2, String(models));
  const kept = tryIt(() => JSON.parse(read('older/index.json')).map((e) => fs.existsSync(path.join(ROOT, 'older', e.ver, 'home.html')) && home.includes('older/' + e.ver + '/')));
  ok('the three older versions are kept and linked from the home page', Array.isArray(kept) && kept.length === 3 && kept.every(Boolean), String(kept));
  ok('the start page links to the home', /href="home\.html"/.test(read('index.html')));

  // ---------- the home, in the viewer's two-eyed picture, with a stand-in hand ----------
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const openAt = async (file, hand) => {
    const ctx = await browser.newContext({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 1, permissions: ['camera'] }), page = await ctx.newPage();
    page.errors = []; page.asked = []; page.on('pageerror', (e) => page.errors.push(e.message)); page.on('request', (q) => { if (/Skeet-Game/.test(q.url())) page.asked.push(q.url()); });
    await page.route('**/three.min.js', (r) => r.fulfill({ path: threeJs(), contentType: 'text/javascript' }));
    await page.route('**/vision_bundle.mjs*', (r) => r.fulfill({ path: path.join(__dirname, 'fake-hands-v2.mjs'), contentType: 'text/javascript' }));
    await page.route('**/Skeet-Game/**', (r) => r.fulfill({ body: '<title>stand-in for the game</title>', contentType: 'text/html' }));
    await page.addInitScript((h) => { try { delete DeviceOrientationEvent.requestPermission; } catch (e) {} window.__fake = { on: h, pinch: false }; }, hand);
    await page.goto(base + file, { waitUntil: 'load' });
    await page.waitForFunction(() => document.getElementById('go') && window.VRE && window.__home && window.__home.home, null, { timeout: 20000 });
    await page.click('#go'); await page.waitForFunction(() => window.__home.sh.S.on && !window.__home.sh.S.counting, null, { timeout: 20000 }); await page.waitForTimeout(400);
    return page;
  };
  const lookAt = (page, pathJs) => page.evaluate((pjs) => new Promise((res) => { const K = window.__home, o = new Function('K', 'return ' + pjs)(K); o.updateWorldMatrix(true, false); const p = new THREE.Vector3().applyMatrix4(o.matrixWorld).normalize(); K.sh.head.test.look(-Math.atan2(p.x, -p.z) * 57.29578, Math.asin(p.y) * 57.29578); requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(res))); }), pathJs);
  const tileOf = (app) => "K.home.icons.find((i) => i.app.app === '" + app + "').mesh";
  const state = (page) => page.evaluate(() => { const K = window.__home; return { wins: K.wins.list.map((w) => w.id).join(), paint: K.paint.on, game: !!K.sh.S.game, tiles: K.home.shown, hover: !!K.sh.pointer.state.hover, seen: !!K.sh.hand.seen, frame: K.sh.renderer.info.render.frame }; });

  // no hand in sight: nothing opens by itself, and resting the ring on a tile it was brought to opens it
  const pr = await openAt('/home.html?stereo=1', false);
  const s0 = await pr.evaluate(() => { const K = window.__home; return { v: VRE.version, tiles: K.home.icons.length, groups: K.home.heads.map((h) => h.mesh.userData.last).join(), names: K.home.icons.map((i) => i.app.name).join('|') }; });
  ok('the home starts in the viewer\'s picture with this engine and no error on the page', s0.v === ver && pr.errors.length === 0, s0.v + ' ' + pr.errors.join());
  ok('every tile in apps.json is on the home, under Games, Tools and Home', s0.tiles === apps.length && s0.groups === 'Games,Tools,Home', s0.tiles + ' ' + s0.groups);
  const f0 = (await state(pr)).frame; await pr.waitForTimeout(4000); const s1 = await state(pr);
  ok('pictures keep coming', s1.frame > f0 + 5, f0 + ' -> ' + s1.frame);
  ok('at Start the ring is on no tile, and four seconds on nothing has opened by itself', s1.hover === false && s1.wins === '' && !s1.paint && !s1.game && s1.tiles === true, JSON.stringify(s1));
  await lookAt(pr, tileOf('settings')); await pr.waitForTimeout(1900); const s2 = await state(pr);
  ok('with no hand, the ring brought to Settings and rested there opens it, and the tiles step aside', s2.wins === 'settings' && s2.tiles === false, JSON.stringify(s2));
  await pr.evaluate(() => window.__home.wins.get('settings').close()); await pr.waitForTimeout(3200); const s3 = await state(pr);
  ok('closed, the tiles come back, and nothing opens again under the still ring', s3.wins === '' && s3.tiles === true, JSON.stringify(s3));
  // (2.54.0) the Rest to pick switch in Settings: off, resting the ring on a tile opens nothing; on again, it does
  const restSw = () => pr.evaluate(() => { const K = window.__home; K.home.icons.find((i) => i.app.app === 'settings').target.on.select(); const w = K.wins.get('settings'), sp = w.spec.spots.find((s) => s.id === 'set17'); sp.select(); const r = { label: sp.label(), kept: VRE.store.get('vrHomeRest', null) }; w.close(); return r; });
  const offSw = await restSw(); await pr.waitForTimeout(2500);
  await pr.evaluate(() => window.__home.sh.head.test.look(70, 40)); await pr.waitForTimeout(1200); await lookAt(pr, tileOf('surroundings')); await pr.waitForTimeout(2600); const r1 = await state(pr);
  const onSw = await restSw(); await pr.waitForTimeout(2500);
  await pr.evaluate(() => window.__home.sh.head.test.look(70, 40)); await pr.waitForTimeout(1200); await lookAt(pr, tileOf('surroundings')); await pr.waitForTimeout(2600); const r2 = await state(pr);
  await pr.evaluate(() => window.__home.wins.closeAll()); await pr.waitForTimeout(300);
  ok('Settings has a Rest to pick switch: off, a tile rested on with no hand in view opens nothing; on again, it opens; the choice is kept on the phone', offSw.label === 'Rest to pick: off' && offSw.kept === false && r1.wins === '' && onSw.label === 'Rest to pick: on' && onSw.kept === true && r2.wins === 'surroundings', JSON.stringify({ offSw, r1, onSw, r2 }));
  // (2.82.0) Rest adds up: a ring resting near a tile's edge that wobbles off it for 80 ms twice a second opens nothing as before, and opens it with Rest adds up on; a steady rest still takes the usual second
  const wob = async (on) => pr.evaluate(async (on) => { const K = window.__home, P = K.sh.pointer, wait = (ms) => new Promise((r) => setTimeout(r, ms)); const shut = () => { K.wins.list.slice().forEach((w) => w.close()); K.home.show(true); }; shut(); P.belief(on); await wait(800); /* (each window closed as a person would: closeAll is quiet and leaves the tiles hidden) */
    const m = K.home.icons.find((i) => i.app.app === 'surroundings').mesh; m.updateWorldMatrix(true, false); const p = new THREE.Vector3().applyMatrix4(m.matrixWorld).normalize(), yaw = -Math.atan2(p.x, -p.z) * 57.29578, pitch = Math.asin(p.y) * 57.29578;
    K.sh.head.test.look(yaw + 60, pitch + 30); await wait(1200); K.sh.head.test.look(yaw + 5.5, pitch); const t0 = performance.now(); let at = 0, offTile = true;
    while (performance.now() - t0 < 6000 && !K.wins.list.length) { await wait(340); /* (watched 6 s, not 3.5: on GitHub's slower machine it opened at 3.03 s, past a 3 s bound; off, it must still never open in the longer watch; 2 Dec 2026) */ if (K.wins.list.length) break; K.sh.head.test.look(yaw + 12, pitch); await wait(80); offTile = offTile && !P.state.hover; K.sh.head.test.look(yaw + 5.5, pitch); }
    at = K.wins.list.length ? Math.round(performance.now() - t0) : 0; const opened = K.wins.list.map((w) => w.id).join(); shut(); await wait(800);
    K.sh.head.test.look(yaw + 60, pitch + 30); await wait(1200); K.sh.head.test.look(yaw, pitch); const s0 = performance.now(); while (performance.now() - s0 < 3000 && !K.wins.list.length) await wait(30); const steady = K.wins.list.length ? Math.round(performance.now() - s0) : 0; shut(); P.belief(false); await wait(800);
    return { opened, at, offTile, steady }; }, on);
  const wb0 = await wob(false), wb1 = await wob(true);
  ok('Rest adds up (2.82.0): a ring resting near a tile\'s edge that wobbles off it for 80 ms twice a second never opens it as before; with Rest adds up on it opens it; a steady rest takes the usual second either way',
    wb0.offTile && wb0.opened === '' && wb1.offTile && wb1.opened === 'surroundings' && wb1.at > 0 && wb0.steady > 800 && wb0.steady < 1700 && wb1.steady > 800 && wb1.steady < 1700, JSON.stringify([wb0, wb1]));
  ok('no error on the page so far', pr.errors.length === 0, pr.errors.join());
  await pr.context().close();

  // a hand in sight: look and pinch
  const pg = await openAt('/home.html?stereo=1', true);
  await pg.waitForFunction(() => window.__home.sh.hand.seen, null, { timeout: 15000 }).catch(() => {});
  ok('the hand is found', (await state(pg)).seen === true);
  await lookAt(pg, tileOf('surroundings')); await pg.waitForTimeout(700); const h1 = await state(pg);
  ok('with a hand in sight, looking at a tile without pinching opens nothing', h1.wins === '' && h1.hover === true, JSON.stringify(h1));
  await pg.evaluate(() => { window.__fake.pinch = true; }); await pg.waitForTimeout(500); await pg.evaluate(() => { window.__fake.pinch = false; }); await pg.waitForTimeout(600); const h2 = await state(pg);
  ok('a pinch opens the tile looked at', h2.wins === 'surroundings' && h2.tiles === false, JSON.stringify(h2));
  await pg.evaluate(() => window.__home.wins.get('surroundings').close()); await pg.waitForTimeout(400);
  ok('and closing it brings the tiles back', (await state(pg)).tiles === true);

  // (2.54.0) moving and sizing a window by hand: pinch its bar and move the hand, the head still; pinch its corner and move the hand out
  {
    const winPart = (kind) => "K.wins.get('surroundings').targets.find((t) => t.kind === '" + kind + "').object";
    // (the stand-in hand follows itself in the picture, so how far it seems to go is not exact: here only which way and that it is clearly felt; the exact sums are in engine-v2's dragging-by-hand check)
    const slide = async (dx, dy) => { for (let i = 1; i <= 6; i++) { await pg.evaluate(([x, y]) => { window.__fake.ox = x; window.__fake.oy = y; }, [(dx * i) / 6, (dy * i) / 6]); await pg.waitForTimeout(120); } };
    const grab = async (kind, dx, dy) => { await pg.evaluate(() => { window.__fake.ox = 0; window.__fake.oy = 0; }); await lookAt(pg, winPart(kind)); await pg.waitForTimeout(500); await pg.evaluate(() => { window.__fake.pinch = true; }); await pg.waitForTimeout(350); await slide(dx, dy); await pg.waitForTimeout(300); await pg.evaluate(() => { window.__fake.pinch = false; }); await pg.waitForTimeout(400); };
    await pg.evaluate(() => { const K = window.__home; K.home.icons.find((i) => i.app.app === 'surroundings').target.on.select(); }); await pg.waitForTimeout(600);
    const w0 = await pg.evaluate(() => { const w = window.__home.wins.get('surroundings'); return w ? { yaw: w.yaw, pitch: w.pitch, s: w.s } : null; });
    await grab('bar', 0.25, 0); const w1 = await pg.evaluate(() => { const w = window.__home.wins.get('surroundings'); return w ? { yaw: w.yaw, pitch: w.pitch, s: w.s } : null; });
    await grab('size', 0.12, 0.12); const w2 = await pg.evaluate(() => { const w = window.__home.wins.get('surroundings'); return w ? { yaw: w.yaw, pitch: w.pitch, s: w.s, open: true } : { open: false }; });
    await pg.evaluate(() => { window.__fake.ox = 0; window.__fake.oy = 0; const w = window.__home.wins.get('surroundings'); if (w) w.close(); }); await pg.waitForTimeout(400);
    const deg = (r) => +(r * 57.29578).toFixed(1);
    ok('by hand, with the head still: the window\'s bar pinched and the hand moved across moves the window across, and its corner pinched and the hand moved out makes it larger; it stays open', !!w0 && !!w1 && w2.open && deg(w1.yaw - w0.yaw) > 3 && Math.abs(deg(w1.pitch - w0.pitch)) < 3 && w2.s > w1.s * 1.2, JSON.stringify({ w0, w1, w2 }));
  }

  // (2.56.0) the second screen: a wide panel beside the tiles; windows open onto it, side by side, and the tiles stay
  {
    const sc = await pg.evaluate(async () => {
      const K = window.__home, S = K.SCREEN, wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = {}, tile = (a) => K.home.icons.find((i) => i.app.app === a);
      window.__fake.on = false; await wait(300); K.wins.closeAll(); K.sh.head.test.look(0, 0); await wait(200);
      out.tile = !!tile('screen') && K.home.groupOf(tile('screen').app) === 'home';
      tile('screen').target.on.select(); await wait(400);
      out.up = { on: S.on, tiles: K.home.shown, right: +(S.state.yaw * 57.29578).toFixed(0), clear: S.state.yaw - 52 * Math.PI / 180 > Math.max(...K.home.icons.map((i) => i.yaw)) };
      tile('things').target.on.select(); await wait(400); tile('surroundings').target.on.select(); await wait(400);
      const slots = () => K.wins.list.map((w) => S.slotOf(w));
      out.opened = { wins: K.wins.list.map((w) => w.id).join(), slots: slots().join(), tiles: K.home.shown, dock: K.dock.shown };
      // a window carried off the screen and Gather here brings it back; one let go near a place goes into it
      const w = K.wins.get('things'); w.yaw -= 2.6; K.wins.place(w); /* (well off the screen, to the left of the tiles) */ await wait(100); out.off = S.slotOf(w);
      S.gather(); await wait(100); out.gathered = slots().join();
      const sw = K.wins.get('surroundings'), free = S.free(sw); sw.yaw = S.slots[free].yaw + 0.08; sw.pitch = S.slots[free].pitch - 0.05; K.wins.onDrop(sw); out.dropped = [S.slotOf(sw), free, +Math.abs(sw.yaw - S.slots[free].yaw).toFixed(3)];
      // moved by its button: the screen turns and its windows go with it
      const gt = K.sh.pointer.state.targets.find((t) => t.kind === 'gather'), y0 = S.state.yaw, wy = K.wins.list.map((q) => q.yaw);
      gt.on.dragStart(); gt.on.drag({ dyaw: -0.3, dpitch: 0 }); gt.on.dragEnd(); await wait(100);
      out.moved = { by: +(S.state.yaw - y0).toFixed(3), wins: K.wins.list.map((q, k) => +(q.yaw - wy[k]).toFixed(3)).join(), still: slots().join(), kept: (VRE.store.get('vrSecondScreen', {}) || {}).yaw };
      // nothing on it is solid (the scene behind would be drawn over it)
      let solid = 0; S.group.traverse((m) => { if (m.isMesh && [].concat(m.material).some((x) => !x.transparent)) solid++; }); out.solid = solid;
      tile('screen').target.on.select(); await wait(300);
      out.down = { on: S.on, wins: K.wins.list.length, tiles: K.home.shown };
      K.dock.icons[0].target.on.select(); VRE.store.set('vrSecondScreen', {}); await wait(300); out.end = { tiles: K.home.shown, wins: K.wins.list.length };
      window.__fake.on = true; return out;
    });
    ok('Second screen (a tile in the Home group) puts up a wide panel to the right of the tiles, clear of them, and the tiles stay: windows opened then go onto it, each in a place of its own, and the tiles still stay', sc.tile && sc.up.on && sc.up.tiles && sc.up.clear && sc.opened.wins === 'things,surroundings' && sc.opened.slots === '0,1' && sc.opened.tiles === true, JSON.stringify([sc.tile, sc.up, sc.opened]));
    ok('a window carried off the screen comes back with Gather here; one let go near a free place goes into it; pinching its button and moving turns the screen and carries its windows; it is drawn see-through', sc.off === -1 && sc.gathered.split(',').every((x) => +x >= 0) && new Set(sc.gathered.split(',')).size === 2 && sc.dropped[0] === sc.dropped[1] && sc.dropped[2] < 0.001 && sc.moved.by === -0.3 && sc.moved.wins === '-0.3,-0.3' && sc.moved.still.split(',').every((x) => +x >= 0) && typeof sc.moved.kept === 'number' && sc.solid === 0, JSON.stringify(sc));
    ok('put away, the windows stay where they are and the tiles step aside for them as before', sc.down.on === false && sc.down.wins === 2 && sc.down.tiles === false && sc.end.tiles === true && sc.end.wins === 0, JSON.stringify([sc.down, sc.end]));
  }

  // the arm as a body (2.88.0): with the drawn hand on and a hand in view, the arm model is fed and the arm is drawn
  const arm = await pg.evaluate(async () => {
    const K = window.__home, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.__fake.on = true; window.__fake.pinch = false; K.wins.closeAll(); K.sh.head.test.look(0, 38); await wait(900);
    const A = K.ARMS, m = A.m ? A.m.find((x) => x.ok) : null;
    const out = { made: !!(A.d && A.m), shown: A.d ? A.d.shown : -1, ok: !!m };
    if (m) { const pc = K.ARMS.d.sides[K.ARMS.m.indexOf(m)]; Object.assign(out, { hinge: (m.elbow.length() < 0.17 ? !pc.elbow.visible : m.elbow.length() > 0.32 ? pc.elbow.visible : true) && pc.wrist.position.distanceTo(m.wrist) < 1e-6 && pc.elbow.quaternion.angleTo(m.joints.elbow.q) < 1e-3 && pc.elbow.position.distanceTo(m.elbow) < 1e-6 && pc.ring.visible && pc.ring.quaternion.angleTo(K.sh.camera.quaternion) < 1e-3, near: +m.elbow.length().toFixed(2), bend: Math.round(m.bend) }); } if (m) Object.assign(out, { grade: m.grade, word: m.word, marks: Object.keys(m.marks).length, tally: m.tally(), looks: m.looks, dist: +m.dist.toFixed(2), upper: +m.elbow.distanceTo(m.shoulder).toFixed(2), fore: +m.wrist.distanceTo(m.elbow).toFixed(2), below: m.shoulder.y < 0 });
    window.__fake.on = false; await wait(700); out.gone = A.d ? A.d.shown : -1; K.sh.head.test.look(0, 0); await wait(200); return out; });
  ok('the arm as a body: with the drawn hand on and a hand in view, the arm model follows it (the hand at an arm\'s reach, the upper arm and forearm their own lengths, the shoulder below the eyes) and the arm is drawn as see-through cylinders with a sphere round the hand, a hinge at the elbow turned with the elbow\'s joint and a joint at the wrist (2.91.0), the ring round the hand facing the eyes, and a piece within 17 cm of the eyes faded out (2.92.0); it grades itself (pinches, losses, steadiness and the rest, six marks); with the hand gone it is not drawn', arm.made && arm.shown >= 1 && arm.ok && arm.looks >= 3 && arm.dist > 0.15 && arm.dist < 0.75 && Math.abs(arm.upper - 0.32) < 0.02 && Math.abs(arm.fore - 0.25) < 0.02 && arm.below && arm.hinge && arm.bend >= 0 && arm.bend < 160 && arm.grade > 0 && arm.marks === 6 && ['good', 'fair', 'poor'].includes(arm.word) && arm.tally.losses >= 0 && arm.tally.pinches >= 0 && arm.gone === 0, /* (an earlier check takes the stand-in hand away and back: a loss may be counted) */ JSON.stringify(arm));
  // the drawn hand: your own hand as the finder sees it, over the tiles
  const hm = await pg.evaluate(async () => {
    const K = window.__home, wait = (ms) => new Promise((r) => setTimeout(r, ms)), M = () => K.HANDM.m;
    window.__fake.on = false; window.__fake.pinch = false; await wait(400); K.wins.closeAll(); K.sh.head.test.look(0, 38); await wait(500); /* (looking up, off the tiles, so the pinch below picks nothing) */
    const out = { on: K.HANDM.on, tiles: K.home.shown, none: M() ? M().shown : -1 };
    window.__fake.on = true; await wait(800); const hd = M().hands.find((h) => h.g.visible);
    if (!hd) return Object.assign(out, { shown: M().shown });
    const far = (a, b) => hd.tip(a).distanceTo(hd.tip(b));
    Object.assign(out, { slot: M().hands.indexOf(hd), tint: hd.skin.color.getHex(), who: K.HANDM.tr ? K.HANDM.tr.who(0) : '?', shown: M().shown, bones: hd.bones.filter((b) => b.visible && b.scale.z > 0.001).length, dots: hd.dots.length, onHead: M().group.parent === K.sh.camera, off: +hd.tip(9).length().toFixed(2), span: +far(0, 12).toFixed(3), plain: hd.bones[7].material.color.getHex() });
    window.__fake.pinch = true; await wait(500); out.gold = hd.bones[7].material.color.getHex(); out.wins = K.wins.list.length; window.__fake.pinch = false; await wait(400); out.after = hd.bones[7].material.color.getHex();
    K.HANDM.on = false; await wait(250); out.offShown = M().shown; out.offSeen = hd.g.visible; K.HANDM.on = true; await wait(250); out.back = M().shown;
    window.__fake.on = false; await wait(700); out.gone = M().shown; K.sh.head.test.look(0, 0); await wait(200); return out; });
  ok('the drawn hand: with the tiles up and a hand in view, the hand is drawn as the atlas draws it (21 thin lines joining the finder\'s 21 points, a dot at each) in the colour of the hand the tracks say it is (left green-tinted, right blue), half a metre in front of the eyes, at half size; all of it turns gold while thumb and finger are pinched, and it picks nothing by itself; switched off, or with the hand gone, it is not drawn', hm.on && hm.tiles && hm.none === 0 && hm.shown === 1 && hm.bones === 21 && hm.onHead && hm.off > 0.4 && hm.off < 0.75 && hm.span > 0.015 && hm.plain === hm.tint && ((hm.who === 'L' && hm.slot === 0 && hm.tint === 0xbfeccf) || (hm.who === 'R' && hm.slot === 1 && hm.tint === 0xcfe6ff)) && hm.gold === 0xffd88a && hm.dots === 21 && hm.wins === 0 && hm.after === hm.plain && hm.offShown === 0 && hm.offSeen === false && hm.back === 1 && hm.gone === 0, JSON.stringify(hm));

  // two hands held apart: each is looked for in its own part of the picture (the home used to look only round the first)
  const apart = await pg.evaluate(async () => {
    const K = window.__home, sh = K.sh, H = sh.hands, wait = (ms) => new Promise((r) => setTimeout(r, ms)), F = window.__fake;
    F.on = false; await wait(400); K.wins.closeAll(); sh.head.test.look(0, 38); await wait(300);
    F.cropOf = (src) => (src === H.apart.cv ? H.apart.crop : src === H.roi.cv ? { l: H.roi.lUsed, t: H.roi.tUsed, s: H.roi.sUsed } : { l: 0, t: 0, s: 1 });
    F.real = true; F.hs = [{ x: 0.72, y: 0.5 }, { x: 0.27, y: 0.52 }]; F.on = true; /* (the right hand and the left, nearly half the picture apart) */
    const was = K.TWOH.on; K.TWOH.on = false; await wait(300); for (let t = 0; t < 40 && !(sh.hand.seen && sh.hand.all && sh.hand.all.length); t++) await wait(100); await wait(300); /* (wait for the hand to be found, not a fixed time: on GitHub's busier machine 1.5 s was once not enough) */ const off = { hands: sh.hand.all ? sh.hand.all.length : 0, seen: sh.hand.seen };
    K.TWOH.on = true; await wait(2200); const A = H.apart, on = { hands: sh.hand.all.length, seen: sh.hand.seen, mainRight: sh.hand.all.length === 2 && sh.hand.all[0][9].x > sh.hand.all[1][9].x, turns: A.turns, founds: A.founds, mode: sh.hand.apartMode, drawn: K.HANDM.m ? K.HANDM.m.shown : -1, two: sh.two ? sh.two.seen : null };
    // the left hand's pinch, made and let go, is "back": a window open is closed by it; the right hand's own pinch state is untouched
    sh.head.test.look(0, 38); K.APPS.settings(); await wait(500); const w0 = K.wins.list.length, b0 = K.TWOH.backs, p0 = sh.hand.pinch;
    F.hs[1].pinch = true; await wait(500); const mid = { main: sh.hand.pinch }; F.hs[1].pinch = false; await wait(700);
    const back = { before: w0, after: K.wins.list.length, backs: K.TWOH.backs - b0, mainBefore: p0, mainDuring: mid.main };
    // one hand alone: it is still followed, and the other is searched for now and then
    K.wins.closeAll(); F.hs = [{ x: 0.72, y: 0.5 }]; const s0 = A.searches, l0 = sh.hand.found; await wait(1500); const one = { hands: sh.hand.all.length, seen: sh.hand.seen, searches: A.searches - s0, found: sh.hand.found - l0 };
    F.on = false; F.real = false; K.TWOH.on = was; await wait(600); sh.head.test.look(0, 0); await wait(200);
    return { off, on, back, one }; });
  ok('two hands held apart, with Two hands on: both are found and followed, each in its own part of the picture looked at in turn (with it off, as before, only one is); the one on the right is the hand that picks; the drawn hand shows both; the left hand\'s pinch, made and let go, still goes back (closes the window) without the right hand\'s pinch being touched; and one hand alone stays followed while the rest of the picture is searched now and then for the other', apart.off.hands === 1 && apart.on.hands === 2 && apart.on.seen && apart.on.mainRight && apart.on.turns >= 2 && apart.on.founds >= 1 && apart.on.drawn === 2 && apart.back.before === 1 && apart.back.after === 0 && apart.back.backs === 1 && apart.back.mainBefore === false && apart.back.mainDuring === false && apart.one.hands === 1 && apart.one.seen && apart.one.searches >= 2 && apart.one.found >= 6, /* (counts, not rates: a slower machine makes fewer looks in the same time, and GitHub's made 13 where 16 were asked) */ JSON.stringify(apart));

  // the wind tunnel in the 3D viewer: a cut through the model with a fluid worked out round it
  const flow = await pg.evaluate(async () => {
    const K = window.__home, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.__fake.on = false; K.wins.closeAll(); K.sh.head.test.look(0, 0); await wait(300);
    K.APPS.models(); for (let k = 0; k < 40 && !(K.MODELS.v && K.MODELS.v.on && !K.MODELS.busy); k++) await wait(100); await wait(600);
    const w = K.wins.get('models'), spot = (id) => w.spec.spots.find((x) => x.id === id), label = (id) => { const s = spot(id); return typeof s.label === 'function' ? s.label() : s.label; }, f = K.FLOW.f, v = K.MODELS.v;
    const out = { has: !!f, off: { on: f.on, label: label('flow'), size: v.root.scale.x } };
    spot('flow').select(); await wait(4500);
    { const far = () => { const Q = f.peek(); let s = 0; for (let y = 1; y < Q.H - 1; y++) for (let x = 14; x < Q.W - 2; x++) s += Q.dye[y * Q.W + x]; return s; }; for (let k = 0; k < 16 && far() < 6; k++) await wait(500); } /* (a slower machine works fewer steps a second: wait, up to eight seconds more, for the smoke to be carried as far as it is here; on GitHub, 2.84.0's run had it at 4.4 after 4.5 s) */
    const P = f.peek(), at = (x, y) => P.ux[y * P.W + x] / P.wind, cols = []; for (let x = 0; x < P.W; x++) { let n = 0; for (let y = 0; y < P.H; y++) n += P.solid[y * P.W + x]; if (n) cols.push(x); }
    const x1 = cols.length ? cols[cols.length - 1] : 0, rows = []; for (let y = 0; y < P.H; y++) { let n = 0; for (let x = 0; x < P.W; x++) n += P.solid[y * P.W + x]; if (n) rows.push(y); } const ym = rows.length ? rows[rows.length >> 1] : 32;
    let smokeFar = 0; for (let y = 1; y < P.H - 1; y++) for (let x = 14; x < P.W - 2; x++) smokeFar += P.dye[y * P.W + x]; /* (smoke more than fourteen squares in from the mouth: it has been carried there) */
    let bad = 0; for (let k = 0; k < P.ux.length; k += 7) if (!isFinite(P.ux[k]) || Math.abs(P.ux[k]) > 0.5) bad++;
    out.on = Object.assign(f.info(), { label: label('flow'), size: +v.root.scale.x.toFixed(2), sheet: !!(P.sheet && P.sheet.parent === v.inner && P.sheet.visible), free: +at(4, 3).toFixed(2), wake: +at(Math.min(P.W - 2, x1 + 3), ym).toFixed(2), smokeFar: +smokeFar.toFixed(1), bad, view: v.viewNow, cap: !!w });
    spot('fcut').select(); await wait(700); out.cut = { axis: f.axis, label: label('fcut'), made: f.info().made, view: v.viewNow, solid: f.info().solid };
    spot('fslide').select(); spot('fwind').select(); await wait(500); out.moved = { pos: f.pos, slide: label('fslide'), wind: label('fwind'), made: f.info().made };
    spot('flow').select(); await wait(300); out.offAgain = { on: f.on, size: v.root.scale.x, sheets: v.inner.children.filter((c) => c.isMesh && c.geometry && c.geometry.type === 'PlaneGeometry').length };
    spot('flow').select(); await wait(500); w.close(); await wait(500); out.closed = { on: f.on, viewer: v.on, want: K.FLOW.want };
    K.sh.head.test.look(0, 0); await wait(200); return out; });
  ok('the wind tunnel in the 3D viewer: off until its button is pressed; on, a cut through the model stands in a sheet that moves with the model, shown smaller; the wind blows at its own speed far from the model and is held up behind it; smoke let in at the mouth is carried down the tunnel; nothing in the sums has run away; Cut, Slice and Wind each change it and the cut is made again; off, the sheet is gone and the model is its own size; closing the viewer turns it off', flow.has && flow.off.on === false && flow.off.label === 'Flow: off' && flow.off.size === 1 && flow.on.on && flow.on.label === 'Flow: on' && flow.on.size === 0.6 && flow.on.sheet && flow.on.solid > 20 && flow.on.steps >= 1 && flow.on.free > 0.7 && flow.on.free < 1.25 && /* (near the wind's own speed; it is still settling when looked at, and how far it has got depends on the machine: GitHub's read 0.86) */ flow.on.wake < 0.6 && flow.on.smokeFar > 5 && flow.on.bad === 0 && flow.on.resets === 0 && flow.on.view === 'front' && flow.cut.axis === 'top' && flow.cut.label === 'Cut: top' && flow.cut.made === 2 && flow.cut.view === 'top' && flow.moved.pos === 4 && flow.moved.slide === 'Slice 5 of 7' && flow.moved.wind === 'Wind: high' && flow.moved.made === 3 && flow.offAgain.on === false && flow.offAgain.size === 1 && flow.offAgain.sheets === 0 && flow.closed.on === false && flow.closed.viewer === false && flow.closed.want === false, JSON.stringify(flow));

  // the pinch, measured and learnt (2.79.0): off, exactly the old rule; on, it meets a hand whose pinch fell short, widens a flickering one, and waits for a hand that came in closed to open
  const pin = await pg.evaluate(async () => {
    const K = window.__home, wait = (ms) => new Promise((r) => setTimeout(r, ms)), P = VRE.pinchSense, was = { on: VRE.store.get('vrPinchLearnOn', null), hands: VRE.store.get('vrPinchHands', null) };
    const pts = (r) => { const a = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 })); a[9] = { x: 0, y: 1, z: 0 }; a[17] = { x: 1 / 1.35, y: 0, z: 0 }; a[4] = { x: 0.5, y: 0.5, z: 0 }; a[8] = { x: 0.5 + r, y: 0.5, z: 0 }; return a; };
    const out = {}; let t = 1000; const run = (p, seq) => seq.map((r) => +p.feed(r == null ? null : pts(r), (t += 33)));
    // off: the old rule, written out again here, against the part, over a long run of open, closed, near and lost sightings
    const old = { on: false, n: 0, lostAt: 0 }, oldFeed = (r, now) => { if (r == null) { if (old.on) { old.lostAt = old.lostAt || now; if (now - old.lostAt <= 200) return true; } old.on = false; old.n = 0; old.lostAt = 0; return false; } old.lostAt = 0; const says = old.on ? !(r > 0.48) : r < 0.3; if (says === old.on) old.n = 0; else if (++old.n >= 2) { old.on = says; old.n = 0; } return old.on; };
    let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647); const seq = Array.from({ length: 400 }, () => { const u = rnd(); return u < 0.08 ? null : u < 0.3 ? 0.1 + rnd() * 0.25 : u < 0.5 ? 0.28 + rnd() * 0.24 : 0.5 + rnd() * 0.5; });
    const a = VRE.pinchSense({ side: 'qOff', learn: false }); let same = 0; seq.forEach((r) => { const now = (t += 33); if (+a.feed(r == null ? null : pts(r), now) === +oldFeed(r, now)) same++; });
    out.off = { same, of: seq.length, levels: a.levels, pinches: P.info('qOff').pinches };
    const v = VRE.pinch({ coast: 0 }); out.plain = { levels: v.levels, kept: !Object.keys(VRE.store.get('vrPinchHands', {}) || {}).includes('') }; /* (no side: the plain rule, nothing kept) */
    // a hand whose firm pinch only reaches 0.34: three near misses, then it is met
    const b = VRE.pinchSense({ side: 'qNear', learn: true }), shy = [0.8, 0.8, 0.8, 0.34, 0.34, 0.34, 0.8, 0.8, 0.8];
    const before = run(b, shy).some(Boolean); run(b, shy); run(b, shy); const i1 = P.info('qNear'); const after = run(b, [0.8, 0.8, 0.34, 0.34, 0.34]).some(Boolean);
    out.near = { before, after, near: i1.near, firm: i1.firm, open: i1.open, levels: b.levels, saved: ((VRE.store.get('vrPinchHands', {}) || {}).qNear || {}).mins };
    // a hand that flickers: three quick pinches inside ten seconds widen the gap
    const c = VRE.pinchSense({ side: 'qFlick', learn: true }), flick = [0.8, 0.8, 0.2, 0.2, 0.6, 0.6, 0.8, 0.8];
    run(c, flick); run(c, flick); const l2 = c.levels; run(c, flick); const i3 = P.info('qFlick');
    out.flick = { flickers: i3.flickers, widened: i3.widened, before: l2, after: c.levels };
    // a hand that comes into view already closed: learning, nothing until it has opened; not learning, as before, and counted
    const d = VRE.pinchSense({ side: 'qIn', learn: true }), e = VRE.pinchSense({ side: 'qIn2', learn: false });
    out.carried = { learnFirst: run(d, [null, 0.1, 0.1, 0.1]).some(Boolean), learnThen: run(d, [0.8, 0.8, 0.1, 0.1]).some(Boolean), plain: run(e, [null, 0.1, 0.1, 0.1]).some(Boolean), counted: P.info('qIn2').carried };
    // the switch in Tuning, and the report
    VRE.store.set('vrPinchLearnOn', false); K.APPS.tuning(); await wait(300); const w = K.wins.get('tuning'), s = w.spec.spots.find((x) => x.id === 'tune-pinch'), lab = () => s.label();
    const l0 = lab(); s.select(); await wait(100); out.sw = { l0, l1: lab(), kept: VRE.store.get('vrPinchLearnOn', null), fits: s.y + s.h <= Math.round(w.spec.h * 1000) - 90 && s.x + s.w <= Math.round(w.spec.w * 1000) };
    K.report(); const rep = document.getElementById('report').textContent; out.report = { learning: (rep.match(/^Pinch learning:[^\n]*/m) || [''])[0], hand: (rep.match(/^Pinch, qNear:[^\n]*/m) || [''])[0] };
    s.select(); w.close(); await wait(300);
    P.forget(); if (was.on == null) localStorage.removeItem('vrPinchLearnOn'); else VRE.store.set('vrPinchLearnOn', was.on); if (was.hands == null) localStorage.removeItem('vrPinchHands'); else VRE.store.set('vrPinchHands', was.hands);
    return out; });
  ok('the pinch, measured and learnt: switched off it decides exactly as the old fixed rule did (400 sightings, lost ones too); switched on, a hand whose pinch only reached 0.34 is met after three near misses, a pinch that flickers three times widens the gap, and a hand that came into view closed must open first; what it learns is kept on the phone; the switch is in Tuning, and the report gives each hand\'s figures',
    pin.off.same === pin.off.of && pin.off.levels.on === 0.3 && pin.off.levels.off === 0.48 && pin.off.pinches > 5 && pin.plain.levels.on === 0.3 && pin.plain.kept &&
    pin.near.before === false && pin.near.near === 3 && pin.near.firm === 0.34 && pin.near.after === true && pin.near.levels.learnt && pin.near.levels.on > 0.34 && pin.near.levels.on <= 0.42 && Array.isArray(pin.near.saved) && pin.near.saved.length === 3 &&
    pin.flick.flickers === 3 && pin.flick.widened === 1 && pin.flick.after.learnt && pin.flick.after.on === 0.38 && pin.flick.after.off === 0.62 && /* (learnt: open 0.8, firm 0.2, so it closes at 0.40; widened once, 0.02 sooner) */
    pin.carried.learnFirst === false && pin.carried.learnThen === true && pin.carried.plain === true && pin.carried.counted === 1 &&
    pin.sw.l0 === 'Pinch learns: off' && pin.sw.l1 === 'Pinch learns: on' && pin.sw.kept === true && pin.sw.fits && /^Pinch learning: on/.test(pin.report.learning) && /learnt, closes below 0\.\d+/.test(pin.report.hand) && /3 near misses/.test(pin.report.hand), JSON.stringify(pin));
  // (2.84.0) Quick pinch: a closing pinch believed at once when seen closing fast; one closed sighting at normal speed is still refused; off, as before
  const qp = await pg.evaluate(() => {
    const pts = (r) => { const a = Array.from({ length: 21 }, () => ({ x: 0, y: 0, z: 0 })); a[9] = { x: 0, y: 1, z: 0 }; a[17] = { x: 1 / 1.35, y: 0, z: 0 }; a[4] = { x: 0.5, y: 0.5, z: 0 }; a[8] = { x: 0.5 + r, y: 0.5, z: 0 }; return a; };
    const run = (timed, seq) => { const p = VRE.pinchSense({ timed, learn: false }); return seq.map(([r, t]) => +p.feed(r == null ? null : pts(r), t)).join(''); };
    return {
      fastOn: run(true, [[0.9, 1000], [0.9, 1033], [0.1, 1066]]), fastOff: run(false, [[0.9, 1000], [0.9, 1033], [0.1, 1066]]),
      slowOn: run(true, [[0.9, 1000], [0.4, 1033], [0.33, 1066], [0.28, 1099], [0.27, 1120], [0.26, 1150]]),
      oneOn: run(true, [[0.9, 1000], [0.38, 1033], [0.32, 1066], [0.28, 1099], [0.6, 1132], [0.9, 1165]]),
      apartOn: run(true, [[0.9, 1000], [0.9, 1066], [0.15, 1132], [0.9, 1198], [0.9, 1264]]), apartOff: run(false, [[0.9, 1000], [0.9, 1066], [0.15, 1132], [0.9, 1198], [0.9, 1264]]),
      held: run(true, [[0.9, 1000], [0.1, 1033], [0.1, 1066], [0.9, 1099], [0.1, 1132], [0.9, 1165], [0.9, 1198]]) };
  });
  ok('Quick pinch (2.84.0): on, fingers seen closing fast count at once, and a slow close takes two looks as before; one closed sighting at normal speed is still refused; a quick pinch seen once, as with the hands apart, is caught where the two-look rule misses it; letting go still takes two looks; off, as before',
    qp.fastOn === '001' && qp.fastOff === '000' && qp.slowOn === '000011' && qp.oneOn === '000000' && qp.apartOn === '00110' && qp.apartOff === '00000' && qp.held === '0111110', JSON.stringify(qp));
  // (2.85.0, v1 1.24.0) the thumb's side as a fourth clue to left and right, only when asked for
  const th = await pg.evaluate(() => {
    const hand = (u) => { const a = Array.from({ length: 21 }, () => ({ x: u, y: 0.6, z: 0 })); a[0] = { x: u, y: 0.8, z: 0 }; a[9] = { x: u, y: 0.6, z: 0 }; a[5] = { x: u - 0.05, y: 0.6, z: 0 }; a[17] = { x: u + 0.08, y: 0.62, z: 0 }; return a; }; /* (a right hand seen from the back, pointed straight ahead: no lean) */
    const who = (opts) => { const T = VRE.handTracks(opts); T.feed([hand(0.3)], 1000, []); return T.R.ok ? 'R' : T.L.ok ? 'L' : '-'; };
    const plain = VRE.handTracks({ learn: true }), withT = VRE.handTracks({ learn: true, thumb: true });
    return { without: who({}), withThumb: who({ thumb: true }), mirrored: who({ thumb: true, mirrored: true }), plainKeys: Object.keys(plain.learned()).join() + '|' + Object.keys(plain.grade().clues).join(), thumbKeys: Object.keys(withT.learned()).join() + '|' + Object.keys(withT.grade().clues).join() };
  });
  ok('the thumb\'s side as a clue (v1 1.24.0): a right hand pointed straight ahead, held on the left of the picture, is known as the right with the thumb clue, where without it its place calls it the left; in a mirrored picture the clue turns too; without the option the tracks learn and report exactly the keys they did',
    th.without === 'L' && th.withThumb === 'R' && th.mirrored === 'L' && th.plainKeys === 'miss,right,seen,turn,n|lean,label,side' && th.thumbKeys === 'miss,right,seen,turn,n,thumbTurn|lean,label,side,thumb', JSON.stringify(th));
  // the speck finder (v2 part 40): a dark dot moving across a bright sky is found from the second look; a still one and a plain sky are not
  const spk = await pg.evaluate(() => {
    const S = VRE.speck({ w: 160 });
    const mk = (dx, dy, dot) => { const c = document.createElement('canvas'); c.width = 160; c.height = 120; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 120); gr.addColorStop(0, '#dff0ff'); gr.addColorStop(1, '#a8d0f0'); g.fillStyle = gr; g.fillRect(0, 0, 160, 120); if (dot) { g.fillStyle = '#202020'; g.fillRect(dx, dy, 3, 3); } return c; };
    const run = (pos) => { const s = VRE.speck({ w: 160 }); return pos.map((p, i) => { const r = s.look(mk(p ? p[0] : 0, p ? p[1] : 0, !!p), 1000 + i * 250); return r.map((a) => ({ name: a.name, cx: a.cx, cy: a.cy })); }); };
    const moving = run([0, 1, 2, 3, 4, 5].map((i) => [40 + i * 2, 30])), still = run([0, 1, 2, 3, 4, 5].map(() => [60, 30])), plain = run([null, null, null, null]);
    const near = (L, i) => L.length > 0 && L.some((a) => a.name === 'drone?' && Math.abs(a.cx - (40 + i * 2 + 1.5) / 160) < 0.03 && Math.abs(a.cy - (30 + 1.5) / 120) < 0.03);
    return { moving, first: moving[0].length, seen: moving.slice(1).map((L, i) => near(L, i + 1)), stillFound: still.reduce((n, L) => n + L.length, 0), plainFound: plain.reduce((n, L) => n + L.length, 0) };
  });
  ok('the speck finder: a dark 3 by 3 dot moving 2 pixels a look across a bright sky is found from the second look with its box centre within 0.03 of the dot, and nothing on the first look; a still dark dot is not found; a plain sky gives nothing',
    spk.first === 0 && spk.seen.length === 5 && spk.seen.every(Boolean) && spk.stillFound === 0 && spk.plainFound === 0, JSON.stringify(spk));
  // (2.96.0) the two faults the drone simulator found (the bird-tracking repository): a speck followed with the head stays still in the
  // picture and was let go; and on a clear deep blue sky, darker than 110 of 255 high up, nothing was ever found
  const spk2 = await pg.evaluate(() => {
    const mk = (x, y, top, bottom) => { const c = document.createElement('canvas'); c.width = 160; c.height = 120; const g = c.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 120); gr.addColorStop(0, top); gr.addColorStop(1, bottom); g.fillStyle = gr; g.fillRect(0, 0, 160, 120); if (x != null) { g.fillStyle = '#202020'; g.fillRect(x, y, 3, 3); } return c; };
    const still = (near) => { const s = VRE.speck({ w: 160 }); let n = 0; for (let i = 0; i < 6; i++) n += s.look(mk(60, 30, '#dff0ff', '#a8d0f0'), 1000 + i * 250, near).length; return n; };
    const deep = () => { const s = VRE.speck({ w: 160 }); const r = []; for (let i = 0; i < 6; i++) r.push(s.look(mk(40 + i * 2, 20, '#1f4f9a', '#4f7fc0'), 1000 + i * 250).length); return r; };
    return { followed: still({ cx: 61.5 / 160, cy: 31.5 / 120 }), elsewhere: still({ cx: 120 / 160, cy: 80 / 120 }), deep: deep(), deepPlain: (() => { const s = VRE.speck({ w: 160 }); let n = 0; for (let i = 0; i < 4; i++) n += s.look(mk(null, null, '#1f4f9a', '#4f7fc0'), 1000 + i * 250).length; return n; })() };
  });
  ok('the speck finder (2.96.0): a still dark dot where the tracker says the followed speck should be is given in at least 5 of 6 looks, and not when the tracker points elsewhere; on a deep blue sky (73 of 255 at the top) a moving dot is found from the second look, and the plain deep sky gives nothing',
    spk2.followed >= 5 && spk2.elsewhere === 0 && spk2.deep[0] === 0 && spk2.deep.slice(1).every((n) => n >= 1) && spk2.deepPlain === 0, JSON.stringify(spk2));
  // the camera's zoom (v2 part 39): eases toward the goal, asks the camera at most four times a second, and says what it offers
  const zm = await pg.evaluate(async () => {
    let calls = 0; const stamps = [];
    const track = { label: 'stand-in', getCapabilities: () => ({ zoom: { min: 1, max: 15, step: 0.1 } }), getSettings: () => ({ zoom: 1, width: 640, height: 480 }), applyConstraints: (c) => { calls++; stamps.push(t); track.z = c.advanced[0].zoom; return Promise.resolve(); } };
    let t = 0; const Z = VRE.camZoom(track); Z.probe(); const line = Z.line(); let at1s = null, max = 0;
    for (let k = 0; k < 125; k++) { t = k * 16; Z.set(3, t); await Promise.resolve(); await Promise.resolve(); if (t >= 1000 && at1s == null) at1s = Z.factor(); max = Math.max(max, Z.factor()); }
    let worst = 0; for (let i = 0; i < stamps.length; i++) { let n = 0; for (let j = i; j < stamps.length && stamps[j] < stamps[i] + 1000; j++) n++; worst = Math.max(worst, n); }
    return { line, at1s, max, calls, worst, refused: Z.refused };
  });
  ok('the camera zoom: asked to go from 1 to 3 in steps of 16 milliseconds it eases (between 2 and 3 after one second, never above 3), never asks the camera more than 4 times in any second, and its line names "1 to 15" and "focus: not offered"',
    zm.at1s > 2 && zm.at1s <= 3 && zm.max <= 3 + 1e-9 && zm.calls > 0 && zm.worst <= 4 && zm.refused === 0 && zm.line.includes('1 to 15') && zm.line.includes('focus: not offered'), JSON.stringify(zm));
  // the home: Follow: drones is kept; a stand-in sky gives a target, and no close-up window opens (2.99.5: the close-up is gone)
  const dr = await pg.evaluate(async () => {
    const K = window.__home, wait = (ms) => new Promise((r) => setTimeout(r, ms)), B = K.BIRDS, out = {};
    let tick = 0; const savedLook = B.s.look, savedZoomGet = K.ZOOM.get, savedZ = K.ZOOM.z, was = VRE.store.get('vrBirdFollow', null), across0 = K.pass.view.across;
    try {
      const track = { label: 'stand-in', getCapabilities: () => ({ zoom: { min: 1, max: 5, step: 0.1 } }), getSettings: () => ({ zoom: 1, width: 640, height: 480 }), applyConstraints: () => Promise.resolve() };
      K.ZOOM.z = null; K.ZOOM.get = function () { if (!this.z) { this.z = VRE.camZoom(track); this.z.probe(); } return this.z; };
      VRE.store.set('vrBirdFollow', 'birds'); K.APPS.birds(); await wait(300);
      const w = K.wins.get('birds'), spot = w.spec.spots.find((s) => s.id === 'any'); out.start = B.b.follow;
      for (let i = 0; i < 4 && B.b.follow !== 'drones'; i++) spot.select();
      out.follow = B.b.follow; out.label = spot.label(); out.stored = VRE.store.get('vrBirdFollow', null);
      // (2.97.0: BirdTrack follows drones, from pictures: it is given a stand-in sky, a dark dot moving across a bright picture)
      const cv = document.createElement('canvas'); cv.width = 640; cv.height = 360; const cg = cv.getContext('2d'); let x = 200;
      const paint = () => { cg.fillStyle = '#cfe3f5'; cg.fillRect(0, 0, 640, 360); cg.fillStyle = '#1d2630'; cg.fillRect(Math.round(x), 120, 4, 4); x += 1.5; };
      paint(); B.b.sky.source = cv; tick = setInterval(paint, 50); out.sky = !!B.b.sky;
      for (let i = 0; i < 20 && !B.b.target; i++) await wait(200); await wait(600);
      out.target = B.b.target && B.b.target.name; out.zoomWin = !!K.wins.get('birdzoom'); out.report = B.b.sky.report(); out.worker = !!(B.b.sky.bt && B.b.sky.bt.inWorker); clearInterval(tick); B.b.sky.source = null;
      // (2.99.6) the Resolution spot: shown with Follow: drones; it steps Auto, 320, 640, 960, 1280, and the tracker looks at that width (never wider than the picture: here 640)
      const rs = w.spec.spots.find((x) => x.id === 'res'), seq = []; for (let i = 0; i < 6; i++) { rs.select(); await wait(700); seq.push(rs.label() + '=' + B.b.sky.width); }
      out.res = { shown: !rs.hide(), seq: seq.join('|'), kept: VRE.store.get('vrSkyRes', -1) };
      out.wins = K.wins.list.map((x) => x.id).join(','); w.close(); for (let i = 0; i < 20 && K.pass.view.across !== across0; i++) await wait(250); out.afterClose = !!K.wins.get('birds'); K.report(); out.repLine = (document.getElementById('report').textContent.split(String.fromCharCode(10)).find((l) => l.startsWith('Bird tracker:')) || ''); out.across = [across0, K.pass.view.across];
    } finally {
      clearInterval(tick); if (B.b && B.b.sky) B.b.sky.source = null; B.s.look = savedLook; K.ZOOM.get = savedZoomGet; K.ZOOM.z = savedZ; try { VRE.store.set('vrBirdFollow', was == null ? 'birds' : was); } catch (e) {}
      const bw = K.wins.get('birds'); if (bw) bw.close();
    }
    return out;
  });
  ok('the Bird tracker: its follow spot reaches "Follow: drones" and keeps it in vrBirdFollow; with a dark dot moving across a stand-in sky (followed by BirdTrack, 2.97.0, in a background thread since 2.99.4), the tracker gets a target named drone? and no close-up window opens (2.99.5); its Resolution spot steps Auto, 320, 640, 960, 1280, 1920 and the tracker looks at that width, never wider than the camera picture (1920 gives 1280 here), kept (2.99.6, 2.99.8); closing the tracker closes it and the report still says what the sky tracker did and where it looked (2.99.10) and the view is as wide as before',
    dr.res && dr.res.shown && dr.res.seq === 'Resolution: 320=320|Resolution: 640=640|Resolution: 960=960|Resolution: 1280=1280|Resolution: 1920=1280|Resolution: Auto (640)=640' /* (the stand-in camera here is 1280 wide) */ && dr.res.kept === 0 && / sky tracker BirdTrack .* across on the /.test(dr.repLine) && dr.worker === true /* (2.99.4: looked for in a background thread) */ && dr.follow === 'drones' && dr.label === 'Follow: drones' && dr.stored === 'drones' && dr.target === 'drone?' && dr.zoomWin === false && dr.wins === 'birds' && dr.afterClose === false && dr.across[0] === dr.across[1], JSON.stringify(dr));
  // (2.99.8) Settings > Camera picture: 720p and 1080p, asked of the open camera without opening it again, kept, and said in the report
  const hd = await pg.evaluate(async () => { const K = window.__home, wait = (ms) => new Promise((r) => setTimeout(r, ms)), was = VRE.store.get('vrHomeCam1080', false), out = {};
    try { const w = K.APPS.settings ? K.APPS.settings() : null; const set = (w || K.wins.get('settings')).spec.spots.find((x) => x.id === 'set22'); out.label0 = set.label();
      set.select(); await wait(2500); out.label1 = set.label(); out.size1 = K.sh.vid.videoWidth + 'x' + K.sh.vid.videoHeight; out.kept = VRE.store.get('vrHomeCam1080', null);
      set.select(); await wait(2500); out.size2 = K.sh.vid.videoWidth + 'x' + K.sh.vid.videoHeight; out.label2 = set.label(); const sw = K.wins.get('settings'); if (sw) sw.close();
    } finally { VRE.store.set('vrHomeCam1080', was); } return out; });
  ok('Settings, Camera picture (2.99.8): 720p, then 1080p (the camera gives 1920 by 1080 and it is kept), then 720p again (1280 by 720)', hd.label0 === 'Camera picture: 720p' && hd.label1 === 'Camera picture: 1080p' && hd.size1 === '1920x1080' && hd.kept === true && hd.size2 === '1280x720' && hd.label2 === 'Camera picture: 720p', JSON.stringify(hd));
  // (2.95.0) the self-test: a bot runs every scene, the 3D viewer, the wind tunnel, Paint and the drone finder, measures each, and puts everything back
  const st = await pg.evaluate(async () => {
    const K = window.__home, wait = (ms) => new Promise((r) => setTimeout(r, ms)); K.wins.list.slice().forEach((w) => w.close()); await wait(300);
    const scene0 = K.SCENE ? K.SCENE.now : null; K.SELF.fast = true; K.APPS.settings(); await wait(200); const setBtn = K.wins.get('settings').spec.spots.find((s) => s.id === 'set21'); const setLabel = setBtn ? (typeof setBtn.label === 'function' ? setBtn.label() : setBtn.label) : ''; setBtn.select(); await wait(300); const w0 = K.wins.get('selftest'), btn = w0 && w0.spec.spots.find((s) => s.id === 'self-run'), first = btn ? btn.label() : '';
    const res = await K.SELF.go(); await wait(300); const T = K.SELF.t, steps = K.SELF.steps().length;
    K.report(); const rep = document.getElementById('report').textContent, lines = (rep.match(/^ {2}[^\n]*pictures a second[^\n]*/gm) || []).length;
    const out = { setLabel, first, steps, done: res.length, fps: res.map((r) => r.fps), errs: res.filter((r) => r.err).map((r) => r.name + ': ' + r.err), names: res.map((r) => r.name).join('|'), drone: (res.find((r) => /drone/.test(r.name)) || {}).extra, flow: (res.find((r) => /wind/.test(r.name)) || {}).extra,
      wins: K.wins.list.map((w) => w.id).join(), paint: K.paint.on, sceneBack: K.SCENE ? K.SCENE.now === scene0 : true, head: (rep.match(/^Self-test \([^\n]*/m) || [''])[0], lines, again: K.wins.get('selftest') ? K.wins.get('selftest').spec.spots.find((s) => s.id === 'self-run').label() : '' };
    K.SELF.fast = false; K.wins.list.slice().forEach((w) => w.close()); K.home.show(true); return out; });
  ok('the self-test (2.95.0): its button in Settings opens a window with Run; the bot runs every scene, the 3D viewer, the wind tunnel, Paint and the drone finder on a made-up sky, each measured with no error; the drone finder finds the dot; afterwards nothing it opened is left open, the scene is put back, its window says Run again, and the report has a line for each step',
    st.setLabel === 'Self-test' && st.first === 'Run the self-test' && st.done === st.steps && st.steps >= 6 && st.fps.every((f) => f > 0) && st.errs.length === 0 && /drone/.test(st.names) && /found the dot in [1-9]/.test(st.drone || '') && /steps a picture/.test(st.flow || '') && st.wins === 'selftest' && st.paint === false && st.sceneBack && /^Self-test \(/.test(st.head) && st.lines >= st.steps && st.again === 'Run again', JSON.stringify(st));
  // the arm's effort (2.80.0): a hand held low scores under one held high, a hand held further out scores more, a still hand travels nowhere, time with no hand is counted, and the report has the line
  const eff = await pg.evaluate(() => {
    const hand = (x, y, s) => Array.from({ length: 21 }, (_, i) => ({ x: x + (i === 0 ? 0 : 0), y: i === 0 ? y + s : y, z: 0 })), o = { pitch: 0, across: 68, aspect: 0.75 };
    const run = (fn) => { const e = VRE.effort(); let t = 1000; for (let k = 0; k < 60; k++) e.feed(fn(k), (t += 50), o); return e.get(); };
    const low = run(() => [hand(0.5, 0.85, 0.2)]), high = run(() => [hand(0.5, 0.3, 0.2)]), far = run((k) => [hand(0.5, 0.85, k < 10 ? 0.2 : 0.1)]);
    const moving = run((k) => [hand(0.3 + k * 0.005, 0.6, 0.2)]), none = run((k) => (k < 30 ? [hand(0.5, 0.6, 0.2)] : [])), down = (() => { const e = VRE.effort(); let t = 0; for (let k = 0; k < 60; k++) e.feed([hand(0.5, 0.5, 0.2)], (t += 50), { pitch: -50 * Math.PI / 180, across: 68, aspect: 0.75 }); return e.get(); })();
    window.__home.report(); const rep = document.getElementById('report').textContent;
    return { low, high, far, moving, none, down, line: (rep.match(/^Arm effort:[^\n]*/m) || [''])[0] }; });
  ok('the arm\'s effort: a hand low in the picture scores under one at eye level; the same hand further out scores more; a still hand travels nowhere and a moving one does; time with no hand is counted but scores nothing; with the head looking down, a hand in the middle of the picture is low in the room; the report has the line',
    eff.low.score < eff.high.score - 15 && eff.down.score < 20 && /* (head level: the bottom of a 51-degree picture is only 18 degrees below the eye, a raised arm; looking down, the same hand is low) */ eff.far.score > eff.low.score && eff.low.travel === 0 && eff.moving.travel > 0 && eff.none.handSecs < eff.none.secs && eff.none.handSecs >= 1 && eff.down.score < eff.high.score && eff.down.highPct === 0 && eff.high.highPct === 100 && eff.low.score > 0 && /^Arm effort: /.test(eff.line), JSON.stringify(eff));
  // the workbench round the 3D viewer: a list of parts, the current model's measures, and those measures on the model
  const bench = await pg.evaluate(async () => {
    const K = window.__home, wait = (ms) => new Promise((r) => setTimeout(r, ms)), B = K.BENCH;
    window.__fake.on = false; K.wins.closeAll(); K.sh.head.test.look(0, 0); await wait(300); B.on = true; B.dims = true;
    K.APPS.models(); for (let k = 0; k < 40 && !(K.MODELS.v && K.MODELS.v.on && !K.MODELS.busy); k++) await wait(100); for (let k = 0; k < 30 && !(K.wins.get('parts') && K.wins.get('measures')); k++) await wait(100); await wait(300);
    const v = K.MODELS.v, W = (id) => K.wins.get(id), lab = (w, id) => { const s = w.spec.spots.find((x) => x.id === id); return typeof s.label === 'function' ? s.label() : s.label; }, sel = (w, id) => w.spec.spots.find((x) => x.id === id).select();
    const names = () => W('parts').spec.spots.map((s) => (typeof s.label === 'function' ? s.label() : s.label)).join('|'), fits = (w) => w.spec.spots.every((s) => s.y + s.h <= Math.round(w.spec.h * 1000) - 100 && s.x + s.w <= Math.round(w.spec.w * 1000));
    const out = { open: { wins: K.wins.list.map((w) => w.id).sort().join(), names: names(), fits: fits(W('parts')) && fits(W('measures')), left: W('parts').yaw < W('models').yaw, under: W('measures').pitch < -0.3, dimsBtn: lab(W('measures'), 'dims') } };
    v.pull(0); await wait(300); const d = B.d, pk = () => d.peek(), sz = v.size();
    const MW = W('models'), seen = () => MW.spec.spots.filter((s) => !(s.hide && s.hide(MW))).map((s) => s.id).join(), tab = (m) => { sel(MW, 'menu-' + m); return seen(); }; /* (2.78.0: the viewer's buttons are in menus; only the open menu's are there to be drawn or picked) */
    out.menus = { first: seen(), h: MW.spec.h, fits: fits(MW), parts: tab('parts'), measure: tab('measure'), mark: lab(MW, 'menu-measure') + '|' + lab(MW, 'menu-view'), flow: tab('flow'), systems: tab('systems'), dimsb: lab(MW, 'dimsb'), view: tab('view'),
      noOverlap: ['view', 'parts', 'measure', 'flow', 'systems'].every((m) => { tab(m); const s = MW.spec.spots.filter((x) => !(x.hide && x.hide(MW))); return s.every((a, i) => s.every((b, j) => i >= j || a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y)); }) }; tab('view');
    out.whole = { now: d.now, labels: pk().labels.map((l) => l.userData.words).join(), onModel: !!pk().group && pk().group.parent === v.inner, bars: pk().group ? pk().group.children.length : 0, agrees: d.now && Math.abs(d.now.size[0] - sz[0]) < 0.6 && Math.abs(d.now.size[1] - sz[1]) < 0.6 && Math.abs(d.now.size[2] - sz[2]) < 0.6 };
    sel(W('parts'), 'part-0'); await wait(300); const p0 = v.model.parts[0], ps = v.size();
    out.part = { sel: v.sel, dot: names().split('|')[1], all: names().split('|')[0], now: d.now && d.now.what, agrees: d.now && Math.abs(d.now.size[0] - ps[0]) < 0.6 && Math.abs(d.now.size[1] - ps[1]) < 0.6, name: p0.name };
    sel(W('parts'), 'part-0'); await wait(300); out.letGo = { sel: v.sel, now: d.now && d.now.what };
    sel(W('measures'), 'dims'); await wait(200); out.off = { btn: lab(W('measures'), 'dims'), group: !!pk().group, now: d.now, kept: VRE.store.get('vrHomeDims', null) }; sel(W('measures'), 'dims'); await wait(200); out.onAgain = { btn: lab(W('measures'), 'dims'), group: !!pk().group, kept: VRE.store.get('vrHomeDims', null) };
    const i = K.MODELS.list.findIndex((e) => e.id === 'stand'); await K.MODELS.show(i); await wait(900); out.other = { names: W('parts') ? names() : 'no list', what: d.now && d.now.what, labels: pk().labels.length };
    sel(W('models'), 'bench'); await wait(300); out.benchOff = { wins: K.wins.list.map((w) => w.id).sort().join(), btn: lab(W('models'), 'bench'), dimsStill: !!pk().group }; sel(W('models'), 'bench'); await wait(600); out.benchOn = K.wins.list.map((w) => w.id).sort().join();
    K.report(); out.report = (document.getElementById('report').textContent.match(/^Workbench:[^\n]*/m) || [''])[0];
    W('models').close(); await wait(500); d.update(); out.closed = { wins: K.wins.list.length, group: !!pk().group, tiles: K.home.shown }; await K.MODELS.show(0).catch(() => {}); return out; });
  ok('the workbench round the 3D viewer: the viewer\'s own buttons are in five menus (View, Parts, Measure, Flow, Systems) with only the open one\'s buttons there, none over another, in a window no taller than it was before the wind tunnel; the parts are listed in a window to the left of the model and the current model\'s measures are in a strip beneath it; the model\'s width, height and depth are drawn on it, each with its figure, and agree with the viewer\'s own; a part picked from the list is the part picked, is marked, and is what is then measured, and picked again is let go; Dimensions switches the lines off and on and is kept; another model, and the list and the lines are that model\'s; Bench puts the two windows away and brings them back; closing the viewer closes them all', bench.open.wins === 'measures,models,parts' && bench.menus.first === 'pull,mprev,mnext,menu-view,menu-parts,menu-measure,menu-flow,menu-systems,vfront,vtop,vside,vcorner,turn' && bench.menus.parts === 'pull,mprev,mnext,menu-view,menu-parts,menu-measure,menu-flow,menu-systems,prev,next,asm,exp' && bench.menus.measure === 'pull,mprev,mnext,menu-view,menu-parts,menu-measure,menu-flow,menu-systems,dimsb,life,bench' && bench.menus.flow === 'pull,mprev,mnext,menu-view,menu-parts,menu-measure,menu-flow,menu-systems,flow,fcut,fslide,fwind' && bench.menus.systems === 'pull,mprev,mnext,menu-view,menu-parts,menu-measure,menu-flow,menu-systems,slayer,sair' && bench.menus.view === bench.menus.first && bench.menus.mark === '\u25CF Measure|View' && bench.menus.dimsb === 'Dimensions: on' && bench.menus.h === 1.03 && bench.menus.fits && bench.menus.noOverlap && bench.open.names === '● All parts|Phone tray|iPhone 15 Pro|Main frame|Lens carriers|Face cushion|Strap clips|Rail add-ons' && bench.open.fits && bench.open.left && bench.open.under && bench.open.dimsBtn === 'Dimensions: on' && bench.whole.now && bench.whole.now.what === 'Modular headset' && bench.whole.labels === bench.whole.now.words.join() && /^\d+(\.\d)? mm,\d+(\.\d)? mm,\d+(\.\d)? mm$/.test(bench.whole.labels) && bench.whole.onModel && bench.whole.bars === 12 && bench.whole.agrees && bench.part.sel === 0 && bench.part.dot === '● Phone tray' && bench.part.all === 'All parts' && bench.part.now === bench.part.name && bench.part.agrees && bench.letGo.sel === -1 && bench.letGo.now === 'Modular headset' && bench.off.btn === 'Dimensions: off' && bench.off.group === false && bench.off.now === null && bench.off.kept === false && bench.onAgain.btn === 'Dimensions: on' && bench.onAgain.group === true && bench.onAgain.kept === true && /^● All parts\|Base\|Back rest\|Front lip\|Feet$/.test(bench.other.names) && bench.other.what === 'Phone stand' && bench.other.labels === 3 && bench.benchOff.wins === 'models' && bench.benchOff.btn === 'Bench: off' && bench.benchOff.dimsStill && bench.benchOn === 'measures,models,parts' && /^Workbench: on; parts picked from the list 2 times; dimensions on the model on, switched 2 times; measuring Phone stand: /.test(bench.report) && bench.closed.wins === 0 && bench.closed.group === false && bench.closed.tiles === true, JSON.stringify(bench));

  // a building's systems in the 3D viewer: the four kinds of heating and cooling, a layer at a time, with the air and water shown moving
  const site = await pg.evaluate(async () => {
    const K = window.__home, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.__fake.on = false; K.wins.closeAll(); K.sh.head.test.look(0, 0); await wait(300);
    K.APPS.models(); for (let k = 0; k < 40 && !(K.MODELS.v && K.MODELS.v.on && !K.MODELS.busy); k++) await wait(100); await wait(500);
    const v = K.MODELS.v, st = K.SITE.s, w = K.wins.get('models'), spot = (id) => w.spec.spots.find((x) => x.id === id), lab = (id) => { const s = spot(id); return typeof s.label === 'function' ? s.label() : s.label; };
    const out = { plain: { layer: lab('slayer'), air: lab('sair'), layers: st.layers().length }, sys: {} }; /* (the headset: a model with no layers and no air is as it was) */
    const shown = () => v.model.parts.filter((p) => v.groups[p.id].visible).map((p) => p.layer).filter((x, i, a) => a.indexOf(x) === i).join();
    for (const id of ['central-air', 'splits', 'heat-pump', 'boiler']) { const i = K.MODELS.list.findIndex((e) => e.id === 'example-hvac-' + id); if (i < 0) { out.sys[id] = 'not listed'; continue; } await K.MODELS.show(i); await wait(700);
      out.sys[id] = { title: v.model.title, err: K.MODELS.err, parts: v.model.parts.length, layers: st.layers().join(), paths: v.model.air.length, kinds: v.model.air.map((a) => a.kind).filter((x, k, a) => a.indexOf(x) === k).sort().join(), now: st.now, all: shown() === st.layers().join() }; }
    // the boiler, which is the one in front now: one layer at a time; a part picked keeps the layer; its documents are said; the water and air move
    spot('slayer').select(); await wait(200); const one = { label: lab('slayer'), shown: shown() }; spot('slayer').select(); spot('slayer').select(); spot('slayer').select(); await wait(200); const hw = { label: lab('slayer'), shown: shown() };
    v.pick(v.model.parts.findIndex((p) => p.id === 'baseboards')); await wait(200); const picked = { shown: shown(), part: v.part().name }; v.pick(-1);
    for (let k = 0; k < 8 && st.now; k++) spot('slayer').select(); await wait(200); const round = { label: lab('slayer'), all: shown() === st.layers().join() };
    v.pick(v.model.parts.findIndex((p) => p.id === 'boiler')); await wait(100); out.docs = st.docs(v.part()); v.pick(-1);
    spot('sair').select(); await wait(300); const P = () => v.inner.children.find((c) => c.isGroup && c.children.length === st.dots && c.children[0] && c.children[0].geometry.type === 'SphereGeometry'), g1 = P(), a = g1 ? g1.children[0].position.clone() : null; await wait(500);
    const air = { label: lab('sair'), on: st.airOn, dots: st.dots, moved: a ? +g1.children[0].position.distanceTo(a).toFixed(1) : 0 }; spot('sair').select(); await wait(200); air.off = { label: lab('sair'), dots: st.dots, there: !!P() };
    K.report(); out.report = (document.getElementById('report').textContent.match(/^Site:[^\n]*/m) || [''])[0];
    Object.assign(out, { one, hw, picked, round, air }); w.close(); await wait(400); return out; });
  ok('a building\'s heating and cooling in the 3D viewer: the four kinds are listed (central air; ductless splits; heat pump with emergency heat; boiler and heating coil), each with its parts in layers and its paths for air, water or refrigerant; Layer shows one layer by itself and goes round to all again, and a part picked does not undo it; a piece of equipment says what documents there are; Paths sets dots moving along them, and off takes them away; a model with neither is as it was', site.plain.layer === 'Layers: none' && site.plain.air === 'Paths: none' && site.plain.layers === 0 && ['central-air', 'splits', 'heat-pump', 'boiler'].every((k) => site.sys[k] && site.sys[k].err === '' && site.sys[k].parts >= 7 && site.sys[k].paths >= 7 && site.sys[k].now === '' && site.sys[k].all) && /emergency heat/.test(site.sys['heat-pump'].layers) && /hot water/.test(site.sys.boiler.layers) && /cool,hot/.test(site.sys.boiler.kinds) && /refrigerant/.test(site.sys.splits.kinds) && site.one.label === 'Layer: building' && site.one.shown === 'building' && site.hw.label === 'Layer: hot water' && site.hw.shown === 'hot water' && site.picked.shown === 'hot water' && site.picked.part === 'Baseboard heaters' && site.round.label === 'Layer: all' && site.round.all && site.docs === 'Installation (not found), Service (not found)' && site.air.label === 'Paths: moving' && site.air.on && site.air.dots >= 49 && site.air.moved > 20 && site.air.off.label === 'Paths: off' && site.air.off.dots === 0 && site.air.off.there === false && /^Site: layers changed \d+ times, air shown 1 times/.test(site.report), JSON.stringify(site));

  // the heating run worked out beforehand (2.84.0, VRE.sim): a model with none says so; on a detailed system Heat goes round its slices, Time plays, Air moves points, and they go with the model
  const sim = await pg.evaluate(async () => {
    const K = window.__home, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.__fake.on = false; K.wins.closeAll(); K.sh.head.test.look(0, 0); await wait(300);
    K.APPS.models(); for (let k = 0; k < 40 && !(K.MODELS.v && K.MODELS.v.on && !K.MODELS.busy); k++) await wait(100); await wait(500);
    const v = K.MODELS.v, sm = K.SIM.s, w = K.wins.get('models'), spot = (id) => w.spec.spots.find((x) => x.id === id), lab = (id) => { const s = spot(id); return typeof s.label === 'function' ? s.label() : s.label; };
    const seen = () => w.spec.spots.filter((s) => !(s.hide && s.hide(w))).map((s) => s.id).join(), row = () => ['mprev', 'mheat', 'mnext'].map((id) => Math.round(spot(id).x) + '+' + Math.round(spot(id).w)).join();
    const out = { none: { seen: seen(), row: row() } }; /* (the headset has no run: no Heating run, the Model buttons half the row each) */
    { const bad = VRE.viewer.read({ title: 'A run that is not there', sim: 'missing.json', parts: [{ id: 'a', shapes: [{ box: [100, 100, 100] }] }] }, location.href), at = v.place; v.close(); await v.open(bad, at); await wait(300); /* (a model naming data that cannot be fetched: says so, shows nothing, and the words go with the model) */
      const k = await sm.slice('floor'); out.bad = { kind: k, err: sm.err, drawn: !!(sm.plane && sm.plane.visible), line: '' }; }
    await K.MODELS.show(K.MODELS.list.findIndex((e) => e.id === 'hvac-detailed-central-air')); await wait(700); v.pull(1);
    out.bad.after = sm.err; out.has = { seen: seen(), row: row(), label: lab('mheat') }; spot('mheat').select(); await wait(200); out.has.open = { seen: seen().split(',').filter((id) => /^s/.test(id)).join(), label: lab('mheat') };
    spot('sheat').select(); for (let k = 0; k < 60 && !sm.data; k++) await wait(100); await wait(300);
    const colours = () => { const px = sm.plane ? sm.plane.material.map.image.data : [], c = new Set(); for (let q = 0; q < px.length; q += 4) if (px[q + 3]) c.add(px[q] + ',' + px[q + 1] + ',' + px[q + 2]); return c.size; }; /* (at the start the house is one temperature, so one colour; once it has run, many) */
    out.floor = { label: lab('sheat'), shown: !!(sm.plane && sm.plane.visible), inModel: !!(sm.group && sm.group.parent === v.inner), together: v.t === 0, colours: colours(), start: sm.running().join(), size: sm.plane ? sm.plane.material.map.image.width + 'x' + sm.plane.material.map.image.height : '' };
    { const a = (r, i) => sm.plane.material.map.image.data[(r * 45 + i) * 4 + 3]; out.floor.way = [a(5, 4), a(5, 40), a(29, 4)].join(); } /* (which way round: the furnace stands in the back left corner (x -3.6 m, z 2.4 m: column 4, row 5), so that pixel is clear; back right and front left are air) */
    spot('sheat').select(); await wait(200); out.head = { label: lab('sheat'), y: Math.round(sm.plane.position.y) };
    spot('sheat').select(); await wait(200); out.along = { label: lab('sheat'), size: sm.plane.material.map.image.width + 'x' + sm.plane.material.map.image.height };
    const f0 = sm.f; spot('stime').select(); await wait(1600); out.time = { label: lab('stime'), on: sm.playing, ahead: sm.f - f0, rooms: sm.rooms().length, colours: colours() };
    spot('stime').select(); await wait(400); const f1 = sm.f; await wait(600); out.paused = { label: lab('stime'), still: sm.f === f1 };
    spot('sflow').select(); await wait(300); const p0 = Array.from(sm.points.geometry.attributes.position.array.slice(0, 60)); await wait(800); const p1 = Array.from(sm.points.geometry.attributes.position.array.slice(0, 60));
    out.air = { label: lab('sflow'), on: sm.airOn, shown: sm.points.visible, n: sm.points.geometry.attributes.position.count, moved: p0.filter((x, i) => Math.abs(x - p1[i]) > 1).length };
    v.pull(1); await wait(200); out.apart = sm.plane.visible || sm.points.visible; v.pull(0); await wait(200); out.back = sm.plane.visible && sm.points.visible;
    K.report(); out.report = (document.getElementById('report').textContent.match(/^Simulation:[^\n]*/m) || [''])[0];
    spot('sheat').select(); spot('sflow').select(); await wait(200); out.off = { label: lab('sheat'), shown: sm.plane.visible, points: sm.points.visible };
    await K.MODELS.show(K.MODELS.list.findIndex((e) => e.id === 'example-hvac-central-air')); await wait(600); out.other = { seen: seen(), row: row(), drawn: !!(sm.group && sm.group.parent) };
    await K.MODELS.show(K.MODELS.list.findIndex((e) => e.id === 'hvac-detailed-heat-pump')); await wait(700); spot('mheat').select(); spot('stime').select(); for (let k = 0; k < 60 && !sm.data; k++) await wait(100); await wait(400);
    out.timeFirst = { kind: sm.kind, on: sm.playing, shown: !!(sm.plane && sm.plane.visible) }; /* (Time pressed first: the head-height slice goes up and the run plays) */
    w.close(); await wait(400); out.closed = !!(sm.group && sm.group.parent); return out; });
  ok('a heating run in the 3D viewer (2.84.0): a model with none has no Heating run and its Model buttons share the row as before; the detailed central air has Heating run between them, three across and none over another, and it opens a row of its own (Heat, Time, Air); a run that cannot be fetched says so, shows nothing, and its words go with the model; Heat puts the house together and shows the temperatures as a slice at the floor, then at head height (1.5 m), then along the rooms, drawn inside the model; the house starts at one temperature with the furnace on; Time plays the run, the slice taking on many colours, with each room, and pauses; Air sets points moving with the air; pulled apart they hide, put back they show; switched off they go; another model or closing the viewer takes them away; the slice is the right way round (the furnace\'s corner clear, its mirror images not); Time pressed first puts the head-height slice up and plays; the report has the line', !/mheat|sheat|stime|sflow/.test(sim.none.seen) && sim.none.row === '40+555,417+367,605+555' && /mheat/.test(sim.has.seen) && sim.has.row === '40+367,417+367,793+367' && sim.has.label === 'Heating run' && sim.has.open.seen === 'sheat,stime,sflow' && sim.has.open.label === '● Heating run' && sim.bad.kind === '' && /missing\.json could not be fetched/.test(sim.bad.err) && !sim.bad.drawn && sim.bad.after === '' && sim.floor.way === '0,255,255' && sim.timeFirst.kind === 'head' && sim.timeFirst.on && sim.timeFirst.shown && sim.floor.label === 'Heat: floor' && sim.floor.shown && sim.floor.inModel && sim.floor.together && sim.floor.colours === 1 && sim.floor.start === 'Furnace' && sim.floor.size === '45x35' && sim.head.label === 'Heat: head' && sim.head.y === 1500 && sim.along.label === 'Heat: along' && sim.along.size === '45x12' && sim.time.on && sim.time.ahead >= 3 && sim.time.rooms === 6 && sim.time.colours >= 8 && /^▶ \d+:\d\d$/.test(sim.paused.label) && sim.paused.still && sim.air.label === 'Air: moving' && sim.air.on && sim.air.shown && sim.air.n === 500 && sim.air.moved >= 20 && sim.apart === false && sim.back && sim.off.label === 'Heat: off' && !sim.off.shown && !sim.off.points && !/mheat|sheat|stime|sflow/.test(sim.other.seen) && sim.other.row === sim.none.row && !sim.other.drawn && !sim.closed && /^Simulation: heat slice changed 3 times, time played 2 times, air moving 1 times; on show: along and the air at \d+:\d\d; its share of a picture [\d.]+ ms/.test(sim.report), JSON.stringify(sim));

  // a game's own choices, on its card, made before it starts
  const opt = await pg.evaluate(async () => {
    const K = window.__home, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.__fake.on = false; K.wins.closeAll(); K.sh.head.test.look(0, 0); await wait(300);
    ['zombieVRRange', 'zombieVRBoth', 'zombieVRGuns', 'zombieVRHold', 'fruitVRBlade', 'skeetVRAim'].forEach((k) => { try { localStorage.removeItem(k); } catch (e) {} VRE.store.set(k, undefined); });
    const shut = async () => { const c = K.wins.get('card'); if (c) c.close(); await wait(300); }; /* (closed as its Not now closes it, so the tiles come back) */
    const card = async (re) => { await shut(); K.home.icons.find((i) => re.test(i.app.name)).target.on.select(); await wait(500); const w = K.wins.get('card'); return w; };
    const labels = (w) => w.spec.spots.map((s) => (typeof s.label === 'function' ? s.label() : s.label)).join('|'), fits = (w) => w.spec.spots.every((s) => s.y + s.h <= Math.round(w.spec.h * 1000) - 100 && s.x + s.w <= 1000);
    const out = {}; let w = await card(/Zombie/);
    out.zombie = { labels: labels(w), h: w.spec.h, fits: fits(w), open: w.spec.spots.find((s) => s.id === 'open').y };
    w.spec.spots.find((s) => s.id === 'opt-zombieVRRange').select(); w.spec.spots.find((s) => s.id === 'opt-zombieVRGuns').select(); await wait(100);
    out.picked = { labels: labels(w), range: VRE.store.get('zombieVRRange', null), guns: VRE.store.get('zombieVRGuns', null), game: !!K.sh.S.game };
    w = await card(/Zombie/); out.again = labels(w).split('|')[0]; /* (opened again: the card shows what was chosen) */
    w = await card(/Fruit/); const b = w.spec.spots.find((s) => s.id === 'opt-fruitVRBlade'); const seq = [b.label()]; for (let k = 0; k < 3; k++) { b.select(); seq.push(b.label() + '=' + VRE.store.get('fruitVRBlade', '')); } out.fruit = { seq: seq.join('|'), h: w.spec.h, fits: fits(w) };
    w = await card(/Skeet/); out.skeet = labels(w);
    w = await card(/Atlas/); out.plain = { labels: labels(w), h: w.spec.h }; /* (a game that lists no choices: its card is as it was) */
    VRE.store.set('zombieVRRange', false); VRE.store.set('zombieVRGuns', true); VRE.store.set('fruitVRBlade', 'hand'); await shut(); out.tiles = K.home.shown; return out; });
  ok('a game\'s own choices are on its card in the home, made before it starts: Zombie Siege\'s four (target range, both hands, hand as a gun, hold to fire) each show what is chosen and change when picked, kept under the name the game reads, without starting the game; Fruit Slicer\'s blade goes round its three; Skeet has its way of aiming; a game with no choices has the card it had; all inside the card', opt.zombie.labels === 'Target range: off|Both hands: off|Hand is a gun: on|Hold to fire: on|Forgiving shots: off|Aim from rest: off|Open|Not now' && opt.zombie.fits && opt.zombie.h > 0.56 && opt.picked.labels.indexOf('Target range: on|Both hands: off|Hand is a gun: off|Hold to fire: on') === 0 && opt.picked.range === true && opt.picked.guns === false && opt.picked.game === false && opt.again === 'Target range: on' && opt.fruit.seq === 'Blade: My hand|Blade: Both hands=hands2|Blade: My gaze=head|Blade: My hand=hand' && opt.fruit.fits && opt.skeet.indexOf('Aim: Finger gun|Open') === 0 && opt.plain.labels === 'Open|Not now' && opt.plain.h === 0.56 && opt.tiles === true, JSON.stringify(opt));

  // Try-out: what is new, one thing at a time, with an answer to each
  const tryo = await pg.evaluate(async () => {
    const K = window.__home, wait = (ms) => new Promise((r) => setTimeout(r, ms));
    window.__fake.on = false; K.wins.closeAll(); K.sh.head.test.look(0, 0); await wait(300); VRE.store.set('vrTryout', null);
    K.APPS.settings(); await wait(300); const sb = K.wins.get('settings').spec.spots.find((x) => x.id === 'set19'), out = { button: !!sb && (typeof sb.label === 'function' ? sb.label() : sb.label) }; sb.select(); await wait(300);
    for (let k = 0; k < 40 && !(K.TRYOUT.t && K.TRYOUT.t.list.length); k++) await wait(100);
    const T = K.TRYOUT.t, w = K.wins.get('tryout'), spot = (id) => w.spec.spots.find((x) => x.id === id), lab = (id) => { const s = spot(id); return typeof s.label === 'function' ? s.label() : s.label; };
    out.open = { win: !!w, n: T.list.length, first: T.now(), left: T.left, labels: ['try-keep', 'try-tune', 'try-remove', 'try-back', 'try-skip'].map(lab).join('|'), inside: w.spec.spots.every((x) => x.y + x.h <= Math.round(w.spec.h * 1000) - 100 && x.x + x.w <= Math.round(w.spec.w * 1000)) };
    const id1 = T.now().id; spot('try-keep').select(); await wait(100); const id2 = T.now().id; spot('try-tune').select(); await wait(100); const id3 = T.now().id; spot('try-skip').select(); await wait(100); const id4 = T.now().id; spot('try-remove').select(); await wait(100);
    spot('try-back').select(); await wait(100); const back = T.now();
    out.said = { moved: id1 !== id2 && id2 !== id3 && id3 !== id4, left: T.left, done: T.done, line: T.line(), kept: VRE.store.get('vrTryout', {}), backSaid: back.said, backLabel: lab('try-remove'), report: (K.report(), (document.getElementById('report').textContent.match(/^Try-out:[^\n]*/m) || [''])[0]) };
    out.ids = [id1, id2, id3, id4];
    const T2 = VRE.tryout(); T2.load(T.list.concat([{ id: 'gone-thing', thing: 'x' }]).slice(1)); out.again = { n: T2.list.length, done: T2.done, kept1: T2.said[id1] || '', kept2: T2.said[id2] }; /* (a fresh one starts from what was kept; the first thing, no longer listed, is let go) */
    VRE.store.set('vrTryout', null); K.wins.closeAll(); await wait(300); return out; });
  ok('Try-out (Settings > Try-out): the things waiting to be judged are fetched and shown one at a time, with how to turn each on and what to look for; Good, Needs work and Remove each record an answer and bring up the next unanswered thing; Skip passes one by; Back shows an answered one with its answer marked; the answers are kept on the phone and are one line of the report; an answer for a thing no longer listed is let go', tryo.button === 'Try-out' && tryo.open.win && tryo.open.n >= 5 && tryo.open.first.n === 1 && tryo.open.first.thing.length > 3 && tryo.open.left === tryo.open.n && tryo.open.labels === 'Good|Needs work|Remove|◀ Back|Skip ▶' && tryo.open.inside && tryo.said.moved && tryo.said.done === 3 && tryo.said.left === tryo.open.n - 3 && tryo.said.line.indexOf('answered 3 of ' + tryo.open.n + ' :: keep: ' + tryo.ids[0] + ' | tune: ' + tryo.ids[1] + ' | remove: ' + tryo.ids[3]) > 0 && tryo.said.kept.said[tryo.ids[0]] === 'keep' && tryo.said.backSaid === 'remove' && tryo.said.backLabel === '✓ Remove' && tryo.said.report === tryo.said.line && tryo.again.done === 2 && tryo.again.kept1 === '' && tryo.again.kept2 === 'tune', JSON.stringify(tryo));

  // the wheel: a third layout, rolled by looking
  const whl = await pg.evaluate(async () => {
    const K = window.__home, L = K.LAYOUT, H = K.home, W = L.wh, wait = (ms) => new Promise((r) => setTimeout(r, ms)), deg = 180 / Math.PI;
    window.__fake.on = false; await wait(300); K.wins.closeAll(); K.sh.head.test.look(0, 0); await wait(300);
    const snap = () => JSON.stringify(H.icons.map((i) => [+i.yaw.toFixed(4), +i.pitch.toFixed(4), i.holder.visible, i.holder.scale.x, !!i.target.off])), rows0 = snap();
    const rowOf = (id) => H.icons.filter((i) => H.groupOf(i.app) === id), state = () => ({ front: W.front, pos: +W.pos.toFixed(2), pick: W.ids.map((id) => rowOf(id).filter((i) => !i.target.off).length).join(), shown: W.ids.map((id) => rowOf(id).filter((i) => i.holder.visible).length).join(), size: Math.max(...H.icons.filter((i) => i.holder.visible).map((i) => +i.holder.scale.x.toFixed(2))), wide: +(Math.max(...H.icons.filter((i) => i.holder.visible).map((i) => Math.abs(i.yaw))) * deg).toFixed(0), gap: Math.min(...H.icons.filter((i) => i.holder.visible).map((i) => Math.abs(i.pitch) * deg)) > 5, cues: W.cues.map((c) => (c.m.visible ? c.label.replace(/[^A-Za-z]/g, '') : '-')).join(), heads: H.heads.map((h) => h.mesh.visible).join() });
    const out = { has: !!W, start: W.on }; L.wall = false; L.wheel = true; L.apply(); await wait(300);
    out.up = Object.assign({ on: W.on, locked: H.locked }, state());
    await wait(900); out.still = W.rolls; /* (looking level: it does not roll by itself) */
    K.sh.head.test.look(0, -(W.edge * deg + 4)); await wait(250); out.early = W.rolls; for (let k = 0; k < 60 && W.rolls === 0; k++) await wait(16); out.one = W.rolls; out.during = W.ids.map((id) => rowOf(id).filter((i) => !i.target.off).length).join(); /* (read at the instant it starts to roll: a fast machine finishes the roll within a few pictures) */ /* (looking at the row below: after about half a second, one row) */
    K.sh.head.test.look(0, 0); await wait(900); out.down = state(); out.rollsDown = W.rolls;
    K.sh.head.test.look(0, W.edge * deg + 4); await wait(1700); out.twoUp = W.rolls - out.rollsDown; K.sh.head.test.look(0, 0); await wait(900); out.up2 = state(); /* (held on the row above: one row, and then another) */
    K.APPS.settings(); await wait(400); const r0 = W.rolls; K.sh.head.test.look(0, W.edge * deg + 4); await wait(900); out.behindWindow = W.rolls - r0; K.wins.closeAll(); K.sh.head.test.look(0, 0); await wait(300);
    L.wheel = false; L.apply(); await wait(300); out.back = { same: snap() === rows0, on: W.on, locked: H.locked, heads: H.heads.every((h) => h.mesh.visible) };
    return out; });
  ok('the wheel: a third layout. One section of tiles has the view to itself, three across and a third larger than in the rows, under its heading, with nothing under straight ahead; the sections before and after are named above and below; looking level it stays still; resting the eyes on the name below for about half a second rolls that section up to the front (nothing can be picked while it rolls); held on the row above it rolls a row, then another, and comes round again; it does not roll behind an open window; Rows puts every tile back as it was', whl.has && whl.start === false && whl.up.on && whl.up.locked && whl.up.front === 'games' && whl.up.pick === '7,0,0' && whl.up.shown === '7,0,0' && whl.up.size === 1.3 && whl.up.wide < 34 /* CLAUDE-SAIL 2.73.0: seven games, four across (32 degrees); was six, three across (under 25) */ && whl.up.gap && whl.up.cues === 'Home,Tools' && whl.up.heads === 'true,false,false' && whl.still === 0 && whl.early === 0 && whl.one === 1 && whl.during === '0,0,0' && whl.down.front === 'tools' && whl.down.pick === '0,7,0' && whl.down.shown === '0,7,0' /* (2.88.0: seven tools, with the HVAC calculator) */ && whl.down.cues === 'Games,Home' && whl.down.pos === 1 && whl.twoUp === 2 && whl.up2.front === 'home' && whl.up2.pick === '0,0,5' && whl.up2.cues === 'Tools,Games' && whl.behindWindow === 0 && whl.back.same && whl.back.on === false && whl.back.locked === false && whl.back.heads, JSON.stringify(whl));

  // every tile that opens a window: it comes up, and goes away, with no error
  const each = await pg.evaluate(async () => {
    const K = window.__home, wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = [];
    window.__fake.on = false; await wait(300); K.sh.head.test.look(0, 0);
    for (const ic of K.home.icons.filter((i) => i.app.kind === 'window' && i.app.app !== 'recenter')) {
      let err = ''; try { ic.target.on.select(); } catch (e) { err = e.message; } await wait(450);
      const up = K.wins.list.length > 0 || K.paint.on || !!(window.__vid && window.__vid.VID.on) || !!(K.SCREEN && K.SCREEN.on); /* (the Second screen tile puts up a screen, not a window) */
      try { if (K.SCREEN) K.SCREEN.show(false); K.wins.closeAll(); K.paint.close(); if (window.__vid && window.__vid.VID.on && window.__vid.VID.close) window.__vid.VID.close(); K.dock.icons[0].target.on.select(); } catch (e) { err += ' closing: ' + e.message; } await wait(300);
      out.push([ic.app.name, up, K.wins.list.length === 0 && !K.paint.on && K.home.shown, err]);
    }
    return out;
  });
  ok('every window tile opens something and closes again, tiles back, no error: ' + each.map((e) => e[0]).join(', '), each.length >= 6 && each.every((e) => e[1] && e[2] && !e[3]), JSON.stringify(each.filter((e) => !(e[1] && e[2] && !e[3]))));
  const rec = await pg.evaluate(async () => { const K = window.__home; K.sh.head.test.look(50, 0); await new Promise((r) => setTimeout(r, 200)); K.home.icons.find((i) => i.app.app === 'recenter').target.on.select(); await new Promise((r) => setTimeout(r, 300)); return { tiles: K.home.shown, wins: K.wins.list.length }; });
  ok('Recenter leaves the tiles up and opens nothing', rec.tiles === true && rec.wins === 0, JSON.stringify(rec));

  // the things that switch: look, scene, layout, models
  const sw = await pg.evaluate(async () => {
    const K = window.__home, wait = (ms) => new Promise((r) => setTimeout(r, ms)), out = {};
    K.sh.head.test.look(0, 0);
    await VRE.type.ready; out.handLoaded = VRE.type.hand.loaded; const st0 = VRE.styleName; out.styles = []; out.badges = []; for (const n of VRE.styleNames) { VRE.setStyle(n); K.home.restyle(); await wait(120); out.styles.push(VRE.styleName); out.badges.push(n + ':' + K.home.icons.filter((i) => !i.mesh.material.map.image.badge).map((i) => i.app.name).join('+')); out.sketched = (out.sketched || []).concat(n + '=' + K.home.icons.filter((i) => i.mesh.material.map.image.sketch).length); if (n === 'notebook') { const im = K.home.icons[0].mesh.material.map.image, g = im.getContext('2d'), a = (px, py) => g.getImageData(px, py, 1, 1).data; out.notebook = { inked: K.home.icons.filter((i) => i.mesh.material.map.image.notebook).length, hole: a(46, Math.round(16 + 392 * 0.5))[3], rule: a(450, 16 + 44 + 30 * 7)[2] - a(450, 16 + 44 + 30 * 7)[0], layers: im.layers || '' }; } out.faces = (out.faces || []).concat(n + '=' + (/Patrick Hand/.test(K.home.icons[0].mesh.material.map.image.face || '') ? 'hand' : 'inter')); out.layered = (out.layered || []).concat(n + '=' + (K.home.icons[0].mesh.material.map.image.layers || '')); } VRE.setStyle(st0); K.home.restyle();
    // (2.54.0) the scene behind is drawn after anything solid and over it: with Paint open in each scene, nothing shown may be solid (the paint sheet was, and in every scene Paint seemed not to open)
    const shownIn = (o) => { for (let x = o; x; x = x.parent) if (!x.visible) return false; return true; };
    const solid = () => { let n = 0; K.sh.scene.traverse((m) => { if ((m.isMesh || m.isLine || m.isPoints) && m !== K.pass.sky && shownIn(m) && [].concat(m.material).some((x) => x && x.visible !== false && !x.transparent)) n++; }); return n; };
    const S = K.SCENE, first = S.now; out.scenes = []; out.solid = []; K.pass.set(1); for (let k = 0; k < S.names.length; k++) { S.next(); await wait(150); out.scenes.push(S.now + ':' + K.pass.sky.material.type); K.paint.open(); await wait(80); out.solid.push(S.now + ':' + (K.paint.on ? solid() : 'not open')); K.paint.close(); } out.sceneBack = S.now === first; VRE.store.set('vrHomeBackdrop', first);
    const L = K.LAYOUT, before = JSON.stringify(K.home.icons.map((i) => [i.yaw, i.pitch])); L.wall = true; L.apply(); await wait(300); out.wall = L.w.on; L.wall = false; L.apply(); await wait(300); out.rows = !L.w.on && JSON.stringify(K.home.icons.map((i) => [i.yaw, i.pitch])) === before;
    K.home.icons.find((i) => i.app.app === 'models').target.on.select(); await wait(400); const M = K.MODELS; await M.ready; out.models = [];
    for (let i = 0; i < M.list.length; i++) { await M.show(i); out.models.push([M.list[i].title, M.v.on, Object.keys(M.v.groups).length > 0, M.err]); }
    M.v.pull(1); M.v.step(1); out.part = !!M.v.part(); await M.show(0); VRE.store.set('vrHomeModel', 'headset'); K.wins.get('models').close(); await wait(300); out.modelGone = !M.v.on && K.home.shown;
    return out;
  });
  ok('every look can be put on and taken off: ' + sw.styles.join(', '), sw.styles.length >= 3 && new Set(sw.styles).size === sw.styles.length);
  ok('(2.62.0) in every look, every tile\'s sign is a badge in layers made from one of our own drawings (no emoji left over)', sw.badges.length === sw.styles.length && sw.badges.every((b) => /:$/.test(b)), sw.badges.join(' '));
  ok('(2.65.0) every look but Plain draws its tiles\' ground in layers (Glass all seven), and Plain none', sw.layered.every((t) => (t.startsWith('plain=') ? t === 'plain=' : t.length > t.indexOf('=') + 1)) && ['wash', 'contact', 'grain', 'glow', 'vignette', 'lip', 'spec'].every((k) => (sw.layered.find((t) => t.startsWith('glass=')) || '').slice(6).split(',').includes(k)), sw.layered.join(' '));
  // (2.66.0) the Water style: a vial of live water on every tile, only in that style; a turn of the head sloshes it and it settles
  const wa = await pg.evaluate(async () => {
    const K = window.__home, wait = (ms) => new Promise((r) => setTimeout(r, ms)), st0 = VRE.styleName, live = () => K.home.icons.filter((i) => i.mesh.children.some((c) => c.userData.water && c.visible)).length, out = {};
    VRE.setStyle('glass'); K.home.restyle(); await wait(200); out.glass = live();
    VRE.setStyle('water'); K.home.restyle(); await wait(300); out.water = live(); out.vials = K.home.icons.filter((i) => i.mesh.material.map.image.vial).length; out.still = Math.abs(K.WATER.tilt);
    let peak = 0; for (let a = 0; a <= 30; a += 3) { K.sh.head.test.look(a, 0); await wait(16); peak = Math.max(peak, Math.abs(K.WATER.tilt)); } for (let k = 0; k < 20; k++) { await wait(16); peak = Math.max(peak, Math.abs(K.WATER.tilt)); } out.slosh = peak; /* (4 Dec 2026: the largest tilt during the turn and the 0.3 s after, not one instant: on GitHub's slower machine the one reading caught the slosh already settling, 0.020; the threshold had been lowered once for this, 0.05 to 0.02) */
    await wait(3500); out.settled = Math.abs(K.WATER.tilt); K.sh.head.test.look(0, 0);
    /* (2.67.0) opening a tile bursts its water into the space the window opens into, then it drains and is gone; the game's card wears the badge */
    const b0 = K.WATER.bursts || 0; K.home.icons.find((i) => i.app.app === 'settings').target.on.select(); await wait(120);
    const fl = K.sh.scene.children.find((c) => c.userData && c.userData.flood), sw2 = K.wins.get('settings');
    out.burst = { n: (K.WATER.bursts || 0) - b0, on: K.WATER.bursting, fits: !!(fl && sw2 && Math.abs(fl.scale.x - sw2.w * sw2.g.scale.x * 1.04) < 1e-3) };
    await wait(1200); out.burst.gone = !K.WATER.bursting && !K.sh.scene.children.some((c) => c.userData && c.userData.flood); out.burst.win = !!K.wins.get('settings'); K.wins.get('settings').close(); await wait(400);
    const game = K.home.icons.find((i) => i.app.kind === 'page'); game.target.on.select(); await wait(300); const card = K.wins.get('card'); out.burst.card = card ? card.c.badge || '' : 'no card'; if (card) card.close(); await wait(300);
    VRE.setStyle(st0); K.home.restyle(); await wait(200); out.after = live(); return out;
  });
  ok('(2.66.0) Water: every tile is a vial of live water, in that style only; a turn of the head sloshes it and it settles again', wa.glass === 0 && wa.water === apps.length && wa.vials === apps.length && wa.still < 0.02 && wa.slosh > 0.02 /* (0.05 until 1 Dec 2026: GitHub's slower machine read 0.048 and 0.040, against 0.0001 settled; the water sloshes there, the line was a hair high) */ && wa.settled < 0.02 && wa.after === 0, JSON.stringify(wa));
  ok('(2.67.0) in Water, opening a tile bursts its water to fill the window that opens, then it drains and is gone, the window left open; a game\'s card wears its badge', wa.burst.n === 1 && wa.burst.on && wa.burst.fits && wa.burst.gone && wa.burst.win && !!wa.burst.card && wa.burst.card !== 'no card', JSON.stringify(wa.burst));
  ok('(2.70.0) Notebook, from the owner\'s drawings: every tile is a ruled page with holes punched through (the room shows), its sign drawn by the hand-drawing pen', sw.notebook && sw.notebook.inked === apps.length && sw.notebook.hole < 20 && sw.notebook.rule > 0 && sw.notebook.layers.includes('ruled') && sw.notebook.layers.includes('holes'), JSON.stringify(sw.notebook));
  ok('(2.68.0) Paper\'s words are hand-printed (the face is loaded and its tiles\' names are in it); every other look keeps Inter', sw.handLoaded === true && sw.faces.every((f) => (/^(paper|notebook)=/.test(f) ? f.endsWith('=hand') : f.endsWith('=inter'))), sw.handLoaded + ' ' + sw.faces.join(' '));
  ok('(2.63.0) on Paper every tile\'s badge is drawn by hand, and in no other look', sw.sketched.every((t) => (t.startsWith('paper=') ? +t.split('=')[1] === apps.length : t.endsWith('=0'))), sw.sketched.join(' '));
  const ink = await pg.evaluate(async () => { const K = window.__home, S = K.SCENE, wait = (ms) => new Promise((r) => setTimeout(r, ms)), was = S.now, dial = K.pass.value; S.now = 'notebook'; S.apply(); K.pass.set(0.9); await wait(250); const m = K.pass.sky.material, out = { name: S.now, label: S.label(), type: m.type, w: m.uniforms && m.uniforms.uInk ? m.uniforms.uInk.value.image.width : 0, fade: m.uniforms ? m.uniforms.uOpacity.value : -1, op: m.opacity, vis: K.pass.sky.visible, live: K.pass.state.live, ticks: S.ticks }; S.now = was; S.apply(); K.pass.set(dial); return out; });
  const mv = await pg.evaluate(async () => { const K = window.__home, S = K.SCENE, wait = (ms) => new Promise((r) => setTimeout(r, ms)), was = S.now, dial = K.pass.value; S.now = 'notebook'; S.apply(); K.pass.set(1); await wait(300); const A = VRE.inkWorld.actors, at = () => [A.boat.position.clone(), A.boat.rotation.z, A.gulls.map((q) => q.m.position.clone())]; const a = at(); const tilts = [a[1]]; for (let k = 0; k < 15; k++) { await wait(100); tilts.push(A.boat.rotation.z); } const b = at(); /* (the tilt through the 1.5 s, not at its two ends: two moments either side of a swing's top tilt alike, and it read as still; 2 Dec 2026) */
    const out = { shown: A.g.visible, onSky: A.g.parent === K.pass.sky, boatMoved: +a[0].distanceTo(b[0]).toFixed(3), rocked: +(Math.max(...tilts) - Math.min(...tilts)).toFixed(4), gullsMoved: a[2].filter((p, i) => p.distanceTo(b[2][i]) > 0.05).length, gulls: A.gulls.length }; S.now = 'sky'; S.apply(); out.hidden = !A.g.visible; S.now = was; S.apply(); K.pass.set(dial); return out; });
  ok('(2.72.0) in the Notebook scene the boat drifts and rocks and every gull flies; they are carried by the sky and go when another scene is chosen', mv.shown && mv.onSky && mv.boatMoved > 0.1 && mv.rocked > 0.001 && mv.gullsMoved === mv.gulls && mv.gulls === 8 && mv.hidden, JSON.stringify(mv));
  ok('(2.71.0) the Notebook scene, from the owner\'s drawing: a ruled page all round with the drawing in ink about the horizon (4096 wide), faded over the room by the surroundings dial', ink.name === 'notebook' && ink.label === 'Scene: Notebook' && ink.type === 'ShaderMaterial' && ink.w === 4096 && ink.vis && ink.op > 0 && ink.op < 1 && Math.abs(ink.fade - ink.op) < 0.01, JSON.stringify(ink));
  ok('every scene can be chosen, round to the first again: ' + sw.scenes.join(', '), sw.scenes.length >= 4 && sw.sceneBack && /hangar:ShaderMaterial/.test(sw.scenes.join()), JSON.stringify(sw.scenes));
  ok('in every scene Paint opens and is seen: nothing shown is solid, so the scene behind is not drawn over it', sw.solid.length >= 4 && sw.solid.every((x) => /:0$/.test(x)), JSON.stringify(sw.solid));
  ok('the wall of panels goes up, and Rows puts every tile back where it was', sw.wall === true && sw.rows === true, sw.wall + ' ' + sw.rows);
  ok('the 3D viewer shows every model listed (' + sw.models.map((m) => m[0]).join(', ') + '), pulls apart, picks a part, and goes away when closed', sw.models.length >= 3 && sw.models.every((m) => m[1] && m[2] && !m[3]) && sw.part && sw.modelGone, JSON.stringify(sw));

  // a game's tile: the game is started inside the home
  await pg.evaluate(() => window.__home.home.icons.find((i) => /Skeet/.test(i.app.name)).target.on.select()); await pg.waitForTimeout(500);
  const card = await pg.evaluate(() => { const w = window.__home.wins.get('card'); if (!w) return 'no card'; const sp = w.spec.spots.find((x) => /^Open/.test(typeof x.label === 'function' ? x.label() : x.label || '')); if (!sp) return 'no Open'; sp.select(); return 'opened'; }); await pg.waitForTimeout(1200);
  ok('a game\'s tile shows its card, and Open asks for the game\'s page, saying it came from the home', card === 'opened' && pg.asked.some((u) => /Skeet-Game\/\?from=home/.test(u)), card + ' ' + pg.asked.join(' '));
  ok('no error on the page, start to finish', pg.errors.length === 0, pg.errors.join());
  await pg.context().close();

  // the same page as a flat picture (in the hand, not the viewer)
  const pf = await openAt('/home.html?stereo=0', false);
  ok('the home also starts as a flat picture, with no error', pf.errors.length === 0 && (await state(pf)).tiles === true, pf.errors.join());
  await pf.context().close();

  await browser.close(); server.close();
  const bad = results.filter((r) => !r.pass).length;
  console.log((results.length - bad) + ' of ' + results.length + ' quick checks passed, in ' + Math.round((Date.now() - t0) / 1000) + ' seconds.' + (bad ? '' : ' The full set runs on GitHub after the push: read its result there.'));
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
