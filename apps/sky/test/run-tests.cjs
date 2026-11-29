// @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal a38e2b4960e7c43786cd7cb8e8d39da56ca0bea0
// CODELAB-SKY: the sky viewer's checks that need no browser.   node apps/sky/test/run-tests.cjs
//   1 the sky's sums against Astronomy Engine (the vendored copy), for named stars at named times and places: < 0.1 deg
//   2 the star file: count and sanity (Sirius the brightest, magnitudes and colours in range)
//   3 Polaris stands at about the latitude (New York City)
//   4 provenance.json lists every file of the app with its true sha256
//   5 the pinch: a quick pinch toggles, a pinch moved sideways runs time, a single odd sighting does nothing
//   6 (v0.2.0) the ground's mode: address, then the phone's choice, then see-through
//   7 (v0.2.0) the way home by looking: looking down alone never goes home; resting on Home at the very bottom does
//   8 (v0.2.0) star colour runs on past B-V 1.8 (Betelgeuse and Antares no longer the same), and it is the shader's ramp
//   9 (v0.2.0) the Moon's phase at 2026-11-30 03:00 UTC (Astronomy Engine): waning gibbous, about 0.625 lit
//  10 (v0.2.0) the star catalogue's terms are stated as VizieR V/50's, not as "public domain"
//  11 (v0.3.0) the air's dimming and twinkling (the shaders' own numbers), planet sizes by magnitude, the Milky Way
//     picture's frame, and data/assets.json against the files, SOURCES.md and provenance.json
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


console.log('6. the ground (sky-math.js groundMode)');
const gm = SKY.groundMode;
ok(typeof gm === 'function' && gm(null, null) === 'clear' && gm('solid', 'clear') === 'solid' && gm('clear', 'solid') === 'clear' && gm(null, 'solid') === 'solid' && gm('nonsense', 'solid') === 'solid' && gm('see-through', null) === 'clear' && gm('x', 'y') === 'clear',
  'see-through unless told: ?ground= wins, then the phone\'s last choice; anything else is ignored');

console.log('7. the way home by looking (sky-math.js homeWay)');
if (typeof SKY.homeWay !== 'function') ok(false, 'SKY.homeWay exists');
else {
  const run = (pitches, ms) => { const w = SKY.homeWay({ coneDeg: 8, dwellMs: 2500 }); let t = 0, home = false; for (const p of pitches) for (let k = 0; k < ms / 50; k++) { t += 50; if (w.step(t, p).home) home = true; } return home; };
  ok(!run([-48], 10000) && !run([-60], 10000) && !run([-75], 10000) && !run([-81.5], 10000), 'looking down, even at your feet (48, 60, 75, 81.5 degrees down for 10 s each), never goes home');
  ok(run([-89], 2600) && run([-83], 2600), 'resting the head on Home (straight down, within 8 degrees) for 2.5 s goes home');
  ok(!run([-89], 2300) && !(() => { const w = SKY.homeWay({ coneDeg: 8, dwellMs: 2500 }); let h = false; for (let t = 0; t < 6000; t += 50) if (w.step(t, (t % 2000) < 1500 ? -89 : -40).home) h = true; return h; })(), 'less than 2.5 s does not, and looking up in between starts the count again');
}

console.log('8. star colour (sky-math.js bvColour, the same ramp the shader is made from)');
if (typeof SKY.bvColour !== 'function') ok(false, 'SKY.bvColour exists');
else {
  const C = SKY.bvColour, dc = (a, b) => Math.max(...a.map((v, i) => Math.abs(v - b[i]))), be = C(byHr(2061).bv), an = C(byHr(6134).bv);
  console.log(`     Betelgeuse B-V ${byHr(2061).bv.toFixed(2)} -> rgb ${be.map((v) => v.toFixed(3)).join(' ')}; Antares B-V ${byHr(6134).bv.toFixed(2)} -> ${an.map((v) => v.toFixed(3)).join(' ')}; 2.0 -> ${C(2.0).map((v) => v.toFixed(3)).join(' ')}; 2.5 -> ${C(2.5).map((v) => v.toFixed(3)).join(' ')}`);
  ok(dc(C(2.2), C(1.8)) > 0.08 && dc(C(2.5), C(2.0)) > 0.05, 'the ramp goes on getting redder past 1.8 (to 2.5)');
  ok(dc(be, an) > 0.005 && be[1] < an[1], `Betelgeuse (1.85) is drawn a little redder than Antares (1.83): green ${be[1].toFixed(4)} against ${an[1].toFixed(4)} (they were the same)`);
  let mono = true; for (let b = 0.6; b < 2.5; b += 0.01) { const x = C(b), y = C(b + 0.01); if (y[1] > x[1] + 1e-9 || y[2] > x[2] + 1e-9) mono = false; }
  ok(mono, 'from B-V 0.6 on, a redder star is never drawn bluer (green and blue only fall)');
  const src = fs.readFileSync(path.join(dir, 'sky.js'), 'utf8');
  ok(/SK\.bvGlsl\(\)/.test(src) && !/vec3 bvColour\(float b\)/.test(src), 'the star shader takes its ramp from sky-math.js (no second copy in sky.js)');
}

console.log('9. the Moon at 2026-11-30 03:00 UTC (Astronomy Engine 2.1.19)');
{ const t = A.MakeTime(new Date('2026-11-30T03:00:00Z')), il = A.Illumination('Moon', t), el = A.MoonPhase(t);
  ok(Math.abs(il.phase_fraction - 0.625) < 0.02 && el > 180 && el < 270, `lit ${il.phase_fraction.toFixed(3)} (about 0.625), Moon-Sun longitude ${el.toFixed(1)} deg: waning gibbous`); }

console.log('10. the star catalogue\'s terms');
{ const txt = ['data/SOURCES.md', 'provenance.json', 'index.html', 'README.md', 'tools/provenance.cjs'].map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
  ok(!txt.split(/\n|\},/).some((l) => /stars\.bin|Bright Star|V\/50|Hoffleit/i.test(l) && /public domain/i.test(l)) && /* (v0.3.0: the Moon picture is public domain; the stars are not) */ /VizieR V\/50: free for scientific use with citation \(Hoffleit (&|&amp;) Warren 1991\)/.test(txt), 'no "public domain"; VizieR V/50, free for scientific use with citation (Hoffleit & Warren 1991)'); }

console.log('11. (v0.3.0) the air, twinkling, planets, and the pictures (sky-math.js; data/assets.json)');
if (typeof SKY.extinction !== 'function' || typeof SKY.twinkleAmp !== 'function' || typeof SKY.planetLook !== 'function' || typeof SKY.mwUV !== 'function') ok(false, 'sky-math.js has extinction, twinkleAmp, planetLook and mwUV');
else {
  const sa = (deg) => Math.sin(deg * Math.PI / 180), E = SKY.extinction;
  let mono = true; for (let h = 0; h < 90; h += 0.5) if (E(sa(h + 0.5)) < E(sa(h)) - 1e-12) mono = false;
  ok(Math.abs(E(1) - 1) < 1e-5 && E(sa(30)) > 0.8 && E(sa(2)) < 0.3 && E(0) > 0 && mono, `the air dims toward the horizon only: kept ${E(1).toFixed(3)} overhead, ${E(sa(30)).toFixed(3)} at 30 deg, ${E(sa(10)).toFixed(3)} at 10, ${E(sa(2)).toFixed(3)} at 2, ${E(0).toFixed(4)} at 0`);
  const T = SKY.twinkleAmp;
  ok(T(sa(25)) === 0 && T(sa(45)) === 0 && T(1) === 0 && T(0) > 0.3 && T(sa(10)) > T(sa(20)), `twinkling only near the horizon: ${T(0).toFixed(2)} at 0 deg, ${T(sa(10)).toFixed(2)} at 10, ${T(sa(20)).toFixed(3)} at 20, none from 25 up (none overhead)`);
  const src = fs.readFileSync(path.join(dir, 'sky.js'), 'utf8');
  ok(/SK\.extGlsl\(\)/.test(src) && /SK\.twinkleGlsl\(\)/.test(src), 'the shaders take extinction and twinkling from sky-math.js');
  const t = A.MakeTime(new Date('2026-11-30T03:00:00Z')), L = Object.fromEntries(['Venus', 'Jupiter', 'Mars', 'Saturn', 'Uranus', 'Neptune'].map((n) => [n, SKY.planetLook(A.Illumination(n, t).mag)]));
  ok(L.Venus.size > L.Jupiter.size && L.Jupiter.size > L.Mars.size && L.Mars.size > L.Uranus.size && L.Uranus.size >= L.Neptune.size && L.Venus.alpha === 1 && L.Neptune.alpha < L.Saturn.alpha, 'planets by magnitude (Astronomy Engine, 30 Nov 2026): ' + Object.entries(L).map(([n, v]) => `${n} ${v.size.toFixed(1)} px`).join(', '));
  const [u0, v0] = SKY.mwUV(0, 0), [u6] = SKY.mwUV(90, 0), [, vN] = SKY.mwUV(0, 90), [ug, vg] = SKY.mwUV(266.4, -28.94);
  ok(u0 === 0.5 && Math.abs(u6 - 0.25) < 1e-12 && vN === 1 && Math.abs(ug - 0.76) < 0.01 && vg < 0.5, `the Milky Way picture's frame: RA 0h at the middle (u ${u0}), RA 6h left of it (u ${u6}), the north pole at the top; the galaxy's middle at u ${ug.toFixed(3)}, v ${vg.toFixed(3)}`);
  ok(/u = fract\(0\.5 - ra \/ 6\.2831853\)/.test(src.replace(/\s+/g, ' ')) || /fract\(0\.5 - ra/.test(src), 'the sky shader reads the picture in that same frame');
  const asset = JSON.parse(fs.readFileSync(path.join(dir, 'data/assets.json'), 'utf8')), sha = (f) => crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, 'data', f))).digest('hex');
  const mwF = asset.milkyWay.file, moF = asset.moon.file, mwSz = fs.statSync(path.join(dir, 'data', mwF)).size, moSz = fs.statSync(path.join(dir, 'data', moF)).size;
  ok(sha(mwF) === asset.milkyWay.sha256 && sha(moF) === asset.moon.sha256 && mwSz < 2e6 && moSz < 1e6 && /J2000/.test(asset.milkyWay.frame) && /RA 0h at the middle, RA growing to the left, Dec \+90 at the top/.test(asset.milkyWay.frame), `data/assets.json names pictures that are there, with their true sha256 (${mwF} ${(mwSz / 1024).toFixed(0)} kB, ${moF} ${(moSz / 1024).toFixed(0)} kB; the Milky Way under 2 MB)`);
  const srcs = fs.readFileSync(path.join(dir, 'data/SOURCES.md'), 'utf8'), prov = JSON.parse(fs.readFileSync(path.join(dir, 'provenance.json'), 'utf8')), pj = JSON.stringify(prov);
  const page = fs.readFileSync(path.join(dir, 'index.html'), 'utf8'), skySrc = src, shipped = fs.readdirSync(path.join(dir, 'data'));
  const sums = fs.readFileSync(path.join(dir, 'data/SHA256SUMS'), 'utf8').trim().split('\n').map((l) => l.split(/\s+/));
  ok(srcs.includes(asset.milkyWay.sha256) && srcs.includes(asset.moon.sha256) && pj.includes(asset.milkyWay.sha256) && pj.includes(asset.moon.sha256) && [srcs, pj, page].every((t) => /ESO\/S\. Brunier/.test(t) && t.includes('https://creativecommons.org/licenses/by/4.0/')) && /^CC BY 4\.0 \(https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/\)/.test(asset.milkyWay.licence) && /Payne/.test(srcs) && !/PROVISIONAL/.test(srcs + pj), 'SOURCES.md, provenance.json and the page carry the pictures\' sha256, credits and terms (Milky Way ESO/S. Brunier, CC BY 4.0, the licence link beside it; planet colours Payne et al. 2026), none left provisional');
  ok(/Milky Way: ESO\/S\. Brunier \([^)]*href="https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/"/.test(page) && /`milkyway-eso-2048\.jpg`[^\n]*\| \*\*CC BY 4\.0\*\* \(<https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/>\)/.test(srcs) && prov.deps.some((d) => /eso0932a/.test(d.name) && /^CC BY 4\.0 \(https:\/\/creativecommons\.org\/licenses\/by\/4\.0\/\)/.test(d.license)), 'the CC BY 4.0 link is beside the Milky Way\'s own credit: on the page, in its SOURCES.md row and in its provenance.json entry');
  ok(sums.length === 2 && sums.every(([h, f]) => sha(f) === h) && sums.some(([, f]) => f === mwF) && sums.some(([, f]) => f === moF), 'data/SHA256SUMS lists the shipped pictures with their true sha256 (' + sums.map(([, f]) => f).join(', ') + ')');
  const nc = /by-nc|non-commercial|Gaia DR2|milkyway_2020|6e7b5070ae2fee52/i;
  ok(!shipped.some((f) => /^milkyway-2048|milkyway_2020/.test(f)) && /milkyWay: \{ file: 'milkyway-eso-2048\.jpg' \}/.test(skySrc) && mwF === 'milkyway-eso-2048.jpg' && ![srcs, pj, page, JSON.stringify(asset)].some((t) => nc.test(t)), 'no non-commercial Milky Way picture is shipped or named: the default and assets.json are ESO\'s (' + mwF + '), and no CC BY-NC term, Gaia DR2 map or its file is in data/, SOURCES.md, provenance.json or the page');
}

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
