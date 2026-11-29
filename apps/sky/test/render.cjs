// @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal a38e2b4960e7c43786cd7cb8e8d39da56ca0bea0
// CODELAB-SKY: the sky viewer in a real (headless) Chromium, from a copy of this repo served on localhost.
//   node apps/sky/test/render.cjs [--out <dir>]     needs playwright (1.48.0, as the repo's GitHub check uses)
// Proves: it starts with no console errors; stars are drawn (bright pixels counted in the screenshot); L, the hand's
// quick pinch and pinch-and-move do what they say; a single odd sighting does nothing; two eyes draw; and inside a
// stand-in home it says "running" (VRE.host.ready) and its Exit goes back (VRE.host.back). Not a phone: see README.
// v0.2.0 (section 4): the see-through ground draws what is below the horizon, the solid one hides it; G, ?ground= and
// the phone's kept choice; looking down alone does not leave, resting on Home (or a pinch there) does; the Ground
// button by head and pinch; the Moon's lit part against Astronomy Engine's fraction and its bright side.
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
// CODELAB-SKY (v0.2.0): bright pixels in a box (fractions of the picture), and the Moon's disc: lit pixels and their middle
function brightBox(buf, x0, x1, y0, y1, th) { th = th || 300; if (!PNG) return -1; const im = PNG.sync.read(buf); let n = 0; for (let y = Math.floor(y0 * im.height); y < Math.floor(y1 * im.height); y++) for (let x = Math.floor(x0 * im.width); x < Math.floor(x1 * im.width); x++) { const i = (y * im.width + x) * 4; if (im.data[i] + im.data[i + 1] + im.data[i + 2] > th) n++; } return n; }
function disc(buf, cx, cy, rad) { const im = PNG.sync.read(buf); let n = 0, lit = 0, sx = 0, sy = 0; for (let y = Math.floor(cy - rad); y <= cy + rad; y++) for (let x = Math.floor(cx - rad); x <= cx + rad; x++) { if ((x + 0.5 - cx) ** 2 + (y + 0.5 - cy) ** 2 > rad * rad) continue; n++; const i = (y * im.width + x) * 4; if (im.data[i] + im.data[i + 1] + im.data[i + 2] > 300) { lit++; sx += x + 0.5 - cx; sy += y + 0.5 - cy; } } return { n, lit, frac: lit / Math.max(1, n), mx: lit ? sx / lit : 0, my: lit ? sy / lit : 0 }; }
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
    const dk = disc(moonShot, scr.x, scr.y, 8 * scr.px), dl = Math.hypot(scr.dx, scr.dy) || 1, side = (dk.mx * scr.dx + dk.my * scr.dy) / dl;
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
  } catch (e) { fail++; console.log('  FAIL ' + (e && e.stack || e)); }
  ok(errors.length === 0, 'no console errors' + (errors.length ? ':\n       ' + errors.join('\n       ') : ''));
  await browser.close(); server.close();
  console.log(`\n${pass} passed, ${fail} failed; screenshots in ${out}`);
  process.exit(fail ? 1 : 0);
})();
