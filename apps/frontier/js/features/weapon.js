// Copper Creek: the revolver (0.4.0). A single-action six-shooter built in code (frame, barrel, cylinder, hammer, grip),
// in the holster at the right hip; drawn into the right hand when aiming.
//   Controls: hold the right mouse button (or Q) to draw and aim (he turns to face where the camera looks, the camera
//   comes in to 2.2 m, a crosshair shows); left mouse button fires (six shots); R reloads (it also reloads by itself
//   when the sixth is fired); let go to holster. Walking while aiming is slower, the aim pose blended over the legs.
//   A shot casts a ray from the centre of the picture and tells the others: world.onShot(info) if set, and a window
//   event 'cc-shot' with detail { point, object, distance, origin, dir } (object is null when nothing was hit).
//   The animations are the figure's own: Pistol_Aim_Neutral, Pistol_Shoot, Pistol_Reload (player.aim, in player.js).
export function setup(ctx) {
  const { THREE, scene, camera, world, player } = ctx, A = player.aim, MOD = player.model;
  const mat = (c, m, r) => new THREE.MeshStandardMaterial({ color: c, metalness: m, roughness: r });
  const steel = mat(0x23262b, 0.85, 0.38), blued = mat(0x15181c, 0.8, 0.45), wood = mat(0x5a3a22, 0, 0.7), brass = mat(0x9a7a3a, 0.9, 0.35);
  // ---- the revolver: about 0.27 m, muzzle towards +z, up is +y; the origin is where the hand holds the grip ----
  const gun = new THREE.Group(); gun.name = 'revolver';
  const add = (geo, m, x, y, z, rx, ry, rz) => { const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); if (rx) o.rotation.x = rx; if (ry) o.rotation.y = ry; if (rz) o.rotation.z = rz; o.castShadow = true; gun.add(o); return o; };
  const cyl = (r1, r2, h, seg) => new THREE.CylinderGeometry(r1, r2, h, seg || 14);
  add(cyl(0.0105, 0.0095, 0.155, 14), blued, 0, 0.034, 0.1, Math.PI / 2); /* barrel */
  add(cyl(0.0075, 0.0075, 0.14, 8), steel, 0, 0.0185, 0.095, Math.PI / 2); /* ejector rod under it */
  add(cyl(0.0125, 0.0125, 0.016, 8), steel, 0, 0.0185, 0.17, Math.PI / 2); /* its housing */
  add(cyl(0.0042, 0.0042, 0.008, 6), brass, 0, 0.0475, 0.176, Math.PI / 2); /* front sight */
  add(cyl(0.0185, 0.0185, 0.052, 6), steel, 0, 0.03, 0.01, Math.PI / 2); /* cylinder: six flats */
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3, f = add(cyl(0.0042, 0.0042, 0.054, 6), blued, Math.sin(a) * 0.0165, 0.03 + Math.cos(a) * 0.0165, 0.01, Math.PI / 2); f.name = 'flute'; }
  add(new THREE.BoxGeometry(0.03, 0.05, 0.1), steel, 0, 0.026, -0.04); /* frame */
  add(new THREE.BoxGeometry(0.03, 0.022, 0.06), steel, 0, 0.0545, -0.052); /* its top strap */
  const hammer = add(new THREE.BoxGeometry(0.009, 0.034, 0.012), steel, 0, 0.072, -0.092, -0.5); /* hammer, cocked back */
  add(new THREE.BoxGeometry(0.006, 0.008, 0.028), steel, 0, 0.0625, -0.1); /* its spur */
  add(new THREE.TorusGeometry(0.022, 0.0028, 6, 14, Math.PI * 1.1), steel, 0, -0.005, -0.012, 0, Math.PI / 2, 0.3); /* trigger guard */
  add(new THREE.BoxGeometry(0.004, 0.02, 0.006), steel, 0, 0.01, -0.012, 0.3); /* trigger */
  const grip = add(new THREE.BoxGeometry(0.03, 0.105, 0.042), wood, 0, -0.04, -0.1, -0.42); /* the grip, the classic curved butt */
  add(new THREE.BoxGeometry(0.032, 0.012, 0.046), steel, 0, -0.088, -0.125, -0.42); /* butt cap */
  const muzzle = new THREE.Object3D(); muzzle.position.set(0, 0.034, 0.18); gun.add(muzzle);
  scene.add(gun); gun.visible = false;
  // ---- where it sits: the holster (thigh_r) or the hand (hand_r); offsets in metres and radians, found by looking ----
  const HOLSTER = { pos: [0.12, 0.02, 0.1], rot: [0, 0, 0] }, HAND = { pos: [0, 0.02, 0.02], rot: [0, 0, 0] };
  const S = { ammo: 6, drawn: false, shots: 0, reloading: false, hand: null, thigh: null, where: '' };
  const bone = (n) => { let b = null; if (MOD.fig) MOD.fig.traverse((o) => { if (!b && o.name === n) b = o; }); return b; };
  const ws = new THREE.Vector3();
  function mount(where) { // parent the gun to a bone, undoing the figure's scale so it stays 0.27 m
    const b = where === 'hand' ? S.hand : S.thigh, o = where === 'hand' ? HAND : HOLSTER; if (!b) return; S.where = where;
    b.add(gun); b.getWorldScale(ws); const k = 1 / (ws.x || 1); gun.scale.setScalar(k); gun.position.set(o.pos[0] * k, o.pos[1] * k, o.pos[2] * k); gun.rotation.set(o.rot[0], o.rot[1], o.rot[2]); gun.visible = true;
  }
  // ---- the flash, the light and the smoke ----
  const tex = (stops) => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'), r = g.createRadialGradient(32, 32, 0, 32, 32, 32); for (const [o, col] of stops) r.addColorStop(o, col); g.fillStyle = r; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; };
  const flashTex = tex([[0, 'rgba(255,255,230,1)'], [0.25, 'rgba(255,200,90,0.9)'], [1, 'rgba(255,120,20,0)']]), smokeTex = tex([[0, 'rgba(200,200,200,0.55)'], [0.6, 'rgba(160,160,160,0.25)'], [1, 'rgba(120,120,120,0)']]);
  const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false })); flash.scale.setScalar(0.3); flash.visible = false; flash.position.z = 0.03; muzzle.add(flash);
  const light = new THREE.PointLight(0xffb060, 0, 7, 2); light.position.set(0, 0.02, 0.1); muzzle.add(light);
  const smoke = []; for (let i = 0; i < 6; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: smokeTex, depthWrite: false, transparent: true, opacity: 0 })); sp.visible = false; sp.userData = { age: 9, v: new THREE.Vector3() }; scene.add(sp); smoke.push(sp); }
  let flashT = 9, smokeI = 0;
  const wp = new THREE.Vector3(), wd = new THREE.Vector3();
  function puff() { muzzle.getWorldPosition(wp); camera.getWorldDirection(wd); for (let n = 0; n < 2; n++) { const sp = smoke[smokeI++ % smoke.length], u = sp.userData; sp.position.copy(wp); u.age = 0; u.v.copy(wd).multiplyScalar(0.5 + n * 0.3).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.35 + Math.random() * 0.2, (Math.random() - 0.5) * 0.3)); sp.visible = true; } }
  // ---- the crosshair ----
  const ch = document.createElement('div'); ch.id = 'crosshair'; ch.style.cssText = 'position:fixed;left:50%;top:50%;width:26px;height:26px;margin:-13px 0 0 -13px;pointer-events:none;z-index:5;opacity:0;transition:opacity .12s;';
  ch.innerHTML = '<svg width="26" height="26" viewBox="0 0 26 26"><g stroke="#f4ead0" stroke-width="2" stroke-linecap="round" style="filter:drop-shadow(0 0 1.5px #000)"><path d="M13 2v6M13 18v6M2 13h6M18 13h6"/></g><circle cx="13" cy="13" r="1.3" fill="#e8442c"/></svg>'; document.body.appendChild(ch);
  // ---- the shot ----
  const rc = new THREE.Raycaster(); rc.far = 300; const o3 = new THREE.Vector3(), d3 = new THREE.Vector3();
  function cast() {
    camera.getWorldPosition(o3); camera.getWorldDirection(d3); rc.camera = camera; rc.set(o3, d3);
    const list = []; scene.traverse((o) => { if ((o.isMesh) && o.visible && !o.isSprite) { for (let p = o; p; p = p.parent) if (p === player.root || p === gun || (MOD.fig && p === MOD.fig)) return; list.push(o); } });
    const h = rc.intersectObjects(list, false)[0], info = { point: h ? h.point.clone() : o3.clone().addScaledVector(d3, 100), object: h ? h.object : null, distance: h ? h.distance : 100, origin: o3.clone(), dir: d3.clone(), face: h && h.face ? h.face.normal.clone() : null, hit: !!h };
    return info;
  }
  function fire() {
    if (!S.drawn || S.ammo <= 0 || S.reloading || A.once) return false;
    if (!A.play('shoot')) return false; S.ammo--; S.shots++; flashT = 0; puff();
    const info = cast(); S.last = info; if (typeof world.onShot === 'function') try { world.onShot(info); } catch (e) { console.error(e); }
    window.dispatchEvent(new CustomEvent('cc-shot', { detail: info })); return true;
  }
  function reload() { if (S.reloading || S.ammo >= 6 || !S.drawn) return false; if (A.once && A.once !== 'shoot') return false; S.reloadWant = true; return true; }
  function draw(on) { A.want = !!on; }
  // ---- input ----
  let rmb = false, q = false;
  addEventListener('contextmenu', (e) => { if (S.playing) e.preventDefault(); });
  addEventListener('mousedown', (e) => { if (!S.playing) return; if (e.button === 2) { rmb = true; e.preventDefault(); } else if (e.button === 0 && S.drawn) fire(); });
  addEventListener('mouseup', (e) => { if (e.button === 2) rmb = false; });
  addEventListener('keydown', (e) => { if (!S.playing || e.repeat) return; if (e.code === 'KeyQ') q = true; else if (e.code === 'KeyR') reload(); });
  addEventListener('keyup', (e) => { if (e.code === 'KeyQ') q = false; });
  addEventListener('blur', () => { rmb = false; q = false; });
  return {
    state: S, gun, fire, reload, draw, get muzzle() { return muzzle; },
    update(dt, t, playing) {
      S.playing = !!playing; if (!playing) { rmb = q = false; }
      if (!S.hand && MOD.fig) { S.hand = bone('hand_r'); S.thigh = bone('thigh_r'); if (!S.hand) S.hand = null; }
      const want = (rmb || q) && playing; A.want = want || S.reloading;
      S.drawn = A.k > 0.25 && A.want; /* (shooting needs the aim pose well in) */
      if (S.reloadWant && !A.once && S.drawn) { S.reloadWant = false; if (A.play('reload')) S.reloading = true; }
      if (S.reloading && !A.once) { S.reloading = false; S.ammo = 6; }
      if (S.ammo <= 0 && !S.reloading && !A.once && S.drawn) S.reloadWant = true; /* (empty: it reloads by itself, once the shot has played) */
      const wantWhere = A.k > 0.35 && A.want || S.reloading ? 'hand' : 'holster'; if ((S.hand || S.thigh) && wantWhere !== S.where) mount(wantWhere);
      ch.style.opacity = A.k > 0.6 && A.want ? '1' : '0';
      if (flashT < 0.09) { flashT += dt; flash.visible = flashT < 0.07; flash.material.rotation = Math.random() * 6; flash.scale.setScalar(0.22 + Math.random() * 0.12); light.intensity = flashT < 0.07 ? 14 : 0; } else { flash.visible = false; light.intensity = 0; }
      for (const sp of smoke) { const u = sp.userData; if (u.age > 1.4) { sp.visible = false; continue; } u.age += dt; sp.position.addScaledVector(u.v, dt); u.v.multiplyScalar(Math.max(0, 1 - dt * 2)); sp.scale.setScalar(0.07 + u.age * 0.16); sp.material.opacity = Math.max(0, 1 - u.age / 1.4) * 0.8; }
    },
  };
}
