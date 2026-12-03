// The townsfolk of Copper Creek: a barman behind the bar, three card players at the felt table, and four people outside
// (two talking in the street, two walking slow turns along the porches). A feature of its own (js/features/npcs.js):
// setup(ctx) returns { update(dt, t, playing) }.
// Figures: each tries models/people/<name>.glb (Quaternius Universal Base Characters, same skeleton as the cowboy) and,
// until those files exist, falls back to models/cowboy.glb, re-tinted per person so they do not look alike. Every file is
// loaded once and cloned (SkeletonUtils). Animations come from models/anims.glb, matched by bone name.
// So a missing file is not a run of 404s, models/people/ is asked for once (barman.glb); only if that answers are the others tried.
// Collision: each person is a circle; the player is pushed out of it (no moving boxes are added to world.solid).
// Three small stories (the clips come from the same anims.glb, the actions are made once and reused, nothing is made per picture):
//   shots: on a 'cc-shot' anyone within 14 m of its origin flinches (Hit_Chest, then Crouch_Idle_Loop for 5 s; walkers jog to the far end
//   of their path first; the barman comes up on Pistol_Idle_Loop facing the player for 6 s); card players only snap their heads to the shooter;
//   the card table: every 20-30 s one player plays PickUp_Table or Interact at weight 0.6 over the seated clip; near the table (2.2 m) the
//   three heads turn to the player (at most 0.9 rad) and the seated clip slows to 0.4;
//   the sky: every 40-70 s the two street talkers stop, face the crash site for 3 s on Idle_Loop, turn back and take up their talk.
// For checks: ctx.world.npcs = { list, ready, people, time, sky, debug } (list: { name, role, root, file, height, radius, clip(), layer, headTurn }).
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const URL_OF = (f) => new URL('../../models/' + f, import.meta.url).href;
const SEAT_TOP = 0.5; /* (the chairs' seats in world.js: 0.45 legs + 0.05 board) */
const PLAYER_R = 0.3;
const ONCE = new Set(['Hit_Chest', 'PickUp_Table', 'Interact']); /* (played through once, then held on the last frame) */
const RANGE = 14, JOG = 2.6, JOG_NATURAL = 3.4; /* (the shot's reach; the jog's pace, and about what the library's jog covers a second at its own pace) */

export async function setup(ctx) {
  const { THREE, scene, world, player } = ctx;
  const loader = new GLTFLoader(), files = {};
  const load = (f) => files[f] || (files[f] = loader.loadAsync(URL_OF(f)).then(share)); /* (one load per file, shared by every person made from it) */
  // the figures share most of their pictures (the same body, the same cloth): a picture already loaded from another file is
  // used again, not sent to the graphics chip a second time (keyed by its bytes)
  const pics = new Map();
  async function share(g) {
    const P = g.parser, J = P.json, key = {};
    const keyOf = async (ti) => { if (key[ti] !== undefined) return key[ti]; const tx = J.textures && J.textures[ti], im = tx && J.images && J.images[tx.source]; if (!im || im.bufferView == null) return (key[ti] = null);
      const buf = new Uint8Array(await P.getDependency('bufferView', im.bufferView)); let h = 2166136261; for (let i = 0; i < buf.length; i += 7) h = Math.imul(h ^ buf[i], 16777619);
      return (key[ti] = buf.length + ':' + (h >>> 0) + ':' + JSON.stringify(tx.sampler != null && J.samplers ? J.samplers[tx.sampler] : 0)); };
    const mats = new Set(); g.scene.traverse((o) => { if (o.isMesh) [].concat(o.material).forEach((m) => m && mats.add(m)); });
    for (const m of mats) for (const k of ['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap']) {
      const t = m[k], a = t && P.associations.get(t); if (!a || a.textures == null) continue; const kk = await keyOf(a.textures); if (!kk) continue;
      const id = kk + ':' + t.colorSpace + ':' + t.channel; const have = pics.get(id); if (!have) { pics.set(id, t); continue; }
      if (have !== t) { m[k] = have; m.needsUpdate = true; } }
    return g;
  }
  let people = false;
  try { const r = await fetch(URL_OF('people/barman.glb'), { method: 'HEAD' }); people = r.ok; } catch (e) { people = false; }
  const anims = await load('anims.glb?v=0.3.0'); /* (the cowboy, the stand-in, is fetched only if a person's own file is missing) */
  const clips = {}; for (const c of anims.animations) { /* (no travel in the clips: the feature moves the walkers itself; any drift along x and z is taken out, the sway kept) */
    const k = c.clone();
    for (const tr of k.tracks) if (/^(root|pelvis)\.position$/.test(tr.name)) { const v = tr.values, n = v.length / 3, T = tr.times, t0 = T[0], t1 = T[n - 1] || 1;
      for (const ax of [0, 2]) { const d = v[(n - 1) * 3 + ax] - v[ax]; if (Math.abs(d) > 1e-4) for (let i = 0; i < n; i++) v[i * 3 + ax] -= d * (T[i] - t0) / (t1 - t0 || 1); } }
    clips[k.name] = k; }
  const figure = async (name) => { if (people) { try { return { g: await load('people/' + name + '.glb'), file: 'people/' + name + '.glb' }; } catch (e) { /* fall back */ } } return { g: await load('cowboy.glb?v=0.3.0'), file: 'cowboy.glb' }; };

  // ---- the ground under a point, as the player finds it ----
  const groundAt = (x, z, y) => { let g = -1e9; for (const b of world.walk) if (x >= b.min.x - 0.05 && x <= b.max.x + 0.05 && z >= b.min.z - 0.05 && z <= b.max.z + 0.05 && b.max.y <= y + 0.45 && b.max.y > g) g = b.max.y; return g; };

  // ---- the box round a skinned figure in one pose (in its root's frame, the root at rest) ----
  const posed = (root, act, mixer, clip) => { if (!act[clip]) return null; for (const n in act) act[n].setEffectiveWeight(n === clip ? 1 : 0); mixer.update(0); root.updateMatrixWorld(true);
    const bb = new THREE.Box3(); root.traverse((m) => { if (m.isSkinnedMesh) { m.computeBoundingBox(); bb.union(m.boundingBox.clone().applyMatrix4(m.matrixWorld)); } });
    for (const n in act) act[n].setEffectiveWeight(0); return bb.isEmpty() ? null : bb; };

  // ---- one person ----
  const list = [], v = new THREE.Vector3();
  const make = async (o) => {
    const { g, file } = await figure(o.name), fig = SkeletonUtils.clone(g.scene), fallback = file === 'cowboy.glb';
    const box = new THREE.Box3().setFromObject(g.scene), s = o.height / Math.max(0.01, box.max.y - box.min.y);
    fig.scale.setScalar(s); fig.position.y = -box.min.y * s;
    const tint = o.tint || [0, 0, 0];
    fig.traverse((m) => { if (!m.isMesh) return; m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; /* (a skinned figure's box is its rest pose: culled wrongly when posed) */
      m.material = Array.isArray(m.material) ? m.material.map((x) => x.clone()) : m.material.clone();
      for (const mt of [].concat(m.material)) { if (!mt) continue;
        if (/skin/i.test(mt.name || '')) mt.color.setHex(o.skin || 0x7a5038);
        else if (mt.color && (fallback || o.tint) && !/^(Body|MI_Eyes|Hair)/.test(mt.name || '')) { /* (clothes only: a textured cloth is white times its picture, so it is dyed; a plain one is shifted) */
          if (mt.color.r + mt.color.g + mt.color.b > 2.9) mt.color.multiply(new THREE.Color().setHSL((1.08 + tint[0]) % 1, 0.3 + tint[1], 0.8 + tint[2])); else mt.color.offsetHSL(tint[0], tint[1], tint[2]); }
        mt.roughness = Math.max(0.55, mt.roughness == null ? 0.8 : mt.roughness); mt.metalness = 0; } });
    const root = new THREE.Group(); root.name = 'npc:' + o.role; root.add(fig); scene.add(root);
    const mixer = new THREE.AnimationMixer(fig), act = {};
    for (const n of new Set(o.clips.concat('Idle_Loop'))) if (clips[n]) { const a = mixer.clipAction(clips[n]); if (ONCE.has(n)) { a.setLoop(THREE.LoopOnce, 1); a.clampWhenFinished = true; } a.play(); a.setEffectiveWeight(0); a.time = Math.random() * clips[n].duration; act[n] = a; }
    { // the height, measured standing (Idle_Loop) on the skinned figure: the file's rest box is not the height he stands at
      const bb = posed(root, act, mixer, 'Idle_Loop'); if (bb) { const k = o.height / Math.max(0.01, bb.max.y - bb.min.y); fig.position.y = -k * (bb.min.y - fig.position.y); fig.scale.multiplyScalar(k); } }
    const p = { name: o.name, role: o.role, root, fig, file, height: o.height, radius: o.radius || 0.32, mixer, act, w: {}, cur: o.clips[0], yaw: o.yaw || 0, t: Math.random() * 5, rx: null, layer: null, rate: 4, lk: 0, headTurn: 0, shotLook: 0, o, centre: new THREE.Vector3(),
      clip() { return p.cur; } };
    for (const n in act) p.w[n] = n === p.cur ? 1 : 0;
    root.position.set(o.x, o.y != null ? o.y : groundAt(o.x, o.z, 1), o.z); root.rotation.y = p.yaw;
    list.push(p); return p;
  };
  const fade = (p, dt, rate) => { for (const n in p.act) { const want = n === p.cur ? 1 : n === p.layer ? 0.6 : 0; /* (a layer plays over the main clip at 0.6) */ p.w[n] += (want - p.w[n]) * Math.min(1, dt * (rate || 4)); p.act[n].setEffectiveWeight(p.w[n]); } };
  const turn = (p, aim, dt, k) => { let d = aim - p.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); p.yaw += d * Math.min(1, dt * k); p.root.rotation.y = p.yaw; };

  // ---- seated: the hips on the seat, the feet on the floor ----
  const bone = (p, n) => { let b = null; p.fig.traverse((o) => { if (!b && o.isBone && o.name === n) b = o; }); return b; };
  const sit = (p, cx, cz, tx, tz) => {
    for (const n in p.act) p.act[n].setEffectiveWeight(n === 'Sitting_Idle_Loop' ? 1 : 0); p.mixer.update(0); p.root.updateMatrixWorld(true); /* (posed seated before measuring) */
    const pel = bone(p, 'pelvis'), feet = ['foot_l', 'foot_r', 'ball_l', 'ball_r'].map((n) => bone(p, n)).filter(Boolean);
    const inv = p.root.matrixWorld.clone().invert(), hip = pel.getWorldPosition(new THREE.Vector3()).applyMatrix4(inv);
    let footLow = Infinity; for (const f of feet) footLow = Math.min(footLow, f.getWorldPosition(v).applyMatrix4(inv).y);
    const back = 0.06, ox = (cx - tx), oz = (cz - tz), ol = Math.hypot(ox, oz) || 1; /* (sat a little back on the seat, towards the chair's back) */
    let y = SEAT_TOP + 0.1 * p.height / 1.8 - hip.y; /* (the hip joint about 10 cm above what it sits on) */
    const ankle = 0.07 * p.height / 1.8; if (y + footLow < ankle) y = ankle - footLow; /* (never the feet through the floor) */
    const c = Math.cos(p.yaw), s = Math.sin(p.yaw), hx = hip.x * c + hip.z * s, hz = -hip.x * s + hip.z * c; /* (the hips' offset, turned with him) */
    p.root.position.set(cx + ox / ol * back - hx, y, cz + oz / ol * back - hz);
    p.seat = { hipY: y + hip.y, footY: y + footLow, cx, cz }; p.centre.set(cx, 0, cz);
  };

  // ---- who is where ----
  const P = player.position, made = [];
  // the barman: the gap behind the counter is only ~0.17 m (counter x -7.15, back cupboards -7.33), too narrow for a man, so he
  // stands just past the counter's far end (towards the front wall), between the back bar's line and the room, facing the room.
  // The counter and the cupboards are found in world.solid by their shape, so a moved bar moves him too.
  const near1 = (a, b2, e) => Math.abs(a - b2) < e;
  const counter = world.solid.filter((bx) => bx.max.x > -6.2 && bx.min.x < -6.9 && bx.max.y > 1.0 && bx.max.y < 1.25 && bx.max.z - bx.min.z > 5).reduce((m, bx) => (m && m.max.z >= bx.max.z ? m : bx), null);
  const backBar = world.solid.find((bx) => bx.min.x < -7.5 && bx.max.x > -7.4 && near1(bx.max.y, 0.9, 0.1) && bx.max.z - bx.min.z > 5);
  const BX = backBar && counter ? (backBar.max.x + counter.min.x) / 2 : -7.24, BZ = (counter ? counter.max.z : 4.65) + 0.42;
  made.push(make({ name: 'barman', role: 'barman', x: BX, z: BZ, y: 0, yaw: Math.PI / 2, height: 1.8, clips: ['Idle_Loop', 'Idle_Talking_Loop', 'Hit_Chest', 'Crouch_Idle_Loop', 'Pistol_Idle_Loop'], tint: [0.02, -0.1, 0.06], skin: 0x8a5a40, radius: 0.28 }));
  // three card players at the felt table (-2.5, 0.5); its chairs stand at angles -0.35 + k * 90 degrees, 0.95 m out
  const TX = -2.5, TZ = 0.5, A0 = 0.4 + TX * 0.3;
  [[0, 'cardplayer1', 1.78, [0.0, 0, 0]], [1, 'cardplayer2', 1.82, [0.08, -0.05, -0.04]], [3, 'townsman', 1.76, [-0.05, -0.15, 0.05]]].forEach(([k, name, h, tint]) => {
    const ang = A0 + k * Math.PI / 2, cx = TX + Math.cos(ang) * 0.95, cz = TZ + Math.sin(ang) * 0.95;
    made.push(make({ name, role: 'cards', x: cx, z: cz, y: 0, yaw: Math.atan2(TX - cx, TZ - cz), height: h, clips: ['Sitting_Idle_Loop', 'PickUp_Table', 'Interact'], tint, skin: [0x7a5038, 0x6a4430, 0x8a6048][k % 3], radius: 0.34 }).then((p) => { sit(p, cx, cz, TX, TZ); return p; }));
  });
  // two talking in the street, between the hitching rail and the trough, facing each other
  const T1 = [-3.3, 16.4], T2 = [-2.45, 16.85], tYaw = Math.atan2(T2[0] - T1[0], T2[1] - T1[1]);
  made.push(make({ name: 'townsman', role: 'talk', x: T1[0], z: T1[1], yaw: tYaw, height: 1.84, clips: ['Idle_Talking_Loop', 'Idle_Loop', 'Hit_Chest', 'Crouch_Idle_Loop'], turn: 1, tint: [0.04, 0.05, -0.06], skin: 0x7a5038 }));
  made.push(make({ name: 'townswoman', role: 'talk', x: T2[0], z: T2[1], yaw: tYaw + Math.PI, height: 1.72, clips: ['Idle_Loop', 'Idle_Talking_Loop', 'Hit_Chest', 'Crouch_Idle_Loop'], turn: 0, tint: [-0.06, 0.1, 0.08], skin: 0x8a5e44 }));
  // two walking slow turns along porches: the saloon's left porch (clear of the doors x -1..1) and the store's across the street
  const walker = (name, h, a, b, tint, skin) => make({ name, role: 'walk', x: a[0], z: a[1], height: h, clips: ['Walk_Loop', 'Idle_Loop', 'Hit_Chest', 'Crouch_Idle_Loop', 'Jog_Fwd_Loop'], tint, skin, yaw: Math.atan2(b[0] - a[0], b[1] - a[1]) }).then((p) => { p.path = [a, b]; p.leg = 1; p.pause = 0; return p; });
  made.push(walker('townswoman', 1.72, [-7.3, 9.3], [-2.1, 9.3], [0.3, -0.05, 0.02], 0x7a5038));
  made.push(walker('townsman', 1.8, [-0.2, 23.5], [6.6, 23.5], [-0.12, 0.08, -0.1], 0x6a4430));
  const ready = Promise.allSettled(made).then(() => list.length);
  world.npcs = { list, ready, get people() { return people; } };
  await ready;

  // ---- every picture ----
  let talkT = 0, clock = 0;
  const SPEED = 0.95; /* (a slow stroll: the library's walk covers about 1.45 m a second at its own pace) */
  const wrap = (d) => Math.atan2(Math.sin(d), Math.cos(d));
  const talkers = list.filter((q) => q.role === 'talk'), seated = list.filter((q) => q.role === 'cards');
  let cardT = 20 + Math.random() * 10, skyT = 40 + Math.random() * 30, sky = null; /* (the story clocks, in game seconds) */
  const CRASH = [75, -75]; /* (where the sky iron came down) */

  // ---- shots: who flinches ----
  const startOnce = (p, n) => { const a = p.act[n]; if (a) a.reset(); };
  addEventListener('cc-shot', (e) => {
    const d = e.detail || {}, o = d.origin; if (!o) return;
    for (const p of list) {
      const rp = p.root.position; if (Math.hypot(o.x - rp.x, (o.y == null ? 1 : o.y) - (rp.y + 1), o.z - rp.z) > RANGE) continue;
      if (p.role === 'cards') { p.shotLook = 3; p.shotX = o.x; p.shotZ = o.z; p.lk = 1; continue; } /* (seated: only the head snaps round) */
      if (p.rx) { if (p.rx.ph === 'crouch') p.rx.t = 0; else if (p.rx.ph === 'up') { p.rx.ph = 'crouch'; p.rx.t = 0; } continue; } /* (shot again: the crouch starts over) */
      const rx = p.rx = { ph: 'hit', t: 0, far: 1 };
      if (p.role === 'walk') { const d0 = Math.hypot(p.path[0][0] - o.x, p.path[0][1] - o.z), d1 = Math.hypot(p.path[1][0] - o.x, p.path[1][1] - o.z); rx.far = d0 > d1 ? 0 : 1; p.pause = 0; }
      startOnce(p, 'Hit_Chest');
    } });

  // ---- walking towards a point (the player ahead is not waited for when running) ----
  const strollTo = (p, gx, gz, gd, speed, dt, k) => { const aim = Math.atan2(gx, gz); turn(p, aim, dt, k); const step = Math.min(gd, speed * dt * Math.max(0, Math.cos(wrap(aim - p.yaw))));
    p.root.position.x += Math.sin(p.yaw) * step; p.root.position.z += Math.cos(p.yaw) * step; };

  // ---- a person who has been shot at: hit, (jog), crouch, (barman: up with the pistol) ----
  function react(p, dt, dx, dz, sameFloor) {
    const r = p.rx; r.t += dt; p.rate = 4;
    if (r.ph === 'hit') { p.cur = 'Hit_Chest'; p.rate = 14; if (r.t >= 0.5) { r.ph = p.role === 'walk' ? 'jog' : 'crouch'; r.t = 0; } }
    if (r.ph === 'jog') { const goal = p.path[r.far], gx = goal[0] - p.root.position.x, gz = goal[1] - p.root.position.z, gd = Math.hypot(gx, gz);
      p.cur = 'Jog_Fwd_Loop'; p.act.Jog_Fwd_Loop.timeScale = JOG / JOG_NATURAL;
      if (gd < 0.15) { r.ph = 'crouch'; r.t = 0; p.leg = 1 - r.far; } else strollTo(p, gx, gz, gd, JOG, dt, 8); }
    if (r.ph === 'crouch') { p.cur = 'Crouch_Idle_Loop'; if (r.t >= 5) { if (p.role === 'barman') { r.ph = 'up'; r.t = 0; } else { p.rx = null; p.t = 0; if (p.role === 'walk') p.pause = 0; return; } } }
    if (r.ph === 'up') { p.cur = 'Pistol_Idle_Loop'; let aim = Math.PI / 2; if (sameFloor) aim += Math.max(-1.1, Math.min(1.1, wrap(Math.atan2(dx, dz) - Math.PI / 2))); turn(p, aim, dt, 3);
      if (r.t >= 6) { p.rx = null; p.cur = 'Idle_Loop'; p.t = 0; } }
  }

  // ---- the heads of the card players: turned after the mixer has set them, so the clip does not undo it ----
  const qa = new THREE.Quaternion(), qb = new THREE.Quaternion(), qc = new THREE.Quaternion(), UP = new THREE.Vector3(0, 1, 0);
  function look(p, dt, tx, tz, on, snap) { // tx, tz: what the head is turned to; on: whether it should be
    p.lk += ((on ? 1 : 0) - p.lk) * Math.min(1, dt * (snap ? 30 : 5));
    const h = p.head || (p.head = bone(p, 'Head')); if (!h || p.lk < 0.002) { p.headTurn = 0; return; }
    if (on) { const d = Math.max(-0.9, Math.min(0.9, wrap(Math.atan2(tx - p.root.position.x, tz - p.root.position.z) - p.yaw))); p.want = d; }
    p.headTurn = (p.want || 0) * p.lk;
    h.parent.getWorldQuaternion(qa); qb.setFromAxisAngle(UP, p.headTurn); /* (turned about the world's up, whatever the bone's own axes are) */
    h.quaternion.premultiply(qa).premultiply(qb).premultiply(qc.copy(qa).invert()); /* (new local = parent^-1 * turn * parent * local) */
  }

  function update(dt) {
    dt = Math.min(dt, 0.1); talkT += dt; clock += dt;
    // the card table's story: now and then one player does something with the cards, over his seat
    cardT -= dt; if (cardT <= 0) { cardT = 20 + Math.random() * 10; const free = seated.filter((q) => !q.layer); const q = free[Math.floor(Math.random() * free.length)];
      if (q) { q.layer = Math.random() < 0.5 ? 'PickUp_Table' : 'Interact'; q.layerT = q.act[q.layer].getClip().duration; startOnce(q, q.layer); } }
    // the sky's story: every 40-70 s the two in the street stare at the crash site for 3 s
    if (sky) { sky.t += dt;
      if (talkers.some((q) => q.rx)) sky = null;
      else if (sky.ph === 'stare' && sky.t >= 3) { sky.ph = 'back'; sky.t = 0; talkT = 0; skyT = 40 + Math.random() * 30; } /* (the talk begins again with the first of them talking) */
      else if (sky.ph === 'back' && (sky.t > 2.5 || (sky.t > 0.3 && talkers.every((q) => Math.abs(wrap(q.yaw - q.o.yaw)) < 0.05)))) sky = null; }
    else { skyT -= dt; if (skyT <= 0) { if (talkers.length === 2 && !talkers.some((q) => q.rx)) sky = { ph: 'stare', t: 0 }; else skyT = 2; } }
    for (const p of list) {
      p.t += dt; p.rate = 4; const dx = P.x - p.root.position.x, dz = P.z - p.root.position.z, near = Math.hypot(dx, dz), sameFloor = Math.abs(P.y - p.root.position.y) < 1.6;
      if (p.rx) react(p, dt, dx, dz, sameFloor);
      if (p.rx) { /* (the reaction has the person) */ }
      else if (p.role === 'barman') { // idle, now and then a word; turns to the player within 4 m (no further than the counter lets him)
        if (p.t > (p.cur === 'Idle_Loop' ? 7 : 4)) { p.t = Math.random() * 2 - (near < 4 ? 1 : 0); p.cur = p.cur === 'Idle_Loop' ? 'Idle_Talking_Loop' : 'Idle_Loop'; }
        else if (p.cur !== 'Idle_Loop' && p.cur !== 'Idle_Talking_Loop') p.cur = 'Idle_Loop';
        let aim = Math.PI / 2; if (near < 4 && sameFloor) { let d = Math.atan2(dx, dz) - Math.PI / 2; d = Math.atan2(Math.sin(d), Math.cos(d)); aim += Math.max(-1.1, Math.min(1.1, d)); }
        turn(p, aim, dt, 3);
      } else if (p.role === 'talk') { // taking turns: one talks while the other listens
        if (sky && sky.ph === 'stare') { p.cur = 'Idle_Loop'; turn(p, Math.atan2(CRASH[0] - p.root.position.x, CRASH[1] - p.root.position.z), dt, 2); }
        else { p.cur = (Math.floor(talkT / 4.5) + p.o.turn) % 2 ? 'Idle_Talking_Loop' : 'Idle_Loop'; /* (one clock for the pair, so one of them is always talking) */
          turn(p, p.o.yaw, dt, 2); }
      } else if (p.role === 'walk') {
        if (p.cur !== 'Walk_Loop' && p.cur !== 'Idle_Loop') p.cur = 'Idle_Loop'; /* (out of a reaction) */
        const goal = p.path[p.leg], gx = goal[0] - p.root.position.x, gz = goal[1] - p.root.position.z, gd = Math.hypot(gx, gz);
        const blocked = sameFloor && near < 1.1 && (dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw)) > 0; /* (the player just ahead: stop and wait) */
        if (p.pause > 0) { p.pause -= dt; p.cur = 'Idle_Loop'; if (p.pause <= 0) p.leg = 1 - p.leg; }
        else if (gd < 0.15) { p.pause = 2 + Math.random() * 2; }
        else if (blocked) { p.cur = 'Idle_Loop'; }
        else { p.cur = 'Walk_Loop'; strollTo(p, gx, gz, gd, SPEED, dt, 4); }
        if (p.pause > 0) { const nxt = p.path[1 - p.leg]; turn(p, Math.atan2(nxt[0] - p.root.position.x, nxt[1] - p.root.position.z), dt, 2.5); }
        if (p.act.Walk_Loop) p.act.Walk_Loop.timeScale = SPEED / 1.45;
      } else if (p.role === 'cards') { // the clip slows when the player comes close to the table
        const close = sameFloor && Math.hypot(P.x - TX, P.z - TZ) < 2.2, a = p.act.Sitting_Idle_Loop;
        p.close = close; if (a) a.timeScale += ((close ? 0.4 : 1) - a.timeScale) * Math.min(1, dt * 4);
        if (p.layer) { p.layerT -= dt; if (p.layerT <= 0) p.layer = null; } }
      if (p.role === 'walk') { const g = groundAt(p.root.position.x, p.root.position.z, p.root.position.y); if (g > -1e8) p.root.position.y += (g - p.root.position.y) * Math.min(1, dt * 12); }
      fade(p, dt, p.rate); p.mixer.update(dt);
      if (p.role === 'cards') { if (p.shotLook > 0) { p.shotLook -= dt; look(p, dt, p.shotX, p.shotZ, true, true); } else look(p, dt, P.x, P.z, p.close, false); }
      // the player is pushed out of the person's circle
      const c = p.role === 'cards' ? p.centre : p.root.position, ex = P.x - c.x, ez = P.z - c.z, r = p.radius + PLAYER_R, d2 = ex * ex + ez * ez;
      if (d2 < r * r && P.y > p.root.position.y - 0.6 && P.y < p.root.position.y + 1.6) { const d = Math.sqrt(d2) || 1e-4, k = (r - d) / d; if (d2 > 1e-8) { P.x += ex * k; P.z += ez * k; } else P.z += r; }
    }
  }
  world.npcs.debug = { sky() { skyT = 0; }, cards() { cardT = 0; } };
  Object.defineProperties(world.npcs, { time: { get() { return clock; } }, sky: { get() { return sky ? sky.ph : null; } } });
  return { update };
}
