// Scenery (0.5.0): the desert round Copper Creek, from free CC0 Poly Haven assets (models/scenery/CREDITS.txt).
// Rocks and boulders (half sunk, one InstancedMesh a part), desert plants (instanced), big cliffs on the horizon, and a
// real desert sky on a dome that follows the camera (the procedural Sky is hidden once the picture has loaded).
// Nothing is solid: it all lies 35 m or more from the town, past where anyone goes.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const BASE = new URL('../../models/scenery/', import.meta.url).href;
const CENTRE = [0, 10], TOWN = { x0: -40, x1: 40, z0: -15, z1: 45 }, CRASH = [75, -75], CRASH_R = 30, GROUND_Y = -0.5;
const ROCKS = ['namaqualand_boulder_03', 'namaqualand_boulder_04', 'namaqualand_boulder_05', 'namaqualand_boulder_06', 'namaqualand_boulders_01'];
const CLIFFS = ['namaqualand_cliff_01', 'namaqualand_cliff_02'];
// scale is the height in metres of a model that is 1 m (plants) or 2 m (rocks) tall as stored
const PLANTS = [['othonna_cerarioides', 0.9, 1.5], ['cheiridopsis_succulent', 0.4, 0.7], ['wild_rooibos_bush', 1.0, 1.7], ['quiver_tree_02', 2.4, 4.2]];
// the photoscanned Namaqualand stone is a cool grey; warmed towards the red and ochre of the town's mesas
const WARM = { rock: 0xe0a078, cliff: 0xd89468 };

export async function setup(ctx) {
  const { THREE, scene, camera } = ctx;
  let seed = 20261203; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const inTown = (x, z, pad) => x > TOWN.x0 - pad && x < TOWN.x1 + pad && z > TOWN.z0 - pad && z < TOWN.z1 + pad;
  const awayFromCrash = (x, z, pad) => Math.hypot(x - CRASH[0], z - CRASH[1]) >= CRASH_R + pad;
  const spot = (rMin, rMax, pad) => { for (let k = 0; k < 400; k++) { const r = Math.sqrt(rMin * rMin + rnd() * (rMax * rMax - rMin * rMin)), a = rnd() * Math.PI * 2, x = CENTRE[0] + Math.cos(a) * r, z = CENTRE[1] + Math.sin(a) * r; if (!inTown(x, z, pad) && awayFromCrash(x, z, pad)) return [x, z]; } return null; };

  const loader = new GLTFLoader(), load = (n) => new Promise((res) => loader.load(BASE + n + '.glb', res, undefined, () => res(null)));
  const names = [...ROCKS, ...CLIFFS, ...PLANTS.map((p) => p[0])], got = {}; (await Promise.all(names.map(load))).forEach((g, i) => { if (g) got[names[i]] = g.scene; });
  const group = new THREE.Group(); group.name = 'scenery'; scene.add(group);
  const info = { rocks: [], plants: [], cliffs: [], sky: false };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  // one InstancedMesh for each part of a model, all given the same list of places
  const instance = (name, places) => { const src = got[name]; if (!src || !places.length) return; src.updateMatrixWorld(true);
    src.traverse((o) => { if (!o.isMesh) return; let mat = o.material; const tint = CLIFFS.includes(name) ? WARM.cliff : ROCKS.includes(name) ? WARM.rock : null; if (tint) { mat = mat.clone(); mat.color.setHex(tint); }
      const im = new THREE.InstancedMesh(o.geometry, mat, places.length); im.name = 'scenery:' + name; im.frustumCulled = false; /* (the places are all round the town) */
      places.forEach((pl, i) => { m4.compose(p.set(pl.x, pl.y, pl.z), q.setFromEuler(e.set(pl.tx, pl.ry, pl.tz)), s.setScalar(pl.s)); im.setMatrixAt(i, m4); }); im.instanceMatrix.needsUpdate = true; group.add(im); }); };

  // rocks: 8 of each of the 5 models, 35 to 200 m out, half sunk in the dirt (a quarter of them in little groups)
  const rockPlaces = ROCKS.map(() => []);
  for (let i = 0; i < 44; i++) { const k = i % ROCKS.length; let sp = spot(36, 200, 4); if (!sp) continue; const sc = (0.5 + Math.pow(rnd(), 1.6) * 1.9) * (1 + Math.hypot(sp[0], sp[1]) / 250); const y = GROUND_Y - sc * 2 * (0.12 + rnd() * 0.18) /* (2 m tall as stored; about a third sunk) */;
    const pl = { x: sp[0], y, z: sp[1], s: sc, ry: rnd() * Math.PI * 2, tx: (rnd() - 0.5) * 0.18, tz: (rnd() - 0.5) * 0.18 }; rockPlaces[k].push(pl); info.rocks.push({ model: ROCKS[k], x: pl.x, z: pl.z, y: pl.y, s: pl.s });
    if (i % 4 === 0) { /* a smaller one leaning on it */ const a = rnd() * 6.28, d = 1.5 * sc + 1, x = pl.x + Math.cos(a) * d, z = pl.z + Math.sin(a) * d; if (!inTown(x, z, 4) && awayFromCrash(x, z, 4) && Math.hypot(x - CENTRE[0], z - CENTRE[1]) >= 35 && Math.hypot(x - CENTRE[0], z - CENTRE[1]) <= 200) { const k2 = (k + 2) % ROCKS.length, s2 = sc * 0.45; const p2 = { x, y: GROUND_Y - s2 * 2 * 0.25, z, s: s2, ry: rnd() * 6.28, tx: 0, tz: 0 }; rockPlaces[k2].push(p2); info.rocks.push({ model: ROCKS[k2], x, z, y: p2.y, s: s2 }); } } }
  ROCKS.forEach((n, i) => instance(n, rockPlaces[i]));

  // plants: 34 of each kind, scattered, two in three tucked beside rocks
  PLANTS.forEach(([name, lo, hi]) => { const pl = [];
    for (let i = 0; i < 34; i++) { let x, z; if (i % 3 !== 0 && info.rocks.length) { const r = info.rocks[(rnd() * info.rocks.length) | 0], a = rnd() * 6.28, d = 1.5 + r.s * 2 + rnd() * 2; x = r.x + Math.cos(a) * d; z = r.z + Math.sin(a) * d; if (inTown(x, z, 2) || !awayFromCrash(x, z, 2) || Math.hypot(x - CENTRE[0], z - CENTRE[1]) < 35 || Math.hypot(x - CENTRE[0], z - CENTRE[1]) > 200) { const sp = spot(36, 200, 2); if (!sp) continue; [x, z] = sp; } } else { const sp = spot(36, 200, 2); if (!sp) continue; [x, z] = sp; }
      const sc = lo + rnd() * (hi - lo); pl.push({ x, y: GROUND_Y - 0.02, z, s: sc, ry: rnd() * 6.28, tx: 0, tz: 0 }); info.plants.push({ model: name, x, z }); }
    instance(name, pl); });

  // cliffs: big formations on the horizon (10 m tall as stored, 17 to 28 m wide), turned to face the town
  { const pl = CLIFFS.map(() => []), N = 9;
    for (let i = 0; i < N; i++) { const a = (i / N) * Math.PI * 2 + rnd() * 0.5, r = 150 + rnd() * 45, sc = 1.8 + rnd() * 1.6, x = CENTRE[0] + Math.cos(a) * r, z = CENTRE[1] + Math.sin(a) * r; if (!awayFromCrash(x, z, sc * 15)) continue; const k = i % CLIFFS.length;
      pl[k].push({ x, y: GROUND_Y - sc * 10 * 0.12, z, s: sc, ry: Math.atan2(CENTRE[0] - x, CENTRE[1] - z) + (rnd() - 0.5) * 0.9, tx: 0, tz: 0 }); info.cliffs.push({ model: CLIFFS[k], x, z, s: sc }); }
    CLIFFS.forEach((n, i) => instance(n, pl[i])); }

  // the sky: the upper half of a Poly Haven desert panorama on a dome that moves with the camera
  let dome = null;
  try { const tex = await new Promise((res, rej) => new THREE.TextureLoader().load(BASE + 'sky.jpg', res, undefined, rej)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
    const g = new THREE.SphereGeometry(4000, 48, 24); g.scale(-1, 1, 1);
    dome = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, color: 0xffe6c8, fog: false, depthWrite: false, toneMapped: false, side: THREE.DoubleSide })); dome.name = 'skydome'; dome.renderOrder = -10; dome.frustumCulled = false;
    dome.rotation.y = THREE.MathUtils.degToRad(11); /* (turns the photo's low sun to where the game's sun is: west, a little towards -z) */
    scene.add(dome); info.sky = true;
    const old = scene.getObjectByName('sky') || scene.children.find((o) => o.material && o.material.uniforms && o.material.uniforms.sunPosition); if (old) old.visible = false; }
  catch (err) { /* the procedural sky stays */ }
  scene.userData.sceneryInfo = info; window.__scenery = info;
  return { update() { if (dome) dome.position.copy(camera.position); } };
}
