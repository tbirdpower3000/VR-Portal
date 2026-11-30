// Splits one print file (STL) that holds several separate pieces into one file a piece, and writes the model
// description the 3D viewer reads, so each piece is a part of its own (stepped through, measured, pulled apart).
//   node scripts/split-stl.cjs <file.stl> <models/folder> "<Title>" [--up z|y] [--unit mm|cm|m|in] [--keep]
// --keep: the pieces are already where they belong (a thing put together, not a plate of loose pieces): they are
// left in place and the model is not marked as a kit, so Pull apart moves them and a picked part stays in its place.
// Pieces are told apart by which triangles touch: a piece is everything joined to itself. They are set out again
// as a tidy tray: like with like, in rows, a little apart, all standing on the same level. The model is marked as a
// kit, so the viewer shows a picked piece by itself. Names are a first guess from each piece's measures (post, plate, piece); edit model.json after.
const fs = require('fs'), path = require('path');
const [src, out, title] = process.argv.slice(2), arg = (k, d) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : d; };
if (!src || !out || !title) { console.error('usage: node scripts/split-stl.cjs <file.stl> <models/folder> "<Title>" [--up z|y] [--unit mm]'); process.exit(1); }
const b = fs.readFileSync(src), n = b.readUInt32LE(80); if (84 + n * 50 !== b.length) { console.error('not a binary STL'); process.exit(1); }
const ids = new Map(), par = [], tri = new Int32Array(n * 3), find = (x) => { while (par[x] !== x) { par[x] = par[par[x]]; x = par[x]; } return x; };
for (let t = 0; t < n; t++) for (let k = 0; k < 3; k++) { const o = 84 + t * 50 + 12 + k * 12, key = Math.round(b.readFloatLE(o) * 100) + ',' + Math.round(b.readFloatLE(o + 4) * 100) + ',' + Math.round(b.readFloatLE(o + 8) * 100); let v = ids.get(key); if (v === undefined) { v = par.length; ids.set(key, v); par.push(v); } tri[t * 3 + k] = v; }
for (let t = 0; t < n; t++) { const a = find(tri[t * 3]); par[find(tri[t * 3 + 1])] = a; par[find(tri[t * 3 + 2])] = a; }
const bodies = new Map(); for (let t = 0; t < n; t++) { const r = find(tri[t * 3]); let c = bodies.get(r); if (!c) { c = { tris: [], lo: [1e9, 1e9, 1e9], hi: [-1e9, -1e9, -1e9] }; bodies.set(r, c); } c.tris.push(t); for (let k = 0; k < 9; k++) { const v = b.readFloatLE(84 + t * 50 + 12 + k * 4); c.lo[k % 3] = Math.min(c.lo[k % 3], v); c.hi[k % 3] = Math.max(c.hi[k % 3], v); } }
const r1 = (x) => Math.round(x * 10) / 10, list = [...bodies.values()].map((c) => { const d = c.hi.map((h, i) => r1(h - c.lo[i])).sort((x, y) => y - x); return Object.assign(c, { d, kind: Math.abs(d[1] - d[2]) < 2 && d[0] > d[1] * 2 ? 'post' : d[2] <= d[0] * 0.2 ? 'plate' : 'piece' }); });
const rank = { plate: 0, piece: 1, post: 2 }; list.sort((x, y) => rank[x.kind] - rank[y.kind] || y.d[0] * y.d[1] * y.d[2] - x.d[0] * x.d[1] * x.d[2]);
const COL = { plate: '#5f7fa3', piece: '#c2703a', post: '#8a939e' }, up = arg('--up', 'z'), unit = arg('--unit', 'mm');
fs.mkdirSync(out, { recursive: true }); fs.readdirSync(out).filter((f) => /^part-\d+\.stl$/.test(f)).forEach((f) => fs.unlinkSync(path.join(out, f)));
// the tray: each piece moved so that the pieces stand in rows about 600 units long, 18 apart, on one level
const horiz = up === 'z' ? [0, 1] : [0, 2], vert = up === 'z' ? 2 : 1; let cx = 0, cy = 0, rowDeep = 0, lastKind = '';
const KEEP = process.argv.indexOf('--keep') > 0;
list.forEach((c) => { if (KEEP) { c.shift = [0, 0, 0]; return; } const w = c.hi[horiz[0]] - c.lo[horiz[0]], d = c.hi[horiz[1]] - c.lo[horiz[1]]; if (cx > 0 && (cx + w > 600 || c.kind !== lastKind)) { cx = 0; cy += rowDeep + 18; rowDeep = 0; } c.shift = [0, 0, 0]; c.shift[horiz[0]] = cx - c.lo[horiz[0]]; c.shift[horiz[1]] = cy - c.lo[horiz[1]]; c.shift[vert] = -c.lo[vert]; cx += w + 18; rowDeep = Math.max(rowDeep, d); lastKind = c.kind; });
const count = {}, parts = list.map((c, i) => {
  const file = 'part-' + String(i + 1).padStart(2, '0') + '.stl', buf = Buffer.alloc(84 + c.tris.length * 50); buf.write('one piece of ' + path.basename(src).slice(0, 50), 0); buf.writeUInt32LE(c.tris.length, 80);
  c.tris.forEach((t, k) => { b.copy(buf, 84 + k * 50, 84 + t * 50, 84 + t * 50 + 50); for (let q = 0; q < 9; q++) { const o = 84 + k * 50 + 12 + q * 4; buf.writeFloatLE(buf.readFloatLE(o) + c.shift[q % 3], o); } }); fs.writeFileSync(path.join(out, file), buf);
  count[c.kind] = (count[c.kind] || 0) + 1;
  const name = c.kind === 'post' ? 'Post, ' + Math.round(c.d[0]) + ' ' + unit : c.kind === 'plate' ? 'Plate ' + count.plate : 'Piece ' + count.piece;
  return { id: 'p' + (i + 1), name, colour: COL[c.kind], about: '', spec: '', shapes: [Object.assign({ stl: file }, up === 'z' ? { turn: [-90, 0, 0] } : {})] };
});
fs.writeFileSync(path.join(out, 'model.json'), JSON.stringify(Object.assign({ title, unit }, KEEP ? { size: 0.45 } : { kit: true, size: 0.55 }, { parts }), null, 1).replace(/\n\s+(?=[^\n]*\])/g, ' ').replace(/\[ /g, '[').replace(/ \]/g, ']') + '\n');
console.log(parts.length + ' pieces written to ' + out + ': ' + Object.keys(count).map((k) => count[k] + ' ' + k + (count[k] === 1 ? '' : 's')).join(', '));
