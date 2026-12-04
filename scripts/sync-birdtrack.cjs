// Brings the BirdTrack library into the engine as a part of v2 (v2/src/parts/42-birdtrack.js), so there is one tracker
// and VR Portal uses it rather than a copy of its own. The library lives in the Bird-Tracking repository
// (https://github.com/tbirdpower3000/Bird-Tracking, birdtrack.js), where it is developed and measured in its simulator.
//   node scripts/sync-birdtrack.cjs            writes the part from ../bird-tracking/birdtrack.js, then run the build
//   node scripts/sync-birdtrack.cjs --check    exit code 1 if the part is not what that file makes (skipped, with a note,
//                                              when there is no Bird-Tracking folder beside this one, as on GitHub)
// The library is wrapped so it sees neither the page's `self` nor Node's `module`: it hands itself to VRE.BirdTrack only.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), src = path.join(root, '..', 'bird-tracking', 'birdtrack.js'), out = path.join(root, 'v2', 'src', 'parts', '42-birdtrack.js');
function make(lib) {
  const ver = (/version: '(\d+\.\d+\.\d+)'/.exec(lib) || [])[1] || '?';
  return '  // ---------- BirdTrack ' + ver + ': the sky tracker, from the Bird-Tracking repository (made by scripts/sync-birdtrack.cjs; do not edit here) ----------\n' +
    '  // Finds small things in the sky in camera pictures, allowing for the camera\'s own turn, and follows each with a Kalman filter.\n' +
    '  // Used by part 43 (VRE.birds, Follow: drones). Its own description and checks are in that repository.\n' +
    '  {\n    const self = {}, module = undefined; // (so the library hands itself to VRE.BirdTrack and to nothing else)\n' +
    lib.replace(/\r\n/g, '\n').replace(/\n+$/, '') .split('\n').map((l) => (l ? '    ' + l : l)).join('\n') +
    '\n    VRE.BirdTrack = self.BirdTrack;\n  }\n';
}
if (!fs.existsSync(src)) { console.log('no Bird-Tracking folder beside this one: ' + (process.argv.includes('--check') ? 'check skipped' : 'nothing written')); process.exit(0); }
const text = make(fs.readFileSync(src, 'utf8'));
if (process.argv.includes('--check')) {
  const now = fs.existsSync(out) ? fs.readFileSync(out, 'utf8').replace(/\r\n/g, '\n') : '';
  if (now !== text) { console.log('FAIL: v2/src/parts/42-birdtrack.js is not what ../bird-tracking/birdtrack.js makes: run node scripts/sync-birdtrack.cjs, then the build'); process.exit(1); }
  console.log('ok: the BirdTrack part matches ../bird-tracking/birdtrack.js'); process.exit(0);
}
fs.writeFileSync(out, text); console.log('wrote v2/src/parts/42-birdtrack.js (' + text.length + ' characters)');
