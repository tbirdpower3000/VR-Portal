// The gate before a push. Run it, read PASS or REFUSED, and only then push, as a separate command.
//   node .claude/skills/ship-gate/prepush.cjs [--no-browser]
// It refuses if: the page's script or an engine does not parse; v2 is not what its sources make; the version is not
// the same everywhere it is written; the change has no changelog entry; something private or secret is in a file
// that would be published; work is left uncommitted; main has moved on GitHub; or the quick set fails.
const { spawnSync, execSync } = require('child_process'), fs = require('fs'), vm = require('vm');
const sh = (c) => { try { return execSync(c, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim(); } catch (e) { return 'ERROR ' + String(e.stderr || e.message).trim().split('\n')[0]; } };
const read = (f) => (fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : ''), out = []; let refused = 0;
const check = (name, ok, why) => { if (!ok) refused++; out.push((ok ? '  ok       ' : '  REFUSED  ') + name + (ok || !why ? '' : '\n             ' + why)); };
const home = read('home.html'), ver = (read('v2/src/spatial.js').match(/VRE v2 version: ([\d.]+)/) || [])[1] || '';
check('home.html reads as whole statements', (() => { try { for (const x of home.matchAll(/<script>([\s\S]*?)<\/script>/g)) new Function(x[1]); return !!home; } catch (e) { return false; } })());
check('both engines read as whole statements', (() => { try { new vm.Script(read('v1/vr-engine.js')); new vm.Script(read('v2/vr-engine.js')); return true; } catch (e) { return false; } })());
const b = spawnSync('node', ['scripts/build-v2.cjs', '--check'], { encoding: 'utf8' }); check('v2/vr-engine.js is what its sources make', b.status === 0, 'run: node scripts/build-v2.cjs');
check('the version ' + ver + ' is the same in the home, cell.json, the README and the changelog', !!ver && home.includes('vr-engine.js?v=' + ver + '"') && read('cell.json').includes('(' + ver + ':') && read('README.md').includes('v2 engine ' + ver) && read('CHANGELOG.md').includes('**' + ver + ' ('), 'one of them still carries another version, or the changelog has no entry for ' + ver);
check('docs/notes.md has an entry with a grade for this version', new RegExp('## ' + ver.replace(/\./g, '\\.') + '[\\s\\S]*Grade: \\d+%').test(read('docs/notes.md')) || /Grade: \d+%/.test(read('docs/notes.md').split('\n## ').pop()), 'the last entry in docs/notes.md has no "Grade:" line');
// nothing private or secret in what would be published: any e-mail address not on the short list, a key, an upload path
// (the short list holds only public addresses: mail@patrickwagesreiter.at is the font's own copyright line in fonts/OFL-PatrickHand.txt, which its licence requires kept as it is: 1 Dec 2026; eben@eyebytes.com was the Rye font's copyright line in apps/frontier/fonts/OFL.txt, kept for the same reason: 3 Dec 2026; the game has since moved to its own repository)
const files = sh('git ls-files').split('\n').filter((f) => /\.(html|js|cjs|mjs|json|md|yml|txt)$/.test(f) && !/^older\/|vendor\/|three\.min/.test(f)), ALLOW = /mail@patrickwagesreiter\.at|eben@eyebytes\.com|noreply@anthropic\.com|@example\.|users\.noreply\.github\.com|@mediapipe|@\d|@v\d|@author|@tag|@created|@baseline|@font-face|@media|@keyframes|@import|@supports|@param|@returns?|@type/;
const leaks = []; files.forEach((f) => { const t = read(f); (t.match(/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g) || []).forEach((m) => { if (!ALLOW.test(m)) leaks.push(f + ': an e-mail address'); }); if (/AIza[0-9A-Za-z_-]{30,}|sk-[A-Za-z0-9]{24,}|ghp_[A-Za-z0-9]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY/.test(t)) leaks.push(f + ': what looks like a key'); if (/\/root\/\.claude\/uploads\//.test(t)) leaks.push(f + ': a path to an uploaded file'); });
check('nothing private or secret in the files that are published', leaks.length === 0, [...new Set(leaks)].slice(0, 6).join('; '));
check('nothing is left uncommitted', sh('git status --porcelain') === '', 'commit or put away: ' + sh('git status --porcelain').split('\n').slice(0, 4).join(', '));
sh('git fetch -q origin main'); const behind = sh('git rev-list --count HEAD..FETCH_HEAD'); check('main on GitHub has not moved on (others push here too)', behind === '0', behind + ' commit(s) there are not here: fetch and rebase first');
if (!process.argv.includes('--no-browser')) { const q = spawnSync('node', ['tests/quick.test.cjs'], { encoding: 'utf8', timeout: 5 * 60 * 1000 }), last = (q.stdout || '').trim().split('\n').pop(); check('the quick set: ' + (last || 'did not run').slice(0, 60), q.status === 0, ((q.stdout || '').split('\n').filter((l) => /FAIL/.test(l))[0] || '').slice(0, 160)); }
console.log(out.join('\n') + '\n\n' + (refused ? 'REFUSED: ' + refused + ' thing' + (refused === 1 ? '' : 's') + ' to put right. Do not push.' : 'PASS. Push now, as a command of its own, then read the result of the checks on GitHub.'));
process.exit(refused ? 1 : 0);
