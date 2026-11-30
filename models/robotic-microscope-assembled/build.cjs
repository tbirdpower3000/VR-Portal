// Puts seven of the robotic microscope's pieces together, by eye, from the owner's photographs of the built stand
// (30 Nov 2026). It is an approximation: the pieces are real (read from the kit and the arm), where they sit is a
// reading of the photographs and of how the pieces fit (32 mm bosses 82.6 mm apart; tubes of 33 mm bore stand on them).
//   node models/robotic-microscope-assembled/build.cjs        (from the top of the repository)
// Each piece is moved in the print files' own axes (z up, millimetres) and written out again; model.json sets them
// upright for the viewer. To change where a piece sits, change its line in PLACE below and run this again.
const fs = require('fs'), path = require('path'), HERE = __dirname, M = path.join(HERE, '..');
const read = (f) => { const b = fs.readFileSync(path.join(M, f)), n = b.readUInt32LE(80), v = new Float32Array(n * 9); for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) v[t * 9 + k] = b.readFloatLE(84 + t * 50 + 12 + k * 4); return v; };
const box = (v) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < v.length; i++) { lo[i % 3] = Math.min(lo[i % 3], v[i]); hi[i % 3] = Math.max(hi[i % 3], v[i]); } return { lo, hi, mid: lo.map((l, i) => (l + hi[i]) / 2) }; };
const write = (name, v) => { const n = v.length / 9, b = Buffer.alloc(84 + n * 50); b.write('robotic microscope, put together by eye: ' + name, 0); b.writeUInt32LE(n, 80); for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) b.writeFloatLE(v[t * 9 + k], 84 + t * 50 + 12 + k * 4); fs.writeFileSync(path.join(HERE, name + '.stl'), b); };
const move = (v, f) => { const o = new Float32Array(v.length); for (let i = 0; i < v.length; i += 3) { const p = f(v[i], v[i + 1], v[i + 2]); o[i] = p[0]; o[i + 1] = p[1]; o[i + 2] = p[2]; } return o; };
const SPACING = 82.6, HALF = SPACING / 2, PLATE = 11, COLUMN = 343, CARRIAGE_Z = 180, ARM_Z = 150;
// Where things are, once built: x across (the two columns at -41.3 and +41.3), y from back to front (the forked legs
// and the arm reach toward -y, toward the sample), z up from the desk.
const PLACE = {
  // the forked foot: its two bosses, upward, centred on the origin; its legs reach forward along the desk
  base: () => { const v = read('robotic-microscope/part-02.stl'); return move(v, (x, y, z) => [x - 363.9, y - 157.9, z]); },
  // the two columns: a tube over each boss, standing on the plate
  'column-left': () => { const v = read('robotic-microscope/part-12.stl'), b = box(v); return move(v, (x, y, z) => [x - b.mid[0] - HALF, y - b.mid[1], z - b.lo[2] + PLATE]); },
  'column-right': () => { const v = read('robotic-microscope/part-13.stl'), b = box(v); return move(v, (x, y, z) => [x - b.mid[0] + HALF, y - b.mid[1], z - b.lo[2] + PLATE]); },
  // the forked plate at the top: turned over, so its bosses go down into the tops of the tubes, legs still forward
  top: () => { const v = read('robotic-microscope/part-03.stl'); return move(v, (x, y, z) => [-(x - 115), y - 393.8, PLATE + COLUMN + 12 - z]); },
  // the block that rides up and down between the columns: stood on end, half way up
  carriage: () => { const v = read('robotic-microscope-arm/part-02.stl'), b = box(v); return move(v, (x, y, z) => [x - b.mid[0], -(z - b.mid[2]), y - b.mid[1] + CARRIAGE_Z]); },
  // the arm: its thick end in the carriage, reaching forward over the legs, the square hole at its tip. Turned over
  // (the owner, 30 Nov 2026: "the arm is rotated the other way"; upside down): its flat face up, its slope beneath, like a shelf bracket
  arm: () => { const v = read('robotic-microscope-arm/part-01.stl'), b = box(v); return move(v, (x, y, z) => [-(x - b.mid[0]), y - b.hi[1], b.hi[2] - z + ARM_Z]); },
};
Object.keys(PLACE).forEach((k) => write(k, PLACE[k]()));
const arm = box(PLACE.arm()), TIP_Y = arm.lo[1] + 15;
const stl = (f) => ({ stl: f + '.stl', turn: [-90, 0, 0] });
const model = { title: 'Microscope, assembled (approx.)', unit: 'mm', size: 0.55, parts: [
  { id: 'base', name: 'Forked foot', colour: '#5f7fa3', move: [0, -70, 0], about: 'Stands on the desk. Its two legs reach forward either side of the sample; a tube stands on each of its two bosses.', spec: '', shapes: [stl('base')] },
  { id: 'column-left', name: 'Column, left (343 mm)', colour: '#8a939e', move: [-70, 0, 0], about: 'A tube of 33 mm bore that stands over the foot\'s boss.', spec: '', shapes: [stl('column-left')] },
  { id: 'column-right', name: 'Column, right (343 mm)', colour: '#8a939e', move: [70, 0, 0], about: 'The second column. The carriage rides between the two.', spec: '', shapes: [stl('column-right')] },
  { id: 'top', name: 'Forked top plate', colour: '#5f7fa3', move: [0, 110, 0], about: 'Turned over, its bosses go down into the tops of the columns and hold them the right distance apart.', spec: '', shapes: [stl('top')] },
  { id: 'carriage', name: 'Carriage block', colour: '#c2703a', move: [0, 0, -100], about: 'Rides up and down between the columns and carries the arm. Its height here is a guess: it is the part that moves.', spec: '', shapes: [stl('carriage')] },
  { id: 'arm', name: 'Arm link, 209 mm', colour: '#c2703a', move: [0, 30, 130], about: 'Reaches forward from the carriage. The microscope sits in the square hole at its tip.', spec: '', shapes: [stl('arm')] },
  { id: 'scope', name: 'Digital microscope (bought part)', colour: '#333a44', move: [0, -30, 240], about: 'A stand-in shape, not a print: the USB microscope the arm holds, looking down at the sample.', spec: 'not printed', shapes: [{ cylinder: [16, 115], at: [0, ARM_Z - 5, -TIP_Y] }, { cylinder: [19, 22], at: [0, ARM_Z - 70, -TIP_Y], colour: '#9fb4cc', opacity: 0.55 }] },
] };
fs.writeFileSync(path.join(HERE, 'model.json'), JSON.stringify(model, null, 1) + '\n');
console.log('wrote ' + Object.keys(PLACE).length + ' pieces and model.json; the arm tip is ' + Math.round(-TIP_Y) + ' mm in front of the columns, the top plate at ' + (PLATE + COLUMN + 12) + ' mm');
