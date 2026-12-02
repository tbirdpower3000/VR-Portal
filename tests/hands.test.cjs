// Hands, as the phone finds them. Run on GitHub after every push, and here when the hand finder, the lending of it to
// a game, or a game's use of hands is changed:
//   node tests/hands.test.cjs
// Why it exists (1 Dec 2026): three faults in two days passed every check and failed on the phone. Each time the
// stand-in hand was too kind (it "found" a hand wherever the finder was pointed, where the real one finds a hand at
// arm's length only inside the part of the picture it is given), or nothing checked that a game opened from the home
// gets the same hands it gets on its own page. So here every look uses the stand-in's real mode (tests/fake-hands-v2.mjs:
// a hand has a place, and is found only in the part looked at, and only when large enough there), and every way of
// following hands is run twice: on a page of its own, and inside the home, lent the home's finder.
// The games themselves are run too, when their checkouts are beside this one (../skeet-game, ../vr-fruitslicer,
// ../zombie-siege-vr, or _games/<name> on GitHub); a game that is not there is said so, and is not a failure.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os');
const { execSync } = require('child_process');
const ROOT = path.join(__dirname, '..');
function threeJs() {
  const dir = path.join(os.tmpdir(), 'vr-run-three'), file = path.join(dir, 'package/build/three.min.js');
  if (!fs.existsSync(file)) { fs.mkdirSync(dir, { recursive: true }); execSync('npm pack three@0.128.0 --silent && tar xzf three-0.128.0.tgz', { cwd: dir, stdio: 'ignore' }); }
  return file;
}
const gameDir = (name) => [path.join(ROOT, '..', name), path.join(ROOT, '_games', name)].find((d) => fs.existsSync(path.join(d, 'index.html'))) || null;
const GAMES = { skeet: gameDir('skeet-game'), fruit: gameDir('vr-fruitslicer'), zombie: gameDir('zombie-siege-vr') };
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2', '.css': 'text/css' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const g = p.match(/^\/_game\/(skeet|fruit|zombie)\/(.*)$/), f = g ? (GAMES[g[1]] ? path.join(GAMES[g[1]], g[2]) : '') : path.join(ROOT, p);
  if (!f || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
const results = []; const ok = (name, pass, got) => { results.push({ name, pass: !!pass }); console.log((pass ? '  ok   ' : '  FAIL ') + name + (pass || got == null ? '' : '  (got ' + got + ')')); };
const note = (t) => console.log('  note ' + t);
const pct = (a, b) => (b ? Math.round((100 * a) / b) : 0);
// the places a hand at arm's length is held: the middle, and towards each corner
const PLACES = [[0.5, 0.5], [0.24, 0.7], [0.76, 0.7], [0.26, 0.3], [0.74, 0.3]];

(async () => {
  const t0 = Date.now();
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const newPage = async () => {
    const ctx = await browser.newContext({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 1, permissions: ['camera'] }), page = await ctx.newPage();
    page.errors = []; page.on('pageerror', (e) => page.errors.push(e.message));
    await page.route('**/three.min.js', (r) => r.fulfill({ path: threeJs(), contentType: 'text/javascript' }));
    await page.route('**/vision_bundle.mjs*', (r) => r.fulfill({ path: path.join(__dirname, 'fake-hands-v2.mjs'), contentType: 'text/javascript' }));
    await page.route('**/VR-Portal/v1/vr-engine.js*', (r) => r.fulfill({ path: path.join(ROOT, 'v1/vr-engine.js'), contentType: 'text/javascript' }));
    await page.addInitScript(() => { try { delete DeviceOrientationEvent.requestPermission; } catch (e) {} window.__fake = { on: false, real: true, hs: [] }; });
    return page;
  };

  // ---------- 1. a page of its own: the three ways of following hands ----------
  const own = await newPage();
  await own.goto(base + '/tests/fixtures/borrower.html', { waitUntil: 'load' });
  await own.waitForFunction(() => window.__b && (window.__b.ready || window.__b.err), null, { timeout: 20000 });
  await own.evaluate(() => { window.__fake.cropOf = (src) => window.__b.cropOf(src); });
  // the same measurements, whoever's finder it is: f is the frame the borrower runs in, set is how the stand-in hands are placed
  const measure = async (f, set, label) => {
    const out = { label, places: [] };
    for (const [x, y] of PLACES) { await set({ on: false, hs: [] }); await f.waitForTimeout(350); await set({ on: true, hs: [{ x, y }] }); const s = await f.evaluate(() => window.__b.run('one', 2600)); const k = await f.evaluate(() => window.__b.run('one', 900)); out.places.push({ at: x + ',' + y, first: s.first, kept: pct(k.found, k.looks), off: k.x == null ? 9 : +Math.hypot(k.x - x, k.y - y).toFixed(2), errs: s.errs + k.errs }); }
    // a hand that moves across the picture, a little at a time, as an arm does
    await set({ on: true, hs: [{ x: 0.3, y: 0.55 }] }); await f.evaluate(() => window.__b.run('one', 1500));
    const mover = f.evaluate(() => window.__b.run('one', 2400)); for (let i = 1; i <= 12; i++) { await set({ on: true, hs: [{ x: 0.3 + 0.035 * i, y: 0.55 }] }); await f.waitForTimeout(180); } const mv = await mover; out.moving = { kept: pct(mv.found, mv.looks), endX: mv.x };
    // two hands near each other. The part of the picture being looked at is wherever the last hand left it (here, round a hand that was at the
    // right): the first way of following two notices the second hand only if that part happens to cover it; lookApart goes and finds it.
    await set({ on: true, hs: [{ x: 0.58, y: 0.55 }, { x: 0.42, y: 0.57 }] }); await f.evaluate(() => window.__b.run('two', 1500)); const nearOld = await f.evaluate(() => window.__b.run('two', 1500)); out.nearOld = { both: pct(nearOld.both, nearOld.looks) };
    await f.evaluate(() => window.__b.run('apart', 2200)); const near = await f.evaluate(() => window.__b.run('apart', 1500)); out.near = { both: pct(near.both, near.looks), looks: near.looks };
    // two hands held apart: the first way (which looks only round one hand), and lookApart
    await set({ on: true, hs: [{ x: 0.74, y: 0.55 }, { x: 0.26, y: 0.57 }] }); await f.evaluate(() => window.__b.run('two', 1500)); const oldWay = await f.evaluate(() => window.__b.run('two', 1500)); out.apartOld = { both: pct(oldWay.both, oldWay.looks) };
    await f.evaluate(() => window.__b.run('apart', 2200)); const ap = await f.evaluate(() => window.__b.run('apart', 1500)); out.apart = { both: pct(ap.both, ap.looks), has: await f.evaluate(() => window.__b.hasApart) };
    // one of the two taken away: the other is still followed
    await set({ on: true, hs: [{ x: 0.74, y: 0.55 }] }); await f.waitForTimeout(700); const left = await f.evaluate(() => window.__b.run('apart', 1200)); out.oneLeft = { found: pct(left.found, left.looks), both: pct(left.both, left.looks) };
    await set({ on: false, hs: [] });
    return out;
  };
  const judge = (m, where) => {
    ok(where + ': one hand at arm\'s length is found wherever it is held (the middle, and towards each corner) within two and a half seconds, in the right place, and then kept', m.places.every((p) => p.first >= 0 && p.first <= 2500 && p.kept >= 70 && p.off < 0.06 && p.errs === 0), JSON.stringify(m.places));
    ok(where + ': a hand moving across the picture is followed all the way', m.moving.kept >= 70 && m.moving.endX > 0.66, JSON.stringify(m.moving));
    ok(where + ': two hands held near each other are both followed by lookApart, wherever the last hand left the part of the picture being looked at', m.near.both >= 85 && m.near.looks > 6, JSON.stringify(m.near));
    ok(where + ': two hands held apart are both followed by lookApart, and with one taken away the other is still followed and is not counted as two', m.apart.has && m.apart.both >= 85 && m.oneLeft.found >= 60 && m.oneLeft.both <= 10, JSON.stringify([m.apart, m.oneLeft]));
    note(where + ': two hands followed the first way (roiAfter with both, as Fruit Slicer\'s Both hands did until v0.24): both seen in ' + m.nearOld.both + '% of looks when near each other and ' + m.apartOld.both + '% when apart. A known limit, not a failure: that way looks only round one hand, so it depends on luck. A page that wants two hands should use lookApart.');
  };
  const mOwn = await measure(own, (v) => own.evaluate((v) => Object.assign(window.__fake, v), v), 'own');
  judge(mOwn, 'on a page of its own');
  ok('on a page of its own: no error on the page', own.errors.length === 0, own.errors.join(' | '));
  await own.context().close();

  // ---------- 2. the home: its own looking, and the same borrower inside it ----------
  const home = await newPage();
  await home.goto(base + '/home.html?stereo=1', { waitUntil: 'load' });
  await home.waitForFunction(() => document.getElementById('go') && window.VRE && window.__home && window.__home.home, null, { timeout: 20000 });
  await home.click('#go'); await home.waitForFunction(() => window.__home.sh.S.on && !window.__home.sh.S.counting, null, { timeout: 20000 }); await home.waitForTimeout(400);
  await home.evaluate(() => { const H = window.__home.sh.hands; window.__fake.cropOf = (src) => (H.apart && src === H.apart.cv ? H.apart.crop : src === H.roi.cv ? { l: H.roi.lUsed, t: H.roi.tUsed, s: H.roi.sUsed } : { l: 0, t: 0, s: 1 }); window.__home.sh.head.test.look(0, 38); });
  const setHome = (v) => home.evaluate((v) => Object.assign(window.__fake, v), v);
  const homeFinds = async () => { const out = []; for (const [x, y] of PLACES) { await setHome({ on: false, hs: [] }); await home.waitForTimeout(700); const t = Date.now(); await setHome({ on: true, hs: [{ x, y }] }); let seen = false; for (let k = 0; k < 40 && !seen; k++) { await home.waitForTimeout(100); seen = await home.evaluate(() => window.__home.sh.hand.seen); } const took = Date.now() - t; await home.waitForTimeout(600); const at = await home.evaluate(() => { const h = window.__home.sh.hand; return h.seen && h.at ? [h.at.x, h.at.y] : null; }); out.push({ at: x + ',' + y, took: seen ? took : -1, off: at ? +Math.hypot(at[0] - x, at[1] - y).toFixed(2) : 9 }); } await setHome({ on: false, hs: [] }); return out; };
  const h1 = await homeFinds();
  ok('the home: one hand at arm\'s length is found wherever it is held, within four seconds, in the right place', h1.every((p) => p.took >= 0 && p.took <= 4000 && p.off < 0.06), JSON.stringify(h1));
  // (2.90.0) lead the search: a hand swept quickly to and fro across the picture, found with the lead off and then on
  const sweep = async (lead) => home.evaluate(async (lead) => {
    const K = window.__home, wait = (ms) => new Promise((r) => setTimeout(r, ms)); K.LEADS.on = lead; window.__fake.hs = [{ x: 0.5, y: 0.55 }]; window.__fake.on = true; await wait(1500);
    const t0 = performance.now(), H = K.sh.hand, l0 = H.looks, f0 = H.found, L = H.lead, led0 = L ? L.leads : 0;
    const n0 = (window.__looks || []).length, iv = setInterval(() => { const t = ((window.__looks || []).length - n0) / 18; /* (the hand's time runs by the finder's looks, 18 to a second as on this machine, not the clock: on GitHub's slower machine, 11 looks a second, the same sweep jumped further between looks; 2 Dec 2026) */ window.__fake.hs = [{ x: 0.5 + 0.33 * Math.sin(t * 2 * Math.PI * 0.6), y: 0.55 + 0.12 * Math.sin(t * 2 * Math.PI * 0.45) }]; }, 8);
    await wait(5000); clearInterval(iv); const looks = H.looks - l0, found = H.found - f0, r0 = H.lead ? H.lead.resets : 0;
    if (lead) { K.sh.head.test.look(70, 38); await wait(400); K.sh.head.test.look(0, 38); await wait(300); } const resets = H.lead ? H.lead.resets - r0 : 0;
    window.__fake.on = false; window.__fake.hs = []; await wait(600);
    return { lead, looks, found, rate: +(found / Math.max(1, looks)).toFixed(2), led: H.lead ? H.lead.leads - (lead ? led0 : H.lead.leads) : 0, resets };
  }, lead);
  const sw0 = await sweep(false), sw1 = await sweep(true); await home.evaluate(() => { window.__home.LEADS.on = false; });
  ok('lead the search: a hand swept quickly to and fro across the picture (two thirds of its width, 0.6 times a second at 18 looks a second, its pace kept to the finder\'s looks so that every machine sees the same move between looks) is found in at least 90% of looks with the lead on, and never less often than with it off (until 2.91.0 it asked for 10 points better than off, but off ranged 73 to 93% by timing alone; on was 100% each time), and the lead was used; a sudden jump of the head\'s turn (as when straight ahead is set) starts the arm afresh rather than leading to a stale place', sw1.resets >= 1 && sw1.led > 20 && sw1.rate >= sw0.rate && sw1.rate >= 0.9, JSON.stringify([sw0, sw1]));
  // the borrower, opened inside the home as a game is
  const before = await home.evaluate(() => { window.__home.sh.play('tests/fixtures/borrower.html?from=home', {}); return true; });
  const frame = await (async () => { for (let k = 0; k < 80; k++) { const f = home.frames().find((x) => /borrower\.html/.test(x.url())); if (f && await f.evaluate(() => !!(window.__b && (window.__b.ready || window.__b.err))).catch(() => false)) return f; await home.waitForTimeout(250); } return null; })();
  ok('the borrower starts inside the home', !!frame && before);
  if (frame) {
    const lent = await frame.evaluate(() => ({ hosted: window.__b.hosted, one: window.__b.lentOne, two: window.__b.lentTwo, apart: window.__b.hasApart, err: window.__b.err }));
    ok('inside the home: the page is lent the home\'s hand finders, the one-hand one and the two-hand one, the two-hand one with the search for hands held apart', lent.hosted && lent.one && lent.two && lent.apart && !lent.err, JSON.stringify(lent));
    const mIn = await measure(frame, setHome, 'lent');
    judge(mIn, 'inside the home, lent');
    // the same hands, the same result: a game must not be worse off for being opened from a tile
    const same = { places: mOwn.places.map((p, i) => [p.kept, mIn.places[i].kept]), near: [mOwn.near.both, mIn.near.both], apart: [mOwn.apart.both, mIn.apart.both] };
    ok('inside the home a page follows hands as well as it does on its own page (each figure within twenty points of its own)', same.places.every(([a, b]) => b >= a - 20) && same.near[1] >= same.near[0] - 20 && same.apart[1] >= same.apart[0] - 20, JSON.stringify(same));
    await frame.evaluate(() => document.getElementById('leave').click()).catch(() => {}); await home.waitForTimeout(1500);
    const back = await home.evaluate(() => ({ game: !!window.__home.sh.S.game, host: !!window.VRE_HOST, frames: document.querySelectorAll('iframe').length, tiles: window.__home.home.shown }));
    ok('leaving goes back to the home: the page is gone, nothing is lent any more, the tiles are there', back.game === false && back.host === false && back.frames === 0 && back.tiles === true, JSON.stringify(back));
    await home.evaluate(() => window.__home.sh.head.test.look(0, 38));
    const h2 = await homeFinds();
    ok('after a game, the home finds a hand again wherever it is held, as it did before', h2.every((p) => p.took >= 0 && p.took <= 4000 && p.off < 0.06), JSON.stringify(h2));
    // and with Two hands on, the home's own two hands held apart, after a game has used the same search
    const two = await home.evaluate(async () => { const K = window.__home, wait = (ms) => new Promise((r) => setTimeout(r, ms)), was = K.TWOH.on; K.TWOH.on = true; Object.assign(window.__fake, { on: true, hs: [{ x: 0.72, y: 0.5 }, { x: 0.27, y: 0.52 }] }); let n = 0; for (let k = 0; k < 40 && n < 2; k++) { await wait(100); n = K.sh.hand.all ? K.sh.hand.all.length : 0; } await wait(500); const out = { hands: K.sh.hand.all.length, seen: K.sh.hand.seen }; K.TWOH.on = was; Object.assign(window.__fake, { on: false, hs: [] }); return out; });
    ok('after a game, with Two hands on, the home still finds both hands held apart', two.hands === 2 && two.seen, JSON.stringify(two));
  }
  ok('the home: no error on the page', home.errors.length === 0, home.errors.join(' | '));
  await home.context().close();

  // ---------- 3. the games themselves, each on its own page, with a hand that is found as the real one is ----------
  const gamePage = async (key, prep) => {
    const pg = await newPage();
    await pg.addInitScript(() => { try { localStorage.setItem('vrLens', JSON.stringify({ on: true, size: 100 })); } catch (e) {} });
    await pg.goto(base + '/_game/' + key + '/index.html?stereo=1', { waitUntil: 'load' });
    await pg.waitForFunction(() => window.__skeet || window.__fruitVR || window.__zombie, null, { timeout: 20000 });
    if (prep) await prep(pg);
    return pg;
  };
  const roiCrop = "window.__fake.cropOf = (src) => { const K = window.__skeet || window.__fruitVR, rs = [K.roi, K.roi2, K.hands2 && K.hands2.roi].filter(Boolean), ap = K.apart2; if (ap && src === ap.cv) return ap.crop; for (const r of rs) if (src === r.cv) return { l: r.lUsed, t: r.tUsed, s: r.sUsed }; return { l: 0, t: 0, s: 1 }; };";
  const sightings = async (pg, ms) => { const a = await pg.evaluate(() => { const K = window.__skeet || window.__fruitVR; return K.roi.found; }); await pg.waitForTimeout(ms); const b = await pg.evaluate(() => { const K = window.__skeet || window.__fruitVR; return K.roi.found; }); return b - a; };
  if (GAMES.skeet) {
    const pg = await gamePage('skeet', async (p) => { if (await p.$('#practice')) await p.setChecked('#practice', false); });
    await pg.evaluate(roiCrop); await pg.evaluate(() => Object.assign(window.__fake, { on: true, hs: [{ x: 0.62, y: 0.6 }] }));
    await pg.click('#go'); await pg.waitForFunction(() => window.__skeet.S.phase === 'wait' || window.__skeet.S.phase === 'play', null, { timeout: 20000 }); await pg.waitForTimeout(2500);
    const a = await sightings(pg, 2000); await pg.evaluate(() => Object.assign(window.__fake, { hs: [{ x: 0.3, y: 0.35 }] })); await pg.waitForTimeout(2500); const b = await sightings(pg, 2000);
    ok('Skeet VR, finger gun: a hand at arm\'s length is found and followed, and found again after it moves to another part of the picture', a >= 8 && b >= 8 && pg.errors.length === 0, JSON.stringify({ a, b, errs: pg.errors })); /* (counts over two seconds: eight is a hand followed even on a slow machine; none is a hand lost) */
    await pg.context().close();
  } else note('Skeet VR is not beside this checkout: its hand check was not run');
  if (GAMES.fruit) {
    let pg = await gamePage('fruit');
    await pg.evaluate(roiCrop); await pg.evaluate(() => Object.assign(window.__fake, { on: true, hs: [{ x: 0.62, y: 0.6 }] }));
    await pg.click('#go'); await pg.waitForFunction(() => window.__fruitVR.S.phase === 'wait' || window.__fruitVR.S.phase === 'play', null, { timeout: 20000 }); await pg.waitForTimeout(2500);
    const a = await sightings(pg, 2000); await pg.evaluate(() => Object.assign(window.__fake, { hs: [{ x: 0.3, y: 0.35 }] })); await pg.waitForTimeout(2500); const b = await sightings(pg, 2000);
    ok('Fruit Slicer VR, my hand: a hand at arm\'s length is found and followed, and found again after it moves to another part of the picture', a >= 8 && b >= 8 && pg.errors.length === 0, JSON.stringify({ a, b, errs: pg.errors })); /* (counts over two seconds: eight is a hand followed even on a slow machine; none is a hand lost) */
    await pg.context().close();
    pg = await gamePage('fruit', async (p) => { await p.check('input[value=hands2]'); });
    await pg.evaluate(roiCrop); await pg.evaluate(() => Object.assign(window.__fake, { on: true, hs: [{ x: 0.58, y: 0.6 }, { x: 0.42, y: 0.62 }] }));
    await pg.click('#go'); await pg.waitForFunction(() => window.__fruitVR.S.phase === 'wait' || window.__fruitVR.S.phase === 'play', null, { timeout: 20000 }); await pg.waitForTimeout(2500);
    const both = async (ms) => { let n = 0, k = 0; const end = Date.now() + ms; while (Date.now() < end) { k++; if (await pg.evaluate(() => { const r = window.__fruitVR.roi2; return !!r && r.count === 2; })) n++; await pg.waitForTimeout(50); } return pct(n, k); };
    const near = await both(2000); await pg.evaluate(() => Object.assign(window.__fake, { hs: [{ x: 0.74, y: 0.6 }, { x: 0.26, y: 0.62 }] })); await pg.waitForTimeout(2500); const apart = await both(2000);
    const blades = await pg.evaluate(() => { const K = window.__fruitVR; return { one: !!K.blade.ok, two: !!K.blade2.ok, ver: K.VERSION, way: !!(K.roi2 && window.__fake) }; });
    ok('Fruit Slicer VR, both hands: two hands held near each other are both followed', near >= 60 && pg.errors.length === 0, JSON.stringify({ near, errs: pg.errors }));
    ok('Fruit Slicer VR, both hands: two hands held apart are both followed, and each has its blade (v0.24: it follows them with lookApart)', apart >= 70 && blades.one && blades.two && pg.errors.length === 0, JSON.stringify({ apart, blades, errs: pg.errors }));
    await pg.context().close();
  } else note('Fruit Slicer VR is not beside this checkout: its hand checks were not run');
  if (GAMES.zombie) {
    const pg = await gamePage('zombie');
    await pg.evaluate(() => { window.__fake.cropOf = (src) => { const H = window.__zombie.hands; return H.apart && src === H.apart.cv ? H.apart.crop : H.roi && src === H.roi.cv ? { l: H.roi.lUsed, t: H.roi.tUsed, s: H.roi.sUsed } : { l: 0, t: 0, s: 1 }; }; Object.assign(window.__fake, { on: true, hs: [{ x: 0.62, y: 0.6 }] }); document.getElementById('bothHands').checked = false; });
    await pg.click('#go'); await pg.waitForFunction(() => window.__zombie.S.on && window.__zombie.S.phase === 'play', null, { timeout: 20000 });
    const gun = async (want) => { let n = 0; for (let k = 0; k < 50 && n !== want; k++) { await pg.waitForTimeout(100); n = await pg.evaluate(() => window.__zombie.guns.filter((g) => g.live).length); } return n; };
    const a = await gun(1); await pg.evaluate(() => Object.assign(window.__fake, { hs: [{ x: 0.3, y: 0.35 }] })); await pg.waitForTimeout(1800); const b = await gun(1); const pctSeen = await pg.evaluate(() => { const S = window.__zombie.S; return S.handLooks ? Math.round((100 * S.handFound) / S.handLooks) : 0; });
    ok('Zombie Siege VR, one gun: a hand at arm\'s length gets its gun, and gets it again after it moves to another part of the picture', a === 1 && b === 1 && pctSeen >= 50 && pg.errors.length === 0, JSON.stringify({ a, b, pctSeen, errs: pg.errors }));
    await pg.context().close();
  } else note('Zombie Siege VR is not beside this checkout: its hand check was not run');

  await browser.close(); server.close();
  const bad = results.filter((r) => !r.pass).length;
  console.log((results.length - bad) + ' of ' + results.length + ' hand checks passed, in ' + Math.round((Date.now() - t0) / 1000) + ' seconds.');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(2); });
