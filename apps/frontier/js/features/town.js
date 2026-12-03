// Town (s4): Copper Creek's street dressed with real buildings and street props from two CC0 packs, kept together in
// models/town/town-kit.glb (credits in models/town/CREDITS.txt): NaiveGoblin's "Old West Town" buildings and Lucian
// Pavel's "Low poly Western objects". They replace the box shops world.js used to build.
//   Across the street (fronts facing the saloon, porch edges at z 22.5): church, general store, sheriff, bank, barber,
//   livery. Beside the saloon (fronts facing the street, porch edges at z 10.2): hotel (left), assay office (right).
//   Each building root is named 'bld-<name>' and carries userData { front: Vector3 (middle of the porch edge, ground),
//   face: +1 or -1 (the z it faces), width }. Each building's walls are a box in world.solid; its porch deck a box in
//   world.walk (0.4 m above the dirt: a step). Large props have boxes in world.solid.
//   Kept clear: the saloon's door (x -1..1, z 6..11), the street in front of it (x -4..5, z 6..17), the stairs inside.
// The street's story (s4-up):
//   - world.js's block-out props in the street (box wagon at (8, 18), box trough at (0, 13.2), box barrels near z 26, the
//     two box hitching rails at x -6 and 6) are taken out: world.js merges its boxes into one mesh a material, so their
//     triangles are cut from those meshes (they cannot be set invisible one by one) and their boxes leave world.solid.
//   - two wheel ruts and hoof scuffs down the street (the scene's 'town-marks', one mesh, one material, 2 cm above the
//     dirt), bending round the wagon, the tipped cart and the water tower, and kept out of the street before the saloon.
//   - something fell on the livery: a copper-green fluted shard through its roof, a scorched hole, a slow teal glow
//     (emissive only, no light), three planks hanging; below it a water barrel whose water glows the same teal.
//   - they left in a hurry: the hand cart on its side with two crates spilled, a wagon wheel off its axle (the corner
//     sagging), the church door boarded with two crossed planks, one street lamp flickering.
//   - weathering: each building's plank rows are shaded in three tones (a multiply, by the row of the texture's planks,
//     so the shading follows the drawn boards; the walls are single large faces, so it cannot be done per vertex).
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const URL_KIT = new URL('../../models/town/town-kit.glb', import.meta.url).href;
const GROUND = -0.5, SINK = 0.35; /* (the kit's deck is 0.75 m tall; sunk 0.35 m it is a 0.4 m step, under the 0.45 m the cowboy climbs) */
// [name in the game, model in the kit, x, porch-edge z, facing z (+1 / -1), tint or null]
const BUILDINGS = [
  ['church', 'church', -30.5, 22.5, -1, null],
  ['store', 'store', -19.4, 22.5, -1, null],
  ['sheriff', 'sheriff', -8.7, 22.5, -1, null],
  ['bank', 'house', 3.4, 22.5, -1, null],
  ['barber', 'house', 13.8, 22.5, -1, 0xd8c8b0],
  ['livery', 'barn', 27.0, 22.5, -1, null],
  ['hotel', 'store', -16.0, 10.2, 1, 0xb8c4d0],
  ['assay', 'sheriff', 15.5, 10.2, 1, 0xe0c8a8],
];
// the ground-floor walls in the kit's own frame (front +z), measured from the pack's wall pieces: the porches stay
// outside them, to be walked on [x0, z0, x1, z1]; a model not listed uses the box saved in the kit
const WALLS = { house: [-3.43, -3.49, 3.43, 1.39], sheriff: [-5.24, -4.5, 3.1, 2.46], store: [-3.27, -5.08, 5.26, 3.1] };
// [model, x, z, turn (radians), y lift, solid?, tilt: [roll about its length, about its width] (then set down on the dirt)]
const PROPS = [
  ['rail', -19.4, 21.2, 0, 0, true], ['rail', -8.7, 21.2, 0, 0, true], ['rail', 13.8, 21.2, 0, 0, true], ['rail', 27.0, 21.2, 0, 0, true],
  ['barrel', -12.4, 21.4, 0.3, 0, true], ['barrelWater', -11.5, 21.6, 1.1, 0, true], ['barrelHay', 18.6, 21.5, 0.5, 0, true],
  ['barrel', 10.9, 11.1, 0.7, 0, true], ['barrelWater', 11.8, 11.5, 0.2, 0, true],
  ['crate', -10.5, 11.2, 0.15, 0, true], ['crate', -11.4, 11.0, -0.2, 0, true], ['crate', -10.9, 11.1, 0.6, 0.8, false],
  ['crate', 22.0, 21.4, 0.4, 0, true], ['crate', 22.9, 15.0, 0.9, 0, true], ['crate', 19.3, 14.9, 0.35, 0, false, [0, 0.6]], /* (spilled from the cart) */
  ['wagon', -17.0, 16.5, 0.18, 0, true, [-0.06, 0.05]], ['cart', 21.0, 16.6, 0.15, 0, true, [1.45, 0]], ['tower', 36.2, 16.5, 0.3, 0, true],
  ['lamp', -9.8, 11.0, 0, 0, true], ['lamp', 9.8, 11.4, 0, 0, true], ['lamp', -2.6, 21.6, Math.PI, 0, true], ['lamp', 8.7, 21.6, Math.PI, 0, true],
  ['wheel', -4.0, 21.9, 0.25, 0, false], ['fence', -26.0, 8.6, 0, 0, true], ['fence', -28.1, 8.6, 0, 0, true],
  ['log', 19.0, 12.2, 0.8, 0, false], ['post', -23.6, 12.0, 0.4, 0, true],
];

// world.js's block-out props in the street, each inside a box [x0, y0, z0, x1, y1, z1]: their triangles are cut from
// world.js's merged meshes and their boxes taken out of world.solid (the check uses the same boxes)
export const OLD_PROPS = [
  ['hitching rail', [-7.6, -0.6, 12.85, -4.4, 0.65, 13.15]], ['hitching rail', [4.4, -0.6, 12.85, 7.6, 0.65, 13.15]],
  ['trough', [-1.2, -0.6, 12.8, 1.2, 0.2, 13.6]], ['wagon', [6.9, -0.6, 15.9, 9.1, 1.3, 20.1]],
  ['barrel', [-3.4, -0.6, 25.6, -2.6, 0.5, 26.4]], ['barrel', [-2.6, -0.6, 26.0, -1.8, 0.5, 26.8]], ['barrel', [8.6, -0.6, 25.6, 9.4, 0.5, 26.4]],
];
// the wheel ruts' middle line down the street (z at x): 18.3, bending north round the wagon (x -17), the tipped cart
// (x 21) and the water tower (x 36); never nearer the saloon than z 17.2 (the street before it is kept clear)
const smooth = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const RUT_Z = (x) => 18.3 + 1.35 * Math.exp(-(((x + 17) / 5) ** 2)) + 0.9 * Math.exp(-(((x - 21) / 3) ** 2)) + 1.4 * smooth(31, 36, x) + 0.12 * Math.sin(x * 0.23);
const rnd = (seed) => () => { seed |= 0; seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
// rows of boards in one repeat of each building texture (the weathering shades whole rows)
const BOARD_ROWS = { 'Old Dried Wood': 6, 'Old Dried Wood 2': 12, 'Old Dried Wood 2 Blue': 12, 'Red Planks': 12 };
function boardRows(sh) { /* (as a material's onBeforeCompile: three tones, by the board row and the building) */
  sh.uniforms.uBoards = { value: this.userData.boards };
  sh.fragmentShader = 'uniform vec2 uBoards;\n' + sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  { float row = floor(vMapUv.y * uBoards.x), run = floor(vMapUv.x * 0.7 + fract(row * 0.618));
    float h = fract(sin(row * 12.9898 + run * 78.233 + uBoards.y * 37.719) * 43758.5453);
    diffuseColor.rgb *= h < 0.34 ? 1.0 : (h < 0.67 ? 0.85 : 0.72); }`);
}

export async function setup(ctx) {
  const { THREE, scene, world, camera } = ctx;
  const gltf = await new Promise((res, rej) => new GLTFLoader().load(URL_KIT, res, undefined, rej));
  const kit = {}; (gltf.scene.getObjectByName('town-kit') || gltf.scene).children.forEach((c) => { kit[c.name] = c; });
  const root = new THREE.Group(); root.name = 'town'; scene.add(root);
  const info = { buildings: [], props: [], solid: 0, walk: 0 };
  const tinted = new Map(), tint = (m, hex) => { const k = m.uuid + hex; if (!tinted.has(k)) { const n = m.clone(); n.color.multiply(new THREE.Color(hex)); tinted.set(k, n); } return tinted.get(k); };
  const worn = new Map(), weather = (m, seed) => { const rows = BOARD_ROWS[m.name]; if (!rows || !m.map) return m; const k = m.uuid + ':' + seed;
    if (!worn.has(k)) { const n = m.clone(); n.userData.boards = new THREE.Vector2(rows, seed); n.onBeforeCompile = boardRows; worn.set(k, n); } return worn.get(k); };
  const dress = (o) => o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); } });
  const box = (a) => new THREE.Box3(new THREE.Vector3(a[0], a[1], a[2]), new THREE.Vector3(a[3], a[4], a[5]));
  const v = new THREE.Vector3(), postMat = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.95 });
  const matOf = (model, name) => { let f = null; if (kit[model]) kit[model].traverse((m) => { if (!f && m.isMesh && m.material.name === name) f = m.material; }); return f; };
  const boardMat = matOf('church', 'Old Dried Wood 2') || postMat, metal = matOf('lamp', 'p_Metal');
  const board = (len, w) => { const g = new THREE.BoxGeometry(w || 0.2, len, 0.035), uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 0.25, uv.getY(i) * len * 0.3); return g; };

  // ---- 1. world.js's block-out props out of the street ----
  { const kill = OLD_PROPS.map(([, a]) => box(a)), p = new THREE.Vector3(); let tris = 0;
    const isIn = (x, y, z) => kill.some((k) => x >= k.min.x && x <= k.max.x && y >= k.min.y && y <= k.max.y && z >= k.min.z && z <= k.max.z);
    scene.updateMatrixWorld(true);
    for (const o of scene.children) { if (!o.isMesh || o.isInstancedMesh || !o.geometry.index) continue;
      const g = o.geometry, P = g.attributes.position, I = g.index.array, ins = new Uint8Array(P.count), keep = []; let cut = 0;
      for (let i = 0; i < P.count; i++) { p.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); ins[i] = isIn(p.x, p.y, p.z) ? 1 : 0; }
      for (let t = 0; t < I.length; t += 3) { if (ins[I[t]] && ins[I[t + 1]] && ins[I[t + 2]]) cut++; else keep.push(I[t], I[t + 1], I[t + 2]); }
      if (cut) { g.setIndex(keep); g.computeBoundingBox(); g.computeBoundingSphere(); tris += cut; } }
    const n0 = world.solid.length; for (let i = world.solid.length - 1; i >= 0; i--) if (kill.some((k) => k.containsBox(world.solid[i]))) world.solid.splice(i, 1);
    info.cleared = { tris, solid: n0 - world.solid.length }; }

  // ---- the buildings ----
  let seed = 0;
  for (const [name, model, x, edge, face, hex] of BUILDINGS) {
    const src = kit[model]; if (!src) continue; const u = src.userData, size = box(u.size), body = box(u.body); seed++;
    if (WALLS[model]) { const w = WALLS[model]; body.min.x = w[0]; body.min.z = w[1]; body.max.x = w[2]; body.max.z = w[3]; }
    const b = src.clone(true); b.name = 'bld-' + name; b.traverse((m) => { if (m.isMesh) m.material = weather(hex != null ? tint(m.material, hex) : m.material, seed); });
    b.rotation.y = face > 0 ? 0 : Math.PI; const z = edge - face * size.max.z; b.position.set(x, GROUND - SINK, z); dress(b); root.add(b); b.updateMatrixWorld(true);
    // the kit's boxes into the world: walls solid from the dirt up, the whole footprint a deck to stand on
    const toWorld = (bx) => { const w = bx.clone().applyMatrix4(b.matrixWorld); return w; };
    const wall = toWorld(body); wall.min.y = GROUND - 0.2; world.solid.push(wall);
    const deck = toWorld(size); deck.min.y = GROUND - 0.2; deck.max.y = GROUND - SINK + size.min.y + 0.749 * 1; world.walk.push(deck);
    b.userData = { front: new THREE.Vector3(x, GROUND, edge), face, width: size.max.x - size.min.x, model };
    info.buildings.push({ name, model, x, z: +z.toFixed(2), face, wall: [wall.min.toArray(), wall.max.toArray()].map((a) => a.map((n) => +n.toFixed(2))), deckTop: +deck.max.y.toFixed(2), height: +(size.max.y - size.min.y).toFixed(2) });
    info.solid++; info.walk++;
  }
  // ---- the street props ----
  const lampLit = metal && Object.assign(metal.clone(), { emissive: new THREE.Color(0xffa850), emissiveIntensity: 0.9 }), lampFlicker = lampLit && lampLit.clone();
  if (lampLit) { lampLit.emissiveMap = lampLit.map; lampFlicker.emissiveMap = lampFlicker.map; }
  const hurry = {};
  for (const [model, x, z, turn, lift, solid, tilt] of PROPS) {
    const src = kit[model]; if (!src) continue; let p = src.clone(true); p.name = 'prop-' + model; p.rotation.y = turn; p.position.set(x, GROUND + lift, z);
    if (model === 'lamp') { /* (the pack's lamp is a lantern: hung from an arm on a wooden post, 2.6 m up) */ const k = 0.5 / 2.4, lan = p; const post = new THREE.Group(); post.name = 'prop-lamp'; post.position.copy(lan.position); post.rotation.y = turn;
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.9, 0.16).translate(0, 1.45, 0), postMat), arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.7).translate(0, 2.8, 0.3), postMat);
      lan.position.set(0, 2.75 - 0.5, 0.55); lan.rotation.y = 0; lan.scale.setScalar(k); post.add(pole, arm, lan); p = post;
      const flick = x === 8.7 && z === 21.6; /* (the one across the street from the saloon's door: failing) */
      if (lampLit) lan.traverse((m) => { if (m.isMesh && m.material === metal) m.material = flick ? lampFlicker : lampLit; }); }
    if (model === 'wagon') { /* (its back wheel on the saloon side is off its axle: cut out of the model and hung, cocked, from the axle's end) */
      const W = new THREE.Box3(new THREE.Vector3(-3.1, -0.05, -1.3), new THREE.Vector3(-1.5, 1.55, -1.1)), hub = new THREE.Vector3(-2.29, 0.75, -1.2), parts = [];
      p.traverse((m) => { if (!m.isMesh) return; const g = m.geometry.index ? m.geometry.toNonIndexed() : m.geometry, P = g.attributes.position, keep = [], out = [];
        const inW = (i) => W.containsPoint(v.fromBufferAttribute(P, i)); for (let t = 0; t < P.count; t += 3) (inW(t) && inW(t + 1) && inW(t + 2) ? out : keep).push(t, t + 1, t + 2);
        if (!out.length) return; const pick = (list) => { const n = new THREE.BufferGeometry(); for (const k in g.attributes) { const a = g.attributes[k], arr = new a.array.constructor(list.length * a.itemSize);
          list.forEach((vi, j) => { for (let c = 0; c < a.itemSize; c++) arr[j * a.itemSize + c] = a.getComponent(vi, c); }); n.setAttribute(k, new THREE.BufferAttribute(arr, a.itemSize, a.normalized)); } return n; };
        m.geometry = pick(keep); const wg = pick(out); wg.translate(-hub.x, -hub.y, -hub.z); parts.push(new THREE.Mesh(wg, m.material)); });
      if (parts.length) { const hold = new THREE.Group(), wheel = new THREE.Group(); hold.name = 'prop-wagonWheel'; hold.position.set(x, GROUND, z); hold.rotation.y = turn; wheel.add(...parts);
        wheel.position.set(hub.x + 0.15, 0.7, hub.z - 0.22); wheel.rotation.set(-0.32, 0.18, 0.08); hold.add(wheel); dress(hold); root.add(hold); hurry.wheel = parts.length; } }
    if (tilt) { p.rotation.set(tilt[0], turn, tilt[1], 'YXZ'); p.updateMatrixWorld(true); p.position.y += GROUND + lift - new THREE.Box3().setFromObject(p).min.y; }
    if (model === 'cart') hurry.cart = +p.rotation.x.toFixed(2);
    dress(p); root.add(p); p.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(p); if (solid) { const s = bb.clone(); s.min.y = GROUND - 0.2; if (model === 'lamp' || model === 'post') { s.getCenter(v); s.min.x = v.x - 0.15; s.max.x = v.x + 0.15; s.min.z = v.z - 0.15; s.max.z = v.z + 0.15; } world.solid.push(s); info.solid++; }
    info.props.push({ model, x, z, solid, h: +(bb.max.y - bb.min.y).toFixed(2) });
  }
  // ---- the church door boarded up: two planks nailed across it ----
  const church = root.getObjectByName('bld-church');
  if (church) { const door = church.localToWorld(new THREE.Vector3(0, 2.09, 7.31 + 0.06)), g = board(2.9, 0.22);
    for (const a of [0.76, -0.76]) { const m = new THREE.Mesh(g, boardMat); m.name = 'church-boards'; m.position.copy(door); m.position.z += a > 0 ? 0 : -0.035; m.rotation.set(0, church.rotation.y, a); dress(m); root.add(m); }
    hurry.boards = 2; }

  // ---- 2. something fell on the livery ----
  const SPOT = [23.5, 24.25]; /* (on the livery roof's west slope, which faces the saloon (its ridge is at x 24.3: the slope at x 27 faces away from the
     saloon's step), just behind the gable's front edge, leaning out over it: against the sky from the street) */
  const glow = new THREE.Color(0x2fd6c0), strike = new THREE.Group(); strike.name = 'strike'; root.add(strike);
  const shardMat = new THREE.MeshStandardMaterial({ color: 0x4f8a72, metalness: 0.55, roughness: 0.32, emissive: glow, emissiveIntensity: 0.6, flatShading: true });
  const waterMat = new THREE.MeshStandardMaterial({ color: 0x1d4a46, metalness: 0, roughness: 0.12, emissive: glow, emissiveIntensity: 0.25 });
  const livery = root.getObjectByName('bld-livery'); let tris = 0, halo = null, haloMat = null;
  if (livery) {
    const ray = new THREE.Raycaster(new THREE.Vector3(SPOT[0], 30, SPOT[1]), new THREE.Vector3(0, -1, 0)), hit = ray.intersectObject(livery, true)[0];
    const at = hit ? hit.point.clone() : new THREE.Vector3(SPOT[0], GROUND + 6, SPOT[1]), n = hit && hit.face ? hit.face.normal.clone().transformDirection(hit.object.matrixWorld) : new THREE.Vector3(0, 1, 0);
    if (n.y < 0) n.negate();
    // the shard: fluted, copper-green, 1.2 m long, driven in at a slant; a splinter beside it
    const fluted = (len, r, N) => { const P = [], ring = (h, k) => { const a = []; for (let i = 0; i < N; i++) { const ang = i / N * Math.PI * 2, rr = r * k * (i % 2 ? 0.68 : 1); a.push([Math.cos(ang) * rr, h * len, Math.sin(ang) * rr]); } return a; };
      const R = [ring(0, 1), ring(0.3, 0.96), ring(0.72, 0.6)], apex = [r * 0.12, len, 0], base = [0, 0, 0], tri = (a, b, c) => P.push(...a, ...b, ...c);
      for (let j = 0; j + 1 < R.length; j++) for (let i = 0; i < N; i++) { const i2 = (i + 1) % N; tri(R[j][i], R[j + 1][i], R[j][i2]); tri(R[j][i2], R[j + 1][i], R[j + 1][i2]); }
      for (let i = 0; i < N; i++) { const i2 = (i + 1) % N; tri(R[2][i], apex, R[2][i2]); tri(R[0][i2], base, R[0][i]); }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.computeVertexNormals(); return g; };
    const shard = new THREE.Mesh(fluted(1.2, 0.13, 12), shardMat); shard.name = 'strike-shard';
    const lean = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.5, 0, 0.35)); /* (leaning out over the street and towards the saloon) */
    shard.quaternion.copy(lean); shard.position.copy(at).add(new THREE.Vector3(0, -0.35, 0).applyQuaternion(lean));
    const splinter = new THREE.Mesh(fluted(0.5, 0.06, 8), shardMat); splinter.quaternion.setFromEuler(new THREE.Euler(-0.9, 0.6, 0.5)); splinter.position.copy(at).add(new THREE.Vector3(0.3, -0.1, 0.2));
    // the scorched hole: black in the middle, burnt to its ragged edge, fading out into the roof
    const N = 14, pos = [0, 0, 0], col = [0.01, 0.01, 0.01, 1], idx = [], rr = rnd(7);
    for (let i = 0; i < N; i++) { const a = i / N * Math.PI * 2, r1 = 0.32 + rr() * 0.1, r2 = 0.75 + rr() * 0.35; pos.push(Math.cos(a) * r1, Math.sin(a) * r1, 0, Math.cos(a) * r2, Math.sin(a) * r2, 0); col.push(0.03, 0.025, 0.02, 1, 0.1, 0.07, 0.05, 0); }
    for (let i = 0; i < N; i++) { const a = 1 + i * 2, b = 1 + ((i + 1) % N) * 2; idx.push(0, a, b, a, a + 1, b + 1, a, b + 1, b); }
    const rg = new THREE.BufferGeometry(); rg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); rg.setAttribute('color', new THREE.Float32BufferAttribute(col, 4)); rg.setIndex(idx); rg.computeVertexNormals();
    const scorch = new THREE.Mesh(rg, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 })); scorch.name = 'strike-scorch';
    scorch.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), n); scorch.position.copy(at).addScaledVector(n, 0.02);
    // three planks torn from the roof, hanging from the gable's edge in front of the hole, down over the livery's front
    const roofAt = (x, z) => { ray.set(new THREE.Vector3(x, 30, z), new THREE.Vector3(0, -1, 0)); return ray.intersectObject(livery, true)[0]; };
    let edgeZ = at.z; for (let z = at.z; z > at.z - 2; z -= 0.05) { const h = roofAt(at.x, z); if (!h || h.point.y < at.y - 1.5) break; edgeZ = z; } /* (the roof's front edge: not the porch below it) */
    const planks = [[-0.45, 1.1, 0.22, 0.06], [0.0, 0.8, -0.12, 0.1], [0.42, 1.35, 0.08, 0.04]].map(([dx, len, rz, rx]) => { const g = board(len, 0.18).translate(0, -len / 2, 0), m = new THREE.Mesh(g, boardMat);
      const top = roofAt(at.x + dx, edgeZ), y = top && top.point.y > at.y - 1.5 ? top.point.y : at.y; m.position.set(at.x + dx, y - 0.02, edgeZ - 0.1); m.rotation.set(rx, 0, rz); m.name = 'strike-plank'; return m; });
    // a soft teal haze round it (an additive card turned to the camera; it lights nothing), so it reads from the saloon's step
    const hc = document.createElement('canvas'); hc.width = hc.height = 64; { const x = hc.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32); g.addColorStop(0, 'rgba(255,255,255,1)'); g.addColorStop(0.35, 'rgba(255,255,255,0.35)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); }
    const ht = new THREE.CanvasTexture(hc); ht.colorSpace = THREE.SRGBColorSpace;
    haloMat = new THREE.MeshStandardMaterial({ color: 0x000000, map: ht, emissive: glow, emissiveMap: ht, emissiveIntensity: 0.5, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, roughness: 1, metalness: 0 });
    halo = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.2), haloMat); halo.name = 'strike-haze'; halo.position.copy(at).add(new THREE.Vector3(0, 0.45, 0).applyQuaternion(lean));
    strike.add(shard, splinter, scorch, halo, ...planks);
    info.strike = { roof: [+at.x.toFixed(2), +at.y.toFixed(2), +at.z.toFixed(2)], normal: n.toArray().map((q) => +q.toFixed(2)), hit: !!hit };
  }
  // the water barrel below it, its water glowing the same teal
  if (kit.barrelWater) { const bw = kit.barrelWater.clone(true); bw.name = 'prop-barrelWater'; bw.position.set(24.2, GROUND, 20.2); bw.rotation.y = 0.7;
    bw.traverse((m) => { if (m.isMesh && m.material.name === 'p_Vegetation') { m.material = waterMat; m.name = 'strike-water'; } }); dress(bw); strike.add(bw); bw.updateMatrixWorld(true);
    const s = new THREE.Box3().setFromObject(bw); s.min.y = GROUND - 0.2; world.solid.push(s); info.solid++; info.props.push({ model: 'barrelWater', x: 24.2, z: 20.2, solid: true, h: +(s.max.y - GROUND).toFixed(2) }); }
  strike.traverse((m) => { if (m.isMesh) { m.castShadow = m.name !== 'strike-scorch' && m.name !== 'strike-haze'; m.receiveShadow = true; tris += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3; } });
  if (info.strike) info.strike.tris = tris;

  // ---- the street's spine: two wheel ruts and hoof scuffs (one mesh, one material, 2 cm above the dirt) ----
  { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x2 = c.getContext('2d'), r = rnd(11);
    for (let i = 0; i < 128; i++) { const a = 0.36 + 0.1 * Math.sin(i * Math.PI / 32) + 0.06 * Math.sin(i * Math.PI / 8 + 1) + 0.05 * r(), g = x2.createLinearGradient(0, 0, 128, 0); /* (left half: a rut seen across, patchy along) */
      g.addColorStop(0, 'rgba(52,34,20,0)'); g.addColorStop(0.22, `rgba(52,34,20,${(a * 0.7).toFixed(3)})`); g.addColorStop(0.5, `rgba(34,22,13,${a.toFixed(3)})`); g.addColorStop(0.78, `rgba(52,34,20,${(a * 0.7).toFixed(3)})`); g.addColorStop(1, 'rgba(52,34,20,0)');
      x2.fillStyle = g; x2.fillRect(0, i, 128, 1); }
    x2.lineCap = 'round'; for (const [cx, cy, s] of [[160, 40, 1], [218, 88, 0.9], [176, 104, 0.8], [226, 30, 0.85]]) { /* (right half: hoof prints, dark crescents, and scuffed dust) */
      x2.fillStyle = 'rgba(60,40,24,0.22)'; x2.beginPath(); x2.ellipse(cx, cy + 4, 24 * s, 17 * s, 0.3, 0, Math.PI * 2); x2.fill();
      x2.strokeStyle = 'rgba(44,29,17,0.42)'; x2.lineWidth = 5 * s; x2.beginPath(); x2.arc(cx, cy, 10 * s, Math.PI * 0.2, Math.PI * 0.8, true); x2.stroke();
      x2.fillStyle = 'rgba(44,29,17,0.3)'; x2.beginPath(); x2.ellipse(cx + 3 * s, cy + 2 * s, 7 * s, 5 * s, 0, 0, Math.PI * 2); x2.fill(); }
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace; tex.wrapT = THREE.RepeatWrapping; tex.anisotropy = 4;
    const P = [], U = [], I = [], Y = GROUND + 0.02, quad = (a, b, cc, d, ua, ub, uc, ud) => { const k = P.length / 3; P.push(...a, ...b, ...cc, ...d); U.push(...ua, ...ub, ...uc, ...ud); I.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); };
    let ruts = 0, scuffs = 0;
    for (const off of [-0.75, 0.75]) { let prev = null, along = 0;
      for (let x = -37; x <= 37.001; x += 0.5) { const s = (RUT_Z(x + 0.01) - RUT_Z(x - 0.01)) / 0.02, L = Math.hypot(1, s), w = 0.3 * Math.min(1, (37 - Math.abs(x)) / 4 + 0.05) * (0.9 + 0.1 * Math.sin(x * 0.9 + off * 4));
        const cz = RUT_Z(x) + off + 0.05 * Math.sin(x * 0.7 + off * 3), nx = -s / L, nz = 1 / L, cur = [[x + nx * w / 2, Y, cz + nz * w / 2], [x - nx * w / 2, Y, cz - nz * w / 2]];
        if (prev) { along += Math.hypot(0.5, cz - prev.z); quad(prev.v[0], prev.v[1], cur[0], cur[1], [0.02, prev.a], [0.48, prev.a], [0.02, along / 7], [0.48, along / 7]); ruts++; }
        prev = { v: cur, z: cz, a: along / 7 }; } }
    const r2 = rnd(23); for (let i = 0; i < 140 && scuffs < 70; i++) { const x = -35 + r2() * 70, z = RUT_Z(x) + (r2() - 0.5) * 2.4, a = r2() * Math.PI * 2, h = 0.13 + r2() * 0.07;
      if (x > -4.6 && x < 5.6 && z < 17.45) continue; if ((Math.abs(x + 17) < 3.4 && Math.abs(z - 16.5) < 2.1) || (x > 18.6 && x < 23.6 && z < 18.2)) continue;
      const ca = Math.cos(a) * h, sa = Math.sin(a) * h, u0 = r2() < 0.5 ? 0.5 : 0.75, v0 = r2() < 0.5 ? 0 : 0.5;
      quad([x - ca + sa, Y, z - sa - ca], [x + ca + sa, Y, z + sa - ca], [x - ca - sa, Y, z - sa + ca], [x + ca - sa, Y, z + sa + ca], [u0, v0], [u0 + 0.25, v0], [u0, v0 + 0.5], [u0 + 0.25, v0 + 0.5]); scuffs++; }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(U, 2));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(P.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(I);
    const marks = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: tex, transparent: true, depthWrite: false, roughness: 1, metalness: 0, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
    marks.name = 'town-marks'; marks.receiveShadow = true; marks.matrixAutoUpdate = false; marks.updateMatrix(); scene.add(marks);
    info.marks = { ruts, scuffs, tris: I.length / 3 }; }

  info.hurry = hurry;
  scene.userData.townInfo = info; window.__town = info;
  // the shard and the water pulse slowly, together; the failing lamp gutters
  return { update(dt, t) {
    const k = 0.5 + 0.5 * Math.sin(t * Math.PI * 2 / 4.2); shardMat.emissiveIntensity = 0.5 + 1.1 * k; waterMat.emissiveIntensity = 0.2 + 0.55 * k;
    if (halo) { halo.quaternion.copy(camera.quaternion); haloMat.emissiveIntensity = 0.25 + 0.45 * k; }
    if (lampFlicker) { const f = Math.sin(t * 13.1) + Math.sin(t * 7.7 + 1.3) + Math.sin(t * 2.3); lampFlicker.emissiveIntensity = f > 1.4 ? 0.05 : f > 0.9 ? 0.35 + 0.3 * Math.sin(t * 41) : 0.9; }
  } };
}
