// Checks chapter one of the story (js/features/story.js) in a desktop browser with software graphics. node apps/frontier/test/check-story.cjs
// Loads ?only=town,npcs,crash,story: the barman, the sheriff's office and the wreck are the other features'. Each step is
// moved on by its own trigger (E near the barman, E at the notice, the ride to the wreck, E at the ribbon and the stranger,
// reaching the cleft). Times are game time. Optional: SHOT=<folder> saves pictures (objective and barman, notice, ribbon, trail end).
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
let fails = 0; const ok = (n, p, got) => { if (!p) fails++; console.log((p ? '  PASS ' : '  FAIL ') + n + (p || got == null ? '' : '  (got ' + got + ')')); };
const OBJ = { 1: 'Ask around the saloon about Eliza.', 2: 'Read the notice at the sheriff’s office.', 3: 'Ride out east to where the light came down.', 4: 'Search the wreck for any sign of Eliza.', 5: 'Follow the trail.' };
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), shot = process.env.SHOT, errs = [];
  const open = async (url, init) => { const p = await (await b.newContext({ viewport: { width: 960, height: 540 } })).newPage();
    p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 160)); });
    p.on('response', (r) => { if (r.status() >= 400 && !/\/models\/people\//.test(r.url())) errs.push(r.status() + ' ' + r.url().replace(/^https?:\/\/[^/]+/, '')); });
    await p.addInitScript(init); await p.goto('http://127.0.0.1:' + server.address().port + '/apps/frontier/' + url, { waitUntil: 'load' }); await ready(p); return p; };
  const ready = async (p) => { await p.waitForFunction(() => window.__frontier && window.__frontier.S.frames > 5, null, { timeout: 300000 }); await p.evaluate(() => window.__frontier.featuresReady);
    await p.click('#play').catch(() => {}); await p.evaluate(() => { window.__frontier.auto = false; document.getElementById('hint').hidden = true; }); };
  /* (the first load starts from no saved story; a reload keeps what was saved) */
  let p = await open('?only=town,npcs,crash,story', () => { try { if (!sessionStorage.getItem('chk')) { localStorage.clear(); sessionStorage.setItem('chk', '1'); } localStorage.setItem('copperCreek:quality', '"low"'); } catch (e) {} });
  const ev = (f, a) => p.evaluate(f, a);
  const frames = async (n) => { const f0 = await ev(() => window.__frontier.S.frames); await p.waitForFunction((f) => window.__frontier.S.frames >= f, f0 + n, { timeout: 300000, polling: 50 }); };
  const game = async (sec) => { const t0 = await ev(() => window.__frontier.S.t); await p.waitForFunction((t) => window.__frontier.S.t >= t, t0 + sec, { timeout: 300000, polling: 50 }); };
  // stand Wade at (x, z), facing (fx, fz) (body and camera), on the ground there
  const stand = async (x, z, fx, fz, y) => { await ev(([x, z, fx, fz, y]) => { const F = window.__frontier, P = F.player.position, S = F.player.state; P.set(x, y == null ? -0.5 : y, z); S.vel.set(0, 0, 0);
    const yaw = Math.atan2(fx - x, fz - z); S.yaw = yaw; F.player.cam.yaw = yaw + Math.PI; F.player.cam.pitch = 0.15; F.player.cam.dist = F.player.cam.cur = 3; }, [x, z, fx, fz, y]); await frames(3); };
  const UI = () => ev(() => { const S = window.__frontier.world.story, r = (id) => { const e = document.getElementById(id); if (!e || e.hidden) return null; const q = e.getBoundingClientRect(); return [q.left, q.top, q.right, q.bottom].map(Math.round); };
    return { step: S.step, near: S.near, talking: S.talking, line: S.line, obj: document.querySelector('#cc-obj span').textContent, prompt: r('cc-prompt') ? document.getElementById('cc-prompt').textContent : '', rects: { obj: r('cc-obj'), prompt: r('cc-prompt'), sub: r('cc-sub'), title: r('cc-title') }, W: innerWidth, H: innerHeight }; });
  // nothing over the middle of the view: no box reaches into the middle fifth across and the middle third up and down
  const clearOfCentre = (u) => Object.values(u.rects).every((q) => !q || q[2] < u.W * 0.4 || q[0] > u.W * 0.6 || q[3] < u.H * 0.34 || q[1] > u.H * 0.66);

  const s0 = await ev(() => { const F = window.__frontier, S = F.world.story; return { err: F.featureErrors.story || null, has: F.feats.some((f) => f.name === 'story'), step: S && S.step, api: S && [typeof S.set, typeof S.talk].join(), errs: F.featureErrors }; });
  ok('the feature loads with no error; world.story { step 1, set(n), talk(id) }', s0.has && !s0.err && s0.step === 1 && s0.api === 'function,function', JSON.stringify(s0));
  await ev(() => window.__frontier.world.npcs.ready);
  let u = await UI();
  const objSize = await ev(() => parseFloat(getComputedStyle(document.getElementById('cc-obj')).fontSize));
  ok('the objective line is at the top centre, 16 px or more, with step 1\'s words', u.obj === OBJ[1] && u.rects.obj && u.rects.obj[1] < 40 && Math.abs((u.rects.obj[0] + u.rects.obj[2]) / 2 - u.W / 2) < 4 && objSize >= 16, JSON.stringify([u.obj, u.rects.obj, objSize]));
  ok('the opening title card shows on first play, clear of the middle of the view', !!u.rects.title && clearOfCentre(u), JSON.stringify(u.rects));

  // ---- step 1: the barman ----
  const bar = await ev(() => { const t = window.__frontier.world.story.targets.barman; return { x: t.x, z: t.z, live: t.live }; });
  await stand(0, 0, bar.x, bar.z, 0); u = await UI();
  ok('far from everyone (the middle of the hall): no prompt', u.near === '' && !u.rects.prompt, JSON.stringify([u.near, u.rects.prompt]));
  await stand(bar.x + 1.7, bar.z + 0.1, bar.x + 5, bar.z, 0); u = await UI();
  ok('beside the barman but facing away: no prompt', u.near === '' && !u.rects.prompt, JSON.stringify([u.near, u.rects.prompt]));
  await stand(bar.x + 1.7, bar.z + 0.1, bar.x, bar.z, 0); u = await UI();
  ok('within 2.2 m of the barman and facing him: the "E Talk to the barman" prompt, bottom centre', bar.live && u.near === 'barman' && /^ETalk to the barman$/.test(u.prompt) && u.rects.prompt && u.rects.prompt[1] > u.H * 0.6, JSON.stringify([bar, u.near, u.prompt, u.rects.prompt]));
  const shotsBefore = await ev(() => { window.__clicks = 0; addEventListener('mousedown', () => { window.__clicks++; }); return 0; });
  await p.keyboard.press('KeyE'); await frames(1); const l1 = await UI();
  if (shot) await p.screenshot({ path: path.join(shot, 'story-1-barman.png') });
  await p.keyboard.press('KeyE'); await frames(1); const l2 = await UI();
  await p.mouse.click(480, 270); await frames(1); const l3 = await UI(); const clicks = await ev(() => window.__clicks);
  ok('E shows the barman\'s first line at the bottom; E the second; a click the third (and the click goes no further: no shot)', l1.talking === 'barman' && /green light/.test(l1.line) && /assay office/.test(l1.line) && /livery/.test(l2.line) && /Sheriff’s put up a notice/.test(l3.line) && clicks === shotsBefore, JSON.stringify([l1.line, l2.line, l3.line, clicks]));
  ok('the subtitles are bottom centre and nothing covers the middle of the view', l1.rects.sub && l1.rects.sub[1] > l1.H * 0.66 && clearOfCentre(l1) && clearOfCentre(l3), JSON.stringify(l1.rects));
  await p.keyboard.press('KeyE'); await frames(2); u = await UI();
  ok('the last E closes them; step 2, and the objective line says so', u.step === 2 && u.talking === '' && !u.rects.sub && u.obj === OBJ[2], JSON.stringify([u.step, u.talking, u.obj]));
  ok('talk(id) does nothing for a target that is not this step\'s', (await ev(() => window.__frontier.world.story.talk('barman'))) === false);

  // ---- step 2: the notice on the sheriff's front ----
  const nt = await ev(() => { const F = window.__frontier, S = F.world.story, n = S.notice, info = F.scene.userData.townInfo, rec = info && info.buildings.find((q) => q.name === 'sheriff'); n.updateMatrixWorld(true);
    const d = new F.THREE.Vector3(); n.getWorldDirection(d); return { at: n.position.toArray().map((v) => +v.toFixed(3)), dir: d.toArray().map((v) => +v.toFixed(3)), wall: rec && rec.wall, face: rec && rec.face, placed: S.noticeAt.placed, x: S.targets.notice.x, z: S.targets.notice.z }; });
  ok('the notice is on bld-sheriff\'s front wall (within its width, 1-4 cm proud of the face), facing the street, at eye height', nt.placed === 'bld-sheriff' && nt.wall && nt.at[0] > nt.wall[0][0] + 0.5 && nt.at[0] < nt.wall[1][0] - 0.5 && Math.abs(nt.at[2] - (nt.face < 0 ? nt.wall[0][2] : nt.wall[1][2])) < 0.04 && nt.dir[2] === nt.face && nt.at[1] > 1.1 && nt.at[1] < 1.9, JSON.stringify(nt));
  await stand(nt.at[0] + 0.4, nt.at[2] + nt.face * 1.2, nt.at[0], nt.at[2], -0.1); u = await UI();
  if (shot) await p.screenshot({ path: path.join(shot, 'story-2-notice.png') });
  ok('in front of it: "E Read the notice"', u.near === 'notice' && /Read the notice/.test(u.prompt), JSON.stringify([u.near, u.prompt]));
  const nl = []; await p.keyboard.press('KeyE'); await frames(1); nl.push((await UI()).line); await p.keyboard.press('KeyE'); await frames(1); nl.push((await UI()).line); await p.keyboard.press('KeyE'); await frames(1); nl.push((await UI()).line); await p.keyboard.press('KeyE'); await frames(2); u = await UI();
  ok('reading it lists Eliza Callahan first, then the two livery hands; then step 3', /^MISSING.*Eliza Callahan/.test(nl[0]) && /Ezra Pell and Tom Whitlow/.test(nl[1]) && u.step === 3 && u.obj === OBJ[3], JSON.stringify([nl, u.step]));

  // ---- step 3: out to the wreck ----
  const wr = await ev(() => window.__frontier.world.story.wreck);
  await stand(wr.x - 36, wr.z + 32, wr.x, wr.z); u = await UI(); const far = u.step;
  await stand(wr.x - 26, wr.z + 27, wr.x, wr.z); u = await UI();
  ok('48 m from the wreck: still step 3; within 40 m: step 4', far === 3 && u.step === 4 && u.obj === OBJ[4], JSON.stringify([wr, far, u.step]));

  // ---- step 4: Eliza's ribbon and mirror, then the stranger ----
  const rb = await ev(() => { const F = window.__frontier, S = F.world.story, r = S.ribbon, m = S.mirror; let red = 0, inside = 0; r.traverse((o) => { if (o.isMesh && o.material.color.r > 0.3 && o.material.color.g < 0.1) red++; });
    for (const bx of F.world.solid) if (r.position.x > bx.min.x - 0.3 && r.position.x < bx.max.x + 0.3 && r.position.z > bx.min.z - 0.3 && r.position.z < bx.max.z + 0.3 && bx.max.y > -0.4) inside++;
    const C = F.world.crash, dome = C && C.site && C.site.getObjectByProperty && null;
    return { at: r.position.toArray().map((v) => +v.toFixed(2)), vis: r.visible && m.visible, red, inside, mirror: m.position.toArray().map((v) => +v.toFixed(2)), sp: S.targets.spaceman.live, spAt: [S.targets.spaceman.x, S.targets.spaceman.z] }; });
  ok('Eliza\'s red ribbon and her hand mirror lie in the sand by the dome (about (95, -59.5)), clear of anything solid', rb.vis && rb.red >= 3 && rb.inside === 0 && Math.hypot(rb.at[0] - 95, rb.at[2] + 59.5) < 9 && Math.hypot(rb.mirror[0] - rb.at[0], rb.mirror[2] - rb.at[2]) < 1.5 && Math.abs(rb.at[1] + 0.5) < 0.1, JSON.stringify(rb));
  await stand(rb.at[0] - 1.3, rb.at[2] + 1.0, rb.at[0], rb.at[2]); u = await UI();
  if (shot) await ev(() => { const P = window.__frontier.player.cam; P.pitch = 0.55; P.dist = P.cur = 2.4; }), await frames(3), await p.screenshot({ path: path.join(shot, 'story-4-ribbon.png') });
  ok('near it: "E Pick up the ribbon"; the stranger is not offered yet', u.near === 'ribbon' && /Pick up the ribbon/.test(u.prompt), JSON.stringify([u.near, u.prompt]));
  await p.keyboard.press('KeyE'); await frames(1); const rl = await UI(); await p.keyboard.press('KeyE'); await frames(2); u = await UI();
  const rv = await ev(() => { const S = window.__frontier.world.story; return { vis: S.ribbon.visible, have: S.hasRibbon }; });
  ok('picking it up: "Eliza\'s ribbon. She was here."; it is gone from the sand; still step 4', rl.line === 'Eliza’s ribbon. She was here.' && rv.vis === false && rv.have === true && u.step === 4, JSON.stringify([rl.line, rv, u.step]));
  const sp = await ev(() => { const S = window.__frontier.world.story, t = S.targets.spaceman; return { x: t.x, z: t.z, live: t.live }; });
  const spot = await ev(([x, z]) => { const F = window.__frontier; for (const [dx, dz] of [[1.4, 1.2], [1.8, 0], [0, 1.8], [-1.4, 1.2], [1.2, -1.4]]) { const px = x + dx, pz = z + dz; let hit = false;
      for (const bx of F.world.solid) { if (bx.max.y <= -0.05 || bx.min.y >= 1.25) continue; const cx = Math.max(bx.min.x, Math.min(px, bx.max.x)), cz = Math.max(bx.min.z, Math.min(pz, bx.max.z)); if (Math.hypot(px - cx, pz - cz) < 0.35) hit = true; }
      if (!hit) return [px, pz]; } return [x + 1.5, z + 1.2]; }, [sp.x, sp.z]);
  await stand(spot[0], spot[1], sp.x, sp.z); u = await UI();
  ok('the stranger (the spaceman by the dome) offers "E Talk to the stranger" once the ribbon is found', sp.live && u.near === 'spaceman' && /Talk to the stranger/.test(u.prompt), JSON.stringify([sp, spot, u.near]));
  const sl = []; await p.keyboard.press('KeyE'); await frames(1); sl.push((await UI()).line); await p.keyboard.press('KeyE'); await frames(1); sl.push((await UI()).line); await p.keyboard.press('KeyE'); await frames(2); u = await UI();
  ok('his two lines: not one of them; "They took the woman north, to the cliffs."; then step 5', /not one of them/.test(sl[0]) && /They took the woman north, to the cliffs\./.test(sl[1]) && u.step === 5 && u.obj === OBJ[5], JSON.stringify([sl, u.step]));

  // ---- step 5: the trail to the cleft ----
  const tr = await ev(() => { const F = window.__frontier, S = F.world.story, T = S.trail, m = new F.THREE.Matrix4(), v = new F.THREE.Vector3(), pts = [];
    for (let i = 0; i < T.count; i++) { T.getMatrixAt(i, m); v.setFromMatrixPosition(m); pts.push([v.x, v.z]); }
    let gap = 0; for (let i = 1; i < pts.length; i++) gap = Math.max(gap, Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    return { inst: T.isInstancedMesh, n: T.count, vis: T.visible, first: pts[0].map((x) => +x.toFixed(1)), last: pts[pts.length - 1].map((x) => +x.toFixed(1)), gap: +gap.toFixed(2), mouth: S.mouth, cleft: !!S.cleft && S.cleft.children.length }; });
  ok('the trail: one instanced mesh of 40+ prints, shown now, from by the dome to the cleft at about (160, -150), no gap over 1.5 m', tr.inst && tr.n >= 40 && tr.vis && Math.hypot(tr.first[0] - 95, tr.first[1] + 59.5) < 10 && Math.hypot(tr.last[0] - 160, tr.last[1] + 150) < 5 && tr.gap < 1.5 && tr.cleft >= 5, JSON.stringify(tr));
  await stand(tr.mouth.x - 3, tr.mouth.z + 9, tr.mouth.x, tr.mouth.z - 2); u = await UI(); const before = u.step;
  if (shot) await p.screenshot({ path: path.join(shot, 'story-5-trail.png') });
  await stand(tr.mouth.x, tr.mouth.z + 1.5, tr.mouth.x, tr.mouth.z - 3); await frames(2); u = await UI();
  const tt = await ev(() => document.getElementById('cc-title').textContent);
  if (shot) await p.screenshot({ path: path.join(shot, 'story-6-end.png') });
  ok('reaching the cleft ends chapter one: "Chapter One: The Light East of Town, complete", "To be continued."', before === 5 && u.step === 6 && /Chapter One: The Light East of Town, complete/.test(tt) && /To be continued\./.test(tt) && clearOfCentre(u), JSON.stringify([before, u.step, tt, u.rects.title]));

  // ---- saved: a reload keeps the step ----
  const saved = await ev(() => localStorage.getItem('cc-story'));
  await p.reload({ waitUntil: 'load' }); await ready(p); u = await UI();
  const afterReload = u.step;
  await ev(() => window.__frontier.world.story.set(3)); await p.reload({ waitUntil: 'load' }); await ready(p); await frames(2); u = await UI();
  ok('progress is saved in localStorage \'cc-story\': a reload keeps step 6, and step 3 after set(3)', /"step":6/.test(saved) && afterReload === 6 && u.step === 3 && u.obj === OBJ[3], JSON.stringify([saved, afterReload, u.step]));
  // the start card's "Start story over" (index.html is the main chat's: the button is put in here as it will be)
  await ev(() => { const bt = document.createElement('button'); bt.id = 'story-reset'; bt.type = 'button'; bt.textContent = 'Start story over'; document.getElementById('card').appendChild(bt); document.getElementById('card').hidden = false; });
  await ev(() => document.getElementById('story-reset').click()); await frames(2); /* (a click on it: on this small test window the card runs past the bottom) */
  const rs = await ev(() => ({ step: window.__frontier.world.story.step, saved: localStorage.getItem('cc-story'), ribbon: window.__frontier.world.story.hasRibbon }));
  ok('a #story-reset button starts the story over (step 1, saved)', rs.step === 1 && /"step":1/.test(rs.saved) && rs.ribbon === false, JSON.stringify(rs));
  await p.context().close();

  // ---- without storage: the story runs the same ----
  p = await open('?only=story', () => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('storage blocked'); } }); });
  await frames(3);
  const ns = await ev(() => { const F = window.__frontier, S = F.world.story; S.set(2); return { err: F.featureErrors.story || null, step: S.step, obj: document.querySelector('#cc-obj span').textContent }; });
  ok('with localStorage blocked the story still starts and moves on (step 1, set(2) works)', !ns.err && ns.step === 2 && ns.obj === OBJ[2], JSON.stringify(ns));
  await p.context().close();

  ok('no page errors', errs.length === 0, errs.join('|'));
  console.log(fails ? 'FAIL (' + fails + ')' : 'PASS'); await b.close(); server.close(); process.exit(fails ? 1 : 0);
})();
