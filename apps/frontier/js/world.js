// Copper Creek: the start area as a block-out (the asset-pipeline skill: block out first, build the game round it,
// dress it from libraries later). The Brass Lantern saloon and the street outside it, laid out as plain shapes, but lit
// and surfaced as the finished game will be, so the spaces can be walked and judged now.
//   Inside: a tall main hall open to the roof beams; the bar along the left wall with its back bar, mirror and bottles;
//   card tables; a piano; a chandelier and wall lanterns; stairs up the right wall to a balcony along the back and a
//   gallery above the bar, with the doors of the rooms upstairs (more than one way round, and a view down on the hall).
//   Outside: swinging half-doors to a boardwalk porch under a false front with the saloon's sign; the dusty street, the
//   buildings across it, hitching rails, a trough, a wagon; mesas in the haze.
// Units are metres; +z runs out of the saloon's front door to the street; the saloon's floor is at y = 0.
//   const w = buildWorld(scene, renderer, q)   w.solid (boxes the player cannot pass), w.walk (boxes walked on),
//   w.update(dt, t, player), w.spawn, w.sun, w.setShadows(size)
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Sky } from 'three/addons/objects/Sky.js';
import * as TX from './textures.js?v=0.2.1';

export function buildWorld(scene, renderer, q) {
  const solid = [], walk = [], byMat = new Map(), M = {};
  // ---- materials ----
  const std = (tex, o) => new THREE.MeshStandardMaterial(Object.assign({ map: tex.map, normalMap: tex.normalMap, roughnessMap: tex.roughnessMap, roughness: 1, metalness: 0 }, o || {}));
  M.floor = std(TX.planks({ rows: 20, seed: 3, dark: 0x2e1c10, light: 0x7a4e2c }), { normalScale: new THREE.Vector2(0.8, 0.8) });
  M.bar = std(TX.planks({ rows: 12, seed: 5, dark: 0x1e100a, light: 0x5a2e18, rough: 0.32, wear: 0.4 }));
  M.wainscot = std(TX.planks({ rows: 12, seed: 6, dark: 0x24160c, light: 0x5c3a20, rough: 0.5 }));
  M.wallpaper = std(TX.wallpaper({ seed: 4 }));
  M.boards = std(TX.paint({ colour: 0xb39a72, seed: 11 }));
  M.boardsRed = std(TX.paint({ colour: 0x8e4a34, seed: 12 }));
  M.boardsGrey = std(TX.paint({ colour: 0x8c8a80, seed: 13 }));
  M.raw = std(TX.planks({ rows: 14, seed: 8, dark: 0x3a2a1c, light: 0x7d6448, rough: 0.85 }));
  M.ground = std(TX.ground({ seed: 7 }));
  M.felt = new THREE.MeshStandardMaterial({ color: 0x1f4a2a, roughness: 0.95 });
  M.brass = new THREE.MeshStandardMaterial({ color: 0xc89a4a, metalness: 1, roughness: 0.28 });
  M.iron = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, metalness: 0.8, roughness: 0.5 });
  M.mirror = new THREE.MeshStandardMaterial({ color: 0xb8b0a0, metalness: 1, roughness: 0.04 });
  M.glass = new THREE.MeshPhysicalMaterial({ color: 0xd8e4dc, roughness: 0.12, metalness: 0, transparent: true, opacity: 0.22, depthWrite: false });
  M.door = std(TX.planks({ rows: 12, seed: 21, dark: 0x2a1408, light: 0x4a2812, rough: 0.55 }));
  M.rock = std(TX.ground({ seed: 31, a: 0x8a4a2c, b: 0xc07a4a }));
  M.cactus = new THREE.MeshStandardMaterial({ color: 0x4a6a3a, roughness: 0.8 });
  M.ivory = new THREE.MeshStandardMaterial({ color: 0xeee6d2, roughness: 0.4 });
  M.black = new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4 });

  // ---- boxes: kept as data, merged into one mesh per material (few draw calls, all on the graphics chip) ----
  // b(x, y, z, w, h, d, material, o): centred on x and z, standing on y; o.solid (default true), o.walk, o.tex (metres a
  // picture covers), o.cast
  const geos = (m) => { if (!byMat.has(m)) byMat.set(m, []); return byMat.get(m); };
  function b(x, y, z, w, h, d, m, o) {
    o = o || {}; const g = new THREE.BoxGeometry(w, h, d), uv = g.attributes.uv, T = o.tex || 2, off = (x * 0.37 + z * 0.61) % 1;
    const sides = [[d, h], [d, h], [w, d], [w, d], [w, h], [w, h]]; /* (+x, -x, +y, -y, +z, -z: each face's picture sized in metres) */
    for (let f = 0; f < 6; f++) for (let k = 0; k < 4; k++) { const i = f * 4 + k; uv.setXY(i, uv.getX(i) * sides[f][0] / T + off, uv.getY(i) * sides[f][1] / T); }
    g.translate(x, y + h / 2, z); geos(m).push(g);
    const box = new THREE.Box3(new THREE.Vector3(x - w / 2, y, z - d / 2), new THREE.Vector3(x + w / 2, y + h, z + d / 2));
    if (o.solid !== false) solid.push(box); if (o.walk) walk.push(box); return box;
  }
  const cyl = (x, y, z, r, h, m, o) => { o = o || {}; const g = new THREE.CylinderGeometry(o.r2 != null ? o.r2 : r, r, h, o.seg || 20); g.translate(x, y + h / 2, z); geos(m).push(g); if (o.solid) solid.push(new THREE.Box3(new THREE.Vector3(x - r, y, z - r), new THREE.Vector3(x + r, y + h, z + r))); if (o.walk) walk.push(new THREE.Box3(new THREE.Vector3(x - r, y, z - r), new THREE.Vector3(x + r, y + h, z + r))); };
  // a wall along x (at z) or along z (at x), from a0 to a1, y0 to y1, thick t, with rectangular holes [a0, a1, y0, y1]
  function wall(axis, at, a0, a1, y0, y1, t, m, holes, o) {
    const as = [a0, a1], ys = [y0, y1]; (holes || []).forEach((h) => { as.push(h[0], h[1]); ys.push(h[2], h[3]); });
    const A = [...new Set(as)].sort((p, q2) => p - q2), Y = [...new Set(ys)].sort((p, q2) => p - q2);
    for (let i = 0; i + 1 < A.length; i++) for (let j = 0; j + 1 < Y.length; j++) { const ca = (A[i] + A[i + 1]) / 2, cy = (Y[j] + Y[j + 1]) / 2;
      if (ca < a0 || ca > a1 || (holes || []).some((h) => ca > h[0] && ca < h[1] && cy > h[2] && cy < h[3])) continue;
      if (axis === 'x') b(ca, Y[j], at, A[i + 1] - A[i], Y[j + 1] - Y[j], t, m, o); else b(at, Y[j], ca, t, Y[j + 1] - Y[j], A[i + 1] - A[i], m, o); }
  }

  // ---- the saloon: 16 m wide (x -8..8), 14 m deep (z -7..7), the hall open to 8.8 m ----
  const X0 = -8, X1 = 8, Z0 = -7, Z1 = 7, UP = 4.4, TOP = 8.8, T = 0.25;
  b(0, -0.25, 0, 16, 0.25, 14, M.floor, { walk: true, tex: 3 }); /* (the floor) */
  const frontHoles = [[-1, 1, 0, 2.6], [-6, -3.2, 1, 2.7], [3.2, 6, 1, 2.7], [-6, -3.2, 5.4, 7.2], [-1.2, 1.2, 5.4, 7.4], [3.2, 6, 5.4, 7.2]];
  const sideHoles = (s) => [[-5.5, -3.5, 1, 2.7], [0, 2, 1, 2.7], [-5, -3, 5.4, 7.2], [1, 3, 5.4, 7.2]].map((h) => (s < 0 ? h : h));
  wall('x', Z1 - T / 2, X0, X1, 0, 11.5, T, M.boards, frontHoles, { tex: 3 }); /* (the front, carried up as the false front) */
  wall('x', Z0 + T / 2, X0, X1, 0, TOP + 0.6, T, M.boards, [], { tex: 3 });
  wall('z', X0 + T / 2, Z0, Z1, 0, TOP + 0.6, T, M.boards, sideHoles(-1), { tex: 3 });
  wall('z', X1 - T / 2, Z0, Z1, 0, TOP + 0.6, T, M.boards, sideHoles(1), { tex: 3 });
  // inside: wallpaper above dark panelling, on every wall, with the same holes
  const IN = 0.04, L = (axis, at, a0, a1, holes) => { wall(axis, at, a0, a1, 0, 1.2, IN, M.wainscot, (holes || []).map((h) => [h[0], h[1], Math.max(0, h[2]), Math.min(1.2, h[3])]).filter((h) => h[3] > h[2]), { tex: 2 }); wall(axis, at, a0, a1, 1.2, TOP, IN, M.wallpaper, (holes || []).map((h) => [h[0], h[1], Math.max(1.2, h[2]), h[3]]).filter((h) => h[3] > h[2]), { tex: 1.6 }); }; /* (solid, so nothing passes into the wallpaper) */
  L('x', Z1 - T - IN / 2, X0 + T, X1 - T, frontHoles); L('x', Z0 + T + IN / 2, X0 + T, X1 - T, []); L('z', X0 + T + IN / 2, Z0 + T, Z1 - T, sideHoles(-1)); L('z', X1 - T - IN / 2, Z0 + T, Z1 - T, sideHoles(1));
  // glass in every window
  const pane = (axis, at, a0, a1, y0, y1) => { const g = axis === 'x' ? new THREE.PlaneGeometry(a1 - a0, y1 - y0) : new THREE.PlaneGeometry(a1 - a0, y1 - y0).rotateY(Math.PI / 2); g.translate(axis === 'x' ? (a0 + a1) / 2 : at, (y0 + y1) / 2, axis === 'x' ? at : (a0 + a1) / 2); geos(M.glass).push(g); };
  frontHoles.slice(1).forEach((h) => pane('x', Z1 - T / 2, h[0], h[1], h[2], h[3])); sideHoles(-1).forEach((h) => pane('z', X0 + T / 2, h[0], h[1], h[2], h[3])); sideHoles(1).forEach((h) => pane('z', X1 - T / 2, h[0], h[1], h[2], h[3]));
  // ceiling and beams
  b(0, TOP, 0, 16, 0.2, 14, M.raw, { tex: 3 }); for (let x = -6; x <= 6; x += 3) b(x, TOP - 0.35, 0, 0.3, 0.35, 14, M.bar, { solid: false });
  // the balcony along the back (z -7..-3.6) and the gallery over the bar (x -8..-5.4), at the upper floor
  b(0, UP - 0.25, -5.3, 16, 0.25, 3.4, M.floor, { walk: true, tex: 3 }); b(-6.7, UP - 0.25, 1.7, 2.6, 0.25, 10.6, M.floor, { walk: true, tex: 3 });
  for (let x = -5.4; x <= 5.2; x += 1.325) b(x, UP - 0.25 - 0.3, -3.6, 0.22, 0.3, 0.22, M.bar, { solid: false }); /* (the balcony's joists showing) */
  const rail = (x0, z0, x1, z1) => { const len = Math.hypot(x1 - x0, z1 - z0), n = Math.max(2, Math.round(len / 0.9)); for (let i = 0; i <= n; i++) { const t = i / n; b(x0 + (x1 - x0) * t, UP, z0 + (z1 - z0) * t, 0.09, 1.0, 0.09, M.bar, { solid: false }); }
    const g = new THREE.BoxGeometry(Math.abs(x1 - x0) + 0.12, 0.08, Math.abs(z1 - z0) + 0.12); g.translate((x0 + x1) / 2, UP + 1.0, (z0 + z1) / 2); geos(M.bar).push(g);
    solid.push(new THREE.Box3(new THREE.Vector3(Math.min(x0, x1) - 0.06, UP, Math.min(z0, z1) - 0.06), new THREE.Vector3(Math.max(x0, x1) + 0.06, UP + 1.05, Math.max(z0, z1) + 0.06))); };
  rail(-5.4, -3.6, 5.4, -3.6); rail(-5.4, -3.6, -5.4, 7 - T);
  for (const x of [-5.4, 5.4]) b(x, 0, -3.6, 0.28, UP - 0.25, 0.28, M.bar); b(-5.4, 0, 2, 0.28, UP - 0.25, 0.28, M.bar); /* (posts holding them up) */
  // the stairs up the right wall: twelve steps from z 2.6 up to the balcony's edge
  const N = 12, SX = 6.6, SW = 2.2, run = (2.6 - -3.6) / N, rise = UP / N;
  for (let i = 0; i < N; i++) b(SX, 0, 2.6 - run * (i + 0.5), SW, rise * (i + 1), run, M.floor, { walk: true, tex: 2 });
  b(SX - SW / 2 - 0.05, 0, -0.5, 0.1, 1, 6.2, M.bar, { solid: false });
  // doors of the rooms upstairs
  for (const x of [-3.5, 0, 3.5]) b(x, UP, Z0 + T + 0.05, 1.1, 2.3, 0.08, M.door, { solid: false });
  for (const z of [-1, 3]) b(X0 + T + 0.05, UP, z, 0.08, 2.3, 1.1, M.door, { solid: false });

  // ---- the bar ----
  b(-6.6, 0, 1, 1.1, 1.08, 7, M.bar, { tex: 1.5 }); b(-6.55, 1.08, 1, 1.3, 0.07, 7.3, M.bar, { tex: 1.5 });
  { const g = new THREE.CylinderGeometry(0.035, 0.035, 7, 12).rotateX(Math.PI / 2); g.translate(-5.95, 0.22, 1); geos(M.brass).push(g); }
  b(-7.55, 0, 1, 0.45, 0.9, 7, M.bar); /* (the back bar's cupboards) */
  for (let k = 0; k < 3; k++) b(-7.6, 1.5 + k * 0.45, 1, 0.35, 0.04, 6.4, M.bar, { solid: false });
  b(-7.72, 1.3, 1, 0.04, 1.6, 2.8, M.mirror, { solid: false }); b(-7.7, 1.25, 1, 0.08, 1.7, 3.0, M.bar, { solid: false });
  b(-7.6, 0.9, 1, 0.5, 2.3, 0.12, M.bar, { solid: false });
  // bottles on the shelves, one mesh drawn many times
  { const bg = new THREE.CylinderGeometry(0.035, 0.04, 0.28, 10); bg.translate(0, 0.14, 0); const neck = new THREE.CylinderGeometry(0.012, 0.03, 0.1, 8); neck.translate(0, 0.33, 0);
    const bottle = mergeGeometries([bg, neck]), cols = [0x6a3a10, 0x2e4a22, 0xb8c0b0, 0x8a2a10, 0x3a2a14], n = 60, mat = new THREE.MeshPhysicalMaterial({ roughness: 0.08, metalness: 0, transparent: true, opacity: 0.8, clearcoat: 1 });
    const im = new THREE.InstancedMesh(bottle, mat, n), m4 = new THREE.Matrix4(), c = new THREE.Color(); let i = 0;
    for (let k = 0; k < 3; k++) for (let j = 0; j < 20; j++) { if (Math.abs(j - 10) < 3 && k < 2) continue; if (i >= n) break; m4.makeTranslation(-7.6 + Math.sin(j * 7.1) * 0.07, 1.54 + k * 0.45, -2 + j * 0.31); im.setMatrixAt(i, m4); im.setColorAt(i, c.setHex(cols[(j * 3 + k) % 5])); i++; }
    im.count = i; im.castShadow = true; scene.add(im); }
  // stools at the bar
  for (let z = -1.8; z <= 3.8; z += 1.1) { cyl(-5.6, 0, z, 0.05, 0.75, M.iron); cyl(-5.6, 0.75, z, 0.2, 0.06, M.bar); }
  // ---- tables and chairs ----
  const table = (x, z, felt) => { cyl(x, 0, z, 0.08, 0.76, M.bar, { solid: true }); cyl(x, 0.76, z, 0.62, 0.05, felt ? M.felt : M.bar, { seg: 28 }); cyl(x, 0, z, 0.32, 0.05, M.bar);
    solid.push(new THREE.Box3(new THREE.Vector3(x - 0.55, 0, z - 0.55), new THREE.Vector3(x + 0.55, 0.8, z + 0.55)));
    for (let a = 0; a < 4; a++) { const ang = a * Math.PI / 2 + 0.4 + x * 0.3, cx = x + Math.cos(ang) * 0.95, cz = z + Math.sin(ang) * 0.95; chair(cx, cz, ang); } };
  const chair = (x, z, ang) => { const g = []; const add = (gx, gy, gz, w, h, d) => { const q2 = new THREE.BoxGeometry(w, h, d); q2.translate(gx, gy + h / 2, gz); g.push(q2); };
    add(0, 0.45, 0, 0.42, 0.05, 0.42); for (const sx of [-0.18, 0.18]) for (const sz of [-0.18, 0.18]) add(sx, 0, sz, 0.04, 0.45, 0.04); add(0.19, 0.5, 0, 0.04, 0.5, 0.4);
    const m = mergeGeometries(g); m.rotateY(-ang); m.translate(x, 0, z); geos(M.bar).push(m); solid.push(new THREE.Box3(new THREE.Vector3(x - 0.24, 0, z - 0.24), new THREE.Vector3(x + 0.24, 0.5, z + 0.24))); };
  table(-2.5, 0.5, true); table(1, -1, false); table(2.8, 2.6, false); table(-1.5, 4, false); table(-2.8, -2.4, false);
  // the piano in the front right corner
  b(6.8, 0, 5.6, 1.4, 1.35, 0.7, M.bar); b(6.8, 0.75, 5.15, 1.4, 0.05, 0.25, M.ivory, { solid: false }); for (let k = 0; k < 14; k++) b(6.15 + k * 0.1, 0.8, 5.12, 0.03, 0.025, 0.14, M.black, { solid: false });
  // the stove at the back
  cyl(4.5, 0, -6, 0.42, 1.0, M.iron, { solid: true }); cyl(4.5, 1.0, -6, 0.09, TOP - 1.0, M.iron);

  // ---- lamps: flames that glow (for the bloom), and the lights they cast ----
  const lights = [], flameMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.62, 0.25).multiplyScalar(6), toneMapped: true });
  const flame = (x, y, z, s) => { const m = new THREE.Mesh(new THREE.SphereGeometry(0.05 * (s || 1), 10, 8), flameMat); m.position.set(x, y, z); m.scale.y = 1.6; scene.add(m);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.09 * (s || 1), 0.11 * (s || 1), 0.26 * (s || 1), 12, 1, true), M.glass); glass.position.set(x, y + 0.02, z); scene.add(glass); };
  const lamp = (x, y, z, I, dist, shadow) => { flame(x, y, z); const l = new THREE.PointLight(0xffa458, I, dist, 2); l.position.set(x, y, z); l.castShadow = !!shadow; l.shadow.bias = -0.002; l.shadow.normalBias = 0.03; l.shadow.mapSize.set(512, 512); l.userData.base = I; l.userData.ph = Math.random() * 10; scene.add(l); lights.push(l); return l; };
  // the chandelier: an iron ring of six flames, over the middle of the hall
  { const ring = new THREE.Mesh(new THREE.TorusGeometry(0.9, 0.035, 8, 40), M.iron); ring.rotation.x = Math.PI / 2; ring.position.set(0, 5.6, 0.5); scene.add(ring); cyl(0, 5.6, 0.5, 0.02, TOP - 5.6, M.iron);
    for (let a = 0; a < 6; a++) flame(Math.cos(a * 1.047) * 0.9, 5.72, 0.5 + Math.sin(a * 1.047) * 0.9, 0.9); lamp(0, 5.5, 0.5, 40, 22, true); }
  lamp(-7.5, 2.8, -2.5, 6, 9); lamp(-7.5, 2.8, 4.5, 6, 9); lamp(7.6, 2.6, 4.2, 5, 8); lamp(0, UP + 1.9, -6.6, 6, 9, false); lamp(-7.6, UP + 1.9, 3, 5, 8); lamp(-6.6, 1.7, -2.3, 3, 4); /* (wall lanterns; one on the bar) */

  // ---- the swinging half-doors ----
  const doors = []; for (const s of [-1, 1]) { const pivot = new THREE.Group(); pivot.position.set(s * 0.98, 0.55, Z1 - 0.05); const p = new THREE.Mesh(new THREE.BoxGeometry(0.96, 1.3, 0.05), M.door); p.position.set(-s * 0.48, 0.65, 0); p.castShadow = true; pivot.add(p); scene.add(pivot); doors.push({ pivot, s, a: 0 }); }

  // ---- outside: porch, false front, sign ----
  b(0, -0.5, 8.6, 18, 0.5, 3.2, M.raw, { walk: true, tex: 2.5 }); b(0, -0.5, 10.45, 18, 0.25, 0.5, M.raw, { walk: true }); /* (the boardwalk, and a step down) */
  for (const x of [-8.6, -4, 4, 8.6]) b(x, 0, 9.9, 0.22, 3.6, 0.22, M.raw); b(0, 3.6, 8.6, 18.4, 0.18, 3.5, M.raw, { tex: 2.5 }); /* (the porch roof on its posts) */
  { const c = document.createElement('canvas'); c.width = 1024; c.height = 192; const x = c.getContext('2d'); x.fillStyle = '#2a1a10'; x.fillRect(0, 0, 1024, 192); x.strokeStyle = '#c89a4a'; x.lineWidth = 10; x.strokeRect(14, 14, 996, 164);
    x.fillStyle = '#e8d2a0'; x.font = 'bold 104px Georgia, serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('THE BRASS LANTERN', 512, 100);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; const sign = new THREE.Mesh(new THREE.PlaneGeometry(9, 1.7), new THREE.MeshStandardMaterial({ map: t, roughness: 0.7 })); sign.position.set(0, 9.3, Z1 + 0.02); sign.castShadow = true; scene.add(sign); }
  // ---- the street and the town round it ----
  { const g = new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2); g.translate(0, -0.5, 0); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 100, uv.getY(i) * 100); geos(M.ground).push(g);
    walk.push(new THREE.Box3(new THREE.Vector3(-200, -1.5, -200), new THREE.Vector3(200, -0.5, 200))); }
  const shop = (x, z, w, d, h, face, m) => { /* (a building across the street or beside: a shell with a false front, a porch and a door) */
    const fz = z + face * d / 2; wall('x', fz, x - w / 2, x + w / 2, -0.5, h + 1.5, T, m, [[x - 0.6, x + 0.6, -0.5, 2.0], [x - w / 2 + 1, x - w / 2 + 2.6, 0.6, 2.2], [x + w / 2 - 2.6, x + w / 2 - 1, 0.6, 2.2]], { tex: 3 });
    wall('x', z - face * d / 2, x - w / 2, x + w / 2, -0.5, h, T, m, [], { tex: 3 }); wall('z', x - w / 2, z - d / 2, z + d / 2, -0.5, h, T, m, [], { tex: 3 }); wall('z', x + w / 2, z - d / 2, z + d / 2, -0.5, h, T, m, [], { tex: 3 });
    b(x, h, z, w, 0.2, d, M.raw); b(x, -0.5, fz + face * 1.4, w + 0.6, 0.45, 2.6, M.raw, { walk: true }); b(x, -0.5 + 3.4, fz + face * 1.4, w + 0.6, 0.15, 2.8, M.raw); for (const sx of [-1, 1]) b(x + sx * w / 2, -0.05, fz + face * 2.6, 0.2, 3.45, 0.2, M.raw);
    b(x, -0.5, fz - face * 0.02, 1.2, 2.5, 0.06, M.door, { solid: false }); };
  shop(-12, 30, 12, 10, 5.5, -1, M.boardsGrey); shop(3, 30, 9, 9, 6, -1, M.boardsRed); shop(15, 30, 10, 10, 5, -1, M.boards);
  shop(-15, 0, 10, 12, 6, 1, M.boardsRed); shop(15, 0, 9, 12, 5, 1, M.boardsGrey);
  // hitching rails, a trough, barrels, a wagon, cacti
  for (const x of [-6, 6]) { b(x - 1.4, -0.5, 13, 0.14, 1.1, 0.14, M.raw); b(x + 1.4, -0.5, 13, 0.14, 1.1, 0.14, M.raw); b(x, 0.45, 13, 3, 0.1, 0.1, M.raw); }
  b(0, -0.5, 13.2, 2.2, 0.6, 0.7, M.raw);
  for (const [x, z] of [[-8.3, 7.6], [-7.6, 8.1], [8.2, 7.6], [-3, 26], [-2.2, 26.4], [9, 26]]) cyl(x, x > -9 && z < 9 ? 0 : -0.5, z, 0.32, 0.9, M.raw, { solid: true, r2: 0.28 });
  { const wx = 8, wz = 18; b(wx, 0.2, wz, 1.6, 0.6, 3.6, M.raw); b(wx, 0.8, wz, 1.6, 0.4, 0.1, M.raw); for (const [dx, dz, r] of [[-0.9, -1.2, 0.55], [0.9, -1.2, 0.55], [-0.9, 1.2, 0.7], [0.9, 1.2, 0.7]]) { const g = new THREE.TorusGeometry(r, 0.05, 6, 20).rotateY(Math.PI / 2); g.translate(wx + dx, -0.5 + r, wz + dz); geos(M.iron).push(g); } solid.push(new THREE.Box3(new THREE.Vector3(wx - 1, -0.5, wz - 2), new THREE.Vector3(wx + 1, 1.2, wz + 2))); }
  for (let i = 0; i < 26; i++) { const a = i * 2.4, r = 45 + (i * 37) % 60, x = Math.cos(a) * r, z = Math.sin(a) * r; if (Math.abs(x) < 25 && z > -15 && z < 40) continue; cyl(x, -0.5, z, 0.18, 2.2 + (i % 3) * 0.6, M.cactus, { seg: 10 }); }
  // mesas far off, in the haze
  for (let i = 0; i < 9; i++) { const a = -0.4 + i * 0.75, r = 160 + (i % 3) * 40; b(Math.cos(a) * r, -0.5, Math.sin(a) * r, 40 + (i % 4) * 20, 18 + (i % 3) * 10, 30 + (i % 2) * 20, M.rock, { solid: false, tex: 12 }); }

  // ---- merge, one mesh a material ----
  for (const [m, list] of byMat) { const g = mergeGeometries(list); const mesh = new THREE.Mesh(g, m); mesh.castShadow = m !== M.glass && m !== M.ground; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.updateMatrix(); scene.add(mesh); }

  // ---- sky, sun, haze ----
  const sky = new Sky(); sky.scale.setScalar(4500); const su = sky.material.uniforms; su.turbidity.value = 9; su.rayleigh.value = 2.2; su.mieCoefficient.value = 0.006; su.mieDirectionalG.value = 0.85; scene.add(sky);
  const sunDir = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - 13), THREE.MathUtils.degToRad(-115)); su.sunPosition.value.copy(sunDir); /* (late afternoon, low in the west: long shadows across the street and in through the side windows) */
  const sun = new THREE.DirectionalLight(0xffd0a0, 3.2); sun.position.copy(sunDir).multiplyScalar(80); sun.castShadow = true; const sc = sun.shadow.camera; sc.left = -32; sc.right = 32; sc.top = 32; sc.bottom = -32; sc.near = 1; sc.far = 220; sun.shadow.bias = -0.0003; sun.shadow.normalBias = 0.025; scene.add(sun); scene.add(sun.target);
  scene.add(new THREE.HemisphereLight(0xa8c0dc, 0x6a4a30, 0.55));
  scene.fog = new THREE.FogExp2(0xd8b48a, 0.0055);
  { const pm = new THREE.PMREMGenerator(renderer), env = new THREE.Scene(); const s2 = new Sky(); s2.scale.setScalar(4500); Object.keys(su).forEach((k) => { if (s2.material.uniforms[k]) s2.material.uniforms[k].value = su[k].value; }); env.add(s2); scene.environment = pm.fromScene(env, 0.04).texture; scene.environmentIntensity = 0.6; pm.dispose(); }

  // ---- dust in the air, lit by the lamps ----
  const DN = 700, dpos = new Float32Array(DN * 3); for (let i = 0; i < DN; i++) { dpos[i * 3] = (Math.random() - 0.5) * 15; dpos[i * 3 + 1] = Math.random() * 8; dpos[i * 3 + 2] = (Math.random() - 0.5) * 13; }
  const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.BufferAttribute(dpos, 3));
  const dust = new THREE.Points(dg, new THREE.PointsMaterial({ color: 0xffc98a, size: 0.018, transparent: true, opacity: 0.55, depthWrite: false, blending: THREE.AdditiveBlending })); scene.add(dust);

  function update(dt, t, player) {
    lights.forEach((l) => { l.intensity = l.userData.base * (0.92 + 0.05 * Math.sin(t * 9 + l.userData.ph) + 0.03 * Math.sin(t * 23 + l.userData.ph * 3)); });
    for (let i = 0; i < DN; i++) { dpos[i * 3 + 1] += Math.sin(t * 0.3 + i) * 0.0008; dpos[i * 3] += Math.cos(t * 0.2 + i * 1.3) * 0.0006; } dg.attributes.position.needsUpdate = true;
    if (player) { // the half-doors swing away from whoever pushes through, and settle back
      const p = player.position, near = Math.abs(p.x) < 1.3 && Math.abs(p.z - Z1) < 0.9 && p.y < 1;
      const n = Math.ceil(dt / 0.016), h = dt / n; /* (in small steps: a long gap between pictures sent the doors spinning) */
      doors.forEach((d) => { const want = near ? (p.z < Z1 ? 1 : -1) * 1.25 : 0; for (let i = 0; i < n; i++) { d.v = (d.v || 0) + ((want - d.a) * 40 - (d.v || 0) * 6) * h; d.a = Math.max(-1.4, Math.min(1.4, d.a + d.v * h)); } d.pivot.rotation.y = d.a * d.s; });
      sun.target.position.set(p.x, 0, p.z); sun.position.copy(sunDir).multiplyScalar(80).add(sun.target.position); }
  }
  const setShadows = (size) => { sun.shadow.mapSize.set(size, size); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; } };
  return { solid, walk, update, sun, lights, doors, setShadows, spawn: new THREE.Vector3(-4.2, 0, 2.2), spawnYaw: Math.PI * 0.75, size: { X0, X1, Z0, Z1, UP } };
}
