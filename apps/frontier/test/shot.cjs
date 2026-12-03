// A picture of Copper Creek from a given place, for looking at a change (software graphics: slow, and it says nothing
// of speed on a real graphics card).
//   node apps/frontier/test/shot.cjs out.png x y z yaw pitch dist [quality: low|medium|high] [--wait ms] [--eval "js run in the page first"]
// x y z: where the cowboy stands; yaw: the way the camera looks (0 looks towards -z, i.e. into the saloon from the door);
// pitch: up/down (0.15 is a little above); dist: camera distance behind him. Prints feature errors and page errors.
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../..'), a = process.argv.slice(2), out = a[0], [x, y, z, yaw, pitch, dist] = a.slice(1, 7).map(Number), q = a[7] && !a[7].startsWith('--') ? a[7] : 'medium';
const opt = (k) => { const i = a.indexOf(k); return i > 0 ? a[i + 1] : null; }, WAIT = +(opt('--wait') || 3000), EVAL = opt('--eval');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.ttf': 'font/ttf', '.woff2': 'font/woff2' };
const server = http.createServer((qq, s) => { let p = decodeURIComponent(qq.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
server.listen(0, '127.0.0.1', async () => {
  const b = await chromium.launch({ headless: !process.env.CC_GPU, args: [...(process.env.CC_GPU === 'win' ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : process.env.CC_GPU === 'mac' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']), '--autoplay-policy=no-user-gesture-required'] }), p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage(), errs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error') errs.push(m.text().slice(0, 200)); });
  await p.addInitScript((q) => { try { localStorage.clear(); localStorage.setItem('copperCreek:quality', JSON.stringify(q)); } catch (e) {} }, q);
  await p.goto('http://127.0.0.1:' + server.address().port + '/apps/frontier/', { waitUntil: 'load' });
  await p.waitForFunction(() => window.__frontier && window.__frontier.S.frames > 5, null, { timeout: 120000 });
  await p.evaluate(() => window.__frontier.featuresReady); await p.click('#play').catch(() => {}); await p.evaluate(() => { document.getElementById('hint').hidden = true; window.__frontier.auto = false; });
  if (EVAL) await p.evaluate(EVAL);
  await p.evaluate(([x, y, z, yaw, pitch, dist]) => { const P = window.__frontier.player; if (!isNaN(x)) P.position.set(x, y, z); if (!isNaN(yaw)) P.cam.yaw = yaw; if (!isNaN(pitch)) P.cam.pitch = pitch; if (!isNaN(dist)) { P.cam.dist = dist; P.cam.cur = dist; } }, [x, y, z, yaw, pitch, dist]);
  await p.waitForTimeout(WAIT); await p.screenshot({ path: out, timeout: 240000 });
  console.log(JSON.stringify({ featureErrors: await p.evaluate(() => window.__frontier.featureErrors), feats: await p.evaluate(() => window.__frontier.feats.map((f) => f.name)), errors: errs }));
  await b.close(); server.close();
});
