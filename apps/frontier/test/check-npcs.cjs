// Checks the townsfolk (js/features/npcs.js) in a desktop browser with software graphics. node apps/frontier/test/check-npcs.cjs
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../..');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
let fails = 0; const ok = (n, p, got) => { if (!p) fails++; console.log((p ? '  PASS ' : '  FAIL ') + n + (p || got == null ? '' : '  (got ' + got + ')')); };
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await (await b.newContext({ viewport: { width: 960, height: 540 } })).newPage(), errs = [], reqs = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 160)); });
  p.on('request', (r) => reqs.push(r.url().replace(/^https?:\/\/[^/]+/, '')));
  /* (a 404 counts, except another feature's module not yet written, and models/people/ while those figures are still being made) */
  p.on('response', (r) => { if (r.status() >= 400) { const u = r.url(); if (!/\/js\/features\/(?!npcs\.js)[a-z]+\.js/.test(u) && !/\/models\/people\//.test(u)) errs.push(r.status() + ' ' + u.replace(/^https?:\/\/[^/]+/, '')); } });
  await p.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('copperCreek:quality', '"low"'); } catch (e) {} });
  await p.goto('http://127.0.0.1:' + server.address().port + '/apps/frontier/?only=npcs', { waitUntil: 'load' });
  await p.waitForFunction(() => window.__frontier && window.__frontier.S.frames > 5, null, { timeout: 120000 });
  await p.evaluate(() => window.__frontier.featuresReady);
  const ev = (f, a) => p.evaluate(f, a), wait = (ms) => p.waitForTimeout(ms);
  await p.click('#play').catch(() => {}); await ev(() => { window.__frontier.auto = false; });
  await wait(1500);
  const s = await ev(() => { const F = window.__frontier, N = F.world.npcs; return { err: F.featureErrors.npcs || null, has: F.feats.some((f) => f.name === 'npcs'), n: N && N.list.length, roles: N && N.list.map((q) => q.role), people: N && N.people, files: N && N.list.map((q) => q.file) }; });
  ok('the feature loads with no error', s.has && !s.err, JSON.stringify(s));
  const R = (r) => s.roles.filter((x) => x === r).length;
  ok('a barman, 2-3 card players, 3-4 on the street (2 talking, 1-2 walking)', R('barman') === 1 && R('cards') >= 2 && R('cards') <= 3 && R('talk') === 2 && R('walk') >= 1 && R('walk') <= 2, JSON.stringify(s.roles));
  console.log('    figures from: ' + [...new Set(s.files)].join(', ') + (s.people ? '' : ' (models/people/ not there yet: the cowboy, re-tinted)'));
  /* (a stare at the crash site turns the two talkers away from each other: wait it out before looking at how they face) */
  await p.waitForFunction(() => !window.__frontier.world.npcs.sky, null, { timeout: 60000 });
  const g = await ev(() => { const F = window.__frontier, THREE = F.THREE, N = F.world.npcs; F.scene.updateMatrixWorld(true);
    return N.list.map((q) => { const bb = new THREE.Box3(); let culled = 0, skinned = 0, geo = [];
      q.fig.traverse((o) => { if (o.isSkinnedMesh) { skinned++; if (o.frustumCulled) culled++; o.computeBoundingBox(); bb.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld)); geo.push(o.geometry.uuid); } });
      return { role: q.role, file: q.file, clip: q.clip(), x: +q.root.position.x.toFixed(2), y: +q.root.position.y.toFixed(2), z: +q.root.position.z.toFixed(2), yaw: q.yaw, lo: +bb.min.y.toFixed(3), hi: +bb.max.y.toFixed(3), tall: +(bb.max.y - bb.min.y).toFixed(2), skinned, culled, geo: geo.join(','), seat: q.seat || null }; }); });
  console.log('    ' + g.map((q) => q.role + '@(' + q.x + ',' + q.y + ',' + q.z + ') ' + q.clip + ' ' + q.tall + 'm').join('\n    '));
  console.log('    renderer: ' + JSON.stringify(await ev(() => window.__frontier.renderer.info.memory)));
  ok('every skinned mesh has frustumCulled = false', g.every((q) => q.skinned > 0 && q.culled === 0), JSON.stringify(g.map((q) => [q.skinned, q.culled])));
  const byFile = {}; g.forEach((q) => { (byFile[q.file] = byFile[q.file] || new Set()).add(q.geo); });
  const loads = (f) => reqs.filter((u) => u.includes('/models/' + f)).length;
  ok('one load per file: figures from one file share its geometry; anims.glb and cowboy.glb fetched no more than the player and this feature do', Object.values(byFile).every((st) => st.size === 1) && loads('anims.glb') <= 2 && loads('cowboy.glb') <= 2 && reqs.filter((u) => u.includes('/models/people/')).length <= 6, JSON.stringify({ geos: Object.fromEntries(Object.entries(byFile).map(([k, v]) => [k, v.size])), anims: loads('anims.glb'), cowboy: loads('cowboy.glb') }));
  const standing = g.filter((q) => q.role !== 'cards');
  ok('standing heights 1.7-1.9 m', standing.every((q) => q.tall >= 1.7 && q.tall <= 1.9), JSON.stringify(standing.map((q) => q.tall)));
  const bar = g.find((q) => q.role === 'barman');
  const barFit = await ev(() => { const F = window.__frontier, THREE = F.THREE, q = F.world.npcs.list.find((x) => x.role === 'barman'), bb = new THREE.Box3(); F.scene.updateMatrixWorld(true);
    q.fig.traverse((o) => { if (o.isSkinnedMesh) { o.computeBoundingBox(); bb.union(o.boundingBox.clone().applyMatrix4(o.matrixWorld)); } });
    const shrink = bb.clone().expandByVector(new THREE.Vector3(-0.03, 0, -0.03)); /* (a hand's breadth of leeway) */
    const bar = F.world.solid.filter((b) => b.max.x > -7.8 && b.min.x < -5.9 && b.max.x < -5.5 && b.max.y > 0.8 && b.max.y < 1.25 && b.max.z - b.min.z > 5);
    return { into: bar.filter((b) => b.intersectsBox(shrink)).map((b) => [b.min.x, b.max.x, b.min.z, b.max.z, b.max.y].map((v) => +v.toFixed(2))), box: [bb.min.x, bb.max.x, bb.min.z, bb.max.z].map((v) => +v.toFixed(2)), barEnd: Math.max(...bar.map((b) => b.max.z)) }; });
  ok('the barman stands at the bar (just past the counter\'s end, by the back bar), on the floor, his body not in the counter or the cupboards', bar.x > -7.5 && bar.x < -7.0 && bar.z > barFit.barEnd && bar.z < barFit.barEnd + 0.8 && Math.abs(bar.y) < 0.01 && Math.abs(bar.lo - bar.y) < 0.08 && barFit.into.length === 0, JSON.stringify([bar, barFit]));
  const cards = g.filter((q) => q.role === 'cards');
  ok('card players seated (Sitting_Idle_Loop) round one table, hips at the seat, no feet through the floor, not sunk in the seat', cards.every((q) => q.clip === 'Sitting_Idle_Loop' && Math.hypot(q.x + 2.5, q.z - 0.5) < 1.3 && q.seat && q.seat.hipY > 0.55 && q.seat.hipY < 0.72 && q.seat.footY >= 0 && q.lo > -0.02 && q.hi > 1.1 && q.hi < 1.6), JSON.stringify(cards.map((q) => [q.clip, q.seat, q.lo, q.hi])));
  const tk = g.filter((q) => q.role === 'talk'); const face = (a, b2) => { const d = Math.atan2(b2.x - a.x, b2.z - a.z) - a.yaw; return Math.abs(Math.atan2(Math.sin(d), Math.cos(d))); };
  ok('two in the street facing each other, at least one talking', tk.length === 2 && face(tk[0], tk[1]) < 0.2 && face(tk[1], tk[0]) < 0.2 && tk.some((q) => q.clip === 'Idle_Talking_Loop') && tk.every((q) => q.z > 11 && Math.abs(q.lo - q.y) < 0.08), JSON.stringify(tk));
  const inDoor = (x, z) => x > -1 && x < 1 && z > 6 && z < 11, onStairs = (x, z, y) => x > 5.4 && x < 7.8 && z > -3.7 && z < 2.7 && y < 4.5;
  ok('nobody on the stairs or in the doorway', g.every((q) => !inDoor(q.x, q.z) && !onStairs(q.x, q.z, q.y)), JSON.stringify(g.map((q) => [q.x, q.z])));
  // walkers: walk, move, keep clear of the door for 8 s
  const wk = await ev(async () => { const N = window.__frontier.world.npcs, W = N.list.filter((q) => q.role === 'walk'), t0 = W.map((q) => [q.root.position.x, q.root.position.z]), seen = new Set(), went = W.map(() => 0); let door = 0, maxStep = 0, last = t0.map((a) => a.slice());
    window.__frontier.player.position.set(0, 0, -4);
    for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 200)); W.forEach((q, j) => { seen.add(q.clip()); const x = q.root.position.x, z = q.root.position.z; if (x > -1.3 && x < 1.3 && z > 6 && z < 11) door++; const st = Math.hypot(x - last[j][0], z - last[j][1]); went[j] += st; maxStep = Math.max(maxStep, st); last[j] = [x, z]; }); }
    return { moved: went.map((m) => +m.toFixed(2)), seen: [...seen], door, maxStep: +maxStep.toFixed(2) }; });
  ok('walkers walk (Walk_Loop) slowly along the porches, never through the saloon door', wk.seen.includes('Walk_Loop') && wk.moved.every((m) => m > 1) && wk.door === 0 && wk.maxStep < 0.6, JSON.stringify(wk));
  // the barman: talks now and then; turns to face the player within 4 m
  const bm = await ev(async () => { const F = window.__frontier, P = F.player, q = F.world.npcs.list.find((x) => x.role === 'barman'), seen = new Set(), sl = (t) => new Promise((r) => setTimeout(r, t));
    const y0 = q.yaw; P.position.set(-5.0, 0, 4.4); P.state.vel.set(0, 0, 0); for (let i = 0; i < 12; i++) { await sl(250); seen.add(q.clip()); }
    const want = Math.atan2(P.position.x - q.root.position.x, P.position.z - q.root.position.z), err = Math.abs(Math.atan2(Math.sin(want - q.yaw), Math.cos(want - q.yaw)));
    q.t = 99; await sl(600); seen.add(q.clip()); q.t = 99; await sl(600); seen.add(q.clip());
    P.position.set(2, 0, 4.4); await sl(3000); const back = Math.abs(Math.atan2(Math.sin(q.yaw - Math.PI / 2), Math.cos(q.yaw - Math.PI / 2)));
    return { y0, near: q.yaw, err: +err.toFixed(2), back: +back.toFixed(2), seen: [...seen] }; });
  ok('the barman turns to face a player within 4 m, and back to the room when he leaves', bm.err < 0.25 && bm.back < 0.15, JSON.stringify(bm));
  ok('the barman idles (Idle_Loop) and now and then talks (Idle_Talking_Loop)', bm.seen.includes('Idle_Loop') && bm.seen.includes('Idle_Talking_Loop'), JSON.stringify(bm.seen));
  // collision: the player cannot stand inside anyone
  const col = await ev(async () => { const F = window.__frontier, P = F.player, out = [];
    for (const q of F.world.npcs.list.filter((x) => x.role !== 'walk')) { const c = q.role === 'cards' ? q.centre : q.root.position; P.position.set(c.x + 0.05, q.root.position.y > -0.1 ? 0 : -0.5, c.z + 0.05); P.state.vel.set(0, 0, 0); await new Promise((r) => setTimeout(r, 250)); out.push(+(Math.hypot(P.position.x - c.x, P.position.z - c.z) - q.radius).toFixed(2)); }
    return out; });
  ok('the player is pushed out of each person', col.every((d) => d > 0.2), JSON.stringify(col));
  // ---- the town flinches at gunfire (waits follow the townsfolk's own clock, which is game time) ----
  const shot = await ev(async () => { const F = window.__frontier, P = F.player, N = F.world.npcs, L = N.list, sl = (t) => new Promise((r) => setTimeout(r, t)), by = (r) => L.filter((q) => q.role === r);
    P.position.set(-5.0, 0, 4.4); P.state.vel.set(0, 0, 0); await sl(800);
    const w0 = by('walk').find((q) => q.path[0][0] < -5); w0.root.position.set(-2.4, w0.root.position.y, 9.3); w0.pause = 0; w0.leg = 1; /* (mid-path, heading for the near end: the far end is 5 m behind him) */
    const bar = by('barman')[0], cards = by('cards'), W = [w0, by('walk').find((q) => q !== w0)], T = by('talk'), t0 = N.time, seen = { bar: [], cards: new Set(), w0: new Set(), w1: new Set(), tk: new Set() }, log = [];
    const pos = (q) => [q.root.position.x, q.root.position.z];
    window.dispatchEvent(new CustomEvent('cc-shot', { detail: { point: new F.THREE.Vector3(), object: null, distance: 100, origin: new F.THREE.Vector3(-3, 1.5, 2), dir: new F.THREE.Vector3(0, 0, 1), hit: false, face: null } }));
    let crouchAt = null, last = pos(W[0]), lastT = N.time, jogD = 0, jogT = 0, jogAt = null, lastClip = W[0].clip(), headMax = 0, barYawErr = null, barBack = null, wallStop = Date.now() + 300000;
    while (N.time - t0 < 13 && Date.now() < wallStop) { await sl(50); const tt = N.time - t0, c = bar.clip(); if (!seen.bar.length || seen.bar[seen.bar.length - 1] !== c) seen.bar.push(c); if (c === 'Crouch_Idle_Loop' && crouchAt == null) crouchAt = tt;
      cards.forEach((q) => { seen.cards.add(q.clip()); headMax = Math.max(headMax, Math.abs(q.headTurn)); });
      if (c === 'Pistol_Idle_Loop') { const want = Math.atan2(P.position.x - bar.root.position.x, P.position.z - bar.root.position.z); barYawErr = Math.abs(Math.atan2(Math.sin(want - bar.yaw), Math.cos(want - bar.yaw))); }
      const wc = W[0].clip(), np = pos(W[0]); if (wc === 'Jog_Fwd_Loop' && jogAt == null) jogAt = N.time; if (wc === 'Jog_Fwd_Loop' && lastClip === 'Jog_Fwd_Loop' && N.time - jogAt > 0.4) { jogD += Math.hypot(np[0] - last[0], np[1] - last[1]); jogT += N.time - lastT; } last = np; lastT = N.time; lastClip = wc;
      seen.w0.add(wc); seen.w1.add(W[1].clip()); T.forEach((q) => seen.tk.add(q.clip())); }
    const end = bar.clip();
    return { crouchAt, bar: seen.bar, end, cards: [...seen.cards], headMax: +headMax.toFixed(2), w0: [...seen.w0], w1: [...seen.w1], jog: jogT > 0 ? +(jogD / jogT).toFixed(2) : null, barYawErr: barYawErr == null ? null : +barYawErr.toFixed(2), t: +(N.time - t0).toFixed(1) }; });
  ok('a shot 5 m away: the barman ducks (Crouch_Idle_Loop) within 1 s, comes up on Pistol_Idle_Loop facing the player, and is idling (Idle_Loop / Idle_Talking_Loop) again by 12 s', shot.crouchAt != null && shot.crouchAt < 1 && shot.bar.includes('Hit_Chest') && shot.bar.includes('Pistol_Idle_Loop') && shot.barYawErr != null && shot.barYawErr < 0.3 && /^Idle_(Talking_)?Loop$/.test(shot.end) && shot.t >= 12, JSON.stringify(shot));
  ok('a shot: the walker in range flinches (Hit_Chest), jogs (Jog_Fwd_Loop) at about 2.6 m/s, then crouches; the one 21 m off does not move a muscle', shot.w0.includes('Hit_Chest') && shot.w0.includes('Jog_Fwd_Loop') && shot.w0.includes('Crouch_Idle_Loop') && shot.jog > 2.2 && shot.jog < 2.9 && shot.w1.every((c) => /^(Walk|Idle)_/.test(c)), JSON.stringify([shot.w0, shot.jog, shot.w1]));
  ok('a shot: the card players stay seated (Sitting_Idle_Loop) and only their heads snap round (within 0.9 rad)', shot.cards.length === 1 && shot.cards[0] === 'Sitting_Idle_Loop' && shot.headMax > 0.1 && shot.headMax <= 0.9001, JSON.stringify([shot.cards, shot.headMax]));
  // the card table's story
  const cd = await ev(async () => { const F = window.__frontier, P = F.player, N = F.world.npcs, cards = N.list.filter((q) => q.role === 'cards'), sl = (t) => new Promise((r) => setTimeout(r, t)), gw = async (sec) => { const t = N.time; while (N.time - t < sec) await sl(50); };
    P.position.set(2, 0, 4.4); P.state.vel.set(0, 0, 0); await gw(4); // far from the table: calm, heads straight
    const far = { ts: cards.map((q) => +q.act.Sitting_Idle_Loop.timeScale.toFixed(2)), turn: cards.map((q) => +Math.abs(q.headTurn).toFixed(2)) };
    const headQ = cards.map((q) => q.head.getWorldQuaternion(new F.THREE.Quaternion()));
    N.debug.cards(); let layer = null, w = 0, clip = null; const t0 = N.time;
    while (N.time - t0 < 3 && !layer) { await sl(30); const q = cards.find((x) => x.layer); if (q) { layer = q.layer; await gw(0.6); w = q.act[layer].getEffectiveWeight(); clip = q.clip(); } }
    await gw(2.5);
    P.position.set(-3.3, 0, 2.0); P.state.vel.set(0, 0, 0); await gw(3); // 1.7 m from the felt, a seat past the empty chair
    const near = { ts: cards.map((q) => +q.act.Sitting_Idle_Loop.timeScale.toFixed(2)), turn: cards.map((q) => +Math.abs(q.headTurn).toFixed(2)), ang: cards.map((q, i) => +q.head.getWorldQuaternion(new F.THREE.Quaternion()).angleTo(headQ[i]).toFixed(2)), clips: cards.map((q) => q.clip()) };
    P.position.set(2, 0, 4.4); P.state.vel.set(0, 0, 0); await gw(4);
    const back = { ts: cards.map((q) => +q.act.Sitting_Idle_Loop.timeScale.toFixed(2)), turn: cards.map((q) => +Math.abs(q.headTurn).toFixed(2)) };
    return { far, layer, w: +w.toFixed(2), clip, near, back }; });
  ok('the card table: every 20-30 s one player plays PickUp_Table or Interact at weight 0.6 over the seated clip, which clip() still reports', cd.layer && /^(PickUp_Table|Interact)$/.test(cd.layer) && cd.w > 0.4 && cd.w <= 0.61 && cd.clip === 'Sitting_Idle_Loop', JSON.stringify([cd.layer, cd.w, cd.clip]));
  ok('the player within 2.2 m of the table: the three heads turn to him (at most 0.9 rad, one of them held at the limit) and the idle slows to 0.4; away again, both go back', cd.far.ts.every((x) => x > 0.98) && cd.far.turn.every((x) => x < 0.01) && cd.near.ts.every((x) => Math.abs(x - 0.4) < 0.05) && cd.near.turn.length === 3 && cd.near.turn.every((x) => x > 0.1 && x <= 0.9001) && Math.max(...cd.near.turn) > 0.85 && cd.near.ang.every((x) => x > 0.1) && cd.near.clips.every((c) => c === 'Sitting_Idle_Loop') && cd.back.ts.every((x) => x > 0.95) && cd.back.turn.every((x) => x < 0.05), JSON.stringify(cd));
  // something is wrong in the sky
  const sk = await ev(async () => { const F = window.__frontier, P = F.player, N = F.world.npcs, T = N.list.filter((q) => q.role === 'talk'), sl = (t) => new Promise((r) => setTimeout(r, t)), wrap = (d) => Math.atan2(Math.sin(d), Math.cos(d)), stop = Date.now() + 90000;
    P.position.set(2, 0, 4.4); P.state.vel.set(0, 0, 0); while (N.sky && Date.now() < stop) await sl(50);
    N.debug.sky(); while (N.sky !== 'stare' && Date.now() < stop) await sl(20);
    const t0 = N.time; let mid = null, dur = null; const aimErr = () => T.map((q) => +Math.abs(wrap(q.yaw - Math.atan2(75 - q.root.position.x, -75 - q.root.position.z))).toFixed(2));
    while (N.sky === 'stare' && Date.now() < stop) { await sl(30); if (!mid && N.time - t0 > 2.7) mid = { err: aimErr(), clips: T.map((q) => q.clip()) }; } dur = +(N.time - t0).toFixed(2);
    const talkingAfter = []; while (N.sky && Date.now() < stop) { await sl(30); talkingAfter.push(T.filter((q) => q.clip() === 'Idle_Talking_Loop').length); }
    const face = (a, b2) => Math.abs(wrap(Math.atan2(b2.root.position.x - a.root.position.x, b2.root.position.z - a.root.position.z) - a.yaw));
    return { mid, dur, back: [+face(T[0], T[1]).toFixed(2), +face(T[1], T[0]).toFixed(2)], talking: T.filter((q) => q.clip() === 'Idle_Talking_Loop').length, talkingAfter: talkingAfter.slice(0, 3) }; });
  ok('the sky: the two street talkers stop, turn to the crash site (atan2(75 - x, -75 - z)) and hold Idle_Loop; the stare is under 4 s', sk.mid && sk.mid.err.every((x) => x < 0.1) && sk.mid.clips.every((c) => c === 'Idle_Loop') && sk.dur > 2.5 && sk.dur < 4, JSON.stringify([sk.mid, sk.dur]));
  ok('the sky: then they turn back to face each other and the talking resumes with one of them talking', sk.back.every((x) => x < 0.2) && sk.talking === 1, JSON.stringify([sk.back, sk.talking, sk.talkingAfter]));
  ok('no page errors', errs.length === 0, errs.join('|'));
  console.log(fails ? 'FAIL (' + fails + ')' : 'PASS'); await b.close(); server.close(); process.exit(fails ? 1 : 0);
})();
