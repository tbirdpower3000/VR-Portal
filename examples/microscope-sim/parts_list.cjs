// The parts list of the assembled robotic microscope, read from the model's own files: what each part is, whether it
// is printed or bought, which print file it comes from, its size, and the solid volume of each printed part.
//   node examples/microscope-sim/parts_list.cjs        (writes parts-list.json and parts-list.csv beside it)
// Sizes are the part's box as it is printed (x by y by z of its own print file), in millimetres. Volume is worked
// out from the print file's triangles (cm^3): the plastic in it if printed solid. A real print uses less: walls and
// infill, set in the slicer. The weight shown is that solid volume in PLA (1.24 g/cm^3), the most it could weigh.
'use strict';
const fs = require('fs'), path = require('path');
const M = path.join(__dirname, '..', '..', 'models');
const read = (f) => { const b = fs.readFileSync(path.join(M, f)), n = b.readUInt32LE(80), v = new Float64Array(n * 9);
  for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) v[t * 9 + k] = b.readFloatLE(84 + t * 50 + 12 + k * 4); return v; };
const measure = (f) => { const v = read(f), lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; let vol = 0;
  for (let i = 0; i < v.length; i++) { lo[i % 3] = Math.min(lo[i % 3], v[i]); hi[i % 3] = Math.max(hi[i % 3], v[i]); }
  for (let t = 0; t < v.length; t += 9) { /* (each triangle with the origin makes a small pyramid; their signed volumes add up to the solid's) */
    vol += (v[t] * (v[t + 4] * v[t + 8] - v[t + 5] * v[t + 7]) - v[t + 1] * (v[t + 3] * v[t + 8] - v[t + 5] * v[t + 6]) + v[t + 2] * (v[t + 3] * v[t + 7] - v[t + 4] * v[t + 6])) / 6; }
  const size = lo.map((l, i) => Math.round((hi[i] - l) * 10) / 10).sort((a, b) => b - a);
  return { size, cm3: Math.round(Math.abs(vol) / 100) / 10 }; };
const PLA = 1.24; /* g/cm^3 */

// what goes into the assembled stand (models/robotic-microscope-assembled/build.cjs says which print file is which)
const USED = [
  { part: 'Forked foot', file: 'robotic-microscope/part-01.stl', kit: 'Plate 1', job: 'Stands on the desk; the two columns stand on its bosses' },
  { part: 'Column, left', file: 'robotic-microscope/part-12.stl', kit: 'Post, 343 mm', job: 'Tube from the foot to the bridge plate' },
  { part: 'Column, right', file: 'robotic-microscope/part-13.stl', kit: 'Post, 343 mm', job: 'Tube from the foot to the bridge plate' },
  { part: 'Bridge plate with rail post', file: 'robotic-microscope/part-09.stl', kit: 'Piece 2', job: 'Across the column tops; its post holds the top of the rail' },
  { part: 'Support, left', file: 'robotic-microscope/part-19.stl', kit: 'Post, 100 mm', job: 'Short tube holding up the crown' },
  { part: 'Support, right', file: 'robotic-microscope/part-20.stl', kit: 'Post, 100 mm', job: 'Short tube holding up the crown' },
  { part: 'Forked crown', file: 'robotic-microscope/part-02.stl', kit: 'Plate 2', job: 'The top plate, turned over on the supports' },
  { part: 'Rail block', file: 'robotic-microscope-arm/part-02.stl', kit: 'Arm link, 108 mm', job: 'Slides on the rail and carries the arm' },
  { part: 'Arm', file: 'robotic-microscope-arm/part-01.stl', kit: 'Arm link, 209 mm', job: 'Reaches forward; holds the microscope in its square hole' },
];
const BOUGHT = [
  { part: 'Linear rail', qty: 1, size: '343 mm long (12 mm wide in the model)', job: 'The steel rail the block slides on', note: 'size from the model; the rail\'s make is not known' },
  { part: 'Rail carriage', qty: 1, size: 'about 27 x 40 x 12 mm in the model', job: 'Runs on the rail; the block is fixed to it', note: 'comes with the rail; its size here is a stand-in' },
  { part: 'Digital microscope, 4.3 inch screen', qty: 1, size: 'about 105 x 78 mm screen, 32 mm barrel in the model', job: 'Sits in the arm\'s square hole', note: 'make and model not known; its shape here is a stand-in' },
];
const kit = JSON.parse(fs.readFileSync(path.join(M, 'robotic-microscope', 'model.json'), 'utf8'));
const usedFiles = new Set(USED.map((u) => u.file));
const SPARE = kit.parts.map((p) => ({ part: p.name, file: 'robotic-microscope/' + p.shapes[0].stl })).filter((p) => !usedFiles.has(p.file));

const printed = USED.map((u, i) => { const m = measure(u.file); return { n: i + 1, ...u, qty: 1, size_mm: m.size, solid_cm3: m.cm3, max_pla_g: Math.round(m.cm3 * PLA) }; });
const spare = SPARE.map((s) => { const m = measure(s.file); return { ...s, size_mm: m.size, solid_cm3: m.cm3 }; });
const total = printed.reduce((a, p) => a + p.solid_cm3, 0);
const out = {
  about: 'Parts of the assembled robotic microscope (models/robotic-microscope-assembled), read from the print files by examples/microscope-sim/parts_list.cjs. Sizes are each part\'s print box, largest first, in mm. solid_cm3 is the plastic if printed solid; max_pla_g is that in PLA (1.24 g/cm3), the most it could weigh. Screws, nuts and glue are not in the model and are not listed.',
  printed, bought: BOUGHT, spare_kit_parts: spare,
  totals: { printed_parts: printed.length, bought_parts: BOUGHT.length, solid_cm3: Math.round(total * 10) / 10, max_pla_g: Math.round(total * PLA) },
};
fs.writeFileSync(path.join(__dirname, 'parts-list.json'), JSON.stringify(out, null, 1) + '\n');
const q = (s) => '"' + String(s).replace(/"/g, '""') + '"';
const rows = [['#', 'Part', 'Printed or bought', 'Qty', 'Size (mm)', 'Solid volume (cm3)', 'Most PLA if solid (g)', 'Print file', 'Kit name', 'What it does']];
printed.forEach((p) => rows.push([p.n, p.part, 'printed', 1, p.size_mm.join(' x '), p.solid_cm3, p.max_pla_g, p.file, p.kit, p.job]));
BOUGHT.forEach((b, i) => rows.push([printed.length + i + 1, b.part, 'bought', b.qty, b.size, '', '', '', '', b.job + ' (' + b.note + ')']));
rows.push(['', 'Total printed', '', printed.length, '', out.totals.solid_cm3, out.totals.max_pla_g, '', '', '']);
fs.writeFileSync(path.join(__dirname, 'parts-list.csv'), rows.map((r) => r.map(q).join(',')).join('\r\n') + '\r\n');
console.table(printed.map((p) => ({ part: p.part, size: p.size_mm.join(' x '), cm3: p.solid_cm3, g: p.max_pla_g })));
console.log('total printed:', out.totals, '\nkit parts not used in this stand:', spare.map((s) => s.part).join(', '));
