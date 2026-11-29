// @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal c3307b4fa40d461c72e2c87a5254cca0dbba0cbf
// CODELAB-SKY: the sky viewer in a real (headless) Chromium, from a copy of this repo served on localhost.
//   node apps/sky/test/render.cjs [--out <dir>]     needs playwright (1.48.0, as the repo's GitHub check uses)
// Proves: it starts with no console errors; stars are drawn (bright pixels counted in the screenshot); L, the hand's
// quick pinch and pinch-and-move do what they say; a single odd sighting does nothing; two eyes draw; and inside a
// stand-in home it says "running" (VRE.host.ready) and its Exit goes back (VRE.host.back). Not a phone: see README.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const NM = process.env.SKY_NODE_MODULES || '';
const req = (m) => { try { return require(m); } catch (e) { return require(path.join(NM, m)); } };
const { chromium } = req('playwright');
let PNG = null; try { PNG = req('pngjs').PNG; } catch (e) {}
const root = path.join(__dirname, '..', '..', '..');
const oi = process.argv.indexOf('--out'), out = oi > 0 ? path.resolve(process.argv[oi + 1]) : path.join(__dirname, 'output');
fs.mkdirSync(out, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.cjs': 'text/javascript', '.json': 'application/json', '.bin': 'application/octet-stream', '.md': 'text/plain' };
const server = http.createServer((q, r) => {
  const p = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (!p.startsWith(root) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { r.writeHead(404); return r.end('no'); }
  r.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(r);
});
let pass = 0, fail = 0;
const ok = (c, w) => { if (c) { pass++; console.log('  ok   ' + w); } else { fail++; console.log('  FAIL ' + w); } };
// count pixels that look like stars: bright and not the background
function bright(buf, x0, x1) {
  if (!PNG) return -1;
  const im = PNG.sync.read(buf); let n = 0;
  for (let y = 0; y < im.height; y++) for (let x = Math.floor(x0 * im.width); x < Math.floor(x1 * im.width); x++) { const i = (y * im.width + x) * 4; if (im.data[i] + im.data[i + 1] + im.data[i + 2] > 300) n++; }
  return n;
}
function blueish(buf) { if (!PNG) return -1; const im = PNG.sync.read(buf); let n = 0; for (let i = 0; i < im.data.length; i += 4) { const r = im.data[i], g = im.data[i + 1], b = im.data[i + 2]; if (b > 60 && b > r + 25 && b > g) n++; } return n; }
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-webgl', '--ignore-gpu-blocklist'] });
  const errors = [];
  const watch = (page, name) => { page.on('console', (m) => { if (m.type() === 'error') errors.push(name + ': ' + m.text()); }); page.on('pageerror', (e) => errors.push(name + ': ' + e.message)); };
  const WHEN = '2026-11-30T03:00:00Z'; // 10 pm, 29 Nov, New York time: Orion rising in the east-south-east
  const FIX = '?t=' + WHEN + '&lat=40.7128&lon=-74.0060'; // the page's own fixed moment and place (New York City)
  try {
    console.log('1. on its own page, one view (a desktop)');
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    watch(page, 'desktop');
    await page.goto(base + '/apps/sky/index.html' + FIX + '&stereo=0');
    await page.click('#go');
    await page.waitForFunction(() => window.__sky && window.__sky.S.on && window.__sky.S.frames > 5, null, { timeout: 20000 });
    const info = await page.evaluate(() => { const o = window.__sky.altaz(83.8, 1.0); return { stars: window.__sky.stars, labels: window.__sky.labels, orion: o, loc: window.__sky.S.loc, when: window.__sky.when, fixed: window.__sky.fixed }; });
    ok(info.stars === 9096, `${info.stars} stars loaded, ${info.labels} labels, sky over ${info.loc.name}`);
    ok(info.fixed === '2026-11-30T03:00:00.000Z' && info.when === info.fixed && info.loc.lat === 40.7128 && info.loc.lon === -74.006, `the address fixes the moment (${info.when}) and the place (${info.loc.lat}, ${info.loc.lon})`);
    await page.evaluate((o) => window.__sky.look(-o.az, Math.max(5, o.alt)), info.orion);
    await page.waitForTimeout(600);
    const shot1 = await page.screenshot({ path: path.join(out, 'sky-desktop-orion.png') });
    const b1 = bright(shot1, 0, 1);
    ok(b1 > 150, `stars drawn looking at Orion (alt ${info.orion.alt.toFixed(1)}, az ${info.orion.az.toFixed(1)}): ${b1} bright pixels -> sky-desktop-orion.png`);
    const lines1 = blueish(shot1);
    await page.keyboard.press('l'); await page.waitForTimeout(300);
    const linesOff = await page.evaluate(() => window.__sky.S.lines);
    const shot2 = await page.screenshot({ path: path.join(out, 'sky-desktop-orion-lines-off.png') });
    const lines2 = blueish(shot2);
    ok(linesOff === false && lines2 < lines1, `L hides the constellations (blue line/label pixels ${lines1} -> ${lines2})`);
    await page.keyboard.press('l');
    // Polaris, straight to the north, about 41 degrees up
    await page.evaluate(() => window.__sky.look(0, 40.7)); await page.waitForTimeout(400);
    const shot3 = await page.screenshot({ path: path.join(out, 'sky-desktop-north.png') });
    ok(bright(shot3, 0.45, 0.55) > 3, 'something bright in the middle looking north at 40.7 degrees up (Polaris) -> sky-desktop-north.png');
    // the hand: made-up points through the page's own pinch code
    const hand = await page.evaluate(() => {
      const mk = (gap, x) => { const p = Array.from({ length: 21 }, () => ({ x, y: 0.5, z: 0 })); p[0] = { x, y: 0.7, z: 0 }; p[9] = { x, y: 0.5, z: 0 }; p[4] = { x: x - gap / 2, y: 0.45, z: 0 }; p[8] = { x: x + gap / 2, y: 0.45, z: 0 }; return p; };
      const K = window.__sky, S = K.S, r = {}; let t = performance.now();
      const step = (gap, x) => { t += 33; K.pinchStep(t, gap == null ? null : mk(gap, x)); };
      const l0 = S.lines;
      step(0.12, 0.5); step(0.04, 0.5); step(0.12, 0.5); step(0.12, 0.5); r.oneOdd = S.lines === l0;           // one closed sighting: nothing
      step(0.04, 0.5); step(0.04, 0.5); step(0.04, 0.5); step(0.12, 0.5); step(0.12, 0.5); r.quick = S.lines !== l0; // a quick pinch: toggles
      const o0 = S.offset; step(0.04, 0.5); step(0.04, 0.5); for (let i = 1; i <= 10; i++) step(0.04, 0.5 + i * 0.025); r.during = S.scrubbing; r.hours = (S.offset - o0) / 3600000;
      step(0.12, 0.75); step(0.12, 0.75); r.after = !S.scrubbing; r.linesKept = S.lines !== l0;
      return r;
    });
    ok(hand.oneOdd, 'a single closed-hand sighting does nothing');
    ok(hand.quick, 'a quick pinch shows or hides the constellations');
    ok(hand.during && hand.hours > 3 && hand.hours < 6 && hand.after && hand.linesKept, `pinch and move a quarter of the picture right: time runs on ${hand.hours.toFixed(2)} h, and the constellations are left alone`);
    // main-thread cost of the per-picture sums and of one planet update
    const cost = await page.evaluate(() => { const A = window.Astronomy, t0 = performance.now(); for (let i = 0; i < 1000; i++) window.SKY.j2000ToRoom(new Date(), 40.7, -73.1); const t1 = performance.now(); const obs = new A.Observer(40.7, -73.1, 0), T = A.MakeTime(new Date()); for (let k = 0; k < 20; k++) for (const b of ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune']) { const e = A.Equator(b, T, obs, true, true); A.Horizon(T, obs, e.ra, e.dec, null); } return { matrixMs: (t1 - t0) / 1000, bodiesMs: (performance.now() - t1) / 20 }; });
    console.log(`     main thread (desktop CPU): sky matrix ${(cost.matrixMs * 1000).toFixed(1)} us a picture; Sun, Moon and planets ${cost.bodiesMs.toFixed(2)} ms once a second`);
    ok(cost.matrixMs < 0.1 && cost.bodiesMs < 5, 'the per-picture work is well under a millisecond on this machine');
    await page.evaluate(() => window.__sky.act.now()); // (the hand check above ran time on: back to the fixed moment)
    await page.waitForTimeout(400);
    const bodies = await page.evaluate(() => window.__sky.bodies());
    console.log('     at ' + WHEN + ' over New York City (alt/az): ' + bodies.map((b) => b.name + ' ' + b.alt.toFixed(2) + '/' + b.az.toFixed(2)).join(', '));
    ok(bodies.find((b) => b.name === 'Sun').alt < -18, 'the Sun is below the horizon at 10 pm');
    // every body against Astronomy Engine run here in node (the vendored copy, outside the page): the page's time, place and plumbing
    const vm = require('vm'), ctx = { Date }; vm.createContext(ctx);
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', 'vendor/astronomy-engine-2.1.19/astronomy.browser.min.js'), 'utf8'), ctx);
    const AE = ctx.Astronomy, T = AE.MakeTime(new Date(WHEN)), OB = new AE.Observer(40.7128, -74.006, 10);
    let worstB = 0;
    const table = bodies.map((b) => { const e = AE.Equator(b.name, T, OB, true, true), h = AE.Horizon(T, OB, e.ra, e.dec, null); const d = Math.max(Math.abs(h.altitude - b.alt), Math.abs((((h.azimuth - b.az) % 360) + 540) % 360 - 180) * Math.cos(b.alt * Math.PI / 180)); worstB = Math.max(worstB, d); return { body: b.name, alt: +b.alt.toFixed(3), az: +b.az.toFixed(3), nodeAlt: +h.altitude.toFixed(3), nodeAz: +h.azimuth.toFixed(3) }; });
    fs.writeFileSync(path.join(out, 'bodies-2026-11-30T0300Z-nyc.json'), JSON.stringify({ utc: WHEN, lat: 40.7128, lon: -74.006, refraction: 'none', table }, null, 2) + '\n');
    ok(worstB < 0.05, `the Sun, Moon and planets where Astronomy Engine puts them, run outside the page (worst ${worstB.toFixed(4)} deg) -> bodies-2026-11-30T0300Z-nyc.json`);
    // by day the stars dim but stay (a sky viewer used at noon must still show a sky)
    await page.evaluate(() => { window.__sky.at('2026-11-29T17:00:00Z'); window.__sky.look(-123, 34); });
    await page.waitForTimeout(1500);
    const day = await page.screenshot({ path: path.join(out, 'sky-desktop-noon.png') });
    const bd = bright(day, 0, 1);
    ok(bd > 50, `at noon stars are still drawn, dimmer: ${bd} bright pixels -> sky-desktop-noon.png`);
    await page.close();

    console.log('2. two eyes (stereo, lens fitting on)');
    const p2 = await browser.newPage({ viewport: { width: 844, height: 390 } });
    watch(p2, 'stereo');
    await p2.goto(base + '/apps/sky/index.html' + FIX + '&stereo=1');
    await p2.click('#go');
    await p2.waitForFunction(() => window.__sky && window.__sky.S.frames > 5, null, { timeout: 20000 });
    await p2.evaluate(() => { const o = window.__sky.altaz(83.8, 1.0); window.__sky.look(-o.az, Math.max(5, o.alt)); });
    await p2.waitForTimeout(600);
    const s2 = await p2.screenshot({ path: path.join(out, 'sky-stereo.png') });
    const L = bright(s2, 0, 0.5), Rr = bright(s2, 0.5, 1);
    ok(L > 30 && Rr > 30, `both eyes draw stars (left ${L}, right ${Rr} bright pixels) -> sky-stereo.png`);
    await p2.close();

    console.log('3. inside a stand-in home (VRE.host)');
    const p3 = await browser.newPage({ viewport: { width: 844, height: 390 } });
    watch(p3, 'hosted');
    await p3.goto(base + '/apps/sky/test/host-stub.html');
    await p3.waitForFunction(() => window.__home && window.__home.ready > 0, null, { timeout: 20000 });
    const fr = p3.frames().find((f) => f.url().includes('/apps/sky/index.html'));
    const st = await fr.evaluate(() => ({ setupHidden: document.getElementById('setup').hidden, on: window.__sky.S.on, hand: window.__sky.S.hand }));
    ok(st.setupHidden && st.on, 'started at once, with no setup page, and told the home it is running (VRE.host.ready)');
    await p3.waitForTimeout(500);
    await p3.screenshot({ path: path.join(out, 'sky-hosted.png') });
    await fr.click('#leave');
    await p3.waitForTimeout(200);
    ok(await p3.evaluate(() => window.__home.back === 1 && !document.querySelector('iframe')), 'Exit goes back to the home (VRE.host.back)');
    await p3.close();
  } catch (e) { fail++; console.log('  FAIL ' + (e && e.stack || e)); }
  ok(errors.length === 0, 'no console errors' + (errors.length ? ':\n       ' + errors.join('\n       ') : ''));
  await browser.close(); server.close();
  console.log(`\n${pass} passed, ${fail} failed; screenshots in ${out}`);
  process.exit(fail ? 1 : 0);
})();
