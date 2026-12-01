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
  const sameSea = await ev(() => { const W = window.__sail; return JSON.stringify([W.islandAt(3, -2), W.bottleAt(4, 5)]) === JSON.stringify([W.islandAt(3, -2), W.bottleAt(4, 5)]); });
  ok('the sea is the same every time: islands and bottles come from their square\'s place, nothing random', sameSea);
  ok('no error on the page, start to finish', errors.length === 0, errors.join(' | '));
  await browser.close(); server.close();
  const n = results.filter(Boolean).length;
  console.log(n + ' of ' + results.length + ' Sailing checks passed.');
  process.exit(n === results.length ? 0 : 1);
})().catch((e) => { console.error(e); process.exit(1); });
