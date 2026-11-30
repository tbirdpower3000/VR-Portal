// Compares two reports copied from the phone (the home's "Copy report", or a game's "Copy results") and says what
// changed: line by line, with the numbers side by side and whether each moved the right way.
//   node .claude/skills/phone-report/report-diff.cjs <before.txt> <after.txt>
//   node .claude/skills/phone-report/report-diff.cjs read <report.txt>        one report, as a list of what was used
// A report is plain lines of "What: the rest". Save each as a text file outside the repository (it is the owner's).
const fs = require('fs'), a = process.argv.slice(2);
const read = (f) => { const m = new Map(); fs.readFileSync(f, 'utf8').split('\n').forEach((l) => { const x = /^\s*([A-Za-z0-9][^:]{1,40}):\s*(.*)$/.exec(l); if (x) m.set(x[1].trim(), x[2].trim()); }); return m; };
const nums = (s) => (s.match(/-?\d+(\.\d+)?/g) || []).map(Number);
// which way is better, for the numbers we know: [words in the line, +1 higher is better / -1 lower is better]
const WAY = [[/^pictures?\b|pictures? a second|per second|fps/i, 1], [/found \d+%|% sure|seen/i, 1], [/took \d+ ?ms|\bms\b|delay|late/i, -1], [/lost|dropped|errors?|could not|refused/i, -1]];
const way = (s) => { for (const [re, w] of WAY) if (re.test(s)) return w; return 0; };
if (a[0] === 'read') { const R = read(a[1]); let used = 0, not = 0; R.forEach((v, k) => { const unused = /^not used|^nothing|^none$/i.test(v); unused ? not++ : used++; console.log((unused ? '  -  ' : '  *  ') + k + ': ' + v.slice(0, 150)); }); console.log('\n' + used + ' lines say something was used, ' + not + ' say not used. A thing not used cannot be judged from this run.'); process.exit(0); }
if (a.length < 2) { console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(0, 5).join('\n')); process.exit(1); }
const A = read(a[0]), B = read(a[1]); let better = 0, worse = 0, changed = 0;
new Set([...A.keys(), ...B.keys()]).forEach((k) => { const x = A.get(k), y = B.get(k); if (x === y) return; changed++;
  if (x === undefined) return console.log('NEW      ' + k + ': ' + y.slice(0, 140)); if (y === undefined) return console.log('GONE     ' + k + ': ' + x.slice(0, 140));
  const p = nums(x), q = nums(y), w = way(k + ' ' + y); let mark = 'CHANGED ';
  if (w && p.length && q.length && p[0] !== q[0]) { const up = q[0] > p[0]; mark = (up ? w > 0 : w < 0) ? 'BETTER  ' : 'WORSE   '; mark === 'BETTER  ' ? better++ : worse++; }
  console.log(mark + ' ' + k + '\n           before: ' + x.slice(0, 150) + '\n           after:  ' + y.slice(0, 150)); });
console.log('\n' + changed + ' lines differ: ' + better + ' better, ' + worse + ' worse, ' + (changed - better - worse) + ' changed in a way this tool cannot rank (read them).' + '\nWere the two runs made the same way (light, in the viewer, the same switches on)? If not, say so before drawing anything from this.');
