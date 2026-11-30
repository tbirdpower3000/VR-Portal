// Keeps a complete, frozen copy of the home screen as it was at some commit, on the site itself, so that if the current
// version misbehaves there is an older one a tap away. Three are kept; adding a fourth drops the oldest.
//   node scripts/keep-version.cjs <git ref> "<a few words on what was known good about it>"
//   node scripts/keep-version.cjs --links        only rewrite the list of links on the start page
// A copy lives in older/<engine version>/ : home.html, apps.json and v2/vr-engine.js as they were, with three changes:
// a notice at the top of the start page saying it is an older copy, with the way back; the addresses of pages run
// inside (the games, the atlas) lengthened by the two folders the copy sits deeper; nothing else.
// The start page's links to the copies are plain links written into home.html between two markers, so they work even
// when the page's own script does not.
const fs = require('fs'), path = require('path'), { execSync } = require('child_process');
const root = path.join(__dirname, '..'), KEEP = 3, dir = path.join(root, 'older'), idx = path.join(dir, 'index.json');
const list = fs.existsSync(idx) ? JSON.parse(fs.readFileSync(idx, 'utf8')) : [];
const show = (ref, f) => execSync(`git show ${ref}:${f}`, { cwd: root, encoding: 'utf8', maxBuffer: 1 << 27 });
function links() {
  const file = path.join(root, 'home.html'); let h = fs.readFileSync(file, 'utf8');
  const A = '<!-- older:start -->', B = '<!-- older:end -->';
  const body = list.length ? '<p class="muted" id="older">If this version misbehaves, an earlier one is kept here, whole: ' + list.map((e) => `<a href="older/${e.ver}/home.html">${e.ver}</a> (${e.date}: ${e.note})`).join(' · ') + '.</p>' : '';
  if (!h.includes(A)) throw new Error('home.html has no ' + A + ' marker');
  h = h.slice(0, h.indexOf(A) + A.length) + body + h.slice(h.indexOf(B));
  fs.writeFileSync(file, h);
}
if (process.argv[2] !== '--links') {
  const ref = process.argv[2], note = process.argv[3] || '';
  if (!ref) throw new Error('give a git ref');
  const eng = show(ref, 'v2/vr-engine.js'), ver = (/version: '(\d+\.\d+\.\d+)'/.exec(eng) || [])[1];
  if (!ver) throw new Error('no engine version at ' + ref);
  const date = execSync(`git log -1 --format=%ad --date=format:%d\\ %b ${ref}`, { cwd: root, encoding: 'utf8' }).trim(), sha = execSync(`git rev-parse --short ${ref}`, { cwd: root, encoding: 'utf8' }).trim();
  let home = show(ref, 'home.html'), apps = show(ref, 'apps.json');
  if (!home.includes('<main id="setup">')) throw new Error('that home.html has no start page to put the notice on');
  home = home.replace('<main id="setup">', `<main id="setup">\n  <p role="note" style="background:#ffd88a;color:#070b14;padding:10px 14px;border-radius:10px;font-weight:600">This is an older copy of the home screen, kept in case the current one misbehaves: engine ${ver}, as it was on ${date}. <a href="../../home.html" style="color:#070b14">Back to the current version</a></p>`);
  home = home.replace(/<!-- older:start -->[\s\S]*?<!-- older:end -->/, '');
  apps = apps.replace(/"url": "\.\.\//g, '"url": "../../../'); // (pages on this site: two folders deeper from here)
  apps = apps.replace(/"url": "(?!https?:|\.{1,2}\/|\/)/g, '"url": "../../'); // (pages inside this very project, such as apps/sky/, are two folders up from a kept copy; until 30 Nov 2026 these were left as they were and pointed at nothing)
  const out = path.join(dir, ver);
  fs.mkdirSync(path.join(out, 'v2'), { recursive: true });
  fs.writeFileSync(path.join(out, 'home.html'), home); fs.writeFileSync(path.join(out, 'apps.json'), apps); fs.writeFileSync(path.join(out, 'v2', 'vr-engine.js'), eng);
  try { // the lettering, where that version had it: a kept copy looks for fonts/ beside itself
    const names = execSync(`git ls-tree --name-only ${ref} fonts/`, { cwd: root, encoding: 'utf8' }).split('\n').filter((f) => /\.(woff2|txt)$/.test(f));
    if (names.length) { fs.mkdirSync(path.join(out, 'fonts'), { recursive: true }); names.forEach((f) => fs.writeFileSync(path.join(out, f), execSync(`git show ${ref}:${f}`, { cwd: root, maxBuffer: 1 << 24 }))); }
  } catch (e) {}
  const at = list.findIndex((e) => e.ver === ver); if (at >= 0) list.splice(at, 1);
  list.unshift({ ver, date, sha, note });
  while (list.length > KEEP) { const gone = list.pop(); fs.rmSync(path.join(dir, gone.ver), { recursive: true, force: true }); }
  fs.writeFileSync(idx, JSON.stringify(list, null, 1) + '\n');
  console.log('kept ' + ver + ' (' + sha + ', ' + date + '); now kept: ' + list.map((e) => e.ver).join(', '));
}
links();
