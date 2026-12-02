// What a model holds, before it goes into a game: size, triangles, meshes, bones, animations, pictures.
//   node .claude/skills/asset-pipeline/inspect.cjs model.glb [more.glb ...]     (.glb or .gltf)
// Reads the file's own description only; nothing is run. Size is from the accessors' recorded bounds (the resting pose).
const fs = require('fs'), path = require('path');
function read(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32LE(0) === 0x46546c67) { const len = b.readUInt32LE(12); return { j: JSON.parse(b.slice(20, 20 + len).toString('utf8')), bytes: b.length }; }
  return { j: JSON.parse(b.toString('utf8')), bytes: b.length };
}
for (const file of process.argv.slice(2)) {
  const { j, bytes } = read(file), acc = j.accessors || [];
  let tris = 0; const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
  (j.meshes || []).forEach((m) => m.primitives.forEach((p) => { const ix = acc[p.indices], pos = acc[p.attributes.POSITION]; tris += (ix ? ix.count : pos ? pos.count : 0) / 3; if (pos && pos.min) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], pos.min[k]); hi[k] = Math.max(hi[k], pos.max[k]); } }));
  const joints = (j.skins || []).reduce((n, s) => n + s.joints.length, 0), bones = (j.skins || [])[0] ? j.skins[0].joints.map((i) => j.nodes[i].name) : [];
  const imgs = (j.images || []).map((im) => im.mimeType || (im.uri || '').slice(0, 30));
  console.log(path.basename(file) + ': ' + (bytes / 1024).toFixed(0) + ' KB, ' + Math.round(tris) + ' triangles, ' + (j.meshes || []).length + ' meshes, ' + (j.materials || []).length + ' materials, ' + imgs.length + ' pictures (' + imgs.join(', ') + ')');
  console.log('  size (resting pose, model units; a node\'s scale is not applied): ' + hi.map((v, k) => (v - lo[k]).toFixed(2)).join(' x ') + ' (x, y, z)');
  console.log('  bones: ' + joints + (bones.length ? ' (' + bones.filter((n) => !/finger|thumb|index|middle|ring|pinky|toe|tongue|eyelid|pole/i.test(n)).join(' ') + ')' : ''));
  console.log('  animations: ' + ((j.animations || []).map((a) => a.name).join(', ') || 'none'));
  console.log('  made by: ' + ((j.asset && j.asset.generator) || '?'));
}
