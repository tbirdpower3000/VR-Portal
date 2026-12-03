// The crashed spacecraft, out in the desert at about (75, -75), with its aliens. A feature of its own (js/features/crash.js):
// setup(ctx) builds the site and returns { update(dt, t, playing) }. Models: CC0 Quaternius (models/space/, see CREDITS.txt).
// Everything but the models (crater, scorch, debris, smoke, light) is made here in code. The ship's big collision boxes are
// pushed into ctx.world.solid. Shots: the window event 'cc-shot' ({ point, object }) and ctx.world.onShot are both heard;
// ctx.world.crash = { aliens, hit(point, object) } lets the weapon call in directly.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const SITE = { x: 75, z: -75 }, GROUND = -0.5;
const DIR = (f) => new URL('../../models/space/' + f, import.meta.url).href;
// The spaceman (models/people/spaceman.glb, the cowboy's skeleton) stands by the dome in Idle_Talking_Loop, a clip from
// models/anims.glb matched by bone name; the clip alone is cut into models/space/spaceman_talk.glb (0.4 MB, not 5.7), and
// anims.glb is the fallback if that file is missing. If his own file is missing he is simply left out.
const SPACEMAN = true;

export async function setup(ctx) {
  const { THREE, scene, world, player } = ctx;
  const Q = () => (ctx.quality && ctx.quality()) || {};
  const lowQ = !!(Q().ratio && Q().ratio < 0.9);
  const loader = new GLTFLoader();
  const load = (f) => loader.loadAsync(DIR(f)).catch(() => null);
  const [shipG, largeG, smallG, flyG, domeG, panelG] = await Promise.all(['striker.glb', 'enemy_large.glb', 'enemy_small.glb', 'enemy_flying.glb', 'geodesicdome.glb', 'solarpanel_ground.glb'].map(load));

  const site = new THREE.Group(); site.name = 'crashSite'; scene.add(site);
  let seed = 1234; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; /* (the same site every time) */
  const noise = (a) => Math.sin(a * 3.1) * 0.5 + Math.sin(a * 7.3 + 1.7) * 0.3 + Math.sin(a * 13.9 + 0.4) * 0.2;
  const shade = (obj) => obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  // ---- the ship: lying on its belly, nose ploughed into the ground, one wing dug in ----
  // (striker.glb's nose is its +z end: the canopy and the two forward prongs; the engines are at -z. At yaw 3.6 the nose points
  // away from town and to the left, so from the town edge the ship is seen three-quarter, side on, not end on.)
  const ship = new THREE.Group(); site.add(ship);
  const YAW = 3.6, PITCH = 0.2, ROLL = 0.35, BURY = 3.2; /* (~11 degrees nose down, ~20 degrees of roll; the lowest point BURY m under, which
     puts the nose ~0.6 m underground and the top of the tail ~5 m up) */
  let noseX = SITE.x, noseZ = SITE.z, hullBoxes = [];
  if (shipG) {
    const m = shipG.scene; m.scale.setScalar(2.4); ship.add(m); shade(m); ship.updateMatrixWorld(true);
    const local = new THREE.Box3().setFromObject(m); /* (the hull's box in the ship's own frame, measured before it is turned: turning a box and boxing it again only swells it) */
    ship.rotation.order = 'YXZ'; ship.rotation.set(PITCH, YAW, ROLL); ship.position.set(SITE.x, 0, SITE.z); ship.updateMatrixWorld(true);
    // bury the lowest point (the nose and the low wing's prong) BURY m, and stand the hull on that
    let low = Infinity, lowV = new THREE.Vector3(), v = new THREE.Vector3();
    m.traverse((o) => { if (o.isMesh) { const p = o.geometry.attributes.position, step = Math.max(1, (p.count / 4000) | 0); for (let i = 0; i < p.count; i += step) { v.fromBufferAttribute(p, i).applyMatrix4(o.matrixWorld); if (v.y < low) { low = v.y; lowV.copy(v); } } } });
    ship.position.y += GROUND - BURY - low; ship.updateMatrixWorld(true);
    { const n = m.localToWorld(new THREE.Vector3(0, 0, 4.2)); noseX = n.x; noseZ = n.z; } /* (the nose tip, in the model's own units: the crater is round it) */
    // collision: the hull cut in slices along its length, each slice's own box (so the tilted tail is passable underneath)
    const N = 9, lo = local.min.z, len = (local.max.z - lo) / N;
    for (let i = 0; i < N; i++) {
      const b = new THREE.Box3(new THREE.Vector3(local.min.x, local.min.y, lo + i * len), new THREE.Vector3(local.max.x, local.max.y, lo + (i + 1) * len));
      b.min.x *= 0.85; b.max.x *= 0.85; b.applyMatrix4(ship.matrixWorld); b.min.y = Math.max(b.min.y, GROUND); b.max.y = Math.max(b.max.y, b.min.y + 0.2); hullBoxes.push(b); world.solid.push(b); /* (a little narrower than the wings: no snagging on a tip) */
    }
  }
  const shipC = ship.position.clone(); if (hullBoxes.length) { const bb = new THREE.Box3(); hullBoxes.forEach((b) => bb.union(b)); bb.getCenter(shipC); }

  // ---- the ground: crater ring, scorch, furrow ----
  const dirMat = new THREE.MeshStandardMaterial({ color: 0x7a4c2e, roughness: 1, flatShading: true });
  const ringGeo = (cx, cz, r0, r1, rim, seg, rad) => { /* (a ring of heaped earth: low inside, a lip, then falling away; rough, in code) */
    const pos = [], idx = [], R = 7;
    for (let j = 0; j <= R; j++) for (let i = 0; i < seg; i++) {
      const a = i / seg * Math.PI * 2, u = j / R, n = noise(a * 2 + 3), rr = r0 + (r1 - r0) * u + n * 0.8;
      const h = Math.sin(Math.PI * Math.pow(u, 0.7)) * rim * (0.75 + 0.5 * noise(a * 3 + u * 5)) * (j === 0 || j === R ? 0 : 1);
      pos.push(Math.cos(a) * rr * 1.25, GROUND + 0.015 + Math.max(0, h), Math.sin(a) * rr);
    }
    for (let j = 0; j < R; j++) for (let i = 0; i < seg; i++) { const a = j * seg + i, b = j * seg + (i + 1) % seg, c = a + seg, d = b + seg; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); g.computeVertexNormals();
    g.rotateY(rad); g.translate(cx, 0, cz); return g;
  };
  { const g = ringGeo(noseX, noseZ, 3.5, 11, 1.6, 40, YAW); const mesh = new THREE.Mesh(g, dirMat); mesh.castShadow = mesh.receiveShadow = true; site.add(mesh); }
  { const g = ringGeo(noseX, noseZ, 5.5, 8.5, 1.1, 36, YAW + 0.5); const mesh = new THREE.Mesh(g, dirMat); mesh.receiveShadow = true; site.add(mesh); }
  const scorchTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(64, 64, 4, 64, 64, 62);
    gr.addColorStop(0, 'rgba(8,6,5,0.95)'); gr.addColorStop(0.55, 'rgba(14,10,8,0.8)'); gr.addColorStop(0.85, 'rgba(30,20,14,0.3)'); gr.addColorStop(1, 'rgba(30,20,14,0)'); x.fillStyle = gr; x.fillRect(0, 0, 128, 128);
    for (let i = 0; i < 160; i++) { x.fillStyle = 'rgba(0,0,0,' + (rnd() * 0.25) + ')'; x.fillRect(rnd() * 128, rnd() * 128, 2 + rnd() * 5, 2 + rnd() * 5); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const scorchMat = new THREE.MeshBasicMaterial({ map: scorchTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, fog: true });
  const patch = (x, z, w, d, yaw, y) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), scorchMat); m.rotation.y = yaw; m.position.set(x, GROUND + y, z); m.renderOrder = 1; site.add(m); return m; };
  patch(noseX, noseZ, 30, 24, YAW, 0.02); /* the burnt patch round the nose */
  { const back = new THREE.Vector3(-Math.sin(YAW), 0, -Math.cos(YAW)); /* the furrow the ship ploughed on the way in, back towards the tail and beyond */
    const mx = noseX + back.x * 24, mz = noseZ + back.z * 24; patch(mx, mz, 9, 58, Math.atan2(back.x, back.z) + Math.PI, 0.03).rotation.y = YAW; }

  // ---- debris: plates, boxes, bent struts; some glowing teal at the break ----
  const hullMat = new THREE.MeshStandardMaterial({ color: 0x4a4e55, roughness: 0.55, metalness: 0.7, flatShading: true });
  const burntMat = new THREE.MeshStandardMaterial({ color: 0x24211f, roughness: 0.8, metalness: 0.5 });
  const glowMat = new THREE.MeshStandardMaterial({ color: 0x113a36, emissive: 0x19e8c4, emissiveIntensity: 1.8, roughness: 0.4 });
  const debris = new THREE.Group(); site.add(debris);
  for (let i = 0; i < 22; i++) {
    const kind = i % 4, a = rnd() * Math.PI * 2, r = 7 + Math.pow(rnd(), 0.8) * 24, s = 0.5 + rnd() * 1.8;
    const geo = kind === 0 ? new THREE.BoxGeometry(s * 1.6, 0.12, s * 1.1) : kind === 1 ? new THREE.BoxGeometry(s * 0.7, s * 0.5, s * 0.9) : kind === 2 ? new THREE.BoxGeometry(0.14, 0.14, s * 2.4) : new THREE.CylinderGeometry(0.2 + s * 0.15, 0.2 + s * 0.15, s * 0.9, 7);
    const mat = i % 7 === 3 ? glowMat : (i % 3 === 0 ? burntMat : hullMat), m = new THREE.Mesh(geo, mat);
    m.position.set(noseX + Math.cos(a) * r * 1.2, GROUND + 0.05 + rnd() * 0.35, noseZ + Math.sin(a) * r); m.rotation.set((rnd() - 0.5) * 0.7, rnd() * 6.3, (rnd() - 0.5) * 0.7); m.castShadow = m.receiveShadow = true; debris.add(m);
  }

  // ---- lights: a flicker of warm fire and teal glow at the hull ----
  const fire = new THREE.PointLight(0xff9a45, 3, 30, 1.6), teal = new THREE.PointLight(0x28f0cf, 3, 26, 1.8);
  fire.position.copy(shipC).add(new THREE.Vector3(0, -1, 0)); teal.position.copy(shipC).add(new THREE.Vector3(2, 1.5, 3)); site.add(fire, teal);

  // ---- smoke: sprites, rising, widening, fading. One hull vent, and a tall column that can be seen from town ----
  const puffTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
    g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.5, 'rgba(255,255,255,0.4)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const puffs = [], mkPuffs = (n, o) => { for (let i = 0; i < n; i++) { const mat = new THREE.SpriteMaterial({ map: puffTex, color: o.color, transparent: true, depthWrite: false, opacity: 0 }), sp = new THREE.Sprite(mat); sp.renderOrder = 2; site.add(sp); puffs.push({ sp, mat, o, age: (i / n) * o.life, drift: rnd() * 6.28, spin: 0.5 + rnd(), sz: 0.8 + rnd() * 0.6 }); } };
  const vent = shipC.clone().add(new THREE.Vector3(0, 2.2, 0)), col = shipC.clone(); /* (the column rises from the ship's middle, dark at the root) */
  mkPuffs(lowQ ? 14 : 24, { color: 0x3d3835, base: vent, rise: 5.5, life: 7, w0: 2.2, w1: 8, op: 0.55, sway: 1.4 }); /* gentle smoke off the hull */
  mkPuffs(lowQ ? 22 : 36, { color: 0x6b5a4c, low: 0x1c1917, base: col, rise: 42, life: 40, w0: 1.5, w1: 20, op: 1, sway: 5, lean: 12, column: true }); /* the column, ~40 m, to draw the eye from town; it leans downwind as it climbs */

  // ---- things dropped from the ship: a small solar panel and the dome ----
  const domePos = new THREE.Vector3(SITE.x + 20, GROUND, SITE.z + 15.5); /* (where it stood before the ship was laid side on: in view from town, clear of the hull and the furrow) */
  if (domeG) { const d = domeG.scene; d.scale.setScalar(0.8); d.position.copy(domePos); d.rotation.y = 0.6; site.add(d); shade(d); world.solid.push(new THREE.Box3(new THREE.Vector3(domePos.x - 3.2, GROUND, domePos.z - 3.2), new THREE.Vector3(domePos.x + 3.2, GROUND + 4.3, domePos.z + 3.2))); }
  const panelPos = domePos.clone().add(new THREE.Vector3(6, 0, 3));
  if (panelG) { const p = panelG.scene; p.scale.setScalar(1.6); p.position.copy(panelPos); p.rotation.set(0.05, -0.7, 0.07); site.add(p); shade(p); world.solid.push(new THREE.Box3(new THREE.Vector3(panelPos.x - 1.2, GROUND, panelPos.z - 1.3), new THREE.Vector3(panelPos.x + 1.2, GROUND + 1.8, panelPos.z + 1.3))); }
  // the spaceman by the dome, talking (as if to the dome's crew), scaled like the cowboy to about 1.86 m
  const mixers = []; let spaceman = null;
  if (SPACEMAN) {
    try {
      let src = DIR('spaceman_talk.glb'); const anims = loader.loadAsync(src).catch(() => loader.loadAsync(src = new URL('../../models/anims.glb', import.meta.url).href)); /* (the one clip; all of them if it is missing) */
      const [sp, an] = await Promise.all([loader.loadAsync(new URL('../../models/people/spaceman.glb', import.meta.url).href), anims]);
      const fig = sp.scene, box = new THREE.Box3().setFromObject(fig), s = 1.86 / Math.max(0.01, box.max.y - box.min.y);
      fig.scale.setScalar(s); fig.position.y = -box.min.y * s; fig.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } });
      const man = new THREE.Group(); man.name = 'spaceman'; man.add(fig); man.position.copy(domePos).add(new THREE.Vector3(4.2, 0, 3.4)); man.position.y = GROUND;
      man.rotation.y = Math.atan2(domePos.x - man.position.x, domePos.z - man.position.z) + 0.5; site.add(man); /* (half towards the dome, half towards whoever comes up) */
      const mx = new THREE.AnimationMixer(fig), clip = THREE.AnimationClip.findByName(an.animations, 'Idle_Talking_Loop') || THREE.AnimationClip.findByName(an.animations, 'Idle_Loop');
      if (clip) mx.clipAction(clip).play(); mixers.push(mx); world.solid.push(new THREE.Box3(new THREE.Vector3(man.position.x - 0.3, GROUND, man.position.z - 0.3), new THREE.Vector3(man.position.x + 0.3, GROUND + 1.8, man.position.z + 0.3)));
      spaceman = { man, clip: clip && clip.name, src: src.replace(/^.*\/models\//, 'models/') };
    } catch (e) { /* no spaceman: the site stands without him */ }
  }

  // ---- aliens ----
  const aliens = [];
  const tmpV = new THREE.Vector3();
  const mkAlien = (g, kind, x, z, scale, i) => {
    if (!g) return null;
    const root = new THREE.Group(), body = SkeletonUtils.clone(g.scene); body.scale.setScalar(scale); root.add(body); shade(body);
    const mixer = new THREE.AnimationMixer(body), act = {};
    for (const c of g.animations) act[c.name] = mixer.clipAction(c);
    root.position.set(x, kind === 'large' ? GROUND : 0, z); site.add(root);
    const a = { root, body, mixer, act, kind, hp: 2, state: 'wander', cur: null, t: 0, speed: 0.7, home: new THREE.Vector3(x, 0, z), goal: new THREE.Vector3(x, 0, z), wait: rnd() * 3, yaw: rnd() * 6.28, i, scale, sink: 0, lastHit: -9, once: 0, phase: rnd() * 6.28, radius: 3 + rnd() * 3, height: 3.5 + rnd() * 3.5, ang: rnd() * 6.28, spin: 0.15 + rnd() * 0.2 };
    if (kind !== 'large') root.position.y = a.height;
    aliens.push(a); mixers.push(mixer); return a;
  };
  const play = (a, name, o) => { const n = a.act[name]; if (!n) return null; o = o || {}; if (a.cur === n && !o.restart) return n; n.reset(); n.setLoop(o.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); n.clampWhenFinished = !!o.once; n.timeScale = o.rate || 1; n.enabled = true; n.setEffectiveWeight(1); if (a.cur && a.cur !== n) n.crossFadeFrom(a.cur, 0.25, false); n.play(); a.cur = n; return n; };
  // three big ones on the town side of the wreck, wandering; five small and flying ones about the hull
  const away = new THREE.Vector3(-0.7, 0, 0.7); /* (from the wreck towards town) */
  [[0, 20, 6], [1, 16, -10], [2, 24, 14]].forEach(([i, d, off]) => { const x = shipC.x + away.x * d + off * 0.7, z = shipC.z + away.z * d + off * 0.7; const a = mkAlien(largeG, 'large', x, z, 0.55, i); if (a) { play(a, 'Idle'); a.act.Idle && (a.act.Idle.time = rnd() * 2); } });
  for (let i = 0; i < 5; i++) { const fly = i % 2 === 1, a = mkAlien(fly ? flyG : smallG, fly ? 'fly' : 'small', shipC.x, shipC.z, 0.38, 10 + i); if (a) { a.ang = i * 1.3; a.radius = 5 + (i % 3) * 1.8; a.hp = 2; play(a, 'Flying_Idle', { rate: 1 }); } }

  // ---- shots ----
  const rootOf = (obj) => { for (let o = obj; o; o = o.parent) { const a = aliens.find((x) => x.root === o); if (a) return a; } return null; };
  const hit = (point, object) => {
    let a = object ? rootOf(object) : null;
    if (!a && point) { let best = 1.6; for (const x of aliens) { if (x.state === 'dead') continue; const c = x.root.position.y + (x.kind === 'large' ? 1.0 : 0.6); const d = Math.hypot(point.x - x.root.position.x, point.y - c, point.z - x.root.position.z); if (d < best) { best = d; a = x; } } }
    if (!a || a.state === 'dead') return false; const now = performance.now() / 1000; if (now - a.lastHit < 0.15) return true; a.lastHit = now;
    a.hp--; if (a.hp > 0) { a.state = 'hurt'; a.t = 0; play(a, 'HitReact', { once: true, restart: true }); } else { a.state = 'dead'; a.t = 0; play(a, 'Death', { once: true, restart: true }); }
    return true;
  };
  addEventListener('cc-shot', (e) => { const d = e.detail || {}; hit(d.point, d.object); });
  const prev = world.onShot; world.onShot = function (s) { if (prev) try { prev.apply(this, arguments); } catch (e) {} if (s) hit(s.point || s, s.object); };
  // the arrival: the first time the player comes within 40 m, the teal glow flares, the flyers close in tight above the hull,
  // and the three big ones stop and turn to him together. Once only. (t is the site's own clock, so it follows game time.)
  const beat = { on: false, done: false, t: 0 };
  world.crash = { aliens, hit, site, spaceman, beat, shipC };

  // ---- each frame ----
  const turnTo = (a, want, dt, rate) => { let d = want - a.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); a.yaw += d * Math.min(1, dt * rate); a.root.rotation.y = a.yaw; return Math.abs(d); };
  const pp = player.position;
  function updateAlien(a, dt, t) {
    a.t += dt; const dx = pp.x - a.root.position.x, dz = pp.z - a.root.position.z, dist = Math.hypot(dx, dz);
    if (a.state === 'dead') { const P = a.root.position; /* (a flyer falls to the sand first; then, 2 s after the shot, it sinks and is gone) */
      if (P.y > GROUND) { a.vy = (a.vy || 0) - 9.8 * dt; P.y = Math.max(GROUND, P.y + a.vy * dt); a.root.rotation.z = Math.min(1.2, a.root.rotation.z + dt * 1.5); }
      else if (a.t > 2) { P.y -= dt * 0.9; if (a.t > 4.2) a.root.visible = false; } return; }
    if (a.state === 'hurt') { if (a.t > 0.9) { a.state = 'wander'; a.t = 0; a.cur = null; a.kind === 'large' ? play(a, 'Idle') : play(a, 'Flying_Idle'); } if (a.kind !== 'large') bob(a, t, dt, true); return; }
    if (a.kind !== 'large') { bob(a, t, dt, false); return; }
    if (a.state === 'notice') { /* turn to face him, wave (or punch), then stand facing him until he goes */
      const e = turnTo(a, Math.atan2(dx, dz), dt, 4);
      if (!a.once && e < 0.35) { a.once = 1; play(a, a.i % 2 ? 'Punch' : 'Wave', { once: true, restart: true }); a.t = 0; }
      else if (a.once === 1 && a.t > 1.6) { a.once = 2; play(a, 'Idle'); }
      if (dist > 18 && !beat.on) { a.state = 'wander'; a.once = 0; a.wait = 0.5; play(a, 'Idle'); } return;
    }
    if (dist < 15 && player.state && a.state !== 'notice') { a.state = 'notice'; a.once = 0; a.t = 0; play(a, 'Idle'); return; }
    // wander: walk slowly to a spot near the wreck, stand a while, choose another
    if (a.wait > 0) { a.wait -= dt; if (a.wait <= 0) { const ang = rnd() * 6.28, r = 3 + rnd() * 8; a.goal.set(a.home.x + Math.cos(ang) * r, 0, a.home.z + Math.sin(ang) * r); const sx = shipC.x - a.goal.x, sz = shipC.z - a.goal.z; if (Math.hypot(sx, sz) < 15) { a.goal.x -= sx * 0.3; a.goal.z -= sz * 0.3; } play(a, 'Walk', { rate: 0.7 }); } return; }
    const gx = a.goal.x - a.root.position.x, gz = a.goal.z - a.root.position.z, gd = Math.hypot(gx, gz);
    if (gd < 0.6) { a.wait = 2 + rnd() * 4; play(a, 'Idle'); return; }
    turnTo(a, Math.atan2(gx, gz), dt, 3); a.root.position.x += Math.sin(a.yaw) * a.speed * dt; a.root.position.z += Math.cos(a.yaw) * a.speed * dt;
  }
  let ring = 0; /* (0 the flyers' own loose orbits, 1 the arrival's tight ring: 4 m across the hull, 9 m up) */
  function bob(a, t, dt, hurt) { /* hovering round the hull: a slow orbit, up and down, looking where it goes */
    a.ang += a.spin * dt; const cx = shipC.x, cz = shipC.z, r = (a.radius + 5) * (1 - ring) + 4 * ring;
    const x = cx + Math.cos(a.ang) * r, z = cz + Math.sin(a.ang) * r, y = a.height * (1 - ring) + 9 * ring + Math.sin(t * 1.3 + a.phase) * 0.5;
    if (a.state === 'dead') return; a.root.position.set(x, y, z); a.yaw = -a.ang + 0.0; a.root.rotation.y = Math.atan2(-Math.sin(a.ang), Math.cos(a.ang)) + (a.spin > 0 ? 0 : Math.PI);
    if (hurt) a.root.position.y -= 0.3;
  }
  let flick = 0;
  return {
    update(dt, t, playing) {
      dt = Math.min(dt, 0.1); const far = Math.hypot(pp.x - SITE.x, pp.z - SITE.z) > 190; /* (a long way off the site is drawn but hardly worked) */
      // smoke
      for (const p of puffs) { p.age += dt; const o = p.o, u = p.age / o.life; if (u >= 1) { p.age = 0; p.drift = rnd() * 6.28; } const k = Math.min(1, p.age / o.life);
        p.sp.position.set(o.base.x + Math.cos(p.drift) * o.sway * k + (o.lean ? k * k * o.lean : k * 1.5), o.base.y + k * o.rise, o.base.z + Math.sin(p.drift) * o.sway * k);
        const w = (o.w0 + (o.w1 - o.w0) * k) * p.sz; p.sp.scale.set(w, w, 1); p.mat.rotation += dt * 0.1 * p.spin; p.mat.opacity = o.column ? o.op * Math.min(1, k * 10) * Math.pow(1 - k, 1.3) : o.op * Math.sin(Math.PI * Math.pow(k, 0.6)) * (1 - 0.3 * k);
        if (o.low) { const low = k < 0.15; if (p.low !== low) { p.low = low; p.mat.color.setHex(low ? o.low : o.color); } } } /* (the lowest 15% soot-black: the column has a root) */
      // the arrival beat
      if (!beat.done && !beat.on && Math.hypot(pp.x - shipC.x, pp.z - shipC.z) < 40) { beat.on = true; beat.t = 0;
        for (const a of aliens) if (a.kind === 'large' && (a.state === 'wander' || a.state === 'notice')) { a.state = 'notice'; a.once = 0; a.t = 0; play(a, 'Idle'); } }
      let flare = 0; ring = 0;
      if (beat.on) { const b = (beat.t += dt); flare = b < 1.5 ? b / 1.5 : Math.max(0, 1 - (b - 1.5) / 2.5); /* (up to 20 in 1.5 s, back down in 2.5 s) */
        ring = b < 1 ? b * b * (3 - 2 * b) : b < 6 ? 1 : Math.max(0, 1 - (b - 6) / 1.5); if (b > 7.5) { beat.on = false; beat.done = true; ring = 0; } }
      // light flicker
      flick += dt; const f = 0.7 + 0.3 * Math.sin(t * 17) * Math.sin(t * 5.3 + 1) + (Math.random() - 0.5) * 0.25; fire.intensity = 6 * Math.max(0.3, f);
      const tl = 7 * (0.75 + 0.25 * Math.sin(t * 3.1 + Math.sin(t * 9) * 1.2)); teal.intensity = tl + (20 - tl) * flare;
      glowMat.emissiveIntensity = 1.4 + 0.5 * Math.sin(t * 2.4);
      for (const a of aliens) { if (far && a.state !== 'dead') continue; updateAlien(a, dt, t); }
      for (const m of mixers) m.update(far ? 0 : dt);
    },
  };
}
