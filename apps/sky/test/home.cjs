// @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal c3307b4fa40d461c72e2c87a5254cca0dbba0cbf
// CODELAB-SKY: the sky viewer inside the REAL home (home.html, engine v2), as tests/engine-v2.test.cjs runs a game
// there: a made-up camera (Chromium's), the repo's stand-in hand finder (tests/fake-hands-v2.mjs, read, not changed),
// made-up motion. Checks: the Sky tile is in the home; picked, the page runs inside, on the home's camera and hand
// finder, asking for no camera of its own; the home's motion reaches it; a pinch of the stand-in hand toggles the
// constellations; Exit brings the home back with its camera still live; no page errors.
//   node apps/sky/test/home.cjs [--out <dir>]
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
const NM = process.env.SKY_NODE_MODULES || '';
const req = (m) => { try { return require(m); } catch (e) { return require(path.join(NM, m)); } };
const { chromium } = req('playwright');
const ROOT = path.join(__dirname, '..', '..', '..');
const oi = process.argv.indexOf('--out'), OUT = oi > 0 ? path.resolve(process.argv[oi + 1]) : path.join(__dirname, 'output');
fs.mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.bin': 'application/octet-stream' };
const server = http.createServer((q, r) => {
  let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(ROOT, p);
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
let pass = 0, fail = 0;
const ok = (c, w, got) => { if (c) { pass++; console.log('  ok   ' + w); } else { fail++; console.log('  FAIL ' + w + (got ? '  (got ' + got + ')' : '')); } };
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const ctx = await browser.newContext({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 1, permissions: ['camera'] });
  const pg = await ctx.newPage();
  const errors = [];
  pg.on('pageerror', (e) => errors.push(e.message)); pg.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await pg.route('**/vision_bundle.mjs*', (r) => r.fulfill({ path: path.join(ROOT, 'tests/fake-hands-v2.mjs'), contentType: 'text/javascript' }));
  await pg.addInitScript(() => { try { delete DeviceOrientationEvent.requestPermission; } catch (e) {} window.__fake = { on: true, pinch: false }; window.__gum = 0; if (navigator.mediaDevices) { const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = (c) => { window.__gum++; return g(c); }; } });
  try {
    await pg.goto(base + '/home.html?stereo=1', { waitUntil: 'load' });
    await pg.waitForFunction(() => document.getElementById('go') && window.VRE);
    await pg.click('#go');
    await pg.waitForFunction(() => window.__home && window.__home.sh.S.on && !window.__home.sh.S.counting, null, { timeout: 20000 });
    await pg.waitForFunction(() => window.__home.pass.state.live, null, { timeout: 8000 });
    const tile = await pg.evaluate(() => { const i = window.__home.home.icons.find((x) => x.app.name === 'Sky'); return i ? { url: i.app.url, inside: i.app.inside } : null; });
    ok(!!tile && tile.url === 'apps/sky/' && tile.inside === true, 'the home shows a Sky tile that runs inside', JSON.stringify(tile));
    const gum0 = await pg.evaluate(() => window.__gum);
    await pg.evaluate(() => { window.__shown = 0; window.__back = 0; window.__home.sh.play('apps/sky/?from=home', { onShown() { window.__shown++; }, onBack() { window.__back++; } }); });
    await pg.waitForFunction(() => { const g = window.__home.sh.S.game; return g && g.shown; }, null, { timeout: 20000 });
    const fr = () => pg.frames().find((f) => f.url().includes('/apps/sky/'));
    await fr().waitForFunction(() => window.__sky && window.__sky.S.on && window.__sky.S.frames > 3, null, { timeout: 20000 });
    const inside = await fr().evaluate(() => ({ hosted: !!VRE.host, hand: window.__sky.S.hand, setupHidden: document.getElementById('setup').hidden, gum: window.__gum || 0, sameVideo: VRE.host && VRE.host.video === window.parent.__home.sh.vid }));
    ok(inside.hosted && inside.setupHidden && inside.hand, 'picked, it runs inside the home at once, with the home\'s hand finder', JSON.stringify(inside));
    ok(inside.gum === 0 && (await pg.evaluate(() => window.__gum)) === gum0, 'it asks for no camera of its own; the home\'s is lent', inside.gum + ' ' + gum0);
    // the home passes its motion on; the sky's head follows it
    await pg.evaluate(() => { for (let i = 0; i < 5; i++) window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 20 + i, beta: 90, gamma: 0 })); });
    await pg.waitForTimeout(200);
    const moved = await fr().evaluate(() => window.__sky.motion);
    ok(moved, 'the home\'s motion sensors reach it (its head is on the sensors, not the mouse)');
    // a pinch of the stand-in hand: closed for a moment, then open
    const l0 = await fr().evaluate(() => window.__sky.S.lines);
    await pg.evaluate(() => (window.__fake.pinch = true)); await pg.waitForTimeout(300);
    await pg.evaluate(() => (window.__fake.pinch = false)); await pg.waitForTimeout(400);
    const l1 = await fr().evaluate(() => window.__sky.S.lines);
    ok(moved && l1 === !l0, 'a quick pinch of the (stand-in) hand, through the home\'s lent finder, shows or hides the constellations', l0 + ' -> ' + l1);
    await pg.screenshot({ path: path.join(OUT, 'sky-in-real-home.png') });
    await pg.frameLocator('iframe').locator('#leave').click();
    await pg.waitForTimeout(400);
    const after = await pg.evaluate(() => { const S = window.__home.sh.S; return { game: !!S.game, frames: document.querySelectorAll('iframe').length, paused: !!S.paused, track: S.stream.getVideoTracks()[0].readyState, back: window.__back, host: !!window.VRE_HOST }; });
    ok(!after.game && after.frames === 0 && !after.paused && after.track === 'live' && after.back === 1 && !after.host, 'Exit comes back to the home: frame gone, home drawing, its camera still live', JSON.stringify(after));
  } catch (e) { fail++; console.log('  FAIL ' + ((e && e.stack) || e)); }
  ok(errors.length === 0, 'no page errors', errors.join(' | '));
  await browser.close(); server.close();
  console.log(`\n${pass} passed, ${fail} failed; screenshot ${path.join(OUT, 'sky-in-real-home.png')}`);
  process.exit(fail ? 1 : 0);
})();
