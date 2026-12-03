// The story (0.5.0), chapter one: "The Light East of Town". A feature of its own (js/features/story.js): setup(ctx)
// returns { update(dt, t, playing) }.
// Wade Callahan and his wife Eliza keep a ranch outside Copper Creek. Three nights ago a light came down east of town;
// the next morning Eliza was gone and the town half emptied. Wade is looking for her.
//   Steps (the objective line, top centre, small, changes with each):
//     1 "Ask around the saloon about Eliza."            the barman, 3 lines            (E near him)
//     2 "Read the notice at the sheriff's office."     a MISSING notice by the door   (E near it)
//     3 "Ride out east to where the light came down."  within 40 m of the wreck
//     4 "Search the wreck for any sign of Eliza."      her ribbon and hand mirror by the dome (E), then the stranger (E)
//     5 "Follow the trail."                            glowing three-toed prints to a cleft in the north-east rocks
//     6 the chapter is complete (a title card)
//   Talking: an "E" prompt shows bottom centre when Wade is within 2.2 m of something to talk to or pick up and roughly
//   facing it (his body or the camera within 70 degrees of it). E shows subtitles at the bottom, a line at a time; E or a
//   click moves on. Nothing is drawn over the middle of the view. A click that moves the subtitles on is not a shot.
//   Progress: localStorage 'cc-story' ({ step, ribbon }), in try/catch: the game runs the same without it. A button with
//   id "story-reset" anywhere on the page (the start card) starts the story over.
// The props (the notice, the ribbon, the mirror, the trail, the cleft) are made once; the trail is one instanced mesh.
// Nothing is made per picture. For checks: ctx.world.story = { step, hasRibbon, set(n), talk(id), reset(), near, line, ribbon (the mesh), trail, notice, ... }.

const KEY = 'cc-story', REACH = 2.2, FACE_COS = Math.cos(70 * Math.PI / 180), WRECK_R = 40, END_R = 4.5;
const WRECK = { x: 75, z: -75 }, CLEFT = { x: 160, z: -150 }, GROUND = -0.5;
const BARMAN_AT = { x: -7.3, z: 5.1 }, SPACEMAN_AT = { x: 99.2, z: -56.1 };
const RIBBON_AT = { x: 90.4, z: -54.4 }, MIRROR_AT = { x: 91.0, z: -53.8 };
const OBJ = ['', 'Ask around the saloon about Eliza.', 'Read the notice at the sheriff’s office.', 'Ride out east to where the light came down.',
  'Search the wreck for any sign of Eliza.', 'Follow the trail.', 'Complete. To be continued.'];
const OBJ_4B = 'Speak to the stranger by the dome.'; /* (step 4, once the ribbon is found: says who to go to) */
const TITLE = 'Chapter One: The Light East of Town';
// the lines (speaker, words)
const TALK = {
  barman: { prompt: 'Talk to the barman', lines: [
    ['Barman', 'Saw it myself, Mr. Callahan. A green light, come down slow past the assay office.'],
    ['Barman', 'Two hands from the livery rode out to look. Ain’t come back. Town’s been half empty since.'],
    ['Barman', 'Sheriff’s put up a notice. Your Eliza’s on it. I’m sorry, Wade.']] },
  notice: { prompt: 'Read the notice', lines: [
    ['Notice', 'MISSING since the night of the light: Eliza Callahan, of the Callahan ranch.'],
    ['Notice', 'Also Ezra Pell and Tom Whitlow, hands at the Copper Creek livery. Any word, see the Sheriff.'],
    ['Wade', 'East, then. Where the light came down.']] },
  ribbon: { prompt: 'Pick up the ribbon', lines: [
    ['Wade', 'Eliza’s ribbon. She was here.']] },
  spaceman: { prompt: 'Talk to the stranger', lines: [
    ['Stranger', 'Easy, friend. I’m not one of them. Just a traveller, stranded when their ship came down on mine.'],
    ['Stranger', 'They took the woman north, to the cliffs. Their tracks still glow. Follow them.']] },
};

export function setup(ctx) {
  const { THREE, scene, world, player, camera } = ctx;
  const P = player.position, S = player.state;

  // ---- saved progress ----
  const st = { step: 1, ribbon: false };
  try { const v = JSON.parse(localStorage.getItem(KEY) || 'null'); if (v && v.step >= 1 && v.step <= 6) { st.step = v.step | 0; st.ribbon = !!v.ribbon; } } catch (e) { /* (no storage: start at the start) */ }
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ step: st.step, ribbon: st.ribbon })); } catch (e) { /* fine */ } };

  // ---- the page parts ----
  const css = document.createElement('style');
  css.textContent = '#cc-obj{position:fixed;left:50%;top:12px;transform:translateX(-50%);z-index:6;pointer-events:none;max-width:min(560px,calc(100% - 480px));min-width:200px;text-align:center;'
    + 'padding:5px 14px;border-radius:6px;background:rgba(26,18,12,.62);color:#f1e4c8;font:17px/1.35 Georgia,"Times New Roman",serif}'
    + '#cc-obj b{color:#c89a4a;font-weight:normal;margin-right:8px}'
    + '#cc-prompt{position:fixed;left:50%;bottom:150px;transform:translateX(-50%);z-index:7;pointer-events:none;padding:6px 14px;border-radius:6px;background:rgba(26,18,12,.8);color:#f1e4c8;font:18px/1.3 Georgia,"Times New Roman",serif;white-space:nowrap}'
    + '#cc-prompt kbd{display:inline-block;min-width:22px;margin-right:9px;padding:0 6px;border:1px solid #c89a4a;border-radius:4px;color:#f4dca8;font:17px/1.4 Georgia,serif;text-align:center}'
    + '#cc-sub{position:fixed;left:50%;bottom:44px;transform:translateX(-50%);z-index:8;width:min(760px,calc(100% - 32px));box-sizing:border-box;padding:10px 18px 8px;border-radius:8px;background:rgba(18,12,8,.82);color:#f1e4c8;font:19px/1.45 Georgia,"Times New Roman",serif;cursor:pointer}'
    + '#cc-sub .who{color:#c89a4a;margin-right:8px}#cc-sub .more{display:block;text-align:right;color:#b9a582;font-size:16px;margin-top:2px}'
    + '#cc-title{position:fixed;left:50%;top:18%;transform:translateX(-50%);z-index:8;pointer-events:none;text-align:center;color:#f4dca8;font:30px/1.3 Georgia,"Times New Roman",serif;letter-spacing:.04em;text-shadow:0 2px 10px #000,0 0 2px #000;width:min(820px,calc(100% - 32px))}'
    + '#cc-title small{display:block;margin-top:8px;font-size:18px;color:#efe2c6;letter-spacing:.01em}';
  document.head.appendChild(css);
  const mk = (id, tag) => { const d = document.createElement(tag || 'div'); d.id = id; d.hidden = true; document.body.appendChild(d); return d; };
  const objEl = mk('cc-obj'), promptEl = mk('cc-prompt'), subEl = mk('cc-sub'), titleEl = mk('cc-title');
  const objMark = document.createElement('b'); objMark.textContent = 'Chapter One'; const objText = document.createElement('span'); objEl.append(objMark, objText);
  const promptKey = document.createElement('kbd'); promptKey.textContent = 'E'; const promptText = document.createElement('span'); promptEl.append(promptKey, promptText);
  const subWho = document.createElement('span'); subWho.className = 'who'; const subLine = document.createElement('span'); const subMore = document.createElement('span'); subMore.className = 'more'; subMore.textContent = 'E or click to continue';
  subEl.append(subWho, subLine, subMore);
  const titleMain = document.createElement('span'), titleSmall = document.createElement('small'); titleEl.append(titleMain, titleSmall);

  // ---- the MISSING notice: paper on the sheriff's front, beside the door ----
  const noticeTex = (() => {
    const W = 512, Hh = 700, c = document.createElement('canvas'); c.width = W; c.height = Hh; const x = c.getContext('2d');
    x.fillStyle = '#e9dcb8'; x.fillRect(0, 0, W, Hh);
    for (let i = 0; i < 900; i++) { const v = (Math.sin(i * 12.9898) * 43758.5453) % 1; x.fillStyle = 'rgba(120,90,50,' + (0.03 + Math.abs(v) * 0.06).toFixed(3) + ')'; x.fillRect(Math.abs(v * 7919) % W, Math.abs(v * 104729) % Hh, 3, 2); }
    const edge = x.createRadialGradient(W / 2, Hh / 2, Hh * 0.3, W / 2, Hh / 2, Hh * 0.75); edge.addColorStop(0, 'rgba(120,80,30,0)'); edge.addColorStop(1, 'rgba(120,80,30,0.35)'); x.fillStyle = edge; x.fillRect(0, 0, W, Hh);
    x.fillStyle = '#2a1a10'; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    x.font = 'bold 104px Georgia, serif'; x.fillText('MISSING', W / 2, 120);
    x.fillRect(48, 146, W - 96, 4);
    x.font = 'italic 30px Georgia, serif'; x.fillText('since the night of the light', W / 2, 192);
    x.font = 'bold 54px Georgia, serif'; x.fillText('ELIZA CALLAHAN', W / 2, 282);
    x.font = '28px Georgia, serif'; x.fillText('of the Callahan ranch', W / 2, 322);
    x.fillRect(150, 356, W - 300, 2);
    x.font = 'bold 40px Georgia, serif'; x.fillText('EZRA PELL', W / 2, 420); x.fillText('TOM WHITLOW', W / 2, 470);
    x.font = '28px Georgia, serif'; x.fillText('hands at the livery', W / 2, 508);
    x.fillRect(48, 550, W - 96, 2);
    x.font = '30px Georgia, serif'; x.fillText('Any word, see the Sheriff.', W / 2, 600);
    x.font = 'italic 24px Georgia, serif'; x.fillText('Copper Creek', W / 2, 650);
    const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; })();
  const notice = new THREE.Group(); notice.name = 'story-notice';
  { const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.56, 0.766), new THREE.MeshStandardMaterial({ map: noticeTex, roughness: 0.95 })); paper.receiveShadow = true; notice.add(paper);
    const pinM = new THREE.MeshStandardMaterial({ color: 0x8a8070, metalness: 0.6, roughness: 0.4 }), pinG = new THREE.SphereGeometry(0.012, 8, 6);
    for (const [px, py] of [[-0.24, 0.35], [0.24, 0.35], [-0.24, -0.35], [0.24, -0.35]]) { const pin = new THREE.Mesh(pinG, pinM); pin.position.set(px, py, 0.006); notice.add(pin); } }
  scene.add(notice);
  const noticeAt = { x: -8.2, z: 24.57, y: 1.45, face: -1, placed: 'fallback' }; /* (until the town is there: in front of the sheriff's wall line) */
  function placeNotice() {
    notice.position.set(noticeAt.x, noticeAt.y, noticeAt.z); notice.rotation.set(0, noticeAt.face < 0 ? Math.PI : 0, 0); notice.updateMatrixWorld(true);
    T.notice.x = noticeAt.x + noticeAt.face * 0.9; T.notice.z = noticeAt.z + noticeAt.face * 0.9; T.notice.ax = noticeAt.x; T.notice.az = noticeAt.z; }
  // the town's sheriff building (town.js): its walls' front face, beside its door (the kit's door is 1.85 m off the front's middle)
  function findSheriff() {
    const b = scene.getObjectByName('bld-sheriff'), info = scene.userData.townInfo; if (!b || !b.userData || !b.userData.front) return false;
    const u = b.userData, face = u.face < 0 ? -1 : 1, rec = info && info.buildings && info.buildings.find((q) => q.name === 'sheriff');
    const wallZ = rec ? (face < 0 ? rec.wall[0][2] : rec.wall[1][2]) : u.front.z - face * 2.1;
    noticeAt.x = u.front.x - face * 0.5; noticeAt.z = wallZ + face * 0.025; noticeAt.y = (u.front.y || GROUND) + 1.95; noticeAt.face = face; noticeAt.placed = 'bld-sheriff';
    placeNotice(); return true;
  }

  // ---- Eliza's things by the dome: a red ribbon tied in a bow, and her hand mirror ----
  const things = new THREE.Group(); things.name = 'story-eliza-things'; scene.add(things);
  const ribbonM = new THREE.MeshStandardMaterial({ color: 0xb01822, roughness: 0.55, emissive: 0x3a0406 });
  const ribbon = new THREE.Group(); ribbon.name = 'story-ribbon';
  { const loopG = new THREE.TorusGeometry(0.055, 0.014, 6, 16); loopG.scale(1, 0.55, 0.45);
    for (const s of [-1, 1]) { const l = new THREE.Mesh(loopG, ribbonM); l.position.set(s * 0.05, 0, 0); l.rotation.z = s * 0.25; ribbon.add(l); }
    const knot = new THREE.Mesh(new THREE.SphereGeometry(0.02, 8, 6), ribbonM); knot.scale.set(1, 0.8, 0.6); ribbon.add(knot);
    const tailG = new THREE.BoxGeometry(0.028, 0.15, 0.004); tailG.translate(0, -0.075, 0);
    for (const s of [-1, 1]) { const tl = new THREE.Mesh(tailG, ribbonM); tl.rotation.z = s * 0.45; ribbon.add(tl); }
    ribbon.rotation.set(-Math.PI / 2 + 0.12, 0, 0.7); ribbon.position.set(RIBBON_AT.x, GROUND + 0.03, RIBBON_AT.z); ribbon.traverse((o) => { if (o.isMesh) o.castShadow = true; }); }
  things.add(ribbon);
  const mirror = new THREE.Group(); mirror.name = 'story-mirror';
  { const backM = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, metalness: 0.7, roughness: 0.35 }), glassM = new THREE.MeshStandardMaterial({ color: 0xcfd8e0, metalness: 1, roughness: 0.05 });
    const back = new THREE.Mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.014, 24), backM); mirror.add(back);
    const glass = new THREE.Mesh(new THREE.CylinderGeometry(0.062, 0.062, 0.004, 24), glassM); glass.position.y = 0.008; mirror.add(glass);
    const handle = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.012, 0.13), backM); handle.position.set(0, 0, 0.13); mirror.add(handle);
    mirror.position.set(MIRROR_AT.x, GROUND + 0.008, MIRROR_AT.z); mirror.rotation.set(0.05, -0.9, 0.08); }
  things.add(mirror);
  // a small glint over them while they are to be found (a sprite that pulses: scale and opacity, numbers only)
  const glintTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,240,220,1)'); gr.addColorStop(0.25, 'rgba(255,150,140,0.55)'); gr.addColorStop(1, 'rgba(255,120,120,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64); return new THREE.CanvasTexture(c); })();
  const glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: glintTex, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  glint.position.set((RIBBON_AT.x + MIRROR_AT.x) / 2, GROUND + 0.35, (RIBBON_AT.z + MIRROR_AT.z) / 2); things.add(glint);

  // ---- the trail: three-toed prints, glowing teal, from the dome to the cleft (one instanced mesh, placed once) ----
  const printTex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 96; const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.shadowColor = '#fff'; x.shadowBlur = 6;
    x.beginPath(); x.ellipse(32, 66, 13, 17, 0, 0, Math.PI * 2); x.fill(); /* (the heel pad) */
    for (const [a, len] of [[-0.42, 30], [0, 34], [0.42, 30]]) { x.save(); x.translate(32, 54); x.rotate(a); x.beginPath(); x.ellipse(0, -len * 0.6, 5, len * 0.55, 0, 0, Math.PI * 2); x.fill(); x.restore(); } /* (three long toes) */
    const t = new THREE.CanvasTexture(c); return t; })();
  const trailPts = []; { // a gentle curve, a print every 1.15 m, left and right in turn, the last ones into the cleft's mouth
    const A = { x: 101, z: -64 }, C = { x: 142, z: -86 }, B = { x: CLEFT.x, z: CLEFT.z + 3.5 };
    let len = 0, px = A.x, pz = A.z; const N = 400, seg = [];
    for (let i = 1; i <= N; i++) { const t = i / N, u = 1 - t, x = u * u * A.x + 2 * u * t * C.x + t * t * B.x, z = u * u * A.z + 2 * u * t * C.z + t * t * B.z; len += Math.hypot(x - px, z - pz); seg.push([len, x, z, Math.atan2(x - px, z - pz)]); px = x; pz = z; }
    let k = 0; for (let d = 0.6; d < len; d += 1.15) { while (k < seg.length - 1 && seg[k][0] < d) k++; const [, x, z, yaw] = seg[k], side = trailPts.length % 2 ? 1 : -1;
      trailPts.push({ x: x + Math.cos(yaw) * 0.17 * side, z: z - Math.sin(yaw) * 0.17 * side, yaw: yaw + side * 0.08 }); } }
  const printMat = new THREE.MeshBasicMaterial({ map: printTex, color: 0x4ffff0, transparent: true, opacity: 0.8, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const printGeo = new THREE.PlaneGeometry(0.32, 0.48).rotateX(-Math.PI / 2);
  const trail = new THREE.InstancedMesh(printGeo, printMat, trailPts.length); trail.name = 'story-trail'; trail.frustumCulled = false; trail.renderOrder = 2;
  { const o = new THREE.Object3D(); trailPts.forEach((q, i) => { o.position.set(q.x, GROUND + 0.012, q.z); o.rotation.set(0, q.yaw, 0); o.updateMatrix(); trail.setMatrixAt(i, o.matrix); }); trail.instanceMatrix.needsUpdate = true; }
  scene.add(trail);

  // ---- the cleft in the rocks at the trail's end, a faint glow deep inside ----
  const cleft = new THREE.Group(); cleft.name = 'story-cleft'; cleft.position.set(CLEFT.x, GROUND, CLEFT.z); scene.add(cleft);
  const cleftBoxes = [];
  { const rockM = new THREE.MeshStandardMaterial({ color: 0x6e4c3c, roughness: 1, flatShading: true });
    // a lumpy rock: an icosphere pushed in and out by smooth waves of its direction (shared corners move together: no cracks)
    const rock = (x, z, sx, sy, sz, ry, ph) => { const gq = new THREE.IcosahedronGeometry(1, 2), p = gq.attributes.position;
      for (let i = 0; i < p.count; i++) { const a = p.getX(i), b = p.getY(i), c = p.getZ(i), f = 1 + 0.13 * Math.sin(a * 4.1 + ph) * Math.cos(c * 3.7 - ph) + 0.08 * Math.sin(b * 6.3 + a * 2.1 + ph * 2);
        p.setXYZ(i, a * f, b < -0.3 ? -0.3 + (b + 0.3) * 0.2 : b * f, c * f); } gq.computeVertexNormals();
      const m = new THREE.Mesh(gq, rockM); m.scale.set(sx, sy, sz); m.position.set(x, sy * 0.3, z); m.rotation.y = ry; m.castShadow = true; m.receiveShadow = true; cleft.add(m); return m; };
    rock(-4.1, -1.8, 3.4, 6.2, 4.6, 0.3, 0.4); rock(4.2, -1.6, 3.4, 6.8, 4.4, -0.4, 1.9); rock(0, -6.4, 6.5, 7.4, 3.4, 0.1, 3.1); rock(-8.4, -4, 3.6, 4.2, 4.2, 0.8, 4.4); rock(8.6, -3.6, 3.4, 4.6, 4.2, -0.7, 5.2);
    // the dark inside of the cleft and its faint teal glow (emissive, no extra light: no materials need building again)
    const dark = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 4.6), new THREE.MeshBasicMaterial({ color: 0x0a0806 })); dark.position.set(0, 2.1, -2.6); cleft.add(dark);
    const glowTex = (() => { const c = document.createElement('canvas'); c.width = 64; c.height = 128; const x = c.getContext('2d'), gr = x.createRadialGradient(32, 84, 2, 32, 84, 60);
      gr.addColorStop(0, 'rgba(160,255,240,1)'); gr.addColorStop(0.3, 'rgba(40,200,180,0.5)'); gr.addColorStop(1, 'rgba(0,80,70,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 128); return new THREE.CanvasTexture(c); })();
    const glowM = new THREE.MeshBasicMaterial({ map: glowTex, color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const glow = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 4.4), glowM); glow.position.set(0, 1.9, -2.4); cleft.add(glow); cleft.userData.glow = glowM;
    cleft.updateMatrixWorld(true);
    // the rocks either side are solid (boxes kept a little inside their outlines; the mouth, x -1..1, stays open)
    for (const [x0, x1, z0, z1] of [[-7.5, -1.05, -6, 1.6], [1.05, 7.6, -6, 1.8], [-3, 3, -9, -2.6]]) { const bx = new THREE.Box3(new THREE.Vector3(CLEFT.x + x0, GROUND, CLEFT.z + z0), new THREE.Vector3(CLEFT.x + x1, GROUND + 7, CLEFT.z + z1)); world.solid.push(bx); cleftBoxes.push(bx); } }
  const MOUTH = { x: CLEFT.x, z: CLEFT.z + 2.2 };

  // ---- talk targets: where each stands (filled in from the other features once they are there) ----
  const T = {
    barman: { x: BARMAN_AT.x, z: BARMAN_AT.z, ax: BARMAN_AT.x, az: BARMAN_AT.z, live: false },
    notice: { x: 0, z: 0, ax: 0, az: 0 },
    ribbon: { x: RIBBON_AT.x, z: RIBBON_AT.z, ax: RIBBON_AT.x, az: RIBBON_AT.z },
    spaceman: { x: SPACEMAN_AT.x, z: SPACEMAN_AT.z, ax: SPACEMAN_AT.x, az: SPACEMAN_AT.z, live: false },
  };
  // (x, z: where Wade must be within reach of; ax, az: what he must face. For the notice he stands back from the wall.)
  placeNotice();
  const wreckAt = { x: WRECK.x, z: WRECK.z };
  let lookT = 0, sheriffFound = false, sheriffTries = 0;
  function findOthers() { // the barman (npcs.js), the wreck and the stranger (crash.js), the sheriff's office (town.js)
    const N = world.npcs; if (!T.barman.live && N && N.list) { const b = N.list.find((q) => q.role === 'barman'); if (b) { T.barman.live = true; T.barman.root = b.root; } }
    const C = world.crash; if (C) { if (C.shipC) { wreckAt.x = C.shipC.x; wreckAt.z = C.shipC.z; }
      if (!T.spaceman.live && C.spaceman && C.spaceman.man) { T.spaceman.live = true; T.spaceman.root = C.spaceman.man; } }
    if (!sheriffFound && sheriffTries < 240) { sheriffTries++; sheriffFound = findSheriff(); }
  }
  findOthers();

  // ---- what each step shows ----
  const D = { on: false, id: '', i: 0, lines: null, advanced: 0, shown: 0 };
  const view = { obj: '', near: '', playing: false, objHidden: true, promptShown: false, titleT: 0, titleStep: 0, opened: false };
  function setObjective() { const s = st.step === 4 && st.ribbon ? OBJ_4B : OBJ[st.step] || ''; if (s !== view.obj) { view.obj = s; objText.textContent = s; if (view.playing && objEl.animate) objEl.animate([{ background: 'rgba(200,154,74,.85)' }, { background: 'rgba(26,18,12,.62)' }], { duration: 900 }); } }
  function refresh() { ribbon.visible = mirror.visible = !st.ribbon; glint.visible = !st.ribbon && st.step === 4; trail.visible = st.step >= 5; setObjective(); }
  function title(main, small, secs) { titleMain.textContent = main; titleSmall.textContent = small || ''; titleSmall.hidden = !small; titleEl.hidden = false; view.titleT = secs; }
  function setStep(n) { n = Math.max(1, Math.min(6, n | 0)); if (n < 4) st.ribbon = false; if (n > 4) st.ribbon = true; st.step = n; save(); refresh(); }
  refresh();

  // the target Wade can use now (in reach, roughly faced, and part of the current step), or ''
  function usable(id) { return (id === 'barman' && st.step === 1) || (id === 'notice' && st.step === 2) || (id === 'ribbon' && st.step === 4 && !st.ribbon) || (id === 'spaceman' && st.step === 4 && st.ribbon); }
  function faces(q) { let dx = q.ax - P.x, dz = q.az - P.z; const d = Math.hypot(dx, dz); if (d < 0.6) return true; dx /= d; dz /= d;
    const body = Math.sin(S.yaw) * dx + Math.cos(S.yaw) * dz, cam = -Math.sin(player.cam.yaw) * dx - Math.cos(player.cam.yaw) * dz; return body >= FACE_COS || cam >= FACE_COS; }
  function inReach(q) { const dx = q.x - P.x, dz = q.z - P.z; return dx * dx + dz * dz <= REACH * REACH; }
  const IDS = ['barman', 'notice', 'ribbon', 'spaceman'];
  function nearTarget() { for (let i = 0; i < IDS.length; i++) { const id = IDS[i]; if (!usable(id)) continue; const q = T[id]; if (q.root) { q.x = q.ax = q.root.position.x; q.z = q.az = q.root.position.z; } if (inReach(q) && faces(q)) return id; } return ''; }

  function open(id) { const t = TALK[id]; if (!t || D.on) return false; D.on = true; D.id = id; D.i = 0; D.lines = t.lines; D.shown++; show(); setPrompt(''); return true; }
  function show() { const l = D.lines[D.i]; subWho.textContent = l[0]; subLine.textContent = l[1]; subMore.textContent = D.i < D.lines.length - 1 ? 'E or click to continue' : 'E or click to close'; subEl.hidden = false; }
  function next() { if (!D.on) return false; D.advanced++; D.i++; if (D.i < D.lines.length) { show(); return true; } D.on = false; subEl.hidden = true; done(D.id); return true; }
  function done(id) { // what finishing each talk does
    if (id === 'barman' && st.step === 1) setStep(2);
    else if (id === 'notice' && st.step === 2) setStep(3);
    else if (id === 'ribbon' && st.step === 4) { st.ribbon = true; save(); refresh(); }
    else if (id === 'spaceman' && st.step === 4) { setStep(5); title('Follow the trail.', 'Glowing tracks lead north-east, toward the cliffs.', 5); }
  }
  function setPrompt(id) { if (id === view.near) return; view.near = id; if (id) { promptText.textContent = TALK[id].prompt; promptEl.hidden = false; } else promptEl.hidden = true; }

  addEventListener('keydown', (e) => { if (e.code !== 'KeyE' || e.repeat || !view.playing) return; const tg = e.target && e.target.tagName; if (tg === 'INPUT' || tg === 'SELECT' || tg === 'TEXTAREA') return;
    if (D.on) next(); else if (view.near) open(view.near); });
  // a click while the subtitles show moves them on, and is kept from the revolver (heard first, in the capture phase)
  addEventListener('mousedown', (e) => { if (!D.on || e.button !== 0 || !view.playing) return; e.stopImmediatePropagation(); e.preventDefault(); next(); }, true);
  document.addEventListener('click', (e) => { const b = e.target && e.target.closest && e.target.closest('#story-reset'); if (b) { e.preventDefault(); reset(); } });
  function reset() { D.on = false; subEl.hidden = true; st.ribbon = false; setStep(1); view.opened = false; title('', '', 0); titleEl.hidden = true; }

  function update(dt, t, playing) {
    if (playing !== view.playing) { view.playing = playing; objEl.hidden = !playing; if (!playing) { setPrompt(''); }
      if (playing && !view.opened) { view.opened = true; if (st.step === 1) title(TITLE, 'Three nights ago a light came down east of town. Come morning, Eliza was gone.', 7); } }
    lookT -= dt; if (lookT <= 0) { lookT = 0.5; findOthers(); }
    if (playing) {
      if (!D.on) setPrompt(nearTarget());
      if (st.step === 3) { const dx = wreckAt.x - P.x, dz = wreckAt.z - P.z; if (dx * dx + dz * dz <= WRECK_R * WRECK_R) setStep(4); }
      if (st.step === 5) { const dx = MOUTH.x - P.x, dz = MOUTH.z - P.z; if (dx * dx + dz * dz <= END_R * END_R) { setStep(6); title(TITLE + ', complete', 'To be continued.', 8); } }
    }
    if (view.titleT > 0) { view.titleT -= dt; if (view.titleT <= 0) titleEl.hidden = true; }
    // the glow: the glint over Eliza's things, the prints, the cleft
    if (glint.visible) { const k = 0.5 + 0.5 * Math.sin(t * 3.2); glint.scale.setScalar(0.35 + 0.25 * k); glint.material.opacity = 0.45 + 0.5 * k; }
    if (trail.visible) printMat.opacity = 0.75 + 0.2 * Math.sin(t * 1.7);
    cleft.userData.glow.opacity = (st.step >= 5 ? 0.7 : 0.35) + 0.15 * Math.sin(t * 1.3);
  }

  world.story = {
    get step() { return st.step; }, get hasRibbon() { return st.ribbon; }, set: setStep, reset,
    talk(id) { return usable(id) ? open(id) : false; }, next,
    get near() { return view.near; }, get talking() { return D.on ? D.id : ''; }, get line() { return D.on ? D.lines[D.i][1] : ''; }, get objective() { return view.obj; },
    get advanced() { return D.advanced; }, targets: T, notice, noticeAt, ribbon, mirror, trail, trailCount: trailPts.length, cleft, cleftBoxes, mouth: MOUTH, wreck: wreckAt,
  };
  return { update };
}
