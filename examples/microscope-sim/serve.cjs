// Runs the microscope simulation on this computer: works out the slide again from the model, then serves the
// repository on this computer only and opens the page in the browser.
//   node examples/microscope-sim/serve.cjs            (or double-click run-sim.cmd beside this file)
// Stop it with Ctrl+C or by closing its window.
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), { execFileSync, exec } = require('child_process');
const ROOT = path.join(__dirname, '..', '..'), PORT = +process.env.PORT || 5530;
console.log('Working out the slide from the model...');
execFileSync(process.execPath, [path.join(__dirname, 'sim_rail.cjs')], { stdio: 'inherit' });
console.log('Making the parts list...');
execFileSync(process.execPath, [path.join(__dirname, 'parts_list.cjs')], { stdio: 'ignore' });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.cjs': 'text/javascript', '.json': 'application/json', '.stl': 'application/octet-stream', '.css': 'text/css', '.png': 'image/png', '.glb': 'model/gltf-binary' };
http.createServer((req, res) => {
  const p = path.normalize(path.join(ROOT, decodeURIComponent(req.url.split('?')[0])));
  if (!p.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
  let f = p; try { if (fs.statSync(f).isDirectory()) f = path.join(f, 'index.html'); } catch (e) {}
  fs.readFile(f, (err, b) => { if (err) { res.writeHead(404); return res.end('not found'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }); res.end(b); });
}).listen(PORT, '127.0.0.1', () => {
  const url = 'http://127.0.0.1:' + PORT + '/examples/microscope-sim/';
  console.log('\nThe simulation is at ' + url + '\nIt plays the routine once; reload the page to play it again. Close this window to stop.');
  exec('start "" "' + url + '"');
});
