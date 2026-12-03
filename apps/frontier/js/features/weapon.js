// Copper Creek: the revolver (0.5.0). A single-action six-shooter built in code (frame, barrel, cylinder, hammer, grip),
// in the holster at the right hip; drawn into the right hand when aiming.
//   Controls: hold the right mouse button (or Q) to draw and aim (he turns to face where the camera looks, the camera
//   comes in to 2.2 m, a crosshair shows); left mouse button fires (six shots); R reloads (it also reloads by itself
//   when the sixth is fired); let go to holster. Walking while aiming is slower, the aim pose blended over the legs.
//   A shot casts a ray from the centre of the picture and tells the others: world.onShot(info) if set, and a window
//   event 'cc-shot' with detail { point, object, distance, origin, dir, hit, face, starshot } (object is null when nothing was hit;
//   starshot is true for the sixth round of the cylinder, the sky-iron one: teal flash and a thin teal tracer for 0.12 s).
//   Where a hit lands: a dust puff and a two-frame spark pushed out along the face normal, and a bullet hole (12 in a pool,
//   the oldest reused). Each shot kicks the camera up about 1.2 degrees (eased back over 0.18 s) and opens the crosshair arms.
//   Letting go after a shot spins the gun once about the trigger guard (0.35 s) before it is holstered. Everything is pooled.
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
  const S = { ammo: 6, drawn: false, shots: 0, reloading: false, hand: null, thigh: null, where: '', fired: false, spinning: false, spins: 0, spinMax: 0, spinTime: 0, kickMax: 0, spreadMax: 0, tracers: 0, flashHex: 0xffb060, impacts: 0 };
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
  const flashTealTex = tex([[0, 'rgba(230,255,250,1)'], [0.25, 'rgba(70,235,210,0.9)'], [1, 'rgba(20,160,150,0)']]), dustTex = tex([[0, 'rgba(176,150,118,0.7)'], [0.55, 'rgba(150,126,98,0.35)'], [1, 'rgba(130,108,84,0)']]);
  const holeTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 32; const g = c.getContext('2d'), r = g.createRadialGradient(16, 16, 0, 16, 16, 16); r.addColorStop(0, 'rgba(8,6,5,0.95)'); r.addColorStop(0.45, 'rgba(14,10,8,0.85)'); r.addColorStop(1, 'rgba(14,10,8,0)'); g.fillStyle = r; g.fillRect(0, 0, 32, 32); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const TEAL = 0x3fe8d0, ORANGE = 0xffb060;
  // ---- where it lands: dust (8), sparks (4, two frames), bullet holes (12), the sky-iron tracer (1); all made here, once ----
  const dust = [], sparks = [], holes = [], quad = new THREE.PlaneGeometry(1, 1);
  for (let i = 0; i < 8; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: dustTex, depthWrite: false, transparent: true, opacity: 0 })); sp.visible = false; sp.userData = { age: 9, v: new THREE.Vector3() }; scene.add(sp); dust.push(sp); }
  for (let i = 0; i < 4; i++) { const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: flashTex, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false })); sp.visible = false; sp.scale.setScalar(0.14); sp.userData = { frames: 0, shown: 0 }; scene.add(sp); sparks.push(sp); }
  for (let i = 0; i < 12; i++) { const m = new THREE.Mesh(quad, new THREE.MeshBasicMaterial({ map: holeTex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); m.visible = false; m.userData.noHit = true; m.name = 'bullet-hole'; scene.add(m); holes.push(m); }
  const tracer = new THREE.Mesh(quad, new THREE.MeshBasicMaterial({ color: TEAL, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, fog: false })); tracer.visible = false; tracer.userData.noHit = true; tracer.frustumCulled = false; tracer.name = 'tracer'; scene.add(tracer);
  let flashT = 9, smokeI = 0, dustI = 0, sparkI = 0, holeI = 0, tracerT = 9;
  const wp = new THREE.Vector3(), wd = new THREE.Vector3();
  function puff() { muzzle.getWorldPosition(wp); camera.getWorldDirection(wd); for (let n = 0; n < 2; n++) { const sp = smoke[smokeI++ % smoke.length], u = sp.userData; sp.position.copy(wp); u.age = 0; u.v.copy(wd).multiplyScalar(0.5 + n * 0.3).add(new THREE.Vector3((Math.random() - 0.5) * 0.3, 0.35 + Math.random() * 0.2, (Math.random() - 0.5) * 0.3)); sp.visible = true; } }
  // ---- the crosshair ----
  const ch = document.createElement('div'); ch.id = 'crosshair'; ch.style.cssText = 'position:fixed;left:50%;top:50%;width:26px;height:26px;margin:-13px 0 0 -13px;pointer-events:none;z-index:5;opacity:0;transition:opacity .12s;';
  ch.innerHTML = '<svg width="26" height="26" viewBox="0 0 26 26" style="overflow:visible"><g stroke="#f4ead0" stroke-width="2" stroke-linecap="round" style="filter:drop-shadow(0 0 1.5px #000)"><path d="M13 2v6"/><path d="M13 18v6"/><path d="M2 13h6"/><path d="M18 13h6"/></g><circle cx="13" cy="13" r="1.3" fill="#e8442c"/></svg>'; document.body.appendChild(ch);
  const arms = ch.querySelectorAll('path'), ARM = [[0, -1], [0, 1], [-1, 0], [1, 0]]; let spread = 0, spreadShown = -1;
  function setSpread(px) { if (px === spreadShown) return; spreadShown = px; for (let i = 0; i < 4; i++) arms[i].setAttribute('transform', 'translate(' + (ARM[i][0] * px) + ' ' + (ARM[i][1] * px) + ')'); }
  // ---- kick: the camera pitches up about 1.2 degrees and eases back over 0.18 s; the crosshair arms open 7 px and close over 0.3 s ----
  const KICK = 1.2 * Math.PI / 180, KICK_T = 0.18, SPREAD = 7, SPREAD_T = 0.3; let kickT = 9, spreadT = 9;
  // ---- the flourish: on letting go after a shot the gun spins once about the trigger guard (0.35 s), then it is holstered ----
  const SPIN_T = 0.35, PIVOT = [0, -0.005, -0.012], AX = new THREE.Vector3(1, 0, 0); let spinT = 0;
  const bq = new THREE.Quaternion(), rq = new THREE.Quaternion(), be = new THREE.Euler(), pv = new THREE.Vector3(), pr = new THREE.Vector3();
  function spinPose(angle) { /* (the hand pose turned by angle about the pivot, the pivot staying put) */
    const k = gun.scale.x; be.set(HAND.rot[0], HAND.rot[1], HAND.rot[2]); bq.setFromEuler(be); rq.setFromAxisAngle(AX, angle); gun.quaternion.copy(bq).multiply(rq);
    pv.set(PIVOT[0] * k, PIVOT[1] * k, PIVOT[2] * k); pr.copy(pv).applyQuaternion(rq); pv.sub(pr).applyQuaternion(bq); gun.position.set(HAND.pos[0] * k, HAND.pos[1] * k, HAND.pos[2] * k).add(pv);
  }
  // ---- the landing: dust and spark pushed out along the face normal, a hole in the wall; no new objects ----
  const nrm = new THREE.Vector3(), Zp = new THREE.Vector3(0, 0, 1), tv = new THREE.Vector3(), tv2 = new THREE.Vector3(), tv3 = new THREE.Vector3(), nm = new THREE.Matrix3();
  function landed(info) {
    if (!info || !info.hit || !info.object) return false;
    if (info.face && info.object.matrixWorld) { nm.getNormalMatrix(info.object.matrixWorld); nrm.copy(info.face).applyMatrix3(nm).normalize(); } else nrm.copy(info.dir).negate();
    if (nrm.dot(info.dir) > 0) nrm.negate(); /* (the side the shot came from) */
    S.impacts++;
    const dp = dust[dustI++ % dust.length], du = dp.userData; dp.position.copy(info.point).addScaledVector(nrm, 0.05); du.age = 0; du.v.copy(nrm).multiplyScalar(0.35); du.v.y += 0.12; dp.visible = true;
    const sk = sparks[sparkI++ % sparks.length], su = sk.userData; sk.position.copy(info.point).addScaledVector(nrm, 0.03); sk.material.map = info.starshot ? flashTealTex : flashTex; sk.material.rotation = Math.random() * 6; su.frames = 2; su.shown = 0; sk.visible = true;
    if (!info.object.isSkinnedMesh) { const h = holes[holeI++ % holes.length]; h.position.copy(info.point).addScaledVector(nrm, 0.008); h.quaternion.setFromUnitVectors(Zp, nrm); h.rotateZ(Math.random() * 6.28); h.scale.setScalar(0.07 + Math.random() * 0.025); h.visible = true; }
    return true;
  }
  const tx = new THREE.Vector3(), ty = new THREE.Vector3(), tz = new THREE.Vector3(), tm = new THREE.Matrix4(), tw = new THREE.Vector3();
  function streak(from, to) { /* (one pooled quad from the gun to where it landed, turned to face the camera) */
    ty.subVectors(to, from); let len = ty.length(); if (len > 60) len = 60; if (len < 0.01) return; ty.normalize(); tw.copy(camera.position).sub(from); tx.crossVectors(ty, tw); if (tx.lengthSq() < 1e-8) tx.set(1, 0, 0); tx.normalize(); tz.crossVectors(tx, ty);
    tm.makeBasis(tx, ty, tz); tracer.quaternion.setFromRotationMatrix(tm); tracer.scale.set(0.012, len, 1); tracer.position.copy(from).addScaledVector(ty, len / 2); tracer.material.opacity = 1; tracer.visible = true; tracerT = 0; S.tracers++;
  }
  // ---- the shot ----
  // (0.6.0) only what is drawn can be hit: traverseVisible does not go into a hidden group, so a mesh whose own visible is
  // true but whose parent (a building's hidden interior, a hidden pool) is not is skipped, with no extra work per shot
  const rc = new THREE.Raycaster(); rc.far = 300; const o3 = new THREE.Vector3(), d3 = new THREE.Vector3();
  function cast() {
    camera.getWorldPosition(o3); camera.getWorldDirection(d3); rc.camera = camera; rc.set(o3, d3);
    const list = []; scene.traverseVisible((o) => { if ((o.isMesh) && !o.isSprite && !o.userData.noHit) { for (let p = o; p; p = p.parent) if (p === player.root || p === gun || (MOD.fig && p === MOD.fig)) return; list.push(o); } });
    const h = rc.intersectObjects(list, false)[0], info = { point: h ? h.point.clone() : o3.clone().addScaledVector(d3, 100), object: h ? h.object : null, distance: h ? h.distance : 100, origin: o3.clone(), dir: d3.clone(), face: h && h.face ? h.face.normal.clone() : null, hit: !!h };
    return info;
  }
  function fire() {
    if (!S.drawn || S.ammo <= 0 || S.reloading || A.once) return false;
    if (!A.play('shoot')) return false; S.ammo--; S.shots++; flashT = 0; puff();
    const star = S.ammo === 0; /* (the sixth round in the cylinder, the sky-iron one) */
    const info = cast(); info.starshot = star; S.last = info; S.fired = true;
    flash.material.map = star ? flashTealTex : flashTex; light.color.setHex(star ? TEAL : ORANGE); S.flashHex = star ? TEAL : ORANGE;
    kickT = 0; A.kick = KICK; if (A.kick > S.kickMax) S.kickMax = A.kick; spreadT = 0; setSpread(SPREAD); if (SPREAD > S.spreadMax) S.spreadMax = SPREAD;
    landed(info); if (star) { muzzle.getWorldPosition(wp); streak(wp, info.point); } if (typeof world.onShot === 'function') try { world.onShot(info); } catch (e) { console.error(e); }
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
    state: S, gun, fire, reload, draw, landed, pools: { dust, sparks, holes, tracer }, get muzzle() { return muzzle; },
    update(dt, t, playing) {
      S.playing = !!playing; if (!playing) { rmb = q = false; }
      if (!S.hand && MOD.fig) { S.hand = bone('hand_r'); S.thigh = bone('thigh_r'); if (!S.hand) S.hand = null; }
      const held = (rmb || q) && playing;
      if (!playing) { S.fired = false; if (S.spinning) { S.spinning = false; if (S.where === 'hand') mount('hand'); } }
      if (!held && playing && S.fired && S.drawn && !S.spinning && !A.once && !S.reloading && !S.reloadWant && S.where === 'hand') { S.spinning = true; spinT = 0; S.spinMax = 0; }
      if (S.spinning) { spinT += dt; const u = Math.min(1, spinT / SPIN_T), e = u * u * (3 - 2 * u); S.spinTime = spinT; S.spinMax = 2 * e * Math.PI; if (u >= 1) { S.spinning = false; S.fired = false; S.spins++; if (S.where === 'hand') mount('hand'); } else if (S.where === 'hand') spinPose(-2 * Math.PI * e); }
      const want = held || S.spinning; A.want = want || S.reloading;
      S.drawn = A.k > 0.25 && A.want; /* (shooting needs the aim pose well in) */
      if (S.reloadWant && !A.once && S.drawn) { S.reloadWant = false; if (A.play('reload')) S.reloading = true; }
      if (S.reloading && !A.once) { S.reloading = false; S.ammo = 6; }
      if (S.ammo <= 0 && !S.reloading && !A.once && S.drawn) S.reloadWant = true; /* (empty: it reloads by itself, once the shot has played) */
      const wantWhere = A.k > 0.35 && A.want || S.reloading ? 'hand' : 'holster'; if ((S.hand || S.thigh) && wantWhere !== S.where) mount(wantWhere);
      if (S.where === 'holster') S.fired = false;
      if (kickT < KICK_T) { kickT += dt; const r = Math.max(0, 1 - kickT / KICK_T); A.kick = KICK * r * r; } else if (A.kick !== 0) A.kick = 0;
      if (spreadT < SPREAD_T) { spreadT += dt; const r = Math.max(0, 1 - spreadT / SPREAD_T); setSpread(Math.round(SPREAD * r * r * 10) / 10); } else setSpread(0);
      ch.style.opacity = A.k > 0.6 && A.want ? '1' : '0';
      if (flashT < 0.09) { flashT += dt; flash.visible = flashT < 0.07; flash.material.rotation = Math.random() * 6; flash.scale.setScalar(0.22 + Math.random() * 0.12); light.intensity = flashT < 0.07 ? 14 : 0; } else { flash.visible = false; light.intensity = 0; }
      for (const sp of dust) { const u = sp.userData; if (u.age > 0.7) { sp.visible = false; continue; } u.age += dt; sp.position.addScaledVector(u.v, dt); u.v.multiplyScalar(Math.max(0, 1 - dt * 3)); sp.scale.setScalar(0.1 + u.age * 0.45); sp.material.opacity = Math.max(0, 1 - u.age / 0.7); }
      for (const sk of sparks) { const u = sk.userData; if (u.frames > 0) { u.frames--; u.shown++; } else sk.visible = false; }
      if (tracerT < 0.12) { tracerT += dt; tracer.material.opacity = Math.max(0, 1 - tracerT / 0.12); } else tracer.visible = false;
      for (const sp of smoke) { const u = sp.userData; if (u.age > 1.4) { sp.visible = false; continue; } u.age += dt; sp.position.addScaledVector(u.v, dt); u.v.multiplyScalar(Math.max(0, 1 - dt * 2)); sp.scale.setScalar(0.07 + u.age * 0.16); sp.material.opacity = Math.max(0, 1 - u.age / 1.4) * 0.8; }
    },
  };
}
