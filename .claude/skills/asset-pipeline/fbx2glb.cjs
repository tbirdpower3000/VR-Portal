// An FBX model (with its animations) to binary glTF, in a desktop browser with three.js r128's own FBX loader and glTF
// exporter (no Blender on this machine). Each mesh's colour areas are made one first: with two or more, the exporter
// wrote the mesh out many times over (a 440-triangle dolphin came out at 19,360), and the games draw models in one
// material anyway (VRE.ink3d, or the game's own).
//   node .claude/skills/asset-pipeline/fbx2glb.cjs in.fbx out.glb
const { chromium } = require('playwright'); const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), { execSync } = require('child_process');
const [src, out] = process.argv.slice(2); if (!src || !out) { console.error('usage: node fbx2glb.cjs in.fbx out.glb'); process.exit(2); }
const dir = path.join(os.tmpdir(), 'vr-run-three'), P = path.join(dir, 'package');
if (!fs.existsSync(path.join(P, 'examples/js/exporters/GLTFExporter.js'))) { fs.mkdirSync(dir, { recursive: true }); execSync('npm pack three@0.128.0 --silent && tar xzf three-0.128.0.tgz', { cwd: dir, stdio: 'ignore' }); }
const files = { '/three.js': 'build/three.min.js', '/fflate.js': 'examples/js/libs/fflate.min.js', '/fbx.js': 'examples/js/loaders/FBXLoader.js', '/gltf.js': 'examples/js/exporters/GLTFExporter.js' };
const page = '<!doctype html><script src="three.js"></script><script src="fflate.js"></script><script src="fbx.js"></script><script src="gltf.js"></script>';
const server = http.createServer((q, s) => { const u = q.url.split('?')[0]; if (u === '/') { s.writeHead(200, { 'content-type': 'text/html' }); return s.end(page); } if (u === '/in.fbx') return fs.createReadStream(src).pipe(s); if (files[u]) return fs.createReadStream(path.join(P, files[u])).pipe(s); s.writeHead(404); s.end(); });
server.listen(0, '127.0.0.1', async () => {
  const b = await chromium.launch(), p = await b.newPage(); p.on('pageerror', (e) => console.error('page:', e.message));
  await p.goto('http://127.0.0.1:' + server.address().port + '/');
  const r = await p.evaluate(() => new Promise((res, rej) => new THREE.FBXLoader().load('in.fbx', (o) => {
    const meshes = []; o.traverse((m) => { if (!m.isMesh) return; if (Array.isArray(m.material)) { m.geometry.clearGroups(); m.material = m.material[0]; } meshes.push(m.name + (m.isSkinnedMesh ? ' (skinned)' : '')); });
    new THREE.GLTFExporter().parse(o, (buf) => { let s = ''; const u = new Uint8Array(buf); for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768)); res({ b64: btoa(s), meshes, anims: o.animations.map((a) => a.name + ' ' + a.duration.toFixed(2) + ' s') }); }, { binary: true, animations: o.animations, onlyVisible: false });
  }, undefined, (e) => rej(String(e)))));
  fs.writeFileSync(out, Buffer.from(r.b64, 'base64'));
  console.log('wrote ' + out + ': meshes ' + r.meshes.join(', ') + '; animations ' + (r.anims.join(', ') || 'none'));
  await b.close(); server.close();
});
