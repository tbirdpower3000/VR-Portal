// @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal a38e2b4960e7c43786cd7cb8e8d39da56ca0bea0
// CODELAB-SKY: the sky viewer in a real (headless) Chromium, from a copy of this repo served on localhost.
//   node apps/sky/test/render.cjs [--out <dir>]     needs playwright (1.48.0, as the repo's GitHub check uses)
// Proves: it starts with no console errors; stars are drawn (bright pixels counted in the screenshot); L, the hand's
// quick pinch and pinch-and-move do what they say; a single odd sighting does nothing; two eyes draw; and inside a
// stand-in home it says "running" (VRE.host.ready) and its Exit goes back (VRE.host.back). Not a phone: see README.
// v0.2.0 (section 4): the see-through ground draws what is below the horizon, the solid one hides it; G, ?ground= and
// the phone's kept choice; looking down alone does not leave, resting on Home (or a pinch there) does; the Ground
// button by head and pinch; the Moon's lit part against Astronomy Engine's fraction and its bright side.
// v0.3.0 (section 5): the Milky Way picture through Cygnus, the galaxy's middle in Sagittarius and the LMC (from Sydney),
// not at Orion's belt; the night sky green-grey, not blue; darker at Sun -18 than -6, brighter toward the Sun; the Moon's
// picture on it and lit on the Sun's side at the true phase angle; planet sizes and colours; the bright stars' glow;
// twinkling low only; ?q=low fetches no Milky Way picture; frames a second at stereo size (fps.json).
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const NM = process.env.SKY_NODE_MODULES || '';
const req = (m) => { try { return require(m); } catch (e) { return require(path.join(NM, m)); } };
const { chromium } = req('playwright');
let PNG = null; try { PNG = req('pngjs').PNG; } catch (e) {}
const root = path.join(__dirname, '..', '..', '..');
const oi = process.argv.indexOf('--out'), out = oi > 0 ? path.resolve(process.argv[oi + 1]) : path.join(__dirname, 'output');
fs.mkdirSync(out, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.cjs': 'text/javascript', '.json': 'application/json', '.bin': 'application/octet-stream', '.md': 'text/plain', '.jpg': 'image/jpeg', '.png': 'image/png' };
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
// CODELAB-SKY (v0.2.0): bright pixels in a box (fractions of the picture), and the Moon's disc: lit pixels and their middle
function brightBox(buf, x0, x1, y0, y1, th) { th = th || 300; if (!PNG) return -1; const im = PNG.sync.read(buf); let n = 0; for (let y = Math.floor(y0 * im.height); y < Math.floor(y1 * im.height); y++) for (let x = Math.floor(x0 * im.width); x < Math.floor(x1 * im.width); x++) { const i = (y * im.width + x) * 4; if (im.data[i] + im.data[i + 1] + im.data[i + 2] > th) n++; } return n; }
function disc(buf, cx, cy, rad, th) { th = th || 300; const im = PNG.sync.read(buf); let n = 0, lit = 0, sx = 0, sy = 0; for (let y = Math.floor(cy - rad); y <= cy + rad; y++) for (let x = Math.floor(cx - rad); x <= cx + rad; x++) { if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > rad * rad) continue; n++; const i = (y * im.width + x) * 4; if (im.data[i] + im.data[i + 1] + im.data[i + 2] > th) { lit++; sx += x + 0.5 - cx; sy += y + 0.5 - cy; } } return { n, lit, frac: lit / Math.max(1, n), mx: lit ? sx / lit : 0, my: lit ? sy / lit : 0 }; }
// CODELAB-SKY (v0.3.0): mean brightness (of 765) and summed brightness in a box; brightness spread over a disc's lit part
function meanBox(buf, x0, x1, y0, y1) { const im = PNG.sync.read(buf); let n = 0, t = 0; for (let y = Math.floor(y0 * im.height); y < Math.floor(y1 * im.height); y++) for (let x = Math.floor(x0 * im.width); x < Math.floor(x1 * im.width); x++) { const i = (y * im.width + x) * 4; t += im.data[i] + im.data[i + 1] + im.data[i + 2]; n++; } return t / Math.max(1, n); }
function ratioSpread(a, b, cx, cy, rad, th) { const A = PNG.sync.read(a), B = PNG.sync.read(b); let n = 0, s1 = 0, s2 = 0; for (let y = Math.floor(cy - rad); y <= cy + rad; y++) for (let x = Math.floor(cx - rad); x <= cx + rad; x++) { if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > rad * rad) continue; const i = (y * A.width + x) * 4, va = A.data[i] + A.data[i + 1] + A.data[i + 2], vb = B.data[i] + B.data[i + 1] + B.data[i + 2]; if (vb <= th) continue; const q = va / vb; n++; s1 += q; s2 += q * q; } const m = n ? s1 / n : 0; return { n, mean: m, sd: n ? Math.sqrt(Math.max(0, s2 / n - m * m)) / Math.max(1e-6, m) : 0 }; }
function meanRGB(buf, x0, x1, y0, y1) { const im = PNG.sync.read(buf); let n = 0; const t = [0, 0, 0]; for (let y = Math.floor(y0 * im.height); y < Math.floor(y1 * im.height); y++) for (let x = Math.floor(x0 * im.width); x < Math.floor(x1 * im.width); x++) { const i = (y * im.width + x) * 4; t[0] += im.data[i]; t[1] += im.data[i + 1]; t[2] += im.data[i + 2]; n++; } return t.map((v) => v / Math.max(1, n)); }
function sumBox(buf, x0, x1, y0, y1) { return meanBox(buf, x0, x1, y0, y1); }
function litStats(buf, cx, cy, rad, th) { const im = PNG.sync.read(buf); let n = 0, lit = 0, sx = 0, sy = 0, s1 = 0, s2 = 0; for (let y = Math.floor(cy - rad); y <= cy + rad; y++) for (let x = Math.floor(cx - rad); x <= cx + rad; x++) { if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > rad * rad) continue; n++; const i = (y * im.width + x) * 4, v = im.data[i] + im.data[i + 1] + im.data[i + 2]; if (v > th) { lit++; sx += x + 0.5 - cx; sy += y + 0.5 - cy; s1 += v; s2 += v * v; } } const m = lit ? s1 / lit : 0; return { n, lit, frac: lit / Math.max(1, n), mx: lit ? sx / lit : 0, my: lit ? sy / lit : 0, sd: lit ? Math.sqrt(Math.max(0, s2 / lit - m * m)) : 0 }; }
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

    console.log('4. v0.2.0: the whole sphere, the ground, the way home, the Moon');
    const p4 = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    watch(p4, 'v0.2');
    await p4.goto(base + '/apps/sky/index.html' + FIX + '&stereo=0');
    await p4.evaluate(() => { localStorage.clear(); }); await p4.reload();
    await p4.click('#go');
    await p4.waitForFunction(() => window.__sky && window.__sky.S.on && window.__sky.S.frames > 5, null, { timeout: 20000 });
    const g0 = await p4.evaluate(() => window.__sky.ground);
    ok(g0 && g0.mode === 'clear' && g0.uClear === 1 && g0.transparent === true && g0.opacity < 0.5, 'the ground starts see-through (nothing chosen before): ' + JSON.stringify(g0));
    // a bright star well below the horizon: Arcturus (HR 5340) at this moment
    const arc = await p4.evaluate(() => window.__sky.altaz(213.9153, 19.1824));
    await p4.evaluate((o) => { window.__sky.look(-o.az, o.alt); }, arc); await p4.waitForTimeout(7500); // (the first sign has gone)
    const clearShot = await p4.screenshot({ path: path.join(out, 'sky-v02-arcturus-below-clear.png') });
    const inClear = brightBox(clearShot, 0.47, 0.53, 0.45, 0.55, 200);
    await p4.keyboard.press('g'); await p4.waitForTimeout(2900);
    const g1 = await p4.evaluate(() => window.__sky.ground);
    const solidShot = await p4.screenshot({ path: path.join(out, 'sky-v02-arcturus-below-solid.png') });
    const inSolid = brightBox(solidShot, 0.47, 0.53, 0.45, 0.55, 200);
    ok(arc.alt < -15 && inClear >= 4 && inSolid === 0, `Arcturus ${arc.alt.toFixed(1)} deg below the horizon: drawn through the see-through ground (${inClear} pixels brighter than 200 of 765 at the middle), hidden by the solid one (${inSolid})`);
    ok(g1.mode === 'solid' && g1.uClear === 0 && g1.transparent === false && g1.opacity === 1 && g1.stored === 'solid', 'G makes the ground solid, and the choice is kept on the phone: ' + JSON.stringify(g1));
    // looking down in each mode, for the record
    await p4.evaluate(() => window.__sky.look(-60, -70)); await p4.waitForTimeout(500);
    await p4.screenshot({ path: path.join(out, 'sky-v02-looking-down-solid.png') });
    await p4.evaluate(() => window.__sky.buttons(false)); await p4.waitForTimeout(150); // (the stars counted without the buttons' words, which differ)
    const solidDownShot = await p4.screenshot();
    await p4.evaluate(() => window.__sky.buttons(true));
    await p4.keyboard.press('g'); await p4.waitForTimeout(2900);
    await p4.screenshot({ path: path.join(out, 'sky-v02-looking-down-clear.png') });
    await p4.evaluate(() => window.__sky.buttons(false)); await p4.waitForTimeout(150);
    const clearDownShot = await p4.screenshot();
    await p4.evaluate(() => window.__sky.buttons(true));
    const dClear = bright(clearDownShot, 0, 1), dSolid = bright(solidDownShot, 0, 1);
    ok(dClear > dSolid + 100, `looking 70 degrees down (buttons hidden for the count): ${dClear} bright pixels see-through, ${dSolid} solid -> sky-v02-looking-down-*.png`);
    // the kept choice and the address
    await p4.keyboard.press('g'); await p4.waitForTimeout(100); // solid again, kept
    await p4.goto(base + '/apps/sky/index.html' + FIX + '&stereo=0'); await p4.click('#go');
    await p4.waitForFunction(() => window.__sky && window.__sky.S.on && window.__sky.S.frames > 2, null, { timeout: 20000 });
    const kept = await p4.evaluate(() => window.__sky.ground.mode);
    await p4.goto(base + '/apps/sky/index.html' + FIX + '&stereo=0&ground=clear'); await p4.click('#go');
    await p4.waitForFunction(() => window.__sky && window.__sky.S.on && window.__sky.S.frames > 2, null, { timeout: 20000 });
    const byAddr = await p4.evaluate(() => window.__sky.ground);
    await p4.goto(base + '/apps/sky/index.html' + FIX + '&stereo=0&ground=solid'); await p4.click('#go');
    await p4.waitForFunction(() => window.__sky && window.__sky.S.on && window.__sky.S.frames > 2, null, { timeout: 20000 });
    const byAddr2 = await p4.evaluate(() => window.__sky.ground.mode);
    ok(kept === 'solid' && byAddr.mode === 'clear' && byAddr.stored === 'solid' && byAddr2 === 'solid', `the kept choice comes back on the next visit (${kept}); ?ground=clear and ?ground=solid win for that visit (${byAddr.mode}, ${byAddr2}) without changing what is kept (${byAddr.stored})`);
    await p4.evaluate(() => window.__sky.act.ground('clear'));
    // the Ground button: the head on it (28 degrees up from straight down, to the north) and a quick pinch
    const pin = (K) => { const mk = (gap) => { const p = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 })); p[0] = { x: 0.5, y: 0.7, z: 0 }; p[9] = { x: 0.5, y: 0.5, z: 0 }; p[4] = { x: 0.5 - gap / 2, y: 0.45, z: 0 }; p[8] = { x: 0.5 + gap / 2, y: 0.45, z: 0 }; return p; }; let t = performance.now(); for (const g of [0.12, 0.04, 0.04, 0.04, 0.12, 0.12]) { t += 33; K.pinchStep(t, mk(g)); } };
    const gb = await p4.evaluate((pinS) => { const K = window.__sky, pin = eval(pinS); K.look(0, -62); return new Promise((res) => setTimeout(() => { const aim = K.aim, l0 = K.S.lines, m0 = K.S.ground; pin(K); res({ aim, m0, m1: K.S.ground, linesSame: K.S.lines === l0 }); }, 300)); }, pin.toString());
    ok(gb.aim === 'ground' && gb.m0 === 'clear' && gb.m1 === 'solid' && gb.linesSame, 'the head on the Ground button and a quick pinch switch the ground (and leave the constellations alone): ' + JSON.stringify(gb));
    await p4.evaluate(() => window.__sky.act.ground('clear'));
    // the Moon's phase, with the Moon well up and clear of Jupiter (close to it on 30 Nov): 2026-12-02 10:00 UTC (5 am in New York)
    const MOON_T = '2026-12-02T10:00:00Z';
    await p4.evaluate((t) => { window.__sky.at(t); }, MOON_T); await p4.waitForTimeout(1300);
    const mo = await p4.evaluate(() => { const K = window.__sky; return { m: K.moon(), v: K.bodyVec('Moon'), l: K.limbVec(), alt: K.bodies()[1].alt, az: K.bodies()[1].az }; });
    await p4.evaluate((o) => window.__sky.look(-o.az, o.alt), mo); await p4.waitForTimeout(1300);
    const scr = await p4.evaluate((o) => { const K = window.__sky, a = K.screenOf(o.v), b = K.screenOf([o.v[0] + 0.01 * o.l[0], o.v[1] + 0.01 * o.l[1], o.v[2] + 0.01 * o.l[2]]); return { x: a.x, y: a.y, dx: b.x - a.x, dy: b.y - a.y, px: window.devicePixelRatio }; }, mo);
    const moonShot = await p4.screenshot({ path: path.join(out, 'sky-v02-moon.png') });
    // (v0.3.0: the Moon is a lit sphere 2.6 degrees across once its picture is in, else the 24-pixel phase point)
    const l3 = await p4.evaluate(() => window.__sky.look3), dl = Math.hypot(scr.dx, scr.dy) || 1;
    const moonPx = l3.moonShown ? (dl / 0.01) * Math.tan(l3.moonDeg * Math.PI / 180) : 12 * scr.px;
    const dk = disc(moonShot, scr.x, scr.y, moonPx * 8 / 12, l3.moonShown ? 120 : 300), side = (dk.mx * scr.dx + dk.my * scr.dy) / dl;
    const T10 = AE.MakeTime(new Date(MOON_T)), k10 = AE.Illumination('Moon', T10).phase_fraction;
    // what share of the inner part of the disc (8 of its 12 pixels' radius) a sphere lit at that fraction shows lit
    const inner = (k, rho) => { const ci = 2 * k - 1, si = Math.sqrt(1 - ci * ci); let n = 0, l = 0; for (let y = -1; y <= 1; y += 0.01) for (let x = -1; x <= 1; x += 0.01) { const r = Math.hypot(x, y); if (r > rho) continue; n++; if (x * si + Math.sqrt(1 - r * r) * ci > 0) l++; } return l / n; };
    const want = inner(mo.m.fraction, 8 / 12);
    console.log(`     Moon at ${MOON_T}: alt ${mo.alt.toFixed(1)}, lit ${mo.m.fraction.toFixed(3)} (node: ${k10.toFixed(3)}), waning ${mo.m.waning}, bright limb ${mo.m.limbAngle.toFixed(1)} deg from north; on the screen ${dk.lit} of ${dk.n} inner pixels lit (${dk.frac.toFixed(2)}; a lit sphere gives ${want.toFixed(2)}), their middle ${side.toFixed(2)} px towards the Sun -> sky-v02-moon.png`);
    ok(mo.m.waning && Math.abs(mo.m.fraction - k10) < 0.005 && Math.abs(dk.frac - want) < 0.08 && side > 1, 'the Moon is drawn with its phase: the lit part of the disc is what its lit fraction gives, on the side towards the Sun');
    await p4.evaluate(() => window.__sky.act.now());
    // the way home: looking down alone does nothing; resting on Home does; a pinch there does at once
    await p4.evaluate(() => window.__sky.look(30, -60)); await p4.waitForTimeout(3200);
    const st60 = await p4.evaluate(() => window.__sky.S.on);
    await p4.evaluate(() => window.__sky.look(30, -80)); await p4.waitForTimeout(3200);
    const st80 = await p4.evaluate(() => window.__sky.S.on);
    await p4.evaluate(() => window.__sky.look(30, -89.5)); await p4.waitForTimeout(1200);
    const mid = await p4.evaluate(() => ({ on: window.__sky.S.on, aim: window.__sky.aim, part: window.__sky.S.homePart }));
    await p4.waitForTimeout(1800);
    const left = await p4.evaluate(() => ({ on: window.__sky.S.on, by: window.__sky.S.leftBy, setup: !document.getElementById('setup').hidden }));
    ok(st60 && st80, 'looking down, 60 and then 80 degrees, for 3 s each, does not leave');
    ok(mid.on && mid.aim === 'home' && mid.part > 0.3 && mid.part < 0.7 && !left.on && left.by === 'look' && left.setup, 'resting the head straight down on Home fills "Going home" and leaves after 2.5 s: ' + JSON.stringify([mid, left]));
    await p4.click('#go'); await p4.waitForFunction(() => window.__sky.S.on && window.__sky.S.frames > 2);
    const pinHome = await p4.evaluate((pinS) => { const K = window.__sky, pin = eval(pinS); K.look(0, -88); return new Promise((res) => setTimeout(() => { const aim = K.aim; pin(K); res({ aim, on: K.S.on, by: K.S.leftBy }); }, 300)); }, pin.toString());
    ok(pinHome.aim === 'home' && !pinHome.on && pinHome.by === 'pinch', 'a quick pinch with the head on Home leaves at once: ' + JSON.stringify(pinHome));
    await p4.close();
    // two eyes, looking down through the see-through ground
    const p5 = await browser.newPage({ viewport: { width: 844, height: 390 } });
    watch(p5, 'stereo-v0.2');
    await p5.goto(base + '/apps/sky/index.html' + FIX + '&stereo=1&ground=clear'); await p5.click('#go');
    await p5.waitForFunction(() => window.__sky && window.__sky.S.frames > 5, null, { timeout: 20000 });
    await p5.evaluate(() => window.__sky.look(-100, -75)); await p5.waitForTimeout(7500); // (the horizon out of sight above)
    await p5.screenshot({ path: path.join(out, 'sky-v02-stereo-looking-down-clear.png') });
    await p5.evaluate(() => window.__sky.buttons(false)); await p5.waitForTimeout(150);
    const s5 = await p5.screenshot();
    await p5.evaluate(() => window.__sky.act.ground('solid')); await p5.waitForTimeout(2900); // (against the same view with the solid ground)
    const s5s = await p5.screenshot();
    const e5 = [bright(s5, 0, 0.5), bright(s5, 0.5, 1), bright(s5s, 0, 0.5), bright(s5s, 0.5, 1)];
    ok(e5[0] > e5[2] + 200 && e5[1] > e5[3] + 200, `both eyes draw the stars below the horizon: bright pixels left ${e5[0]}, right ${e5[1]} see-through; ${e5[2]}, ${e5[3]} solid (buttons hidden) -> sky-v02-stereo-looking-down-clear.png`);
    await p5.close();

    // ---------- CODELAB-SKY (v0.3.0): nearer to a photograph ----------
    console.log('5. v0.3.0: the Milky Way, star glow, the sky\'s own light, the Moon as a lit sphere, ?q=low');
    const reqs = [];
    const p6 = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    watch(p6, 'v0.3'); p6.on('request', (r) => reqs.push(r.url()));
    const open6 = async (q) => { await p6.goto(base + '/apps/sky/index.html' + FIX + '&stereo=0&ground=solid' + (q || '')); await p6.click('#go'); await p6.waitForFunction(() => window.__sky && window.__sky.S.on && window.__sky.S.frames > 5 && window.__sky.look3.mw !== 'loading' && window.__sky.look3.moonTex !== 'loading', null, { timeout: 30000 }); };
    await open6('');
    const l6 = await p6.evaluate(() => window.__sky.look3);
    ok(l6.mw === 'on' && l6.mwOn === 1 && l6.halo === 1 && l6.moonTex === 'on' && reqs.some((u) => u.includes('/data/' + l6.assets.milkyWay.file)) && reqs.some((u) => u.includes('/data/' + l6.assets.moon.file)), `the Milky Way and Moon pictures named in data/assets.json are fetched and in use (${l6.assets.milkyWay.file}, ${l6.assets.moon.file})`);
    // the Milky Way, alone (everything else hidden, no dimming by the air): with its picture against without, at a point
    const mwAt = async (ra, dec, when) => {
      if (when) await p6.evaluate((t) => window.__sky.at(t), when);
      const o = await p6.evaluate(([r, d]) => window.__sky.altaz(r, d), [ra, dec]);
      await p6.evaluate((o) => { const K = window.__sky; K.layers(false); K.ext(false); K.look(-o.az, o.alt); K.mw(true); }, o); await p6.waitForTimeout(900);
      const on = await p6.screenshot(); await p6.evaluate(() => window.__sky.mw(false)); await p6.waitForTimeout(500);
      const off = await p6.screenshot(); await p6.evaluate(() => { const K = window.__sky; K.mw(true); K.layers(true); K.ext(true); });
      return { alt: o.alt, d: meanBox(on, 0.4, 0.6, 0.4, 0.6) - meanBox(off, 0.4, 0.6, 0.4, 0.6) };
    };
    const cyg = await mwAt(305.6, 40.3), ori = await mwAt(83.0, -1.2); // gamma Cygni (Sadr), in the band; Orion's belt, well off it
    const sgr = await mwAt(266.4, -28.94, '2026-07-15T04:00:00Z'); // the galaxy's middle (RA 17h45.6m, Dec -28.9), a July midnight
    await p6.evaluate(() => window.__sky.act.now());
    ok(cyg.alt > 10 && ori.alt > 10 && sgr.alt > 10 && cyg.d > 2 * Math.max(ori.d, 0.5) && sgr.d > 2 * Math.max(ori.d, 0.5) && cyg.d > 3, `the Milky Way picture is bright through Cygnus (+${cyg.d.toFixed(2)} of 765 at alt ${cyg.alt.toFixed(0)}) and Sagittarius (+${sgr.d.toFixed(2)}, 15 Jul), not at Orion's belt (+${ori.d.toFixed(2)}): the right way round on the sky`);
    // the night sky's own colour (Sun at -61): green-grey airglow, warmer low down, not blue (Noll et al. 2012)
    await p6.evaluate(() => { const K = window.__sky; K.layers(false); K.mw(false); K.look(-200, 70); }); await p6.waitForTimeout(700);
    const nHigh = meanRGB(await p6.screenshot(), 0.05, 0.35, 0.15, 0.35); // (clear of the words in the middle)
    await p6.evaluate(() => window.__sky.look(-200, 4)); await p6.waitForTimeout(700);
    const nLow = meanRGB(await p6.screenshot(), 0.05, 0.35, 0.36, 0.44);
    await p6.evaluate(() => { const K = window.__sky; K.layers(true); K.mw(true); });
    ok(nHigh[1] >= nHigh[2] && nHigh[0] >= 0.8 * nHigh[2] && nHigh[1] > 0.5 && nLow[0] / Math.max(0.1, nLow[2]) > nHigh[0] / Math.max(0.1, nHigh[2]) && nLow[0] + nLow[1] > nHigh[0] + nHigh[1], `the night sky is green-grey, not blue (70 up: rgb ${nHigh.map((v) => v.toFixed(2)).join(' ')}), and warmer and brighter low down (4 up: ${nLow.map((v) => v.toFixed(2)).join(' ')})`);
    // the planets' colours: Mars, Jupiter and Saturn the science check's (hue only)
    const hue = (h) => { const c = [1, 3, 5].map((i) => parseInt(h.substr(i, 2), 16) / 255); const m = Math.max(...c); return c.map((v) => v / m); };
    const pc = l6.planetRGB, pcOk = [['Mars', '#8F6635'], ['Jupiter', '#C1C1B2'], ['Saturn', '#C5B99B']].every(([n, h]) => hue(h).every((v, i) => Math.abs(v - pc[n][i]) < 0.01));
    ok(pcOk && pc.Mars[0] > pc.Mars[1] && pc.Mars[1] > pc.Mars[2], 'Mars, Jupiter and Saturn are drawn in the computed colours (Payne et al. 2026; hue, brightness from magnitude): ' + ['Mars', 'Jupiter', 'Saturn'].map((n) => n + ' ' + pc[n].map((v) => v.toFixed(2)).join('/')).join(', '));
    // the normal view toward it, everything on
    await p6.evaluate(() => { const K = window.__sky, o = K.altaz(300, 38); K.look(-o.az, o.alt); }); await p6.waitForTimeout(1200);
    await p6.screenshot({ path: path.join(out, 'sky-v03-milkyway.png') });
    // the sky's own light: twilight from the Sun's height (Sun at -6 and -18 this evening, found here in node)
    const sunAt = (h) => AE.SearchAltitude('Sun', OB, -1, AE.MakeTime(new Date('2026-11-29T18:00:00Z')), 1, h).date.toISOString();
    const tw = {};
    for (const h of [-6, -18]) {
      await p6.evaluate((t) => window.__sky.at(t), sunAt(h)); await p6.waitForTimeout(1300);
      const k = await p6.evaluate(() => { const K = window.__sky, s = K.bodies()[0]; return { sunAlt: K.look3.sunAlt, tw: K.look3.twilight, az: s.az }; });
      await p6.evaluate((k) => { const K = window.__sky; K.layers(false); K.mw(false); K.look(-k.az, 6); }, k); await p6.waitForTimeout(700);
      const toward = meanBox(await p6.screenshot(), 0.2, 0.8, 0.3, 0.7);
      await p6.evaluate((k) => window.__sky.look(-(k.az + 180), 6), k); await p6.waitForTimeout(700);
      const away = meanBox(await p6.screenshot(), 0.2, 0.8, 0.3, 0.7);
      await p6.evaluate((k) => window.__sky.look(-k.az, 60), k); await p6.waitForTimeout(700);
      const high = meanBox(await p6.screenshot(), 0.2, 0.8, 0.3, 0.7);
      await p6.evaluate(() => { const K = window.__sky; K.layers(true); K.mw(true); });
      tw[h] = Object.assign(k, { toward, away, high });
    }
    console.log('     twilight (mean of 765, sky only): ' + JSON.stringify(tw));
    ok(Math.abs(tw[-6].sunAlt + 6) < 0.3 && Math.abs(tw[-18].sunAlt + 18) < 0.3 && tw[-6].tw === 'civil' && tw[-18].tw === 'astronomical', `the page has the Sun at ${tw[-6].sunAlt.toFixed(2)} (${tw[-6].tw}) and ${tw[-18].sunAlt.toFixed(2)} (${tw[-18].tw}) at the times found in node`);
    ok(tw[-18].toward < 0.5 * tw[-6].toward && tw[-18].high < tw[-6].high && tw[-6].toward > 1.3 * tw[-6].away && tw[-6].toward > 20, `the sky is darker with the Sun at -18 than at -6 (low toward the Sun ${tw[-6].toward.toFixed(1)} -> ${tw[-18].toward.toFixed(1)}; 60 up ${tw[-6].high.toFixed(1)} -> ${tw[-18].high.toFixed(1)}), and brighter toward the Sun than away (${tw[-6].toward.toFixed(1)} against ${tw[-6].away.toFixed(1)})`);
    await p6.evaluate(() => { const K = window.__sky; K.at('2026-11-29T22:10:00Z'); }); await p6.waitForTimeout(1300);
    await p6.evaluate(() => { const K = window.__sky, s = K.bodies()[0]; K.look(-s.az, 8); }); await p6.waitForTimeout(800);
    await p6.screenshot({ path: path.join(out, 'sky-v03-twilight.png') });
    // the Moon close up: its picture, lit from the Sun
    const MOON_T3 = MOON_T; // (as in section 4: well up, clear of Jupiter)
    await p6.evaluate((t) => window.__sky.at(t), MOON_T3); await p6.waitForTimeout(1300);
    const m3 = await p6.evaluate(() => { const K = window.__sky; return { v: K.bodyVec('Moon'), l: K.limbVec(), b: K.bodies()[1], moon: K.S.moon }; });
    await p6.evaluate((m) => { const K = window.__sky; K.look(-m.b.az, m.b.alt); K.zoom(8); K.layers(false, 'moon'); }, m3); await p6.waitForTimeout(1200);
    const mScr = await p6.evaluate((o) => { const K = window.__sky, a = K.screenOf(o.v), b = K.screenOf([o.v[0] + 0.01 * o.l[0], o.v[1] + 0.01 * o.l[1], o.v[2] + 0.01 * o.l[2]]); return { x: a.x, y: a.y, dx: b.x - a.x, dy: b.y - a.y }; }, m3);
    const mDl = Math.hypot(mScr.dx, mScr.dy), mPx = (mDl / 0.01) * Math.tan(1.3 * Math.PI / 180);
    const texShot = await p6.screenshot({ path: path.join(out, 'sky-v03-moon-closeup.png') }); // (the Moon and the sky's own light only)
    await p6.evaluate(() => window.__sky.moonTex(false)); await p6.waitForTimeout(500);
    const flatShot = await p6.screenshot();
    await p6.evaluate(() => { const K = window.__sky; K.moonTex(true); K.layers(true); }); await p6.waitForTimeout(600);
    await p6.screenshot({ path: path.join(out, 'sky-v03-moon-closeup-labelled.png') });
    await p6.evaluate(() => window.__sky.zoom(null));
    const mt = litStats(texShot, mScr.x, mScr.y, mPx * 0.85, 60), mf = litStats(flatShot, mScr.x, mScr.y, mPx * 0.85, 60), mr = ratioSpread(texShot, flatShot, mScr.x, mScr.y, mPx * 0.85, 60);
    const mSide = (mt.mx * mScr.dx + mt.my * mScr.dy) / (mDl * mPx);
    const AEill = AE.Illumination('Moon', AE.MakeTime(new Date(MOON_T3)));
    console.log(`     Moon close up at ${MOON_T3}: ${mPx.toFixed(0)} px radius; lit ${(mt.frac * 100).toFixed(1)}% of the disc, its middle ${mSide.toFixed(2)} radii toward the Sun; with the picture against plain, pixel by pixel, the ratio spreads ${(mr.sd * 100).toFixed(1)}% (${mr.n} lit pixels); light's phase angle ${m3.moon.lightPhaseAngle.toFixed(2)} (Astronomy Engine ${AEill.phase_angle.toFixed(2)})`);
    ok(mf.lit > 500 && mr.n > 500 && mr.sd > 0.08, `the Moon's picture is on it: over its lit part the pictured Moon against a plain one varies ${(mr.sd * 100).toFixed(1)}% pixel to pixel (seas and highlands; 0 if no picture) -> sky-v03-moon-closeup.png`);
    ok(mSide > 0.15 && Math.abs(m3.moon.lightPhaseAngle - AEill.phase_angle) < 1 && Math.abs(mt.frac - (1 + Math.cos(AEill.phase_angle * Math.PI / 180)) / 2) < 0.12, `it is lit on the Sun's side (lit middle ${mSide.toFixed(2)} radii that way), at the phase angle Astronomy Engine gives (${m3.moon.lightPhaseAngle.toFixed(2)} against ${AEill.phase_angle.toFixed(2)})`);
    // the planets: size and brightness from magnitude
    const pl = l6.planets, plMag = ['Venus', 'Jupiter', 'Mars', 'Saturn', 'Uranus'].map((n) => [n, AE.Illumination(n, T).mag]);
    const plOk = plMag.every(([n, m]) => Math.abs(pl[n].mag - m) < 0.01) && pl.Venus.size > pl.Jupiter.size && pl.Jupiter.size > pl.Saturn.size && pl.Saturn.size > pl.Uranus.size && pl.Uranus.alpha < pl.Saturn.alpha;
    ok(plOk, 'the planets\' magnitudes are Astronomy Engine\'s, and brighter is bigger and stronger: ' + plMag.map(([n]) => `${n} ${pl[n].mag.toFixed(2)} (${pl[n].size.toFixed(1)} px)`).join(', '));
    // star glow: the halo around a bright star (Capella, high in the north-east), with and without
    const cap = await p6.evaluate(() => window.__sky.altaz(79.17, 45.998));
    await p6.evaluate((o) => { const K = window.__sky; K.layers(false); K.layers(true); K.mw(false); K.look(-o.az, o.alt); }, cap); await p6.waitForTimeout(800);
    const haloOn = meanBox(await p6.screenshot(), 0.49, 0.51, 0.482, 0.518); // a small box: where the glow is, so the core's share stays small
    await p6.evaluate(() => window.__sky.halo(false)); await p6.waitForTimeout(500);
    const haloOff = meanBox(await p6.screenshot(), 0.49, 0.51, 0.482, 0.518);
    await p6.evaluate(() => { window.__sky.halo(true); window.__sky.mw(true); });
    ok(haloOn > haloOff + 1, `a bright star has a glow round it: light in a small box round Capella ${haloOn.toFixed(2)} (mean of 765) with the glow, ${haloOff.toFixed(2)} without`);
    // twinkling: near the horizon only (Sirius-height stars against Capella-height ones), over several pictures
    const twk = async (ra, dec) => { const o = await p6.evaluate(([r, d]) => window.__sky.altaz(r, d), [ra, dec]); await p6.evaluate((o) => { const K = window.__sky; K.mw(false); K.ext(false); K.look(-o.az, o.alt); }, o); await p6.waitForTimeout(600); const v = []; for (let i = 0; i < 24; i++) { v.push(sumBox(await p6.screenshot(), 0.49, 0.51, 0.485, 0.515)); await p6.waitForTimeout(170); } /* (24 pictures: a steadier measure on a loaded machine) */ await p6.evaluate(() => { window.__sky.mw(true); window.__sky.ext(true); }); const m = v.reduce((a, b) => a + b, 0) / v.length; return { alt: o.alt, cv: Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / v.length) / Math.max(1, m) }; };
    const BRIGHT = [['Sirius', 101.29, -16.72], ['Procyon', 114.83, 5.22], ['Betelgeuse', 88.79, 7.41], ['Rigel', 78.63, -8.2], ['Aldebaran', 68.98, 16.51], ['Fomalhaut', 344.41, -29.62], ['Altair', 297.7, 8.87], ['Vega', 279.23, 38.78], ['Arcturus', 213.92, 19.18], ['Pollux', 116.33, 28.03]];
    const lowPick = (await p6.evaluate((L) => L.map(([n, r, d]) => [n, r, d, window.__sky.altaz(r, d).alt]), BRIGHT)).filter((x) => x[3] > 4 && x[3] < 12)[0];
    const lowStar = Object.assign(await twk(lowPick[1], lowPick[2]), { name: lowPick[0] }), highStar = await twk(79.17, 45.998); // a bright star 4 to 12 degrees up; Capella high
    ok(lowStar.alt > 3 && lowStar.alt < 20 && highStar.alt > 40 && lowStar.cv > 0.03 && highStar.cv < 0.006, `stars twinkle near the horizon only: ${lowStar.name} at ${lowStar.alt.toFixed(0)} deg varies ${(lowStar.cv * 100).toFixed(1)}% picture to picture, Capella at ${highStar.alt.toFixed(0)} deg ${(highStar.cv * 100).toFixed(2)}%`);
    await p6.close();
    // the Large Magellanic Cloud (RA 5h23.6m, Dec -69.75), from Sydney at midnight in December, against a dark patch
    {
      const p9 = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      watch(p9, 'sydney');
      await p9.goto(base + '/apps/sky/index.html?t=2026-12-15T13:00:00Z&lat=-33.87&lon=151.21&stereo=0&ground=solid'); await p9.click('#go');
      await p9.waitForFunction(() => window.__sky && window.__sky.S.on && window.__sky.S.frames > 5 && window.__sky.look3.mw === 'on', null, { timeout: 30000 });
      const at9 = async (ra, dec) => { const o = await p9.evaluate(([r, d]) => window.__sky.altaz(r, d), [ra, dec]); await p9.evaluate((o) => { const K = window.__sky; K.layers(false); K.ext(false); K.look(-o.az, o.alt); K.mw(true); }, o); await p9.waitForTimeout(900); const on = await p9.screenshot(); await p9.evaluate(() => window.__sky.mw(false)); await p9.waitForTimeout(500); const off = await p9.screenshot(); await p9.evaluate(() => { const K = window.__sky; K.mw(true); K.layers(true); K.ext(true); }); return { alt: o.alt, d: meanBox(on, 0.45, 0.55, 0.45, 0.55) - meanBox(off, 0.45, 0.55, 0.45, 0.55) }; };
      const lmc = await at9(80.89, -69.76), dark = await at9(30.0, -50.0);
      await p9.evaluate(() => { const K = window.__sky, o = K.altaz(80.89, -69.76); K.look(-o.az, o.alt); }); await p9.waitForTimeout(900);
      await p9.screenshot({ path: path.join(out, 'sky-v03-lmc-sydney.png') });
      ok(lmc.alt > 20 && dark.alt > 20 && lmc.d > 2 * Math.max(dark.d, 0.5) && lmc.d > 2, `from Sydney the Large Magellanic Cloud is where it belongs (+${lmc.d.toFixed(2)} of 765 at RA 5h24m, Dec -69.8, alt ${lmc.alt.toFixed(0)}), against +${dark.d.toFixed(2)} at RA 2h, Dec -50 -> sky-v03-lmc-sydney.png`);
      await p9.close();
    }
    // ?q=low: no Milky Way picture fetched, no glow
    reqs.length = 0;
    const p7 = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    watch(p7, 'q=low'); p7.on('request', (r) => reqs.push(r.url()));
    await p7.goto(base + '/apps/sky/index.html' + FIX + '&stereo=0&q=low'); await p7.click('#go');
    await p7.waitForFunction(() => window.__sky && window.__sky.S.on && window.__sky.S.frames > 5, null, { timeout: 20000 }); await p7.waitForTimeout(1500);
    const lo = await p7.evaluate(() => window.__sky.look3);
    await p7.evaluate(() => { const K = window.__sky, o = K.altaz(300, 38); K.look(-o.az, o.alt); }); await p7.waitForTimeout(800);
    await p7.screenshot({ path: path.join(out, 'sky-v03-q-low.png') });
    ok(lo.q === 'low' && lo.mw === 'off (q=low)' && lo.mwOn === 0 && lo.halo === 0 && !reqs.some((u) => /milkyway/i.test(u) || (lo.assets && u.includes(lo.assets.milkyWay.file))), `?q=low fetches no Milky Way picture and draws no glow (${reqs.filter((u) => u.includes('/data/')).map((u) => u.split('/data/')[1].split('?')[0]).join(', ')}) -> sky-v03-q-low.png`);
    await p7.close();
    // two eyes, and how fast, at a phone's stereo size (this machine draws with SwiftShader, on the CPU: a floor, not a phone)
    const fps = {};
    for (const q of ['', '&q=low']) {
      const p8 = await browser.newPage({ viewport: { width: 844, height: 390 } });
      watch(p8, 'stereo' + q);
      await p8.goto(base + '/apps/sky/index.html' + FIX + '&stereo=1' + q); await p8.click('#go');
      await p8.waitForFunction(() => window.__sky && window.__sky.S.frames > 5 && window.__sky.look3.mw !== 'loading', null, { timeout: 30000 });
      await p8.evaluate(() => { const K = window.__sky, o = K.altaz(300, 38); K.look(-o.az, o.alt); }); await p8.waitForTimeout(1500);
      const f0 = await p8.evaluate(() => [window.__sky.frames(), performance.now()]); await p8.waitForTimeout(5000);
      const f1 = await p8.evaluate(() => [window.__sky.frames(), performance.now()]);
      fps[q ? 'low' : 'normal'] = (f1[0] - f0[0]) / ((f1[1] - f0[1]) / 1000);
      if (!q) { const s8 = await p8.screenshot({ path: path.join(out, 'sky-v03-stereo.png') }); fps.eyes = [bright(s8, 0, 0.5), bright(s8, 0.5, 1)]; }
      await p8.close();
    }
    console.log(`     frames a second, stereo 844x390, headless Chromium + SwiftShader (CPU): normal ${fps.normal.toFixed(1)}, q=low ${fps.low.toFixed(1)}`);
    fs.writeFileSync(path.join(out, 'fps.json'), JSON.stringify({ viewport: '844x390', stereo: true, renderer: 'headless Chromium, SwiftShader (CPU)', normal: fps.normal, low: fps.low, note: 'not a phone' }, null, 2) + '\n');
    ok(fps.eyes[0] > 30 && fps.eyes[1] > 30 && fps.normal > 0 && fps.low >= 0.9 * fps.normal, `both eyes draw (${fps.eyes.join(', ')} bright pixels) and q=low is not slower (${fps.low.toFixed(1)} against ${fps.normal.toFixed(1)} frames a second) -> sky-v03-stereo.png, fps.json`);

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
    // CODELAB-SKY (v0.2.0): the home's look-down way out, found at run time. That stand-in home has no lookDown (as the
    // real one today): the Sky says looking at your feet goes home, and its Ground buttons sit above 48 degrees down.
    // With ?hook=1 the stand-in offers VRE_HOST.lookDown: the Sky turns it off once, and no sign is needed.
    for (const hook of [false, true]) {
      const ph = await browser.newPage({ viewport: { width: 844, height: 390 } });
      watch(ph, 'hosted hook=' + hook);
      await ph.goto(base + '/apps/sky/test/host-stub.html' + (hook ? '?hook=1' : ''));
      await ph.waitForFunction(() => window.__home && window.__home.ready > 0, null, { timeout: 20000 });
      const fh = ph.frames().find((f) => f.url().includes('/apps/sky/index.html'));
      await fh.waitForFunction(() => window.__sky && window.__sky.S.on && window.__sky.S.frames > 3, null, { timeout: 20000 });
      const r = await fh.evaluate(() => window.__sky.feet), calls = await ph.evaluate(() => window.__home.lookDown.slice());
      if (!hook) {
        await fh.evaluate(() => window.__sky.look(-30, -73)); await ph.waitForTimeout(7500); // (the first sign has gone)
        await ph.screenshot({ path: path.join(out, 'sky-v02-feet-sign-no-hook.png') });
        ok(!r.hook && r.feetHome && r.hint.length === 8 && r.hint.includes('Looking at your feet') && r.hint.includes('goes home') && r.groundAlt === -40 && calls.length === 0, 'a home without VRE_HOST.lookDown: the Sky says "Looking at your feet / goes home" near the bottom (Home kept) and puts Ground at 40 degrees down -> sky-v02-feet-sign-no-hook.png: ' + JSON.stringify(r));
      } else {
        ok(r.hook && !r.feetHome && r.hint.length === 0 && r.groundAlt === -62 && calls.length === 1 && calls[0] === false && r.state === 'off for the Sky', 'a home with VRE_HOST.lookDown: the Sky calls lookDown(false) once on starting, shows no sign, and Ground stays 28 degrees up from straight down: ' + JSON.stringify({ r, calls }));
      }
      await ph.close();
    }

    // (v0.4.0, by Claude at the owner's word) no line between the two eyes; constellation lines and names only round where the head is aimed
    console.log('v0.4.0. no line between the eyes; lines and names only where the head is aimed');
    {
      const ps = await browser.newPage({ viewport: { width: 844, height: 390 } });
      watch(ps, 'v0.4 stereo');
      await ps.goto(base + '/apps/sky/index.html' + FIX + '&stereo=1'); await ps.click('#go');
      await ps.waitForFunction(() => window.__sky && window.__sky.S.frames > 5, null, { timeout: 20000 });
      const mid = await ps.evaluate(() => { const m = document.getElementById('mid'); return !m || m.hidden || getComputedStyle(m).display === 'none'; });
      ok(mid === true, 'in two-eye view there is no line down the middle between the eyes');
      await ps.close();
      const pd = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      watch(pd, 'v0.4 desktop');
      await pd.goto(base + '/apps/sky/index.html' + FIX + '&stereo=0'); await pd.click('#go');
      await pd.waitForFunction(() => window.__sky && window.__sky.S.on && window.__sky.S.frames > 5, null, { timeout: 20000 });
      const aim = await pd.evaluate(async () => { const K = window.__sky, o = K.altaz(83.8, 1.0); K.look(-o.az, Math.max(5, o.alt)); await new Promise((r) => setTimeout(r, 500)); const D = Math.PI / 180, alt = Math.max(5, o.alt), want = [Math.sin(o.az * D) * Math.cos(alt * D), Math.sin(alt * D), -Math.cos(o.az * D) * Math.cos(alt * D)], s = K.spot; return { s, dot: s.aim[0] * want[0] + s.aim[1] * want[1] + s.aim[2] * want[2], north: K.S.north }; });
      ok(aim.s.on === true && aim.s.uSpotOn === 1 && aim.s.inDeg === 22 && aim.s.outDeg === 34 && aim.dot > 0.995, `the lit patch is on to begin with (whole to 22 degrees, gone by 34) and follows the head: aimed at Orion, the patch's middle is Orion's direction (cosine ${aim.dot.toFixed(4)})`);
      // blue-leaning pixels (the lines' and names' colour) in the picture's middle and in its four corners, with the patch on and off
      const blue = (buf, inMiddle) => { if (!PNG) return -1; const im = PNG.sync.read(buf); let n = 0; const cx = im.width / 2, cy = im.height / 2, rIn = im.height * 0.22; for (let y = 0; y < im.height; y++) for (let x = 0; x < im.width; x++) { const far = Math.abs(x - cx) > im.width * 0.38 && Math.abs(y - cy) > im.height * 0.30, near = Math.hypot(x - cx, y - cy) < rIn; if (inMiddle ? !near : !far) continue; const i = (y * im.width + x) * 4; if (im.data[i + 2] > 70 && im.data[i + 2] > im.data[i] + 22) n++; } return n; };
      await pd.evaluate(() => { window.__sky.act.lines(true); }); await pd.waitForTimeout(2600);
      const on = await pd.screenshot({ path: path.join(out, 'v04-spot-on.png') });
      await pd.keyboard.press('s'); await pd.waitForTimeout(2600);
      const st2 = await pd.evaluate(() => window.__sky.spot);
      const off = await pd.screenshot({ path: path.join(out, 'v04-spot-off.png') });
      ok(st2.on === false && st2.uSpotOn === 0 && st2.stored === false, 'S switches the lit patch off (lines and names all over the sky again), and the choice is kept');
      if (PNG) {
        const cOn = blue(on, false), cOff = blue(off, false), mOn = blue(on, true), mOff = blue(off, true);
        ok(cOff > 60 && cOn < cOff * 0.25 && mOn > 60 && mOn > mOff * 0.7, `with the patch on, the corners of the view carry no lines or names (${cOn} blue pixels against ${cOff} with it off) while the middle keeps them (${mOn} against ${mOff})`);
      } else console.log('  (pngjs not found: the picture was not measured)');
      const kept = await pd.evaluate(() => { window.__sky.act.spot(true); return window.__sky.spot; });
      ok(kept.on === true && kept.stored === true, 'and on again');
      await pd.close();
      const pq = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      await pq.goto(base + '/apps/sky/index.html' + FIX + '&stereo=0&spot=0'); await pq.click('#go');
      await pq.waitForFunction(() => window.__sky && window.__sky.S.on && window.__sky.S.frames > 5, null, { timeout: 20000 });
      const q0 = await pq.evaluate(() => window.__sky.spot);
      ok(q0.on === false && q0.uSpotOn === 0, '?spot=0 in the address starts with the lines and names all over the sky');
      await pq.close();
    }
  } catch (e) { fail++; console.log('  FAIL ' + (e && e.stack || e)); }
  ok(errors.length === 0, 'no console errors' + (errors.length ? ':\n       ' + errors.join('\n       ') : ''));
  await browser.close(); server.close();
  console.log(`\n${pass} passed, ${fail} failed; screenshots in ${out}`);
  process.exit(fail ? 1 : 0);
})();
