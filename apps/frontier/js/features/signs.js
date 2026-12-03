// Shop signs for Copper Creek's street: hand-painted wooden boards lettered in Rye (fonts/rye-latin-400.woff2, SIL OFL,
// see fonts/OFL.txt). Each sign is a thin plank board with a canvas picture on its face: planks with grain, nail heads,
// cream or ochre paint that is faded and chipped, and letters with a drop shadow. The board goes on a building's
// street-facing front, above its door: on the building models (scene objects named bld-<name>) when they are there,
// else on the box buildings of world.js. The boards are placed in the background, so the game never waits on them.
// Two upgrades: a second, smaller line of lettering on three boards (a tacked paper notice at the sheriff's, paint at the
// barber's, chalk at the assayer's), and bullets: a 'cc-shot' on a board paints a splintered hole on its canvas (six at most
// a board; the canvas texture is only updated on a hit) and rocks the board on its nails for a second (about 4 degrees).
//   setup(ctx) returns { update, ready, signs }; ready resolves to the list of placed signs (for the checks).

const SIGNS = [ /* (key: the model's name after bld-; box: the world.js shop it falls back to, by its door's x and front z) */
  { key: 'store', text: 'GENERAL STORE', paint: 'cream', w: 4.6, box: { x: -12, fz: 25, face: -1 } },
  { key: 'bank', text: 'BANK', paint: 'ochre', w: 2.8, box: { x: 3, fz: 25.5, face: -1 } },
  { key: 'hotel', text: 'HOTEL', paint: 'cream', w: 3.0, box: { x: 15, fz: 25, face: -1 } },
  { key: 'sheriff', text: 'SHERIFF', paint: 'ochre', w: 3.2, note: { text: 'REWARD $500 \u2014 LIGHTS IN THE SKY', kind: 'paper' }, box: { x: -15, fz: 6, face: 1 } },
  { key: 'barber', text: 'BARBER', paint: 'cream', w: 3.0, note: { text: 'SHAVE 10\u00a2 \u00b7 TEETH PULLED', kind: 'paint' }, box: { x: 15, fz: 6, face: 1 } },
  { key: 'assayer', alias: 'assay', text: 'ASSAYER', paint: 'ochre', w: 3.2, note: { text: 'NO SKY-METAL BOUGHT', kind: 'chalk' }, box: null } /* (only if a model of it is there) */
];
const H = 0.9, DEPTH = 0.07, STREET_Z = 17, BOX_GROUND = -0.5, BOX_DOOR_TOP = 2.0;
const MAX_HOLES = 6, ROCK_DEG = 4, ROCK_TIME = 1, ROCK_HZ = 2.5, ROCK_DECAY = 3.5;
const SALOON_DOOR = { x0: -1, x1: 1, z0: 6, z1: 11 }, KEEP_CLEAR = 2;
const PAINT = { cream: { base: '#e8d6aa', ink: '#5a1e12', trim: '#7a2a16' }, ochre: { base: '#c8913a', ink: '#2a1a10', trim: '#3a2414' } };

function rng(seed) { let s = seed >>> 0 || 1; return () => { s ^= s << 13; s ^= s >>> 17; s ^= s << 5; return ((s >>> 0) % 100000) / 100000; }; }
const seedOf = (t) => [...t].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 7);

async function loadRye() {
  try {
    if (document.fonts && [...document.fonts].some((f) => f.family.replace(/["']/g, '') === 'Rye' && f.status === 'loaded')) return 'Rye';
    const url = new URL('../../fonts/rye-latin-400.woff2', import.meta.url).href.split('?')[0];
    const ff = new FontFace('Rye', 'url(' + url + ') format("woff2")'); await ff.load(); document.fonts.add(ff);
    await document.fonts.load('64px Rye', 'GENERAL STORE'); return document.fonts.check('64px Rye') ? 'Rye' : 'fallback';
  } catch (e) { return 'fallback'; }
}

// ---- the picture on the board's face ----
function paintBoard(text, paintName, wM, family, note) {
  const W = 1024, Hpx = Math.round(W * H / wM), r = rng(seedOf(text)), P = PAINT[paintName];
  const c = document.createElement('canvas'); c.width = W; c.height = Hpx; const g = c.getContext('2d');
  // the planks: weathered brown wood with grain, dark gaps between them
  const n = 3, ph = Hpx / n;
  for (let i = 0; i < n; i++) {
    const y = i * ph, tone = 70 + r() * 25; g.fillStyle = 'rgb(' + (tone + 40 | 0) + ',' + (tone + 12 | 0) + ',' + (tone - 18 | 0) + ')'; g.fillRect(0, y, W, ph);
    for (let k = 0; k < 46; k++) { /* (grain: long wavy lines, darker and lighter) */
      const yy = y + r() * ph, amp = 1 + r() * 4, f = 0.004 + r() * 0.01, p0 = r() * 6; g.strokeStyle = r() < 0.6 ? 'rgba(40,22,10,' + (0.15 + r() * 0.25) + ')' : 'rgba(200,160,110,' + (0.08 + r() * 0.12) + ')';
      g.lineWidth = 0.6 + r() * 1.6; g.beginPath(); for (let x = 0; x <= W; x += 16) g.lineTo(x, yy + Math.sin(x * f + p0) * amp + Math.sin(x * f * 3.1) * amp * 0.3); g.stroke(); }
    if (r() < 0.8) { const kx = 60 + r() * (W - 120), ky = y + ph * (0.3 + r() * 0.4); g.fillStyle = 'rgba(45,24,10,0.55)'; g.beginPath(); g.ellipse(kx, ky, 10 + r() * 10, 4 + r() * 4, 0, 0, 7); g.fill(); } /* (a knot) */
    g.fillStyle = 'rgba(20,10,4,0.85)'; g.fillRect(0, y, W, 3); }
  // the paint: its own layer, so chips can be cut out of it and show the wood
  const pc = document.createElement('canvas'); pc.width = W; pc.height = Hpx; const p = pc.getContext('2d');
  p.fillStyle = P.base; p.fillRect(14, 10, W - 28, Hpx - 20);
  p.strokeStyle = P.trim; p.lineWidth = 7; p.strokeRect(30, 24, W - 60, Hpx - 48); p.lineWidth = 2; p.strokeRect(42, 36, W - 84, Hpx - 72);
  let size = Hpx * (note ? 0.4 : 0.56); const font = (s) => s + 'px ' + (family === 'Rye' ? 'Rye, ' : '') + 'Georgia, serif'; p.font = font(size);
  const maxW = W - 150, mw = p.measureText(text).width; if (mw > maxW) { size *= maxW / mw; p.font = font(size); }
  p.textAlign = 'center'; p.textBaseline = 'middle'; const ty = (note ? Hpx * 0.33 : Hpx / 2) + size * 0.06;
  const ny = Hpx * 0.72, meta = { noteRect: null, kind: note ? note.kind : null }; let ns = Hpx * 0.17, nmw = 0;
  if (note) { /* (the small line: as big as the board lets it be, fitted to the width) */
    p.font = font(ns); nmw = p.measureText(note.text).width; const nmax = (note.kind === 'paper' ? W - 230 : W - 150); if (nmw > nmax) { ns *= nmax / nmw; nmw = nmax; p.font = font(ns); nmw = p.measureText(note.text).width; } p.font = font(size); }
  p.fillStyle = 'rgba(20,10,4,0.55)'; p.fillText(text, W / 2 + size * 0.05, ty + size * 0.06); /* (the drop shadow, painted on) */
  p.fillStyle = P.ink; p.fillText(text, W / 2, ty);
  if (note && note.kind === 'paint') { p.font = font(ns); p.fillStyle = 'rgba(20,10,4,0.45)'; p.fillText(note.text, W / 2 + ns * 0.05, ny + ns * 0.05); p.fillStyle = P.ink; p.fillText(note.text, W / 2, ny); meta.noteRect = [W / 2 - nmw / 2, ny - ns * 0.5, nmw, ns]; }
  // faded: brush streaks along the grain, lighter where the sun took it
  for (let k = 0; k < 60; k++) { p.fillStyle = 'rgba(255,245,220,' + (0.03 + r() * 0.07) + ')'; p.fillRect(r() * W, r() * Hpx, 80 + r() * 300, 1 + r() * 4); }
  // chipped: bits of paint gone, mostly at the edges and along the plank gaps
  p.globalCompositeOperation = 'destination-out';
  const chip = (x, y, s) => { p.beginPath(); const m = 5 + (r() * 4 | 0); for (let j = 0; j < m; j++) { const a = j / m * 6.283, rr = s * (0.5 + r() * 0.7); p.lineTo(x + Math.cos(a) * rr, y + Math.sin(a) * rr * 0.6); } p.closePath(); p.fill(); };
  for (let k = 0; k < 70; k++) { const edge = r() < 0.5, x = edge ? (r() < 0.5 ? 14 + r() * 40 : W - 14 - r() * 40) : r() * W, y = edge ? r() * Hpx : (r() < 0.6 ? ((r() * n | 0) * ph + (r() - 0.5) * 10) : r() * Hpx); chip(x, y, 3 + r() * (edge ? 14 : 8)); }
  for (let k = 0; k < 200; k++) chip(r() * W, r() * Hpx, 0.8 + r() * 2); /* (fine flecks) */
  p.globalCompositeOperation = 'source-over';
  g.globalAlpha = 0.93; g.drawImage(pc, 0, 0); g.globalAlpha = 1;
  // grain showing through the thin paint, and the plank gaps over it
  for (let k = 0; k < 30; k++) { const yy = r() * Hpx; g.strokeStyle = 'rgba(60,35,15,' + (0.04 + r() * 0.06) + ')'; g.lineWidth = 1; g.beginPath(); g.moveTo(0, yy); for (let x = 0; x <= W; x += 32) g.lineTo(x, yy + Math.sin(x * 0.01 + k) * 2); g.stroke(); }
  for (let i = 1; i < n; i++) { g.fillStyle = 'rgba(20,10,4,0.8)'; g.fillRect(0, i * ph - 1, W, 3); }
  if (note && note.kind === 'chalk') { /* (chalked on: rough strokes, doubled, with dust gaps) */
    const cc = document.createElement('canvas'); cc.width = W; cc.height = Hpx; const q = cc.getContext('2d'); q.font = font(ns); q.textAlign = 'center'; q.textBaseline = 'middle';
    q.fillStyle = 'rgba(244,240,226,0.9)'; q.fillText(note.text, W / 2, ny); q.fillStyle = 'rgba(244,240,226,0.5)'; q.fillText(note.text, W / 2 + 1.2, ny + 1);
    q.globalCompositeOperation = 'destination-out'; for (let k = 0; k < 160; k++) { q.globalAlpha = 0.3 + r() * 0.5; q.fillRect(W / 2 - nmw / 2 + r() * nmw, ny - ns * 0.5 + r() * ns, 1 + r() * 3, 1 + r() * 2); }
    g.drawImage(cc, 0, 0); meta.noteRect = [W / 2 - nmw / 2, ny - ns * 0.5, nmw, ns]; }
  if (note && note.kind === 'paper') { /* (a paper notice, tacked up, a little crooked) */
    const pw = nmw + 56, ph = Hpx * 0.27; meta.noteRect = [W / 2 - pw / 2, ny - ph / 2, pw, ph]; g.save(); g.translate(W / 2, ny); g.rotate(-0.025);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(-pw / 2 + 4, -ph / 2 + 5, pw, ph);
    const pg = g.createLinearGradient(0, -ph / 2, 0, ph / 2); pg.addColorStop(0, '#f1e6c4'); pg.addColorStop(1, '#d9c9a0'); g.fillStyle = pg; g.fillRect(-pw / 2, -ph / 2, pw, ph);
    g.strokeStyle = 'rgba(90,60,30,0.45)'; g.lineWidth = 1.5; g.strokeRect(-pw / 2 + 5, -ph / 2 + 5, pw - 10, ph - 10);
    g.font = font(ns); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = '#2e1208'; g.fillText(note.text, 0, 5);
    g.fillStyle = 'rgba(0,0,0,0.4)'; g.beginPath(); g.arc(1.5, -ph / 2 + 11, 6, 0, 7); g.fill(); g.fillStyle = '#9a2a1c'; g.beginPath(); g.arc(0, -ph / 2 + 9, 6, 0, 7); g.fill(); g.fillStyle = '#e8a090'; g.beginPath(); g.arc(-2, -ph / 2 + 7, 2, 0, 7); g.fill();
    g.restore(); }
  // nail heads: two at each end of each plank, rusty iron with a glint
  for (let i = 0; i < n; i++) for (const x of [22, W - 22]) { const y = i * ph + ph / 2 + (r() - 0.5) * 6;
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.beginPath(); g.arc(x + 1.5, y + 2, 7, 0, 7); g.fill();
    const gr = g.createRadialGradient(x - 2, y - 2, 1, x, y, 7); gr.addColorStop(0, '#b0a090'); gr.addColorStop(0.4, '#5a4636'); gr.addColorStop(1, '#2a1c12'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, 6, 0, 7); g.fill(); }
  c.meta = meta; return c;
}

// a bullet hole: dark centre, a ring of bare wood, splinters (light) and cracks (dark) going out
function paintHole(c, x, y, seed) {
  const g = c.getContext('2d'), r = rng(seed), m = 7 + (r() * 4 | 0);
  g.save(); g.translate(x, y);
  g.fillStyle = 'rgba(224,182,122,0.9)'; g.beginPath(); for (let j = 0; j < m * 2; j++) { const a = j / (m * 2) * 6.283 + r() * 0.2, rr = j % 2 ? 9 + r() * 5 : 14 + r() * 12; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr); } g.closePath(); g.fill();
  for (let j = 0; j < m; j++) { const a = j / m * 6.283 + r() * 0.4, len = 16 + r() * 22; g.strokeStyle = r() < 0.5 ? 'rgba(236,200,140,0.95)' : 'rgba(30,16,8,0.8)'; g.lineWidth = 1 + r() * 1.6; g.beginPath(); g.moveTo(Math.cos(a) * 5, Math.sin(a) * 5); g.lineTo(Math.cos(a + 0.12) * len * 0.55, Math.sin(a + 0.12) * len * 0.55); g.lineTo(Math.cos(a) * len, Math.sin(a) * len); g.stroke(); }
  g.fillStyle = 'rgba(0,0,0,0.5)'; g.beginPath(); g.arc(0, 0, 8, 0, 7); g.fill(); g.fillStyle = '#0a0503'; g.beginPath(); g.arc(0, 0, 5.5, 0, 7); g.fill();
  g.restore();
}

export function setup(ctx) {
  const { THREE, scene, renderer } = ctx;
  const group = new THREE.Group(); group.name = 'signs'; scene.add(group);
  const edgeMat = new THREE.MeshStandardMaterial({ color: 0x5a3c22, roughness: 0.95 });
  const aniso = Math.min(8, (renderer.capabilities && renderer.capabilities.getMaxAnisotropy()) || 1);
  const placed = [], faces = new Map(), metas = new Map(), holes = new Map(), rocking = []; 
  const _v = new THREE.Vector3(), _qz = new THREE.Quaternion(), _az = new THREE.Vector3(0, 0, 1);
  let family = null;

  const nearSaloonDoor = (x, z) => Math.hypot(Math.max(SALOON_DOOR.x0 - x, 0, x - SALOON_DOOR.x1), Math.max(SALOON_DOOR.z0 - z, 0, z - SALOON_DOOR.z1)) < KEEP_CLEAR;
  const faceOf = (s) => { if (!faces.has(s.key)) { /* (one painted face a sign, kept when the sign moves) */
    const cv = paintBoard(s.text, s.paint, s.w, family, s.note); metas.set(s.key, cv.meta); const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = aniso;
    faces.set(s.key, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.82, metalness: 0 })); } return faces.get(s.key); };

  function makeSign(s, pos, nz, anchor) {
    if (nearSaloonDoor(pos.x, pos.z)) return null;
    const m = new THREE.Mesh(new THREE.BoxGeometry(s.w, H, DEPTH), [edgeMat, edgeMat, edgeMat, edgeMat, faceOf(s), edgeMat]); /* (+z is the painted face) */
    m.name = 'sign-' + s.key; m.position.copy(pos); m.position.z += nz * (DEPTH / 2 + 0.03); m.rotation.y = nz > 0 ? 0 : Math.PI; m.castShadow = true; m.receiveShadow = true;
    m.userData = { text: s.text, font: family, anchor, paint: s.paint, width: s.w, height: H, normal: new THREE.Vector3(0, 0, nz), key: s.key, note: s.note ? s.note.text : null, noteKind: s.note ? s.note.kind : null, noteRect: (metas.get(s.key) || {}).noteRect || null };
    group.add(m); placed.push(m); return m;
  }

  // where a sign goes on a building model: standing on the front edge of its porch roof (the usual false-front sign,
  // about door height + 1.2 m), found by rays dropped onto the porch; with no porch roof, on the front wall at that height
  function frontOf(obj) {
    obj.updateMatrixWorld(true); const bb = new THREE.Box3().setFromObject(obj); if (bb.isEmpty()) return null;
    const u = obj.userData || {}, nz = u.face || ((bb.min.z + bb.max.z) / 2 > STREET_Z ? -1 : 1);
    const cx = u.front ? u.front.x : (bb.min.x + bb.max.x) / 2, edge = u.front ? u.front.z : (nz < 0 ? bb.min.z : bb.max.z), base = bb.min.y;
    const rc = new THREE.Raycaster(), hits = [];
    for (const dx of [-0.6, 0, 0.6]) { rc.set(new THREE.Vector3(cx + dx, bb.max.y + 1, edge - nz * 0.35), new THREE.Vector3(0, -1, 0)); rc.far = bb.max.y - base + 2;
      const h = rc.intersectObject(obj, true).find((q) => q.point.y > base + 2.4 && q.point.y < base + 5.5); if (h) hits.push(h.point.y); }
    if (hits.length >= 2) { /* (a porch roof: the sign stands on its front edge) */
      const roof = Math.max(...hits); let z = edge;
      rc.set(new THREE.Vector3(cx, roof - 0.12, edge + nz * 2), new THREE.Vector3(0, 0, -nz)); rc.far = 4; const e = rc.intersectObject(obj, true)[0]; if (e) z = e.point.z;
      return { pos: new THREE.Vector3(cx, roof + H / 2 + 0.02, z), nz, how: 'porch roof' }; }
    const y = Math.min(base + 3.4, bb.max.y - H / 2 - 0.1); let wall = null; /* (no porch roof: on the wall behind any posts) */
    for (const dx of [-0.4, 0, 0.4]) { rc.set(new THREE.Vector3(cx + dx, y, edge + nz * 2), new THREE.Vector3(0, 0, -nz)); rc.far = (bb.max.z - bb.min.z) + 2;
      const h = rc.intersectObject(obj, true)[0]; if (h && (wall === null || h.point.z * -nz > wall * -nz)) wall = h.point.z; }
    return { pos: new THREE.Vector3(cx, y, wall === null ? edge : wall), nz, how: 'wall' };
  }

  const findModels = () => { const out = []; scene.traverse((o) => { if (/^bld-/.test(o.name || '')) out.push(o); }); return out; };
  let laidFor = -1;
  function layout() { /* (lay the signs out for the buildings there now; run again if the town's models arrive later) */
    const models = findModels(); laidFor = models.length;
    placed.forEach((m) => { group.remove(m); m.geometry.dispose(); }); placed.length = 0; rocking.length = 0;
    const boxes = models.map((o) => new THREE.Box3().setFromObject(o));
    const inModel = (x, z) => boxes.some((b) => x > b.min.x - 0.5 && x < b.max.x + 0.5 && z > b.min.z - 0.5 && z < b.max.z + 0.5);
    for (const s of SIGNS) {
      const o = models.find((m) => m.name === 'bld-' + s.key || (s.alias && m.name === 'bld-' + s.alias)), f = o && frontOf(o);
      if (f) { const m = makeSign(s, f.pos, f.nz, o.name); if (m) m.userData.mount = f.how; continue; }
      if (!s.box || inModel(s.box.x, s.box.fz)) continue; /* (a model stands where its box was: no sign floating in it) */
      const m = makeSign(s, new THREE.Vector3(s.box.x, BOX_GROUND + 4.1, s.box.fz + s.box.face * 0.13), s.box.face, 'box'); /* (on the false front's outer face (walls 0.25 thick), above the porch roof: door top + 1.6) */
      if (m) m.userData.mount = 'false front';
    }
    return placed;
  }

  async function place() {
    family = await loadRye();
    const F0 = Date.now(), F = () => window.__frontier; /* (wait for the town's models: until the town is in, or about 10 s) */
    while (Date.now() - F0 < 10000) { const f = F(); if (f && ('town' in f.featureErrors || f.feats.some((x) => x.name === 'town'))) break; await new Promise((r) => setTimeout(r, 250)); }
    return layout();
  }
  const ready = place().catch((e) => { console.warn('signs:', e); return placed; });
  // a bullet: the hole goes on the canvas where the shot landed (front face only, six a sign), and the board rocks on its nails:
  // a damped swing about the top edge, about ROCK_DEG degrees, over ROCK_TIME s. The texture is updated here and nowhere else.
  function onShot(ev) {
    const d = ev && ev.detail; if (!d || !d.object || !d.point) return;
    let m = d.object; while (m && placed.indexOf(m) < 0) m = m.parent; if (!m) return;
    m.updateWorldMatrix(true, false); const l = m.worldToLocal(_v.set(d.point.x, d.point.y, d.point.z)), u = m.userData, n = holes.get(u.key) || 0;
    if (l.z > DEPTH * 0.25 && Math.abs(l.x) < u.width / 2 - 0.03 && Math.abs(l.y) < H / 2 - 0.03 && n < MAX_HOLES) {
      const map = m.material[4].map, cv = map.image; holes.set(u.key, n + 1);
      paintHole(cv, (l.x / u.width + 0.5) * cv.width, (0.5 - l.y / H) * cv.height, seedOf(u.text) + n * 977); map.needsUpdate = true; }
    if (!u.rock) { u.rock = { t: 0, p: m.position.clone(), q: m.quaternion.clone() }; rocking.push(m); } else u.rock.t = 0;
  }
  function rock(dt) {
    for (let i = rocking.length - 1; i >= 0; i--) { const m = rocking[i], r = m.userData.rock; r.t += dt;
      if (r.t >= ROCK_TIME) { m.position.copy(r.p); m.quaternion.copy(r.q); m.userData.rock = null; rocking.splice(i, 1); continue; }
      const a = ROCK_DEG * Math.PI / 180 / 0.705 * Math.exp(-ROCK_DECAY * r.t) * Math.sin(6.2832 * ROCK_HZ * r.t); /* (0.705 = the swing's first peak, so the peak is ROCK_DEG) */
      m.quaternion.copy(r.q).multiply(_qz.setFromAxisAngle(_az, a)); m.position.copy(r.p).add(_v.set(H / 2 * Math.sin(a), H / 2 * (1 - Math.cos(a)), 0).applyQuaternion(r.q)); } }
  window.addEventListener('cc-shot', onShot);
  let age = 0, since = 0, seen = -1, seenAt = 0;
  function update(dt) {
    if (rocking.length) rock(dt); /* (twice a second, for two minutes: if the number of building models changed and has held for 1.5 s, lay out again) */
    if (laidFor < 0 || age > 120) return; age += dt; since += dt; if (since < 0.5) return; since = 0;
    const n = findModels().length; if (n !== seen) { seen = n; seenAt = age; return; }
    if (n !== laidFor && age - seenAt > 1.5) try { layout(); } catch (e) { console.warn('signs:', e); } }
  return { update, ready, signs: placed, layout, holes, onShot };
}
