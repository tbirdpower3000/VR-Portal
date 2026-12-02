// A blocky model from a short list of boxes: a stand-in to build the game around, before (or instead of) a model
// from a library. Writes binary glTF (.glb), which three.js's glTF loader, the 3D viewer and Blender all read.
//   node .claude/skills/asset-pipeline/blockout.cjs examples/zombie-block.json out.glb
// The list (JSON):
//   { "name": "zombie", "height": 1.78,                       height: the whole figure is scaled to this, in metres
//     "parts": [ { "name": "leftLeg", "size": [0.28, 0.86, 0.28], "at": [-0.2, 0.86, 0], "colour": "#4a5a72",
//                  "hang": true, "turn": [0, 0, 0], "parent": "body" }, ... ] }
//   size   the box, in the list's own units (any; only the proportions count, height sets the scale)
//   at     where the part's joint is (its parent's joint, if it has a parent, is where it is measured from)
//   hang   the box hangs below its joint (a leg or an arm turns about its top); otherwise it is centred on it
//   turn   degrees about x, y, z, at its joint;   parent  the name of the part it moves with
// Each part is a node of its own, named, so a game can swing it (an arm, a leg, the head). Each face is shaded with
// the light from above baked in (the top lightest, the underside darkest: the art-director's first rule).
const fs = require('fs'), [src, out] = process.argv.slice(2);
if (!src || !out) { console.error('usage: node blockout.cjs parts.json out.glb'); process.exit(2); }
const spec = JSON.parse(fs.readFileSync(src, 'utf8')), parts = spec.parts || [];
const SHADE = [0.86, 0.8, 1.0, 0.55, 0.96, 0.72]; /* (+x, -x, top, underside, front, back) */
const lin = (c) => { const v = parseInt(c.replace('#', ''), 16), f = (x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4); }; return [f(v >> 16), f((v >> 8) & 255), f(v & 255), 1]; };
// the whole figure's height in the list's units, from each part's lowest and highest point (joints added up)
const byName = Object.fromEntries(parts.map((p) => [p.name, p]));
const world = (p) => { const a = (p.at || [0, 0, 0]).slice(); let q = p.parent && byName[p.parent]; while (q) { const b = q.at || [0, 0, 0]; a[0] += b[0]; a[1] += b[1]; a[2] += b[2]; q = q.parent && byName[q.parent]; } return a; };
let lo = 1e9, hi = -1e9; parts.forEach((p) => { const w = world(p), h = p.size[1]; const top = p.hang ? w[1] : w[1] + h / 2, bot = p.hang ? w[1] - h : w[1] - h / 2; lo = Math.min(lo, bot); hi = Math.max(hi, top); });
const S = spec.height ? spec.height / (hi - Math.min(lo, 0)) : 1;
const chunks = [], views = [], accs = [], meshes = [], mats = [], matOf = {}, nodes = [];
let len = 0;
const put = (arr, target) => { const b = Buffer.from(arr.buffer); const at = len; chunks.push(b); len += b.length; const pad = (4 - (len % 4)) % 4; if (pad) { chunks.push(Buffer.alloc(pad)); len += pad; } views.push({ buffer: 0, byteOffset: at, byteLength: b.length, target }); return views.length - 1; };
function box(p) {
  const [sx, sy, sz] = p.size.map((v) => v * S), oy = p.hang ? -sy / 2 : 0, x = sx / 2, y = sy / 2, z = sz / 2;
  const F = [[[x, -y, z], [x, -y, -z], [x, y, -z], [x, y, z], [1, 0, 0]], [[-x, -y, -z], [-x, -y, z], [-x, y, z], [-x, y, -z], [-1, 0, 0]], [[-x, y, z], [x, y, z], [x, y, -z], [-x, y, -z], [0, 1, 0]], [[-x, -y, -z], [x, -y, -z], [x, -y, z], [-x, -y, z], [0, -1, 0]], [[-x, -y, z], [x, -y, z], [x, y, z], [-x, y, z], [0, 0, 1]], [[x, -y, -z], [-x, -y, -z], [-x, y, -z], [x, y, -z], [0, 0, -1]]];
  const pos = [], nor = [], col = [], idx = [];
  F.forEach((f, k) => { for (let i = 0; i < 4; i++) { pos.push(f[i][0], f[i][1] + oy, f[i][2]); nor.push(...f[4]); col.push(SHADE[k], SHADE[k], SHADE[k]); } const b = k * 4; idx.push(b, b + 1, b + 2, b, b + 2, b + 3); });
  const P = new Float32Array(pos), mn = [0, 1, 2].map((k) => Math.min(...pos.filter((_, i) => i % 3 === k))), mx = [0, 1, 2].map((k) => Math.max(...pos.filter((_, i) => i % 3 === k)));
  accs.push({ bufferView: put(P, 34962), componentType: 5126, count: 24, type: 'VEC3', min: mn, max: mx }); const aP = accs.length - 1;
  accs.push({ bufferView: put(new Float32Array(nor), 34962), componentType: 5126, count: 24, type: 'VEC3' }); const aN = accs.length - 1;
  accs.push({ bufferView: put(new Float32Array(col), 34962), componentType: 5126, count: 24, type: 'VEC3' }); const aC = accs.length - 1;
  accs.push({ bufferView: put(new Uint16Array(idx), 34963), componentType: 5123, count: 36, type: 'SCALAR' }); const aI = accs.length - 1;
  const c = (p.colour || '#999999').toLowerCase(); if (!(c in matOf)) { matOf[c] = mats.length; mats.push({ name: c, pbrMetallicRoughness: { baseColorFactor: lin(c), metallicFactor: 0, roughnessFactor: 1 } }); }
  meshes.push({ name: p.name, primitives: [{ attributes: { POSITION: aP, NORMAL: aN, COLOR_0: aC }, indices: aI, material: matOf[c] }] });
  return meshes.length - 1;
}
const q = (t) => { if (!t) return undefined; const [a, b, c] = t.map((d) => (d * Math.PI) / 360), [ca, sa, cb, sb, cc, sc] = [Math.cos(a), Math.sin(a), Math.cos(b), Math.sin(b), Math.cos(c), Math.sin(c)]; return [sa * cb * cc + ca * sb * sc, ca * sb * cc - sa * cb * sc, ca * cb * sc + sa * sb * cc, ca * cb * cc - sa * sb * sc]; }; /* (x, then y, then z, as three.js's own order) */
parts.forEach((p) => nodes.push({ name: p.name, mesh: box(p), translation: (p.at || [0, 0, 0]).map((v) => v * S), rotation: q(p.turn) }));
const roots = []; parts.forEach((p, i) => { const pi = p.parent ? parts.findIndex((x) => x.name === p.parent) : -1; if (pi >= 0) (nodes[pi].children = nodes[pi].children || []).push(i); else roots.push(i); });
if (Math.min(lo, 0) < 0) roots.forEach((i) => { nodes[i].translation[1] -= Math.min(lo, 0) * S; }); /* (the feet on the ground) */
nodes.push({ name: spec.name || 'blockout', children: roots }); nodes.forEach((n) => { if (!n.rotation) delete n.rotation; });
const j = { asset: { version: '2.0', generator: 'VR-Portal blockout.cjs' }, scene: 0, scenes: [{ name: spec.name || 'blockout', nodes: [nodes.length - 1] }], nodes, meshes, materials: mats, accessors: accs, bufferViews: views, buffers: [{ byteLength: len }] };
let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]);
const bin = Buffer.concat(chunks), H = Buffer.alloc(12), J = Buffer.alloc(8), B = Buffer.alloc(8);
H.writeUInt32LE(0x46546c67, 0); H.writeUInt32LE(2, 4); H.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8); J.writeUInt32LE(js.length, 0); J.writeUInt32LE(0x4e4f534a, 4); B.writeUInt32LE(bin.length, 0); B.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(out, Buffer.concat([H, J, js, B, bin]));
console.log('wrote ' + out + ': ' + parts.length + ' parts, ' + mats.length + ' colours, ' + (spec.height || (hi - lo)).toString() + ' m tall, ' + (bin.length / 1024).toFixed(1) + ' KB');
