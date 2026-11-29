// @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal a38e2b4960e7c43786cd7cb8e8d39da56ca0bea0
// CODELAB-SKY: turns the raw downloads into the small files in data/. Not run by the page; run by hand when the data changes.
//   node apps/sky/tools/build-data.cjs <raw-dir>
//   <raw-dir>/vz.tsv      Yale Bright Star Catalogue 5th ed. (V/50), VizieR TSV: HR, RAJ2000, DEJ2000, Vmag, B-V, Name
//   <raw-dir>/lines.json  d3-celestial data/constellations.lines.json   <raw-dir>/names.json  d3-celestial data/constellations.json
'use strict';
const fs = require('fs'), path = require('path');
const raw = process.argv[2] || '/workspace/vr-sky-tools/raw', out = path.join(__dirname, '..', 'data');
// ---- stars -> stars.bin: header 'SKY1' + uint32 count, then per star: uint16 RA, int16 Dec, int16 Vmag*100, int16 (B-V)*1000, uint16 HR
const rows = fs.readFileSync(path.join(raw, 'vz.tsv'), 'utf8').split('\n').filter((l) => /^\s*\d+\t/.test(l));
const hms = (s) => { const [h, m, x] = s.trim().split(/\s+/).map(Number); return (h + m / 60 + x / 3600) * 15; };
const dms = (s) => { s = s.trim(); const neg = s[0] === '-'; const [d, m, x] = s.replace(/^[+-]/, '').split(/\s+/).map(Number); return (neg ? -1 : 1) * (d + m / 60 + x / 3600); };
const stars = [];
let noPos = 0;
for (const l of rows) {
  const c = l.split('\t');
  if (!c[1].trim() || !c[3].trim()) { noPos++; continue; } // 14 entries are novae / non-stellar with no position
  const bv = c[4].trim() ? +c[4] : 0.6;
  stars.push({ hr: +c[0], ra: hms(c[1]), dec: dms(c[2]), v: +c[3], bv });
}
const buf = Buffer.alloc(8 + stars.length * 10);
buf.write('SKY1', 0, 'ascii'); buf.writeUInt32LE(stars.length, 4);
stars.forEach((s, i) => {
  const o = 8 + i * 10;
  buf.writeUInt16LE(Math.round((s.ra / 360) * 65536) % 65536, o);
  buf.writeInt16LE(Math.round((s.dec / 90) * 32767), o + 2);
  buf.writeInt16LE(Math.round(s.v * 100), o + 4);
  buf.writeInt16LE(Math.round(Math.max(-0.5, Math.min(2.5, s.bv)) * 1000), o + 6);
  buf.writeUInt16LE(s.hr, o + 8);
});
fs.writeFileSync(path.join(out, 'stars.bin'), buf);
// ---- constellations -> constellations.json: { id: { n: name, l: [lonDeg, latDeg] label, s: [[ra,dec,ra,dec,...], ...] } }
const r2 = (x) => Math.round(x * 100) / 100, ra = (lon) => r2(lon < 0 ? lon + 360 : lon);
const lines = JSON.parse(fs.readFileSync(path.join(raw, 'lines.json'), 'utf8')), names = JSON.parse(fs.readFileSync(path.join(raw, 'names.json'), 'utf8'));
const C = {};
for (const f of names.features) C[f.id] = { n: f.properties.name, l: [ra(f.geometry.coordinates[0]), r2(f.geometry.coordinates[1])], s: [] };
for (const f of lines.features) { if (!C[f.id]) continue; C[f.id].s = f.geometry.coordinates.map((poly) => poly.flatMap(([lo, la]) => [ra(lo), r2(la)])); }
fs.writeFileSync(path.join(out, 'constellations.json'), JSON.stringify(C));
console.log('stars', stars.length, 'skipped (no position)', noPos, 'constellations', Object.keys(C).length, 'stars.bin', buf.length, 'bytes');
