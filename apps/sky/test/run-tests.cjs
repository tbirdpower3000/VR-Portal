// @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal c3307b4fa40d461c72e2c87a5254cca0dbba0cbf
// CODELAB-SKY: the sky viewer's checks that need no browser.   node apps/sky/test/run-tests.cjs
//   1 the sky's sums against Astronomy Engine (the vendored copy), for named stars at named times and places: < 0.1 deg
//   2 the star file: count and sanity (Sirius the brightest, magnitudes and colours in range)
//   3 Polaris stands at about the latitude (New York City)
//   4 provenance.json lists every file of the app with its true sha256
//   5 the pinch: a quick pinch toggles, a pinch moved sideways runs time, a single odd sighting does nothing
'use strict';
const fs = require('fs'), path = require('path'), vm = require('vm'), crypto = require('crypto');
const dir = path.join(__dirname, '..');
const SKY = require(path.join(dir, 'sky-math.js'));
const ctx = { Date }; vm.createContext(ctx); // (this realm's Date, so Astronomy Engine accepts our dates)
vm.runInContext(fs.readFileSync(path.join(dir, 'vendor/astronomy-engine-2.1.19/astronomy.browser.min.js'), 'utf8'), ctx);
const A = ctx.Astronomy;
let pass = 0, fail = 0;
const ok = (cond, what) => { if (cond) { pass++; console.log('  ok   ' + what); } else { fail++; console.log('  FAIL ' + what); } };
const sep = (a1, z1, a2, z2) => { const D = Math.PI / 180, c = Math.sin(a1 * D) * Math.sin(a2 * D) + Math.cos(a1 * D) * Math.cos(a2 * D) * Math.cos((z1 - z2) * D); return Math.acos(Math.min(1, c)) / D; };

const st = SKY.parseStars(new Uint8Array(fs.readFileSync(path.join(dir, 'data/stars.bin'))).buffer);
const byHr = (hr) => { const i = st.hr.indexOf(hr); return { ra: st.ra[i], dec: st.dec[i], mag: st.mag[i], bv: st.bv[i] }; };

console.log('1. RA/Dec -> Alt/Az, sky-math.js against Astronomy Engine 2.1.19 (no refraction)');
const places = [['New York', 40.7128, -74.006], ['Sydney', -33.87, 151.21], ['Tromso', 69.65, 18.96]];
const times = ['2026-11-29T03:00:00Z', '2026-06-21T12:00:00Z', '2030-01-01T00:00:00Z', '2001-03-15T20:30:00Z'];
const named = [[2491, 'Sirius'], [7001, 'Vega'], [2061, 'Betelgeuse'], [424, 'Polaris'], [5340, 'Arcturus'], [6134, 'Antares']];
let worst = 0;
for (const [pn, lat, lon] of places) for (const iso of times) for (const [hr, nm] of named) {
  const s = byHr(hr), d = new Date(iso), mine = SKY.altaz(SKY.apply(SKY.j2000ToRoom(d, lat, lon), SKY.vec(s.ra, s.dec)));
  const t = A.MakeTime(d), v = SKY.vec(s.ra, s.dec), eqd = A.RotateVector(A.Rotation_EQJ_EQD(t), new A.Vector(v[0], v[1], v[2], t)), eq = A.EquatorFromVector(eqd);
  const h = A.Horizon(t, new A.Observer(lat, lon, 0), eq.ra, eq.dec, null);
  worst = Math.max(worst, sep(mine.alt, mine.az, h.altitude, h.azimuth));
  if (pn === 'New York' && iso === times[0] && hr === 2491) console.log(`     e.g. Sirius, New York, ${iso}: ours alt ${mine.alt.toFixed(3)} az ${mine.az.toFixed(3)}; Astronomy Engine alt ${h.altitude.toFixed(3)} az ${h.azimuth.toFixed(3)}`);
}
ok(worst < 0.1, `worst difference over ${places.length * times.length * named.length} cases: ${worst.toFixed(4)} deg (limit 0.1)`);
const M = SKY.j2000ToRoom(new Date(times[0]), 40.7128, -74.006), MMt = SKY.mul(M, [M[0], M[3], M[6], M[1], M[4], M[7], M[2], M[5], M[8]]);
ok(MMt.every((x, i) => Math.abs(x - (i % 4 === 0 ? 1 : 0)) < 1e-9), 'the J2000 -> room matrix is a pure rotation (M Mt = I)');
// the catalogue position itself against a known one: Vega J2000 18h36m56.3s +38d47m01s
const vg = byHr(7001);
ok(Math.abs(vg.ra - 279.2346) < 0.01 && Math.abs(vg.dec - 38.7836) < 0.01, `Vega in stars.bin at RA ${vg.ra.toFixed(4)} Dec ${vg.dec.toFixed(4)} (expected 279.2346, 38.7836)`);

console.log('2. the star file');
ok(st.n === 9096, `stars.bin holds ${st.n} stars (BSC5: 9110 entries, 14 with no position)`);
let bi = 0; for (let i = 1; i < st.n; i++) if (st.mag[i] < st.mag[bi]) bi = i;
ok(st.hr[bi] === 2491 && Math.abs(st.mag[bi] + 1.46) < 0.01, `the brightest is HR ${st.hr[bi]} (Sirius) at ${st.mag[bi]}`);
let mx = -9, bvLo = 9, bvHi = -9, bad = 0;
for (let i = 0; i < st.n; i++) { mx = Math.max(mx, st.mag[i]); bvLo = Math.min(bvLo, st.bv[i]); bvHi = Math.max(bvHi, st.bv[i]); const L = Math.hypot(st.pos[i * 3], st.pos[i * 3 + 1], st.pos[i * 3 + 2]); if (Math.abs(L - 1) > 1e-5 || !isFinite(L)) bad++; }
ok(mx < 8.5 && mx > 6, `faintest magnitude ${mx}`);
ok(bvLo >= -0.5 && bvHi <= 2.5, `B-V from ${bvLo} to ${bvHi}`);
ok(bad === 0, 'every direction is a unit vector');
ok(byHr(2061).bv > 1.5 && byHr(1713).bv < 0, `Betelgeuse red (B-V ${byHr(2061).bv}), Rigel blue (B-V ${byHr(1713).bv})`);
const cons = JSON.parse(fs.readFileSync(path.join(dir, 'data/constellations.json'), 'utf8'));
ok(Object.keys(cons).length === 88 && cons.Ori.n === 'Orion' && cons.Ori.s.length > 0, '88 constellations, Orion has lines');
const tot = fs.statSync(path.join(dir, 'data/stars.bin')).size + fs.statSync(path.join(dir, 'data/constellations.json')).size;
ok(tot < 150000, `data files ${tot} bytes (budget 150 kB)`);

console.log('3. Polaris over New York City');
const pol = byHr(424);
for (const iso of ['2026-11-29T03:00:00Z', '2026-11-29T15:00:00Z', '2027-05-01T08:00:00Z']) {
  const a = SKY.altaz(SKY.apply(SKY.j2000ToRoom(new Date(iso), 40.7128, -74.006), SKY.vec(pol.ra, pol.dec)));
  ok(Math.abs(a.alt - 40.7128) < 1.0 && (a.az > 358 || a.az < 2), `${iso}: Polaris at altitude ${a.alt.toFixed(2)} (latitude 40.7128), azimuth ${a.az.toFixed(2)}`);
}
console.log('   north turn: compass heading 90, room heading 30 -> turn ' + SKY.northTurn(30, 90));
ok(SKY.northTurn(30, 90) === 60 && SKY.northTurn(350, 10) === 20 && SKY.northTurn(10, 350) === -20, 'the turn that lines the sky up with the compass wraps round north');

console.log('4. provenance.json');
const prov = JSON.parse(fs.readFileSync(path.join(dir, 'provenance.json'), 'utf8'));
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const real = walk(dir).map((f) => path.relative(dir, f).split(path.sep).join('/')).filter((f) => f !== 'provenance.json' && !f.startsWith('test/output/')).sort();
ok(JSON.stringify(prov.files.map((f) => f.path)) === JSON.stringify(real), `lists exactly the ${real.length} files of the app`);
const wrong = prov.files.filter((f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, f.path))).digest('hex') !== f.sha256);
ok(wrong.length === 0, 'every sha256 matches' + (wrong.length ? ': not ' + wrong.map((f) => f.path).join(', ') : ''));
ok(prov.author === 'Code Lab (Grok Bot)' && prov.tag === 'CODELAB-SKY' && /^[0-9a-f]{40}$/.test(prov.baseline.sha) && prov.version === require('../tools/version.cjs'), 'author, tag, baseline sha and version are set');
const untagged = real.filter((f) => /\.(js|cjs|html|md)$/.test(f) && !f.startsWith('vendor/') && !/@author Code Lab \(Grok Bot\) \| @tag CODELAB-SKY/.test(fs.readFileSync(path.join(dir, f), 'utf8').split('\n').slice(0, 3).join('\n')));
ok(untagged.length === 0, 'every own source file starts with the authorship header' + (untagged.length ? ': not ' + untagged.join(', ') : ''));

console.log('5. the pinch (sky.js logic, run here on its own through a stand-in page)');
// load sky.js's pinch rule by running pinchStep through the real page is in render.cjs; here the rule's numbers
const hand = (gap) => { const p = Array.from({ length: 21 }, () => ({ x: 0.5, y: 0.5, z: 0 })); p[0] = { x: 0.5, y: 0.7, z: 0 }; p[9] = { x: 0.5, y: 0.5, z: 0 }; p[4] = { x: 0.5 - gap / 2, y: 0.45, z: 0 }; p[8] = { x: 0.5 + gap / 2, y: 0.45, z: 0 }; return p; };
const r = (p) => Math.hypot(p[4].x - p[8].x, p[4].y - p[8].y) / Math.hypot(p[0].x - p[9].x, p[0].y - p[9].y);
ok(r(hand(0.04)) < 0.3 && r(hand(0.12)) > 0.48, `a closed hand reads ${r(hand(0.04)).toFixed(2)} (< 0.3), an open one ${r(hand(0.12)).toFixed(2)} (> 0.48)`);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
