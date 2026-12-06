// The Webcam tile's sending, end to end over the internet (node tests/webcam-live.cjs): one browser page sends a moving
// picture with the engine's VRE.streamer (part 44), a second opens webcam.html with its code, and the picture must
// arrive and keep moving; then the sender switches what it shows and the receiver follows. Then the real home (with the
// quick set's stand-in camera) sends its camera and its view, and the home's pictures a second are measured while it does. It uses the real public
// introduction service (PeerJS), so it needs the internet; it is not in the quick set or on GitHub.
'use strict';
const { chromium } = require('playwright'), http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), { execSync } = require('child_process');
function threeJs() { const dir = path.join(os.tmpdir(), 'vr-run-three'), file = path.join(dir, 'package/build/three.min.js'); if (!fs.existsSync(file)) { fs.mkdirSync(dir, { recursive: true }); execSync('npm pack three@0.128.0 --silent && tar xzf three-0.128.0.tgz', { cwd: dir, stdio: 'ignore' }); } return file; }
const root = path.join(__dirname, '..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((q, r) => { const f = path.join(root, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); } r.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r); });
let bad = 0; const ok = (what, cond, got) => { console.log((cond ? 'ok   ' : 'FAIL ') + what + (got != null ? '  (' + got + ')' : '')); if (!cond) bad++; };
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r)); const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch(); const ctx = await browser.newContext();
  const send = await ctx.newPage(), recv = await ctx.newPage();
  await send.goto(base + '/webcam.html'); // (any page of the site: the sender's code is put in by hand below)
  const part = fs.readFileSync(path.join(root, 'v2/src/parts/44-stream.js'), 'utf8');
  const code = await send.evaluate(async (src) => {
    document.body.innerHTML = ''; const cv = document.createElement('canvas'); cv.width = 640; cv.height = 360; document.body.appendChild(cv); const g = cv.getContext('2d'); let t = 0;
    setInterval(() => { t++; g.fillStyle = '#204060'; g.fillRect(0, 0, 640, 360); g.fillStyle = '#f0c040'; g.fillRect(20 + (t * 4) % 260, 150, 40, 40); g.fillStyle = '#40c080'; g.fillRect(340 + (t * 4) % 260, 150, 40, 40); }, 40);
    const VRE = { store: { get: (k, d) => d, set() {} } }; new Function('VRE', src)(VRE);
    const cam = cv.captureStream(24); // (a stand-in for the camera: a stream of its own)
    window.S = VRE.streamer({ camera: () => cam, canvas: () => cv, stereo: () => true, turn: () => window.__turn || 0 });
    await S.start(); for (let i = 0; i < 60 && S.state !== 'waiting'; i++) await new Promise((r) => setTimeout(r, 250));
    return S.state === 'waiting' ? S.code : 'state ' + S.state + ' ' + S.err;
  }, part);
  ok('the sender starts and waits with a six-figure code', /^\d{6}$/.test(code), code);
  if (!/^\d{6}$/.test(code)) { await browser.close(); server.close(); process.exit(1); }
  const waitAsk = async (page, what) => { for (let i = 0; i < 120; i++) { if (await page.evaluate(() => !!S.asking)) return true; await new Promise((r) => setTimeout(r, 250)); } return false; };
  await recv.goto(base + '/webcam.html?code=' + code);
  ok('a PC that joins is held, and the phone is asking', await waitAsk(send), 'asking');
  await new Promise((r) => setTimeout(r, 3000));
  const pre = { w: await recv.evaluate(() => document.getElementById('v').videoWidth), s: await send.evaluate(() => ({ state: S.state, viewers: S.viewers })) };
  ok('no picture reaches the PC before allow', pre.w === 0 && pre.s.state === 'waiting' && pre.s.viewers === 0, JSON.stringify(pre));
  await send.evaluate(() => S.refuse()); await new Promise((r) => setTimeout(r, 3000));
  const ref = { a: await send.evaluate(() => S.asking), w: await recv.evaluate(() => document.getElementById('v').videoWidth), v: await send.evaluate(() => S.viewers) };
  ok('refuse closes the connection', ref.a === null && ref.w === 0 && ref.v === 0, JSON.stringify(ref));
  const refusedSays = await recv.evaluate(async () => { await new Promise((r) => setTimeout(r, 1500)); return document.getElementById('status').textContent; });
  ok('2.99.1: the refused PC is told so, and stops trying', /refused this PC/.test(refusedSays), refusedSays);
  await recv.evaluate(() => localStorage.removeItem('vrWebcamPc')); await recv.reload(); // (a new PC identity: the refused one stays refused)
  await waitAsk(send); await send.evaluate(() => { window.__asks = 0; window.__recvId = S.asking && S.asking.id; const prev = S.onAsk; S.onAsk = (x) => { window.__asks++; if (prev) prev(x); }; S.allow(); }); /* (__recvId: this PC's kept name, for the two-copies check, 2.99.12) */
  const asksAfter = await send.evaluate(async () => { await new Promise((r) => setTimeout(r, 20000)); return { asks: window.__asks, asking: !!S.asking, state: S.state }; });
  ok('2.99.1: once allowed, the phone is not asked again (20 seconds)', asksAfter.asks === 0 && !asksAfter.asking && asksAfter.state === 'sending', JSON.stringify(asksAfter));
  await recv.evaluate(() => document.getElementById('f').requestSubmit()); // (the PC's connection drops and it joins again)
  const back = await send.evaluate(async () => { for (let i = 0; i < 60 && S.state !== 'sending'; i++) await new Promise((r) => setTimeout(r, 250)); await new Promise((r) => setTimeout(r, 4000)); return { asks: window.__asks, state: S.state }; });
  const backPic = await recv.evaluate(async () => { const v = document.getElementById('v'); for (let i = 0; i < 60 && !(v.videoWidth > 0); i++) await new Promise((r) => setTimeout(r, 250)); return v.videoWidth; });
  ok('2.99.1: an allowed PC that joins again is let straight back in, not asked about, and the picture comes back', back.asks === 0 && back.state === 'sending' && backPic > 0, JSON.stringify([back, backPic]));
  await recv.reload(); // (the same PC reloads its page: it keeps its name)
  const back2 = await send.evaluate(async () => { await new Promise((r) => setTimeout(r, 2000)); for (let i = 0; i < 160 && S.state !== 'sending'; i++) await new Promise((r) => setTimeout(r, 250)); return { asks: window.__asks, state: S.state }; });
  const backPic2 = await recv.evaluate(async () => { const v = document.getElementById('v'); for (let i = 0; i < 160 && !(v.videoWidth > 0); i++) await new Promise((r) => setTimeout(r, 250)); return v.videoWidth; });
  ok('2.99.1: the allowed PC reloading its page is let back in without asking', back2.asks === 0 && back2.state === 'sending' && backPic2 > 0, JSON.stringify([back2, backPic2]));
  const got = await recv.evaluate(async () => { const v = document.getElementById('v'); for (let i = 0; i < 120 && !(v.videoWidth > 0); i++) await new Promise((r) => setTimeout(r, 250)); for (let i = 0; i < 40 && v.videoWidth < 640; i++) await new Promise((r) => setTimeout(r, 250)); /* (a connection starts small and grows: up to 10 s for full size) */ const a = v.currentTime; await new Promise((r) => setTimeout(r, 1500)); return { w: v.videoWidth, h: v.videoHeight, moving: v.currentTime > a, status: document.getElementById('status').textContent }; });
  ok('the receiver page gets the picture, 640 by 360, and it keeps moving', got.w === 640 && got.h === 360 && got.moving, JSON.stringify(got));
  const hid = await recv.evaluate(async () => { await new Promise((r) => setTimeout(r, 4000)); return { away: document.getElementById('panel').classList.contains('away'), opacity: getComputedStyle(document.getElementById('panel')).opacity }; });
  ok('2.98.1: once the picture is coming, the code box goes away', hid.away && +hid.opacity < 0.05, JSON.stringify(hid));
  await recv.mouse.move(200, 200); await recv.mouse.move(400, 300);
  const afterMouse = await recv.evaluate(async () => { await new Promise((r) => setTimeout(r, 600)); return document.getElementById('panel').classList.contains('away'); });
  ok('2.99.2: moving the mouse does not bring the code box back (no flashing over the picture)', afterMouse === true, afterMouse);
  const shown0 = await recv.evaluate(() => window.__shown);
  await send.evaluate(() => { window.__turn = 90; }); // (the phone's camera picture turned a quarter from the room)
  const shown1 = await recv.evaluate(async () => { await new Promise((r) => setTimeout(r, 2500)); return window.__shown; });
  ok('2.98.1: a landscape picture is shown level (0), and when the phone says its picture is turned 90 degrees the PC turns it back (270), on its side', shown0.r === 0 && shown0.w > shown0.h && shown1.r === 270 && shown1.h > shown1.w, JSON.stringify([shown0, shown1]));
  const shown2 = await recv.evaluate(async () => { document.getElementById('rot').click(); await new Promise((r) => setTimeout(r, 300)); return [window.__shown.r, localStorage.getItem('vrWebcamRot-' + new URLSearchParams(location.search).get('code'))]; });
  ok('2.98.1: Rotate turns it a quarter more (to 0) and the choice is kept for this code', shown2[0] === 0 && shown2[1] === '0', JSON.stringify(shown2));
  await recv.evaluate(() => { localStorage.clear(); }); await send.evaluate(() => { window.__turn = 0; });
  const st = await send.evaluate(() => ({ state: S.state, viewers: S.viewers }));
  ok('the sender says it is sending (one PC, which joined three times: first, after a dropped connection, after a reload)', st.state === 'sending' && st.viewers === 3, JSON.stringify(st));
  await send.evaluate(() => S.setShow('view'));
  const mode = await recv.evaluate(async () => { await new Promise((r) => setTimeout(r, 1500)); const c = document.getElementById('c'), g = c.getContext('2d'); const W = c.width, H = c.height;
    // (with the view, two eyes side by side, only the left one is shown: the yellow square's colour, never the green one's)
    let yellow = 0, green = 0; const d = g.getImageData(0, 0, W, H).data; for (let i = 0; i < d.length; i += 16) { if (d[i] > 200 && d[i + 1] > 160 && d[i + 2] < 100) yellow++; if (d[i] < 100 && d[i + 1] > 160 && d[i + 2] > 100) green++; } return { yellow, green }; });
  ok('switched to the view (two eyes side by side): the receiver shows the left eye only', mode.yellow > 0 && mode.green === 0, JSON.stringify(mode));
  await recv.keyboard.press('Escape');
  const esc = await recv.evaluate(async () => { await new Promise((r) => setTimeout(r, 300)); return { away: document.getElementById('panel').classList.contains('away'), says: document.getElementById('status').textContent, pic: !!document.getElementById('v').srcObject }; });
  const escPhone = await send.evaluate(async () => { for (let i = 0; i < 40 && S.state === 'sending'; i++) await new Promise((r) => setTimeout(r, 250)); await new Promise((r) => setTimeout(r, 6000)); return { state: S.state, asking: !!S.asking }; });
  ok('2.99.2: Esc stops watching: the box is back, it says so, the picture is gone, and the phone goes back to waiting (no trying again)', !esc.away && /Stopped watching/.test(esc.says) && !esc.pic && escPhone.state === 'waiting' && !escPhone.asking, JSON.stringify([esc, escPhone]));
  // ---- (2.99.13) no route between the PC and the phone (different networks, a guest Wi-Fi): the phone is found through
  // the introduction service, but no direct connection can open, so it never asks to allow. The page said only
  // "Connecting to the phone..." for ever (OBS, 5 Dec 2026). Here its route-finding is given no way through; it must say
  // so plainly within about 20 s, with a details line, and the phone must not have been asked.
  { const asks0 = await send.evaluate(() => S.asks), recv3 = await ctx.newPage(), seen = [];
    await recv3.addInitScript(() => { window.__webcamIce = { iceServers: [], iceTransportPolicy: 'relay' }; localStorage.removeItem('vrWebcamPc'); });
    await recv3.goto(base + '/webcam.html?code=' + code);
    let told = false; for (let i = 0; i < 140 && !told; i++) { const st = await recv3.evaluate(() => ({ s: document.getElementById('status').textContent, d: document.getElementById('detail').textContent, n: window.__noRoute || 0 })); if (!seen.includes(st.s)) seen.push(st.s); told = st.n > 0 && /cannot get through/.test(st.s) && /Route:/.test(st.d); if (!told) await new Promise((r) => setTimeout(r, 250)); }
    const det = await recv3.evaluate(() => document.getElementById('detail').textContent), asks1 = await send.evaluate(() => ({ asks: S.asks, asking: !!S.asking }));
    ok('2.99.13: with no route between them, the PC page says the picture cannot get through, with a details line, and the phone was never asked', told && asks1.asks === asks0 && !asks1.asking, JSON.stringify({ seen, det, asks: asks1.asks - asks0 }));
    await recv3.close(); await new Promise((r) => setTimeout(r, 1500)); }
  // ---- (2.99.12) a second copy of the PC page sharing the first one's store, and so its kept name, as two OBS browser
  // sources do: it waited without a word ("Connecting to the phone..."), 5 Dec 2026. It must say the name is in use, then
  // take a name of its own and reach the phone. (The first copy still holds the name: Esc stops watching, not its name.)
  { const firstId = await send.evaluate(() => window.__recvId); await send.evaluate((id) => localStorage.setItem('vrWebcamPc', id), firstId);
    const recv2 = await ctx.newPage(), seen = []; await recv2.goto(base + '/webcam.html?code=' + code);
    let reached = false; for (let i = 0; i < 160 && !reached; i++) { const said = await recv2.evaluate(() => document.getElementById('status').textContent); if (!seen.includes(said)) seen.push(said); reached = await send.evaluate(() => !!S.asking); if (!reached) await new Promise((r) => setTimeout(r, 250)); }
    const askId = await send.evaluate(() => S.asking && S.asking.id);
    ok('2.99.12: a second copy of the PC page with the same kept name says the name is in use, then takes one of its own and reaches the phone', reached && seen.some((t) => /still in use/.test(t)) && !!askId && askId !== firstId, JSON.stringify({ seen, own: askId !== firstId }));
    await send.evaluate(() => S.refuse()); await recv2.close(); }
  await send.evaluate(() => S.stop());
  const nc = await send.evaluate(() => { const a = S.code, b = S.newCode(); return { a, b, now: S.code }; });
  ok('newCode gives a different six-figure code', /^\d{6}$/.test(nc.b) && nc.b !== nc.a && nc.now === nc.b, JSON.stringify(nc));
  const after = await recv.evaluate(async () => { await new Promise((r) => setTimeout(r, 3000)); return document.getElementById('status').textContent; });
  ok('when the sender stops, the receiver says so and waits', /stopped|waiting|No phone/i.test(after), after);
  await browser.close();

  // ---- the real home (the quick set's stand-ins: a made-up camera, a stand-in hand finder), sending to webcam.html ----
  const b2 = await chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
  const c2 = await b2.newContext({ viewport: { width: 852, height: 393 }, deviceScaleFactor: 1, permissions: ['camera'] }), home = await c2.newPage(), pc = await c2.newPage();
  const errs = []; home.on('pageerror', (e) => errs.push(e.message));
  await home.route('**/three.min.js', (r) => r.fulfill({ path: threeJs(), contentType: 'text/javascript' }));
  await home.route('**/vision_bundle.mjs*', (r) => r.fulfill({ path: path.join(__dirname, 'fake-hands-v2.mjs'), contentType: 'text/javascript' }));
  await home.addInitScript(() => { try { delete DeviceOrientationEvent.requestPermission; } catch (e) {} window.__fake = { on: false, pinch: false }; });
  await home.goto(base + '/home.html', { waitUntil: 'load' });
  await home.waitForFunction(() => document.getElementById('go') && window.VRE && window.__home && window.__home.home, null, { timeout: 30000 });
  await home.click('#go'); await home.waitForFunction(() => window.__home.sh.S.on && !window.__home.sh.S.counting, null, { timeout: 30000 }); await home.waitForTimeout(1500);
  const fps = () => home.evaluate(() => new Promise((r) => { let n = 0; const t0 = performance.now(); const f = (t) => { n++; if (t - t0 < 4000) requestAnimationFrame(f); else r(+(1000 * n / (t - t0)).toFixed(1)); }; requestAnimationFrame(f); }));
  const off = await fps();
  const hcode = await home.evaluate(async () => { const K = window.__home; K.APPS.webcam(); const S = K.CAM.s; S.setShow('camera'); await S.start(); for (let i = 0; i < 60 && S.state !== 'waiting'; i++) await new Promise((r) => setTimeout(r, 250)); return S.state === 'waiting' ? S.code : S.state + ' ' + S.err; });
  ok('the home: the Webcam tile opens its window, and Start gives a code', /^\d{6}$/.test(hcode), hcode);
  await home.evaluate(() => window.__home.wins.get('webcam').close());
  await pc.goto(base + '/webcam.html?code=' + hcode);
  const asked = await home.evaluate(async () => { const K = window.__home; for (let i = 0; i < 120 && !(K.CAM.s.asking); i++) await new Promise((r) => setTimeout(r, 250)); return { asking: !!K.CAM.s.asking, win: !!K.wins.get('webcam'), sign: K.CAM.sign.visible }; });
  ok('the home: a PC asking opens the Webcam window by itself, and the sign is not showing yet', asked.asking && asked.win && !asked.sign, JSON.stringify(asked));
  await home.evaluate(() => window.__home.CAM.s.allow());
  const pic = () => pc.evaluate(async () => { const v = document.getElementById('v'); for (let i = 0; i < 60 && !(v.videoWidth > 0); i++) await new Promise((r) => setTimeout(r, 250)); await new Promise((r) => setTimeout(r, 2500)); const c = document.createElement('canvas'); c.width = 64; c.height = 36; const g = c.getContext('2d'); g.drawImage(v, 0, 0, 64, 36); const d = g.getImageData(0, 0, 64, 36).data; let lit = 0, sum = 0; for (let i = 0; i < d.length; i += 4) { const l = d[i] + d[i + 1] + d[i + 2]; sum += l; if (l > 30) lit++; } return { size: v.videoWidth + 'x' + v.videoHeight, lit: +(lit / 2304).toFixed(2), mean: Math.round(sum / 2304 / 3) }; });
  const cam = await pic();
  const sign = await home.evaluate(() => { const K = window.__home; return { vis: K.CAM.sign.visible, onView: K.CAM.sign.parent === K.sh.camera }; });
  ok('the home: the sign shows while sending, fixed to the view', sign.vis && sign.onView, JSON.stringify(sign));
  const sendingCam = await fps();
  console.log('note measured: pictures a second in the home, ' + off + ' before and ' + sendingCam + ' while sending the camera (here the PC page decodes on the same machine and video is encoded in software; a phone encodes in hardware)');
  ok('the PC page shows the phone camera picture (the stand-in camera is a coloured test picture)', /^\d+x\d+$/.test(cam.size) && cam.size !== '0x0' && cam.lit > 0.5, JSON.stringify(cam));
  await home.evaluate(() => window.__home.CAM.s.setShow('view'));
  const view = await pic();
  const sending = await fps();
  ok('switched to what you see: the PC page shows the home drawing (not black)', view.size !== '0x0' && view.lit > 0.3, JSON.stringify(view));
  console.log('note measured: ' + sending + ' a second while sending what you see');
  // ---- (2.99.14) a game playing inside the home: what you see is the game. The view was the home's own drawing, which
  // stops while a game has the phone, so the PC was sent a still of the home (5 Dec 2026, measured: no change at all).
  { const snap = () => pc.evaluate(async () => { await new Promise((r) => setTimeout(r, 2500)); const v = document.getElementById('v'), c = document.createElement('canvas'); c.width = 32; c.height = 18; const g = c.getContext('2d'); g.drawImage(v, 0, 0, 32, 18); return Array.from(g.getImageData(0, 0, 32, 18).data); });
    const diff = (a, b) => { let t = 0; for (let i = 0; i < a.length; i++) t += Math.abs(a[i] - b[i]); return +(t / a.length).toFixed(1); };
    const before = await snap();
    await home.evaluate((u) => window.__home.sh.play(u), base + '/apps/sail/index.html'); /* (this server does not give a folder's own page) */
    await home.waitForFunction(() => window.__home.sh.S.game && window.__home.sh.S.game.shown, null, { timeout: 30000 }).catch(() => {});
    const during = await snap(), light = (a) => { let t = 0; for (let i = 0; i < a.length; i += 4) t += (a[i] + a[i + 1] + a[i + 2]) / 3; return Math.round(t / (a.length / 4)); }; /* (a game's 3D drawing cannot be read back once shown, so it is judged by its look: Sailing is a light paper page, the home is dark) */
    ok('2.99.14: while a game plays, what you see sent to the PC is the game, not a still of the home', diff(before, during) > 40 && light(during) > 170 && light(before) < 90, JSON.stringify({ fromHome: diff(before, during), lightHome: light(before), lightGame: light(during) }));
    await home.evaluate(() => window.VRE_HOST && window.VRE_HOST.back()); await home.waitForTimeout(1500);
    const after = await snap();
    ok('2.99.14: back home, the PC is sent the home again', diff(after, during) > 40 && diff(after, before) < diff(after, during) / 3, JSON.stringify({ fromGame: diff(after, during), fromHome: diff(after, before) }));
  }
  await home.evaluate(() => window.__home.CAM.s.stop());
  ok('the home: the sign goes away after stop', await home.evaluate(() => window.__home.CAM.sign.visible === false));
  const line = await home.evaluate(() => { window.__home.report(); return document.getElementById('report').textContent; }).then((t) => t.split(String.fromCharCode(10)).find((l) => l.startsWith('Webcam:')) || '');
  ok('2.99.7: the report Webcam line counts the asks, allows and refusals, and the late pictures while sending', /asked to allow a PC \d+ times \(allowed \d+, refused \d+\); pictures late while sending \d+% \(\d+ of \d+\)/.test(line), line);
  ok('no error on the home page', errs.length === 0, errs.slice(0, 3).join(' | '));
  await b2.close(); server.close();
  console.log(bad ? bad + ' FAILED' : 'all passed'); process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
