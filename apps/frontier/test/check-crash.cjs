// Checks the crash site (js/features/crash.js) in a desktop browser with software graphics. node apps/frontier/test/check-crash.cjs [--shots folder]
// The waits follow the site's own clock (world.crash.clock), not the wall's: on a busy machine a second of wall time can be a tenth of one in the game.
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const ROOT = path.join(__dirname, '../../..'), i0 = process.argv.indexOf('--shots'), SHOTS = i0 > 0 ? process.argv[i0 + 1] : null;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json' };
const server = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html'; const f = path.join(ROOT, p); if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
let fails = 0; const ok = (n, p, got) => { if (!p) fails++; console.log((p ? '  PASS ' : '  FAIL ') + n + (p || got == null ? '' : '  (got ' + got + ')')); };
(async () => {
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const b = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await (await b.newContext({ viewport: { width: 800, height: 450 } })).newPage(), errs = [], asked = [];
  p.on('pageerror', (e) => errs.push(e.message)); p.on('console', (m) => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errs.push(m.text().slice(0, 160)); });
  p.on('request', (r) => asked.push(r.url()));
  /* (a 404 counts, except another feature's module not yet written: js/features/<other>.js is optional by the feature contract) */
  p.on('response', (r) => { if (r.status() >= 400) { const u = r.url(); if (!/\/js\/features\/(?!crash\.js)[a-z]+\.js/.test(u)) errs.push(r.status() + ' ' + u.replace(/^https?:\/\/[^/]+/, '')); } });
  await p.addInitScript(() => { try { localStorage.clear(); localStorage.setItem('copperCreek:quality', '"low"'); } catch (e) {}
    /* (every alien's furthest step towards the town, and every punch that landed, from the start) */
    window.__cc = { minX: Infinity, maxZ: -Infinity, hurts: [] }; addEventListener('cc-hurt', (e) => { const C = window.__frontier && window.__frontier.world.crash; const d = e.detail; let who = -1, best = 9; if (C) C.aliens.forEach((a, i) => { const q = Math.hypot(a.root.position.x - d.from.x, a.root.position.z - d.from.z); if (q < best) { best = q; who = i; } }); window.__cc.hurts.push({ at: C ? C.clock : 0, d, who }); }); });
  await p.goto('http://127.0.0.1:' + server.address().port + '/apps/frontier/?only=' + (SHOTS ? 'crash,scenery,grade' : 'crash'), { waitUntil: 'load' });
  await p.waitForFunction(() => window.__frontier && window.__frontier.S.frames > 5, null, { timeout: 120000 });
  await p.evaluate(() => window.__frontier.featuresReady);
  const ev = (f, a) => p.evaluate(f, a);
  await p.click('#play').catch(() => {});
  await ev(() => { const F = window.__frontier; F.auto = false; F.player.position.set(0, 0, 2); /* (in town, out of the way) */
    window.__ccWatch = setInterval(() => { const C = F.world.crash; if (!C) return; for (const a of C.aliens) { if (!a.root.visible) continue; window.__cc.minX = Math.min(window.__cc.minX, a.root.position.x); window.__cc.maxZ = Math.max(window.__cc.maxZ, a.root.position.z); } }, 50);
    /* in the page: wait until f() or until the site's clock has run game seconds (or the wall's cap) */
    window.__until = async (f, game, wall) => { const C = F.world.crash, c0 = C.clock, t0 = performance.now(); while (!f() && C.clock - c0 < game && performance.now() - t0 < (wall || 300000)) await new Promise((r) => setTimeout(r, 50)); return f(); };
    window.__place = (x, z) => { const P = F.player; P.position.set(x, -0.5, z); P.state.vel.set(0, 0, 0); P.input.fwd = 0; }; });

  const s = await ev(() => { const F = window.__frontier, C = F.world.crash; return { err: F.featureErrors.crash || null, has: F.feats.some((f) => f.name === 'crash'), n: C && C.aliens.length, kinds: C && [...new Set(C.aliens.map((a) => a.kind))] }; });
  ok('the feature loads with no error', s.has && !s.err && errs.length === 0, JSON.stringify(s) + ' ' + errs.join('|'));
  // ---- no flyers ----
  const fly = await ev(() => { const F = window.__frontier, C = F.world.crash, site = F.scene.getObjectByName('crashSite'); let high = 0;
    for (const a of C.aliens) { const g = C.ground + C.heightAt(a.root.position.x, a.root.position.z); high = Math.max(high, a.root.position.y - g); }
    let names = []; site.traverse((o) => { if (/fly|small/i.test(o.name)) names.push(o.name); }); return { n: C.aliens.length, kinds: [...new Set(C.aliens.map((a) => a.kind))], high: +high.toFixed(2), names: names.slice(0, 5) }; });
  ok('no flyers: 4-5 aliens, all large, all on the ground; no small or flying alien asked for or made', fly.n >= 4 && fly.n <= 5 && fly.kinds.join() === 'large' && fly.high < 0.3 && !fly.names.length && !asked.some((u) => /enemy_(flying|small)/.test(u)), JSON.stringify(fly) + ' ' + asked.filter((u) => /enemy_/.test(u)).join(' '));
  // ---- the aliens look the part, and nothing friendly is even possible ----
  const look = await ev(() => { const F = window.__frontier, C = F.world.crash, T = F.THREE; return C.aliens.map((a) => { const b = new T.Box3().setFromObject(a.body, true); let eyes = 0; a.body.traverse((o) => { if (o.userData.eye && o.material.toneMapped === false && Math.max(o.material.color.r, o.material.color.g) > 1) eyes++; });
    let tinted = false; a.body.traverse((o) => { if (o.isSkinnedMesh && o.material.customProgramCacheKey && o.material.customProgramCacheKey() === 'cc-alien-skin') tinted = true; });
    return { h: +(b.max.y - b.min.y).toFixed(2), eyes, tinted, clips: Object.keys(a.act) }; }); });
  ok('menacing: 2.2-2.4 m tall, dark re-tinted skin, two glowing eyes each', look.every((q) => q.h >= 2.1 && q.h <= 2.5 && q.eyes === 2 && q.tinted), JSON.stringify(look.map((q) => [q.h, q.eyes, q.tinted])));
  // ---- the spaceman: hurt, sat against the dome, facing the town ----
  const sm = await ev(() => { const F = window.__frontier, C = F.world.crash, S = C.spaceman; if (!S) return null; const m = S.man, dome = F.world.solid.find((b) => Math.abs((b.min.x + b.max.x) / 2 - 95) < 1 && Math.abs((b.min.z + b.max.z) / 2 + 59.5) < 1);
    const want = Math.atan2(-m.position.x, 10 - m.position.z), e = Math.atan2(Math.sin(want - m.rotation.y), Math.cos(want - m.rotation.y)), bx = new F.THREE.Box3().setFromObject(m);
    return { clip: S.clip, src: S.src, sitting: S.sitting, face: +Math.abs(e).toFixed(2), toDome: dome ? +Math.hypot(m.position.x - 95, m.position.z + 59.5).toFixed(2) : -1, top: +(bx.max.y - C.ground).toFixed(2) }; });
  ok('the spaceman sits slumped against the dome (Sitting_Idle_Loop from models/space/spaceman_sit.glb), facing the town', sm && sm.clip === 'Sitting_Idle_Loop' && sm.src === 'models/space/spaceman_sit.glb' && sm.sitting && sm.face < 0.2 && sm.toDome > 3 && sm.toDome < 5.5 && sm.top < 1.5, JSON.stringify(sm));
  // ---- in the ground ----
  const gr = await ev(() => { const F = window.__frontier, T = F.THREE, C = F.world.crash, G = C.ground, m = C.ship.children[0];
    /* the hull's box in its own frame, sampled 10 x 10 x 10 and turned into the world: how much is under the sand */
    const inv = new T.Matrix4().copy(C.ship.matrixWorld).invert(), local = new T.Box3(), v = new T.Vector3();
    m.traverse((o) => { if (!o.isMesh) return; const pa = o.geometry.attributes.position; for (let i = 0; i < pa.count; i++) local.expandByPoint(v.fromBufferAttribute(pa, i).applyMatrix4(o.matrixWorld).applyMatrix4(inv)); });
    let under = 0, n = 0; for (let i = 0; i < 10; i++) for (let j = 0; j < 10; j++) for (let k = 0; k < 10; k++) { v.set(local.min.x + (i + 0.5) / 10 * (local.max.x - local.min.x), local.min.y + (j + 0.5) / 10 * (local.max.y - local.min.y), local.min.z + (k + 0.5) / 10 * (local.max.z - local.min.z)).applyMatrix4(C.ship.matrixWorld); n++; if (v.y < G) under++; }
    const wb = new T.Box3().setFromObject(m);
    /* the crater: one mesh; a rim above the desert, a dish below it, and an edge exactly level with it, in the desert's own texture */
    const cm = C.crater, pa = cm.geometry.attributes.position; let lo = Infinity, hi = -Infinity, edge = 0; const xs = [], N = Math.round(Math.sqrt(pa.count));
    for (let i = 0; i < pa.count; i++) { const y = pa.getY(i); lo = Math.min(lo, y); hi = Math.max(hi, y); const gi = i % N, gj = (i / N) | 0; if (gi === 0 || gj === 0 || gi === N - 1 || gj === N - 1) edge = Math.max(edge, Math.abs(y - G)); }
    const ground = F.scene.children.find((o) => o.isMesh && o !== cm && o.material && o.material.map && o.material.map === cm.material.map);
    const flat = []; F.scene.getObjectByName('crashSite').traverse((o) => { if (o.isMesh && (o.geometry.type === 'PlaneGeometry' || o.geometry.type === 'RingGeometry')) flat.push(o.name || o.geometry.type); });
    /* the trench: halfway from the scar's end to the dish, its middle lower than the ridges either side */
    const k = C.K, sx = 20 + (75 - 20) * (1 - 30 / Math.hypot(55, 55)), sz = -20 - (75 - 20) * (1 - 30 / Math.hypot(55, 55)), mx = (sx + k.x) / 2, mz = (sz + k.z) / 2, dl = Math.hypot(k.x - sx, k.z - sz), ax = -(k.z - sz) / dl, az = (k.x - sx) / dl;
    let ridge = -9; for (let d = 2.5; d <= 6; d += 0.25) ridge = Math.max(ridge, Math.min(C.heightAt(mx + ax * d, mz + az * d), C.heightAt(mx - ax * d, mz - az * d)));
    /* debris: half under, tipped */
    const deb = C.debris.children.map((d) => { d.geometry.computeBoundingBox(); const sz2 = d.geometry.boundingBox.getSize(new T.Vector3()), big = Math.max(sz2.x, sz2.y, sz2.z); const g = G + C.heightAt(d.position.x, d.position.z); return { sunk: g - d.position.y, big, tilt: Math.max(Math.abs(d.rotation.x), Math.abs(d.rotation.z)), blue: d.material.color && d.material.color.b > d.material.color.r + 0.15 }; });
    return { under: +(under / n).toFixed(3), noseY: +(C.noseTip.y - G).toFixed(2), top: +(wb.max.y - G).toFixed(2), lo: +(lo - G).toFixed(2), hi: +(hi - G).toFixed(2), edge: +edge.toFixed(4), shared: !!ground, holed: cm.userData.holed, flat, trench: { mid: +C.heightAt(mx, mz).toFixed(2), ridge: +ridge.toFixed(2) },
      debris: deb.length, sunk: deb.filter((q) => q.sunk > 0.05 * q.big).length, tipped: deb.filter((q) => q.tilt > 0.3).length, blue: deb.filter((q) => q.blue).length }; });
  ok('the hull is at least 35% under the sand (its box sampled 10x10x10), the nose under, the tail up', gr.under >= 0.35 && gr.noseY < -0.5 && gr.top > 4, JSON.stringify({ under: gr.under, noseY: gr.noseY, top: gr.top }));
  ok('the crater is one mesh in the desert\'s own texture: a rim above the sand, a dish below it, an edge level with it, no flat rings or decals', gr.hi > 0.8 && gr.lo < -0.8 && gr.edge < 0.005 && gr.shared && gr.holed && gr.flat.length === 0, JSON.stringify({ hi: gr.hi, lo: gr.lo, edge: gr.edge, shared: gr.shared, holed: gr.holed, flat: gr.flat }));
  ok('the furrow is a trench: lower in the middle than the ridges either side', gr.trench.mid < gr.trench.ridge - 0.4 && gr.trench.ridge > 0.3, JSON.stringify(gr.trench));
  ok('20+ debris pieces, most half buried and tipped, none blue', gr.debris >= 20 && gr.sunk >= gr.debris * 0.8 && gr.tipped >= gr.debris * 0.6 && gr.blue === 0, JSON.stringify({ n: gr.debris, sunk: gr.sunk, tipped: gr.tipped, blue: gr.blue }));
  const geo = await ev(() => { const F = window.__frontier, C = F.world.crash, site = F.scene.getObjectByName('crashSite'); let sprites = 0, lights = 0; site.traverse((o) => { if (o.isSprite) sprites++; if (o.isPointLight) lights++; }); return { hull: C.hullBoxes.length, solid: C.hullBoxes.every((b) => F.world.solid.includes(b)), sprites, lights }; });
  ok('hull collision boxes, smoke sprites, flickering lights', geo.hull >= 6 && geo.solid && geo.sprites >= 20 && geo.lights >= 2, JSON.stringify(geo));
  // ---- the arrival: the first time within 40 m, the teal flares and every alien turns to him; once only ----
  const arr = await ev(async () => { const F = window.__frontier, C = F.world.crash, c = C.shipC; window.dispatchEvent(new Event('cc-down')); window.__place(0, 2); await window.__until(() => false, 1, 20000);
    const before = { on: C.beat.on, done: C.beat.done }, tl = F.scene.getObjectByName('crashSite').children.filter((o) => o.isPointLight)[1]; let teal = 0, turned = null;
    window.__place(c.x - 0.6 * 39, c.z + 0.8 * 39);
    await window.__until(() => { if (C.beat.on) { teal = Math.max(teal, tl.intensity); if (!turned && C.beat.t > 2.2) { const P = F.player.position; turned = C.aliens.filter((a) => a.root.visible).map((a) => { const d = Math.atan2(P.x - a.root.position.x, P.z - a.root.position.z) - a.root.rotation.y; return [a.state, +Math.abs(Math.atan2(Math.sin(d), Math.cos(d))).toFixed(2)]; }); } } return C.beat.done; }, 12, 240000);
    const done = C.beat.done; window.__place(c.x - 0.6 * 70, c.z + 0.8 * 70); await window.__until(() => false, 1, 20000); window.__place(c.x - 0.6 * 39, c.z + 0.8 * 39); await window.__until(() => false, 1, 20000);
    const again = C.beat.on; window.dispatchEvent(new Event('cc-down')); window.__place(0, 2); return { before, done, again, teal: +teal.toFixed(1), turned }; });
  ok('arrival at 40 m, once: the teal flares to ~20 and every alien turns to face the player', !arr.before.on && !arr.before.done && arr.done && !arr.again && arr.teal > 17 && arr.turned && arr.turned.length >= 4 && arr.turned.every((q) => ['alert', 'snarl', 'chase', 'attack'].includes(q[0]) && q[1] < 0.6), JSON.stringify(arr));
  const walk = await ev(async () => { const F = window.__frontier, C = F.world.crash, P = F.player; const big = C.hullBoxes.slice().sort((a, b) => (b.max.y - b.min.y) * (b.max.x - b.min.x) - (a.max.y - a.min.y) * (a.max.x - a.min.x))[0], c = big.getCenter(new F.THREE.Vector3());
    window.__place(big.min.x - 12, c.z); P.cam.yaw = -Math.PI / 2; P.input.fwd = 1; let inside = false; const v = new F.THREE.Vector3();
    await window.__until(() => { v.set(P.position.x, P.position.y + 1, P.position.z); if (C.hullBoxes.some((b) => b.containsPoint(v))) inside = true; return false; }, 8, 120000); P.input.fwd = 0;
    return { x: +P.position.x.toFixed(2), from: +(big.min.x - 12).toFixed(2), minx: +big.min.x.toFixed(2), inside }; });
  ok('the player cannot walk through the hull', !walk.inside && walk.x > walk.from + 1, JSON.stringify(walk));

  // ---- patrol ----
  const w0 = await ev(async () => { window.dispatchEvent(new Event('cc-down')); window.__place(0, 2); await window.__until(() => false, 6, 120000); return window.__frontier.world.crash.aliens.map((a) => [a.root.position.x, a.root.position.z, a.state]); });
  const w1 = await ev(async (w0) => { const L = window.__frontier.world.crash.aliens; await window.__until(() => L.some((a, i) => Math.hypot(a.root.position.x - w0[i][0], a.root.position.z - w0[i][1]) > 1), 20, 200000); return L.map((a) => [a.root.position.x, a.root.position.z, a.state]); }, w0);
  ok('they patrol round the wreck when the player is away', w0.every((q) => q[2] === 'patrol') && w1.some((q, i) => Math.hypot(q[0] - w0[i][0], q[1] - w0[i][1]) > 1), JSON.stringify([w0.map((q) => q[2]), w1.map((q, i) => +Math.hypot(q[0] - w0[i][0], q[1] - w0[i][1]).toFixed(2))]));
  // ---- the charge: within 30 m, a 0.6 s snarl (Duck), then a run at him, fanned out; within 1.7 m, punches 1.4 s apart ----
  const ch = await ev(async () => { const F = window.__frontier, C = F.world.crash, a = C.aliens[0], P = a.root.position, out = { seen: [] };
    const k = C.K, dx = P.x - k.x, dz = P.z - k.z, l = Math.hypot(dx, dz) || 1; let x = P.x + dx / l * 24, z = P.z + dz / l * 24; x = Math.max(x, 34); z = Math.min(z, -24); window.__place(x, z); out.start = +Math.hypot(x - P.x, z - P.z).toFixed(1);
    const h0 = window.__cc.hurts.length; let snarlAt = -1, chaseAt = -1, clip = null, minGap = Infinity;
    await window.__until(() => { if (a.state === 'snarl' && snarlAt < 0) { snarlAt = C.clock; clip = a.cur && a.cur.getClip().name; } if (a.state === 'chase' && snarlAt >= 0 && chaseAt < 0) chaseAt = C.clock; if (!out.seen.includes(a.state)) out.seen.push(a.state); return chaseAt >= 0; }, 6, 120000);
    out.snarl = +(chaseAt - snarlAt).toFixed(2); out.clip = clip;
    await window.__until(() => { const L = C.aliens.filter((b) => b.state === 'chase' || b.state === 'attack'); for (let i = 0; i < L.length; i++) for (let j = i + 1; j < L.length; j++) minGap = Math.min(minGap, Math.hypot(L[i].root.position.x - L[j].root.position.x, L[i].root.position.z - L[j].root.position.z)); return window.__cc.hurts.length >= h0 + 4; }, 40, 400000);
    const hs = window.__cc.hurts.slice(h0), byA = {}; for (const h of hs) (byA[h.who] = byA[h.who] || []).push(h.at);
    let gap = Infinity; for (const k2 in byA) for (let i = 1; i < byA[k2].length; i++) gap = Math.min(gap, byA[k2][i] - byA[k2][i - 1]);
    const near = hs.length ? hs.map((h) => +Math.hypot(h.d.from.x - F.player.position.x, h.d.from.z - F.player.position.z).toFixed(2)) : [];
    return Object.assign(out, { hurts: hs.length, detail: hs[0] && hs[0].d, near: near.slice(0, 6), gap: +gap.toFixed(2), minGap: +minGap.toFixed(2), punches: C.aliens.reduce((n, b) => n + b.punches, 0) }); });
  ok('within 30 m an alien snarls (Duck, ~0.6 s), then runs at the player', ch.start < 30 && ch.clip === 'Duck' && ch.snarl >= 0.5 && ch.snarl < 0.9, JSON.stringify({ start: ch.start, seen: ch.seen, clip: ch.clip, snarl: ch.snarl }));
  ok('within 1.7 m they punch: each landed punch fires cc-hurt { amount: 1, from, by: alien }, 1.4 s or more apart', ch.hurts >= 4 && ch.detail && ch.detail.amount === 1 && ch.detail.by === 'alien' && typeof ch.detail.from.x === 'number' && ch.near.every((d) => d < 2.1) && ch.gap >= 1.35, JSON.stringify({ hurts: ch.hurts, detail: ch.detail, near: ch.near, gap: ch.gap }));
  ok('they spread out as they close in (no two closer than 0.9 m)', ch.minGap > 0.9, JSON.stringify({ minGap: ch.minGap }));
  // ---- cc-down: back to patrol ----
  const dn = await ev(async () => { const C = window.__frontier.world.crash; const was = C.aliens.map((a) => a.state); window.dispatchEvent(new Event('cc-down')); const now = C.aliens.map((a) => a.state); await window.__until(() => false, 2, 60000); return { was, now, later: C.aliens.map((a) => a.state) }; });
  ok("'cc-down' sends every alien back to patrol", dn.was.some((q) => q === 'chase' || q === 'attack') && dn.now.every((q) => q === 'patrol') && dn.later.every((q) => q === 'patrol'), JSON.stringify(dn));
  // ---- the town: lure them to its edge, step inside; they stop at the limits and go back ----
  const tw = await ev(async () => { const F = window.__frontier, C = F.world.crash; await window.__until(() => C.calm <= 0, 8, 120000);
    const a = C.aliens[1], P = a.root.position, path = []; for (let f = 0; f <= 1.0001; f += 0.125) path.push([P.x + (33 - P.x) * f, P.z + (-23 - P.z) * f]);
    window.__place(P.x - 12, P.z + 12); await window.__until(() => a.state === 'chase', 6, 120000);
    for (const [x, z] of path) { window.__place(x, z); await window.__until(() => false, 0.9, 30000); }
    window.__place(26, -14); await window.__until(() => false, 3, 60000); const st = C.aliens.map((b) => b.state); window.__place(0, 2); await window.__until(() => false, 2, 60000);
    return { minX: +window.__cc.minX.toFixed(2), maxZ: +window.__cc.maxZ.toFixed(2), inTown: st }; });
  ok('they never go past the town limits (x < 30 or z > -20); with the player in town they give up', tw.minX >= 30 && tw.maxZ <= -20 && tw.inTown.every((q) => q === 'patrol' || q === 'dead' || q === 'gone'), JSON.stringify(tw));
  // ---- give up past 45 m ----
  const gu = await ev(async () => { const F = window.__frontier, C = F.world.crash; const a = C.aliens[2], P = a.root.position; window.__place(Math.max(34, P.x - 15), Math.min(-24, P.z + 15)); await window.__until(() => a.state === 'chase', 6, 120000); const chasing = a.state;
    const k = C.K; window.__place(k.x + 52, k.z - 30); await window.__until(() => a.state === 'patrol', 3, 60000); return { chasing, after: a.state, dist: +Math.hypot(F.player.position.x - P.x, F.player.position.z - P.z).toFixed(1) }; });
  ok('more than 45 m away, they give up and go back to patrol', gu.chasing === 'chase' && gu.after === 'patrol' && gu.dist > 45, JSON.stringify(gu));
  // ---- nothing friendly ----
  const fr = await ev(() => { const C = window.__frontier.world.crash; return { played: [...C.played], acts: [...new Set(C.aliens.flatMap((a) => Object.keys(a.act)))] }; });
  ok('nothing friendly: no Wave, Yes or No action exists or has played', !fr.acts.some((n) => /^(Wave|Yes|No)$/.test(n)) && !fr.played.some((n) => /^(Wave|Yes|No)$/.test(n)) && fr.played.includes('Punch') && fr.played.includes('Run'), JSON.stringify(fr));
  // ---- three shots: HitReact and a 0.5 m stagger twice, then Death; it sinks and goes; it comes back out of sight ----
  const shot = await ev(async () => { const F = window.__frontier, C = F.world.crash, T = F.THREE; window.dispatchEvent(new Event('cc-down')); window.__place(0, 2); await window.__until(() => false, 1, 20000);
    const a = C.aliens[3], res = { hits: [] }, fire = (obj) => { const pt = a.root.position.clone(); pt.y += 1.2; window.dispatchEvent(new CustomEvent('cc-shot', { detail: { point: pt, object: obj } })); };
    C.tune.respawn = 6; /* (60 s in the game; shortened here to see it happen) */
    window.__place(a.root.position.x - 20, a.root.position.z + 20); await window.__until(() => false, 0.3, 20000);
    for (let k = 0; k < 2; k++) { const p0 = a.root.position.clone(); fire(k ? null : a.body.children[0]); const s1 = a.state, clip = a.cur && a.cur.getClip().name; await window.__until(() => false, 0.45, 30000);
      const moved = Math.hypot(a.root.position.x - p0.x, a.root.position.z - p0.z); res.hits.push([s1, clip, +moved.toFixed(2)]); await window.__until(() => a.state !== 'hurt', 3, 60000); window.__place(a.root.position.x - 20, a.root.position.z + 20); }
    fire(null); res.s3 = a.state; res.clip3 = a.cur && a.cur.getClip().name; const y0 = a.root.position.y; let y1 = y0; await window.__until(() => { if (a.root.visible) y1 = a.root.position.y; return !a.root.visible; }, 8, 150000);
    res.sank = +(y0 - y1).toFixed(2); res.gone = !a.root.visible;
    /* he stands 40 m out looking away from the wreck, calm (no charge): it must come back where he is not looking */
    { const k = C.K, P = F.player; window.__place(k.x - 0.6 * 40, k.z + 0.8 * 40); const dx = P.position.x - k.x, dz = P.position.z - k.z; P.cam.yaw = Math.atan2(-dx, -dz); window.dispatchEvent(new Event('cc-down')); }
    await window.__until(() => a.root.visible, 12, 300000); res.back = a.root.visible; res.hp = a.hp; res.state = a.state; F.camera.updateMatrixWorld(); const fr2 = new T.Frustum().setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(F.camera.projectionMatrix, F.camera.matrixWorldInverse));
    const at = a.root.position.clone(); at.y += 1.2; res.seen = fr2.containsPoint(at) && Math.hypot(at.x - F.player.position.x, at.z - F.player.position.z) < 70; C.tune.respawn = C.RESPAWN; res.respawn = C.RESPAWN; return res; });
  ok('three revolver hits: HitReact with a ~0.5 m stagger, twice; then Death; it sinks and goes', shot.hits.length === 2 && shot.hits.every((q) => q[0] === 'hurt' && q[1] === 'HitReact' && q[2] > 0.3 && q[2] < 0.75) && shot.s3 === 'dead' && shot.clip3 === 'Death' && shot.sank > 0.5 && shot.gone, JSON.stringify(shot));
  ok('it comes back after 60 s, out of the player\'s sight, whole', shot.respawn === 60 && shot.back && shot.hp === 3 && shot.state === 'patrol' && !shot.seen, JSON.stringify({ respawn: shot.respawn, back: shot.back, hp: shot.hp, state: shot.state, seen: shot.seen }));
  if (SHOTS) {
    fs.mkdirSync(SHOTS, { recursive: true });
    await ev(() => { window.__frontier.setQuality('medium'); window.dispatchEvent(new Event('cc-down')); }); await p.waitForTimeout(1500);
    const view = async (name, x, z, yaw, pitch, dist) => { await ev(([x, z, yaw, pitch, dist]) => { const P = window.__frontier.player; window.__place(x, z); P.cam.yaw = yaw; P.cam.pitch = pitch; P.cam.dist = dist; P.cam.cur = dist; document.getElementById('hint').hidden = true; }, [x, z, yaw, pitch, dist]); await p.waitForTimeout(4000); for (let k = 0; k < 3; k++) { try { await p.screenshot({ path: path.join(SHOTS, name), timeout: 240000 }); break; } catch (e) { if (k === 2) throw e; await p.waitForTimeout(3000); } } };
    await view('close.png', 52, -50, -0.75, 0.1, 4); await view('town-edge.png', 38, -18, -0.57, 0.02, 3);
  }
  ok('no page errors', errs.length === 0, errs.join('|'));
  console.log(fails ? 'FAIL (' + fails + ')' : 'PASS'); await b.close(); server.close(); process.exit(fails ? 1 : 0);
})();
