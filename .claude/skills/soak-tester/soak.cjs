// Runs a set of checks several times over and says which checks are steady, which are broken, and which are flaky
// (pass some runs and fail others: those are the ones that go red on GitHub's faster machine by timing alone).
//   node .claude/skills/soak-tester/soak.cjs [--runs 3] [--full | --file tests/x.test.cjs] [--save name]
//   node .claude/skills/soak-tester/soak.cjs compare <before.json> <after.json>     fixed, still failing, new
// Results are kept in the system's temporary folder (never in the repository) and their path is printed.
const { spawnSync } = require('child_process'), fs = require('fs'), path = require('path'), os = require('os');
const a = process.argv.slice(2), arg = (k, d) => { const i = a.indexOf(k); return i >= 0 ? a[i + 1] : d; }, DIR = path.join(os.tmpdir(), 'vr-soak');
const parse = (out) => { const m = {}; out.split('\n').forEach((l) => { const x = /^\s+(ok|FAIL)\s+(.*?)(\s+\(got .*)?$/.exec(l); if (x) m[x[2].slice(0, 140)] = x[1] === 'ok'; }); return m; };
if (a[0] === 'compare') {
  const A = JSON.parse(fs.readFileSync(a[1], 'utf8')), B = JSON.parse(fs.readFileSync(a[2], 'utf8')), bad = (R) => new Set(Object.keys(R.checks).filter((k) => R.checks[k].fail > 0));
  const x = bad(A), y = bad(B), list = (t, s) => { console.log(t + ': ' + s.length); s.forEach((k) => console.log('  ' + k)); };
  list('Fixed (failed before, passes now)', [...x].filter((k) => !y.has(k))); list('Still failing', [...x].filter((k) => y.has(k))); list('New (passed before, fails now)', [...y].filter((k) => !x.has(k)));
  process.exit([...y].filter((k) => !x.has(k)).length ? 1 : 0);
}
const file = a.includes('--full') ? 'tests/engine-v2.test.cjs' : arg('--file', 'tests/quick.test.cjs'), runs = Math.max(1, Math.min(20, +arg('--runs', 3) || 3)), checks = {}, verdicts = [];
for (let r = 1; r <= runs; r++) {
  const t0 = Date.now(), p = spawnSync('node', [file], { encoding: 'utf8', timeout: 15 * 60 * 1000, maxBuffer: 64 * 1024 * 1024 }), res = parse((p.stdout || '') + (p.stderr || ''));
  const verdict = p.error && p.error.code === 'ETIMEDOUT' ? 'HANG' : !Object.keys(res).length ? 'CRASH' : p.status === 0 ? 'PASS' : 'FAIL';
  verdicts.push(verdict); Object.keys(res).forEach((k) => { checks[k] = checks[k] || { pass: 0, fail: 0 }; checks[k][res[k] ? 'pass' : 'fail']++; });
  console.log('run ' + r + ' of ' + runs + ': ' + verdict + ', ' + Object.values(res).filter(Boolean).length + ' of ' + Object.keys(res).length + ' checks, ' + Math.round((Date.now() - t0) / 1000) + ' s');
}
const names = Object.keys(checks), flaky = names.filter((k) => checks[k].pass && checks[k].fail), broken = names.filter((k) => !checks[k].pass), missing = names.filter((k) => checks[k].pass + checks[k].fail < runs && !flaky.includes(k) && !broken.includes(k));
console.log('\n' + file + ', ' + runs + ' runs: ' + verdicts.join(' ') + '\nSteady: ' + (names.length - flaky.length - broken.length) + '   Broken (fail every time): ' + broken.length + '   Flaky (fail some runs): ' + flaky.length);
broken.forEach((k) => console.log('  BROKEN  ' + k)); flaky.forEach((k) => console.log('  FLAKY   ' + checks[k].fail + ' of ' + runs + '  ' + k)); missing.forEach((k) => console.log('  NOT REACHED in every run (a run stopped early)  ' + k));
fs.mkdirSync(DIR, { recursive: true }); const out = path.join(DIR, (arg('--save', path.basename(file).replace(/\W+/g, '-') + '-' + Date.now())) + '.json'); fs.writeFileSync(out, JSON.stringify({ file, runs, verdicts, checks }, null, 1)); console.log('kept: ' + out);
process.exit(flaky.length || broken.length || verdicts.some((v) => v !== 'PASS') ? 1 : 0);
