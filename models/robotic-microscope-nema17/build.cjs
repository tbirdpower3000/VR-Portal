// The assembled microscope with its lift motor (18 Dec 2026): the stand of ../robotic-microscope-assembled, with the
// owner's new foot from Fusion ("micrscope base" v19: the forked foot with a square NEMA 17 plate at its back), a NEMA 17
// motor on that plate, and a GT2 belt that lifts the rail block.
//   node models/robotic-microscope-nema17/build.cjs [lift in mm]        (from the top of the repository)
// The older model is read, never written: its placed pieces are copied here, the block, arm and microscope raised by LIFT.
// Axes as in that model's build: x across, y from back to front (the legs reach toward -y), z up from the desk, mm.
const fs = require('fs'), path = require('path'), HERE = __dirname, OLD = path.join(HERE, '..', 'robotic-microscope-assembled');
const read = (f) => { const b = fs.readFileSync(f), n = b.readUInt32LE(80), v = new Float32Array(n * 9); for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) v[t * 9 + k] = b.readFloatLE(84 + t * 50 + 12 + k * 4); return v; };
const box = (v) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < v.length; i++) { lo[i % 3] = Math.min(lo[i % 3], v[i]); hi[i % 3] = Math.max(hi[i % 3], v[i]); } return { lo, hi, mid: lo.map((l, i) => (l + hi[i]) / 2) }; };
const write = (name, v) => { const n = v.length / 9, b = Buffer.alloc(84 + n * 50); b.write('robotic microscope with lift motor: ' + name, 0); b.writeUInt32LE(n, 80); for (let t = 0; t < n; t++) for (let k = 0; k < 9; k++) b.writeFloatLE(v[t * 9 + k], 84 + t * 50 + 12 + k * 4); fs.writeFileSync(path.join(HERE, name + '.stl'), b); };
const move = (v, f) => { const o = new Float32Array(v.length); for (let i = 0; i < v.length; i += 3) { const p = f(v[i], v[i + 1], v[i + 2]); o[i] = p[0]; o[i + 1] = p[1]; o[i + 2] = p[2]; } return o; };

// The drive. Measured by the owner (18 Dec 2026): 1000 full steps lifted the block about 200 mm, so 0.2 mm a full step,
// 40 mm a turn: a GT2 belt (2 mm pitch) on a 20-tooth pulley. LIFT is how far the block is up from the bottom (zero).
const STEPS_PER_TURN = 200, TEETH = 20, PITCH = 2, MM_PER_TURN = TEETH * PITCH, MM_PER_STEP = MM_PER_TURN / STEPS_PER_TURN;
const TRAVEL = 188, LIFT = Math.max(0, Math.min(TRAVEL, Number(process.argv[2] || 0)));
const PULLEY_R = TEETH * PITCH / Math.PI / 2; /* (pitch radius, 6.37 mm) */

// The new foot, as exported from Fusion: the old foot's shape exactly (Body12 there = the kit's part-01, 230.9 x 187.6 x 42)
// with a plate 40 wide, 54 tall and 7.5 thick standing at its back edge. Its holes, measured from the export: a 24.4 mm
// centre hole 34 mm above the desk, and four 4 mm holes on a 32 mm square. A NEMA 17's are on a 31 mm square, so the
// holes were moved (18 Dec 2026, the owner: "can we fix the hole spacing"): blender_fix_holes.py fills them and cuts them
// again at 15.5 mm either way of the centre hole. The Fusion design itself is unchanged; this file is the fixed copy.
const foot = read(path.join(HERE, 'foot-with-motor-plate.31mm.stl')), fb = box(foot), oldFoot = box(read(path.join(OLD, 'base.stl')));
const DX = oldFoot.mid[0] - fb.mid[0], DY = oldFoot.hi[1] - 944.48, DZ = -fb.lo[2]; /* (944.48: the Fusion y of the foot's own back edge, where the plate starts) */
write('base', move(foot, (x, y, z) => [x + DX, y + DY, z + DZ]));
const PLATE_X = 1011.21 + DX, PLATE_FRONT = 944.48 + DY, PLATE_BACK = 951.98 + DY, HOLE_Z = 22 + DZ;

// The motor sits behind the plate, its shaft forward through the centre hole (in front there is no room: the rail runs
// there). A 42.3 mm NEMA 17, 48 mm long; 24 mm of 5 mm shaft. The pulley sits on the shaft in front of the plate; the
// belt runs straight up from it to an idler under the bridge, and one side of it is clamped to the rail block.
const MOTOR = 42.3, MOTOR_L = 48, SHAFT = 24, BELT_Y = PLATE_FRONT - 11, IDLER_Z = 296, OLD_LOW = 90, BLOCK_LOW = 75;
// Zero (the block's bottom) is set 15 mm under where the older model showed the block: there the microscope's tip is
// 5 mm over the desk. In this by-eye model the block then meets the idler after ROOM mm, less than the owner's ~200 mm
// on the real stand, so the heights here are short by about that much; LIFT is held to ROOM.
const ROOM = IDLER_Z - 8 - (BLOCK_LOW + 45), SHOWN = Math.min(LIFT, ROOM), SHIFT = BLOCK_LOW - OLD_LOW + SHOWN;
['column-left', 'column-right', 'bridge', 'support-left', 'support-right', 'crown'].forEach((k) => write(k, read(path.join(OLD, k + '.stl'))));
const up = (v) => move(v, (x, y, z) => [x, y, z + SHIFT]);
write('carriage', up(read(path.join(OLD, 'carriage.stl'))));
write('arm', up(read(path.join(OLD, 'arm.stl'))));
const block = box(read(path.join(HERE, 'carriage.stl'))), bridge = box(read(path.join(HERE, 'bridge.stl')));

// Model coordinates for shapes (the print files are turned -90 about x by the viewer): (x, y, z) here is (x, z, -y) there.
const at = (x, y, z) => [+x.toFixed(2), +z.toFixed(2), +(-y).toFixed(2)];
const LIE = [90, 0, 0]; /* (a cylinder turned to lie front to back, along the shaft) */
const old = JSON.parse(fs.readFileSync(path.join(OLD, 'model.json'), 'utf8'));
const part = (id) => JSON.parse(JSON.stringify(old.parts.find((p) => p.id === id)));
const rail = part('rail'); rail.shapes[1].at[1] += SHIFT; /* (the rail's own sliding carriage rides with the block) */
const scope = part('scope'); scope.shapes.forEach((s) => { s.at[1] += SHIFT; });
const strand = (x) => ({ box: [1.4, IDLER_Z - HOLE_Z, 6], at: at(x, BELT_Y, (HOLE_Z + IDLER_Z) / 2) });
const CLAMP_X = PLATE_X - PULLEY_R - 0.7, BLOCK_MID_Z = BLOCK_LOW + SHOWN + 22.5;
const stl = (f) => ({ stl: f + '.stl', turn: [-90, 0, 0] });
const model = { title: 'Microscope with lift motor', unit: 'mm', size: 0.55, parts: [
  { id: 'base', name: 'Forked foot with motor plate', colour: '#5f7fa3', move: [0, -70, 0], about: 'The owner\'s new foot from Fusion: the forked foot with a square plate at its back for a NEMA 17. Its four screw holes are on a 31 mm square, as a NEMA 17\'s are (moved from 32 mm in Fusion).', spec: 'plate 40 x 54 x 7.5 mm; centre hole 24.4 mm', shapes: [stl('base')] },
  part('column-left'), part('column-right'), part('bridge'), part('support-left'), part('support-right'), part('crown'), rail,
  { id: 'motor', name: 'Lift motor, NEMA 17 (bought part)', colour: '#2b2f35', move: [0, -30, -90], about: 'A stand-in shape, not a print: the Y motor, behind the plate, its shaft forward through the centre hole. Zero is the block at the bottom.', spec: `${MM_PER_STEP} mm a full step, ${1 / MM_PER_STEP} steps a mm (full steps)`, shapes: [
    { box: [MOTOR, MOTOR, MOTOR_L], at: at(PLATE_X, PLATE_BACK + MOTOR_L / 2, HOLE_Z) },
    { box: [MOTOR - 6, MOTOR - 6, 1], at: at(PLATE_X, PLATE_BACK + MOTOR_L + 0.5, HOLE_Z), colour: '#9aa3ad' },
    { cylinder: [11, 2], at: at(PLATE_X, PLATE_BACK - 1, HOLE_Z), turn: LIE, colour: '#9aa3ad' },
    { cylinder: [2.5, SHAFT], at: at(PLATE_X, PLATE_BACK - SHAFT / 2, HOLE_Z), turn: LIE, colour: '#c9ced4' },
    { box: [16, 10, 8], at: at(PLATE_X, PLATE_BACK + MOTOR_L - 4, HOLE_Z + MOTOR / 2 + 5), colour: '#e8e2d4' }] },
  { id: 'belt', name: 'Belt drive, GT2 (bought parts)', colour: '#1c1c1c', move: [0, 0, -60], about: 'Stand-in shapes: a 20-tooth pulley on the motor shaft, a 6 mm GT2 belt up to an idler under the bridge, and a clamp tying one side of the belt to the rail block. The other side passes the block: it needs a slot there.', spec: `${MM_PER_TURN} mm a turn; travel ${TRAVEL} mm`, shapes: [
    { cylinder: [PULLEY_R, 7], at: at(PLATE_X, BELT_Y, HOLE_Z), turn: LIE, colour: '#c9ced4' },
    { cylinder: [PULLEY_R + 2, 1], at: at(PLATE_X, BELT_Y - 4, HOLE_Z), turn: LIE, colour: '#c9ced4' },
    { cylinder: [PULLEY_R + 2, 1], at: at(PLATE_X, BELT_Y + 4, HOLE_Z), turn: LIE, colour: '#c9ced4' },
    { cylinder: [8, 7], at: at(PLATE_X, BELT_Y, IDLER_Z), turn: LIE, colour: '#c9ced4' },
    { box: [24, 10, 12], at: at(PLATE_X, BELT_Y, IDLER_Z + 9), colour: '#5f7fa3' },
    strand(PLATE_X - PULLEY_R - 0.7), strand(PLATE_X + PULLEY_R + 0.7),
    { box: [12, 16, 14], at: at(CLAMP_X - 3, BELT_Y, BLOCK_MID_Z), colour: '#c2703a' }] },
  part('carriage'), part('arm'), scope,
] };
model.parts.find((p) => p.id === 'carriage').about = 'Lies front to back between the columns, the rail in the stepped slot at its front end. The belt clamp lifts it; shown ' + SHOWN + ' mm up from the bottom.';
fs.writeFileSync(path.join(HERE, 'model.json'), JSON.stringify(model, null, 1) + '\n');
console.log(JSON.stringify({ lift: SHOWN, room: ROOM, mmPerStep: MM_PER_STEP, plateCentreX: +PLATE_X.toFixed(2), holeZ: HOLE_Z, plateY: [+PLATE_FRONT.toFixed(2), +PLATE_BACK.toFixed(2)], beltY: +BELT_Y.toFixed(2),
  blockTop: +block.hi[2].toFixed(1), bridgeBottom: +bridge.lo[2].toFixed(1), blockBottom: +block.lo[2].toFixed(1), roomAboveBlockAtZero: +(Math.min(bridge.lo[2], IDLER_Z - 8) - (block.hi[2] - SHOWN)).toFixed(1), clearOfPulleyAtZero: +(block.lo[2] - SHOWN - (HOLE_Z + PULLEY_R + 2)).toFixed(1) }));
