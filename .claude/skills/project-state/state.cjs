// The project's memory between sessions: STATE.md at the top of the repository.
//   node .claude/skills/project-state/state.cjs show [section words]
//   node .claude/skills/project-state/state.cjs wait add "<thing>" "<how to turn it on>" "<what to look for>"
//   node .claude/skills/project-state/state.cjs wait judge "<thing>" keep|tune|unclear|remove "<what the owner said>"
//   node .claude/skills/project-state/state.cjs strike "<problem>" "<what was tried>"      third strike: exits 1 and says STOP
//   node .claude/skills/project-state/state.cjs strike --list | --clear "<problem>"
//   node .claude/skills/project-state/state.cjs log "<one line: what was done this session>"
const fs = require('fs'), path = require('path');
const FILE = path.join(process.cwd(), 'STATE.md'), a = process.argv.slice(2), today = new Date().toISOString().slice(0, 10);
if (!fs.existsSync(FILE)) { console.error('No STATE.md here. Run this from the top of the repository.'); process.exit(1); }
let text = fs.readFileSync(FILE, 'utf8');
const section = (title) => { const i = text.indexOf('\n## ' + title); if (i < 0) throw new Error('STATE.md has no section "' + title + '"'); const j = text.indexOf('\n## ', i + 4); return { from: i + 1, to: j < 0 ? text.length : j + 1 }; };
const rows = (title) => { const s = section(title); return text.slice(s.from, s.to).split('\n').filter((l) => /^\|/.test(l)).slice(2).map((l) => l.split('|').slice(1, -1).map((c) => c.trim())); };
const addRow = (title, cells) => { const s = section(title), body = text.slice(s.from, s.to).replace(/\s*$/, '\n'); text = text.slice(0, s.from) + body + '| ' + cells.map((c) => String(c).replace(/\|/g, '/').replace(/\n/g, ' ')).join(' | ') + ' |\n\n' + text.slice(s.to); };
const setRow = (title, match, change) => { const s = section(title); let hit = false; const body = text.slice(s.from, s.to).split('\n').map((l) => { if (!/^\|/.test(l)) return l; const c = l.split('|').slice(1, -1).map((x) => x.trim()); if (c[0].toLowerCase() !== match.toLowerCase()) return l; hit = true; const n = change(c); return n ? '| ' + n.join(' | ') + ' |' : null; }).filter((l) => l !== null).join('\n'); text = text.slice(0, s.from) + body + text.slice(s.to); return hit; };
const save = () => fs.writeFileSync(FILE, text);
const WAIT = 'Waiting to be tried on the phone', STRIKES = 'Strikes', LOG = 'Session log';
if (a[0] === 'show') { const want = a.slice(1).join(' ').toLowerCase(); if (!want) console.log(text); else { const m = [...text.matchAll(/\n## ([^\n]+)/g)].map((x) => x[1]).find((t) => t.toLowerCase().includes(want)); if (!m) { console.error('no such section'); process.exit(1); } const s = section(m); console.log(text.slice(s.from, s.to).trim()); } }
else if (a[0] === 'wait' && a[1] === 'add' && a[2]) { addRow(WAIT, [a[2], a[3] || '', a[4] || '', today, 'waiting', '']); save(); console.log('Waiting: ' + rows(WAIT).filter((r) => r[4] === 'waiting').length + ' things. Five or more: say so before starting another idea.'); }
else if (a[0] === 'wait' && a[1] === 'judge' && a[2] && /^(keep|tune|unclear|remove)$/.test(a[3] || '')) { if (!setRow(WAIT, a[2], (c) => { c[4] = a[3]; c[5] = (a[4] || '') + ' (' + today + ')'; return c; })) { console.error('nothing waiting is called "' + a[2] + '"'); process.exit(1); } save(); console.log(a[2] + ': ' + a[3]); }
else if (a[0] === 'strike' && a[1] === '--list') { rows(STRIKES).forEach((r) => console.log(r[1] + ' strike' + (r[1] === '1' ? '' : 's') + ': ' + r[0] + ' :: ' + r[2])); }
else if (a[0] === 'strike' && a[1] === '--clear' && a[2]) { console.log(setRow(STRIKES, a[2], () => null) ? 'cleared' : 'no such problem'); save(); }
else if (a[0] === 'strike' && a[1] && a[2]) { let n = 1; if (!setRow(STRIKES, a[1], (c) => { n = (+c[1] || 0) + 1; c[1] = String(n); c[2] = c[2] + '; ' + a[2]; c[3] = today; return c; })) addRow(STRIKES, [a[1], '1', a[2], today]); save();
  if (n >= 3) { console.log('STOP. Three fixes have failed for: ' + a[1] + '\nNo more guessing. Write down what is known and what was tried, have the QC bot look with fresh eyes, or ask the owner one question.'); process.exit(1); } console.log('Strike ' + n + ' of 3 for: ' + a[1] + (n === 2 ? '\nOne more and it stops. Before the next try, say what is DIFFERENT about it.' : '')); }
else if (a[0] === 'log' && a[1]) { const s = section(LOG), body = text.slice(s.from, s.to).replace(/\s*$/, '\n'); text = text.slice(0, s.from) + body + '- ' + today + ': ' + a.slice(1).join(' ') + '\n\n' + text.slice(s.to); save(); console.log('logged'); }
else { console.log(fs.readFileSync(__filename, 'utf8').split('\n').slice(0, 8).join('\n')); process.exit(a.length ? 1 : 0); }
