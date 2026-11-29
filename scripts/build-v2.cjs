// Makes v2/vr-engine.js from its two sources, so the parts both engines share are kept in one place.
//   node scripts/build-v2.cjs           writes v2/vr-engine.js
//   node scripts/build-v2.cjs --check   writes nothing; exit code 1 if v2/vr-engine.js is not what the sources make
// v2/vr-engine.js = v2/src/head.txt (v2's own opening comment)
//                 + v1/vr-engine.js from "(function () {" to the end of its last part, with v2's version and the flag v2: true
//                 + v2/src/spatial.js (the parts only v2 has; its first line carries v2's version)
//                 + the closing lines
// The shared parts live in v1/vr-engine.js alone. Where v2 must behave differently inside a shared part, v1's text asks `VRE.v2`.
const fs = require('fs'), path = require('path');
const root = path.join(__dirname, '..'), rd = (f) => fs.readFileSync(path.join(root, f), 'utf8');
const OPEN = '(function () {\n', TAIL = '\n  window.VRE = VRE;\n})();\n';
function build() {
  const v1 = rd('v1/vr-engine.js'), head = rd('v2/src/head.txt'), sp = rd('v2/src/spatial.js');
  const ver = /^\/\/ VRE v2 version: (\d+\.\d+\.\d+)\n/.exec(sp);
  if (!ver) throw new Error('v2/src/spatial.js must begin with "// VRE v2 version: x.y.z"');
  if (!v1.includes(OPEN) || !v1.endsWith(TAIL)) throw new Error('v1/vr-engine.js does not have the expected opening and closing lines');
  let shared = v1.slice(v1.indexOf(OPEN), v1.length - TAIL.length);
  const line = /  const VRE = \{ version: '\d+\.\d+\.\d+' \};\n/;
  if (!line.test(shared)) throw new Error('the version line was not found in v1/vr-engine.js');
  shared = shared.replace(line, `  const VRE = { version: '${ver[1]}', v2: true };\n`);
  const body = sp.split('\n').slice(4).join('\n'); // (the four lines of its own heading are for readers of the source)
  return head + shared + '\n' + body.replace(/\n+$/, '\n') + TAIL.replace(/^\n/, '\n');
}
const out = build(), file = path.join(root, 'v2/vr-engine.js');
if (process.argv.includes('--check')) {
  const have = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (have !== out) { console.error('v2/vr-engine.js is not what its sources make. Change v1/vr-engine.js or v2/src/spatial.js, then run: node scripts/build-v2.cjs'); process.exit(1); }
  console.log('v2/vr-engine.js matches its sources (' + out.split('\n').length + ' lines)');
} else { fs.writeFileSync(file, out); console.log('wrote v2/vr-engine.js, ' + out.split('\n').length + ' lines'); }
