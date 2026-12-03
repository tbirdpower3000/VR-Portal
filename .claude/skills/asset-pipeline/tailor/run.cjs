const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const B = process.argv[2], T = process.argv[3], OUT = process.argv[4];
const srv = http.createServer((q, s) => { let u = decodeURIComponent(q.url.split('?')[0]); const f = u.startsWith('/three/') ? path.join(T, u.slice(7)) : path.join(B, u === '/' ? 'tailor.html' : u); if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : f.endsWith('.html') ? 'text/html' : 'application/octet-stream' }); fs.createReadStream(f).pipe(s); });
srv.listen(0, async () => { const b = await chromium.launch(), p = await b.newPage(); p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => { if (m.type() === 'error') console.log('CON', m.text().slice(0, 200)); });
  await p.goto('http://127.0.0.1:' + srv.address().port + '/'); await p.waitForFunction(() => window.ready, null, { timeout: 30000 });
  const r = await p.evaluate(() => window.dress()); fs.writeFileSync(path.join(OUT, 'cowboy.glb'), Buffer.from(r.cow, 'base64')); fs.writeFileSync(path.join(OUT, 'anims.glb'), Buffer.from(r.anims, 'base64'));
  console.log(JSON.stringify({ clips: r.clips, regions: r.regions, hat: r.hat, waist: r.waist })); await b.close(); srv.close(); });
