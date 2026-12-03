// Plays Copper Creek through by pressing keys' worth of input (player.input), a picture at each stop, and reports.
//   node .claude/skills/run-copper-creek/driver.cjs [--quality low|medium|high|ultra] [--out folder] [--tour]
// A desktop browser with SOFTWARE graphics (SwiftShader): its speed ranks costs, it says nothing of a graphics card or a phone.
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../..'), A = process.argv.slice(2);
const opt = (k, d) => { const i = A.indexOf(k); return i >= 0 && A[i + 1] && !A[i + 1].startsWith('--') ? A[i + 1] : d; };
const QUALITY = opt('--quality', 'low'), OUT = path.resolve(opt('--out', '/tmp/copper-creek-run')), TOUR = A.includes('--tour');
if (!['low', 'medium', 'high', 'ultra'].includes(QUALITY)) { console.error('--quality must be low, medium, high or ultra'); process.exit(2); }
fs.mkdirSync(OUT, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
const server = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });

// The route. Each leg: walk through the waypoints [x,z] in order (the camera is turned towards the next one, forward held,
// run if asked) until `goal` says he has arrived; then a picture with the camera at (pitch, dist, yawOffset from his heading).
// yaw 0 looks towards -z; forward is (-sin yaw, -cos yaw). Only the first leg is placed; the rest start where the last ended.
// A waypoint is passed when he is within 0.5 m of it, or less than 0.5 m short of it along the line from the one before
// (or from where the leg began): at about 1 picture a second a run covers 2.5 m a picture and can step over a 0.5 m circle
// every time, back and forth, without ever landing in it (3 Dec 2026: 950 m run on the spot at (-2, 20)).
const LEGS = [
  { name: 'hall', start: [0.6, 0, 1], via: [[0.6, 2.8]], goal: 'p.z > 2.6', run: false, shot: { pitch: 0.15, dist: 4, yaw: 0.6 } },
  // (round the north side of the table at (2.8, 2.6): it and its chairs at (1.9, 2.9) and (3.1, 3.5) close the straight line, gaps under 0.6 m)
  { name: 'stairs-foot', via: [[1, 4.2], [4.5, 4.2], [6.6, 3.4]], goal: 'Math.hypot(p.x - 6.6, p.z - 3.4) < 0.5', run: false, shot: { pitch: 0.2, dist: 4, yaw: 3.0 } },
  { name: 'balcony', via: [[6.6, -5.5]], goal: 'p.y > 4.35 && p.z < -3.8', run: false, shot: { pitch: 0.3, dist: 3.5, yaw: 2.4 } },
  { name: 'balcony-along', via: [[1, -4.8]], goal: 'p.x < 2 && p.y > 4.3', run: true, shot: { pitch: 0.3, dist: 3.5, yaw: 2.4 } },
  { name: 'back-down', via: [[6.6, -4.8], [6.6, 3.6]], goal: 'p.y < 0.1 && p.z > 3', run: false, shot: { pitch: 0.15, dist: 4, yaw: 0.6 } },
  { name: 'half-doors', via: [[0.2, 4.5], [0.2, 9]], goal: 'p.z > 6', run: true, shot: { pitch: 0.1, dist: 3.4, yaw: 0.3 } },
  { name: 'street', via: [[0.2, 13], [2, 16]], goal: 'p.z > 14.5 && Math.abs(p.y + 0.5) < 0.05', run: true, shot: { pitch: 0.12, dist: 4.5, yaw: 0.3 } },
];
// The crash site: past the lamp and the barrels at the assay office's corner (10.9, 11.1), out between the assay office and the
// cart, then up onto the crater's rim on the town side. Since 0.5.0 (crash.js) the ship is sunk in a crater whose deep middle
// is walled off: no standing place on the town side is much nearer (75, -75) than the rim, about 12.7 m out at (66, -66), so
// arriving is within 14 m.
if (TOUR) LEGS.push({ name: 'crash-site', via: [[-2, 20], [9, 16.5], [24, 12.5], [30, 0], [66, -66]], goal: 'Math.hypot(p.x - 75, p.z + 75) < 14', run: true, maxMs: 150000, shot: { pitch: 0.12, dist: 5, yaw: 0.4 } });

server.listen(0, '127.0.0.1', async () => {
  const report = { version: null, quality: QUALITY, mode: 'desktop Chromium, software graphics (SwiftShader); not a graphics card, not a phone', tour: TOUR, features: [], featureErrors: {}, pageErrors: [], legs: [], pictures: [], ok: false };
  const b = await chromium.launch({ headless: !process.env.CC_GPU, args: [...(process.env.CC_GPU === 'win' ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : process.env.CC_GPU === 'mac' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--autoplay-policy=no-user-gesture-required'] });
  const p = await (await b.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 1 })).newPage();
  // A feature module not yet written (js/features/<name>.js) is a 404 the game skips by design: it shows in featureErrors
  // and missingFiles, not as a page error. Any other missing file (a model, a texture, a script) fails the run.
  report.missingFiles = [];
  // The renderer killed for lack of memory (several browsers on one machine) is the machine, not the game: say so, exit 3.
  p.on('crash', () => { report.browserCrashed = 'The browser page was killed, most likely for lack of memory on a busy machine (see dmesg for oom-kill). Not a fault of the game: run again when fewer browsers are running.'; });
  p.on('pageerror', (e) => report.pageErrors.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/^Failed to load resource/.test(m.text())) report.pageErrors.push(m.text().slice(0, 200)); });
  p.on('response', (r) => { if (r.status() >= 400) { const u = new URL(r.url()).pathname; report.missingFiles.push(u); if (!/\/apps\/frontier\/js\/features\/[a-z]+\.js$/.test(u)) report.pageErrors.push('missing file (' + r.status() + '): ' + u); } });
  await p.addInitScript((q) => { try { localStorage.clear(); localStorage.setItem('copperCreek:quality', JSON.stringify(q)); } catch (e) {} }, QUALITY);
  const t00 = Date.now();
  try {
    await p.goto('http://127.0.0.1:' + server.address().port + '/apps/frontier/', { waitUntil: 'load' });
    await p.waitForFunction(() => window.__frontier && window.__frontier.S.frames > 5, null, { timeout: 180000 });
    await p.evaluate(() => window.__frontier.featuresReady);
    await p.evaluate((q) => { const F = window.__frontier; F.auto = false; F.setQuality(q); }, QUALITY);
    await p.click('#play').catch(() => {}); await p.waitForTimeout(500);
    await p.evaluate(() => { const h = document.getElementById('hint'); if (h) h.hidden = true; });
    Object.assign(report, await p.evaluate(() => { const F = window.__frontier; return { version: F.VERSION, quality: F.quality, features: F.feats.map((f) => f.name), featureErrors: F.featureErrors, featuresReady: true }; }));
    const shot = async (name) => { const f = path.join(OUT, name + '.png'); await p.screenshot({ path: f, timeout: 240000 }); report.pictures.push(f); };
    await shot('00-start'); /* (first, with the cowboy where the game puts him) */
    for (let i = 0; i < LEGS.length; i++) {
      const L = LEGS[i];
      const r = await p.evaluate(async ([L, MAXMS]) => {
        const F = window.__frontier, P = F.player, wait = (t) => new Promise((r) => setTimeout(r, t)), done = new Function('p', 'return ' + L.goal);
        if (L.start) { P.position.set(L.start[0], L.start[1], L.start[2]); P.state.vel.set(0, 0, 0); }
        P.cam.pitch = 0.15; P.cam.dist = 3.4; P.cam.cur = 3.4;
        const maxMs = L.maxMs || MAXMS, minFrames = Math.ceil(maxMs / 50), f0 = F.S.frames, t0 = performance.now(); let wp = 0, arrived = false, last = [P.position.x, P.position.z], lastT = t0, dist = 0, heading = P.cam.yaw;
        P.input.run = !!L.run; let prev = P.position.clone(); const from = [P.position.x, P.position.z];
        while (true) {
          const p = P.position; if (done(p)) { arrived = true; break; }
          const el = performance.now() - t0; if ((el > maxMs && F.S.frames - f0 >= minFrames) || el > maxMs * 3) break;
          while (wp < L.via.length - 1) { const w = L.via[wp], f = wp ? L.via[wp - 1] : from, sx = w[0] - f[0], sz = w[1] - f[1], sl = Math.hypot(sx, sz) || 1;
            if (Math.hypot(w[0] - p.x, w[1] - p.z) < 0.5 || ((w[0] - p.x) * sx + (w[1] - p.z) * sz) / sl < 0.5) wp++; else break; }
          const w = L.via[wp]; heading = Math.atan2(-(w[0] - p.x), -(w[1] - p.z)); P.cam.yaw = heading; P.input.fwd = 1;
          dist += Math.hypot(p.x - prev.x, p.z - prev.z); prev.copy(p); await wait(50);
        }
        P.input.fwd = 0; P.input.run = false; const frames = F.S.frames - f0, ms = performance.now() - t0;
        const p = P.position; return { arrived, ms: Math.round(ms), frames, fps: +(frames / (ms / 1000)).toFixed(2), metres: +dist.toFixed(1), at: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)], heading };
      }, [L, 90000]);
      // the picture: camera behind him, turned a little off his heading, and a plain render to read the cost of one picture
      await p.evaluate(([s, h]) => { const P = window.__frontier.player; P.cam.yaw = h + s.yaw; P.cam.pitch = s.pitch; P.cam.dist = s.dist; P.cam.cur = s.dist; }, [L.shot, r.heading]);
      await p.waitForTimeout(1200);
      const cost = await p.evaluate(() => { const F = window.__frontier; F.renderer.render(F.scene, F.camera); const i = F.renderer.info; return { triangles: i.render.triangles, drawCalls: i.render.calls }; });
      await shot(String(i + 1).padStart(2, '0') + '-' + L.name);
      report.legs.push({ name: L.name, arrived: r.arrived, goal: L.goal, at: r.at, metres: r.metres, seconds: +(r.ms / 1000).toFixed(1), frames: r.frames, fps: r.fps, triangles: cost.triangles, drawCalls: cost.drawCalls });
      console.error('leg ' + L.name + ': ' + (r.arrived ? 'arrived' : 'DID NOT ARRIVE') + ' at ' + r.at + ', ' + r.fps + ' fps');
    }
  } catch (e) { report.pageErrors.push('driver: ' + String(e && e.message || e).slice(0, 300)); }
  report.totalSeconds = Math.round((Date.now() - t00) / 1000);
  report.note = 'Speeds are software graphics on a busy machine: they rank costs between versions and say nothing of a graphics card or a phone. Nothing here was tried on a phone.';
  if (report.browserCrashed) report.pageErrors = report.pageErrors.filter((e) => !/Target crashed|Target page, context or browser has been closed/.test(e));
  report.ok = !report.browserCrashed && report.pageErrors.length === 0 && report.legs.length === LEGS.length && report.legs.every((l) => l.arrived);
  console.log(JSON.stringify(report, null, 1));
  await b.close().catch(() => {}); server.close(); process.exit(report.ok ? 0 : report.browserCrashed ? 3 : 1);
});
