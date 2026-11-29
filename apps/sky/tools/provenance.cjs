// @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal a38e2b4960e7c43786cd7cb8e8d39da56ca0bea0
// CODELAB-SKY: writes apps/sky/provenance.json (STANDARD.md section 3): every file of the app with its sha256.
//   node apps/sky/tools/provenance.cjs [--qc "<status>"]     (run after any change; the tests check it)
'use strict';
const fs = require('fs'), path = require('path'), crypto = require('crypto');
const dir = path.join(__dirname, '..'), out = path.join(dir, 'provenance.json');
const old = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {};
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const files = walk(dir).map((f) => path.relative(dir, f).split(path.sep).join('/')).filter((f) => f !== 'provenance.json' && !f.startsWith('test/output/')).sort();
const qi = process.argv.indexOf('--qc');
const P = {
  schema: 'vr-portal-provenance/1',
  app: 'sky',
  version: require('./version.cjs'),
  author: 'Code Lab (Grok Bot)',
  tag: 'CODELAB-SKY',
  created: '2026-11-29',
  baseline: { repo: 'tbirdpower3000/VR-Portal', sha: 'a38e2b4960e7c43786cd7cb8e8d39da56ca0bea0', engine: 'v1 1.15.0 / v2 2.38.0 on main; the Sky changes no engine file (VRE_HOST.lookDown used only if a home offers it)' },
  files: files.map((f) => ({ path: f, sha256: crypto.createHash('sha256').update(fs.readFileSync(path.join(dir, f))).digest('hex') })),
  tests: { command: 'node apps/sky/test/run-tests.cjs && node apps/sky/test/render.cjs && node apps/sky/test/home.cjs', needs: 'node 18+; playwright 1.48.0 with its chromium for render.cjs' },
  deps: [
    { name: 'three', version: 'r128', how: 'cdnjs, with SRI sha384 (same copy as the engine and games)', license: 'MIT' },
    { name: 'astronomy-engine', version: '2.1.19', how: 'vendored: vendor/astronomy-engine-2.1.19/astronomy.browser.min.js (npm sha512-8yWKNf7U...)', license: 'MIT (vendor/astronomy-engine-2.1.19/LICENSE)' },
    { name: 'Yale Bright Star Catalogue, 5th rev. ed. (V/50)', version: '1991', how: 'preprocessed into data/stars.bin by tools/build-data.cjs', license: 'VizieR V/50: free for scientific use with citation (Hoffleit & Warren 1991); see data/SOURCES.md' },
    { name: 'd3-celestial constellation lines and names', version: 'master, fetched 2026-11-29', how: 'preprocessed into data/constellations.json', license: 'BSD-3-Clause (data/LICENSE-d3-celestial.txt)' },
  ],
  qc: { status: qi > 0 ? process.argv[qi + 1] : (old.qc && old.qc.status) || 'NOT RUN', phone: 'UNKNOWN: not tried on a phone or in a Cardboard viewer' },
};
fs.writeFileSync(out, JSON.stringify(P, null, 2) + '\n');
console.log('provenance.json:', P.files.length, 'files, qc:', P.qc.status);
