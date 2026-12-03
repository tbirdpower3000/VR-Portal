// Runs the outfit tailor (outfits.html) in a headless browser and writes each figure as a .glb, or draws the sheet.
//   node outfits-run.cjs <packs folder: base/ mco/ hair/> <three r160 package> <outdir> [figure ...]
// The added pieces are shaped on the figure as it stands in Idle_Loop: <outdir>/anims.glb must be there (models/ has it).
// The sheet comes as two pictures (<sheet>.png, <sheet>-2.png), four figures to each.
//   node outfits-run.cjs <packs folder> <three> <dir with the .glb files> --sheet <anims.glb> <sheet.png>
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path');
const [B, T, OUT, ...rest] = process.argv.slice(2), HERE = __dirname, sheet = rest[0] === '--sheet';
const ALL = ['cowboy', 'barman', 'cardplayer1', 'cardplayer2', 'townsman', 'townswoman', 'spaceman'];
const type = (f) => (f.endsWith('.js') ? 'text/javascript' : f.endsWith('.html') ? 'text/html' : f.endsWith('.png') ? 'image/png' : 'application/octet-stream');
const srv = http.createServer((q, s) => { const u = decodeURIComponent(q.url.split('?')[0]);
  const f = u.startsWith('/three/') ? path.join(T, u.slice(7)) : u.startsWith('/out/') ? path.join(OUT, u.slice(5)) : u === '/anims.glb' ? (sheet ? rest[1] : path.join(OUT, 'anims.glb')) : u === '/' ? path.join(HERE, sheet ? 'outfits-sheet.html' : 'outfits.html') : path.join(B, u);
  if (!f || !fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': type(f) }); fs.createReadStream(f).pipe(s); });
srv.listen(0, async () => { const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }), p = await b.newPage({ viewport: { width: 1800, height: 1500 } });
  p.on('pageerror', (e) => console.log('ERR', e.message)); p.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('CON', m.text().slice(0, 300)); });
  p.setDefaultTimeout(1200000);
  await p.goto('http://127.0.0.1:' + srv.address().port + '/'); await p.waitForFunction(() => window.ready, null, { timeout: 120000 });
  if (sheet) { const names = ALL.filter((n) => fs.existsSync(path.join(OUT, n + '.glb'))), strips = [], url = p.url();
    for (const n of names) { const q = await b.newPage(); q.setDefaultTimeout(1200000); q.on('pageerror', (e) => console.log('ERR', e.message)); await q.goto(url); await q.waitForFunction(() => window.ready); strips.push(await q.evaluate((n) => window.strip(n), n)); await q.close(); }
    const parts = []; for (let i = 0; i < names.length; i += 4) { const r = await p.evaluate(([s, n]) => window.compose(s, n), [strips.slice(i, i + 4), names.slice(i, i + 4)]); const f = rest[2].replace(/\.png$/, (i ? '-2' : '') + '.png'); fs.writeFileSync(f, Buffer.from(r.split(',')[1], 'base64')); console.log('sheet', f); } }
  else for (const n of rest.length ? rest : ALL) { const t0 = Date.now(); const r = await p.evaluate((n) => window.make(n), n); const buf = Buffer.from(r.glb, 'base64'); fs.writeFileSync(path.join(OUT, n + '.glb'), buf);
    console.log(JSON.stringify({ name: n, bytes: buf.length, tris: r.tris, parts: r.parts, hat: r.hat, dbg: r.dbg, s: Math.round((Date.now() - t0) / 1000) })); }
  await b.close(); srv.close(); });
