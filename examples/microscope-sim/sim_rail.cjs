// The assembled robotic microscope, simulated: its one moving part is the rail block, which slides up and down the
// 343 mm rail carrying the arm and the microscope. This works out, from the real print files, how far it can go each
// way before something touches, which parts would touch, and how high the microscope's lens is above the desk.
//   node examples/microscope-sim/sim_rail.cjs        (from the top of the repository; writes sim-rail.json beside it)
// Nothing here is guessed from pictures: the shapes are the model's own (models/robotic-microscope-assembled). Where
// those shapes sit is itself an approximation (that model was put together by eye from photographs), so the limits
// found are limits of the model as placed, not of the real stand.
//
// How the touching is found: every part is cut into thin upright columns 0.5 mm square, and in each column the part's
// solid is a list of heights (from where its surface goes in to where it comes out, read from the triangles exactly).
// Sliding a part up or down only shifts its heights, so the overlap of two parts at any height of the block is the sum,
// over the columns they share, of how much their height lists overlap, times the column's area: a volume in mm^3.
'use strict';
const fs = require('fs'), path = require('path');
const MODEL = path.join(__dirname, '..', '..', 'models', 'robotic-microscope-assembled');
const CELL = 0.5; /* mm: the side of each upright column */
const STEP = 0.5; /* mm: how far the block moves between checks */
const LO = -140, HI = 320; /* mm: the range of moves tried, from where the model shows the block */
const TOUCH = 1; /* mm^3: more new overlap than this counts as touching (a sliver one column wide and 4 mm long) */

// ---- the shapes, in the print files' own axes: x across, y back to front (the arm reaches toward -y), z up, mm ----
const readSTL = (f) => { const b = fs.readFileSync(path.join(MODEL, f)), n = b.readUInt32LE(80), v = new Float64Array(n * 9);
  for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) v[t * 9 + k] = b.readFloatLE(84 + t * 50 + 12 + k * 4); return v; };
const spec = JSON.parse(fs.readFileSync(path.join(MODEL, 'model.json'), 'utf8'));
// model.json's box and cylinder shapes are written in the viewer's axes (y up): viewer (X, Y, Z) is print (X, -Z, Y)
const toPrint = (a) => [a[0], -a[2], a[1]];

// a solid as columns: Map from "i,j" (column index) to a sorted list of [z0, z1] where it is solid
function columnsOfMesh(v) {
  const cols = new Map(), cross = new Map();
  for (let t = 0; t < v.length; t += 9) {
    const ax = v[t], ay = v[t + 1], az = v[t + 2], bx = v[t + 3], by = v[t + 4], bz = v[t + 5], cx = v[t + 6], cy = v[t + 7], cz = v[t + 8];
    const nz = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax); /* (twice the signed area seen from above: its sign says whether the face looks up or down) */
    if (Math.abs(nz) < 1e-12) continue;
    const i0 = Math.ceil(Math.min(ax, bx, cx) / CELL - 0.5), i1 = Math.floor(Math.max(ax, bx, cx) / CELL - 0.5);
    const j0 = Math.ceil(Math.min(ay, by, cy) / CELL - 0.5), j1 = Math.floor(Math.max(ay, by, cy) / CELL - 0.5);
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const px = (i + 0.5) * CELL, py = (j + 0.5) * CELL;
      // barycentric weights of the column's centre in the triangle seen from above
      const w0 = ((bx - px) * (cy - py) - (by - py) * (cx - px)) / nz, w1 = ((cx - px) * (ay - py) - (cy - py) * (ax - px)) / nz, w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const k = i + ',' + j; let a = cross.get(k); if (!a) cross.set(k, (a = []));
      a.push([w0 * az + w1 * bz + w2 * cz, nz > 0 ? -1 : 1]); /* (a face looking up is where the solid ends going up; looking down, where it starts) */
    }
  }
  for (const [k, a] of cross) { a.sort((p, q) => p[0] - q[0]); const iv = []; let w = 0, start = 0;
    for (const [z, s] of a) { const was = w; w += s; if (was <= 0 && w > 0) start = z; else if (was > 0 && w <= 0 && z > start) iv.push([start, z]); }
    if (iv.length) cols.set(k, iv); }
  return cols;
}
function columnsOfBox(size, at) { const cols = new Map(), [sx, sy, sz] = size, [x, y, z] = at;
  for (let i = Math.ceil((x - sx / 2) / CELL - 0.5); (i + 0.5) * CELL <= x + sx / 2; i++) for (let j = Math.ceil((y - sy / 2) / CELL - 0.5); (j + 0.5) * CELL <= y + sy / 2; j++) cols.set(i + ',' + j, [[z - sz / 2, z + sz / 2]]);
  return cols; }
function columnsOfCylinder(r, h, at) { const cols = new Map(), [x, y, z] = at; /* (upright: the viewer's cylinders stand along its y, which is up) */
  for (let i = Math.ceil((x - r) / CELL - 0.5); (i + 0.5) * CELL <= x + r; i++) for (let j = Math.ceil((y - r) / CELL - 0.5); (j + 0.5) * CELL <= y + r; j++) {
    const dx = (i + 0.5) * CELL - x, dy = (j + 0.5) * CELL - y; if (dx * dx + dy * dy <= r * r) cols.set(i + ',' + j, [[z - h / 2, z + h / 2]]); }
  return cols; }
function union(maps) { const out = new Map();
  for (const m of maps) for (const [k, iv] of m) { const a = out.get(k); out.set(k, a ? a.concat(iv) : iv.slice()); }
  for (const [k, iv] of out) { iv.sort((p, q) => p[0] - q[0]); const m = [];
    for (const s of iv) { const l = m[m.length - 1]; if (l && s[0] <= l[1]) l[1] = Math.max(l[1], s[1]); else m.push([s[0], s[1]]); } out.set(k, m); }
  return out; }
const shapeCols = (sh) => sh.stl ? columnsOfMesh(readSTL(sh.stl)) : sh.box ? columnsOfBox(toPrint(sh.box).map(Math.abs), toPrint(sh.at)) : sh.cylinder ? columnsOfCylinder(sh.cylinder[0], sh.cylinder[1], toPrint(sh.at)) : new Map();

// ---- which parts move: the block, the arm, the microscope, and the rail's own sliding carriage (the rail's second shape) ----
const byId = Object.fromEntries(spec.parts.map((p) => [p.id, p]));
const SOLIDS = {}; /* id -> { name, cols, moves } */
const NAMES = { slider: "Rail's sliding carriage (bought part)", 'rail-steel': 'Steel rail (bought part)', desk: 'The desk' };
for (const p of spec.parts) {
  if (p.id === 'rail') { SOLIDS['rail-steel'] = { name: NAMES['rail-steel'], cols: shapeCols(p.shapes[0]), moves: false }; SOLIDS.slider = { name: NAMES.slider, cols: shapeCols(p.shapes[1]), moves: true }; continue; }
  SOLIDS[p.id] = { name: p.name, cols: union(p.shapes.map(shapeCols)), moves: ['carriage', 'arm', 'scope'].includes(p.id) };
}
const ids = Object.keys(SOLIDS), MOVING = ids.filter((k) => SOLIDS[k].moves), FIXED = ids.filter((k) => !SOLIDS[k].moves);
const bounds = (cols) => { let z0 = 1e9, z1 = -1e9; for (const iv of cols.values()) { z0 = Math.min(z0, iv[0][0]); z1 = Math.max(z1, iv[iv.length - 1][1]); } return [z0, z1]; };
for (const k of ids) SOLIDS[k].z = bounds(SOLIDS[k].cols);

// the overlap volume (mm^3) of part a moved up by dz with part b where it stands
function overlap(a, b, dz) { let s = 0; const A = SOLIDS[a].cols, B = SOLIDS[b].cols, small = A.size < B.size ? A : B, big = small === A ? B : A;
  for (const [k, ia] of small) { const ib = big.get(k); if (!ib) continue; const P = small === A ? ia : ib, Q = small === A ? ib : ia, dp = small === A ? dz : 0, dq = small === A ? 0 : dz;
    let i = 0, j = 0; while (i < P.length && j < Q.length) { const lo = Math.max(P[i][0] + dp, Q[j][0] + dq), hi = Math.min(P[i][1] + dp, Q[j][1] + dq); if (hi > lo) s += hi - lo; if (P[i][1] + dp < Q[j][1] + dq) i++; else j++; } }
  return s * CELL * CELL; }

// ---- the parts as the model shows them (no move): what already overlaps. These are fits (a boss in a tube) or places the by-eye assembly is a little off ----
const round = (n, d = 1) => Math.round(n * 10 ** d) / 10 ** d;
const rest = [];
for (let x = 0; x < ids.length; x++) for (let y = x + 1; y < ids.length; y++) { const v = overlap(ids[x], ids[y], 0); if (v > TOUCH) rest.push({ a: ids[x], b: ids[y], mm3: round(v, 0) }); }
rest.sort((p, q) => q.mm3 - p.mm3);

// ---- the slide: at each height of the block, the new overlap of each moving part with each part that stands still ----
const pairs = []; for (const m of MOVING) for (const f of FIXED) pairs.push([m, f]);
const base0 = Object.fromEntries(pairs.map(([m, f]) => [m + '|' + f, overlap(m, f, 0)]));
const lowest0 = Math.min(...MOVING.map((m) => SOLIDS[m].z[0])); /* mm above the desk: the lowest point of anything that moves */
const LENS = byId.scope.shapes.find((s) => s.opacity), LENS_BOTTOM0 = LENS.at[1] - LENS.cylinder[1] / 2; /* (the microscope's glass tip, its lowest end) */
const RAIL = SOLIDS['rail-steel'].z, SLIDE = SOLIDS.slider.z;
const frames = [];
for (let dz = LO; dz <= HI + 1e-9; dz += STEP) {
  const hits = [];
  for (const [m, f] of pairs) { const extra = overlap(m, f, dz) - base0[m + '|' + f]; if (extra > TOUCH) hits.push({ moving: m, fixed: f, mm3: round(extra, 0) }); }
  if (lowest0 + dz < 0) hits.push({ moving: MOVING.reduce((a, m) => (SOLIDS[m].z[0] < SOLIDS[a].z[0] ? m : a)), fixed: 'desk', mm: round(-(lowest0 + dz)) });
  const offRail = SLIDE[0] + dz < RAIL[0] ? 'below the rail\'s lower end' : SLIDE[1] + dz > RAIL[1] ? 'above the rail\'s upper end' : '';
  frames.push({ dz: round(dz), lens_mm: round(LENS_BOTTOM0 + dz), hits, offRail });
}
const free = (f) => !f.hits.length && !f.offRail;
const i0 = frames.findIndex((f) => Math.abs(f.dz) < 1e-9);
let up = i0, down = i0; while (up + 1 < frames.length && free(frames[up + 1])) up++; while (down - 1 >= 0 && free(frames[down - 1])) down--;
const stopper = (f) => f ? (f.hits.length ? f.hits.map((h) => (SOLIDS[h.moving] ? SOLIDS[h.moving].name : h.moving) + ' meets ' + (SOLIDS[h.fixed] ? SOLIDS[h.fixed].name : NAMES[h.fixed] || h.fixed)) : ['the sliding carriage runs ' + f.offRail]) : ['(end of the range tried)'];
// beyond the first stop, what else would be met, and from what move (so that a fix of the first stop shows what comes next)
const nextStops = (dir) => { const seen = new Map(); for (let i = dir > 0 ? up + 1 : down - 1; i >= 0 && i < frames.length; i += dir) { const f = frames[i];
  f.hits.forEach((h) => { const k = h.moving + '|' + h.fixed; if (!seen.has(k)) seen.set(k, { moving: h.moving, fixed: h.fixed, from_dz_mm: f.dz }); });
  if (f.offRail && !seen.has('rail-end')) seen.set('rail-end', { moving: 'slider', fixed: 'rail-end', from_dz_mm: f.dz }); }
  return [...seen.values()].map((s) => ({ ...s, what: (SOLIDS[s.moving] || {}).name + ' / ' + ((SOLIDS[s.fixed] || {}).name || NAMES[s.fixed] || (s.fixed === 'rail-end' ? 'the end of the rail' : s.fixed)) })); };

const result = {
  about: 'The assembled robotic microscope: the rail block slid up and down its rail, with the arm and the microscope on it. dz is the move from where the model shows the block (mm, up positive). Worked out by examples/microscope-sim/sim_rail.cjs from models/robotic-microscope-assembled.',
  units: { dz: 'mm', lens_mm: 'mm above the desk', mm3: 'cubic millimetres of new overlap', cell: 'mm' },
  cell_mm: CELL, step_mm: STEP, touch_mm3: TOUCH,
  moving: MOVING.map((k) => ({ id: k, name: SOLIDS[k].name })), fixed: FIXED.map((k) => ({ id: k, name: SOLIDS[k].name })),
  rail_mm: RAIL.map((n) => round(n)), slider_mm: SLIDE.map((n) => round(n)), lens_bottom_at_rest_mm: round(LENS_BOTTOM0),
  travel: { down_mm: round(frames[down].dz), up_mm: round(frames[up].dz), total_mm: round(frames[up].dz - frames[down].dz),
    lens_lowest_mm: frames[down].lens_mm, lens_highest_mm: frames[up].lens_mm,
    stops_going_down: stopper(frames[down - 1]), stops_going_up: stopper(frames[up + 1]),
    rail_alone_allows_mm: [round(RAIL[0] - SLIDE[0]), round(RAIL[1] - SLIDE[1])] },
  beyond_down: nextStops(-1), beyond_up: nextStops(1),
  rest_overlaps: rest.map((r) => ({ ...r, what: (SOLIDS[r.a].name) + ' / ' + (SOLIDS[r.b].name) })),
  frames: frames.map((f) => ({ dz: f.dz, lens: f.lens_mm, hit: f.hits.map((h) => h.moving + '>' + h.fixed + (h.mm3 != null ? ':' + h.mm3 : ':' + h.mm + 'mm')), off: f.offRail || undefined })),
};
fs.writeFileSync(path.join(__dirname, 'sim-rail.json'), JSON.stringify(result, null, 1) + '\n');
const t = result.travel;
console.log('free travel from where the model shows it: down ' + t.down_mm + ' mm, up ' + t.up_mm + ' mm (' + t.total_mm + ' mm in all)');
console.log('  stopped going down by: ' + t.stops_going_down.join('; '));
console.log('  stopped going up by:   ' + t.stops_going_up.join('; '));
console.log('  lens tip above the desk: ' + t.lens_lowest_mm + ' to ' + t.lens_highest_mm + ' mm (at rest ' + result.lens_bottom_at_rest_mm + ' mm)');
console.log('  the rail alone would allow: ' + t.rail_alone_allows_mm.join(' to ') + ' mm');
