// Copper Creek: the player, in third person. A block-out cowboy (hat, vest, gun belt) built from boxes, each limb on
// its own joint so it walks and runs; a camera over the shoulder that never passes through a wall; moving by keys
// and mouse, relative to where the camera looks.
//   Keys: W A S D or arrows to move, Shift to run, mouse to look (click the view to hold the mouse), wheel to zoom.
//   (A desktop game: the owner, 3 Dec 2026, "I just want this to be played on desktop".)
// (0.3.0) The cowboy is a figure of real proportions: Quaternius's Universal Base Characters, dressed as a cowboy by
// the asset-pipeline's tailor, moved by the Universal Animation Library (both CC0, models/CREDITS.txt); idle, walk
// and run (a sprint) blended by speed, each at the pace of the feet. (0.2.0's chibi pack figure read wrong beside life-
// size doors: "the proportions are off".) The block-out figure stays: it shows until the model has loaded, if it cannot
// load, and when Block-out figure is ticked on the start card.
// Collision: the player is an upright cylinder (radius 0.3 m, 1.75 m tall); a box is in the way if it reaches above
// the knee, so a step (up to 0.45 m) is climbed and a table is not; standing on the highest walkable top below the knee.
//   const p = createPlayer(scene, world, camera, el)   p.update(dt)   p.position   p.input (for checks)   p.cam
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

export function createPlayer(scene, world, camera, el) {
  const mat = (c, r) => new THREE.MeshStandardMaterial({ color: c, roughness: r == null ? 0.8 : r });
  const C = { skin: mat(0xc08a62, 0.6), shirt: mat(0xd8cfb6), vest: mat(0x3a2a20, 0.7), jeans: mat(0x2e3a4e, 0.9), boot: mat(0x2a1a10, 0.5), hat: mat(0x5a3e28, 0.85), band: mat(0x1a1410), belt: mat(0x3a2414, 0.6), buckle: new THREE.MeshStandardMaterial({ color: 0xc8a050, metalness: 1, roughness: 0.3 }), scarf: mat(0x8a2a22) };
  const part = (parent, w, h, d, m, x, y, z, hang) => { const g = new THREE.BoxGeometry(w, h, d); if (hang) g.translate(0, -h / 2, 0); const mesh = new THREE.Mesh(g, m); mesh.position.set(x, y, z); mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh; };
  const joint = (parent, x, y, z) => { const j = new THREE.Group(); j.position.set(x, y, z); parent.add(j); return j; };
  const root = new THREE.Group(), body = joint(root, 0, 0, 0), hips = joint(body, 0, 0.96, 0);
  part(hips, 0.36, 0.14, 0.22, C.jeans, 0, 0.02, 0); part(hips, 0.4, 0.07, 0.24, C.belt, 0, 0.08, 0); part(hips, 0.07, 0.05, 0.02, C.buckle, 0, 0.08, 0.125);
  part(hips, 0.07, 0.2, 0.06, C.belt, 0.2, 0.0, 0.02); /* (the holster) */
  const chest = joint(hips, 0, 0.1, 0); part(chest, 0.4, 0.52, 0.22, C.shirt, 0, 0.26, 0); part(chest, 0.42, 0.42, 0.24, C.vest, 0, 0.24, -0.002); part(chest, 0.24, 0.05, 0.25, C.scarf, 0, 0.5, 0);
  const neck = joint(chest, 0, 0.53, 0); const head = part(neck, 0.22, 0.25, 0.23, C.skin, 0, 0.14, 0.01);
  const hat = joint(neck, 0, 0.27, 0.01); { const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.28, 0.025, 24), C.hat); brim.castShadow = true; hat.add(brim); const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.15, 16), C.hat); crown.position.y = 0.085; crown.castShadow = true; hat.add(crown); const band = new THREE.Mesh(new THREE.CylinderGeometry(0.142, 0.142, 0.03, 16), C.band); band.position.y = 0.03; hat.add(band); }
  const limb = (parent, x, y, upper, lower, m1, m2, w) => { const top = joint(parent, x, y, 0); part(top, w, upper, w, m1, 0, 0, 0, true); const knee = joint(top, 0, -upper, 0); part(knee, w * 0.92, lower, w * 0.92, m2, 0, 0, 0, true); return { top, knee }; };
  const arms = [-1, 1].map((s) => limb(chest, s * 0.27, 0.47, 0.3, 0.3, C.shirt, C.shirt, 0.11));
  arms.forEach((a, i) => { part(a.knee, 0.09, 0.09, 0.09, C.skin, 0, -0.32, 0); a.top.rotation.z = (i ? -1 : 1) * 0.08; });
  const legs = [-1, 1].map((s) => limb(hips, s * 0.11, 0, 0.47, 0.45, C.jeans, C.jeans, 0.15));
  legs.forEach((l) => part(l.knee, 0.15, 0.1, 0.27, C.boot, 0, -0.42, 0.05));
  scene.add(root);
  const blocks = hips; /* (the block-out figure: everything hangs from the hips) */

  // ---- the animated cowboy ----
  const A = { want: false, k: 0, once: '', t: 0, act: {}, dur: {}, dist: 2.2, cap: 1.3, kick: 0 }; /* (aiming, for the weapon feature: want = right button held; k = how far the aim pose is blended in; once = a one-shot clip playing) */
  const MOD = { ready: false, failed: '', mixer: null, act: {}, w: { idle: 1, walk: 0, run: 0 } };
  const useBlocks = () => !!(document.getElementById('blocks') && document.getElementById('blocks').checked);
  const ld = new GLTFLoader(), get = (u) => new Promise((res, rej) => ld.load(u, res, undefined, rej));
  Promise.all([get('models/cowboy.glb?v=0.3.0'), get('models/anims.glb?v=0.3.0')]).then(([g, an]) => {
    g.animations = an.animations; /* (the animations come apart from the figure: same skeleton, same bone names) */
    const fig = g.scene, box = new THREE.Box3().setFromObject(fig), s = 1.86 / Math.max(0.01, box.max.y - box.min.y); /* (1.86 m with his hat: a man of about 1.78) */
    fig.scale.setScalar(s); fig.position.y = -box.min.y * s;
    fig.traverse((o) => { if (!o.isMesh) return; o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false;
      const m = o.material; if (m && /skin/i.test(m.name || '')) m.color.setHex(0x7a5038); /* (a weathered skin tone, where the pack's figures are dark; set as an sRGB colour: given as linear numbers it came out near white and glowed, the owner's picture, 3 Dec 2026) */
      if (m) { m.roughness = Math.max(0.55, m.roughness == null ? 0.8 : m.roughness); m.metalness = 0; } });
    body.add(fig); MOD.fig = fig; MOD.mixer = new THREE.AnimationMixer(fig);
    for (const [k, n] of [['idle', 'Idle_Loop'], ['walk', 'Walk_Loop'], ['run', 'Sprint_Loop']]) { const c = g.animations.find((a) => a.name === n); if (c) { const a = MOD.mixer.clipAction(c); a.play(); a.setEffectiveWeight(k === 'idle' ? 1 : 0); MOD.act[k] = a; } }
    for (const [k, n, one] of [['aim', 'Pistol_Aim_Neutral'], ['shoot', 'Pistol_Shoot', 1], ['reload', 'Pistol_Reload', 1]]) { const c = g.animations.find((a) => a.name === n); if (!c) continue; const a = MOD.mixer.clipAction(c); A.dur[k] = c.duration; A.act[k] = a; if (one) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } else { a.play(); a.setEffectiveWeight(0); } }
    MOD.clips = g.animations.map((a) => a.name); MOD.ready = !!(MOD.act.idle && MOD.act.walk && MOD.act.run);
  }).catch((e) => { MOD.failed = String((e && e.message) || e).slice(0, 120); });

  // ---- state ----
  const P = { pos: root.position, vel: new THREE.Vector3(), yaw: world.spawnYaw || 0, ground: true, speed: 0, phase: 0, stepY: 0 };
  P.pos.copy(world.spawn);
  const cam = { yaw: (world.spawnYaw || 0) + Math.PI, pitch: 0.18, dist: 3.4, cur: 3.4, look: new THREE.Vector3() };
  const input = { fwd: 0, right: 0, run: false, keys: new Set() };
  const R = 0.3, KNEE = 0.45, TALL = 1.75, WALK = 1.9, RUN = 5.0;

  // ---- keys and mouse ----
  const key = (e, on) => { const k = e.code; if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'].includes(k)) { if (on) input.keys.add(k); else input.keys.delete(k); e.preventDefault(); } };
  addEventListener('keydown', (e) => key(e, true)); addEventListener('keyup', (e) => key(e, false)); addEventListener('blur', () => input.keys.clear());
  el.addEventListener('click', () => { if (el.requestPointerLock) el.requestPointerLock(); });
  addEventListener('mousemove', (e) => { if (document.pointerLockElement === el) { cam.yaw -= e.movementX * 0.0025; cam.pitch = Math.max(-0.5, Math.min(1.1, cam.pitch + e.movementY * 0.0022)); } });
  el.addEventListener('wheel', (e) => { cam.dist = Math.max(1.6, Math.min(7, cam.dist * (e.deltaY > 0 ? 1.1 : 0.9))); e.preventDefault(); }, { passive: false });
  // ---- moving and colliding ----
  const groundAt = (x, z, y) => { let g = -1e9; for (const b of world.walk) if (x >= b.min.x - 0.05 && x <= b.max.x + 0.05 && z >= b.min.z - 0.05 && z <= b.max.z + 0.05 && b.max.y <= y + KNEE && b.max.y > g) g = b.max.y; return g; };
  function push() { // out of every box that stands in the way between the knee and the head
    for (let n = 0; n < 3; n++) for (const b of world.solid) { if (b.max.y <= P.pos.y + KNEE || b.min.y >= P.pos.y + TALL) continue;
      const cx = Math.max(b.min.x, Math.min(P.pos.x, b.max.x)), cz = Math.max(b.min.z, Math.min(P.pos.z, b.max.z)), dx = P.pos.x - cx, dz = P.pos.z - cz, d2 = dx * dx + dz * dz;
      if (d2 >= R * R) continue;
      if (d2 > 1e-8) { const d = Math.sqrt(d2), k = (R - d) / d; P.pos.x += dx * k; P.pos.z += dz * k; }
      else { const o = [P.pos.x - b.min.x + R, b.max.x - P.pos.x + R, P.pos.z - b.min.z + R, b.max.z - P.pos.z + R], m = Math.min(...o), i = o.indexOf(m); if (i === 0) P.pos.x -= m; else if (i === 1) P.pos.x += m; else if (i === 2) P.pos.z -= m; else P.pos.z += m; } }
  }
  const ray = new THREE.Ray(), hit = new THREE.Vector3(), want = new THREE.Vector3(), dir = new THREE.Vector3();
  function update(dt) { // a long gap between pictures is taken in small steps, so a slow device walks as far, as surely
    dt = Math.min(dt, 0.5); const n = Math.ceil(dt / 0.034); for (let i = 0; i < n; i++) step(dt / n, i === n - 1);
  }
  function step(dt, last) {
    const k = input.keys, f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + input.fwd;
    const r = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + input.right;
    const run = input.run || k.has('ShiftLeft') || k.has('ShiftRight');
    const mag = Math.min(1, Math.hypot(f, r)), fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw); /* (forward is where the camera looks, along the ground) */
    const vx = fx * f + Math.cos(cam.yaw) * r, vz = fz * f - Math.sin(cam.yaw) * r; /* (forward, and right: forward turned a quarter clockwise) */
    const aimed = A.want || !!A.once, len = Math.hypot(vx, vz) || 1, top = mag * (aimed ? A.cap : run ? RUN : WALK), tx = (vx / len) * top, tz = (vz / len) * top, a = Math.min(1, dt * (mag > 0.05 ? 9 : 12));
    P.vel.x += (tx - P.vel.x) * a; P.vel.z += (tz - P.vel.z) * a;
    P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt; push();
    const g = groundAt(P.pos.x, P.pos.z, P.pos.y);
    if (g >= P.pos.y - 0.02) { P.stepY += g - P.pos.y; P.pos.y = g; P.vel.y = 0; P.ground = true; } else { P.vel.y -= 18 * dt; P.pos.y = Math.max(g, P.pos.y + P.vel.y * dt); P.ground = P.pos.y <= g + 1e-3; if (P.ground) P.vel.y = 0; }
    P.speed = Math.hypot(P.vel.x, P.vel.z);
    A.k += ((aimed ? 1 : 0) - A.k) * Math.min(1, dt * (aimed ? 14 : 8)); if (A.once) { A.t += dt; if (A.t > (A.dur[A.once] || 0.5) + 0.05) A.once = ''; }
    if (aimed) { let d = cam.yaw + Math.PI - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); P.yaw += d * Math.min(1, dt * 14); } /* (aiming: he faces where the camera looks) */
    else if (P.speed > 0.15) { const aim = Math.atan2(P.vel.x, P.vel.z); let d = aim - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); P.yaw += d * Math.min(1, dt * 10); }
    body.rotation.y = P.yaw;
    const lib = MOD.ready && !useBlocks(); blocks.visible = !lib; if (MOD.fig) MOD.fig.visible = lib;
    if (lib) { // idle, walk and run, weighted by speed, each played at the pace of the feet
      const sp = P.speed, wi = Math.max(0, 1 - sp / 0.7), wr = Math.max(0, Math.min(1, (sp - WALK) / (RUN - WALK) * 1.3)), ww = Math.max(0, 1 - wi - wr);
      const mv = Math.min(1, sp / 1.0), aw = A.k * (1 - 0.5 * mv), ow = A.once && A.act[A.once] ? aw * Math.max(0, Math.min(1, A.t / 0.06, (A.dur[A.once] - A.t) / 0.2 + 0.0001)) : 0; /* (aim pose over the legs: less of it the faster he walks) */
      MOD.w = { idle: wi * (1 - aw), walk: ww * (1 - aw), run: wr * (1 - aw), aim: aw - ow, once: ow }; MOD.act.idle.setEffectiveWeight(MOD.w.idle); MOD.act.walk.setEffectiveWeight(MOD.w.walk); MOD.act.run.setEffectiveWeight(MOD.w.run);
      if (A.act.aim) A.act.aim.setEffectiveWeight(Math.max(0, aw - ow)); for (const k of ['shoot', 'reload']) if (A.act[k]) A.act[k].setEffectiveWeight(A.once === k ? ow : 0);
      MOD.act.walk.timeScale = Math.max(0.6, sp / 1.45); MOD.act.run.timeScale = Math.max(0.7, sp / 5.4); /* (the library's walk covers about 1.45 m a second, its sprint about 5.4) */ MOD.mixer.update(dt); }
    // the walk: legs and arms swing with the distance covered; more, and leaning in, at a run
    P.phase += P.speed * dt * (P.speed > 3 ? 1.55 : 2.6); const s = Math.min(1, P.speed / WALK), sr = Math.max(0, Math.min(1, (P.speed - WALK) / (RUN - WALK))), sw = Math.sin(P.phase), amp = 0.5 * s + 0.35 * sr;
    legs[0].top.rotation.x = sw * amp; legs[1].top.rotation.x = -sw * amp; legs[0].knee.rotation.x = Math.max(0, -Math.cos(P.phase)) * (0.7 * s + 0.6 * sr); legs[1].knee.rotation.x = Math.max(0, Math.cos(P.phase)) * (0.7 * s + 0.6 * sr);
    arms[0].top.rotation.x = -sw * (0.45 * s + 0.5 * sr); arms[1].top.rotation.x = sw * (0.45 * s + 0.5 * sr); arms.forEach((ar) => { ar.knee.rotation.x = -(0.25 + 0.9 * sr); });
    P.stepY *= Math.exp(-dt * 12); hips.position.y = 0.96 + Math.abs(Math.cos(P.phase)) * 0.04 * s - P.stepY * 0.0 + (1 - s) * Math.sin(performance.now() / 900) * 0.006; chest.rotation.x = 0.1 * sr + 0.03 * s;
    if (!last) return;
    // the camera: over the right shoulder, pulled in short of any wall
    const shoulder = cam.look.set(P.pos.x, P.pos.y + 1.6, P.pos.z).addScaledVector(new THREE.Vector3(Math.cos(cam.yaw), 0, -Math.sin(cam.yaw)), 0.45 + 0.1 * A.k);
    const pz = cam.pitch - A.kick; /* (A.kick: the revolver's kick, radians, view up; the weapon feature sets it and eases it to 0) */
    dir.set(Math.sin(cam.yaw) * Math.cos(pz), Math.sin(pz), Math.cos(cam.yaw) * Math.cos(pz));
    let d = cam.dist + (A.dist - cam.dist) * A.k; ray.set(shoulder, dir);
    for (const b of world.solid.concat(world.walk)) { if (b.containsPoint(shoulder)) continue; if (ray.intersectBox(b, hit)) { const t = hit.distanceTo(shoulder); if (t < d + 0.2) d = Math.max(0.35, t - 0.2); } }
    cam.cur += (d - cam.cur) * Math.min(1, dt * (d < cam.cur ? 30 : 4)); /* (in at once, out gently) */
    want.copy(shoulder).addScaledVector(dir, cam.cur);
    for (const b of world.solid) { if (want.x < b.min.x - 0.3 || want.x > b.max.x + 0.3 || want.z < b.min.z - 0.3 || want.z > b.max.z + 0.3) continue;
      if (b.max.y < shoulder.y && want.y < b.max.y + 0.3) want.y = b.max.y + 0.3; /* (over a counter or a table, never skimming it: the bar top filled the view) */
      else if (b.min.y > shoulder.y && want.y > b.min.y - 0.35) want.y = Math.max(shoulder.y - 0.2, b.min.y - 0.35); } /* (under a porch roof or a balcony, never level with it: its edge cut across the view, the owner's picture) */
    camera.position.copy(want); camera.lookAt(shoulder);
  }
  // aiming, for js/features/weapon.js: A.want = hold the aim pose; A.shoot() / A.reload() play the one-shot clips (returns false if busy or missing)
  A.play = (k) => { const a = A.act[k]; if (!a || A.once) return false; a.reset(); a.setEffectiveWeight(0); a.play(); A.once = k; A.t = 0; return true; };
  return { aim: A, root, update, input, cam, get position() { return P.pos; }, state: P, legs, arms, model: MOD, blocks };
}
