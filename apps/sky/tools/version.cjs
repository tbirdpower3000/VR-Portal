// @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal c3307b4fa40d461c72e2c87a5254cca0dbba0cbf
// CODELAB-SKY: the app's version, read from sky.js (the one place it is written), for provenance.json and the tests
const m = require('fs').readFileSync(require('path').join(__dirname, '..', 'sky.js'), 'utf8').match(/const VERSION = '([^']+)'/);
module.exports = m ? m[1] : 'unknown';
