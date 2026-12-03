// Cinematic camera (key C, remembered): black bars easing in to a 2.39:1 frame; when the cowboy has stood still for
// 3 s the camera eases (2 s) into a reel of three shots, and the moment he walks it eases back (0.4 s) to the ordinary
// third-person view. Off, nothing is touched: fov 62, no bars. Runs after the player each frame.
// The reel (outdoors), each shot with him on a vertical third, looking into the open side of the picture:
//   1. a slow, low orbit (camera 0.5 m up, 30 lens, horizon on the lower third), starting at a three-quarter front
//      (his facing + 35 degrees), pushing in from 5.5 m to 4.2 m over 12 s of orbit; held 9 s;
//   2. a long shot, 24 lens from 11 m down the street, the town behind him; 3. a boot-level shot, 0.25 m up, 3 m out;
//   then back to the orbit. Each change eases over 1.5 s. Every shot looks for a clear line to him before it starts.
// Indoors there is no orbit: a narrower lens (46), a slightly lower camera, and a slow sideways drift (0.4 m, 0.05 Hz),
// each kept out of the walls.
export function setup(ctx) {
  const { THREE, camera, world, player, store } = ctx, M = THREE.MathUtils;
  const BASE_FOV = camera.fov, RATIO = 2.39, STILL = 3, IN = 2, OUT = 0.4, BARS = 0.4, FOCUS_H = 1.4, R0 = 5.5, R1 = 4.2, PUSH = 12, LOW = 0.5, ORBIT_FOV = 30, ROOM_FOV = 46;
  const LONG_R = 11, LONG_H = 1.2, LONG_FOV = 24, LONG_AIM = 1.0, BOOT_R = 3, BOOT_H = 0.25, BOOT_FOV = 48, BOOT_AIM = 0.85, THREE_Q = M.degToRad(35);
  const HOLD_ORBIT = 9, HOLD = 6, BLEND = 1.5, DRIFT = 0.4, DRIFT_HZ = 0.05;
  // the reel, as [start, end, from shot, to shot] in seconds of the cycle (0 orbit, 1 long, 2 boot); it repeats
  const SEG = [[0, HOLD_ORBIT, 0, 0]]; { let s = HOLD_ORBIT; for (const [a, b] of [[0, 1], [1, 1], [1, 2], [2, 2], [2, 0]]) { const L = a === b ? HOLD : BLEND; SEG.push([s, s + L, a, b]); s += L; } }
  const CYCLE = SEG[SEG.length - 1][1], NAMES = ['orbit', 'long', 'boot'];
  let on = !!store.get('cinema', false), bars = on ? 1 : 0, still = 0, w = 0, az = 0, lastYaw = 0, lastPitch = 0, reel = 0, orbitT = 0, seg = 0, shot = 'orbit', k = 0;
  const shotAz = [0, 0, 0];
  const mk = (top) => { const d = document.createElement('div'); d.style.cssText = 'position:fixed;left:0;right:0;' + (top ? 'top' : 'bottom') + ':0;height:0;background:#000;z-index:5;pointer-events:none'; d.className = 'cinema-bar'; document.body.appendChild(d); return d; };
  const top = mk(true), bot = mk(false);
  const ray = new THREE.Ray(), hit = new THREE.Vector3(), focus = new THREE.Vector3(), pos = new THREE.Vector3(), dir = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), eul = new THREE.Euler(0, 0, 0, 'YXZ');
  const full = new THREE.Vector3(), prev = new THREE.Vector3(), side = new THREE.Vector3(); /* (made once: nothing is made per frame) */
  // things that are not walls (a wagon, a sign) also hide him: one ray through the scene's meshes, four times a second
  const rc = new THREE.Raycaster(), seen = new THREE.Vector3(), hits = []; let clear = R0, nextRay = 0, rayMs = 0, tries = 0;
  const isMine = (o) => { for (let p = o; p; p = p.parent) if (p === player.root) return true; return false; };
  const meshes = []; const collect = () => { meshes.length = 0; ctx.scene.traverse((o) => { if (o.isMesh && !o.isSkinnedMesh && o.visible && !isMine(o) && !(o.material && o.material.transparent && o.material.opacity < 0.6)) meshes.push(o); }); };
  function sightLine(from, dirN, far) { const t0 = performance.now(); rc.set(from, dirN); rc.far = far; rc.near = 0.3; hits.length = 0; rc.intersectObjects(meshes, false, hits); rayMs = performance.now() - t0; const d = hits.length ? hits[0].distance : far; hits.length = 0; return d; }
  addEventListener('keydown', (e) => { if (e.code !== 'KeyC' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return; const t = e.target && e.target.tagName; if (t === 'INPUT' || t === 'SELECT' || t === 'TEXTAREA') return; on = !on; store.set('cinema', on); still = 0; });
  const ease = (x) => x * x * (3 - 2 * x);
  const indoors = (p) => { ray.set(focus.set(p.x, p.y + 1.8, p.z), up); for (const b of world.solid) if (ray.intersectBox(b, hit)) return true; return false; };
  const inside = (p) => { const s = world.solid; for (let i = 0; i < s.length; i++) if (s[i].containsPoint(p)) return true; return false; };
  // how far out (up to r) a camera at azimuth a, height h can stand before a box is in the way of the line to his chest
  function boxReach(P, a, r, h) {
    dir.set(Math.sin(a), 0, Math.cos(a)); let d = r;
    full.set(P.x + dir.x * r, P.y + h, P.z + dir.z * r).sub(focus); const len = full.length(); full.normalize(); ray.set(focus, full);
    for (let j = 0; j < 2; j++) { const L = j ? world.walk : world.solid; for (let i = 0; i < L.length; i++) { const b = L[i]; if (b.containsPoint(focus)) continue; if (ray.intersectBox(b, hit)) { const s = hit.distanceTo(focus); if (s < len + 0.2) d = Math.min(d, Math.max(1.2, (s - 0.3) / len * r)); } } }
    return d;
  }
  // boxes and meshes both: the distance out along azimuth a that is clear (used once as a shot starts, not per frame)
  function reach(P, a, r, h) { const d = boxReach(P, a, r, h); seen.set(P.x + dir.x * d, P.y + h, P.z + dir.z * d).sub(focus); const L = seen.length(); return Math.min(d, sightLine(focus, seen.normalize(), L + 0.5) / L * d - 0.4); }
  // the clear-line search: the first of the candidate azimuths with the whole distance clear, else the clearest
  function pick(P, cands, r, h) { let best = cands[0], bd = -1; for (const a of cands) { const d = reach(P, a, r, h); if (d >= r - 0.6) return a; if (d > bd) { bd = d; best = a; } } return best; }
  const LONG_CANDS = [0, 0, 0, 0, 0, 0, 0, 0], BOOT_CANDS = [0, 0, 0, 0, 0, 0, 0];
  function chooseShot(P, i) {
    const F = player.state.yaw;
    if (i === 1) { const o = [0, 0.3, -0.3, 0.6]; for (let j = 0; j < 4; j++) { LONG_CANDS[2 * j] = Math.PI / 2 + o[j]; LONG_CANDS[2 * j + 1] = -Math.PI / 2 + o[j]; } shotAz[1] = pick(P, LONG_CANDS, LONG_R, LONG_H); } /* (down the street either way: the town behind him) */
    else if (i === 2) { for (let j = 0; j < 7; j++) BOOT_CANDS[j] = F - THREE_Q + (j % 2 ? 1 : -1) * Math.ceil(j / 2) * 0.4; shotAz[2] = pick(P, BOOT_CANDS, BOOT_R, BOOT_H); }
  }
  // aim from the place in `out`: at him sideways, him on a vertical third with the open side of the picture ahead of his face
  function aim(P, out, outQ, fov, pitch) {
    const yaw0 = Math.atan2(out.x - P.x, out.z - P.z) /* (a camera looks down its -z: face him) */, hf = Math.atan(Math.tan(M.degToRad(fov) / 2) * camera.aspect);
    const off = Math.atan(Math.tan(hf) / 3), s = M.clamp(Math.sin(player.state.yaw - yaw0) * 4, -1, 1); /* (which way his face points across the picture; smooth through head-on) */
    eul.set(pitch, yaw0 - s * off, 0); outQ.setFromEuler(eul);
  }
  // shot i as plain numbers (azimuth, distance, height, lens, tilt), so a change between two shots blends the numbers
  // and the camera keeps aiming at him all the way, never swinging him out of the picture
  const SA = { a: 0, d: 0, h: 0, fov: 0, pitch: 0 }, SB = { a: 0, d: 0, h: 0, fov: 0, pitch: 0 };
  function pose(P, i, t, o) {
    if (i === 0) {
      const r = M.lerp(R0, R1, ease(Math.min(1, orbitT / PUSH))); let d = boxReach(P, az, r, LOW);
      if (t >= nextRay) { nextRay = t + 0.25; seen.set(P.x + dir.x * d, P.y + LOW, P.z + dir.z * d).sub(focus); const L = seen.length(); clear = sightLine(focus, seen.normalize(), L + 0.5) / L * d; if (clear < d - 0.5 && w < 0.5 && tries < 8) { az += 0.4; tries++; nextRay = 0; } } /* (something in the way as it starts: look for a clearer side first) */
      o.a = az; o.d = Math.min(d, clear - 0.4); o.h = LOW; o.fov = ORBIT_FOV; o.pitch = Math.atan(Math.tan(M.degToRad(ORBIT_FOV) / 2) / 3); /* (tipped up so the horizon sits a third up from the bottom) */
      return o;
    }
    const L = i === 1; o.a = shotAz[i]; o.h = L ? LONG_H : BOOT_H; o.d = boxReach(P, o.a, L ? LONG_R : BOOT_R, o.h); o.fov = L ? LONG_FOV : BOOT_FOV;
    o.pitch = Math.atan2((L ? LONG_AIM : BOOT_AIM) - o.h, o.d); return o;
  }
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
    if (w <= 0) { if (camera.fov !== BASE_FOV) { camera.fov = BASE_FOV; camera.updateProjectionMatrix(); } nextRay = 0; tries = 0; reel = 0; orbitT = 0; seg = 0; shot = 'orbit'; k = 0; return; }
    focus.set(P.x, P.y + FOCUS_H, P.z);
    if (wPrev <= 0) { collect(); az = player.state.yaw + THREE_Q; } /* (it starts: the scene's meshes once, and the orbit at a three-quarter front) */
    const e = ease(w);
    if (room) { // indoors: no orbit; narrow the lens, drop the camera a little and let it drift sideways (never into anything)
      camera.fov = M.lerp(BASE_FOV, ROOM_FOV, e); camera.updateProjectionMatrix();
      pos.copy(camera.position); pos.y = Math.max(P.y + 0.6, pos.y - 0.25 * e); if (!inside(pos)) camera.position.y = pos.y;
      side.set(Math.cos(c.yaw), 0, -Math.sin(c.yaw)); pos.copy(camera.position).addScaledVector(side, DRIFT * Math.sin(2 * Math.PI * DRIFT_HZ * t) * e); if (!inside(pos)) camera.position.copy(pos);
      m4.lookAt(camera.position, focus, up); q.setFromRotationMatrix(m4); camera.quaternion.slerp(q, e); /* (eased, no snap) */
      shot = 'room'; return;
    }
    if (w > wPrev || want) az += dt * 0.12; // slow drift, from where it started
    // the reel: which part of the cycle, and the next shot's clear line looked for as its change begins
    if (want && w >= 1) { reel += dt; const ct = reel % CYCLE; let s = 0; while (s < SEG.length - 1 && ct >= SEG[s][1]) s++; if (s !== seg) { seg = s; if (SEG[s][2] !== SEG[s][3] && SEG[s][3] !== 0) chooseShot(P, SEG[s][3]); } k = ease(M.clamp((ct - SEG[s][0]) / (SEG[s][1] - SEG[s][0]), 0, 1)); }
    const A = SEG[seg][2], B = SEG[seg][3]; if (A === 0 || B === 0) orbitT += dt;
    const o = pose(P, A, t, SA);
    if (A !== B) { const b = pose(P, B, t, SB); o.a += Math.atan2(Math.sin(b.a - o.a), Math.cos(b.a - o.a)) * k; o.d = M.lerp(o.d, b.d, k); o.h = M.lerp(o.h, b.h, k); o.fov = M.lerp(o.fov, b.fov, k); o.pitch = M.lerp(o.pitch, b.pitch, k); }
    pos.set(P.x + Math.sin(o.a) * o.d, P.y + o.h, P.z + Math.cos(o.a) * o.d); if (o.d < 1.5 || inside(pos)) pos.copy(camera.position); // (no room, or inside a wall: stay where the player put it)
    aim(P, pos, q, o.fov, o.pitch);
    shot = A === B ? NAMES[A] : NAMES[A] + '>' + NAMES[B];
    prev.copy(camera.position); camera.position.lerp(pos, e); if (inside(camera.position)) camera.position.copy(prev);
    camera.quaternion.slerp(q, e); camera.fov = M.lerp(BASE_FOV, o.fov, e); camera.updateProjectionMatrix();
  }
  return { update, get on() { return on; }, get weight() { return w; }, get bars() { return bars; }, get rayMs() { return rayMs; }, get shot() { return shot; }, get reel() { return reel; } };
}
