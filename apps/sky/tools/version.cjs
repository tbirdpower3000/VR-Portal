// @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal a38e2b4960e7c43786cd7cb8e8d39da56ca0bea0
// CODELAB-SKY: the app's version, read from sky.js (the one place it is written), for provenance.json and the tests
const m = require('fs').readFileSync(require('path').join(__dirname, '..', 'sky.js'), 'utf8').match(/const VERSION = '([^']+)'/);
module.exports = m ? m[1] : 'unknown';
