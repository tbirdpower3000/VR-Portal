// Town (s4): Copper Creek's street dressed with real buildings and street props from two CC0 packs, kept together in
// models/town/town-kit.glb (credits in models/town/CREDITS.txt): NaiveGoblin's "Old West Town" buildings and Lucian
// Pavel's "Low poly Western objects". They replace the box shops world.js used to build.
//   Across the street (fronts facing the saloon, porch edges at z 22.5): church, general store, sheriff, bank, barber,
//   livery. Beside the saloon (fronts facing the street, porch edges at z 10.2): hotel (left), assay office (right).
//   Each building root is named 'bld-<name>' and carries userData { front: Vector3 (middle of the porch edge, ground),
//   face: +1 or -1 (the z it faces), width }. Each building's walls are a box in world.solid; its porch deck a box in
//   world.walk (0.4 m above the dirt: a step). Large props have boxes in world.solid.
//   Kept clear: the saloon's door (x -1..1, z 6..11), the street in front of it (x -4..5, z 6..17), the stairs inside.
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
// [model, x, z, turn (radians), y lift, solid?]
const PROPS = [
  ['rail', -19.4, 21.2, 0, 0, true], ['rail', -8.7, 21.2, 0, 0, true], ['rail', 13.8, 21.2, 0, 0, true], ['rail', 27.0, 21.2, 0, 0, true],
  ['barrel', -12.4, 21.4, 0.3, 0, true], ['barrelWater', -11.5, 21.6, 1.1, 0, true], ['barrelHay', 18.6, 21.5, 0.5, 0, true],
  ['barrel', 10.9, 11.1, 0.7, 0, true], ['barrelWater', 11.8, 11.5, 0.2, 0, true],
  ['crate', -10.5, 11.2, 0.15, 0, true], ['crate', -11.4, 11.0, -0.2, 0, true], ['crate', -10.9, 11.1, 0.6, 0.8, false],
  ['crate', 22.0, 21.4, 0.4, 0, true],
  ['wagon', -17.0, 16.5, 0.18, 0, true], ['cart', 21.0, 16.8, -0.45, 0, true], ['tower', 36.2, 16.5, 0.3, 0, true],
  ['lamp', -9.8, 11.0, 0, 0, true], ['lamp', 9.8, 11.4, 0, 0, true], ['lamp', -2.6, 21.6, Math.PI, 0, true], ['lamp', 8.7, 21.6, Math.PI, 0, true],
  ['wheel', -4.0, 21.9, 0.25, 0, false], ['fence', -26.0, 8.6, 0, 0, true], ['fence', -28.1, 8.6, 0, 0, true],
  ['log', 19.0, 12.2, 0.8, 0, false], ['post', -23.6, 12.0, 0.4, 0, true],
];

export async function setup(ctx) {
  const { THREE, scene, world } = ctx;
  const gltf = await new Promise((res, rej) => new GLTFLoader().load(URL_KIT, res, undefined, rej));
  const kit = {}; (gltf.scene.getObjectByName('town-kit') || gltf.scene).children.forEach((c) => { kit[c.name] = c; });
  const root = new THREE.Group(); root.name = 'town'; scene.add(root);
  const info = { buildings: [], props: [], solid: 0, walk: 0 };
  const tinted = new Map(), tint = (m, hex) => { const k = m.uuid + hex; if (!tinted.has(k)) { const n = m.clone(); n.color.multiply(new THREE.Color(hex)); tinted.set(k, n); } return tinted.get(k); };
  const dress = (o) => o.traverse((m) => { if (m.isMesh) { m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.updateMatrix(); } });
  const box = (a) => new THREE.Box3(new THREE.Vector3(a[0], a[1], a[2]), new THREE.Vector3(a[3], a[4], a[5]));
  const v = new THREE.Vector3(), postMat = new THREE.MeshStandardMaterial({ color: 0x5a4030, roughness: 0.95 });

  for (const [name, model, x, edge, face, hex] of BUILDINGS) {
    const src = kit[model]; if (!src) continue; const u = src.userData, size = box(u.size), body = box(u.body);
    if (WALLS[model]) { const w = WALLS[model]; body.min.x = w[0]; body.min.z = w[1]; body.max.x = w[2]; body.max.z = w[3]; }
    const b = src.clone(true); b.name = 'bld-' + name; if (hex != null) b.traverse((m) => { if (m.isMesh) m.material = tint(m.material, hex); });
    b.rotation.y = face > 0 ? 0 : Math.PI; const z = edge - face * size.max.z; b.position.set(x, GROUND - SINK, z); dress(b); root.add(b); b.updateMatrixWorld(true);
    // the kit's boxes into the world: walls solid from the dirt up, the whole footprint a deck to stand on
    const toWorld = (bx) => { const w = bx.clone().applyMatrix4(b.matrixWorld); return w; };
    const wall = toWorld(body); wall.min.y = GROUND - 0.2; world.solid.push(wall);
    const deck = toWorld(size); deck.min.y = GROUND - 0.2; deck.max.y = GROUND - SINK + size.min.y + 0.749 * 1; world.walk.push(deck);
    b.userData = { front: new THREE.Vector3(x, GROUND, edge), face, width: size.max.x - size.min.x, model };
    info.buildings.push({ name, model, x, z: +z.toFixed(2), face, wall: [wall.min.toArray(), wall.max.toArray()].map((a) => a.map((n) => +n.toFixed(2))), deckTop: +deck.max.y.toFixed(2), height: +(size.max.y - size.min.y).toFixed(2) });
    info.solid++; info.walk++;
  }
  for (const [model, x, z, turn, lift, solid] of PROPS) {
    const src = kit[model]; if (!src) continue; let p = src.clone(true); p.name = 'prop-' + model; p.rotation.y = turn; p.position.set(x, GROUND + lift, z);
    if (model === 'lamp') { /* (the pack's lamp is a lantern: hung from an arm on a wooden post, 2.6 m up) */ const k = 0.5 / 2.4, lan = p; const post = new THREE.Group(); post.name = 'prop-lamp'; post.position.copy(lan.position); post.rotation.y = turn;
      const pole = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.9, 0.16).translate(0, 1.45, 0), postMat), arm = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.1, 0.7).translate(0, 2.8, 0.3), postMat);
      lan.position.set(0, 2.75 - 0.5, 0.55); lan.rotation.y = 0; lan.scale.setScalar(k); post.add(pole, arm, lan); p = post; }
    dress(p); root.add(p); p.updateMatrixWorld(true);
    const bb = new THREE.Box3().setFromObject(p); if (solid) { const s = bb.clone(); s.min.y = GROUND - 0.2; if (model === 'lamp' || model === 'post') { s.getCenter(v); s.min.x = v.x - 0.15; s.max.x = v.x + 0.15; s.min.z = v.z - 0.15; s.max.z = v.z + 0.15; } world.solid.push(s); info.solid++; }
    info.props.push({ model, x, z, solid, h: +(bb.max.y - bb.min.y).toFixed(2) });
  }
  scene.userData.townInfo = info; window.__town = info;
  return { update() {} };
}
