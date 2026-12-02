// glTF with data: URIs -> one GLB. Buffers concatenated (4-aligned), images moved into bufferViews.
const fs = require('fs'), [src, out] = process.argv.slice(2), j = JSON.parse(fs.readFileSync(src, 'utf8'));
const dec = (uri) => Buffer.from(uri.slice(uri.indexOf(',') + 1), 'base64'), pad = (n) => (n + 3) & ~3;
const parts = []; let len = 0; const add = (b) => { const at = len; parts.push(b); const p = pad(b.length) - b.length; if (p) parts.push(Buffer.alloc(p)); len += pad(b.length); return at; };
const starts = j.buffers.map((b) => add(dec(b.uri)));
j.bufferViews.forEach((v) => { v.byteOffset = (v.byteOffset || 0) + starts[v.buffer]; v.buffer = 0; });
(j.images || []).forEach((im) => { if (im.uri && im.uri.startsWith('data:')) { const b = dec(im.uri), at = add(b); im.mimeType = im.uri.slice(5, im.uri.indexOf(';')); delete im.uri; im.bufferView = j.bufferViews.push({ buffer: 0, byteOffset: at, byteLength: b.length }) - 1; } });
j.buffers = [{ byteLength: len }];
let js = Buffer.from(JSON.stringify(j)); js = Buffer.concat([js, Buffer.alloc(pad(js.length) - js.length, 0x20)]);
const bin = Buffer.concat(parts), H = Buffer.alloc(12), J = Buffer.alloc(8), B = Buffer.alloc(8);
H.writeUInt32LE(0x46546c67, 0); H.writeUInt32LE(2, 4); H.writeUInt32LE(12 + 8 + js.length + 8 + bin.length, 8);
J.writeUInt32LE(js.length, 0); J.writeUInt32LE(0x4e4f534a, 4); B.writeUInt32LE(bin.length, 0); B.writeUInt32LE(0x004e4942, 4);
fs.writeFileSync(out, Buffer.concat([H, J, js, B, bin]));
