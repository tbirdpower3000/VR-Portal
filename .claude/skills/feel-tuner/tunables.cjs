// The numbers that set how the home feels: what each is now, where it lives, and the range worth trying.
//   node .claude/skills/feel-tuner/tunables.cjs              list them all, read from the source as it stands
//   node .claude/skills/feel-tuner/tunables.cjs set "<name>" <value>     change one in its source file (then build and run the checks)
// The list is tunables.json beside this file. A number that can no longer be found is reported: fix the list.
const fs = require('fs'), path = require('path'), LIST = JSON.parse(fs.readFileSync(path.join(__dirname, 'tunables.json'), 'utf8')), a = process.argv.slice(2);
const now = (t) => { if (!fs.existsSync(t.file)) return null; const m = new RegExp(t.find).exec(fs.readFileSync(t.file, 'utf8')); return m ? m[1] : null; };
if (a[0] === 'set') { const t = LIST.find((x) => x.name.toLowerCase() === String(a[1]).toLowerCase()), v = +a[2]; if (!t || !isFinite(v)) { console.error('usage: set "<name>" <value>   names: ' + LIST.map((x) => x.name).join(', ')); process.exit(1); }
  if (v < t.range[0] || v > t.range[1]) { console.error(t.name + ': ' + v + ' is outside ' + t.range.join(' to ') + ' ' + t.unit + '. Refused: widen the range in tunables.json on purpose if that is meant.'); process.exit(1); }
  const was = now(t); if (was === null) { console.error(t.name + ' was not found in ' + t.file); process.exit(1); } const src = fs.readFileSync(t.file, 'utf8'), re = new RegExp(t.find), m = re.exec(src);
  fs.writeFileSync(t.file, src.slice(0, m.index) + m[0].replace(was, String(v)) + src.slice(m.index + m[0].length)); console.log(t.name + ': ' + was + ' -> ' + v + ' ' + t.unit + ' in ' + t.file + '\nNow: node scripts/build-v2.cjs, the checks, and say in the notes why.'); process.exit(0); }
let lost = 0; LIST.forEach((t) => { const v = now(t); if (v === null) lost++; console.log((v === null ? 'NOT FOUND' : String(v).padStart(9)) + ' ' + t.unit.padEnd(22) + t.name + '  (' + t.file + '; try ' + t.range.join(' to ') + ')\n' + ' '.repeat(33) + t.feel); });
if (lost) { console.log('\n' + lost + ' could not be found: the source changed. Put tunables.json right.'); process.exit(1); }
