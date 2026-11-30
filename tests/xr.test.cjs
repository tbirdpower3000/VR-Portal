// Checks for xr.html, the XR and LiDAR probe.   node tests/xr.test.cjs
// A desktop browser has no AR, so two things are checked: that the page says so plainly and does nothing wrong; and,
// with a made-up XR browser in its place, that it opens the view, reads the depth, the hit-test distance and the
// surfaces, falls back when depth is refused, and writes what it found. It cannot stand in for a real XR browser.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium } = require('playwright');
const root = path.join(__dirname, '..'), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.woff2': 'font/woff2' };
let pass = 0, fail = 0;
const ok = (what, cond, got) => { if (cond) { pass++; console.log('  ok   ' + what); } else { fail++; console.log('  FAIL ' + what + (got ? '  (got ' + got + ')' : '')); } };
// the made-up XR browser: an AR session whose middle of the view is 1.5 m off by depth and 2 m off by hit-test, with three surfaces
const FAKE = (opt) => {
  window.XRWebGLLayer = function () { this.framebuffer = null; };
  window.__asked = [];
  const fake = {
    isSessionSupported: async (m) => m === 'immersive-ar',
    requestSession: async (mode, init) => {
      window.__asked.push({ mode, features: init.optionalFeatures, depth: !!init.depthSensing });
      if (opt.noDepth && init.depthSensing) throw new Error('depth-sensing is not supported');
      if (opt.nothing) throw new Error('not allowed');
      const ends = [], depth = !!init.depthSensing;
      const frame = { getViewerPose: () => ({ views: [{}] }), getHitTestResults: () => [{ getPose: () => ({ transform: { position: { x: 0, y: 0, z: -2 } } }) }], detectedPlanes: new Set([1, 2, 3]) };
      if (depth) frame.getDepthInformation = () => ({ width: 256, height: 192, getDepthInMeters: () => 1.5 });
      const s = { enabledFeatures: depth ? ['hit-test', 'depth-sensing', 'plane-detection'] : ['hit-test', 'plane-detection'], depthUsage: depth ? 'cpu-optimized' : undefined, depthDataFormat: depth ? 'luminance-alpha' : undefined,
        renderState: { baseLayer: null }, updateRenderState() {}, requestReferenceSpace: async () => ({}), requestHitTestSource: async () => ({}),
        requestAnimationFrame: (cb) => setTimeout(() => cb(performance.now(), frame), 16), addEventListener: (n, f) => { if (n === 'end') ends.push(f); }, end() { ends.forEach((f) => f()); } };
      return s;
    },
  };
  Object.defineProperty(navigator, 'xr', { value: fake, configurable: true }); // (a browser's own navigator.xr cannot simply be assigned over)
};
(async () => {
  const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port, browser = await chromium.launch(), errors = [];
  const page = async (init, arg) => { const p = await browser.newPage(); p.on('pageerror', (e) => errors.push(e.message)); if (init) await p.addInitScript(init, arg); await p.goto(base + '/xr.html?secs=1', { waitUntil: 'load' }); await p.waitForFunction(() => window.__xr && !/Checking what/.test(document.getElementById('report').textContent)); return p; };
  try {
    console.log('1. a browser with no AR');
    const p1 = await page(() => { try { Object.defineProperty(navigator, 'xr', { value: undefined, configurable: true }); } catch (e) {} });
    const r1 = await p1.evaluate(() => ({ text: document.getElementById('report').textContent, off: document.getElementById('start').disabled }));
    ok('where there is no XR the page says so in plain words and Start cannot be pressed', /navigator\.xr\): NOT present/.test(r1.text) && /no XR here/.test(r1.text) && r1.off === true, r1.text.slice(0, 200));
    await p1.close();

    console.log('2. an XR browser that gives depth, hit-test and surfaces');
    const p2 = await page(FAKE, {});
    const b2 = await p2.evaluate(() => ({ text: document.getElementById('report').textContent, off: document.getElementById('start').disabled }));
    ok('it reports which views the browser offers before anything is opened', /immersive-ar yes/.test(b2.text) && /immersive-vr no/.test(b2.text) && /press Start/.test(b2.text) && b2.off === false, b2.text.slice(0, 300));
    await p2.click('#start'); await p2.waitForFunction(() => /Done\./.test(document.getElementById('say').textContent), null, { timeout: 15000 });
    const r2 = await p2.evaluate(() => ({ text: document.getElementById('report').textContent, asked: window.__asked, run: window.__xr.P.run, live: document.getElementById('live').hidden }));
    ok('Start opens the AR view asking for depth first, measures, and closes it by itself when the time is up', r2.asked.length === 1 && r2.asked[0].mode === 'immersive-ar' && r2.asked[0].depth === true && r2.asked[0].features.includes('depth-sensing') && r2.run.started && r2.run.frames > 10 && r2.live === true, JSON.stringify(r2.asked));
    ok('the report gives the depth of the middle of the view (1.50 m, 256 by 192 points), the hit-test distance (2.00 m), three surfaces, what was granted, and says the home can be given real distances', /Depth \(the LiDAR, if this is it\): YES: \d+ readings, 256 by 192 points, as cpu-optimized luminance-alpha; the middle of the view was 1\.50 m/.test(r2.text) && /hit-test[^\n]*2\.00 m/.test(r2.text) && /Flat surfaces found: up to 3/.test(r2.text) && /Granted: hit-test, depth-sensing, plane-detection/.test(r2.text) && /depth works/.test(r2.text), r2.text.slice(0, 900));
    await p2.close();

    console.log('3. an XR browser that refuses depth');
    const p3 = await page(FAKE, { noDepth: true });
    await p3.click('#start'); await p3.waitForFunction(() => /Done\./.test(document.getElementById('say').textContent), null, { timeout: 15000 });
    const r3 = await p3.evaluate(() => ({ text: document.getElementById('report').textContent, asked: window.__asked }));
    ok('refused depth, it asks again without it and still measures by hit-test; the report says depth gave no readings, that the first try was refused, and that things can still be placed on real surfaces', r3.asked.length === 2 && r3.asked[1].depth === false && /Depth[^\n]*no readings/.test(r3.text) && /first tries refused/.test(r3.text) && /hit-test[^\n]*2\.00 m/.test(r3.text) && /distances by hit-test work/.test(r3.text), r3.text.slice(0, 900));
    await p3.close();

    console.log('4. an XR browser that will not open a view at all');
    const p4 = await page(FAKE, { nothing: true });
    await p4.click('#start'); await p4.waitForFunction(() => /would not open/.test(document.getElementById('say').textContent), null, { timeout: 15000 });
    const r4 = await p4.evaluate(() => ({ text: document.getElementById('report').textContent, n: window.__asked.length, off: document.getElementById('start').disabled }));
    ok('if no view will open, every way is tried, the browser\'s own reasons are given, and Start can be pressed again', r4.n === 5 && /did NOT open: immersive-ar with depth: not allowed/.test(r4.text) && /the AR view would not open/.test(r4.text) && r4.off === false, r4.text.slice(0, 500));
    await p4.close();
  } catch (e) { fail++; console.log('  FAIL ' + (e && e.stack || e)); }
  ok('no errors on the page', errors.length === 0, errors.join(' | '));
  await browser.close(); server.close();
  console.log(`\n${pass} of ${pass + fail} checks passed.`);
  process.exit(fail ? 1 : 0);
})();
