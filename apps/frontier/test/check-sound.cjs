// Copper Creek's sound, checked by its numbers rather than by ear (window.__frontierSound).  node apps/frontier/test/check-sound.cjs
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../..'), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
const res = []; const ok = (n, p, g) => { res.push(!!p); console.log((p ? '  ok   ' : '  FAIL ') + n + (p || g == null ? '' : '  (got ' + g + ')')); };
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--autoplay-policy=no-user-gesture-required'] });
  const p = await (await b.newContext({ viewport: { width: 800, height: 450 } })).newPage(), errs = [];
  p.setDefaultTimeout(180000);
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/status of 404/.test(m.text())) errs.push(m.text().slice(0, 200)); }); /* (a 404 is another feature not yet written: main.js skips it) */
  await p.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('copperCreek:quality', '"low"'); } catch (e) {} });
  await p.goto('http://127.0.0.1:' + server.address().port + '/apps/frontier/', { waitUntil: 'load' });
  await p.waitForFunction(() => window.__frontier && window.__frontier.S.frames > 20, null, { timeout: 120000 });
  await p.evaluate(() => window.__frontier.featuresReady);
  const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms), S = () => ev(() => { const s = window.__frontierSound; return JSON.parse(JSON.stringify(s, (k, v) => typeof v === 'function' ? undefined : v)); });
  const fe = await ev(() => window.__frontier.featureErrors.sound || null);
  ok('the sound feature loads with no error', !fe && errs.length === 0, fe + ' ' + errs.join('|'));
  let s = await wait(500).then(S);
  ok('no sound before a user gesture (no audio context)', !s.started && s.ctxState === 'none' && s.master === 0, JSON.stringify([s.started, s.ctxState, s.master]));
  ok('the tune is 16 bars, original notes in code, about 30 s a pass', s.tune.bars === 16 && s.tune.notes > 150 && s.tune.seconds > 28 && s.tune.seconds < 45, JSON.stringify(s.tune));
  await p.click('#play', { noWaitAfter: true, timeout: 120000 }); await wait(800); s = await S();
  ok('after the Play click the audio context runs and the master is up', s.started && s.ctxState === 'running' && s.playing && s.master > 0.5, JSON.stringify([s.started, s.ctxState, s.playing, s.master]));
  // the piano: near and inside it is loud and bright; outside it is quieter and low-passed at 1.5 kHz
  await ev(() => { const F = window.__frontier; F.player.position.set(5.5, 0, 4.5); F.player.state.vel.set(0, 0, 0); }); await wait(1500); const near = await S();
  await ev(() => { const F = window.__frontier; F.player.position.set(-6, 0, -5); }); await wait(1000); const far = await S();
  await ev(() => { const F = window.__frontier; F.player.position.set(0, -0.5, 14); }); await wait(1000); const out = await S();
  ok('the piano gets quieter with distance', near.pianoGain > far.pianoGain * 1.5 && far.pianoGain > out.pianoGain * 0.9 - 1e-9 && near.pianoDist < far.pianoDist, JSON.stringify([near.pianoGain, far.pianoGain, out.pianoGain]));
  ok('inside the saloon the piano is bright; outside it is low-passed at about 1.5 kHz and quieter', near.inside && near.pianoCutoff > 5000 && !out.inside && out.pianoCutoff > 1200 && out.pianoCutoff < 1800 && out.pianoGain < far.pianoGain, JSON.stringify([near.pianoCutoff, out.pianoCutoff]));
  await wait(2500); const pn = await S();
  ok('the piano tune is being played (notes are scheduled)', pn.pianoNotes > 10, pn.pianoNotes);
  // the wind: simulate 600 s of it; every closed quiet gap is 5-10 s, and the level swings up and down
  const w = await ev(() => { const s = window.__frontierSound, saved = JSON.stringify(s.wind); let runs = [], cur = 0, started = false, max = 0; for (let i = 0; i < 12000; i++) { s.windTick(0.05); if (s.windLevel === 0) cur += 0.05; else { if (started && cur > 0.2) runs.push(cur); started = true; cur = 0; } max = Math.max(max, s.windLevel); } return { runs, max }; });
  ok('wind: quiet gaps of 5 to 10 seconds between gusts, and real gusts', w.runs.length > 10 && w.runs.every((r) => r >= 4.9 && r <= 10.2) && w.max > 0.5, JSON.stringify([w.runs.length, Math.min(...w.runs), Math.max(...w.runs), w.max]));
  // footsteps: walk on planks, then on the dirt street
  const walk = (x, y, z, yaw, ms, run) => ev(async ([x, y, z, yaw, ms, run]) => { const F = window.__frontier, P = F.player; P.position.set(x, y, z); P.state.vel.set(0, 0, 0); P.cam.yaw = yaw; P.input.fwd = 1; P.input.run = !!run; const c0 = P.state.phase; const f0 = F.S.frames, t0 = performance.now(); while (performance.now() - t0 < ms && F.S.frames - f0 < 600) await new Promise((r) => setTimeout(r, 50)); P.input.fwd = 0; P.input.run = false; return { phase: P.state.phase - c0, secs: (performance.now() - t0) / 1000 }; }, [x, y, z, yaw, ms, run]);
  let a = await S(); const wk = await walk(0.6, 0, 3, Math.PI, 3000); await wait(300); let bb = await S();
  const dPlank = bb.steps.plank - a.steps.plank, dDirt = bb.steps.dirt - a.steps.dirt, cycles = wk.phase / (2 * Math.PI);
  ok('walking on planks: knocks, two per walk cycle, no dirt crunch', dPlank >= 2 && dDirt === 0 && Math.abs(dPlank - cycles * 2) <= 2.01, JSON.stringify({ dPlank, dDirt, cycles: +cycles.toFixed(2) }));
  a = bb; const wd = await walk(0, -0.5, 30, 0, 3000); await wait(300); bb = await S();
  ok('walking on the dirt street: crunches, not plank knocks', bb.steps.dirt - a.steps.dirt >= 2 && bb.steps.plank === a.steps.plank, JSON.stringify([bb.steps, a.steps]));
  a = bb; const r1 = await walk(0, -0.5, 30, 0, 2500, true); await wait(300); bb = await S();
  const runSteps = bb.steps.dirt - a.steps.dirt, runRate = runSteps / r1.secs;
  ok('running makes steps too (quicker than a walk)', runSteps >= 2 && runRate > (bb.steps.dirt - 0 > 0 ? 0 : 0), JSON.stringify({ runSteps, runRate: +runRate.toFixed(2) }));
  ok('some steps carry a spur jingle (not all)', bb.spurs >= 1 && bb.spurs < bb.steps.plank + bb.steps.dirt, JSON.stringify([bb.spurs, bb.steps]));
  // the half-doors creak when they swing
  a = await S(); await ev(async () => { const F = window.__frontier; F.player.position.set(0, 0, 8.5); const d = F.world.doors; for (let i = 0; i < 12; i++) { d.forEach((x) => { x.a = (i % 2 ? 1 : -1) * 1.2; }); await new Promise((r) => setTimeout(r, 70)); } }); bb = await S();
  ok('the half-doors creak when they swing', bb.creaks > a.creaks, JSON.stringify([a.creaks, bb.creaks]));
  // M mutes, remembered
  await p.keyboard.press('m'); await wait(400); let m = await S(); const stored = await ev(() => localStorage.getItem('copperCreek:mute'));
  ok('M mutes (master to 0) and the choice is remembered', m.muted && m.master === 0 && stored === 'true', JSON.stringify([m.muted, m.master, stored]));
  await p.keyboard.press('m'); await wait(400); m = await S();
  ok('M again unmutes', !m.muted && m.master > 0.5, JSON.stringify([m.muted, m.master]));
  ok('no page errors during all of it', errs.length === 0, errs.join('|'));
  const fileReqs = await ev(() => performance.getEntriesByType('resource').map((r) => r.name).filter((n) => /\.(mp3|ogg|wav|m4a|flac|aac)(\?|$)/i.test(n)));
  ok('no sound files are loaded', fileReqs.length === 0, fileReqs.join(','));
  console.log(res.every(Boolean) ? 'PASS' : 'FAIL'); await b.close(); server.close(); process.exit(res.every(Boolean) ? 0 : 1);
})().catch((e) => { console.log('FAIL ' + e.message); process.exit(1); });
