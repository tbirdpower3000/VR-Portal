// @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal a38e2b4960e7c43786cd7cb8e8d39da56ca0bea0
// CODELAB-SKY: the sky viewer inside the REAL home (home.html, engine v2), as tests/engine-v2.test.cjs runs a game
// there: a made-up camera (Chromium's), the repo's stand-in hand finder (tests/fake-hands-v2.mjs, read, not changed),
// made-up motion. Checks: the Sky tile is in the home; picked, the page runs inside, on the home's camera and hand
// finder, asking for no camera of its own; the home's motion reaches it; a pinch of the stand-in hand toggles the
// constellations; Exit brings the home back with its camera still live; no page errors.
// v0.2.0: a home with VRE_HOST.lookDown (engine 2.38.0 on): the Sky turns its look-down way off, shows no feet sign and
// keeps Ground at 28 degrees up from straight down: 2 s on it keeps the Sky open, and so does looking at your feet; Home
// straight down (the Sky's 2.5 s) and the button held still go home. A home without it (before 2.38.0): the Sky says
// "Looking at your feet / goes home" and puts Ground at 40 degrees down; looking at your feet goes home, as it always
// did. Which one is found here is checked, then the rest follows it. Every way out takes the Sky's listeners off.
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
  await pg.addInitScript(() => { try { delete DeviceOrientationEvent.requestPermission; } catch (e) {} window.__fake = { on: true, pinch: false }; window.__gum = 0; /* CODELAB-SKY (v0.2.0, QC C1): the motion listeners on the home's own window, counted */ if (window.top === window) { const L = (window.__dol = new Set()), add = window.addEventListener, rem = window.removeEventListener; window.addEventListener = function (t, f, o) { if (/^deviceorientation/.test(t)) L.add(t + '|' + (f.__id || (f.__id = Math.random()))); return add.call(this, t, f, o); }; window.removeEventListener = function (t, f, o) { if (/^deviceorientation/.test(t) && f.__id) L.delete(t + '|' + f.__id); return rem.call(this, t, f, o); }; } if (navigator.mediaDevices) { const g = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices); navigator.mediaDevices.getUserMedia = (c) => { window.__gum++; return g(c); }; } });
  try {
    await pg.goto(base + '/home.html?stereo=1', { waitUntil: 'load' });
    await pg.waitForFunction(() => document.getElementById('go') && window.VRE);
    await pg.click('#go');
    await pg.waitForFunction(() => window.__home && window.__home.sh.S.on && !window.__home.sh.S.counting, null, { timeout: 20000 });
    await pg.waitForFunction(() => window.__home.pass.state.live, null, { timeout: 8000 });
    const tile = await pg.evaluate(() => { const i = window.__home.home.icons.find((x) => x.app.name === 'Sky'); return i ? { url: i.app.url, inside: i.app.inside } : null; });
    ok(!!tile && tile.url === 'apps/sky/' && tile.inside === true, 'the home shows a Sky tile that runs inside', JSON.stringify(tile));
    const gum0 = await pg.evaluate(() => window.__gum), dol0 = await pg.evaluate(() => window.__dol.size);
    await pg.evaluate(() => { window.__shown = 0; window.__back = 0; window.__home.sh.play('apps/sky/?from=home', { onShown() { window.__shown++; }, onBack() { window.__back++; } }); });
    await pg.waitForFunction(() => { const g = window.__home.sh.S.game; return g && g.shown; }, null, { timeout: 20000 });
    const fr = () => pg.frames().find((f) => f.url().includes('/apps/sky/'));
    await fr().waitForFunction(() => window.__sky && window.__sky.S.on && window.__sky.S.frames > 3, null, { timeout: 20000 });
    const dolIn = await pg.evaluate(() => window.__dol.size);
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
    /* CODELAB-SKY (v0.2.0): with VRE_HOST.lookDown (2.38.0 on) the Sky turns the home's look-down way off; without it,
       that way (48 degrees, 1.5 s) still applies and the Sky says so near the bottom and keeps Ground above it */
    const tiltTo = (beta) => pg.evaluate((b) => { for (let i = 0; i < 3; i++) window.dispatchEvent(new DeviceOrientationEvent('deviceorientation', { alpha: 20, beta: b, gamma: 0 })); }, beta);
    const feet = await fr().evaluate(() => window.__sky.feet), H = feet.hook === true;
    const homeHas = await pg.evaluate(() => !!(window.__home.sh.S.game && 'lookDown' in window.__home.sh.S.game));
    if (H) ok(homeHas && feet.feetHome === false && feet.hint.length === 0 && feet.groundAlt === -62 && feet.state === 'off for the Sky', 'this home offers VRE_HOST.lookDown (engine 2.38.0): the Sky finds it, turns looking-down-goes-home off, shows no feet sign, and keeps Ground at 28 degrees up from straight down', JSON.stringify(feet));
    else ok(!homeHas && feet.feetHome === true && feet.hint.length === 8 && feet.hint.filter((t) => t === 'Looking at your feet').length === 4 && feet.hint.filter((t) => t === 'goes home').length === 4 && feet.groundAlt === -40 && /look-down way applies/.test(feet.state), 'a home without lookDown: the Sky finds none, says "Looking at your feet / goes home" near the bottom, and moves its Ground buttons up to 40 degrees down', JSON.stringify(feet));
    const gBeta = 90 + feet.groundAlt; // (beta 90 is level; the Ground button's height)
    let downFor = 0; for (; downFor < 2000; downFor += 250) { await tiltTo(gBeta); await pg.waitForTimeout(250); }
    const atG = { game: await pg.evaluate(() => !!window.__home.sh.S.game), aim: fr() ? await fr().evaluate(() => window.__sky.aim) : null };
    ok(atG.game && atG.aim === 'ground', `looking at a Ground button (${-feet.groundAlt} degrees down) for 2 s keeps the Sky open, the head on the button`, JSON.stringify(atG));
    downFor = 0; let feetGone = false; for (; downFor < 2500; downFor += 250) { await tiltTo(30); await pg.waitForTimeout(250); if (!(await pg.evaluate(() => !!window.__home.sh.S.game))) { feetGone = true; break; } }
    const dolFeet = await pg.evaluate(() => window.__dol.size);
    if (H) ok(!feetGone && dolFeet > dol0, `looking at your feet (60 degrees down) for 2.5 s no longer goes home: the Sky stays open (its listeners still on: ${dolFeet}, ${dol0} without)`);
    else ok(feetGone && downFor >= 1250 && dolFeet === dol0, `looking at your feet (60 degrees down) goes home after about ${downFor + 250} ms, as the sign says, and the Sky's listeners go with it (${dolFeet}, was ${dol0})`);
    await tiltTo(90); await pg.waitForTimeout(300);
    const down = { game: !feetGone }; // (without the hook the Sky was taken away by looking at your feet: one way back counted, opened again below)
    await tiltTo(90); await pg.waitForTimeout(300);
    if (!down.game) await pg.evaluate(() => window.__home.sh.play('apps/sky/?from=home', { onBack() { window.__back++; } })), await pg.waitForFunction(() => { const g = window.__home.sh.S.game; return g && g.shown; }, null, { timeout: 20000 }); // (a home that took the Sky away: opened again, so the checks after still run)
    const B = feetGone ? 1 : 0; // (ways back counted so far beyond the first visit's)
    await pg.screenshot({ path: path.join(OUT, 'sky-in-real-home.png') });
    await pg.frameLocator('iframe').locator('#leave').click();
    await pg.waitForTimeout(400);
    const after = await pg.evaluate(() => { const S = window.__home.sh.S; return { game: !!S.game, frames: document.querySelectorAll('iframe').length, paused: !!S.paused, track: S.stream.getVideoTracks()[0].readyState, back: window.__back, host: !!window.VRE_HOST }; });
    ok(!after.game && after.frames === 0 && !after.paused && after.track === 'live' && after.back === 1 + B && !after.host, 'Exit comes back to the home: frame gone, home drawing, its camera still live', JSON.stringify(after));
    const dolExit = await pg.evaluate(() => window.__dol.size);
    ok(dolIn >= dol0 + 2 && dolExit === dol0, `Exit takes the Sky's motion listeners off the home's window (${dol0} before, ${dolIn} while open, ${dolExit} after)`);
    // CODELAB-SKY (v0.2.0): opened again, looking straight down at Home goes home (the Sky's way; without the hook, the home's first)
    await pg.evaluate(() => window.__home.sh.play('apps/sky/?from=home', { onBack() { window.__back++; } }));
    await pg.waitForFunction(() => { const g = window.__home.sh.S.game; return g && g.shown; }, null, { timeout: 20000 });
    await fr().waitForFunction(() => window.__sky && window.__sky.S.on && window.__sky.S.frames > 3, null, { timeout: 20000 });
    const t0 = Date.now(); let aimed = null, gone = false;
    while (Date.now() - t0 < 4500) { await tiltTo(2); await pg.waitForTimeout(250); const g = await pg.evaluate(() => !window.__home.sh.S.game); if (g) { gone = true; break; } if (aimed == null) aimed = await fr().evaluate(() => window.__sky.aim); }
    const took = Date.now() - t0, back2 = await pg.evaluate(() => ({ back: window.__back, frames: document.querySelectorAll('iframe').length, track: window.__home.sh.S.stream.getVideoTracks()[0].readyState }));
    ok(aimed === 'home' && gone && took >= (H ? 2250 : 1250) && back2.back === 2 + B && back2.frames === 0 && back2.track === 'live', `looking straight down at Home goes home after ${took} ms (${H ? "the Sky's own 2.5 s, the home's look-down way being off" : "the home's own 1.5 s here, before the Sky's 2.5 s"}), the camera still live`, JSON.stringify({ aimed, gone, took, back2 }));
    const dolLook = await pg.evaluate(() => window.__dol.size);
    ok(dolLook === dol0, `...and leaving by Home takes them off too (${dolLook}, was ${dol0})`);
    await tiltTo(90);
    // CODELAB-SKY (v0.2.0, QC C1): the home's own way out (the button held 1.5 s) takes the frame away without asking it
    await pg.evaluate(() => window.__home.sh.play('apps/sky/?from=home', { onBack() { window.__back++; } }));
    await pg.waitForFunction(() => { const g = window.__home.sh.S.game; return g && g.shown; }, null, { timeout: 20000 });
    await fr().waitForFunction(() => window.__sky && window.__sky.S.on && window.__sky.S.frames > 3, null, { timeout: 20000 });
    await pg.frameLocator('iframe').locator('body').dispatchEvent('pointerdown'); await pg.waitForTimeout(1900);
    const held = await pg.evaluate(() => ({ game: !!window.__home.sh.S.game, back: window.__back, dol: window.__dol.size }));
    ok(!held.game && held.back === 3 + B && held.dol === dol0, 'holding the button still goes home from the Sky, and its listeners go with it: ' + JSON.stringify(held) + ' (was ' + dol0 + ')');
  } catch (e) { fail++; console.log('  FAIL ' + ((e && e.stack) || e)); }
  ok(errors.length === 0, 'no page errors', errors.join(' | '));
  await browser.close(); server.close();
  console.log(`\n${pass} passed, ${fail} failed; screenshot ${path.join(OUT, 'sky-in-real-home.png')}`);
  process.exit(fail ? 1 : 0);
})();
