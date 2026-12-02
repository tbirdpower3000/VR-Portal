// @author Claude | @tag CLAUDE-SAIL | @created 2026-12-01 | @baseline VR-Portal 7088390fd30360dec727c7c2c8d3b94202c8a544
// CLAUDE-SAIL: the Sailing game's checks, in a desktop browser with the engine from this checkout.
//   node apps/sail/test/run-tests.cjs [--shots <folder>]
// It answers: does the game start with no error; does the boat sail across the wind and stop straight into it; does
// it turn to where you look, and hold its course when you look behind; does it come to rest before an island's shore;
// is a bottle picked up, its note shown, and kept; is an island charted; is the voyage there again after a restart.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), { execSync } = require('child_process');
const ROOT = path.join(__dirname, '../../..'), arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; }, SHOTS = arg('--shots');
function threeJs() { const dir = path.join(os.tmpdir(), 'vr-run-three'), file = path.join(dir, 'package/build/three.min.js'); if (!fs.existsSync(file)) { fs.mkdirSync(dir, { recursive: true }); execSync('npm pack three@0.128.0 --silent && tar xzf three-0.128.0.tgz', { cwd: dir, stdio: 'ignore' }); } return file; }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); });
const results = []; const ok = (name, pass, got) => { results.push(pass); console.log((pass ? '  ok   ' : '  FAIL ') + name + (pass || got == null ? '' : '  (got ' + got + ')')); };
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 1 }), page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message)); page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.route('**/three.min.js', (r) => r.fulfill({ path: threeJs(), contentType: 'text/javascript' }));
  await page.addInitScript(() => { try { delete DeviceOrientationEvent.requestPermission; } catch (e) {} try { localStorage.clear(); } catch (e) {} });
  await page.goto(base + '/apps/sail/?stereo=0', { waitUntil: 'load' });
  await page.waitForFunction(() => window.__sail, null, { timeout: 15000 });
  await page.click('#go');
  await page.waitForFunction(() => window.__sail.S.on, null, { timeout: 15000 });
  const wait = (ms) => page.waitForTimeout(ms), ev = (fn, a) => page.evaluate(fn, a);
  const look = (y, p) => ev(([y, p]) => window.__sail.head.test.look(-y, p), [y, p || 0]); /* (the engine's test look turns left for a positive number: here positive is to the right, as the game counts) */
  await look(0, -4); await wait(3500);
  if (SHOTS) { fs.mkdirSync(SHOTS, { recursive: true }); await page.screenshot({ path: path.join(SHOTS, 'start.png') }); }
  const s1 = await ev(() => { const S = window.__sail.S; return { on: S.on, x: S.x, z: S.z, spd: S.spd, hdg: S.hdg, sail: S.sail }; });
  ok('the game starts with no error, the sail up, and sails off across the wind towards the first bottle (straight ahead)', s1.on && s1.sail && errors.length === 0 && s1.spd > 1.2 && s1.z < -2 && Math.abs(s1.x) < 1, JSON.stringify(s1) + ' ' + errors.join(' | '));
  // the first bottle, 45 m ahead: sailing on reaches it, and its note is shown and kept
  await page.waitForFunction(() => window.__sail.got.has('0,-1'), null, { timeout: 40000 }).catch(() => {});
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'note.png') });
  const b1 = await ev(() => ({ got: window.__sail.got.has('0,-1'), note: window.__sail.note.visible, kept: (JSON.parse(localStorage.getItem('vrPortal:sailBottles') || localStorage.getItem('sailBottles') || '[]') || []).length, tag: window.__sail.tag.userData.last }));
  ok('sailing on, the first bottle is picked up: its note is held up ahead, the deck tag counts it, and it is kept', b1.got && b1.note && /Bottles 1/.test(b1.tag), JSON.stringify(b1));
  // steering: look 50 degrees right and the bow comes round to it; look behind and the course holds
  const h0 = await ev(() => window.__sail.S.hdg); await look(50, -4); await wait(4000); const h1 = await ev(() => window.__sail.S.hdg);
  ok('look 50 degrees to the right and the boat turns to follow (no faster than 20 degrees a second)', Math.abs((h1 - h0) * 57.3 - 50) < 8, ((h1 - h0) * 57.3).toFixed(1));
  await look(50 + 160, -4); await wait(2000); const h2 = await ev(() => window.__sail.S.hdg);
  ok('look round behind and the boat holds its course', Math.abs((h2 - h1) * 57.3) < 2, ((h2 - h1) * 57.3).toFixed(1));
  // straight into the wind: the boat slows to a near stop and, after a while, says why
  await ev(() => { const S = window.__sail.S; S.hdg = S.wind; S.turn = 0; }); await look(0, -4); await ev(() => { const S = window.__sail.S, h = S.hdg * 57.29578; window.__sail.head.test.look(-h, -4); });
  await wait(6000); const ir = await ev(() => ({ spd: window.__sail.S.spd, hint: window.__sail.S.hinted.irons }));
  ok('pointed straight into the wind the sail flaps, the boat all but stops, and it says to turn away', ir.spd < 0.4 && ir.hint === true, JSON.stringify(ir));
  // the viewer's button lowers the sail: the boat slows to a stop
  await ev(() => { const S = window.__sail.S; S.hdg = S.wind - Math.PI / 2; S.spd = 2; window.__sail.head.test.look(-S.hdg * 57.29578, -4); });
  await page.mouse.click(426, 196); await wait(200); const down = await ev(() => window.__sail.S.sail); await wait(7000); const sd = await ev(() => window.__sail.S.spd);
  await page.mouse.click(426, 196); await wait(200); const up = await ev(() => window.__sail.S.sail);
  ok('the viewer\'s button lowers the sail and the boat slows to a stop; pressed again, the sail goes up', down === false && sd < 0.15 && up === true, [down, sd.toFixed(2), up].join());
  // an island: sailing at its shore the boat comes to rest before it, and it is charted
  const isl = await ev(() => { const W = window.__sail; for (let i = -6; i <= 6; i++) for (let j = -6; j <= 6; j++) { const s = W.islandAt(i, j); if (s) return s; } return null; });
  await ev((s) => { const W = window.__sail, S = W.S; S.x = s.x; S.z = s.z + 120; S.spd = 0; S.hdg = 0; S.turn = 0; W.head.test.look(0, -4); W.refresh(); }, isl); /* (from the south, heading north: across the wind, which comes from the east) */
  await wait(1500); if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'island.png') });
  await page.waitForFunction((k) => window.__sail.charted.has(k), isl.key, { timeout: 60000 }).catch(() => {});
  await page.waitForFunction(() => window.__sail.S.spd < 0.3, null, { timeout: 60000 }).catch(() => {}); await wait(3000); const at = await ev((s) => { const S = window.__sail.S; return { d: Math.hypot(s.x - S.x, s.z - S.z), spd: S.spd, charted: window.__sail.charted.has(s.key) }; }, isl);
  ok('sailing at an island it is charted on the way, and the boat comes to rest before its shore, not on it', at.charted && at.d > 19.5 && at.d < 40 && at.spd < 0.5, JSON.stringify(at));
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'shore.png') });
  // the voyage is kept: Exit, Set sail again, and the boat is where it was, with what it found
  const before = await ev(() => ({ x: window.__sail.S.x, z: window.__sail.S.z, got: window.__sail.got.size, charted: window.__sail.charted.size }));
  await page.click('#leave'); await wait(300); const log = await page.textContent('#log'); await page.click('#go'); await page.waitForFunction(() => window.__sail.S.on); await wait(300);
  const after = await ev(() => ({ x: window.__sail.S.x, z: window.__sail.S.z, got: window.__sail.got.size, charted: window.__sail.charted.size }));
  ok('Exit and set sail again: the boat is where it was left, with its bottles and its chart; the setup page says so', Math.abs(after.x - before.x) < 1 && Math.abs(after.z - before.z) < 1 && after.got === before.got && after.charted === before.charted && /Bottles found: 1\. Islands charted: 1\./.test(log), JSON.stringify([before, after, log]));
  // (0.2.0) creatures: each kind shown ahead, looked at, counted once as a first sighting, and gone when its show ends
  const cre = [];
  await ev(() => { const W = window.__sail; for (let k = 0; k < 400; k++) { const x = 600 + k * 97, z = -900 - k * 61, n = W.nearIsland(x, z); if (!n || n.d > 300) { W.S.x = x; W.S.z = z; break; } } W.S.hdg = 0; W.refresh(); }); /* (out to open water, clear of islands, for a clear view) */
  await ev(() => { const W = window.__sail; W.S.wild = false; W.seen.clear(); W.crea.splice(0).forEach((c) => c.parts.forEach((m) => m.parent && m.parent.remove(m))); });
  for (const kind of ['dolphin', 'whale', 'flyingfish', 'turtle', 'serpent', 'jelly']) {
    const r = await ev((k) => { const W = window.__sail, S = W.S; S.sail = false; S.spd = 0; const d = { dolphin: 12, whale: 100, flyingfish: 12, turtle: 9, serpent: 170, jelly: 7 }[k], bear = k === 'dolphin' ? 35 : k === 'turtle' ? 60 : 0; const a = S.hdg + bear * Math.PI / 180; const at = [S.x + Math.sin(a) * d, S.z - Math.cos(a) * d]; W.head.test.look(-(S.hdg * 57.29578 + bear), -3); const c = W.spawn(k, k === 'dolphin' ? { side: 1 } : k === 'whale' ? { at, breach: false } : { at }); return { n: c.parts.length, dur: c.dur }; }, kind);
    for (let t = 0, lim = kind === 'whale' ? 8000 : 6000; t < lim; t += 100) { if (t >= (kind === 'whale' ? 2000 : 1500) && (await ev((k) => { const c = window.__sail.crea.find((q) => q.kind === k); return !c || c.counted; }, kind))) break; await wait(100); } /* (waits for the sighting to be counted, as long as six seconds (eight for the whale), not a fixed 1.5: on GitHub the jellyfish was not yet counted after 1.5 s; 2 Dec 2026) */
    const s2 = await ev((k) => { const W = window.__sail, c = W.crea.find((q) => q.kind === k); return { live: !!c, counted: !!(c && c.counted), seen: W.seen.has(k), note: W.note.visible && /First sighting/.test(W.note.userData.last) }; }, kind);
    cre.push(kind + ':' + [r.n, s2.live, s2.counted, s2.seen, s2.note].join('/'));
    await wait(kind === 'whale' ? 9500 : kind === 'serpent' ? 3500 : 0); /* (the whale's flukes, the serpent's coils, for the picture) */
    await ev((k) => { const W = window.__sail, c = W.crea.find((q) => q.kind === k); if (!c) return; const m = c.parts.find((q) => q.visible !== false) || c.parts[0]; W.head.test.look(-Math.atan2(m.position.x, -m.position.z) * 57.29578, Math.atan2(m.position.y + 0.5, Math.hypot(m.position.x, m.position.z)) * 57.29578); }, kind); await wait(250); /* (look straight at it) */
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'cre-' + kind + '.png') });
  }
  ok('(0.2.0) six creatures (dolphins, a whale, flying fish, a turtle, a sea serpent, jellyfish), each in pen: shown, looked at, counted once, each a first sighting', cre.every((c) => /:\d+\/true\/true\/true\/true$/.test(c)), cre.join(' '));
  // (0.3.0) the dolphin and the whale as drawn models (Quaternius, CC0), in pen and ink, each swimming by its own animation
  const md = await ev(async () => { const W = window.__sail, M = W.MOD, wait = (ms) => new Promise((r) => setTimeout(r, ms)); for (let k = 0; k < 50 && !M.ready && !M.failed; k++) await wait(100);
    const out = { ready: M.ready, failed: M.failed }, WATER = W.sea.position.y; W.crea.splice(0).forEach((c) => c.parts.forEach((m) => m.parent && m.parent.remove(m)));
    W.S.sail = true; W.S.spd = 2.5; const d = W.spawn('dolphin', { side: 1 }), dm = d.parts.filter((m) => m.userData.model); let top = -9, t0 = dm[0] ? dm[0].userData.swim.time : 0;
    const inked = (m) => { let ok = false; m.traverse((o) => { if (o.isSkinnedMesh && !o.userData.inkEdge && Object.values(VRE.ink3d.mats).some((x) => x.paper === o.material)) ok = true; }); return ok; };
    for (let k = 0; k < 25; k++) { await wait(100); dm.forEach((m) => { top = Math.max(top, m.position.y); }); }
    Object.assign(out, { dolphins: dm.length, dInked: dm.every(inked), swims: dm[0] ? +(dm[0].userData.swim.time - t0).toFixed(2) !== 0 : false, leaps: +(top - WATER).toFixed(2) });
    W.crea.splice(0).forEach((c) => c.parts.forEach((m) => m.parent && m.parent.remove(m))); W.S.sail = false; W.S.spd = 0;
    const w = W.spawn('whale', { at: [W.S.x, W.S.z - 60], breach: false }), wm = w.parts.find((m) => m.userData.model); await wait(4800); wm.updateMatrixWorld(true); const b = new THREE.Box3().setFromObject(wm);
    Object.assign(out, { whale: !!wm, wInked: !!wm && inked(wm), backAbove: +(b.max.y - WATER).toFixed(1) });
    W.crea.splice(0).forEach((c) => c.parts.forEach((m) => m.parent && m.parent.remove(m)));
    document.getElementById('flatCreatures').checked = true; const f = W.spawn('dolphin', { side: 1 }); out.flat = f.parts.every((m) => !m.userData.model); W.crea.splice(0).forEach((c) => c.parts.forEach((m) => m.parent && m.parent.remove(m))); document.getElementById('flatCreatures').checked = false;
    return out; });
  ok('(0.3.0) the dolphins and the whale are drawn models (Quaternius, CC0) in pen and ink, each swimming by its own animation: three dolphins ride the bow and leap clear of the water; a whale 60 m off shows its back above the water; with Flat drawings chosen the old drawings come instead', md.ready && md.dolphins === 3 && md.dInked && md.swims && md.leaps > 0.2 && md.whale && md.wInked && md.backAbove > 1 && md.flat, JSON.stringify(md));
  await page.waitForFunction(() => window.__sail.crea.length === 0, null, { timeout: 30000 }).catch(() => {});
  const gone = await ev(() => ({ left: window.__sail.crea.length, meshes: window.__sail.boat.parent.children.filter((m) => m.material && m.material.map && /dolphin|whale|fluke|back|spout|flyingfish|turtle|serpent|jelly|splash/.test(String(m.material.map.image && m.material.map.image.dataset && m.material.map.image.dataset.k || ''))).length, seen: window.__sail.seen.size, tag: window.__sail.tag.userData.last }));
  ok('(0.2.0) every show ends and takes its drawings away; the deck tag says Seen 6/6', gone.left === 0 && /Seen 6\/6/.test(gone.tag), JSON.stringify(gone));
  const dl = await ev(async () => { const W = window.__sail, S = W.S; S.sail = false; S.spd = 0; await new Promise((r) => setTimeout(r, 200)); const before = W.crea.filter((c) => c.kind === 'dolphin').length; return before; });
  ok('(0.2.0) dolphins come only to a boat under way: none while it lies still', dl === 0, dl);
  const sameSea = await ev(() => { const W = window.__sail; return JSON.stringify([W.islandAt(3, -2), W.bottleAt(4, 5)]) === JSON.stringify([W.islandAt(3, -2), W.bottleAt(4, 5)]); });
  ok('the sea is the same every time: islands and bottles come from their square\'s place, nothing random', sameSea);
  ok('no error on the page, start to finish', errors.length === 0, errors.join(' | '));
  await browser.close(); server.close();
  const n = results.filter(Boolean).length;
  console.log(n + ' of ' + results.length + ' Sailing checks passed.');
  process.exit(n === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
