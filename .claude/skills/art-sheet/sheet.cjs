// The art sheet: a picture of every tile of the home in every style, and the view as the headset shows it.
//   node .claude/skills/art-sheet/sheet.cjs                     pictures of this checkout, as it is now
//   node .claude/skills/art-sheet/sheet.cjs --before <git ref>  the same of <ref> too, and both side by side
//   --out <folder>   where to write them (else a folder in the system's temporary files; the path is printed)
// It writes now-sheet.png and now-view.png (and before-sheet.png, before-view.png and compare.png with --before).
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), { execSync } = require('child_process');
const REPO = path.join(__dirname, '../../..'), arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const OUT = path.resolve(arg('--out') || path.join(os.tmpdir(), 'vr-art-sheet')), BEFORE = arg('--before');
fs.mkdirSync(OUT, { recursive: true });
function threeJs() { const dir = path.join(os.tmpdir(), 'vr-run-three'), file = path.join(dir, 'package/build/three.min.js'); if (!fs.existsSync(file)) { fs.mkdirSync(dir, { recursive: true }); execSync('npm pack three@0.128.0 --silent && tar xzf three-0.128.0.tgz', { cwd: dir, stdio: 'ignore' }); } return file; }
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.woff2': 'font/woff2' };
const serve = (root) => new Promise((ok) => { const s = http.createServer((req, res) => { let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(root, p); if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); }); s.listen(0, '127.0.0.1', () => ok(s)); });
async function shoot(browser, root, name) {
  const server = await serve(root), base = 'http://127.0.0.1:' + server.address().port;
  const ctx = await browser.newContext({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 2, permissions: ['camera'] }), page = await ctx.newPage(), errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/three.min.js', (r) => r.fulfill({ path: threeJs(), contentType: 'text/javascript' }));
  await page.route('**/vision_bundle.mjs*', (r) => r.fulfill({ path: path.join(REPO, 'tests/fake-hands-v2.mjs'), contentType: 'text/javascript' }));
  await page.addInitScript(() => { try { delete DeviceOrientationEvent.requestPermission; } catch (e) {} window.__fake = { on: false, pinch: false }; });
  await page.goto(base + '/home.html', { waitUntil: 'load' });
  await page.waitForFunction(() => document.getElementById('go') && window.VRE && window.__home && window.__home.home, null, { timeout: 20000 });
  await page.click('#go'); await page.waitForFunction(() => window.__home.sh.S.on && !window.__home.sh.S.counting, null, { timeout: 20000 }); await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(OUT, name + '-view.png') });
  const png = await page.evaluate(() => {
    const K = window.__home, names = VRE.styleNames, was = VRE.styleName, cols = 6, s = 0.5, W = 600 * s, H = 420 * s, ics = K.home.icons, rows = Math.ceil(ics.length / cols);
    const out = document.createElement('canvas'); out.width = cols * W; out.height = names.length * (rows * H + 40); const x = out.getContext('2d');
    x.fillStyle = '#2a2f38'; x.fillRect(0, 0, out.width, out.height);
    names.forEach((n, k) => { VRE.setStyle(n); K.home.restyle(); const y0 = k * (rows * H + 40); x.fillStyle = '#fff'; x.font = '24px sans-serif'; x.fillText(VRE.style.label, 8, y0 + 28); ics.forEach((ic, i) => x.drawImage(ic.mesh.material.map.image, (i % cols) * W, y0 + 40 + Math.floor(i / cols) * H, W, H)); });
    VRE.setStyle(was); K.home.restyle(); return out.toDataURL('image/png');
  });
  fs.writeFileSync(path.join(OUT, name + '-sheet.png'), Buffer.from(png.split(',')[1], 'base64'));
  await ctx.close(); server.close();
  if (errors.length) console.log(name + ': errors on the page: ' + errors.join(' | '));
  return png;
}
(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const now = await shoot(browser, REPO, 'now');
  if (BEFORE) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'vr-art-before-'));
    execSync('git archive ' + JSON.stringify(BEFORE) + ' | tar -x -C ' + JSON.stringify(dir), { cwd: REPO, stdio: ['ignore', 'ignore', 'inherit'], shell: '/bin/bash' });
    const before = await shoot(browser, dir, 'before');
    fs.rmSync(dir, { recursive: true, force: true });
    const page = await browser.newPage();
    const both = await page.evaluate(async ([a, b]) => { const load = (u) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i); i.src = u; }); const [A, B] = await Promise.all([load(a), load(b)]); const c = document.createElement('canvas'); c.width = A.width + B.width + 40; c.height = Math.max(A.height, B.height) + 60; const x = c.getContext('2d'); x.fillStyle = '#15181e'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#fff'; x.font = 'bold 40px sans-serif'; x.fillText('Before', 10, 44); x.fillText('Now', A.width + 50, 44); x.drawImage(A, 0, 60); x.drawImage(B, A.width + 40, 60); return c.toDataURL('image/png'); }, [before, now]);
    fs.writeFileSync(path.join(OUT, 'compare.png'), Buffer.from(both.split(',')[1], 'base64'));
  }
  await browser.close();
  console.log('art sheet written to ' + OUT + ': ' + fs.readdirSync(OUT).filter((f) => f.endsWith('.png')).join(', '));
})().catch((e) => { console.error(e); process.exit(1); });
