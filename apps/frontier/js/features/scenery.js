// Scenery (0.6.0): the desert round Copper Creek, from free CC0 Poly Haven assets (models/scenery/CREDITS.txt).
// Composed rather than scattered:
//   - the horizon: to the west two cliff clusters with a gap the low sun shines through, down the street; to the north-east
//     a broken line of cliffs stepping down towards the crash site; behind all of it a paler second tier lost in the haze;
//   - a scar pointing at the crash: a scorched furrow from about (20, -20) to the crash site's 30 m edge, with dark
//     boulders thrown out in two ridges, plants thinned beside it and three quiver trees leaning away;
//   - the other rocks and plants gathered into eight outcrops, with a few strays between;
//   - a real desert sky on a dome that follows the camera (the procedural Sky is hidden once the picture has loaded).
// The block-out it replaces (world.js's box mesas and green cylinder cacti) is hidden once the models have loaded.
// Nothing is solid: it all lies 35 m or more from the town, past where anyone goes.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const BASE = new URL('../../models/scenery/', import.meta.url).href;
const CENTRE = [0, 10], TOWN = { x0: -40, x1: 40, z0: -15, z1: 45 }, CRASH = [75, -75], CRASH_R = 30, GROUND_Y = -0.5;
const ROCKS = ['namaqualand_boulder_03', 'namaqualand_boulder_04', 'namaqualand_boulder_05', 'namaqualand_boulder_06', 'namaqualand_boulders_01'];
const CLIFFS = ['namaqualand_cliff_01', 'namaqualand_cliff_02'], CLIFF_HALF = [8.3, 14.1]; /* (half their width in metres as stored) */
// scale is the height in metres of a model that is 1 m (plants) or 2 m (rocks) tall as stored
const PLANTS = [['othonna_cerarioides', 0.9, 1.5], ['cheiridopsis_succulent', 0.4, 0.7], ['wild_rooibos_bush', 1.0, 1.7], ['quiver_tree_02', 2.4, 4.2]];
// the photoscanned Namaqualand stone is a cool grey; warmed towards the red and ochre of the town; the far tier paler,
// the furrow's boulders scorched
const TINT = { rock: 0xe0a078, cliff: 0xd89468, far: 0xf2cfb0, scorched: 0x6e5444 };
// the outcrops (x, z): where the rocks and plants gather
const OUTCROPS = [[-62, 32], [-60, -28], [5, -62], [60, -20], [66, 75], [-70, 128], [130, 22], [15, 150]];
const SCAR_FROM = [20, -20], SCAR_HALF = 3, SCAR_CLEAR = 12; /* (the furrow is 6 m wide; plants thinned within 12 m) */
const STREET = [0, 15]; /* (where the west gap is aimed from) */

export async function setup(ctx) {
  const { THREE, scene, camera, world } = ctx;
  let seed = 20261203; const rnd = () => { seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const inTown = (x, z, pad) => x > TOWN.x0 - pad && x < TOWN.x1 + pad && z > TOWN.z0 - pad && z < TOWN.z1 + pad;
  const awayFromCrash = (x, z, pad) => Math.hypot(x - CRASH[0], z - CRASH[1]) >= CRASH_R + pad;
  const fromCentre = (x, z) => Math.hypot(x - CENTRE[0], z - CENTRE[1]);
  const allowed = (x, z, pad) => !inTown(x, z, pad) && awayFromCrash(x, z, pad) && fromCentre(x, z) >= 36 && fromCentre(x, z) <= 199;
  const spot = (rMin, rMax, pad) => { for (let k = 0; k < 400; k++) { const r = Math.sqrt(rMin * rMin + rnd() * (rMax * rMax - rMin * rMin)), a = rnd() * Math.PI * 2, x = CENTRE[0] + Math.cos(a) * r, z = CENTRE[1] + Math.sin(a) * r; if (allowed(x, z, pad)) return [x, z]; } return null; };

  // the scar: from SCAR_FROM straight at the crash, ending at the crash site's 30 m edge
  const sv = [CRASH[0] - SCAR_FROM[0], CRASH[1] - SCAR_FROM[1]], sLen = Math.hypot(sv[0], sv[1]); sv[0] /= sLen; sv[1] /= sLen;
  const sw = [-sv[1], sv[0]] /* (across it) */, scarLen = sLen - CRASH_R;
  const alongScar = (x, z) => (x - SCAR_FROM[0]) * sv[0] + (z - SCAR_FROM[1]) * sv[1], acrossScar = (x, z) => (x - SCAR_FROM[0]) * sw[0] + (z - SCAR_FROM[1]) * sw[1];
  const scarDist = (x, z) => { const t = Math.max(0, Math.min(scarLen, alongScar(x, z))); return Math.hypot(x - (SCAR_FROM[0] + sv[0] * t), z - (SCAR_FROM[1] + sv[1] * t)); };

  const loader = new GLTFLoader(), load = (n) => new Promise((res) => loader.load(BASE + n + '.glb', res, undefined, () => res(null)));
  const names = [...ROCKS, ...CLIFFS, ...PLANTS.map((p) => p[0])], got = {}; (await Promise.all(names.map(load))).forEach((g, i) => { if (g) got[names[i]] = g.scene; });
  const group = new THREE.Group(); group.name = 'scenery'; scene.add(group);
  const info = { rocks: [], plants: [], cliffs: [], sky: false, outcrops: OUTCROPS.map(([x, z]) => ({ x, z })), scar: { from: SCAR_FROM.slice(), to: [SCAR_FROM[0] + sv[0] * scarLen, SCAR_FROM[1] + sv[1] * scarLen], half: SCAR_HALF, clear: SCAR_CLEAR }, hidden: { cactus: 0, mesa: 0 } };
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), p = new THREE.Vector3(), s = new THREE.Vector3();
  const lean = (axis, angle, ry) => new THREE.Quaternion().setFromAxisAngle(axis, angle).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry));
  // one InstancedMesh for each part of a model, all given the same list of places (a place: x y z s, and ry tx tz or q)
  const instance = (name, places, tint, tag) => { const src = got[name]; if (!src || !places.length) return; src.updateMatrixWorld(true);
    src.traverse((o) => { if (!o.isMesh) return; let mat = o.material; if (tint != null) { mat = mat.clone(); mat.color.setHex(tint); }
      const im = new THREE.InstancedMesh(o.geometry, mat, places.length); im.name = 'scenery:' + name + (tag ? ':' + tag : ''); im.frustumCulled = false; /* (the places are all round the town) */
      places.forEach((pl, i) => { m4.compose(p.set(pl.x, pl.y, pl.z), pl.q || q.setFromEuler(e.set(pl.tx || 0, pl.ry || 0, pl.tz || 0)), s.setScalar(pl.s)); im.setMatrixAt(i, m4); }); im.instanceMatrix.needsUpdate = true; group.add(im); }); };

  // ---- the scar: a scorched strip on the ground, and boulders thrown out to both sides in two ridges ----
  const scorched = ROCKS.map(() => []), axis = new THREE.Vector3(sv[0], 0, sv[1]);
  const addRock = (list, k, x, z, sc, sunk, pl, kind) => { const y = GROUND_Y - sc * 2 * sunk; const place = Object.assign({ x, y, z, s: sc }, pl); list[k].push(place); info.rocks.push({ model: ROCKS[k], x, z, y, s: sc, kind }); };
  for (let t = 1.2, i = 0; t < scarLen - 1; t += 2.1 + rnd() * 0.8, i++) for (const side of [-1, 1]) {
    const f = t / scarLen, off = SCAR_HALF + 0.3 + rnd() * 1.4 + f * 0.8, x = SCAR_FROM[0] + sv[0] * t + sw[0] * off * side, z = SCAR_FROM[1] + sv[1] * t + sw[1] * off * side;
    if (!allowed(x, z, 1.5) || !awayFromCrash(x, z, 1.5)) continue;
    const sc = 0.28 + f * 0.42 + rnd() * 0.25, tilt = (0.25 + rnd() * 0.3) * side; /* (bigger towards the crash; their tops thrown away from the line) */
    addRock(scorched, (i * 2 + (side > 0 ? 1 : 0)) % ROCKS.length, x, z, sc, 0.28 + rnd() * 0.12, { q: lean(axis, tilt, rnd() * 6.28) }, 'ridge');
    if (rnd() < 0.35) { /* a smaller one flung further out */ const o2 = off + 3 + rnd() * 4, t2 = t + rnd() * 2, x2 = SCAR_FROM[0] + sv[0] * t2 + sw[0] * o2 * side, z2 = SCAR_FROM[1] + sv[1] * t2 + sw[1] * o2 * side;
      if (allowed(x2, z2, 1.5)) addRock(scorched, (i + 3) % ROCKS.length, x2, z2, sc * 0.5, 0.3, { q: lean(axis, tilt * 1.4, rnd() * 6.28) }, 'ridge'); } }
  ROCKS.forEach((n, i) => instance(n, scorched[i], TINT.scorched, 'scorched'));
  { const c = document.createElement('canvas'); c.width = 64; c.height = 256; const x = c.getContext('2d'); /* (across: x; along: y, the crash end at the top) */
    for (let j = 0; j < 256; j++) { const f = 1 - j / 255, startFade = Math.min(1, f * 6), a = 0.6 + 0.35 * f; /* (darkest at the crash end) */ const g = x.createLinearGradient(0, 0, 64, 0);
      g.addColorStop(0, 'rgba(40,26,18,0)'); g.addColorStop(0.2, 'rgba(34,22,15,' + (a * 0.55 * startFade) + ')'); g.addColorStop(0.5, 'rgba(18,12,8,' + (a * startFade) + ')'); g.addColorStop(0.8, 'rgba(34,22,15,' + (a * 0.55 * startFade) + ')'); g.addColorStop(1, 'rgba(40,26,18,0)');
      x.fillStyle = g; x.fillRect(0, j, 64, 1); }
    for (let i = 0; i < 260; i++) { x.fillStyle = 'rgba(0,0,0,' + (rnd() * 0.22) + ')'; x.fillRect(8 + rnd() * 48, rnd() * 256, 1 + rnd() * 4, 2 + rnd() * 10); } /* (streaks along it) */
    const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
    const len = scarLen, wide = SCAR_HALF * 2 + 2, g = new THREE.PlaneGeometry(wide, len, 2, 16).rotateX(-Math.PI / 2); /* (local -z is the texture's top: the crash end) */
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    m.name = 'scenery:furrow'; m.rotation.y = Math.atan2(-sv[0], -sv[1]); m.position.set(SCAR_FROM[0] + sv[0] * len / 2, GROUND_Y + 0.025, SCAR_FROM[1] + sv[1] * len / 2); m.renderOrder = 1; group.add(m);
    info.scar.strip = { x: m.position.x, z: m.position.z, len, wide }; }

  // ---- outcrops: one big boulder, a few smaller round it; a few strays between ----
  const rockPlaces = ROCKS.map(() => []);
  OUTCROPS.forEach(([cx, cz], oi) => { const far = 1 + fromCentre(cx, cz) / 300, n = 5 + (oi % 3);
    for (let i = 0; i < n; i++) { const k = (oi + i * 2) % ROCKS.length, a = rnd() * 6.28, d = i === 0 ? 0 : 2.5 + rnd() * 6.5, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (!allowed(x, z, 4) || scarDist(x, z) < SCAR_CLEAR) continue;
      const sc = (i === 0 ? 1.6 + rnd() * 0.8 : i < 3 ? 0.8 + rnd() * 0.6 : 0.35 + rnd() * 0.4) * far;
      addRock(rockPlaces, k, x, z, sc, 0.12 + rnd() * 0.18, { ry: rnd() * Math.PI * 2, tx: (rnd() - 0.5) * 0.18, tz: (rnd() - 0.5) * 0.18 }, 'outcrop'); } });
  for (let i = 0; i < 6; i++) { const sp = spot(45, 195, 4); if (!sp || scarDist(sp[0], sp[1]) < SCAR_CLEAR) continue; const sc = 0.4 + rnd() * 0.7; addRock(rockPlaces, i % ROCKS.length, sp[0], sp[1], sc, 0.15 + rnd() * 0.15, { ry: rnd() * 6.28 }, 'stray'); }
  ROCKS.forEach((n, i) => instance(n, rockPlaces[i], TINT.rock));

  // ---- plants: round the outcrops, thinned beside the scar; three quiver trees leaning away from it ----
  const plantPlaces = PLANTS.map(() => []);
  const addPlant = (k, x, z, pl, kind) => { const [name, lo, hi] = PLANTS[k], sc = pl.s || lo + rnd() * (hi - lo); plantPlaces[k].push(Object.assign({ x, y: GROUND_Y - 0.02, z, s: sc }, pl)); info.plants.push({ model: name, x, z, kind }); };
  const nearScar = (x, z) => scarDist(x, z) < SCAR_CLEAR && rnd() < 0.85; /* (thinned, not cleared by rule: a few survive) */
  OUTCROPS.forEach(([cx, cz], oi) => { const mix = [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 1, 0, 3, oi % 2 ? 3 : 2];
    mix.forEach((k) => { const a = rnd() * 6.28, d = (k === 3 ? 7 : 3.5) + Math.pow(rnd(), 1.3) * 12, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d; if (!allowed(x, z, 2) || nearScar(x, z)) return; addPlant(k, x, z, { ry: rnd() * 6.28 }, 'outcrop'); }); });
  for (let i = 0; i < 18; i++) { const sp = spot(40, 196, 2); if (!sp || nearScar(sp[0], sp[1])) continue; addPlant(i % 3 === 2 ? 2 : 1, sp[0], sp[1], { ry: rnd() * 6.28 }, 'stray'); }
  [[11, 1, 9.5], [25, -1, 10.5], [38, 1, 11]].forEach(([t, side, off]) => { const x = SCAR_FROM[0] + sv[0] * t + sw[0] * off * side, z = SCAR_FROM[1] + sv[1] * t + sw[1] * off * side; if (!allowed(x, z, 2)) return;
    addPlant(3, x, z, { s: 3.4 + rnd() * 0.6, q: lean(axis, 0.32 * side, rnd() * 6.28) }, 'leaning'); info.plants[info.plants.length - 1].lean = 0.32 * side; });
  PLANTS.forEach(([name], i) => instance(name, plantPlaces[i]));

  // ---- cliffs (10 m tall as stored, 17 to 28 m wide; local +z faces the way they are turned) ----
  const cliffPlaces = CLIFFS.map(() => []), farPlaces = CLIFFS.map(() => []);
  const addCliff = (lists, k, x, z, sc, ry, tier) => { lists[k].push({ x, y: GROUND_Y - sc * 10 * 0.12, z, s: sc, ry }); info.cliffs.push({ model: CLIFFS[k], x, z, s: sc, tier, half: CLIFF_HALF[k] * sc }); };
  const faceFrom = (x, z, fx, fz) => Math.atan2(fx - x, fz - z);
  // the sun's way along the ground (from the world's sun if it is there, else late afternoon in the west)
  let sunA = Math.atan2(-0.906, -0.423); if (world && world.sun) { const d = world.sun.position.clone().sub(world.sun.target.position); if (Math.hypot(d.x, d.z) > 1e-3) sunA = Math.atan2(d.x, d.z); }
  info.sunAzimuth = sunA;
  // the west: two clusters either side of the sun, from the street; angle off the sun (degrees, + to one side), distance, scale
  [[0, 16.2, 165, 3.4], [1, 30, 186, 3.6], [0, 47, 176, 4.6], [1, 33, 158, 3.0],
    [0, -16.9, 172, 3.8], [1, -31, 188, 3.2], [0, -48, 172, 4.8], [0, -37, 156, 3.0]].forEach(([k, deg, r, sc]) => {
    const a = sunA + THREE.MathUtils.degToRad(deg), x = STREET[0] + Math.sin(a) * r, z = STREET[1] + Math.cos(a) * r;
    addCliff(cliffPlaces, k, x, z, sc, faceFrom(x, z, STREET[0], STREET[1]) + (rnd() - 0.5) * 0.3, 'west'); });
  // the north-east: a broken line stepping down towards the crash, and a short one on its far side
  [[[188, -20], 3.0], [[172, -72], 2.5], [[148, -108], 2.0], [[118, -125], 1.5]].forEach(([[x, z], sc], i, all) => { const nx = all[Math.min(i + 1, all.length - 1)][0], px = all[Math.max(i - 1, 0)][0];
    addCliff(cliffPlaces, 0, x, z, sc, Math.atan2(-(nx[1] - px[1]), nx[0] - px[0]) + Math.PI + (rnd() - 0.5) * 0.25, 'north-east'); });
  [[[48, -168], 2.2], [[84, -150], 1.6]].forEach(([[x, z], sc]) => addCliff(cliffPlaces, 0, x, z, sc, faceFrom(x, z, CENTRE[0], CENTRE[1]) + (rnd() - 0.5) * 0.4, 'north-east'));
  // a few lower ones round the rest, so the south and east are not bare
  [[[-40, 190], 2.4, 1], [[80, 172], 2.8, 0], [[192, 40], 2.2, 1], [[-150, 120], 2.6, 0]].forEach(([[x, z], sc, k]) => { if (fromCentre(x, z) < 199) addCliff(cliffPlaces, k, x, z, sc, faceFrom(x, z, CENTRE[0], CENTRE[1]) + (rnd() - 0.5) * 0.5, 'round'); });
  // the far tier, 260 to 320 m out, all round but the sun's gap: paler, and the haze does the rest
  for (let i = 0; i < 10; i++) { const a = sunA + THREE.MathUtils.degToRad(16 + i * 33 + rnd() * 10), r = 262 + rnd() * 55, x = CENTRE[0] + Math.sin(a) * r, z = CENTRE[1] + Math.cos(a) * r;
    if (Math.abs(Math.atan2(Math.sin(a - sunA), Math.cos(a - sunA))) < THREE.MathUtils.degToRad(12)) continue; const sc = 2.8 + rnd() * 1.3, k = i % 2; /* (low: they peek over the first tier, not wall off the sky) */
    addCliff(farPlaces, k, x, z, sc, faceFrom(x, z, CENTRE[0], CENTRE[1]) + (rnd() - 0.5) * 0.6, 'far'); }
  CLIFFS.forEach((n, i) => { instance(n, cliffPlaces[i], TINT.cliff); instance(n, farPlaces[i], TINT.far, 'far'); });

  // ---- clear the block-out: world.js's green cylinder cacti and box mesas (each merged into a mesh of its own) ----
  // (only once what replaces them has loaded: if the models failed, the block-out stays)
  { const plantsIn = PLANTS.some(([n]) => got[n]), cliffsIn = CLIFFS.some((n) => got[n]), v = new THREE.Vector3();
    scene.children.forEach((o) => { if (!o.isMesh || o.isInstancedMesh || o === group || !o.visible) return; const mat = o.material; if (!mat || Array.isArray(mat)) return;
      if (plantsIn && mat.color && mat.color.getHex() === 0x4a6a3a) { o.visible = false; info.hidden.cactus++; return; }
      const pos = o.geometry && o.geometry.attributes.position; if (!cliffsIn || !pos || pos.count > 4000) return; o.updateMatrixWorld(true);
      let minR = Infinity, maxY = -Infinity; for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld); minR = Math.min(minR, Math.hypot(v.x, v.z)); maxY = Math.max(maxY, v.y); }
      if (minR > 90 && maxY > 15) { o.visible = false; info.hidden.mesa++; } /* (only the mesas stand that far out and that tall) */ }); }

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
