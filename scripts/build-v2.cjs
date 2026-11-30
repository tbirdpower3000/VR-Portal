// Makes v2/vr-engine.js from its sources, so the parts both engines share are kept in one place, and each part of v2 is a file of its own.
//   node scripts/build-v2.cjs           writes v2/vr-engine.js
//   node scripts/build-v2.cjs --check   writes nothing; exit code 1 if v2/vr-engine.js is not what the sources make
// v2/vr-engine.js = v2/src/head.txt (v2's own opening comment)
//                 + v1/vr-engine.js from "(function () {" to the end of its last part, with v2's version and the flag v2: true
//                 + v2/src/spatial.js (the heading of what only v2 has; its first line carries v2's version)
//                 + every file in v2/src/parts/, in the order of their names (01-sizes.js, 02-pinch.js, ...): one part of v2 each
//                 + the closing lines
// A part is a stretch of the engine's one enclosing function, not a file a page can load by itself; but each must read as
// whole statements by itself, and the build says which file does not (so a slip is found in a file of a few hundred lines).
// To add a part: a new file in v2/src/parts/ with the next number. To change one: change its file. Then run the build.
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
  const dir = path.join(root, 'v2/src/parts'), names = fs.readdirSync(dir).filter((f) => /^\d\d-[a-z0-9-]+\.js$/.test(f)).sort();
  if (!names.length) throw new Error('no parts found in v2/src/parts/');
  const parts = names.map((f) => {
    const text = fs.readFileSync(path.join(dir, f), 'utf8');
    try { new Function(text); } catch (e) { throw new Error('v2/src/parts/' + f + ' does not read as whole statements: ' + e.message); }
    if (!text.endsWith('\n')) throw new Error('v2/src/parts/' + f + ' must end with a new line');
    return text;
  });
  build.parts = names;
  const body = sp.split('\n').slice(4).join('\n') + parts.join(''); // (the four lines of spatial.js's own heading are for readers of the source)
  return head + shared + '\n' + body.replace(/\n+$/, '\n') + TAIL.replace(/^\n/, '\n');
}
const out = build(), file = path.join(root, 'v2/vr-engine.js');
// home.html asks for the engine by an address that carries its version (vr-engine.js?v=x.y.z), so that a phone can never
// pair a new page with an engine it kept from before. This keeps that address in step: written by the build, checked by --check.
const homeFile = path.join(root, 'home.html'), verNow = /^\/\/ VRE v2 version: (\d+\.\d+\.\d+)/.exec(rd('v2/src/spatial.js'))[1];
const homeWas = fs.readFileSync(homeFile, 'utf8'), homeNow = homeWas.replace(/(<script src="v2\/vr-engine\.js)(\?v=[\d.]+)?(")/, '$1?v=' + verNow + '$3');
if (!/<script src="v2\/vr-engine\.js\?v=/.test(homeNow)) throw new Error('home.html does not load v2/vr-engine.js by a script tag the build can find');
if (process.argv.includes('--check')) {
  const have = fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : '';
  if (homeNow !== homeWas) { console.error('home.html asks for another version of the engine than ' + verNow + '. Run: node scripts/build-v2.cjs'); process.exit(1); }
  if (have !== out) { console.error('v2/vr-engine.js is not what its sources make. Change v1/vr-engine.js or a file in v2/src/parts/, then run: node scripts/build-v2.cjs'); process.exit(1); }
  console.log('v2/vr-engine.js matches its sources (' + out.split('\n').length + ' lines, ' + build.parts.length + ' parts)');
} else { if (homeNow !== homeWas) fs.writeFileSync(homeFile, homeNow); fs.writeFileSync(file, out); console.log('wrote v2/vr-engine.js, ' + out.split('\n').length + ' lines'); }
