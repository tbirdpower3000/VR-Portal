// The inside of the Brass Lantern dressed with small things (js/features/saloon.js): bottles of many shapes and colours on
// the back bar's shelves (they take the place of world.js's plain bottles, which are hidden), bottles, glasses and a keg
// on the back counter, whiskey glasses on the bar, kegs in the back left corner, cards, chips, glasses and bottles on the
// tables, oil lanterns on two tables and hanging over the bar, and brass bodies and wall brackets for the lamps world.js
// lights. All modelled here in code (no downloads); everything is merged into one mesh a material (about eight draw
// calls). The floor kegs are the only new collision boxes (pushed into ctx.world.solid). The lanterns' small lights are
// on only at High and Ultra. Nothing is placed in the walk behind the bar, on a chair, on the stairs or in a doorway.
// Three touches on top (the imagineer's notes): the bar top and the stool tops, which world.js makes, are given a dark
// varnished walnut of their own here (they read near-white), with a soft warm disc of light under every lantern, drawn
// at every quality; one squat jar on the top shelf's middle, beside the post, with a gap round it, that glows a slow
// uneven teal (the one cool colour in the room; its small light is on at High and Ultra only); and at the felt table a
// hand left as it fell: four aces face up beside one already on the board, a knife through the last, a glass on its
// side in a puddle, chips spilled toward one seat, and one chip in the pot of the jar's teal metal.
//   setup(ctx) -> { update(dt, t, playing) }; scene object 'saloonDress', its userData.info (and window.__saloon) say
//   what is where, for test/check-saloon.cjs.
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export function setup(ctx) {
  const { THREE, scene, world } = ctx;
  const Q = () => (ctx.quality && ctx.quality()) || {};
  let seed = 4711; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; /* (the same room every time) */
  const V = (x, y) => new THREE.Vector2(x, y);
  const lists = { glass: [], clear: [], opaque: [], metal: [], wood: [], cards: [], glow: [], teal: [] };
  const info = { bottles: [], counter: [], barGlasses: [], kegs: [], colliders: [], tables: {}, lanterns: [], lampFrames: 0, items: [], hidOld: false, pools: [], barTop: null, jar: null };
  const box3 = new THREE.Box3();

  // put(kind, geometry, colour, matrix, tag): a copy of the geometry, moved into place and coloured, kept for merging
  function put(kind, geo, colour, m, tag) {
    const g = geo.clone(); g.applyMatrix4(m);
    const n = g.attributes.position.count, c = new THREE.Color(colour), a = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
    g.setAttribute('color', new THREE.BufferAttribute(a, 3)); lists[kind].push(g);
    if (tag) { g.computeBoundingBox(); info.items.push({ tag, box: [g.boundingBox.min.toArray().map((v) => +v.toFixed(3)), g.boundingBox.max.toArray().map((v) => +v.toFixed(3))] }); }
    return g;
  }
  const at = (x, y, z, ry, rx, rz, s) => new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx || 0, ry || 0, rz || 0, 'YXZ')), new THREE.Vector3(s || 1, s || 1, s || 1));

  // ---- colours ----
  const C = { amber: 0x9a5412, darkAmber: 0x5a2a08, green: 0x2f6a2a, darkGreen: 0x1c3e1a, clear: 0xdfe8dc, smoke: 0x9aa89a, brown: 0x4a2810, ruby: 0x6e1a20, teal: 0x1a7068,
    paper: 0xe6d6ae, tan: 0xc49a5a, labelRed: 0x8a2418, labelBlack: 0x241c14, cork: 0x8a6440, wax: 0x7a1a12, brass: 0xc89a4a, oldBrass: 0x9a7438, iron: 0x2a2622, whiskey: 0xa8560e };
  const GLASS = [C.amber, C.amber, C.darkAmber, C.green, C.darkGreen, C.clear, C.clear, C.smoke, C.brown, C.amber, C.green, C.ruby]; /* (no blue: the jar's teal is the only cool colour in the room) */
  const LABEL = [C.paper, C.paper, C.tan, C.labelRed, C.labelBlack, null];

  // ---- bottles: five shapes turned on a lathe; a paper label and a cork, wax, brass or black cap ----
  const SHAPES = [
    { name: 'whiskey', seg: 10, pts: [[0, 0], [0.036, 0], [0.038, 0.012], [0.038, 0.19], [0.033, 0.222], [0.018, 0.25], [0.013, 0.262], [0.013, 0.29], [0.015, 0.3]], label: [0.06, 0.15], cap: [0.012, 0.3, 0.022, C.cork] },
    { name: 'wine', seg: 10, pts: [[0, 0], [0.034, 0], [0.036, 0.012], [0.036, 0.2], [0.028, 0.24], [0.014, 0.265], [0.012, 0.32], [0.014, 0.325]], label: [0.05, 0.13], cap: [0.0125, 0.32, 0.03, C.wax] },
    { name: 'rum', seg: 10, pts: [[0, 0], [0.045, 0], [0.047, 0.012], [0.047, 0.12], [0.04, 0.152], [0.02, 0.176], [0.014, 0.19], [0.014, 0.215], [0.016, 0.22]], label: [0.03, 0.1], cap: [0.012, 0.22, 0.02, C.cork] },
    { name: 'gin', seg: 4, phi: Math.PI / 4, pts: [[0, 0], [0.05, 0], [0.052, 0.01], [0.052, 0.2], [0.03, 0.226], [0.014, 0.236], [0.014, 0.266], [0.016, 0.27]], label: [0.07, 0.16], cap: [0.0135, 0.27, 0.02, C.brass] },
    { name: 'bitters', seg: 8, pts: [[0, 0], [0.026, 0], [0.027, 0.008], [0.027, 0.1], [0.02, 0.12], [0.01, 0.135], [0.01, 0.16], [0.012, 0.165]], label: [0.03, 0.085], cap: [0.009, 0.165, 0.016, C.labelBlack] },
  ];
  SHAPES.forEach((s) => { const r = s.pts[3][0];
    s.body = new THREE.LatheGeometry(s.pts.map((p) => V(p[0], p[1])), s.seg, s.phi || 0);
    s.lab = new THREE.CylinderGeometry(r * 1.035, r * 1.035, s.label[1] - s.label[0], s.seg, 1, true, s.phi || 0); s.lab.translate(0, (s.label[0] + s.label[1]) / 2, 0);
    s.capG = new THREE.CylinderGeometry(s.cap[0] * 1.15, s.cap[0] * 1.15, s.cap[2], 8); s.capG.translate(0, s.cap[1] + s.cap[2] / 2 - 0.006, 0);
    s.r = s.seg === 4 ? r * 0.75 : r; s.h = s.cap[1] + s.cap[2]; });
  function bottle(x, y, z, si, glass, label, ry, where) {
    const s = SHAPES[si], m = at(x, y, z, ry || 0);
    put('glass', s.body, glass, m, where); if (label != null) put('opaque', s.lab, label, m); put(s.cap[3] === C.brass ? 'metal' : 'opaque', s.capG, s.cap[3], m);
    const b = { x: +x.toFixed(3), y: +y.toFixed(3), z: +z.toFixed(3), shape: s.name, colour: '#' + new THREE.Color(glass).getHexString(), h: s.h }; return b;
  }

  // ---- the bar top and the stool tops (world.js's, merged with all its dark planks into one mesh): their triangles are
  // moved to the end of that mesh's list and drawn with a walnut of their own (one more draw call, no new mesh) ----
  { const zones = [[-7.21, 1.075, -2.66, -5.89, 1.155, 4.66], [-5.82, 0.745, -2.05, -5.38, 0.815, 4.05]]; /* (x, y, z least; x, y, z most) */
    for (const o of scene.children) { if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || !o.material.map || !o.material.roughnessMap || !o.geometry.index) continue;
      const pos = o.geometry.attributes.position, idx = o.geometry.index.array, inside = new Uint8Array(pos.count); let any = 0;
      for (let i = 0; i < pos.count; i++) { const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); if (zones.some((q) => x > q[0] && y > q[1] && z > q[2] && x < q[3] && y < q[4] && z < q[5])) { inside[i] = 1; any++; } }
      if (!any) continue;
      const rest = [], mine = []; for (let i = 0; i < idx.length; i += 3) (inside[idx[i]] && inside[idx[i + 1]] && inside[idx[i + 2]] ? mine : rest).push(idx[i], idx[i + 1], idx[i + 2]);
      if (!mine.length) continue;
      // (their near-white was not their colour but the lamps' white shine on a smooth top: so the shine is turned down and made amber, which the plain material cannot do)
      const walnut = new THREE.MeshPhysicalMaterial({ name: 'saloon:walnut', color: 0x4a2a14, roughness: 0.35, metalness: 0, emissive: 0x000000, normalMap: o.material.normalMap, normalScale: new THREE.Vector2(0.5, 0.5), specularIntensity: 0.35, specularColor: 0xd08a48, envMapIntensity: 0.25 });
      o.geometry.setIndex(new THREE.BufferAttribute(new idx.constructor(rest.concat(mine)), 1)); o.geometry.clearGroups(); o.geometry.addGroup(0, rest.length, 0); o.geometry.addGroup(rest.length, mine.length, 1); o.material = [o.material, walnut];
      info.barTop = { colour: '#' + walnut.color.getHexString(), roughness: walnut.roughness, triangles: mine.length / 3 }; break; } }

  // the back bar's shelves (boards at x -7.775..-7.425, tops at y 1.54, 1.99, 2.44, z -2.2..4.2); the mirror between z 0.4
  // and 1.8 is left clear on the lower two, and on the top one the upright at z 1 and a gap either side of it for the jar. The plain bottles world.js put there
  // are hidden: these take their place.
  { const m4 = new THREE.Matrix4(); const old = scene.children.find((o) => { if (!o.isInstancedMesh || o.count < 20) return false; o.getMatrixAt(0, m4); return Math.abs(m4.elements[12] + 7.6) < 0.2 && m4.elements[13] > 1.4; });
    if (old) { old.visible = false; info.hidOld = true; } }
  const JAR = { x: -7.6, y: 2.44, z: 1.22, s: 1.3, r: 0.064 * 1.3, h: 0.155 * 1.3, gap: [0.68, 1.58] };
  [1.54, 1.99, 2.44].forEach((y, k) => {
    let z = -2.14, inGroup = 0, groupLen = 3 + Math.floor(rnd() * 3);
    while (z < 4.15) {
      const si = Math.floor(rnd() * SHAPES.length), s = SHAPES[si], r = s.r * 1.05;
      if (k < 2 && z + r > 0.36 && z - r < 1.84) { z = 1.84 + r; continue; }
      if (k === 2 && z + r > JAR.gap[0] && z - r < JAR.gap[1]) { z = JAR.gap[1] + r; continue; }
      if (z + r > 4.16 || s.h > 0.4) break;
      const glass = GLASS[Math.floor(rnd() * GLASS.length)], label = LABEL[Math.floor(rnd() * LABEL.length)];
      info.bottles.push(bottle(-7.63 + (rnd() - 0.5) * 0.05, y, z, si, glass, label, rnd() * 6.28, 'shelf'));
      z += r * 2 + 0.012; if (++inGroup >= groupLen) { inGroup = 0; groupLen = 3 + Math.floor(rnd() * 3); z += 0.16 + rnd() * 0.22; }
    }
  });

  // ---- glasses: a whiskey tumbler (thick base, open top), turned; whiskey in some ----
  const tumbler = new THREE.LatheGeometry([[0, 0], [0.032, 0], [0.034, 0.004], [0.036, 0.085], [0.033, 0.085], [0.031, 0.016], [0, 0.016]].map((p) => V(p[0], p[1])), 12);
  const drink = new THREE.CylinderGeometry(0.03, 0.0305, 0.03, 12); drink.translate(0, 0.031, 0);
  function glass(x, y, z, o) { o = o || {}; const s = o.s || 1;
    if (o.tipped != null) { put('clear', tumbler, 0xffffff, at(x, y + 0.036 * s, z, o.tipped, 0, Math.PI / 2, s), o.tag); return; } /* (on its side, its mouth toward (-cos, sin) of the angle) */
    if (o.upturned) { put('clear', tumbler, 0xffffff, at(x, y + 0.085 * s, z, 0, Math.PI, 0, s), o.tag); return; }
    put('clear', tumbler, 0xffffff, at(x, y, z, 0, 0, 0, s), o.tag); if (o.full !== false) put('glass', drink, C.whiskey, at(x, y, z, 0, 0, 0, s));
  }

  // ---- the bar (top at y 1.15, x -7.2..-5.9, z -2.65..4.65): whiskey glasses in front of the stools, a bottle ----
  const BAR = 1.15;
  [[-6.15, -1.75, {}], [-6.12, -0.68, {}], [-6.18, 0.36, {}], [-6.1, 0.5, { full: false }], [-6.14, 2.62, { s: 0.72 }], [-6.16, 3.68, {}], [-6.4, 3.85, { upturned: true }], [-6.46, 3.97, { upturned: true }]].forEach(([x, z, o]) => {
    glass(x, BAR, z, Object.assign({ tag: 'bar' }, o)); info.barGlasses.push({ x, z }); });
  bottle(-6.36, BAR, 0.58, 0, C.amber, C.paper, 0.4, 'bar');

  // ---- wood: staves for the kegs (a small canvas picture), iron hoops ----
  const woodTex = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 128; const x = c.getContext('2d');
    for (let i = 0; i < 16; i++) { const l = 30 + Math.floor(rnd() * 22); x.fillStyle = 'hsl(' + (24 + rnd() * 6) + ',' + (42 + rnd() * 12) + '%,' + l + '%)'; x.fillRect(i * 16, 0, 16, 128);
      x.globalAlpha = 0.25; for (let g = 0; g < 5; g++) { x.fillStyle = rnd() < 0.5 ? '#2a160a' : '#c08850'; x.fillRect(i * 16 + 2 + rnd() * 12, 0, 1, 128); } x.globalAlpha = 1;
      x.fillStyle = '#1a0e06'; x.fillRect(i * 16, 0, 1.5, 128); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 4; return t; })();
  // keg(x, y, z, r, h, how): a barrel (r at the ends, 1.15 r round its middle), hoops; how: 'up', 'x' (lying along x), 'z'
  function keg(x, y, z, r, h, how, tag, tap) {
    const R = (v) => r + r * 0.15 * Math.sin(Math.PI * v), pts = [V(0, 0.012), V(r * 0.9, 0.012), V(r * 0.97, 0)];
    for (let i = 0; i <= 8; i++) pts.push(V(R(i / 8), h * i / 8)); pts.push(V(r * 0.9, h - 0.012), V(0, h - 0.012));
    const g = new THREE.LatheGeometry(pts, 16); g.translate(0, -h / 2, 0);
    const rot = how === 'x' ? [0, 0, Math.PI / 2] : how === 'z' ? [0, Math.PI / 2, 0] : [0, 0, 0], m = at(x, y + (how === 'up' ? h / 2 : R(0.5)), z, rot[0], rot[1], rot[2]);
    put('wood', g, 0xffffff, m, tag);
    for (const v of [0.08, 0.24, 0.76, 0.92]) { const rr = R(v) + 0.003, hp = new THREE.CylinderGeometry(rr, rr, h * 0.045, 16, 1, true); hp.translate(0, h * v - h / 2, 0); put('metal', hp, C.iron, m); }
    if (tap) { const t = new THREE.CylinderGeometry(0.012, 0.014, 0.07, 8).rotateZ(Math.PI / 2); t.translate(R(0.5) + 0.03, -0.0, 0); const sp = new THREE.CylinderGeometry(0.008, 0.008, 0.05, 6); sp.translate(R(0.5) + 0.06, -0.025, 0);
      const mt = at(x, y + R(0.5), z); put('metal', t, C.brass, mt, tag); put('metal', sp, C.brass, mt, tag); }
    const half = how === 'up' ? [R(0.5), h / 2, R(0.5)] : how === 'x' ? [h / 2, R(0.5), R(0.5)] : [R(0.5), R(0.5), h / 2], cy = y + (how === 'up' ? h / 2 : R(0.5));
    const k = { x: +x.toFixed(3), y: +y.toFixed(3), z: +z.toFixed(3), r, h, how, box: new THREE.Box3(new THREE.Vector3(x - half[0], cy - half[1], z - half[2]), new THREE.Vector3(x + half[0], cy + half[1], z + half[2])) };
    info.kegs.push(k); return k;
  }
  const blockG = new THREE.BoxGeometry(1, 1, 1);
  // three on the floor in the back left corner (behind the bar's end, under the balcony): two standing, one lying on a cradle
  for (const k of [keg(-7.39, 0, -4.4, 0.25, 0.72, 'up', 'keg'), keg(-7.39, 0, -5.02, 0.24, 0.7, 'up', 'keg')]) { world.solid.push(k.box); info.colliders.push(k.box); }
  { put('wood', blockG, 0x8a7060, new THREE.Matrix4().compose(new THREE.Vector3(-6.95, 0.04, -6.36), new THREE.Quaternion(), new THREE.Vector3(0.08, 0.08, 0.5)), 'keg');
    put('wood', blockG, 0x8a7060, new THREE.Matrix4().compose(new THREE.Vector3(-6.45, 0.04, -6.36), new THREE.Quaternion(), new THREE.Vector3(0.08, 0.08, 0.5)), 'keg');
    const k = keg(-6.7, 0.06, -6.36, 0.24, 0.66, 'x', 'keg'); k.box.min.y = 0; world.solid.push(k.box); info.colliders.push(k.box); }
  // a small one with a brass tap, lying on the back counter at the bar's far end (counter top y 0.9, x -7.775..-7.325)
  { const k = keg(-7.58, 0.9, 3.98, 0.15, 0.4, 'z', 'counter', true); info.counter.push({ keg: true, z: 3.98 }); k.onCounter = true; }

  // ---- the back counter: big bottles and a pyramid of clean glasses ----
  [[-7.6, -2.3, 2], [-7.62, -2.12, 0], [-7.55, -1.95, 1], [-7.62, -1.0, 3], [-7.58, 2.4, 0], [-7.6, 2.58, 2]].forEach(([x, z, si], i) => {
    info.counter.push(bottle(x, 0.9, z, si, GLASS[(i * 5 + 1) % GLASS.length], LABEL[i % LABEL.length], i, 'counter')); });
  { const gx = -7.58, gz = 3.2; for (let row = 0; row < 3; row++) for (let i = 0; i < 3 - row; i++) glass(gx, 0.9 + row * 0.0855, gz - (2 - row) * 0.037 + i * 0.074, { upturned: true, tag: 'counter' }); }

  // ---- playing cards: a picture of a few cards (a back and seven faces), flat planes ----
  const cardTex = (() => { const W = 128, H = 180, c = document.createElement('canvas'); c.width = W * 4; c.height = H * 3; const x = c.getContext('2d');
    const suit = (s, cx, cy, k, red) => { x.fillStyle = red ? '#b01c18' : '#16120e'; x.beginPath();
      if (s === 'h') { x.arc(cx - k * 0.5, cy - k * 0.2, k * 0.52, Math.PI, 0); x.arc(cx + k * 0.5, cy - k * 0.2, k * 0.52, Math.PI, 0); x.lineTo(cx, cy + k * 1.1); x.closePath(); }
      else if (s === 'd') { x.moveTo(cx, cy - k * 1.1); x.lineTo(cx + k * 0.8, cy); x.lineTo(cx, cy + k * 1.1); x.lineTo(cx - k * 0.8, cy); x.closePath(); }
      else if (s === 's') { x.arc(cx - k * 0.5, cy + k * 0.2, k * 0.52, 0, Math.PI); x.arc(cx + k * 0.5, cy + k * 0.2, k * 0.52, 0, Math.PI); x.moveTo(cx - k * 1.02, cy + k * 0.2); x.lineTo(cx, cy - k * 1.1); x.lineTo(cx + k * 1.02, cy + k * 0.2); x.closePath(); x.fill(); x.beginPath(); x.moveTo(cx, cy + k * 0.3); x.lineTo(cx - k * 0.4, cy + k * 1.1); x.lineTo(cx + k * 0.4, cy + k * 1.1); x.closePath(); }
      else { for (const [dx, dy] of [[0, -0.55], [-0.55, 0.15], [0.55, 0.15]]) { x.moveTo(cx + dx * k + k * 0.45, cy + dy * k); x.arc(cx + dx * k, cy + dy * k, k * 0.45, 0, Math.PI * 2); } x.fill(); x.beginPath(); x.moveTo(cx, cy); x.lineTo(cx - k * 0.4, cy + k * 1.1); x.lineTo(cx + k * 0.4, cy + k * 1.1); x.closePath(); }
      x.fill(); };
    const cell = (i) => [(i % 4) * W, Math.floor(i / 4) * H];
    { const [ox, oy] = cell(0); x.fillStyle = '#efe6d0'; x.fillRect(ox, oy, W, H); x.fillStyle = '#7a1a16'; x.fillRect(ox + 8, oy + 8, W - 16, H - 16); x.strokeStyle = '#d0a458'; x.lineWidth = 2;
      for (let d = -H; d < W + H; d += 14) { x.beginPath(); x.moveTo(ox + 12 + d, oy + 12); x.lineTo(ox + 12 + d + H, oy + H - 12); x.moveTo(ox + 12 + d, oy + H - 12); x.lineTo(ox + 12 + d + H, oy + 12); x.save(); x.rect(ox + 12, oy + 12, W - 24, H - 24); x.clip(); x.stroke(); x.restore(); }
      x.lineWidth = 3; x.strokeRect(ox + 12, oy + 12, W - 24, H - 24); }
    [['A', 's'], ['K', 'h'], ['Q', 'd'], ['J', 'c'], ['10', 'h'], ['7', 's'], ['3', 'd'], ['A', 'h'], ['A', 'd'], ['A', 'c']].forEach(([r, s], j) => { const [ox, oy] = cell(j + 1), red = s === 'h' || s === 'd';
      x.fillStyle = '#f2ead6'; x.fillRect(ox, oy, W, H); x.strokeStyle = '#8a7a5a'; x.lineWidth = 2; x.strokeRect(ox + 5, oy + 5, W - 10, H - 10);
      x.fillStyle = red ? '#b01c18' : '#16120e'; x.font = 'bold 34px Georgia, serif'; x.textAlign = 'center'; x.fillText(r, ox + 26, oy + 40); suit(s, ox + 26, oy + 62, 10, red);
      if ('KQJ'.includes(r)) { x.fillStyle = red ? '#c8a050' : '#5a7a9a'; x.fillRect(ox + 34, oy + 50, W - 68, H - 100); x.font = 'bold 56px Georgia, serif'; x.fillStyle = red ? '#b01c18' : '#16120e'; x.fillText(r, ox + W / 2, oy + H / 2 + 20); }
      else suit(s, ox + W / 2, oy + H / 2 + 4, r === 'A' ? 26 : 18, red); });
    { const [ox, oy] = cell(11); x.fillStyle = '#d2b47a'; x.fillRect(ox, oy, W, H); x.strokeStyle = '#7a5a30'; x.lineWidth = 3; x.strokeRect(ox + 4, oy + 4, W - 8, H - 8); /* (the jar's tag, lettered by hand) */
      x.fillStyle = '#3a2410'; x.beginPath(); x.arc(ox + W / 2, oy + 20, 7, 0, Math.PI * 2); x.fill(); x.save(); x.translate(ox + W / 2, oy + H / 2 + 12); x.rotate(-0.09); x.textAlign = 'center';
      x.font = 'italic bold 40px "Brush Script MT", "Segoe Script", cursive'; x.fillText('do', -4, -34); x.fillText('not', 3, 6); x.fillText('open', -2, 48); x.fillRect(-38, 58, 74, 3); x.restore(); }
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; })();
  const cellUV = (g, i) => { const uv = g.attributes.uv, u0 = (i % 4) / 4, v0 = 1 - (Math.floor(i / 4) + 1) / 3; for (let k = 0; k < uv.count; k++) uv.setXY(k, u0 + uv.getX(k) * 0.25, v0 + uv.getY(k) / 3); return g; };
  const cardG = []; for (let i = 0; i < 11; i++) cardG.push(cellUV(new THREE.PlaneGeometry(0.063, 0.088), i).rotateX(-Math.PI / 2));

  // ---- the bottle that is not whiskey: a squat jar on the top shelf's middle (beside the post that stands on the very
  // centre), nothing near it; cork wired down, a tag on the front, and something in it that glows teal ----
  { const m = at(JAR.x, JAR.y, JAR.z, 0.3, 0, 0, JAR.s);
    put('clear', new THREE.LatheGeometry([[0, 0], [0.055, 0], [0.062, 0.012], [0.064, 0.06], [0.056, 0.092], [0.034, 0.108], [0.031, 0.128], [0.035, 0.132]].map((p) => V(p[0], p[1])), 12), 0x8fe0d4, m, 'shelf');
    put('teal', new THREE.LatheGeometry([[0, 0.006], [0.049, 0.006], [0.056, 0.02], [0.057, 0.056], [0.047, 0.078], [0, 0.083]].map((p) => V(p[0], p[1])), 10), C.teal, m);
    put('opaque', new THREE.CylinderGeometry(0.028, 0.031, 0.03, 8).translate(0, 0.14, 0), C.cork, m);
    put('metal', new THREE.TorusGeometry(0.0345, 0.0025, 3, 10).rotateX(Math.PI / 2).translate(0, 0.121, 0), C.iron, m); /* (the wire: a ring round the neck, two loops over the cork) */
    for (const a of [0, Math.PI / 2]) put('metal', new THREE.TorusGeometry(0.0335, 0.002, 3, 8, Math.PI).rotateY(a).translate(0, 0.123, 0), C.iron, m);
    put('cards', cellUV(new THREE.PlaneGeometry(0.05, 0.07), 11).rotateY(Math.PI / 2), 0xffffff, at(JAR.x + JAR.r + 0.004, JAR.y + 0.075, JAR.z + 0.012, 0, 0, -0.1), 'shelf');
    const b = { x: JAR.x, y: JAR.y, z: JAR.z, shape: 'jar', colour: '#' + new THREE.Color(C.teal).getHexString(), h: JAR.h, jar: true }; info.bottles.push(b);
    const near = info.bottles.filter((o) => o !== b && o.y === JAR.y).reduce((d, o) => Math.min(d, Math.abs(o.z - JAR.z)), 9);
    info.jar = { x: JAR.x, y: JAR.y, z: JAR.z, nearest: +near.toFixed(3), glow: 0, light: { range: 1.2, shadow: false } }; }
  let cardLift = 0; const card = (x, y, z, face, ry, tag) => { cardLift = (cardLift + 1) % 6; put('cards', cardG[face], 0xffffff, at(x, y + 0.0006 + cardLift * 0.0003, z, ry), tag); };

  // ---- poker chips ----
  const chipG = new THREE.CylinderGeometry(0.019, 0.019, 0.0045, 12), CHIP = [0x9a2018, 0xe8e0cc, 0xb8862a, 0x1a1a1a, 0x2a5a2a];
  const stack = (x, y, z, n, tag) => { const c0 = Math.floor(rnd() * CHIP.length); for (let i = 0; i < n; i++) put('opaque', chipG, CHIP[(c0 + (i > n - 3 ? 1 : 0)) % CHIP.length], at(x + (rnd() - 0.5) * 0.002, y + 0.00225 + i * 0.0046, z + (rnd() - 0.5) * 0.002), tag); return n; };

  const oddChip = new THREE.CylinderGeometry(0.021, 0.021, 0.006, 12);

  // ---- a knife, point down at (0, 0, 0): steel blade, brass guard and end, a dark grip ----
  const KNIFE = (() => { const blade = new THREE.BoxGeometry(0.022, 0.15, 0.003), p = blade.attributes.position; for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) p.setX(i, p.getX(i) * 0.08); blade.translate(0, 0.063, 0);
    return [['metal', blade, 0xcfc8b8], ['metal', new THREE.BoxGeometry(0.05, 0.008, 0.012).translate(0, 0.142, 0), C.brass], ['opaque', new THREE.CylinderGeometry(0.011, 0.0125, 0.095, 8).translate(0, 0.1935, 0), 0x2e1c10], ['metal', new THREE.CylinderGeometry(0.0135, 0.0135, 0.01, 8).translate(0, 0.246, 0), C.brass]]; })();

  // ---- a pool of warm light on the surface under a lantern: a soft disc that adds its light, drawn at every quality ----
  const glowTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, '#b0b0b0'); g.addColorStop(0.6, '#383838'); g.addColorStop(1, '#000000'); x.fillStyle = g; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const discG = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
  function pool(x, y, z, r, k) { put('glow', discG, new THREE.Color(1.0, 0.5, 0.17).multiplyScalar(k), new THREE.Matrix4().compose(new THREE.Vector3(x, y + 0.003, z), new THREE.Quaternion(), new THREE.Vector3(r, 1, r)));
    info.pools.push({ x, y: +y.toFixed(3), z, r }); }

  // ---- oil lanterns: brass base and oil font, glass chimney, wire guards, a cap and a bail; a flame that glows ----
  const L = (() => { const parts = [];
    const add = (kind, g, col) => parts.push([kind, g, col]);
    add('metal', new THREE.CylinderGeometry(0.058, 0.066, 0.03, 14).translate(0, 0.015, 0), C.brass);
    add('metal', new THREE.LatheGeometry([V(0.0, 0.03), V(0.056, 0.03), V(0.06, 0.055), V(0.05, 0.08), V(0.024, 0.088), V(0.024, 0.1), V(0, 0.1)], 14), C.oldBrass);
    add('clear', new THREE.LatheGeometry([V(0.028, 0.1), V(0.044, 0.13), V(0.049, 0.165), V(0.042, 0.2), V(0.024, 0.228), V(0.02, 0.245)], 14), 0xffffff);
    for (let a = 0; a < 4; a++) add('metal', new THREE.BoxGeometry(0.004, 0.15, 0.004).translate(Math.cos(a * Math.PI / 2 + 0.78) * 0.056, 0.17, Math.sin(a * Math.PI / 2 + 0.78) * 0.056), C.iron);
    add('metal', new THREE.TorusGeometry(0.056, 0.003, 4, 16).rotateX(Math.PI / 2).translate(0, 0.165, 0), C.iron);
    add('metal', new THREE.CylinderGeometry(0.022, 0.062, 0.04, 14).translate(0, 0.265, 0), C.brass);
    add('metal', new THREE.CylinderGeometry(0.016, 0.016, 0.022, 10).translate(0, 0.296, 0), C.oldBrass);
    add('metal', new THREE.TorusGeometry(0.05, 0.0028, 4, 14, Math.PI).translate(0, 0.3, 0), C.iron);
    { const f = new THREE.SphereGeometry(0.011, 8, 6).scale(1, 1.9, 1).translate(0, 0.142, 0), uv = f.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, 0.5, 0.5); /* (the middle of the glow picture: white) */
      add('glow', f, new THREE.Color(1.0, 0.62, 0.25).multiplyScalar(6)); }
    return parts; })();
  const lights = [];
  function lantern(x, y, z, o) { o = o || {}; const m = at(x, y, z, o.ry || 0); L.forEach(([kind, g, col]) => put(kind, g, col, m, o.tag));
    if (o.hangTo) { const len = o.hangTo - (y + 0.35), ch = new THREE.CylinderGeometry(0.005, 0.005, len, 5); ch.translate(x, y + 0.35 + len / 2, z); put('metal', ch, C.iron, new THREE.Matrix4(), o.tag);
      const hook = new THREE.TorusGeometry(0.012, 0.003, 4, 8); put('metal', hook, C.iron, at(x, y + 0.34, z), o.tag); }
    const l = new THREE.PointLight(0xffa050, o.I || 1.4, o.dist || 3.2, 2); l.position.set(x, y + 0.15, z); l.castShadow = false; l.userData.base = o.I || 1.4; l.userData.ph = rnd() * 10; l.visible = false; l.userData.saloon = true; scene.add(l); lights.push(l);
    if (o.pool) pool(x, o.pool[0], z, o.pool[1], o.pool[2]);
    info.lanterns.push({ x, y: +y.toFixed(3), z, hanging: !!o.hangTo }); }

  // ---- the tables (tops at y 0.81, radius 0.62); the chairs round each are left as they are ----
  const TOP = 0.81, chairAng = (x, a) => a * Math.PI / 2 + 0.4 + x * 0.3;
  const onT = (tx, tz, r, ang) => [tx + Math.cos(ang) * r, tz + Math.sin(ang) * r];
  const T = (name) => (info.tables[name] = info.tables[name] || { cards: 0, glasses: 0, bottles: 0, chips: 0, lanterns: 0 });
  // the card table (green felt, -2.5, 0.5): a hand in front of each seat, five cards turned up in the middle, the deck, the pot,
  // chips by each player, two glasses and a bottle
  { const tx = -2.5, tz = 0.5, t = T('felt');
    for (let a = 0; a < 4; a++) { const ang = chairAng(tx, a), [hx, hz] = onT(tx, tz, 0.44, ang), face = Math.PI / 2 - ang;
      if (a === 0) { // the interrupted hand: three aces face up in a fan, and a fourth (spades, like the one on the board: the fifth ace) thrown in front, a knife through it
        const [fx, fz] = onT(tx, tz, 0.42, ang); for (let i = 0; i < 3; i++) { const [cx, cz] = onT(fx, fz, (i - 1) * 0.043, ang + Math.PI / 2); card(cx, TOP, cz, 8 + i, face + (i - 1) * 0.2, 'felt:ace'); }
        const [px, pz] = onT(tx, tz, 0.29, ang); card(px, TOP, pz, 1, face + 0.55, 'felt:pinned'); t.cards += 4;
        const km = at(px + 0.004, TOP - 0.012, pz - 0.006, -1.22, 0.24, 0); KNIFE.forEach(([kind, g, col]) => put(kind, g, col, km, 'felt:knife'));
      } else { card(hx, TOP, hz, 0, face + 0.12, 'felt'); card(hx + 0.012, TOP, hz + 0.008, 0, face - 0.1, 'felt'); t.cards += 2; }
      for (const side of [-1, 1]) { const [sx, sz] = onT(hx, hz, 0.11, ang + side * Math.PI / 2); t.chips += stack(sx - Math.cos(ang) * 0.07, TOP, sz - Math.sin(ang) * 0.07, 3 + Math.floor(rnd() * 5), 'felt'); }
      if (a === 2) { const [gx, gz] = onT(tx, tz, 0.5, ang + 0.42); glass(gx, TOP, gz, { tag: 'felt' }); t.glasses++; }
      if (a === 0) { // this seat's glass knocked over, what was in it run out across the felt
        glass(tx + 0.49, TOP, tz + 0.04, { tipped: 1.047, tag: 'felt:tipped' }); t.glasses++;
        const pg = new THREE.CircleGeometry(1, 14).rotateX(-Math.PI / 2), pp = pg.attributes.position; for (let i = 1; i < pp.count; i++) { const k = 0.72 + rnd() * 0.5; pp.setX(i, pp.getX(i) * k); pp.setZ(i, pp.getZ(i) * k); }
        put('opaque', pg, 0x9a520e, new THREE.Matrix4().compose(new THREE.Vector3(tx + 0.415, TOP + 0.0025, tz + 0.158), /* (soaked in: no shine, or it mirrors the lamps white) */ new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 1.047, 0)), new THREE.Vector3(0.062, 1, 0.04)), 'felt:puddle'); } }
    const ry = 0.3; for (let i = 0; i < 5; i++) card(tx + Math.cos(ry) * (i - 2) * 0.072, TOP, tz - Math.sin(ry) * (i - 2) * 0.072 - 0.04, [1, 2, 5, 3, 6][i], -ry, i === 0 ? 'felt:ace' : 'felt'); t.cards += 5;
    for (let i = 0; i < 8; i++) card(tx + 0.17, TOP + i * 0.0006, tz - 0.16, 0, 0.5, 'felt'); t.cards += 1; /* (the deck) */
    for (const [dx, dz, n] of [[0.0, 0.13, 7], [0.045, 0.15, 3], [-0.04, 0.16, 2], [0.02, 0.19, 4]]) t.chips += stack(tx + dx, TOP, tz + dz, n, 'felt'); /* (the pot, what is left standing of it) */
    put('teal', oddChip, C.teal, at(tx + 0.001, TOP + 7 * 0.0046 + 0.0035, tz + 0.131, 0.4), 'felt:teal'); t.chips++; /* (the odd one, on top: the jar's metal) */
    // the rest of the pot spilled in a trail toward the seat with the aces, whose glass went over; three lean on their neighbours
    [[0.132, 0.068], [0.155, 0.07, 0.3], [0.165, 0.035], [0.205, 0.03], [0.215, 0.065, -0.28], [0.25, 0.02], [0.27, 0.055], [0.31, 0.025], [0.335, 0.06, 0.3]].forEach(([dx, dz, lean], i) => {
      put('opaque', chipG, CHIP[(i * 2 + 1) % 5], at(tx + dx, TOP + 0.00225 + (lean ? 0.0058 : 0), tz + dz, i * 1.3, lean || 0, 0), 'felt:spill'); t.chips++; });
    for (let i = 0; i < 4; i++) { t.chips++; put('opaque', chipG, CHIP[i % 5], at(tx - 0.08 + rnd() * 0.18, TOP + 0.00225, tz + 0.09 + rnd() * 0.06), 'felt'); }
    bottle(tx - 0.18, TOP, tz + 0.22, 0, C.amber, C.paper, 1, 'felt'); t.bottles++; }
  // (1, -1): a lantern, a bottle of rye and two glasses
  { const tx = 1, tz = -1, t = T('t1'); lantern(tx + 0.08, TOP, tz - 0.12, { tag: 't1', pool: [TOP, 0.44, 0.5] }); t.lanterns++;
    bottle(tx - 0.16, TOP, tz + 0.08, 2, C.brown, C.tan, 0.3, 't1'); t.bottles++; glass(tx - 0.02, TOP, tz + 0.2, { tag: 't1' }); glass(tx + 0.22, TOP, tz + 0.1, { tag: 't1' }); t.glasses += 2; }
  // (2.8, 2.6): a lantern and a game of patience laid out, a glass
  { const tx = 2.8, tz = 2.6, t = T('t2'); lantern(tx - 0.2, TOP, tz - 0.2, { tag: 't2', pool: [TOP, 0.32, 0.5] }); t.lanterns++;
    for (let i = 0; i < 6; i++) { for (let j = 0; j <= Math.min(i, 2); j++) { card(tx - 0.12 + i * 0.075, TOP, tz + 0.06 + j * 0.028, j === Math.min(i, 2) ? 1 + ((i + j) % 7) : 0, 0, 't2'); t.cards++; } }
    for (let i = 0; i < 6; i++) card(tx + 0.26, TOP + i * 0.0006, tz - 0.08, 0, 0.05, 't2'); t.cards++;
    glass(tx + 0.12, TOP, tz - 0.22, { tag: 't2' }); t.glasses++; }
  // (-1.5, 4): a bottle of wine half gone, two glasses, a few chips left
  { const tx = -1.5, tz = 4, t = T('t3'); bottle(tx + 0.05, TOP, tz - 0.05, 1, C.darkGreen, C.labelRed, 0.8, 't3'); t.bottles++;
    glass(tx - 0.2, TOP, tz + 0.12, { tag: 't3' }); glass(tx + 0.22, TOP, tz + 0.15, { tag: 't3', full: false }); t.glasses += 2; t.chips += stack(tx - 0.12, TOP, tz - 0.22, 5, 't3'); t.chips += stack(tx - 0.08, TOP, tz - 0.2, 3, 't3'); }
  // (-2.8, -2.4): a hand thrown down, a glass, chips
  { const tx = -2.8, tz = -2.4, t = T('t4');
    for (let i = 0; i < 5; i++) { card(tx + 0.05 + i * 0.03, TOP, tz + 0.02 + Math.sin(i) * 0.02, 1 + ((i * 3) % 7), 0.6 - i * 0.18, 't4'); t.cards++; }
    for (let i = 0; i < 3; i++) { card(tx - 0.2 + rnd() * 0.05, TOP, tz + 0.15 + rnd() * 0.05, 0, rnd() * 3, 't4'); t.cards++; }
    glass(tx - 0.1, TOP, tz - 0.2, { tag: 't4' }); t.glasses++; t.chips += stack(tx + 0.2, TOP, tz - 0.15, 6, 't4'); }

  // ---- two lanterns hanging over the bar from the gallery above it (underside y 4.15) ----
  lantern(-6.55, 2.42, -0.6, { hangTo: 4.15, tag: 'hang', I: 1.8, dist: 3.6, pool: [BAR, 0.62, 0.34] }); lantern(-6.55, 2.42, 3.0, { hangTo: 4.15, tag: 'hang', I: 1.8, dist: 3.6, pool: [BAR, 0.62, 0.34] });

  // ---- brass bodies and wall brackets for world.js's lamps (their flames and glass are world.js's) ----
  // [x, y, z, wall axis, wall at] for the wall lanterns; the bar's lamp stands on the bar
  const frameBase = new THREE.CylinderGeometry(0.12, 0.1, 0.03, 14), frameCap = new THREE.CylinderGeometry(0.03, 0.125, 0.07, 14), vent = new THREE.CylinderGeometry(0.02, 0.02, 0.04, 8);
  const frame = (x, y, z) => { put('metal', frameBase, C.brass, at(x, y - 0.14, z), 'lamp'); put('metal', frameCap, C.brass, at(x, y + 0.185, z), 'lamp'); put('metal', vent, C.oldBrass, at(x, y + 0.24, z), 'lamp'); info.lampFrames++; };
  [[-7.5, 2.8, -2.5, 'x', -7.71], [-7.5, 2.8, 4.5, 'x', -7.71], [7.6, 2.6, 4.2, 'x', 7.71], [0, 6.3, -6.6, 'z', -6.71], [-7.6, 6.3, 3, 'x', -7.71]].forEach(([x, y, z, ax, w]) => {
    frame(x, y, z); const d = ax === 'x' ? Math.abs(x - w) : Math.abs(z - w), mid = ax === 'x' ? [(x + w) / 2, z] : [x, (z + w) / 2];
    const arm = new THREE.BoxGeometry(ax === 'x' ? d : 0.025, 0.025, ax === 'x' ? 0.025 : d); put('metal', arm, C.iron, at(mid[0], y - 0.155, mid[1]), 'lamp');
    const plate = new THREE.BoxGeometry(ax === 'x' ? 0.012 : 0.11, 0.3, ax === 'x' ? 0.11 : 0.012); put('metal', plate, C.oldBrass, at(ax === 'x' ? w + Math.sign(x - w) * 0.006 : x, y - 0.08, ax === 'x' ? z : w + Math.sign(z - w) * 0.006), 'lamp'); });
  { const x = -6.6, y = 1.7, z = -2.3; frame(x, y, z); const font = new THREE.LatheGeometry([V(0, 0), V(0.085, 0), V(0.09, 0.02), V(0.05, 0.05), V(0.035, 0.2), V(0.075, 0.3), V(0.07, 0.37), V(0.04, 0.4), V(0, 0.4)], 14); put('metal', font, C.oldBrass, at(x, BAR, z), 'lamp'); pool(x, BAR, z, 0.33, 0.45); }

  // ---- merge: one mesh a material ----
  const MAT = {
    glass: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.08, metalness: 0, transparent: true, opacity: 0.8, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.2 }),
    clear: new THREE.MeshPhysicalMaterial({ vertexColors: true, color: 0xe6efe8, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.26, depthWrite: false, clearcoat: 1, envMapIntensity: 1.4 }),
    opaque: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72, metalness: 0 }),
    metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 1 }),
    wood: new THREE.MeshStandardMaterial({ vertexColors: true, map: woodTex, roughness: 0.78, metalness: 0 }),
    cards: new THREE.MeshStandardMaterial({ vertexColors: true, map: cardTex, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, map: glowTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), /* (flames and the pools of light) */
    teal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.7, emissive: 0x08b8a0, emissiveIntensity: 1 }),
  };
  const group = new THREE.Group(); group.name = 'saloonDress'; let tris = 0, calls = 0;
  for (const k of Object.keys(lists)) { if (!lists[k].length) continue; const g = mergeGeometries(lists[k]); lists[k].forEach((x) => x.dispose());
    const mesh = new THREE.Mesh(g, MAT[k]); mesh.name = 'saloon:' + k; mesh.castShadow = k === 'wood' || k === 'metal' || k === 'opaque'; mesh.receiveShadow = k !== 'glow';
    mesh.renderOrder = k === 'clear' ? 2 : k === 'glass' ? 1 : 0; mesh.matrixAutoUpdate = false; mesh.updateMatrix(); group.add(mesh);
    tris += g.index ? g.index.count / 3 : g.attributes.position.count / 3; calls++; }
  scene.add(group);
  info.triangles = Math.round(tris); info.drawCalls = calls; info.lights = lights.length;
  info.colliders = info.colliders.map((b) => [b.min.toArray().map((v) => +v.toFixed(3)), b.max.toArray().map((v) => +v.toFixed(3))]);
  info.kegs = info.kegs.map((k) => ({ x: k.x, y: k.y, z: k.z, r: k.r, h: k.h, how: k.how }));
  group.userData.info = info; window.__saloon = info;

  // the jar's own small light: teal, reaching the bottles beside it, no shadow; with the lanterns' it is on at High and Ultra only
  const tealLight = new THREE.PointLight(0x30e0cc, 0.8, info.jar.light.range, 2); tealLight.position.set(JAR.x + 0.11, JAR.y + 0.09, JAR.z); tealLight.castShadow = false; tealLight.visible = false; tealLight.userData.saloon = true; tealLight.userData.teal = true; scene.add(tealLight);
  info.lights = lights.length + 1;

  // the lanterns' lights: on at High and Ultra only (lampShadow marks those), with a soft flicker; the jar's glow rises
  // and falls slowly and unevenly (three slow waves that never line up), at every quality
  let lit = null;
  return { update(dt, t) {
    const want = !!Q().lampShadow; if (want !== lit) { lit = want; lights.forEach((l) => { l.visible = want; }); tealLight.visible = want; info.lightsOn = want; }
    const g = Math.max(0.06, 0.5 + 0.27 * Math.sin(t * 0.61) + 0.15 * Math.sin(t * 1.47 + 1.7) + 0.08 * Math.sin(t * 3.1 + 0.4));
    MAT.teal.emissiveIntensity = 0.8 + 2.2 * g * g; tealLight.intensity = 0.2 + 1.2 * g; info.jar.glow = +MAT.teal.emissiveIntensity.toFixed(3);
    if (lit) lights.forEach((l) => { l.intensity = l.userData.base * (0.9 + 0.06 * Math.sin(t * 8.3 + l.userData.ph) + 0.04 * Math.sin(t * 21 + l.userData.ph * 2)); });
  } };
}
