// Cinematic camera (key C, remembered): black bars easing in to a 2.39:1 frame; when the cowboy has stood still for
// 3 s the camera eases (2 s) into a slow, low orbit with a narrow lens (30) and the horizon on the lower third; the
// moment he walks it eases back (0.4 s) to the ordinary third-person view. Indoors there is no orbit: only a narrower
// lens and a slightly lower camera. Off, nothing is touched: fov 62, no bars. Runs after the player each frame.
export function setup(ctx) {
  const { THREE, camera, world, player, store } = ctx, M = THREE.MathUtils;
  const BASE_FOV = camera.fov, RATIO = 2.39, STILL = 3, IN = 2, OUT = 0.4, BARS = 0.4, FOCUS_H = 1.4, RADIUS = 5.5, LOW = 0.5, ORBIT_FOV = 30, ROOM_FOV = 46;
  let on = !!store.get('cinema', false), bars = on ? 1 : 0, still = 0, w = 0, az = 0, lastYaw = 0, lastPitch = 0;
  const mk = (top) => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;right:0;' + (top ? 'top' : 'bottom') + ':0;height:0;background:#000;z-index:5;pointer-events:none'; d.className = 'cinema-bar'; document.body.appendChild(d); return d; };
  const top = mk(true), bot = mk(false);
  const ray = new THREE.Ray(), hit = new THREE.Vector3(), focus = new THREE.Vector3(), pos = new THREE.Vector3(), dir = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
  const boxes = () => world.solid.concat(world.walk);
  // things that are not walls (a wagon, a sign) also hide him: one ray through the scene's meshes, four times a second
  const rc = new THREE.Raycaster(), seen = new THREE.Vector3(); let clear = RADIUS, nextRay = 0, rayMs = 0, tries = 0;
  const isMine = (o) => { for (let p = o; p; p = p.parent) if (p === player.root) return true; return false; };
  const meshes = []; const collect = () => { meshes.length = 0; ctx.scene.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && o.visible && !isMine(o) && !(o.material && o.material.transparent && o.material.opacity < 0.6)) meshes.push(o); }); };
  function sightLine(from, dirN, far) { const t0 = performance.now(); collect(); rc.set(from, dirN); rc.far = far; rc.near = 0.3; const h = rc.intersectObjects(meshes, false); rayMs = performance.now() - t0; return h.length ? h[0].distance : far; }
  addEventListener('keydown', (e) => { if (e.code !== 'KeyC' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return; const t = e.target && e.target.tagName; if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA') return; on = !on; store.set('cinema', on); still = 0; });
  const ease = (x) => x * x * (3 - 2 * x);
  const indoors = (p) => { ray.set(focus.set(p.x, p.y + 1.8, p.z), up); for (const b of world.solid) if (ray.intersectBox(b, hit)) return true; return false; };
  const inside = (p) => world.solid.some((b) => b.containsPoint(p));
  function update(dt, t, playing) {
    // bars
    bars = M.clamp(bars + (on ? dt : -dt) / BARS, 0, 1);
    const W = innerWidth, H = innerHeight, bh = bars > 0 ? Math.max(0, (H - W / RATIO) / 2) * ease(bars) : 0, px = bh.toFixed(1) + 'px';
    if (top.style.height !== px) { top.style.height = px; bot.style.height = px; }
    // stillness
    const P = player.position, c = player.cam, I = player.input || {}, moved = player.state.speed > 0.1 || !!(I.fwd || I.right) || (I.keys && I.keys.size > 0) || !!(player.aim && (player.aim.want || player.aim.once)) || Math.abs(c.yaw - lastYaw) > 1e-4 || Math.abs(c.pitch - lastPitch) > 1e-4;
    lastYaw = c.yaw; lastPitch = c.pitch; still = moved || !playing ? 0 : still + dt;
    const want = on && playing && still >= STILL ? 1 : 0, room = indoors(P);
    const wPrev = w; w = M.clamp(w + (want ? dt / IN : -dt / OUT) * (want || w > 0 ? 1 : 0), 0, 1);
    if (w <= 0) { if (camera.fov !== BASE_FOV) { camera.fov = BASE_FOV; camera.updateProjectionMatrix(); } az = Math.atan2(camera.position.x - P.x, camera.position.z - P.z); nextRay = 0; tries = 0; return; }
    const e = ease(w);
    focus.set(P.x, P.y + FOCUS_H, P.z);
    if (room) { // indoors: no orbit; narrow the lens, drop the camera a little (never into anything)
      camera.fov = M.lerp(BASE_FOV, ROOM_FOV, e); camera.updateProjectionMatrix();
      pos.copy(camera.position); pos.y = Math.max(P.y + 0.6, pos.y - 0.25 * e); if (!inside(pos)) camera.position.y = pos.y;
      m4.lookAt(camera.position, focus, up); q.setFromRotationMatrix(m4); camera.quaternion.slerp(q, e); /* (eased, no snap) */
      return;
    }
    if (w > wPrev || want) az += dt * 0.12; // slow drift, from wherever the camera was
    // the orbit place: low, pulled in short of anything in the way
    dir.set(Math.sin(az), 0, Math.cos(az)); let d = RADIUS; const lowY = P.y + LOW;
    pos.set(P.x + dir.x * d, lowY, P.z + dir.z * d); const full = pos.clone().sub(focus), len = full.length(); full.normalize(); ray.set(focus, full);
    for (const b of boxes()) { if (b.containsPoint(focus)) continue; if (ray.intersectBox(b, hit)) { const s = hit.distanceTo(focus); if (s < len + 0.2) d = Math.min(d, Math.max(1.2, (s - 0.3) / len * RADIUS)); } }
    if (t >= nextRay) { nextRay = t + 0.25; seen.set(P.x + dir.x * d, lowY, P.z + dir.z * d).sub(focus); const L = seen.length(); clear = sightLine(focus, seen.normalize(), L + 0.5) / L * d; if (clear < d - 0.5 && e < 0.5 && tries < 8) { az += 0.4; tries++; nextRay = 0; } } /* (something in the way as it starts: look for a clearer side first) */
    d = Math.min(d, clear - 0.4);
    pos.set(P.x + dir.x * d, lowY, P.z + dir.z * d); if (d < 1.5 || inside(pos)) pos.copy(camera.position); // (no room, or inside a wall: stay where the player put it)
    const fov = M.lerp(BASE_FOV, ORBIT_FOV, e);
    // aim: at the cowboy sideways, tipped up so the horizon sits a third up from the bottom of the picture
    const yaw = Math.atan2(pos.x - P.x, pos.z - P.z) /* (a camera looks down its -z: face him) */, pitch = Math.atan(Math.tan(M.degToRad(fov) / 2) / 3);
    eul.set(pitch, yaw, 0); q.setFromEuler(eul);
    const from = hit.copy(camera.position); camera.position.lerp(pos, e); if (inside(camera.position)) camera.position.copy(from); camera.quaternion.slerp(q, e); camera.fov = fov; camera.updateProjectionMatrix();
  }
  return { update, get on() { return on; }, get weight() { return w; }, get bars() { return bars; }, get rayMs() { return rayMs; } };
}
