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
// The third photograph ("the intended look, with one support missing") showed the whole of it: two levels. The
// smaller forked plate is the foot; the rectangular plate bridges the tops of the columns; on its two upper bosses
// stand two short supports; and on those sits the large forked plate, turned over, as a crown.
const SPACING = 82.6, HALF = SPACING / 2, PLATE = 12, COLUMN = 343, SUPPORT = 100, ARM_Z = 90, CARRIAGE_Z = ARM_Z + 22, RAIL = 343, RAIL_Z = 40, RAIL_Y = -11.5, SLOT = 12, BLOCK = 108; /* (the rail runs in front of the bridge's post; the block is 108 mm long) */
const BRIDGE = PLATE + COLUMN, DECK = BRIDGE + 12, CROWN = DECK + SUPPORT; /* (the heights of: the columns' tops; the bridge plate's upper face; the supports' tops) */
// Where things are, once built: x across (the two columns at -41.3 and +41.3), y from back to front (the forked legs
// and the arm reach toward -y, toward the sample), z up from the desk.
const PLACE = {
  // the forked foot: its two bosses, upward, centred on the origin; its legs reach forward along the desk
  // (the smaller forked plate, the one with the peg between its bosses that the rail's lower block stands on)
  base: () => { const v = read('robotic-microscope/part-01.stl'); return move(v, (x, y, z) => [x - 115, y - 157.9, z]); },
  // the two columns: a tube over each boss, standing on the plate
  'column-left': () => { const v = read('robotic-microscope/part-12.stl'), b = box(v); return move(v, (x, y, z) => [x - b.mid[0] - HALF, y - b.mid[1], z - b.lo[2] + PLATE]); },
  'column-right': () => { const v = read('robotic-microscope/part-13.stl'), b = box(v); return move(v, (x, y, z) => [x - b.mid[0] + HALF, y - b.mid[1], z - b.lo[2] + PLATE]); },
  // the bridge: the rectangular plate, turned over, across the tops of the columns. Two of its bosses go down into
  // the tubes, two show above for the supports, and its square post hangs down between the columns
  bridge: () => { const v = read('robotic-microscope/part-09.stl'); return move(v, (x, y, z) => [-(x - 227.25), y - 539.8, BRIDGE + 20 - z]); },
  // two short supports, a 100 mm tube over each of the bridge's upper bosses (one was missing in the photograph)
  'support-left': () => { const v = read('robotic-microscope/part-19.stl'), b = box(v); return move(v, (x, y, z) => [x - b.mid[0] - HALF, y - b.mid[1], z - b.lo[2] + DECK]); },
  'support-right': () => { const v = read('robotic-microscope/part-20.stl'), b = box(v); return move(v, (x, y, z) => [x - b.mid[0] + HALF, y - b.mid[1], z - b.lo[2] + DECK]); },
  // the crown: the large forked plate, turned over on top, its bosses down into the supports, its legs forward
  crown: () => { const v = read('robotic-microscope/part-02.stl'); return move(v, (x, y, z) => [-(x - 363.9), y - 157.9, CROWN + 11 - z]); },
  // the block on the rail. It lies along the arm, not on end, and the owner chose its way round from a sheet of
  // eight (30 Nov 2026: "E"), and then said which cut-out takes the rail: the stepped slot. So: the stepped slot is
  // at the front, the rail runs up through it with the rail's own sliding carriage in it, the arm meets the block at
  // that same end, and the big box part of the block reaches back between the columns, behind the rail.
  // SLOT is how far in from the block's front end the middle of the stepped slot is.
  carriage: () => { const v = read('robotic-microscope-arm/part-02.stl'), b = box(v); return move(v, (x, y, z) => [x - b.mid[0], y - b.lo[1] + RAIL_Y - SLOT, z - b.lo[2] + ARM_Z]); },
  // the arm: its thick end in the carriage, reaching forward over the legs, the square hole at its tip. Turned over
  // (the owner, 30 Nov 2026: "the arm is rotated the other way"; upside down): its flat face up, its slope beneath, like a shelf bracket
  arm: () => { const v = read('robotic-microscope-arm/part-01.stl'), b = box(v); return move(v, (x, y, z) => [-(x - b.mid[0]), y - b.hi[1] + RAIL_Y - SLOT + 6, b.hi[2] - z + ARM_Z]); }, /* (its thick end against the block's front end, by the rail) */
};
Object.keys(PLACE).forEach((k) => write(k, PLACE[k]()));
const arm = box(PLACE.arm()), TIP_Y = arm.lo[1] + 15, TOP = ARM_Z + 45; /* (the top face of the arm) */
const stl = (f) => ({ stl: f + '.stl', turn: [-90, 0, 0] });
const model = { title: 'Microscope, assembled (approx.)', unit: 'mm', size: 0.55, parts: [
  { id: 'base', name: 'Forked foot', colour: '#5f7fa3', move: [0, -70, 0], about: 'Stands on the desk. Its two legs reach forward either side of the sample; a column stands on each of its two bosses, and the peg between them takes the rail\'s lower block.', spec: '', shapes: [stl('base')] },
  { id: 'column-left', name: 'Column, left (343 mm)', colour: '#8a939e', move: [-70, 0, 0], about: 'A tube of 33 mm bore that stands over the foot\'s boss.', spec: '', shapes: [stl('column-left')] },
  { id: 'column-right', name: 'Column, right (343 mm)', colour: '#8a939e', move: [70, 0, 0], about: 'The second column. The carriage rides between the two.', spec: '', shapes: [stl('column-right')] },
  { id: 'bridge', name: 'Bridge plate with rail post', colour: '#5f7fa3', move: [0, 90, 0], about: 'Across the tops of the columns: two bosses go down into them, two show above for the supports. The square post hanging from it carries the rail.', spec: '', shapes: [stl('bridge')] },
  { id: 'support-left', name: 'Support, left (100 mm)', colour: '#8a939e', move: [-70, 150, 0], about: 'A short tube over the bridge\'s upper boss, holding up the crown.', spec: '', shapes: [stl('support-left')] },
  { id: 'support-right', name: 'Support, right (100 mm)', colour: '#8a939e', move: [70, 150, 0], about: 'The second support. It was the one missing in the owner\'s photograph.', spec: '', shapes: [stl('support-right')] },
  { id: 'crown', name: 'Forked crown', colour: '#5f7fa3', move: [0, 230, 0], about: 'The large forked plate, turned over on top of the supports, its legs reaching forward above the foot\'s.', spec: '', shapes: [stl('crown')] },
  { id: 'rail', name: 'Linear rail, 343 mm (bought part)', colour: '#b8bec6', move: [0, 40, -110], about: 'Stand-in shapes, not prints: the steel rail running up between the columns and through the bridge, and its sliding carriage, which sits in the block\'s stepped slot.', spec: 'not printed; 343 mm long', shapes: [{ box: [12, RAIL, 8], at: [0, RAIL_Z + RAIL / 2, -RAIL_Y] }, { box: [27, 40, 12], at: [0, ARM_Z + 22.5, -RAIL_Y + 8], colour: '#7d858f' }] }, /* (the second shape is the rail's own sliding carriage, where it sits in the block's stepped slot) */
  { id: 'carriage', name: 'Rail block (carries the arm)', colour: '#c2703a', move: [0, -40, 90], about: 'Lies front to back between the columns. The rail and its sliding carriage sit in the stepped slot at its front end, where the arm also meets it; its big box part reaches back behind the rail. Shown low, as in the owner\'s photograph: it is the part that moves.', spec: '', shapes: [stl('carriage')] },
  { id: 'arm', name: 'Arm link, 209 mm', colour: '#c2703a', move: [0, 0, 200], about: 'Reaches forward from the carriage, flat face up. The microscope sits in the square hole at its tip.', spec: '', shapes: [stl('arm')] },
  { id: 'scope', name: 'Digital microscope (bought part)', colour: '#22262c', move: [0, 60, 300], about: 'A stand-in shape, not a print: the 4.3 inch LCD microscope the arm holds. Its screen sits on the arm, its barrel goes down through the square hole to look at the sample.', spec: 'not printed', shapes: [
    { box: [105, 20, 78], at: [0, TOP + 10, -TIP_Y] }, { box: [88, 1, 52], at: [0, TOP + 20.5, -TIP_Y - 6], colour: '#0b0d10' },
    { cylinder: [16, 95], at: [0, TOP - 47.5, -TIP_Y] }, { cylinder: [17.5, 22], at: [0, TOP - 58, -TIP_Y], colour: '#b8bec6' }, { cylinder: [15, 20], at: [0, TOP - 105, -TIP_Y], colour: '#cfe3f5', opacity: 0.5 }] },
] };
fs.writeFileSync(path.join(HERE, 'model.json'), JSON.stringify(model, null, 1) + '\n');
console.log('wrote ' + Object.keys(PLACE).length + ' pieces and model.json; the arm tip is ' + Math.round(-TIP_Y) + ' mm in front of the columns, the crown\'s top is at ' + (CROWN + 11) + ' mm');
