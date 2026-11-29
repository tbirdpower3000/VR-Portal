// @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal c3307b4fa40d461c72e2c87a5254cca0dbba0cbf
// CODELAB-SKY: the Sky viewer's page. Stars from the Yale Bright Star Catalogue (data/stars.bin), constellation lines
// and names (data/constellations.json), and the Sun, Moon and planets from Astronomy Engine, drawn round the head.
// The heavy part (turning 9,096 stars into the room every picture) is one 3x3 matrix sent to the graphics chip; the
// page's own loop only works out that matrix, and the planets once a second.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const say = (t) => ($('status').textContent = t || '');
  const VERSION = 'v0.1.2';
  $('ver').textContent = VERSION;
  // CODELAB-SKY: refuse to start, in plain words, without what the page needs (the same check the games make)
  if (!window.VRE) { say('The VR engine could not be loaded. Check the connection and reload.'); $('go').disabled = true; return; }
  if (!VRE.head || !VRE.eyes || !VRE.homeStart || !VRE.exitTo) { say('This phone is holding an older copy of the VR engine. Reload the page in a minute or two.'); $('go').disabled = true; return; }
  if (!window.Astronomy || !window.SKY) { say('A part of this page could not be loaded. Reload the page.'); $('go').disabled = true; return; }
  const D = Math.PI / 180, A = window.Astronomy, SK = window.SKY, store = VRE.store;
  const Q = new URLSearchParams(location.search);
  const TOUCH = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const STEREO = Q.has('stereo') ? Q.get('stereo') !== '0' : TOUCH;
  const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
  const LENT = !!VRE.host; // inside the home screen: its camera, sound, hand finder and motion are lent
  const R = 100; // the sky's radius, metres (inside the camera's far plane of 200)
  // CODELAB-SKY: a fixed moment and place from the address, for checking against other sources:
  //   ?t=2026-11-30T03:00:00Z (the clock stands still there; time can still be run on and back) &lat=40.7128&lon=-74.0060
  const FIX_T = Q.has('t') && isFinite(Date.parse(Q.get('t'))) ? Date.parse(Q.get('t')) : null;
  const qLat = parseFloat(Q.get('lat')), qLon = parseFloat(Q.get('lon'));
  const FIX_LOC = Math.abs(qLat) <= 90 && Math.abs(qLon) <= 180 ? { lat: qLat, lon: qLon, name: qLat.toFixed(3) + ', ' + qLon.toFixed(3), from: 'address' } : null;
  const clock = () => (FIX_T != null ? FIX_T : Date.now());

  // ---------- state ----------
  const S = {
    on: false, stream: null, w: 1, h: 1, ready: true, frames: 0,
    lines: store.get('skyLines', true), offset: 0, // time from now, in ms
    loc: FIX_LOC || store.get('skyLoc', null) || Object.assign({ from: 'default' }, SK.DEFAULT_PLACE),
    north: 0, northMode: 'none', compass: null, // north: the sky's turn about up, degrees; compass: last true heading seen
    hand: false, scrubbing: false, signUntil: 0, lastTap: -1e9, planetsAt: -1e9, planetsFor: NaN, sunAlt: -90, errors: [],
  };
  $('useLoc').checked = !!store.get('skyUseLoc', false);
  $('useHand').checked = !!store.get('skyUseHand', false);

  // ---------- the drawing surface, the eyes, the lenses (the engine's) ----------
  const { renderer, perf, pace } = VRE.screen(() => S.on);
  renderer.autoClear = false;
  $('view').appendChild(renderer.domElement);
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x03050b);
  const camera = new THREE.PerspectiveCamera(78, 1, 0.05, 200);
  scene.add(camera);
  const stereo = new THREE.StereoCamera();
  stereo.aspect = 0.5; stereo.eyeSep = 0.064;
  const { lens, lensRender } = VRE.lens({ renderer, scene, camera, stereo });
  const sky = new THREE.Group(); // turned about up so the sky's north is the real north (compass) or where you said
  scene.add(sky);
  const uM = { value: new THREE.Matrix3() }, uDay = { value: 0 }, uPx = { value: 1 }, uShowC = { value: S.lines ? 1 : 0 };

  // ---------- stars: one draw call ----------
  // CODELAB-SKY: size from magnitude and colour from B-V, both in the shader; positions stay J2000 unit vectors
  const starMat = new THREE.ShaderMaterial({
    uniforms: { uM, uDay, uPx },
    vertexShader: `
      attribute float mag; attribute float bv;
      uniform mat3 uM; uniform float uDay; uniform float uPx;
      varying vec3 vCol; varying float vA;
      vec3 bvColour(float b) {
        vec3 c = mix(vec3(0.62, 0.72, 1.0), vec3(0.86, 0.91, 1.0), smoothstep(-0.4, 0.0, b));
        c = mix(c, vec3(1.0, 0.98, 0.92), smoothstep(0.0, 0.6, b));
        c = mix(c, vec3(1.0, 0.84, 0.6), smoothstep(0.6, 1.1, b));
        return mix(c, vec3(1.0, 0.66, 0.42), smoothstep(1.1, 1.8, b));
      }
      void main() {
        vec3 d = uM * position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(d * ${R.toFixed(1)}, 1.0);
        float b = clamp((6.5 - mag) / 8.0, 0.0, 1.0);
        gl_PointSize = uPx * (1.6 + 7.0 * b * b);
        vA = (0.3 + 0.7 * b) * smoothstep(-0.01, 0.02, d.y) * (1.0 - 0.5 * uDay);
        vCol = bvColour(bv);
      }`,
    fragmentShader: `
      varying vec3 vCol; varying float vA;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        if (r > 1.0) discard;
        gl_FragColor = vec4(vCol, vA * (1.0 - r * r));
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const lineMat = new THREE.ShaderMaterial({
    uniforms: { uM, uDay, uShowC },
    vertexShader: `uniform mat3 uM; uniform float uDay; uniform float uShowC; varying float vA;
      void main() { vec3 d = uM * position; gl_Position = projectionMatrix * modelViewMatrix * vec4(d * ${(R - 1).toFixed(1)}, 1.0);
        vA = uShowC * 0.42 * smoothstep(-0.01, 0.03, d.y) * (1.0 - 0.3 * uDay); }`,
    fragmentShader: `varying float vA; void main() { gl_FragColor = vec4(0.45, 0.62, 0.95, vA); }`,
    transparent: true, depthWrite: false,
  });

  // ---------- labels: constellations, the compass points, the Sun, Moon and planets, in one draw call ----------
  // CODELAB-SKY: one 1024x1024 sheet of names, 4 x 32 cells of 256 x 32; each name a patch facing the head, kept
  // upright, 3.2 degrees tall (the words themselves about 2.6, over the 2.3 the home screen uses)
  const atlas = document.createElement('canvas'); atlas.width = 1024; atlas.height = 1024;
  const ax = atlas.getContext('2d');
  const labelTex = new THREE.CanvasTexture(atlas);
  labelTex.generateMipmaps = false; labelTex.minFilter = THREE.LinearFilter;
  const labels = []; // { kind: 0 constellation (J2000), 1 compass point (room), 2 body (room), centre: [x,y,z], text, colour }
  const labelMat = new THREE.ShaderMaterial({
    uniforms: { uM, uDay, uShowC, uHalf: { value: Math.tan(1.6 * D) }, map: { value: labelTex } },
    vertexShader: `attribute vec3 centre; attribute vec2 corner; attribute float kind;
      uniform mat3 uM; uniform float uDay; uniform float uShowC; uniform float uHalf;
      varying vec2 vUv; varying float vA;
      void main() {
        vec3 c = normalize(kind < 0.5 ? uM * centre : centre);
        vec3 up0 = abs(c.y) > 0.985 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0);
        vec3 r = normalize(cross(c, up0)); vec3 u = cross(r, c);
        vec3 p = (c + (r * corner.x * 8.0 + u * corner.y) * uHalf) * ${(R - 5).toFixed(1)};
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        vUv = uv;
        vA = kind < 0.5 ? uShowC * smoothstep(-0.01, 0.04, c.y) * (1.0 - 0.2 * uDay) : kind < 1.5 ? 0.9 : smoothstep(-0.02, 0.02, c.y);
      }`,
    fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying float vA;
      void main() { vec4 t = texture2D(map, vUv); float a = t.a * vA; if (a < 0.02) discard; gl_FragColor = vec4(t.rgb, a); }`,
    transparent: true, depthWrite: false,
  });
  function cell(i, text, colour) {
    const x = (i % 4) * 256, y = Math.floor(i / 4) * 32;
    ax.clearRect(x, y, 256, 32);
    ax.font = '600 26px system-ui, -apple-system, "Segoe UI", sans-serif';
    ax.textAlign = 'center'; ax.textBaseline = 'middle';
    let size = 26;
    while (ax.measureText(text).width > 248 && size > 16) { size -= 2; ax.font = `600 ${size}px system-ui, sans-serif`; }
    ax.lineWidth = 5; ax.strokeStyle = 'rgba(0,0,0,0.85)'; ax.strokeText(text, x + 128, y + 17);
    ax.fillStyle = colour; ax.fillText(text, x + 128, y + 17);
    return [x / 1024, 1 - (y + 32) / 1024, (x + 256) / 1024, 1 - y / 1024];
  }
  let labelGeo = null;
  function buildLabels() {
    const n = labels.length, cen = new Float32Array(n * 12), cor = new Float32Array(n * 8), uv = new Float32Array(n * 8), kind = new Float32Array(n * 4), idx = [];
    labels.forEach((L, i) => {
      const [u0, v0, u1, v1] = cell(i, L.text, L.colour);
      const C = [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]];
      C.forEach((c, k) => { const j = i * 4 + k; cen.set(L.centre, j * 3); cor[j * 2] = c[0]; cor[j * 2 + 1] = c[1]; uv[j * 2] = c[2]; uv[j * 2 + 1] = c[3]; kind[j] = L.kind; });
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
      L.at = i;
    });
    labelGeo = new THREE.BufferGeometry();
    labelGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 12), 3)); // (not read: the shader places each corner)
    labelGeo.setAttribute('centre', new THREE.BufferAttribute(cen, 3));
    labelGeo.setAttribute('corner', new THREE.BufferAttribute(cor, 2));
    labelGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    labelGeo.setAttribute('kind', new THREE.BufferAttribute(kind, 1));
    labelGeo.setIndex(idx);
    const mesh = new THREE.Mesh(labelGeo, labelMat);
    mesh.frustumCulled = false; mesh.renderOrder = 6;
    sky.add(mesh);
    labelTex.needsUpdate = true;
  }

  // ---------- the ground and the horizon ----------
  const groundMat = new THREE.MeshBasicMaterial({ color: 0x080c07, side: THREE.BackSide });
  const ground = new THREE.Mesh(new THREE.SphereGeometry(R - 10, 48, 12, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), groundMat);
  sky.add(ground);
  const ring = [];
  for (let i = 0; i <= 96; i++) { const a = (i / 96) * Math.PI * 2; ring.push(new THREE.Vector3(Math.sin(a) * (R - 10.5), 0.05, -Math.cos(a) * (R - 10.5))); }
  sky.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(ring), new THREE.LineBasicMaterial({ color: 0x3a4a3a })));
  [['N', 0, '#ff8a7a'], ['E', 90, '#e9eef5'], ['S', 180, '#e9eef5'], ['W', 270, '#e9eef5']].forEach(([t, az, c]) => labels.push({ kind: 1, centre: SK.roomFromAltAz(2.2, az), text: t, colour: c }));

  // ---------- the Sun, Moon and planets ----------
  const BODIES = [['Sun', 30, 0xfff1c4], ['Moon', 24, 0xe8e8f0], ['Mercury', 7, 0xd8c8b0], ['Venus', 10, 0xfff8e0], ['Mars', 8, 0xff8a5a], ['Jupiter', 10, 0xffe8c0], ['Saturn', 9, 0xf0dca0], ['Uranus', 6, 0xb8f0ff], ['Neptune', 6, 0x9ab8ff]];
  const bodyPos = new Float32Array(BODIES.length * 3), bodySize = new Float32Array(BODIES.map((b) => b[1])), bodyCol = new Float32Array(BODIES.length * 3);
  BODIES.forEach((b, i) => { const c = new THREE.Color(b[2]); bodyCol.set([c.r, c.g, c.b], i * 3); });
  const bodyGeo = new THREE.BufferGeometry();
  bodyGeo.setAttribute('position', new THREE.BufferAttribute(bodyPos, 3));
  bodyGeo.setAttribute('size', new THREE.BufferAttribute(bodySize, 1));
  bodyGeo.setAttribute('color', new THREE.BufferAttribute(bodyCol, 3));
  const bodies = new THREE.Points(bodyGeo, new THREE.ShaderMaterial({
    uniforms: { uPx },
    vertexShader: `attribute float size; attribute vec3 color; uniform float uPx; varying vec3 vC; varying float vA;
      void main() { gl_Position = projectionMatrix * modelViewMatrix * vec4(normalize(position) * ${(R - 2).toFixed(1)}, 1.0);
        gl_PointSize = size * uPx; vC = color; vA = smoothstep(-0.02, 0.01, normalize(position).y); }`,
    fragmentShader: `varying vec3 vC; varying float vA; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard;
      gl_FragColor = vec4(vC, vA * smoothstep(1.0, 0.75, r)); }`,
    transparent: true, depthWrite: false,
  }));
  bodies.frustumCulled = false; bodies.renderOrder = 4;
  sky.add(bodies);
  const bodyLabels = BODIES.map((b) => { const L = { kind: 2, centre: [0, -1, 0], text: b[0], colour: '#ffd88a' }; labels.push(L); return L; });
  function updateBodies(date) {
    const t = A.MakeTime(date), obs = new A.Observer(S.loc.lat, S.loc.lon, 10);
    BODIES.forEach((b, i) => {
      const eq = A.Equator(b[0], t, obs, true, true), h = A.Horizon(t, obs, eq.ra, eq.dec, null);
      const v = SK.roomFromAltAz(h.altitude, h.azimuth);
      bodyPos.set(v, i * 3);
      if (b[0] === 'Sun') S.sunAlt = h.altitude;
      // the name sits just under the body
      const lv = SK.roomFromAltAz(h.altitude - (b[1] > 20 ? 3.2 : 2.4), h.azimuth), L = bodyLabels[i];
      if (labelGeo) { const a = labelGeo.attributes.centre; for (let k = 0; k < 4; k++) a.setXYZ(L.at * 4 + k, lv[0], lv[1], lv[2]); }
    });
    bodyGeo.attributes.position.needsUpdate = true;
    if (labelGeo) labelGeo.attributes.centre.needsUpdate = true;
    // CODELAB-SKY: daylight: from the Sun at -12 degrees to sunrise the sky turns a deep blue and the stars dim to half.
    // Not a true daytime sky (that would hide every star): a sky viewer used at noon should still show the sky.
    const day = Math.max(0, Math.min(1, (S.sunAlt + 12) / 12));
    uDay.value = day;
    scene.background.setRGB(0.012 + 0.05 * day, 0.02 + 0.1 * day, 0.045 + 0.2 * day);
    groundMat.color.setRGB(0.03 + 0.1 * day, 0.047 + 0.12 * day, 0.027 + 0.06 * day);
  }

  // ---------- the data ----------
  let starCount = 0;
  async function loadData() {
    const [ab, cons] = await Promise.all([
      fetch('data/stars.bin').then((r) => { if (!r.ok) throw new Error('stars.bin ' + r.status); return r.arrayBuffer(); }),
      fetch('data/constellations.json').then((r) => { if (!r.ok) throw new Error('constellations.json ' + r.status); return r.json(); }),
    ]);
    const st = SK.parseStars(ab);
    starCount = st.n;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(st.pos, 3));
    g.setAttribute('mag', new THREE.BufferAttribute(st.mag, 1));
    g.setAttribute('bv', new THREE.BufferAttribute(st.bv, 1));
    const pts = new THREE.Points(g, starMat);
    pts.frustumCulled = false; pts.renderOrder = 2; // (positions are turned in the shader, so three.js cannot judge what is in view)
    sky.add(pts);
    const seg = [];
    for (const id in cons) {
      const c = cons[id];
      for (const poly of c.s) for (let k = 0; k + 3 < poly.length; k += 2) seg.push(...SK.vec(poly[k], poly[k + 1]), ...SK.vec(poly[k + 2], poly[k + 3]));
      labels.push({ kind: 0, centre: SK.vec(c.l[0], c.l[1]), text: c.n, colour: '#a9c4f5' });
    }
    const lg = new THREE.BufferGeometry();
    lg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(seg), 3));
    const ls = new THREE.LineSegments(lg, lineMat);
    ls.frustumCulled = false; ls.renderOrder = 3;
    sky.add(ls);
    buildLabels();
    return { stars: st.n, segments: seg.length / 6, constellations: Object.keys(cons).length };
  }
  const dataReady = loadData().catch((e) => { S.errors.push(String(e && e.message)); say('The star data could not be loaded (' + (e && e.message) + '). Reload the page.'); throw e; });

  // ---------- a sign in front of you, for a moment after each action ----------
  const sign = VRE.textPlane(0.7, 0.17, 1024, 248);
  sign.position.set(0, -0.3, -1.15); sign.rotation.x = -0.25; sign.visible = false;
  camera.add(sign);
  const fmtOffset = (ms) => { if (Math.abs(ms) < 30000) return 'now'; const m = Math.round(Math.abs(ms) / 60000), d = Math.floor(m / 1440), h = Math.floor((m % 1440) / 60); return (ms < 0 ? '−' : '+') + (d ? d + ' d ' : '') + (h || d ? h + ' h ' : '') + (m % 60) + ' min'; };
  function showSign(first, ms) { S.sign = first; S.signUntil = performance.now() + (ms || 2500); }
  function drawSign(now) {
    sign.visible = now < S.signUntil || S.scrubbing;
    if (!sign.visible) return;
    const d = new Date(clock() + S.offset);
    const when = d.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    VRE.drawText(sign, [S.scrubbing ? 'Time ' + fmtOffset(S.offset) : S.sign || '', when + ' · ' + S.loc.name]);
  }

  // ---------- actions (the same from the hand, the viewer's button, the keys and the desktop buttons) ----------
  const act = {
    lines(on) { S.lines = on == null ? !S.lines : !!on; uShowC.value = S.lines ? 1 : 0; store.set('skyLines', S.lines); showSign(S.lines ? 'Constellations on' : 'Constellations off'); },
    scrubBy(hours) { S.offset += hours * 3600000; showSign('Time ' + fmtOffset(S.offset)); },
    now() { S.offset = 0; showSign('Back to now'); },
    // the way you face now is north (no compass, or a compass you do not trust)
    faceNorth() { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); S.north = SK.northTurn(SK.heading(f.x, f.z), 0); S.northMode = 'manual'; showSign('North is where you face'); },
    // line up with the compass again, at once
    compass() { if (S.compass == null) return act.faceNorth(); S.northMode = 'compass'; S.north = compassTurn(); showSign('Lined up with the compass'); },
  };

  // ---------- the head, the viewer's button ----------
  const head = VRE.head({
    camera, el: renderer.domElement, onTurn: () => resize(),
    onTap: () => { if (!TOUCH || !S.on) return; const t = performance.now(); if (t - S.lastTap < 450) act.now(); else act.compass(); S.lastTap = t; },
  });
  function resize() {
    const f = head.fit($('view'), renderer);
    S.w = f.w; S.h = f.h; S.ready = f.ready;
    $('turn').hidden = !S.on || f.ready;
  }

  // ---------- the compass ----------
  // CODELAB-SKY: true heading of the view from the phone's compass: webkitCompassHeading on an iPhone, or the
  // "absolute" reading on Android. Inside the home the frame is passed only the plain reading, so the home's own window
  // (same site) is listened to as well. Where neither gives a heading, the viewer's button or C sets north by hand.
  const cq = new THREE.Quaternion(), cq1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), ce = new THREE.Euler(), cf = new THREE.Vector3();
  function onCompass(e) {
    if (!e || e.beta == null) return;
    let alpha = null;
    if (typeof e.webkitCompassHeading === 'number' && e.webkitCompassHeading >= 0 && !(e.webkitCompassAccuracy < 0)) alpha = 360 - e.webkitCompassHeading;
    else if (e.absolute === true && e.alpha != null && (e.type === 'deviceorientationabsolute' || !('ondeviceorientationabsolute' in window))) alpha = e.alpha;
    if (alpha == null) return;
    ce.set(e.beta * D, alpha * D, -e.gamma * D, 'YXZ');
    cq.setFromEuler(ce).multiply(cq1);
    cf.set(0, 0, -1).applyQuaternion(cq);
    if (Math.hypot(cf.x, cf.z) < 0.3) return; // looking nearly straight up or down: the heading means little
    S.compass = SK.heading(cf.x, cf.z); S.compassAt = performance.now();
    if (S.northMode === 'none') S.northMode = 'compass';
  }
  function compassTurn() { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); return SK.northTurn(SK.heading(f.x, f.z), S.compass); }
  const compassWins = [window];
  try { if (LENT && window.parent !== window && window.parent.addEventListener) compassWins.push(window.parent); } catch (e) {}
  const listenCompass = (on) => compassWins.forEach((w) => ['deviceorientationabsolute', 'deviceorientation'].forEach((t) => { try { (on ? w.addEventListener : w.removeEventListener).call(w, t, onCompass); } catch (e) {} }));
  function steerNorth() {
    if (S.northMode !== 'compass' || S.compass == null || performance.now() - S.compassAt > 1000) return;
    const target = compassTurn(), d = ((target - S.north + 540) % 360) - 180;
    S.north += d * 0.03; // slowly: a compass wanders by a few degrees, and the sky must not shake with it
  }

  // ---------- the hand: a quick pinch shows or hides the constellations; pinch and move sideways runs time ----------
  // CODELAB-SKY: the pinch test is VRE.pinch's (v2/src/spatial.js, engine 2.x), copied because this page runs on v1:
  // thumb tip to index tip against the hand's size, closing under 0.3 and opening over 0.48, a change seen twice running.
  const pinch = (VRE.pinch ? VRE.pinch() : (function () {
    const o = { on: 0.3, off: 0.48, twice: 2, coast: 200 };
    let p = false, n = 0, lostAt = 0;
    const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
    return { get pinching() { return p; }, feed(pts) {
      if (!pts) { const now = performance.now(); if (p && o.coast > 0) { lostAt = lostAt || now; if (now - lostAt <= o.coast) return true; } p = false; n = 0; lostAt = 0; return false; }
      lostAt = 0; const ratio = d3(pts[4], pts[8]) / Math.max(1e-6, d3(pts[0], pts[9])), says = p ? !(ratio > o.off) : ratio < o.on;
      if (says === p) n = 0; else if (++n >= o.twice) { p = says; n = 0; } return p;
    }, reset() { p = false; n = 0; lostAt = 0; } };
  })());
  const vid = (VRE.host && VRE.host.video) || $('vid');
  let hands = null, camStart = null;
  const gate = VRE.lookGate ? VRE.lookGate({ max: 30, slowMax: 15 }) : null; // 30 looks a second is plenty for a pinch
  const P = { t0: 0, x0: 0, base: 0, moved: 0 };
  const SCRUB_DEAD = 0.05, HOURS_PER_WIDTH = 24;
  // lm: the hand's points in the picture (for where it is); world: its 3D points where the finder gives them (for the pinch, as the home does)
  function pinchStep(now, lm, world) {
    const was = pinch.pinching, is = pinch.feed(lm ? world || lm : null), x = lm ? (lm[4].x + lm[8].x) / 2 : null;
    if (is && !was) { P.t0 = now; P.x0 = x == null ? 0.5 : x; P.base = S.offset; P.moved = 0; }
    else if (is && was && x != null) {
      const dx = x - P.x0; P.moved = Math.max(P.moved, Math.abs(dx));
      if (P.moved > SCRUB_DEAD) { S.scrubbing = true; S.offset = P.base + Math.sign(dx) * Math.max(0, Math.abs(dx) - SCRUB_DEAD) * HOURS_PER_WIDTH * 3600000; }
    } else if (!is && was) {
      if (!S.scrubbing && P.moved <= SCRUB_DEAD && now - P.t0 < 700) act.lines();
      else if (S.scrubbing) showSign('Time ' + fmtOffset(S.offset));
      S.scrubbing = false;
    }
  }
  function trackHand(now) {
    if (!S.hand || !hands || !hands.lm || vid.readyState < 2) return;
    if (gate && !gate(now, vid.currentTime, perf.ft > 21)) return;
    let res = null;
    try { res = hands.lm.detectForVideo(hands.roiSource(), now); hands.handSys.fails = 0; } catch (e) { if (++hands.handSys.fails >= 20) hands.handSwap(e); return; }
    const lm = res && res.landmarks && res.landmarks[0];
    hands.roiAfter(lm);
    pinchStep(now, lm, lm && res.worldLandmarks && res.worldLandmarks[0]);
  }

  // ---------- where on Earth ----------
  function setLoc(lat, lon, name, from) { S.loc = { lat, lon, name, from }; S.planetsFor = NaN; if (from === 'device') store.set('skyLoc', S.loc); }
  async function findLoc(ask) {
    if (!navigator.geolocation) return;
    let may = ask;
    // inside the viewer nothing new is asked: the place is used only if this site was already allowed it
    if (!may && navigator.permissions && navigator.permissions.query) { try { may = (await navigator.permissions.query({ name: 'geolocation' })).state === 'granted'; } catch (e) {} }
    if (!may) return;
    navigator.geolocation.getCurrentPosition((p) => { setLoc(Math.round(p.coords.latitude * 100) / 100, Math.round(p.coords.longitude * 100) / 100, 'your location', 'device'); showSign('Sky over your location'); }, () => {}, { timeout: 10000, maximumAge: 3600000 });
  }

  // ---------- the picture loop ----------
  let last = 0, readySaid = false;
  const Mr = SK.j2000ToRoom;
  function frame(now) {
    if (!S.on) return;
    requestAnimationFrame(frame);
    pace(now, now - last); last = now;
    head.apply();
    trackHand(now);
    steerNorth();
    sky.rotation.y = S.north * D;
    const date = new Date(clock() + S.offset), M = Mr(date, S.loc.lat, S.loc.lon);
    uM.value.set(M[0], M[1], M[2], M[3], M[4], M[5], M[6], M[7], M[8]);
    uPx.value = renderer.getPixelRatio();
    // the Sun, Moon and planets: once a second, or ten times a second while time is being run on
    const t = date.getTime();
    if ((now - S.planetsAt > 1000 || (!(Math.abs(t - S.planetsFor) <= 60000) && now - S.planetsAt > 100)) && labelGeo) { updateBodies(date); S.planetsAt = now; S.planetsFor = t; }
    drawSign(now);
    if (!S.ready) return;
    VRE.eyes({ renderer, scene, camera, stereo, lens, lensRender, both: STEREO }, S.w, S.h);
    S.frames++;
    if (!readySaid && S.frames > 1) { readySaid = true; if (VRE.host && VRE.host.ready) VRE.host.ready(); } // inside the home: "I am running"
    if (!STEREO && S.frames % 15 === 0) $('deskInfo').textContent = date.toLocaleString() + ' (' + fmtOffset(S.offset) + ') · ' + S.loc.name + ' · north: ' + S.northMode;
  }

  // ---------- start / stop ----------
  async function start() {
    if (S.on) return;
    say('Starting…');
    store.set('skyUseLoc', $('useLoc').checked); store.set('skyUseHand', $('useHand').checked);
    if ((await head.ask()) === 'refused' && !LENT) say('Motion was not allowed, so drag the picture to look around.');
    listenCompass(true);
    if (!FIX_LOC) findLoc(!LENT && $('useLoc').checked);
    try { await dataReady; } catch (e) { return; }
    S.hand = LENT ? !!(VRE.host && VRE.host.hands) : $('useHand').checked;
    if (S.hand) {
      try {
        if (!LENT) { if (!camStart) camStart = VRE.camera({ vid, plainKey: 'skyPlainCam', info: {}, lens: () => 'auto' }).startCamera; S.stream = await camStart(); }
        hands = VRE.hands({ vid, MP });
        if (!hands.lm) { say('Loading the hand tracker…'); await hands.loadHands(); }
      } catch (e) { S.hand = false; say('The hand could not be used (' + String((e && e.message) || e).slice(0, 100) + '); the viewer\'s button and the keys still work.'); }
    }
    $('setup').hidden = true; $('vr').hidden = false; $('mid').hidden = !STEREO; $('desk').hidden = STEREO;
    S.on = true;
    resize();
    head.recenter();
    showSign('Sky over ' + S.loc.name, 4000);
    last = performance.now();
    requestAnimationFrame(frame);
    if (!LENT) say('');
  }
  function stop() {
    S.on = false; S.scrubbing = false; pinch.reset();
    listenCompass(false);
    $('vr').hidden = true; $('turn').hidden = true; $('setup').hidden = false;
    // a camera lent by the home is the home's to switch off, never this page's
    if (S.stream) { if (!LENT) { S.stream.getTracks().forEach((t) => t.stop()); vid.srcObject = null; } S.stream = null; }
  }
  $('go').onclick = start;
  VRE.homeStart(start); // inside the home: start at once; with ?from=home: start in VR; else the setup page
  $('leave').onclick = VRE.exitTo(stop, S); // inside the home, Exit goes back to it; here, to the setup page
  $('turnExit').onclick = stop;
  addEventListener('resize', () => { if (S.on) resize(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && S.on && !LENT) stop(); });
  // the desktop's keys and buttons
  $('bLines').onclick = () => act.lines(); $('bBack').onclick = () => act.scrubBy(-1); $('bFwd').onclick = () => act.scrubBy(1); $('bNow').onclick = () => act.now(); $('bNorth').onclick = () => act.faceNorth();
  addEventListener('keydown', (e) => {
    if (!S.on) return;
    const k = e.key.toLowerCase();
    if (k === 'l') act.lines(); else if (k === 'n') act.now(); else if (k === 'c') act.faceNorth();
    else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') act.scrubBy((e.key === 'ArrowRight' ? 1 : -1) * (e.shiftKey ? 24 : 1));
  });

  // for checks (test/render.cjs): read the state, point the head, set the time, play a hand
  window.__sky = {
    VERSION, S, act, dataReady, get motion() { return head.motion; }, get stars() { return starCount; }, get labels() { return labels.length; },
    look(yawDeg, pitchDeg) { head.test.look(yawDeg, pitchDeg); },
    at(iso) { S.offset = new Date(iso).getTime() - clock(); S.planetsFor = NaN; },
    get fixed() { return FIX_T != null ? new Date(FIX_T).toISOString() : null; },
    pinchStep, // feed made-up hand points: (now, landmarks or null)
    altaz(raDeg, decDeg) { return SK.altaz(SK.apply(Mr(new Date(clock() + S.offset), S.loc.lat, S.loc.lon), SK.vec(raDeg, decDeg))); },
    bodies() { return BODIES.map((b, i) => Object.assign({ name: b[0] }, SK.altaz([bodyPos[i * 3], bodyPos[i * 3 + 1], bodyPos[i * 3 + 2]]))); },
    get when() { return new Date(clock() + S.offset).toISOString(); },
  };
})();
