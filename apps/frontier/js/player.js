// Copper Creek: the player, in third person. A block-out cowboy (hat, vest, gun belt) built from boxes, each limb on
// its own joint so it walks and runs; a camera over the shoulder that never passes through a wall; moving by keys
// and mouse (or touch sticks on a phone), relative to where the camera looks.
//   Keys: W A S D or arrows to move, Shift to run, mouse to look (click the view to hold the mouse), wheel to zoom.
//   Touch: the left half of the screen is a stick to move; drag on the right half to look.
// Collision: the player is an upright cylinder (radius 0.3 m, 1.75 m tall); a box is in the way if it reaches above
// the knee, so a step (up to 0.45 m) is climbed and a table is not; standing on the highest walkable top below the knee.
//   const p = createPlayer(scene, world, camera, el)   p.update(dt)   p.position   p.input (for checks)   p.cam
import * as THREE from 'three';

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

  // ---- state ----
  const P = { pos: root.position, vel: new THREE.Vector3(), yaw: world.spawnYaw || 0, ground: true, speed: 0, phase: 0, stepY: 0 };
  P.pos.copy(world.spawn);
  const cam = { yaw: (world.spawnYaw || 0) + Math.PI, pitch: 0.18, dist: 3.4, cur: 3.4, look: new THREE.Vector3() };
  const input = { fwd: 0, right: 0, run: false, keys: new Set(), stick: null, lookId: null };
  const R = 0.3, KNEE = 0.45, TALL = 1.75, WALK = 1.9, RUN = 5.0;

  // ---- keys, mouse, touch ----
  const key = (e, on) => { const k = e.code; if (['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'ShiftLeft', 'ShiftRight'].includes(k)) { if (on) input.keys.add(k); else input.keys.delete(k); e.preventDefault(); } };
  addEventListener('keydown', (e) => key(e, true)); addEventListener('keyup', (e) => key(e, false)); addEventListener('blur', () => input.keys.clear());
  el.addEventListener('click', () => { if (!matchMedia('(pointer: coarse)').matches && el.requestPointerLock) el.requestPointerLock(); });
  addEventListener('mousemove', (e) => { if (document.pointerLockElement === el) { cam.yaw -= e.movementX * 0.0025; cam.pitch = Math.max(-0.5, Math.min(1.1, cam.pitch + e.movementY * 0.0022)); } });
  el.addEventListener('wheel', (e) => { cam.dist = Math.max(1.6, Math.min(7, cam.dist * (e.deltaY > 0 ? 1.1 : 0.9))); e.preventDefault(); }, { passive: false });
  const touches = {};
  el.addEventListener('touchstart', (e) => { for (const t of e.changedTouches) { if (t.clientX < innerWidth / 2 && !input.stick) input.stick = { id: t.identifier, x0: t.clientX, y0: t.clientY, x: 0, y: 0 }; else touches[t.identifier] = { x: t.clientX, y: t.clientY }; } e.preventDefault(); }, { passive: false });
  el.addEventListener('touchmove', (e) => { for (const t of e.changedTouches) { if (input.stick && t.identifier === input.stick.id) { input.stick.x = Math.max(-1, Math.min(1, (t.clientX - input.stick.x0) / 60)); input.stick.y = Math.max(-1, Math.min(1, (t.clientY - input.stick.y0) / 60)); } else if (touches[t.identifier]) { const o = touches[t.identifier]; cam.yaw -= (t.clientX - o.x) * 0.006; cam.pitch = Math.max(-0.5, Math.min(1.1, cam.pitch + (t.clientY - o.y) * 0.005)); o.x = t.clientX; o.y = t.clientY; } } e.preventDefault(); }, { passive: false });
  const end = (e) => { for (const t of e.changedTouches) { if (input.stick && t.identifier === input.stick.id) input.stick = null; delete touches[t.identifier]; } };
  el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);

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
    dt = Math.min(dt, 0.25); const n = Math.ceil(dt / 0.034); for (let i = 0; i < n; i++) step(dt / n, i === n - 1);
  }
  function step(dt, last) {
    const k = input.keys, f = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + input.fwd - (input.stick ? input.stick.y : 0);
    const r = (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0) - (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) + input.right + (input.stick ? input.stick.x : 0);
    const run = input.run || k.has('ShiftLeft') || k.has('ShiftRight') || (input.stick && Math.hypot(input.stick.x, input.stick.y) > 0.95);
    const mag = Math.min(1, Math.hypot(f, r)), fx = -Math.sin(cam.yaw), fz = -Math.cos(cam.yaw); /* (forward is where the camera looks, along the ground) */
    const vx = fx * f + Math.cos(cam.yaw) * r, vz = fz * f - Math.sin(cam.yaw) * r; /* (forward, and right: forward turned a quarter clockwise) */
    const len = Math.hypot(vx, vz) || 1, top = mag * (run ? RUN : WALK), tx = (vx / len) * top, tz = (vz / len) * top, a = Math.min(1, dt * (mag > 0.05 ? 9 : 12));
    P.vel.x += (tx - P.vel.x) * a; P.vel.z += (tz - P.vel.z) * a;
    P.pos.x += P.vel.x * dt; P.pos.z += P.vel.z * dt; push();
    const g = groundAt(P.pos.x, P.pos.z, P.pos.y);
    if (g >= P.pos.y - 0.02) { P.stepY += g - P.pos.y; P.pos.y = g; P.vel.y = 0; P.ground = true; } else { P.vel.y -= 18 * dt; P.pos.y = Math.max(g, P.pos.y + P.vel.y * dt); P.ground = P.pos.y <= g + 1e-3; if (P.ground) P.vel.y = 0; }
    P.speed = Math.hypot(P.vel.x, P.vel.z);
    if (P.speed > 0.15) { const aim = Math.atan2(P.vel.x, P.vel.z); let d = aim - P.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); P.yaw += d * Math.min(1, dt * 10); }
    body.rotation.y = P.yaw;
    // the walk: legs and arms swing with the distance covered; more, and leaning in, at a run
    P.phase += P.speed * dt * (P.speed > 3 ? 1.55 : 2.6); const s = Math.min(1, P.speed / WALK), sr = Math.max(0, Math.min(1, (P.speed - WALK) / (RUN - WALK))), sw = Math.sin(P.phase), amp = 0.5 * s + 0.35 * sr;
    legs[0].top.rotation.x = sw * amp; legs[1].top.rotation.x = -sw * amp; legs[0].knee.rotation.x = Math.max(0, -Math.cos(P.phase)) * (0.7 * s + 0.6 * sr); legs[1].knee.rotation.x = Math.max(0, Math.cos(P.phase)) * (0.7 * s + 0.6 * sr);
    arms[0].top.rotation.x = -sw * (0.45 * s + 0.5 * sr); arms[1].top.rotation.x = sw * (0.45 * s + 0.5 * sr); arms.forEach((ar) => { ar.knee.rotation.x = -(0.25 + 0.9 * sr); });
    P.stepY *= Math.exp(-dt * 12); hips.position.y = 0.96 + Math.abs(Math.cos(P.phase)) * 0.04 * s - P.stepY * 0.0 + (1 - s) * Math.sin(performance.now() / 900) * 0.006; chest.rotation.x = 0.1 * sr + 0.03 * s;
    if (!last) return;
    // the camera: over the right shoulder, pulled in short of any wall
    const shoulder = cam.look.set(P.pos.x, P.pos.y + 1.6, P.pos.z).addScaledVector(new THREE.Vector3(Math.cos(cam.yaw), 0, -Math.sin(cam.yaw)), 0.45);
    dir.set(Math.sin(cam.yaw) * Math.cos(cam.pitch), Math.sin(cam.pitch), Math.cos(cam.yaw) * Math.cos(cam.pitch));
    let d = cam.dist; ray.set(shoulder, dir);
    for (const b of world.solid.concat(world.walk)) { if (b.containsPoint(shoulder)) continue; if (ray.intersectBox(b, hit)) { const t = hit.distanceTo(shoulder); if (t < d + 0.2) d = Math.max(0.35, t - 0.2); } }
    cam.cur += (d - cam.cur) * Math.min(1, dt * (d < cam.cur ? 30 : 4)); /* (in at once, out gently) */
    want.copy(shoulder).addScaledVector(dir, cam.cur); camera.position.copy(want); camera.lookAt(shoulder);
  }
  return { root, update, input, cam, get position() { return P.pos; }, state: P, legs, arms };
}
