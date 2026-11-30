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
// The owner's second photograph (looking down the columns, 30 Nov 2026) put three things right: the plate on top is
// the rectangular one with a boss showing above and its square post hanging down; a 343 mm rail runs from that post
// down between the columns; and the arm sits low, on the block at the rail's lower end.
const SPACING = 82.6, HALF = SPACING / 2, PLATE = 11, COLUMN = 343, ARM_Z = 90, CARRIAGE_Z = ARM_Z + 22, RAIL = 343;
// Where things are, once built: x across (the two columns at -41.3 and +41.3), y from back to front (the forked legs
// and the arm reach toward -y, toward the sample), z up from the desk.
const PLACE = {
  // the forked foot: its two bosses, upward, centred on the origin; its legs reach forward along the desk
  base: () => { const v = read('robotic-microscope/part-02.stl'); return move(v, (x, y, z) => [x - 363.9, y - 157.9, z]); },
  // the two columns: a tube over each boss, standing on the plate
  'column-left': () => { const v = read('robotic-microscope/part-12.stl'), b = box(v); return move(v, (x, y, z) => [x - b.mid[0] - HALF, y - b.mid[1], z - b.lo[2] + PLATE]); },
  'column-right': () => { const v = read('robotic-microscope/part-13.stl'), b = box(v); return move(v, (x, y, z) => [x - b.mid[0] + HALF, y - b.mid[1], z - b.lo[2] + PLATE]); },
  // the plate at the top: the rectangular one, turned over. Its two bosses go down into the tops of the tubes, two
  // more show above, and its square post hangs down between the columns for the rail to bolt to
  top: () => { const v = read('robotic-microscope/part-09.stl'); return move(v, (x, y, z) => [-(x - 227.25), y - 539.8, PLATE + COLUMN + 20 - z]); },
  // the block that rides up and down between the columns: stood on end, half way up
  carriage: () => { const v = read('robotic-microscope-arm/part-02.stl'), b = box(v); return move(v, (x, y, z) => [x - b.mid[0], -(z - b.mid[2]), y - b.mid[1] + CARRIAGE_Z]); },
  // the arm: its thick end in the carriage, reaching forward over the legs, the square hole at its tip. Turned over
  // (the owner, 30 Nov 2026: "the arm is rotated the other way"; upside down): its flat face up, its slope beneath, like a shelf bracket
  arm: () => { const v = read('robotic-microscope-arm/part-01.stl'), b = box(v); return move(v, (x, y, z) => [-(x - b.mid[0]), y - b.hi[1] - 22.5, b.hi[2] - z + ARM_Z]); },
};
Object.keys(PLACE).forEach((k) => write(k, PLACE[k]()));
const arm = box(PLACE.arm()), TIP_Y = arm.lo[1] + 15, TOP = ARM_Z + 45; /* (the top face of the arm) */
const stl = (f) => ({ stl: f + '.stl', turn: [-90, 0, 0] });
const model = { title: 'Microscope, assembled (approx.)', unit: 'mm', size: 0.55, parts: [
  { id: 'base', name: 'Forked foot', colour: '#5f7fa3', move: [0, -70, 0], about: 'Stands on the desk. Its two legs reach forward either side of the sample; a tube stands on each of its two bosses.', spec: '', shapes: [stl('base')] },
  { id: 'column-left', name: 'Column, left (343 mm)', colour: '#8a939e', move: [-70, 0, 0], about: 'A tube of 33 mm bore that stands over the foot\'s boss.', spec: '', shapes: [stl('column-left')] },
  { id: 'column-right', name: 'Column, right (343 mm)', colour: '#8a939e', move: [70, 0, 0], about: 'The second column. The carriage rides between the two.', spec: '', shapes: [stl('column-right')] },
  { id: 'top', name: 'Top plate with rail post', colour: '#5f7fa3', move: [0, 110, 0], about: 'Its bosses go down into the tops of the columns and hold them the right distance apart. The square post hanging from it carries the rail.', spec: '', shapes: [stl('top')] },
  { id: 'rail', name: 'Linear rail, 343 mm (bought part)', colour: '#b8bec6', move: [0, 40, -110], about: 'A stand-in shape, not a print: the steel rail the carriage slides on, from the top plate\'s post down between the columns.', spec: 'not printed; 343 mm long', shapes: [{ box: [12, RAIL, 8], at: [0, PLATE + RAIL / 2, 11.5] }] },
  { id: 'carriage', name: 'Carriage block', colour: '#c2703a', move: [0, 0, 90], about: 'Rides up and down the rail between the columns and carries the arm. Shown low, as in the owner\'s photograph: it is the part that moves.', spec: '', shapes: [stl('carriage')] },
  { id: 'arm', name: 'Arm link, 209 mm', colour: '#c2703a', move: [0, 0, 200], about: 'Reaches forward from the carriage, flat face up. The microscope sits in the square hole at its tip.', spec: '', shapes: [stl('arm')] },
  { id: 'scope', name: 'Digital microscope (bought part)', colour: '#22262c', move: [0, 60, 300], about: 'A stand-in shape, not a print: the 4.3 inch LCD microscope the arm holds. Its screen sits on the arm, its barrel goes down through the square hole to look at the sample.', spec: 'not printed', shapes: [
    { box: [105, 20, 78], at: [0, TOP + 10, -TIP_Y] }, { box: [88, 1, 52], at: [0, TOP + 20.5, -TIP_Y - 6], colour: '#0b0d10' },
    { cylinder: [16, 95], at: [0, TOP - 47.5, -TIP_Y] }, { cylinder: [17.5, 22], at: [0, TOP - 58, -TIP_Y], colour: '#b8bec6' }, { cylinder: [15, 20], at: [0, TOP - 105, -TIP_Y], colour: '#cfe3f5', opacity: 0.5 }] },
] };
fs.writeFileSync(path.join(HERE, 'model.json'), JSON.stringify(model, null, 1) + '\n');
console.log('wrote ' + Object.keys(PLACE).length + ' pieces and model.json; the arm tip is ' + Math.round(-TIP_Y) + ' mm in front of the columns, the top plate\'s upper bosses reach ' + (PLATE + COLUMN + 20) + ' mm');
