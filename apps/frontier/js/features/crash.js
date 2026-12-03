// The crashed spacecraft, out in the desert at about (75, -75), and the aliens that guard it. A feature of its own
// (js/features/crash.js): setup(ctx) builds the site and returns { update(dt, t, playing) }. Models: CC0 Quaternius
// (models/space/, see CREDITS.txt). Everything else (the crater, the trench, the debris, the smoke, the lights) is made here.
//   world.crash = { aliens, hit(point, object), site, spaceman, beat, shipC, hullBoxes, keepOut, heightAt(x, z), crater, ... }
//   Shots: the window event 'cc-shot' ({ point, object }) and ctx.world.onShot are both heard (the same shot once).
//   The aliens are hostile: a landed punch sends window 'cc-hurt' { amount: 1, from: { x, z }, by: 'alien' }; on window
//   'cc-down' (the player blacked out) every alien goes back to its patrol.
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';

const SITE = { x: 75, z: -75 }, GROUND = -0.5;
const DIR = (f) => new URL('../../models/space/' + f, import.meta.url).href;
// the scorched scar (js/features/scenery.js) runs from (20, -20) straight at the site and stops 30 m short: the trench here
// starts where it stops, so the two read as one furrow the ship ploughed on its way in
const SCAR_END = (() => { const vx = SITE.x - 20, vz = SITE.z + 20, l = Math.hypot(vx, vz); return { x: 20 + vx / l * (l - 30), z: -20 + vz / l * (l - 30) }; })();
// the ship: nose down and buried, slewed round as it dug in, rolled so one wing stands up; BURIED of its box under the sand
const YAW = 1.85, PITCH = 0.5, ROLL = 0.45, BURIED = 0.42, SHIP_SCALE = 3.0;
// the aliens
const N_ALIENS = 5, ALIEN_H = 2.3, NOTICE = 30, GIVE_UP = 45, REACH = 1.7, PUNCH_EVERY = 1.4, SNARL = 0.6, RUN = 4.2, WALK = 1.1, HP = 3, RESPAWN = 60;
const TOWN = { x: 30, z: -20 }; /* (they never go past x < 30 or z > -20) */
const FRIENDLY = ['Wave', 'Yes', 'No']; /* (clips in the model that are never even made into actions) */

export async function setup(ctx) {
  const { THREE, scene, world, player, camera } = ctx;
  const Q = () => (ctx.quality && ctx.quality()) || {};
  const lowQ = !!(Q().ratio && Q().ratio < 0.9);
  const loader = new GLTFLoader();
  const load = (f) => loader.loadAsync(DIR(f)).catch(() => null);
  const [shipG, largeG, domeG, panelG] = await Promise.all(['striker.glb', 'enemy_large.glb', 'geodesicdome.glb', 'solarpanel_ground.glb'].map(load));

  const site = new THREE.Group(); site.name = 'crashSite'; scene.add(site);
  let seed = 1234; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; /* (the same site every time) */
  const hash = (x, y) => { let h = (x * 374761393 + y * 668265263 + 1013) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
  const vnoise = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, su = u * u * (3 - 2 * u), sv = v * v * (3 - 2 * v), a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1); return a + (b - a) * su + (c - a) * sv + (a - b - c + d) * su * sv; };
  const fbm = (x, y) => vnoise(x, y) * 0.55 + vnoise(x * 2.1 + 7.3, y * 2.1 - 3.1) * 0.3 + vnoise(x * 4.3 - 1.7, y * 4.3 + 9.2) * 0.15; /* (0..1) */
  const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const shade = (obj) => obj.traverse((o) => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; } });

  // ---- soot and dust: a material darkened by height above the sand (world y), in streaks, for the hull and the debris ----
  const SOOT_GLSL = `
    float ccH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
    float ccN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(ccH(i), ccH(i + vec2(1, 0)), f.x), mix(ccH(i + vec2(0, 1)), ccH(i + vec2(1, 1)), f.x), f.y); }`;
  const sootify = (mat, strength) => {
    mat.onBeforeCompile = (sh) => {
      sh.uniforms.ccGround = { value: GROUND }; sh.uniforms.ccSoot = { value: strength };
      sh.vertexShader = 'varying vec3 ccW;\n' + sh.vertexShader.replace('#include <project_vertex>', '#include <project_vertex>\n  ccW = (modelMatrix * vec4(transformed, 1.0)).xyz;');
      sh.fragmentShader = 'varying vec3 ccW;\nuniform float ccGround, ccSoot;\n' + SOOT_GLSL + '\n' + sh.fragmentShader
        .replace('#include <color_fragment>', `#include <color_fragment>
  float ccH0 = ccW.y - ccGround, ccNs = ccN(ccW.xz * 0.8) * 0.6 + ccN(ccW.xz * 3.1 + ccW.y * 0.7) * 0.4;
  float ccStreak = ccN(vec2((ccW.x + ccW.z) * 2.3, ccW.y * 0.25));
  float ccDust = 1.0 - smoothstep(0.0, 1.3 + ccNs * 1.1, ccH0);
  float ccSootK = (1.0 - smoothstep(0.3, 4.2 + ccNs * 2.4 + ccStreak * 3.0, ccH0)) * ccSoot;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.13, 0.115, 0.1), ccSootK * 0.9);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.30, 0.22, 0.155), ccDust * 0.85);
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.29, 0.22), 0.3 * ccSoot * (0.5 + 0.5 * ccNs));
  float ccBurn = smoothstep(0.52, 0.78, ccN(ccW.xz * 0.32 + vec2(ccW.y * 0.45, -ccW.y * 0.2)) * 0.7 + ccN(ccW.xz * 1.9 - ccW.y) * 0.3) * ccSoot;
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.2, 0.17, 0.15), ccBurn * 0.8);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n  roughnessFactor = mix(roughnessFactor, 1.0, max(max(ccDust, ccSootK), ccBurn));')
        .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\n  metalnessFactor *= 1.0 - 0.8 * max(ccDust, ccSootK);');
    };
    mat.customProgramCacheKey = () => 'cc-soot';
    return mat;
  };

  // ---- the ship: nose ploughed in, BURIED of it under the sand, tail and one wing up ----
  // (striker.glb's nose is its +z end; at 2.4 times its size it is about 20 m long, 12 m across the wings and 6 m tall)
  const ship = new THREE.Group(); ship.name = 'ship'; site.add(ship);
  let hullBoxes = [], buriedPts = [], waterPts = [], roof = new Map() /* (the hull's highest point over each half-metre of ground) */, noseTip = new THREE.Vector3(SITE.x, GROUND - 1, SITE.z), buriedFrac = 0;
  if (shipG) {
    const m = shipG.scene; m.scale.setScalar(SHIP_SCALE); ship.add(m); shade(m);
    m.traverse((o) => { if (o.isMesh) o.material = sootify(o.material.clone(), 1); });
    ship.updateMatrixWorld(true);
    const local = new THREE.Box3().setFromObject(m, true); /* (in the ship's own frame, before it is turned) */
    ship.rotation.order = 'YXZ'; ship.rotation.set(PITCH, YAW, ROLL); ship.position.set(SITE.x, 0, SITE.z); ship.updateMatrixWorld(true);
    // how deep: sample the hull's box (a 9 x 6 x 13 grid of points in the ship's frame) and lower the ship until BURIED of them are under
    const samples = []; for (let i = 0; i < 9; i++) for (let j = 0; j < 6; j++) for (let k = 0; k < 13; k++) samples.push(new THREE.Vector3(local.min.x + (i + 0.5) / 9 * (local.max.x - local.min.x), local.min.y + (j + 0.5) / 6 * (local.max.y - local.min.y), local.min.z + (k + 0.5) / 13 * (local.max.z - local.min.z)));
    const ys = samples.map((s) => s.clone().applyMatrix4(ship.matrixWorld).y).sort((a, b) => a - b);
    const want = ys[Math.round(ys.length * BURIED)]; ship.position.y += GROUND - want; ship.updateMatrixWorld(true);
    buriedFrac = samples.filter((s) => s.clone().applyMatrix4(ship.matrixWorld).y < GROUND).length / samples.length;
    noseTip.set((local.min.x + local.max.x) / 2, (local.min.y + local.max.y) / 2, local.max.z).applyMatrix4(ship.matrixWorld);
    // where the hull meets the sand (the water line) and what is under it, from the model's own points
    // (points over the hull's surface, about every 0.4 m, not only its corners: a big flat panel has few)
    const seen = new Map(), cells = new Map(), CELL = 1.25, va = new THREE.Vector3(), vb = new THREE.Vector3(), vc = new THREE.Vector3(); let n = 0;
    const note = (x, y, z) => { const key = Math.round(x / 0.5) * 4096 + Math.round(z / 0.5), r = roof.get(key); if (r === undefined || y > r) roof.set(key, y);
      if (y < GROUND && (n++ & 7) === 0) buriedPts.push(x, z);
      if (y > GROUND + 0.1) { const ck = Math.floor(x / CELL) * 4096 + Math.floor(z / CELL), c = cells.get(ck); if (!c) cells.set(ck, { top: y, body: y < GROUND + 1.9 }); else { c.top = Math.max(c.top, y); c.body = c.body || y < GROUND + 1.9; } }
      if (Math.abs(y - GROUND) < 0.3) { const k2 = Math.round(x / 0.7) * 4096 + Math.round(z / 0.7); if (!seen.has(k2)) { seen.set(k2, 1); waterPts.push(x, z); } } };
    m.traverse((o) => { if (!o.isMesh) return; const p = o.geometry.attributes.position, ix = o.geometry.index, nt = ix ? ix.count / 3 : p.count / 3;
      for (let t = 0; t < nt; t++) { const i0 = ix ? ix.getX(t * 3) : t * 3, i1 = ix ? ix.getX(t * 3 + 1) : t * 3 + 1, i2 = ix ? ix.getX(t * 3 + 2) : t * 3 + 2;
        va.fromBufferAttribute(p, i0).applyMatrix4(o.matrixWorld); vb.fromBufferAttribute(p, i1).applyMatrix4(o.matrixWorld); vc.fromBufferAttribute(p, i2).applyMatrix4(o.matrixWorld);
        const k = Math.min(40, Math.ceil(Math.max(va.distanceTo(vb), vb.distanceTo(vc), vc.distanceTo(va)) / 0.4));
        for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) { const u = i / k, w = j / k, z0 = 1 - u - w; note(va.x * z0 + vb.x * u + vc.x * w, va.y * z0 + vb.y * u + vc.y * w, va.z * z0 + vb.z * u + vc.z * w); } } });
    // collision: the ground the hull stands over, in 1.25 m squares, each as high as the hull above it, joined along x
    // (only where some of the hull is at body height: the raised tail and wing are passable underneath)
    const keys = [...cells.keys()].filter((k) => cells.get(k).body), rows = new Map();
    for (const k of keys) { const ix = Math.round(k / 4096), iz = k - ix * 4096; if (!rows.has(iz)) rows.set(iz, []); rows.get(iz).push(ix); }
    for (const [iz, xs] of rows) { xs.sort((p, q) => p - q); let s0 = xs[0], top = cells.get(s0 * 4096 + iz).top;
      for (let i = 1; i <= xs.length; i++) { if (i < xs.length && xs[i] === xs[i - 1] + 1) { top = Math.max(top, cells.get(xs[i] * 4096 + iz).top); continue; }
        const b = new THREE.Box3(new THREE.Vector3(s0 * CELL, GROUND, iz * CELL), new THREE.Vector3((xs[i - 1] + 1) * CELL, Math.max(top, GROUND + 1), (iz + 1) * CELL)); hullBoxes.push(b); world.solid.push(b);
        if (i < xs.length) { s0 = xs[i]; top = cells.get(s0 * 4096 + iz).top; } } }
  }
  const shipC = ship.position.clone(); if (hullBoxes.length) { const bb = new THREE.Box3(); hullBoxes.forEach((b) => { if (b.max.y > GROUND + 0.5) bb.union(b); }); if (!bb.isEmpty()) bb.getCenter(shipC); }

  // ---- the crater: one displaced piece of ground, the same sand as the desert round it ----
  // The heading (fx, fz) and across it (rx, rz); the dish is an oval round what is buried, longer along the heading.
  const fx = Math.sin(YAW), fz = Math.cos(YAW), rx = Math.cos(YAW), rz = -Math.sin(YAW);
  let K = { x: SITE.x, z: SITE.z }, A = 12, B = 8;
  if (buriedPts.length) { let u0 = Infinity, u1 = -Infinity, v0 = Infinity, v1 = -Infinity;
    for (let i = 0; i < buriedPts.length; i += 2) { const dx = buriedPts[i] - SITE.x, dz = buriedPts[i + 1] - SITE.z, u = dx * fx + dz * fz, w = dx * rx + dz * rz; u0 = Math.min(u0, u); u1 = Math.max(u1, u); v0 = Math.min(v0, w); v1 = Math.max(v1, w); }
    const uc = (u0 + u1) / 2, vc = (v0 + v1) / 2; K = { x: SITE.x + fx * uc + rx * vc, z: SITE.z + fz * uc + rz * vc }; A = (u1 - u0) / 2 + 4.5; B = (v1 - v0) / 2 + 4; }
  const DISH = 1.8, TR = { x: SCAR_END.x, z: SCAR_END.z }; /* (the trench: from the scar's end to the dish) */
  const trX = K.x - TR.x, trZ = K.z - TR.z, trL = Math.hypot(trX, trZ), tdx = trX / trL, tdz = trZ / trL;
  const nearWater = (x, z) => { let best = 1e9; for (let i = 0; i < waterPts.length; i += 2) { const dx = waterPts[i] - x, dz = waterPts[i + 1] - z, d = dx * dx + dz * dz; if (d < best) best = d; } return Math.sqrt(best); };
  // the height above the flat sand and the colour factors at (x, z): { h, fresh, dug, burnt }
  const shape = (x, z) => {
    const dx = x - K.x, dz = z - K.z, u = dx * fx + dz * fz, w = dx * rx + dz * rz, th = Math.atan2(w / B, u / A);
    const e = Math.hypot(u / A, w / B) * (1 + 0.12 * (vnoise(th * 1.6 + 10, 3.3) - 0.5) * 2);
    let h = 0, fresh = 0, dug = 0, burnt = 0;
    // the dish, flat-bottomed and steep-sided, and the rim of thrown earth: highest ahead of the nose, where the earth was shoved
    const dish = -DISH * (1 - sstep(0.5, 1.0, e)) * (0.8 + 0.4 * fbm(x * 0.15, z * 0.15));
    const front = Math.max(0, Math.cos(th)), rimH = (0.8 + 0.8 * front) * (0.65 + 0.7 * fbm(th * 2.2 + 4, 1.7));
    h = dish + rimH * Math.exp(-Math.pow((e - 1.04) / (0.17 + 0.1 * front), 2));
    // clods and spill beyond the rim, thinning out: lumpy, not smooth like a dune
    const out = Math.max(0, e - 1.0), near = sstep(0.8, 1.0, e) * Math.exp(-out * out / 0.3);
    h += (fbm(x * 0.55, z * 0.55) - 0.4) * 0.9 * near + Math.max(0, fbm(x * 1.7 + 5, z * 1.7) - 0.5) * 1.1 * near;
    fresh = Math.max(Math.exp(-Math.pow((e - 1.05) / 0.3, 2)), Math.exp(-out * out / 0.25) * 0.6 * sstep(0.8, 1, e));
    dug = 1 - sstep(0.85, 1.02, e);
    // the trench: from the scar's end into the dish, deepening and widening as it goes, with a ridge of earth each side
    { const px = x - TR.x, pz = z - TR.z, s = (px * tdx + pz * tdz) / trL, d = Math.abs(px * -tdz + pz * tdx);
      if (s > -0.07 && s < 1.1) { const ramp = sstep(-0.02, 0.18, s), fade = 1 - sstep(0.8, 1.05, s) * sstep(0.5, 1.0, 1 - e), wd = 2.3 + 1.4 * s, n = fbm(x * 0.35 + 3, z * 0.35), cl = Math.max(0, fbm(x * 1.5, z * 1.5 + 9) - 0.5);
        const inner = Math.max(0, 1 - (d / wd) * (d / wd)), ridge = Math.exp(-Math.pow((d - wd * 1.35) / (wd * 0.42), 2));
        h += (-0.26 * inner + ((0.35 + 0.65 * s) * (0.7 + 0.6 * n) + cl * 0.8) * ridge) * ramp * fade;
        dug = Math.max(dug, inner * ramp * 0.6 * fade); fresh = Math.max(fresh, ridge * ramp * fade); burnt = Math.max(burnt, Math.pow(inner, 0.6) * sstep(-0.06, -0.02, s) * 0.95 * fade); } }
    // earth banked against the hull where it went in, spilling over its buried edges; and whatever of the hull is under
    // the sand stays under it, however deep the dish is round it
    if (waterPts.length && e < 1.6) { const dw = nearWater(x, z), g = Math.exp(-(dw / 1.7) * (dw / 1.7)), top = 0.35 + 0.75 * fbm(x * 0.7 + 11, z * 0.7);
      h = h * (1 - g) + Math.max(h, top) * g; burnt = Math.max(burnt, Math.exp(-(dw / 8) * (dw / 8)) * (0.85 + 0.3 * fbm(x * 0.4, z * 0.4 + 5))); }
    { let r = -1e9; const cx = Math.round(x / 0.5), cz = Math.round(z / 0.5); for (let a = -1; a <= 1; a++) for (let b2 = -1; b2 <= 1; b2++) { const q = roof.get((cx + a) * 4096 + cz + b2); if (q !== undefined && q > r) r = q; }
      if (r > -1e8 && r < GROUND + 0.05) h = Math.max(h, r - GROUND + 0.2 + 0.2 * fbm(x, z)); }
    burnt = Math.max(burnt, (1 - sstep(0.4, 1.0, e)) * 0.8);
    return { h, fresh, dug, burnt };
  };
  // the patch: a square round the site, STEP m between points, flat and plain at its edge so it meets the desert with no seam
  const PC = { x: SITE.x - 4, z: SITE.z + 4 }, HALF = 31, STEP = lowQ ? 0.75 : 0.5, NG = Math.round(2 * HALF / STEP) + 1;
  const X0 = PC.x - HALF, Z0 = PC.z - HALF, hgt = new Float32Array(NG * NG);
  const crater = (() => {
    const pos = new Float32Array(NG * NG * 3), uv = new Float32Array(NG * NG * 2), col = new Float32Array(NG * NG * 3), idx = [];
    const FRESH = [0.74, 0.56, 0.43], DUG = [0.52, 0.39, 0.3], BURNT = [0.12, 0.1, 0.09];
    for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) {
      const x = X0 + i * STEP, z = Z0 + j * STEP, k = j * NG + i, edge = Math.min(i, j, NG - 1 - i, NG - 1 - j) * STEP, win = sstep(1.5, 7, edge), s = shape(x, z), h = s.h * win;
      hgt[k] = h; pos[k * 3] = x; pos[k * 3 + 1] = GROUND + h; pos[k * 3 + 2] = z; uv[k * 2] = (x + 200) / 4; uv[k * 2 + 1] = (200 - z) / 4; /* (world.js's ground: one picture every 4 m) */
      let c = [1, 1, 1]; const mixc = (t, to) => { t = Math.min(1, Math.max(0, t * win)); c = [c[0] + (to[0] - c[0]) * t, c[1] + (to[1] - c[1]) * t, c[2] + (to[2] - c[2]) * t]; };
      mixc(s.fresh * 0.85, FRESH); mixc(s.dug * 0.85, DUG); mixc(s.burnt * (0.75 + 0.35 * fbm(x * 0.9, z * 0.9)), BURNT);
      col[k * 3] = c[0]; col[k * 3 + 1] = c[1]; col[k * 3 + 2] = c[2];
    }
    for (let j = 0; j < NG - 1; j++) for (let i = 0; i < NG - 1; i++) { const a = j * NG + i, b = a + 1, c = a + NG, d = c + 1; idx.push(a, c, b, b, c, d); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    // the desert's own ground material (world.js), shared textures; cut a hole in the flat ground for the patch to fill
    const ground = scene.children.find((o) => o.isMesh && o.material && o.material.map && o.geometry.attributes.position.count <= 8 && (o.geometry.computeBoundingBox(), o.geometry.boundingBox.max.x - o.geometry.boundingBox.min.x > 300));
    let mat;
    if (ground) { mat = ground.material.clone(); mat.vertexColors = true;
      const H2 = HALF - STEP * 2, sq = (x0, z0, x1, z1) => [new THREE.Vector2(x0, -z0), new THREE.Vector2(x1, -z0), new THREE.Vector2(x1, -z1), new THREE.Vector2(x0, -z1)]; /* (shape space: y is -z) */
      const outer = new THREE.Shape(sq(-200, -200, 200, 200)); outer.holes.push(new THREE.Path(sq(PC.x - H2, PC.z - H2, PC.x + H2, PC.z + H2)));
      const gg = new THREE.ShapeGeometry(outer); gg.rotateX(-Math.PI / 2); gg.translate(0, GROUND, 0); const p = gg.attributes.position, q = gg.attributes.uv;
      for (let i = 0; i < p.count; i++) q.setXY(i, (p.getX(i) + 200) / 4, (200 - p.getZ(i)) / 4);
      ground.geometry.dispose(); ground.geometry = gg; }
    else mat = new THREE.MeshStandardMaterial({ color: 0xa88a60, roughness: 1, vertexColors: true });
    mat.polygonOffset = true; mat.polygonOffsetFactor = -1; mat.polygonOffsetUnits = -1; /* (where it overlaps the flat ground by a step, it is the one drawn) */
    const mesh = new THREE.Mesh(g, mat); mesh.name = 'crater'; mesh.castShadow = true; mesh.receiveShadow = true; mesh.userData.holed = !!ground; site.add(mesh); return mesh;
  })();
  const heightAt = (x, z) => { const gx = (x - X0) / STEP, gz = (z - Z0) / STEP; if (gx < 0 || gz < 0 || gx >= NG - 1 || gz >= NG - 1) return 0;
    const i = Math.floor(gx), j = Math.floor(gz), u = gx - i, v = gz - j, k = j * NG + i; return (hgt[k] * (1 - u) + hgt[k + 1] * u) * (1 - v) + (hgt[k + NG] * (1 - u) + hgt[k + NG + 1] * u) * v; };
  // where the player stands: 1 m pieces of walkable top on the raised earth; a low wall round the deep part of the dish
  // (the player's own ground is the flat desert, so he is kept out of where it falls away rather than left floating over it)
  const inHull = (x, z, pad) => hullBoxes.some((b) => b.max.y > GROUND + 0.5 && x > b.min.x - pad && x < b.max.x + pad && z > b.min.z - pad && z < b.max.z + pad);
  const keepOut = [], raised = [];
  { const C = 1, n = Math.round(2 * HALF / C);
    for (let j = 0; j < n; j++) { let run = null; const flush = () => { if (!run) return; const b = new THREE.Box3(new THREE.Vector3(run.x0, run.deep ? GROUND - 3 : GROUND - 1, run.z), new THREE.Vector3(run.x1, run.deep ? GROUND + 1.6 : GROUND + run.top, run.z + C)); (run.deep ? keepOut : raised).push(b); run = null; };
      for (let i = 0; i < n; i++) { const x = X0 + i * C, z = Z0 + j * C, h = heightAt(x + C / 2, z + C / 2), low = Math.min(h, heightAt(x, z), heightAt(x + C, z), heightAt(x, z + C), heightAt(x + C, z + C)), deep = low < -0.22, up = h > 0.08;
        if ((!deep && !up) || inHull(x + C / 2, z + C / 2, 0)) { flush(); continue; }
        if (run && run.deep === deep && (deep || Math.abs(h - run.top) < 0.07)) { run.x1 = x + C; if (!deep) run.top = (run.top * run.n + h) / (run.n + 1); run.n++; } else { flush(); run = { x0: x, x1: x + C, z, deep, top: h, n: 1 }; } }
      flush(); }
    keepOut.forEach((b) => world.solid.push(b)); raised.forEach((b) => world.walk.push(b)); }

  // ---- debris: bent plates, torn struts, broken chunks, half buried and tilted; a few still glowing teal at the break ----
  const plateMat = sootify(new THREE.MeshStandardMaterial({ color: 0x5c5f60, roughness: 0.75, metalness: 0.2, envMapIntensity: 0.35, flatShading: true, side: THREE.DoubleSide }), 0.8);
  const yellowMat = sootify(new THREE.MeshStandardMaterial({ color: 0xb08626, roughness: 0.7, metalness: 0.2, envMapIntensity: 0.35, flatShading: true, side: THREE.DoubleSide }), 0.8);
  const burntMat = sootify(new THREE.MeshStandardMaterial({ color: 0x2c2926, roughness: 0.85, metalness: 0.4, flatShading: true }), 0.5);
  const glowMat = new THREE.MeshStandardMaterial({ color: 0x113a36, emissive: 0x19e8c4, emissiveIntensity: 1.8, roughness: 0.4 });
  const debris = new THREE.Group(); debris.name = 'debris'; site.add(debris);
  const bend = (g, k) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), z = p.getZ(i); p.setY(i, p.getY(i) + k * x * x + 0.15 * k * z * Math.abs(x)); } g.computeVertexNormals(); return g; };
  const lump = (g, amt) => { const p = g.attributes.position; for (let i = 0; i < p.count; i++) { const f = 1 + (hash(Math.round(p.getX(i) * 100), Math.round(p.getY(i) * 100 + p.getZ(i) * 37)) - 0.5) * amt; p.setXYZ(i, p.getX(i) * f, p.getY(i) * f * 0.8, p.getZ(i) * f); } g.computeVertexNormals(); return g; };
  for (let i = 0, made = 0; made < 26 && i < 200; i++) {
    const ahead = rnd() < 0.55, a = ahead ? Math.atan2(fz, fx) + (rnd() - 0.5) * 2.0 : rnd() * Math.PI * 2, r = (ahead ? 8 : 6) + Math.pow(rnd(), 0.9) * (ahead ? 20 : 16);
    const x = K.x + Math.cos(a) * r, z = K.z + Math.sin(a) * r; if (inHull(x, z, 1) || x < 35 || z > -35) continue;
    const kind = made % 5, s = 0.6 + rnd() * 1.4;
    const geo = kind === 0 || kind === 3 ? bend(new THREE.BoxGeometry(s * 1.8, 0.07, s * 1.2, 6, 1, 4), (rnd() - 0.5) * 0.5) : kind === 1 ? lump(new THREE.IcosahedronGeometry(s * 0.55, 0), 0.6) : kind === 2 ? new THREE.CylinderGeometry(0.07, 0.11, s * 2.6, 6) : lump(new THREE.BoxGeometry(s * 0.9, s * 0.5, s * 0.7, 2, 2, 2), 0.35);
    const mat = made % 9 === 4 ? glowMat : kind === 3 ? yellowMat : kind === 1 || kind === 2 ? burntMat : plateMat, mesh = new THREE.Mesh(geo, mat);
    geo.computeBoundingBox(); const sz = geo.boundingBox.getSize(new THREE.Vector3()), big = Math.max(sz.x, sz.y, sz.z);
    mesh.rotation.set((rnd() - 0.5) * 2.0, rnd() * 6.3, (rnd() < 0.5 ? -1 : 1) * (0.35 + rnd() * 0.7)); /* (tipped up on edge, as if it struck and stuck) */
    mesh.position.set(x, GROUND + heightAt(x, z) - big * (0.12 + rnd() * 0.18), z); mesh.castShadow = mesh.receiveShadow = true; debris.add(mesh); made++;
  }

  // ---- lights: a flicker of warm fire and teal glow where the hull went in ----
  const fire = new THREE.PointLight(0xff9a45, 3, 30, 1.6), teal = new THREE.PointLight(0x28f0cf, 3, 26, 1.8);
  fire.position.set(K.x, GROUND + 1.2, K.z); teal.position.copy(shipC).add(new THREE.Vector3(2, 1.5, 3)); site.add(fire, teal);

  // ---- smoke: sprites, rising, widening, fading. One off the hull, and a tall column that can be seen from town ----
  const puffTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 2, 32, 32, 31);
    g.addColorStop(0, 'rgba(255,255,255,0.9)'); g.addColorStop(0.5, 'rgba(255,255,255,0.4)'); g.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = g; x.fillRect(0, 0, 64, 64);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t; })();
  const puffs = [], mkPuffs = (n, o) => { for (let i = 0; i < n; i++) { const mat = new THREE.SpriteMaterial({ map: puffTex, color: o.color, transparent: true, depthWrite: false, opacity: 0 }), sp = new THREE.Sprite(mat); sp.renderOrder = 2; site.add(sp); puffs.push({ sp, mat, o, age: (i / n) * o.life, drift: rnd() * 6.28, spin: 0.5 + rnd(), sz: 0.8 + rnd() * 0.6 }); } };
  const vent = new THREE.Vector3(K.x, GROUND + 1.5, K.z), col = new THREE.Vector3(K.x + fx * 2, GROUND + 0.5, K.z + fz * 2); /* (from where the hull broke into the ground) */
  mkPuffs(lowQ ? 14 : 24, { color: 0x3d3835, base: vent, rise: 5.5, life: 7, w0: 2.2, w1: 8, op: 0.55, sway: 1.4 });
  mkPuffs(lowQ ? 22 : 36, { color: 0x6b5a4c, low: 0x1c1917, base: col, rise: 42, life: 40, w0: 1.5, w1: 20, op: 1, sway: 5, lean: 12, column: true }); /* the column, ~40 m, to draw the eye from town */

  // ---- things thrown from the ship: a small solar panel and the dome ----
  const domePos = new THREE.Vector3(SITE.x + 20, GROUND, SITE.z + 15.5);
  const obstacles = hullBoxes.filter((b) => b.max.y > GROUND + 0.5).concat(keepOut);
  if (domeG) { const d = domeG.scene; d.scale.setScalar(0.8); d.position.copy(domePos); d.rotation.y = 0.6; site.add(d); shade(d); const b = new THREE.Box3(new THREE.Vector3(domePos.x - 3.2, GROUND, domePos.z - 3.2), new THREE.Vector3(domePos.x + 3.2, GROUND + 4.3, domePos.z + 3.2)); world.solid.push(b); obstacles.push(b); }
  const panelPos = domePos.clone().add(new THREE.Vector3(6, 0, 3));
  if (panelG) { const p = panelG.scene; p.scale.setScalar(1.6); p.position.copy(panelPos); p.rotation.set(0.05, -0.7, 0.07); site.add(p); shade(p); const b = new THREE.Box3(new THREE.Vector3(panelPos.x - 1.2, GROUND, panelPos.z - 1.3), new THREE.Vector3(panelPos.x + 1.2, GROUND + 1.8, panelPos.z + 1.3)); world.solid.push(b); obstacles.push(b); }
  // the spaceman, hurt: sat on the sand against the dome on its town side, slumped, facing the town (about 1.86 m standing)
  const mixers = [], bends = []; /* (bones bent over their clip: { bone, q, base, root, on }) */ let spaceman = null;
  try {
    let src = DIR('spaceman_sit.glb'); const anims = loader.loadAsync(src).catch(() => loader.loadAsync(src = new URL('../../models/anims.glb', import.meta.url).href)); /* (the one clip; all of them if it is missing) */
    const [sp, an] = await Promise.all([loader.loadAsync(new URL('../../models/people/spaceman.glb', import.meta.url).href), anims]);
    const fig = sp.scene, box = new THREE.Box3().setFromObject(fig), s = 1.86 / Math.max(0.01, box.max.y - box.min.y);
    fig.scale.setScalar(s); fig.position.y = -box.min.y * s; fig.traverse((o) => { if (o.isMesh) { o.castShadow = o.receiveShadow = true; o.frustumCulled = false; } });
    const toTown = new THREE.Vector2(-domePos.x, 10 - domePos.z).normalize(), man = new THREE.Group(); man.name = 'spaceman'; man.add(fig);
    man.position.set(domePos.x + toTown.x * 4.15, GROUND, domePos.z + toTown.y * 4.15); man.rotation.y = Math.atan2(toTown.x, toTown.y); site.add(man);
    const clip = THREE.AnimationClip.findByName(an.animations, 'Sitting_Idle_Loop') || THREE.AnimationClip.findByName(an.animations, 'Idle_Talking_Loop'), mx = new THREE.AnimationMixer(fig);
    if (clip) { const act = mx.clipAction(clip); act.play(); act.timeScale = 0.6; } mixers.push(mx);
    if (clip && clip.name === 'Sitting_Idle_Loop') fig.position.y -= 0.42 * 1; /* (the clip sits on a chair: on the sand he is that much lower) */
    const neck = fig.getObjectByName('neck_01') || fig.getObjectByName('Neck') || fig.getObjectByName('spine_03');
    if (neck) bends.push({ bone: neck, q: new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, 0.45)), base: new THREE.Quaternion(), root: man, on: false });
    world.solid.push(new THREE.Box3(new THREE.Vector3(man.position.x - 0.45, GROUND, man.position.z - 0.45), new THREE.Vector3(man.position.x + 0.45, GROUND + 1.1, man.position.z + 0.45)));
    spaceman = { man, fig, clip: clip && clip.name, src: src.replace(/^.*\/models\//, 'models/'), sitting: !!clip && clip.name === 'Sitting_Idle_Loop' };
  } catch (e) { /* no spaceman: the site stands without him */ }

  // ---- the aliens: big, dark, hunched, eyes like coals; they guard the wreck ----
  const aliens = [], played = new Set();
  const skin = (() => { if (!largeG) return null; let src = null; largeG.scene.traverse((o) => { if (o.isMesh && !src) src = o.material; }); if (!src) return null;
    const m = src.clone(); m.roughness = 0.62; m.metalness = 0.05;
    m.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
  { float l = dot(diffuseColor.rgb, vec3(0.299, 0.587, 0.114));
    vec3 deep = vec3(0.018, 0.016, 0.02), bruise = vec3(0.13, 0.075, 0.13), olive = vec3(0.12, 0.13, 0.075);
    vec3 c = mix(deep, mix(bruise, olive, smoothstep(0.35, 0.8, l)), smoothstep(0.05, 0.75, l));
    diffuseColor.rgb = c; }`); };
    m.customProgramCacheKey = () => 'cc-alien-skin'; return m; })();
  const eyeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 0.9, 0.12), toneMapped: false, fog: false }), eyeGeo = new THREE.SphereGeometry(1, 10, 8);
  // where the eyes go: the front of the head, measured once on the model in its rest pose (in the head bone's own frame)
  const eyeSpots = (() => { if (!largeG) return null; const g = largeG.scene; g.updateMatrixWorld(true); let mesh = null; g.traverse((o) => { if (o.isSkinnedMesh && !mesh) mesh = o; }); const head = g.getObjectByName('Head'); if (!mesh || !head) return null;
    const hi = mesh.skeleton.bones.indexOf(head), si = mesh.geometry.attributes.skinIndex, sw = mesh.geometry.attributes.skinWeight, v = new THREE.Vector3(), pts = [];
    for (let i = 0; i < si.count; i++) { let w = 0; for (let c = 0; c < 4; c++) if (si.getComponent(i, c) === hi) w += sw.getComponent(i, c); if (w > 0.7) { mesh.getVertexPosition(i, v); v.applyMatrix4(mesh.matrixWorld); pts.push(v.clone()); } }
    if (pts.length < 20) return null; const bb = new THREE.Box3().setFromPoints(pts), cy = bb.min.y + (bb.max.y - bb.min.y) * 0.5, hw = (bb.max.x - bb.min.x) / 2, cx = (bb.min.x + bb.max.x) / 2;
    return [-1, 1].map((sd) => { const tx = cx + sd * hw * 0.38; let best = null; for (const p of pts) if (Math.abs(p.x - tx) < hw * 0.12 && Math.abs(p.y - cy) < (bb.max.y - bb.min.y) * 0.12 && (!best || p.z > best.z)) best = p; best = best ? best.clone() : new THREE.Vector3(tx, cy, bb.max.z); best.z += 0.01; return { at: head.worldToLocal(best), r: hw * 0.13 }; }); })();
  const hunchQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(0.32, 0, 0)), neckQ = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.22, 0, 0));
  const alienScale = (() => { if (!largeG) return 1; const b = new THREE.Box3().setFromObject(largeG.scene, true); return ALIEN_H / Math.max(0.1, b.max.y - b.min.y); })();
  const spot = { a: 0, r: 0 }, ring = (i) => { spot.a = Math.atan2(fz, fx) + Math.PI * 0.2 + i * (Math.PI * 2 / N_ALIENS); spot.r = 18 + (Math.floor(i) % 3) * 2.5; return spot; }; /* (a place on the round: one object, reused) */
  const freeSpot = (x, z, pad) => { for (const b of obstacles) if (b.max.y > GROUND + 0.5 && x > b.min.x - pad && x < b.max.x + pad && z > b.min.z - pad && z < b.max.z + pad) return false; return true; };
  const mkAlien = (i) => {
    const root = new THREE.Group(), body = SkeletonUtils.clone(largeG.scene); root.name = 'alien' + i; body.scale.setScalar(alienScale); root.add(body); shade(body);
    body.traverse((o) => { if (o.isMesh && skin) o.material = skin; });
    const mixer = new THREE.AnimationMixer(body), act = {};
    for (const c of largeG.animations) if (!FRIENDLY.includes(c.name)) act[c.name] = mixer.clipAction(c); /* (no wave, no yes, no no) */
    const head = body.getObjectByName('Head'), abd = body.getObjectByName('Abdomen'), neck = body.getObjectByName('Neck');
    if (head && eyeSpots) for (const e of eyeSpots) { const ball = new THREE.Mesh(eyeGeo, eyeMat); ball.position.copy(e.at); ball.scale.setScalar(e.r / Math.max(1e-4, head.getWorldScale(new THREE.Vector3()).x) * alienScale); ball.userData.eye = true; ball.castShadow = false; head.add(ball); }
    const { a: ang, r } = ring(i), x = K.x + Math.cos(ang) * r, z = K.z + Math.sin(ang) * r;
    root.position.set(x, GROUND + heightAt(x, z), z); site.add(root);
    const a = { root, body, mixer, act, kind: 'large', i, hp: HP, state: 'patrol', cur: null, t: 0, yaw: rnd() * 6.28, arc: ang, ringR: r, goal: new THREE.Vector3(x, 0, z), wait: 1 + rnd() * 3,
      cool: 0, landed: false, stag: new THREE.Vector2(), side: i % 2 ? 1 : -1, sideT: 0, abd, neck, dead: 0, hurts: 0, punches: 0, hits: 0 };
    if (abd) bends.push({ bone: abd, q: hunchQ, base: new THREE.Quaternion(), root, on: false }); if (neck) bends.push({ bone: neck, q: neckQ, base: new THREE.Quaternion(), root, on: false });
    root.rotation.y = a.yaw; aliens.push(a); mixers.push(mixer); return a;
  };
  const play = (a, name, o) => { const n = a.act[name]; if (!n) return null; o = o || {}; if (a.cur === n && !o.restart) return n; n.reset(); n.setLoop(o.once ? THREE.LoopOnce : THREE.LoopRepeat, Infinity); n.clampWhenFinished = !!o.once; n.timeScale = o.rate || 1; n.enabled = true; n.setEffectiveWeight(1); if (a.cur && a.cur !== n) n.crossFadeFrom(a.cur, o.fade || 0.2, false); n.play(); a.cur = n; played.add(name); return n; };
  if (largeG) for (let i = 0; i < N_ALIENS; i++) { const a = mkAlien(i); play(a, 'Idle'); a.act.Idle && (a.act.Idle.time = rnd()); }

  // ---- shots: three to put one down ----
  const rootOf = (obj) => { for (let o = obj; o; o = o.parent) { const a = aliens.find((x) => x.root === o); if (a) return a; } return null; };
  let lastShot = null;
  const hit = (point, object, info) => {
    if (info && info === lastShot) return true; lastShot = info || null; /* (the weapon tells both ways: count the shot once) */
    let a = object ? rootOf(object) : null;
    if (!a && point) { let best = 1.6; for (const x of aliens) { if (x.state === 'dead' || x.state === 'gone') continue; const d = Math.hypot(point.x - x.root.position.x, point.y - (x.root.position.y + 1.2), point.z - x.root.position.z); if (d < best) { best = d; a = x; } } }
    if (!a || a.state === 'dead' || a.state === 'gone') return false;
    a.hp--; a.hits++;
    const dx = a.root.position.x - pp.x, dz = a.root.position.z - pp.z, dl = Math.hypot(dx, dz) || 1; a.stag.set(dx / dl, dz / dl); /* (staggered away from the shooter) */
    if (a.hp > 0) { a.state = 'hurt'; a.t = 0; a.hurts++; play(a, 'HitReact', { once: true, restart: true, fade: 0.08 }); }
    else { a.state = 'dead'; a.t = 0; a.dead = 0; play(a, 'Death', { once: true, restart: true, fade: 0.1 }); }
    return true;
  };
  addEventListener('cc-shot', (e) => { const d = e.detail || {}; hit(d.point, d.object, d); });
  const prev = world.onShot; world.onShot = function (s) { if (prev) try { prev.apply(this, arguments); } catch (e) {} if (s) hit(s.point || s, s.object, s); };
  // the player blacked out: they all lose interest and go back to their rounds (and leave him be for a few seconds)
  let calm = 0, clock = 0; const tune = { respawn: RESPAWN }; /* (a check may shorten the wait to see it happen) */
  addEventListener('cc-down', () => { calm = 5; for (const a of aliens) if (a.state !== 'dead' && a.state !== 'gone') toPatrol(a); });
  // the arrival: the first time the player comes within 40 m, the teal glow flares and every alien stops and turns to him
  const beat = { on: false, done: false, t: 0 };

  // ---- each frame (nothing is made here) ----
  const pp = player.position, frustum = new THREE.Frustum(), pm = new THREE.Matrix4(), probe = new THREE.Vector3();
  const turnTo = (a, want, dt, rate) => { let d = want - a.yaw; d = Math.atan2(Math.sin(d), Math.cos(d)); a.yaw += d * Math.min(1, dt * rate); a.root.rotation.y = a.yaw; return Math.abs(d); };
  const blocked = (x, z, pad) => !freeSpot(x, z, pad), TURNS = [0.5, 1.0, 1.5, 2.1, 2.7]; /* (how far round to look for a way past) */
  const inTown = (x, z) => x < TOWN.x + 2 || z > TOWN.z - 2;
  function toPatrol(a) { a.state = 'patrol'; a.t = 0; a.wait = 0.5 + rnd(); play(a, 'Idle'); }
  // steer: towards (tx, tz) at speed, round the hull rather than through it; then never inside a box, never towards the town
  function move(a, tx, tz, speed, dt) {
    const P = a.root.position; let dx = tx - P.x, dz = tz - P.z; const dl = Math.hypot(dx, dz); if (dl < 1e-3) return 0; dx /= dl; dz /= dl;
    let ox = dx, oz = dz; const look = Math.min(2.2, dl);
    if (blocked(P.x + dx * look, P.z + dz * look, 0.6)) { a.sideT -= dt; let found = false;
      for (const step of TURNS) for (let q = 0; q < 2; q++) { const sd = q ? -a.side : a.side, c = Math.cos(step * sd), s = Math.sin(step * sd), nx = dx * c - dz * s, nz = dx * s + dz * c;
        if (!found && !blocked(P.x + nx * look, P.z + nz * look, 0.6)) { ox = nx; oz = nz; found = true; if (sd !== a.side && a.sideT <= 0) { a.side = sd; a.sideT = 1.5; } } } }
    // keep apart from the others
    for (const b of aliens) { if (b === a || b.state === 'dead' || b.state === 'gone') continue; const sx = P.x - b.root.position.x, sz = P.z - b.root.position.z, sd = Math.hypot(sx, sz); if (sd < 1.6 && sd > 1e-3) { ox += sx / sd * (1.6 - sd) * 0.9; oz += sz / sd * (1.6 - sd) * 0.9; } }
    const ol = Math.hypot(ox, oz) || 1; turnTo(a, Math.atan2(ox, oz), dt, 7);
    const step = Math.min(dl, speed * dt); P.x += ox / ol * step; P.z += oz / ol * step; settle(a); return dl;
  }
  function settle(a) { const P = a.root.position, R = 0.45;
    for (const b of obstacles) { if (b.max.y < GROUND + 0.5) continue; if (P.x > b.min.x - R && P.x < b.max.x + R && P.z > b.min.z - R && P.z < b.max.z + R) {
      const o = [P.x - (b.min.x - R), (b.max.x + R) - P.x, P.z - (b.min.z - R), (b.max.z + R) - P.z], m = Math.min(o[0], o[1], o[2], o[3]);
      if (m === o[0]) P.x = b.min.x - R; else if (m === o[1]) P.x = b.max.x + R; else if (m === o[2]) P.z = b.min.z - R; else P.z = b.max.z + R; } }
    P.x = Math.max(TOWN.x + 1, P.x); P.z = Math.min(TOWN.z - 1, P.z); P.y = GROUND + heightAt(P.x, P.z); }
  function updateAlien(a, dt) {
    a.t += dt; a.cool -= dt; const P = a.root.position, dx = pp.x - P.x, dz = pp.z - P.z, dist = Math.hypot(dx, dz), face = Math.atan2(dx, dz);
    const playerOk = calm <= 0 && !inTown(pp.x, pp.z) && !!player.state;
    switch (a.state) {
      case 'gone': { if ((a.dead += dt) < tune.respawn) return; /* back, somewhere he cannot see: behind the camera, or far off */
        camera.updateMatrixWorld(); pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse); frustum.setFromProjectionMatrix(pm);
        for (let k = 0; k < 8; k++) { const { a: ang, r } = ring(a.i + k * 0.37), x = K.x + Math.cos(ang) * r, z = K.z + Math.sin(ang) * r; probe.set(x, GROUND + 1.2 + heightAt(x, z), z);
          if (freeSpot(x, z, 0.6) && (!frustum.containsPoint(probe) || Math.hypot(pp.x - x, pp.z - z) > 70) && Math.hypot(pp.x - x, pp.z - z) > 12) {
            a.hp = HP; a.root.visible = true; a.root.rotation.z = 0; P.set(x, GROUND + heightAt(x, z), z); a.mixer.stopAllAction(); a.cur = null; toPatrol(a); a.respawns = (a.respawns || 0) + 1; return; } }
        a.dead = tune.respawn - 1; return; } /* (none out of sight: try again in a second) */
      case 'dead': { a.dead += dt; if (a.t > 1.6) { P.y -= dt * 0.9; if (a.t > 3.8) { a.root.visible = false; a.state = 'gone'; } } return; }
      case 'hurt': { if (a.t < 0.3) { P.x += a.stag.x * (0.5 / 0.3) * dt; P.z += a.stag.y * (0.5 / 0.3) * dt; settle(a); }
        if (a.t > 0.75) { if (playerOk && dist < GIVE_UP) { a.state = 'chase'; a.t = 0; play(a, 'Run'); } else toPatrol(a); } return; }
      case 'snarl': { turnTo(a, face, dt, 8); if (a.t >= SNARL) { a.state = 'chase'; a.t = 0; play(a, 'Run', { fade: 0.15 }); } return; }
      case 'attack': { turnTo(a, face, dt, 8);
        if (!a.landed && a.t >= 0.38) { a.landed = true; if (dist <= REACH + 0.3 && playerOk) { a.punches++; window.dispatchEvent(new CustomEvent('cc-hurt', { detail: { amount: 1, from: { x: P.x, z: P.z }, by: 'alien' } })); } }
        if (a.t >= 0.8) { a.state = 'chase'; a.t = 0; play(a, dist <= REACH ? 'Idle' : 'Run'); } return; }
      case 'chase': {
        if (!playerOk || dist > GIVE_UP) { toPatrol(a); return; }
        if (dist <= REACH) { turnTo(a, face, dt, 8); if (a.cool <= 0) { a.state = 'attack'; a.t = 0; a.landed = false; a.cool = PUNCH_EVERY; play(a, 'Punch', { once: true, restart: true, fade: 0.1 }); } else play(a, 'Idle'); return; }
        play(a, 'Run'); const spread = dist > 4 ? (a.i - (N_ALIENS - 1) / 2) * 1.1 : 0; /* (fanned out a little, closing in) */
        move(a, pp.x - dz / dist * spread, pp.z + dx / dist * spread, dist < REACH + 0.6 ? 1.5 : RUN, dt); return; }
      case 'alert': { turnTo(a, face, dt, 5); play(a, 'Idle'); if (playerOk && dist < NOTICE) { a.state = 'snarl'; a.t = 0; play(a, 'Duck', { once: true, restart: true, fade: 0.1 }); } else if (!beat.on) toPatrol(a); return; }
      default: { // patrol: walk the round about the wreck, stop and look, walk on
        if (playerOk && dist < NOTICE) { a.state = 'snarl'; a.t = 0; play(a, 'Duck', { once: true, restart: true, fade: 0.1 }); return; }
        if (a.wait > 0) { a.wait -= dt; play(a, 'Idle'); if (a.wait <= 0) { a.arc += (rnd() < 0.5 ? -1 : 1) * (0.25 + rnd() * 0.4); const r = a.ringR + (rnd() - 0.5) * 4; a.goal.set(K.x + Math.cos(a.arc) * r, 0, K.z + Math.sin(a.arc) * r); } return; }
        play(a, 'Walk', { rate: 0.9 }); const left = move(a, a.goal.x, a.goal.z, WALK, dt); if (left < 0.6 || a.t > 25) { a.wait = 1.5 + rnd() * 3; a.t = 0; } }
    }
  }

  world.crash = { aliens, hit, site, spaceman, beat, shipC, hullBoxes, keepOut, raised, heightAt, crater, debris, ship, noseTip, buriedFrac, K, played, obstacles, town: TOWN, ground: GROUND, tune, RESPAWN, NOTICE, GIVE_UP, REACH, PUNCH_EVERY, get calm() { return calm; }, get clock() { return clock; } };

  let flick = 0;
  return {
    update(dt, t, playing) {
      dt = Math.min(dt, 0.1); const far = Math.hypot(pp.x - SITE.x, pp.z - SITE.z) > 190; /* (a long way off the site is drawn but hardly worked) */
      clock += dt; if (calm > 0) calm -= dt;
      // smoke
      for (const p of puffs) { p.age += dt; const o = p.o, u = p.age / o.life; if (u >= 1) { p.age = 0; p.drift = rnd() * 6.28; } const k = Math.min(1, p.age / o.life);
        p.sp.position.set(o.base.x + Math.cos(p.drift) * o.sway * k + (o.lean ? k * k * o.lean : k * 1.5), o.base.y + k * o.rise, o.base.z + Math.sin(p.drift) * o.sway * k);
        const w = (o.w0 + (o.w1 - o.w0) * k) * p.sz; p.sp.scale.set(w, w, 1); p.mat.rotation += dt * 0.1 * p.spin; p.mat.opacity = o.column ? o.op * Math.min(1, k * 10) * Math.pow(1 - k, 1.3) : o.op * Math.sin(Math.PI * Math.pow(k, 0.6)) * (1 - 0.3 * k);
        if (o.low) { const low = k < 0.15; if (p.low !== low) { p.low = low; p.mat.color.setHex(low ? o.low : o.color); } } }
      // the arrival beat
      if (!beat.done && !beat.on && Math.hypot(pp.x - shipC.x, pp.z - shipC.z) < 40) { beat.on = true; beat.t = 0;
        for (const a of aliens) if (a.state === 'patrol') { a.state = 'alert'; a.t = 0; play(a, 'Idle'); } }
      let flare = 0;
      if (beat.on) { const b = (beat.t += dt); flare = b < 1.5 ? b / 1.5 : Math.max(0, 1 - (b - 1.5) / 2.5); if (b > 7.5) { beat.on = false; beat.done = true; } }
      // light flicker
      flick += dt; const f = 0.7 + 0.3 * Math.sin(t * 17) * Math.sin(t * 5.3 + 1) + (Math.random() - 0.5) * 0.25; fire.intensity = 6 * Math.max(0.3, f);
      const tl = 7 * (0.75 + 0.25 * Math.sin(t * 3.1 + Math.sin(t * 9) * 1.2)); teal.intensity = tl + (20 - tl) * flare;
      glowMat.emissiveIntensity = 1.4 + 0.5 * Math.sin(t * 2.4);
      for (const a of aliens) { if (far && a.state !== 'dead' && a.state !== 'gone') continue; updateAlien(a, dt); }
      // hunched: the spine bent forward over what the clip does, the head brought back up to look ahead. (The mixer writes a
      // bone only when its value changes, so the bend is taken off before it runs and put back after: it never adds up.)
      for (const b of bends) if (b.on) b.bone.quaternion.copy(b.base);
      for (const m of mixers) m.update(far ? 0 : dt);
      for (const b of bends) { b.on = b.root.visible; if (b.on) { b.base.copy(b.bone.quaternion); b.bone.quaternion.multiply(b.q); } }
    },
  };
}
