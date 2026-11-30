// @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal a38e2b4960e7c43786cd7cb8e8d39da56ca0bea0
// CODELAB-SKY: the Sky viewer's page. Stars from the Yale Bright Star Catalogue (data/stars.bin), constellation lines
// and names (data/constellations.json), and the Sun, Moon and planets from Astronomy Engine, drawn round the head.
// The heavy part (turning 9,096 stars into the room every picture) is one 3x3 matrix sent to the graphics chip; the
// page's own loop only works out that matrix, and the planets once a second.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const say = (t) => ($('status').textContent = t || '');
  const VERSION = 'v0.4.0';
  $('ver').textContent = VERSION;
  // CODELAB-SKY: refuse to start, in plain words, without what the page needs (the same check the games make)
  if (!window.VRE) { say('The VR engine could not be loaded. Check the connection and reload.'); $('go').disabled = true; return; }
  if (!VRE.head || !VRE.eyes || !VRE.homeStart || !VRE.exitTo) { say('This phone is holding an older copy of the VR engine. Reload the page in a minute or two.'); $('go').disabled = true; return; }
  if (!window.Astronomy || !window.SKY) { say('A part of this page could not be loaded. Reload the page.'); $('go').disabled = true; return; }
  const D = Math.PI / 180, A = window.Astronomy, SK = window.SKY, store = VRE.store;
  const Q = new URLSearchParams(location.search);
  const TOUCH = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
  const STEREO = Q.has('stereo') ? Q.get('stereo') !== '0' : TOUCH;
  // CODELAB-SKY (v0.3.0): ?q=low leaves out the Milky Way picture (not even fetched) and the stars' halos, for a slow
  // phone; ?ext=0 leaves out the dimming of stars near the horizon by the air
  const LOW = Q.get('q') === 'low', EXT = Q.get('ext') !== '0';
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
    // CODELAB-SKY (v0.2.0): the ground: 'clear' (see-through, the whole sphere) or 'solid'; aim: which button the head is on
    ground: SK.groundMode(Q.get('ground'), store.get('skyGround', null)), aim: null, homePart: 0, moon: null, leftBy: '',
    // (v0.4.0, by Claude at the owner's word: "only show constellations ... that are lit up by the head") spot: the
    // constellations' lines and names are drawn only round where the head is aimed; the stars stay all over the sky
    spot: Q.get('spot') === '0' ? false : Q.get('spot') === '1' ? true : store.get('skySpot', true),
  };
  // (v0.4.0) where the head is aimed, in the room's frame (the frame the lines and names are placed in), and the lit
  // patch round it: whole within 22 degrees of the aim, fading to nothing at 34 (the constellation looked at and its
  // neighbours). uSpotOn 0 draws them everywhere, as before.
  const SPOT_IN = 22, SPOT_OUT = 34;
  const uAim = { value: new THREE.Vector3(0, 0, -1) }, uSpot = { value: new THREE.Vector2(Math.cos(SPOT_IN * Math.PI / 180), Math.cos(SPOT_OUT * Math.PI / 180)) }, uSpotOn = { value: S.spot ? 1 : 0 };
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
  // CODELAB-SKY (v0.2.0): uClear 1 with the see-through ground: what is below the horizon is drawn too, at BELOW of its
  // brightness (0 with the solid ground: hidden, as in v0.1). One number for every shader, so a switch costs nothing.
  const uClear = { value: S.ground === 'clear' ? 1 : 0 }, uHot = { value: -1 }, uBtn = { value: 1 }; // uBtn: 0 hides the buttons (for checks that count stars)
  const BELOW = '0.7';
  // CODELAB-SKY (v0.3.0): uTime for the twinkling; uHalo 1 draws the bright stars' glow; uExt 1 dims by the air
  const uTime = { value: 0 }, uHalo = { value: LOW ? 0 : 1 }, uExt = { value: EXT ? 1 : 0 };

  // ---------- CODELAB-SKY (v0.3.0): the sky itself: twilight, haze and the Milky Way, one sphere, one draw ----------
  // The colour of the sky from the Sun's true altitude. Night (Sun under -18): not black and not blue but the faint
  // green-grey of airglow, warmer and brighter toward the horizon (Noll et al. 2012, A&A 543, A92; the science check's
  // advice). Twilight: blues growing through astronomical (-18), nautical (-12) and civil (-6), spread over the sky by
  // the Perez/Preetham angular rule (Preetham, Shirley & Smits 1999, turbidity 3: brighter toward the Sun and toward
  // the horizon), and reddened low down by the longer path through the air (after Hoffman & Preetham 2002). Preetham's
  // own zenith colours hold only with the Sun up, so the zenith ramp here is Code Lab's, not theirs. The Milky Way (ESO/S. Brunier eso0932a, CC BY 4.0, reprojected to J2000 and its stars taken out,
  // so they are not drawn twice) laid on in J2000, fading out as the sky brightens past -18. One sphere behind everything, drawn
  // first: the only full-screen pass, as the flat background colour was.
  const uSun = { value: new THREE.Vector3(0, -1, 0) }, uSunAlt = { value: -90 }, uMWon = { value: 0 }, uMWgain = { value: 1.0 }, uMW = { value: null };
  const domeMat = new THREE.ShaderMaterial({
    uniforms: { uM, uSun, uSunAlt, uMWon, uMWgain, uMW, uClear, uExt },
    vertexShader: `varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform mat3 uM; uniform vec3 uSun; uniform float uSunAlt; uniform float uMWon; uniform float uMWgain; uniform sampler2D uMW; uniform float uClear; uniform float uExt;
      varying vec3 vDir;
      ${SK.extGlsl()}
      void main() {
        vec3 d = normalize(vDir); float e = d.y, h = uSunAlt;
        float up = max(e, 0.0), hor = exp(-up * 3.0);
        // night: airglow, green-grey overhead, warmer and up to about twice as bright low down (van Rhijn)
        vec3 night = mix(vec3(0.0100, 0.0120, 0.0090), vec3(0.0220, 0.0180, 0.0110), exp(-up * 6.0));
        // twilight zenith colour by the Sun's height
        vec3 z = vec3(0.0);
        z = mix(z, vec3(0.008, 0.012, 0.026), smoothstep(-18.0, -12.0, h));
        z = mix(z, vec3(0.026, 0.050, 0.115), smoothstep(-12.0, -6.0, h));
        z = mix(z, vec3(0.062, 0.120, 0.245), smoothstep(-6.0, 0.0, h));
        // Perez / Preetham (T = 3) spread: F(theta, gamma) / F(0, theta_sun), the Sun's zenith angle held at 90 below the horizon
        vec3 sd = normalize(uSun); float cg = clamp(dot(d, sd), -1.0, 1.0), g = acos(cg), ct = max(up, 0.02);
        float ts = 1.5707963 - max(radians(h), 0.0);
        float F = (1.0 - 0.9269 * exp(-0.6387 / ct)) * (1.0 + 5.2570 * exp(-2.2153 * g) + 0.1693 * cg * cg);
        float F0 = (1.0 - 0.9269 * exp(-0.6387)) * (1.0 + 5.2570 * exp(-2.2153 * ts) + 0.1693 * cos(ts) * cos(ts));
        float spread = clamp(F / F0, 0.0, 6.0);
        // low down and toward the Sun the light has crossed the most air: blue lost first (Hoffman & Preetham's extinction)
        float path = 1.0 / (up + 0.06);
        vec3 redden = exp(-vec3(0.010, 0.026, 0.060) * path * (0.4 + 0.6 * (cg * 0.5 + 0.5)));
        float tw = smoothstep(-18.0, -6.0, h) * (1.0 - smoothstep(-1.0, 12.0, h));
        vec3 glow = vec3(1.0, 0.50, 0.22) * pow(cg * 0.5 + 0.5, 4.0) * hor * hor * tw * 0.30;
        vec3 c = night * (1.0 - smoothstep(-18.0, -10.0, h)) + z * spread * redden + glow;
        c *= smoothstep(-0.12, 0.0, e) * 0.6 + 0.4; // (below the horizon, seen through the ground, it is dimmer)
        if (uMWon > 0.5) {
          vec3 p = vec3(dot(uM[0], d), dot(uM[1], d), dot(uM[2], d));
          float ra = atan(p.y, p.x), de = asin(clamp(p.z, -1.0, 1.0));
          vec3 mw = texture2D(uMW, vec2(fract(0.5 - ra / 6.2831853), 0.5 + de / 3.1415927)).rgb;
          mw = max(pow(mw, vec3(2.2)) - 0.004, 0.0) * uMWgain;
          float vis = max(smoothstep(-0.02, 0.03, e), uClear * 0.7) * (1.0 - smoothstep(-18.0, -9.0, h));
          vis *= mix(1.0, mix(1.0, extinction(e), smoothstep(-0.02, 0.0, e)), uExt);
          c += mw * vis;
        }
        gl_FragColor = vec4(c, 1.0);
      }`,
    side: THREE.BackSide, depthWrite: false, depthTest: false,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(R + 30, 64, 32), domeMat);
  dome.renderOrder = -10; dome.frustumCulled = false;
  sky.add(dome);
  scene.background = new THREE.Color(0x000000);
  // CODELAB-SKY (v0.3.0): which pictures to draw is in data/assets.json, not here, so a picture can be swapped (the
  // science check is still choosing them) without touching code. ?mw= and ?moontex= try another file in data/ (a bare
  // name only); a missing or broken assets.json falls back to these. A Milky Way picture must be equatorial J2000,
  // RA 0h at its middle, RA growing to the left, north at the top (as seen from inside); see SOURCES.md.
  const ASSET_DEFAULT = { milkyWay: { file: 'milkyway-eso-2048.jpg' }, moon: { file: 'moon-lroc-2k.jpg' }, planetColours: {} };
  const bare = (v) => (v && /^[\w.-]+\.(jpg|jpeg|png|webp)$/i.test(v) && !v.startsWith('.') ? v : null);
  const ASSETS = fetch('data/assets.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({})).then((a) => {
    const o = { milkyWay: Object.assign({}, ASSET_DEFAULT.milkyWay, a.milkyWay), moon: Object.assign({}, ASSET_DEFAULT.moon, a.moon), planetColours: Object.assign({}, a.planetColours) };
    if (!bare(o.milkyWay.file)) o.milkyWay.file = ASSET_DEFAULT.milkyWay.file;
    if (!bare(o.moon.file)) o.moon.file = ASSET_DEFAULT.moon.file;
    if (bare(Q.get('mw'))) o.milkyWay.file = bare(Q.get('mw'));
    if (bare(Q.get('moontex'))) o.moon.file = bare(Q.get('moontex'));
    S.assets = o; return o;
  });
  S.mw = LOW ? 'off (q=low)' : 'loading';
  if (!LOW) ASSETS.then((a) => new THREE.TextureLoader().load('data/' + a.milkyWay.file, (tx) => { tx.wrapS = THREE.RepeatWrapping; tx.minFilter = THREE.LinearFilter; tx.generateMipmaps = false; uMW.value = tx; uMWon.value = 1; S.mw = 'on'; }, undefined, () => { S.mw = 'failed'; S.errors.push(a.milkyWay.file); }));

  // ---------- stars: one draw call ----------
  // CODELAB-SKY: size from magnitude and colour from B-V, both in the shader; positions stay J2000 unit vectors
  const starMat = new THREE.ShaderMaterial({
    uniforms: { uM, uDay, uPx, uClear, uTime, uHalo, uExt },
    vertexShader: `
      attribute float mag; attribute float bv;
      uniform mat3 uM; uniform float uDay; uniform float uPx; uniform float uClear; uniform float uTime; uniform float uHalo; uniform float uExt;
      varying vec3 vCol; varying float vA; varying float vCore; varying float vHalo;
      ${SK.extGlsl()}
      ${SK.twinkleGlsl()}
      ${SK.bvGlsl() /* CODELAB-SKY (v0.2.0): the ramp is sky-math.js's, so node checks the very numbers drawn; it now runs to B-V 2.5 */}
      void main() {
        vec3 d = uM * position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(d * ${R.toFixed(1)}, 1.0);
        float b = clamp((6.5 - mag) / 8.0, 0.0, 1.0);
        // CODELAB-SKY (v0.3.0): the brighter stars (magnitude under about 2) get a soft glow round the point: the sprite
        // grows, the core keeps its old size inside it
        float core = 1.6 + 7.0 * b * b, h = uHalo * smoothstep(0.55, 1.0, b), size = core * (1.0 + 3.0 * h);
        gl_PointSize = uPx * size; vCore = core / size; vHalo = h;
        // twinkling near the horizon only (none above 25 degrees), from the star's own phase; the air's dimming above
        // the horizon (below it, seen through the ground, there is no air to cross)
        float ph = fract(sin(dot(position, vec3(12.9898, 78.233, 37.719))) * 43758.5453);
        float tw = 1.0 + twinkleAmp(d.y) * (0.6 * sin(uTime * 13.0 + ph * 40.0) + 0.4 * sin(uTime * 23.7 + ph * 91.0));
        float ex = mix(1.0, mix(1.0, extinction(d.y), smoothstep(-0.02, 0.0, d.y)), uExt);
        vA = (0.3 + 0.7 * b) * max(smoothstep(-0.01, 0.02, d.y), uClear * ${BELOW}) * (1.0 - 0.5 * uDay) * tw * ex;
        vCol = bvColour(bv);
      }`,
    fragmentShader: `
      varying vec3 vCol; varying float vA; varying float vCore; varying float vHalo;
      void main() {
        float r = length(gl_PointCoord - 0.5) * 2.0;
        if (r > 1.0) discard;
        float c = r / vCore, core = max(0.0, 1.0 - c * c), halo = vHalo * 0.6 * exp(-3.0 * r) * (1.0 - r);
        gl_FragColor = vec4(vCol, vA * (core + halo));
      }`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
  });
  const lineMat = new THREE.ShaderMaterial({
    uniforms: { uM, uDay, uShowC, uClear, uAim, uSpot, uSpotOn },
    vertexShader: `uniform mat3 uM; uniform float uDay; uniform float uShowC; uniform float uClear; uniform vec3 uAim; uniform vec2 uSpot; uniform float uSpotOn; varying float vA;
      void main() { vec3 d = uM * position; gl_Position = projectionMatrix * modelViewMatrix * vec4(d * ${(R - 1).toFixed(1)}, 1.0);
        float sp = mix(1.0, smoothstep(uSpot.y, uSpot.x, dot(normalize(d), uAim)), uSpotOn); // (v0.4.0) lit only round where the head is aimed
        vA = sp * uShowC * 0.42 * max(smoothstep(-0.01, 0.03, d.y), uClear * ${BELOW}) * (1.0 - 0.3 * uDay); }`,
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
  const labels = []; // { kind: 0 constellation (J2000), 1 compass point (room), 2 body (room), 3 button (room, v0.2.0), centre: [x,y,z], text, colour }
  const labelMat = new THREE.ShaderMaterial({
    uniforms: { uM, uDay, uShowC, uClear, uHot, uBtn, uAim, uSpot, uSpotOn, uHalf: { value: Math.tan(1.6 * D) }, map: { value: labelTex } },
    vertexShader: `attribute vec3 centre; attribute vec2 corner; attribute float kind; attribute float li;
      uniform mat3 uM; uniform float uDay; uniform float uShowC; uniform float uHalf; uniform float uClear; uniform float uHot; uniform float uBtn; uniform vec3 uAim; uniform vec2 uSpot; uniform float uSpotOn;
      varying vec2 vUv; varying float vA; varying float vHot;
      void main() {
        vec3 c = normalize(kind < 0.5 ? uM * centre : centre);
        vec3 up0 = abs(c.y) > 0.985 ? vec3(0.0, 0.0, -1.0) : vec3(0.0, 1.0, 0.0);
        vec3 r = normalize(cross(c, up0)); vec3 u = cross(r, c);
        // CODELAB-SKY (v0.2.0): the buttons (kind 3) sit inside the ground's sphere, so the solid ground never hides them
        vec3 p = (c + (r * corner.x * 8.0 + u * corner.y) * uHalf) * (kind > 2.5 ? ${(R - 20).toFixed(1)} : ${(R - 5).toFixed(1)});
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        vUv = uv;
        vHot = abs(li - uHot) < 0.5 ? 1.0 : 0.0;
        float sp = mix(1.0, smoothstep(uSpot.y, uSpot.x, dot(c, uAim)), uSpotOn); // (v0.4.0) a constellation's name shows only round where the head is aimed; the compass, the Sun, Moon and planets and the buttons always show
        vA = kind < 0.5 ? sp * uShowC * max(smoothstep(-0.01, 0.04, c.y), uClear * ${BELOW}) * (1.0 - 0.2 * uDay) : kind < 1.5 ? 0.9 : kind < 2.5 ? max(smoothstep(-0.02, 0.02, c.y), uClear * 0.7) : (0.6 + 0.4 * vHot) * uBtn;
      }`,
    fragmentShader: `uniform sampler2D map; varying vec2 vUv; varying float vA; varying float vHot;
      void main() { vec4 t = texture2D(map, vUv); float a = t.a * vA; if (a < 0.02) discard; gl_FragColor = vec4(mix(t.rgb, vec3(1.0, 0.95, 0.6), 0.5 * vHot), a); }`,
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
    const n = labels.length, cen = new Float32Array(n * 12), cor = new Float32Array(n * 8), uv = new Float32Array(n * 8), kind = new Float32Array(n * 4), li = new Float32Array(n * 4), idx = [];
    labels.forEach((L, i) => {
      const [u0, v0, u1, v1] = cell(i, L.text, L.colour);
      const C = [[-1, -1, u0, v0], [1, -1, u1, v0], [1, 1, u1, v1], [-1, 1, u0, v1]];
      C.forEach((c, k) => { const j = i * 4 + k; cen.set(L.centre, j * 3); cor[j * 2] = c[0]; cor[j * 2 + 1] = c[1]; uv[j * 2] = c[2]; uv[j * 2 + 1] = c[3]; kind[j] = L.kind; li[j] = i; });
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
      L.at = i;
    });
    labelGeo = new THREE.BufferGeometry();
    labelGeo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 12), 3)); // (not read: the shader places each corner)
    labelGeo.setAttribute('centre', new THREE.BufferAttribute(cen, 3));
    labelGeo.setAttribute('corner', new THREE.BufferAttribute(cor, 2));
    labelGeo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    labelGeo.setAttribute('kind', new THREE.BufferAttribute(kind, 1));
    labelGeo.setAttribute('li', new THREE.BufferAttribute(li, 1));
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
  // CODELAB-SKY (v0.2.0): ticks every 10 degrees on the horizon ring (longer at N, E, S, W), so the horizon reads clearly
  // when the ground is see-through; the same one draw call as the ring
  const ticks = [];
  for (let k = 0; k < 36; k++) { const a = k * 10 * D, h = k % 9 === 0 ? 2.2 : 0.8, rr = R - 10.5; ticks.push(new THREE.Vector3(Math.sin(a) * rr, -h, -Math.cos(a) * rr), new THREE.Vector3(Math.sin(a) * rr, h, -Math.cos(a) * rr)); }
  const ringMat = new THREE.LineBasicMaterial({ color: 0x3a4a3a, transparent: true });
  sky.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(ring), ringMat));
  const tickLines = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(ticks), ringMat);
  sky.add(tickLines);
  // CODELAB-SKY (v0.2.0): the two grounds. Solid: opaque, drawn first, hides what is behind it (v0.1). See-through: a
  // faint tint drawn over what is below (after the stars, lines and bodies; before the names and buttons), no depth.
  function applyGround() {
    const clear = S.ground === 'clear';
    uClear.value = clear ? 1 : 0;
    groundMat.transparent = clear; groundMat.opacity = clear ? 0.15 : 1; groundMat.depthWrite = !clear; groundMat.needsUpdate = true;
    ground.renderOrder = clear ? 5 : 0;
    ringMat.color.set(clear ? 0x9fc79f : 0x3a4a3a); ringMat.opacity = clear ? 0.85 : 1; ringMat.needsUpdate = true;
    tickLines.visible = clear;
  }
  applyGround();
  [['N', 0, '#ff8a7a'], ['E', 90, '#e9eef5'], ['S', 180, '#e9eef5'], ['W', 270, '#e9eef5']].forEach(([t, az, c]) => labels.push({ kind: 1, centre: SK.roomFromAltAz(2.2, az), text: t, colour: c }));
  // CODELAB-SKY (v0.2.0): two buttons, picked by the head and a pinch (or the viewer's button), no arm raised. "Home" at
  // the very bottom of the sky; "Ground" four times round it, 28 degrees up from there, so it is in reach whichever way
  // you face. Each about 25 by 3.2 degrees.
  // Inside the home: a home that offers VRE_HOST.lookDown (asked of the engine's owner; not in it yet) is asked to turn
  // its look-down way out off for the Sky. A home without it keeps that way (48 degrees down for 1.5 s goes home), and
  // the Sky accepts it: the see-through ground stays the default, a sign near the bottom says "Looking at your feet /
  // goes home", the Home mark stays, and the Ground buttons move up to 40 degrees down, above where the home's way begins.
  const HOOK = !!(LENT && VRE.host && typeof VRE.host.lookDown === 'function');
  const FEET_HOME = LENT && !HOOK, GROUND_ALT = FEET_HOME ? -40 : -62;
  const HOME_LABEL = { kind: 3, centre: [0, -1, 0], text: 'Home', colour: '#ffd88a', btn: 'home' };
  labels.push(HOME_LABEL);
  const FEET_LABELS = FEET_HOME ? [0, 90, 180, 270].flatMap((az) => [['Looking at your feet', -71.5], ['goes home', -75]].map(([t, alt]) => ({ kind: 3, centre: SK.roomFromAltAz(alt, az), text: t, colour: '#ffc9a8' }))) : [];
  FEET_LABELS.forEach((L) => labels.push(L));
  const groundText = () => (S.ground === 'clear' ? 'Ground: see-through' : 'Ground: solid');
  const GROUND_LABELS = [0, 90, 180, 270].map((az) => { const L = { kind: 3, centre: SK.roomFromAltAz(GROUND_ALT, az), text: groundText(), colour: '#cfe8cf', btn: 'ground' }; labels.push(L); return L; });
  const way = SK.homeWay({ coneDeg: 8, dwellMs: 2500 });
  const aimF = new THREE.Vector3(), aimL = new THREE.Vector3(), YAX = new THREE.Vector3(0, 1, 0);
  // which button the head is on (the room's look turned into the sky group's frame, as the buttons sit in it)
  function aimAt() {
    aimF.set(0, 0, -1).applyQuaternion(camera.quaternion);
    aimL.copy(aimF).applyAxisAngle(YAX, -S.north * D);
    const pitch = Math.asin(Math.max(-1, Math.min(1, aimL.y))) / D;
    if (pitch <= -90 + way.o.coneDeg) return { btn: 'home', L: HOME_LABEL, pitch };
    for (const L of GROUND_LABELS) {
      const c = L.centre, up0 = [0, 1, 0], r = [c[1] * up0[2] - c[2] * up0[1], c[2] * up0[0] - c[0] * up0[2], c[0] * up0[1] - c[1] * up0[0]], rl = Math.hypot(r[0], r[1], r[2]);
      const rx = (aimL.x * r[0] + aimL.y * r[1] + aimL.z * r[2]) / rl, along = aimL.x * c[0] + aimL.y * c[1] + aimL.z * c[2];
      const u = [r[1] * c[2] - r[2] * c[1], r[2] * c[0] - r[0] * c[2], r[0] * c[1] - r[1] * c[0]], uy = (aimL.x * u[0] + aimL.y * u[1] + aimL.z * u[2]) / rl;
      if (along > 0 && Math.abs(Math.atan2(rx, along)) < 12.8 * D && Math.abs(Math.atan2(uy, along)) < 2.2 * D) return { btn: 'ground', L, pitch };
    }
    return { btn: null, L: null, pitch };
  }
  function redrawGround() { if (!labelGeo) return; GROUND_LABELS.forEach((L) => { L.text = groundText(); cell(L.at, L.text, L.colour); }); labelTex.needsUpdate = true; }

  // ---------- the Sun, Moon and planets ----------
  const BODIES = [['Sun', 30, 0xfff1c4], ['Moon', 24, 0xe8e8f0], ['Mercury', 7, 0xd8c8b0], ['Venus', 10, 0xfff8e0], ['Mars', 8, 0xff8a5a], ['Jupiter', 10, 0xffe8c0], ['Saturn', 9, 0xf0dca0], ['Uranus', 6, 0xb8f0ff], ['Neptune', 6, 0x9ab8ff]];
  const bodyPos = new Float32Array(BODIES.length * 3), bodySize = new Float32Array(BODIES.map((b) => b[1])), bodyCol = new Float32Array(BODIES.length * 3);
  BODIES.forEach((b, i) => { const c = new THREE.Color(b[2]); bodyCol.set([c.r, c.g, c.b], i * 3); });
  const bodyGeo = new THREE.BufferGeometry();
  bodyGeo.setAttribute('position', new THREE.BufferAttribute(bodyPos, 3));
  bodyGeo.setAttribute('size', new THREE.BufferAttribute(bodySize, 1));
  bodyGeo.setAttribute('color', new THREE.BufferAttribute(bodyCol, 3));
  // CODELAB-SKY (v0.3.0): each planet's size and brightness from its magnitude (Astronomy Engine), as a star's are
  const bodyBright = new Float32Array(BODIES.length).fill(1);
  bodyGeo.setAttribute('bright', new THREE.BufferAttribute(bodyBright, 1));
  // CODELAB-SKY (v0.2.0): the Moon's phase. phase: the lit fraction (1 for the others); limb: the way to the Sun across
  // the sky at the body (room frame). The shader turns limb into a direction on the screen and lights the part of the
  // disc a sphere lit from the Sun would show (phase angle i: cos i = 2k - 1); the rest is near black.
  const bodyPhase = new Float32Array(BODIES.length).fill(1), bodyLimb = new Float32Array(BODIES.length * 3);
  bodyGeo.setAttribute('phase', new THREE.BufferAttribute(bodyPhase, 1));
  bodyGeo.setAttribute('limb', new THREE.BufferAttribute(bodyLimb, 3));
  const RB = (R - 2).toFixed(1);
  const bodies = new THREE.Points(bodyGeo, new THREE.ShaderMaterial({
    uniforms: { uPx, uClear, uExt },
    vertexShader: `attribute float size; attribute vec3 color; attribute float phase; attribute vec3 limb; attribute float bright; uniform float uPx; uniform float uClear; uniform float uExt;
      ${SK.extGlsl()}
      varying vec3 vC; varying float vA; varying float vK; varying vec2 vLimb;
      void main() { vec3 p = normalize(position); vec4 c0 = projectionMatrix * modelViewMatrix * vec4(p * ${RB}, 1.0);
        gl_Position = c0;
        gl_PointSize = size * uPx; vC = color; vA = bright * max(smoothstep(-0.02, 0.01, p.y), uClear * 0.6) * mix(1.0, mix(1.0, extinction(p.y), smoothstep(-0.02, 0.0, p.y)), uExt); vK = phase;
        vec4 c1 = projectionMatrix * modelViewMatrix * vec4(normalize(p + 0.01 * limb) * ${RB}, 1.0);
        vec2 d = c1.xy / c1.w - c0.xy / c0.w; d.x *= projectionMatrix[1][1] / projectionMatrix[0][0];
        vLimb = length(d) > 1e-7 ? normalize(vec2(d.x, -d.y)) : vec2(1.0, 0.0); }`,
    fragmentShader: `varying vec3 vC; varying float vA; varying float vK; varying vec2 vLimb;
      void main() { vec2 q = (gl_PointCoord - 0.5) * 2.0; float r = length(q); if (r > 1.0) discard;
        float ci = 2.0 * vK - 1.0, si = sqrt(max(0.0, 1.0 - ci * ci)), z = sqrt(max(0.0, 1.0 - r * r));
        float lit = smoothstep(-0.04, 0.04, dot(q, vLimb) * si + z * ci);
        gl_FragColor = vec4(vC * mix(0.05, 1.0, lit), vA * smoothstep(1.0, 0.6, r)); }`,
    transparent: true, depthWrite: false,
  }));
  bodies.frustumCulled = false; bodies.renderOrder = 4;
  sky.add(bodies);
  // ---------- CODELAB-SKY (v0.3.0): the Moon, a sphere with its real face (NASA SVS CGI Moon Kit, LRO colour) ----------
  // Lit from where the Sun really is (its direction and distance and the Moon's, from Astronomy Engine), so the phase
  // and the bright limb come out of the geometry itself. The near side faces us, lunar north towards the celestial
  // pole (libration, a few degrees, is left out). Drawn 2.6 degrees across, five times its true size, as the point was.
  const MOON_R = (R - 2) * Math.tan(1.3 * D);
  const uMoonL = { value: new THREE.Vector3(1, 0, 0) }, uMoonE = { value: new THREE.Vector3(1, 0, 0) }, uMoonN = { value: new THREE.Vector3(0, 1, 0) }, uMoonF = { value: new THREE.Vector3(0, 0, 1) };
  const uMoonTex = { value: null }, uMoonTexOn = { value: 0 }, uMoonA = { value: 1 };
  const moonMat = new THREE.ShaderMaterial({
    uniforms: { uMoonL, uMoonE, uMoonN, uMoonF, uMoonTex, uMoonTexOn, uMoonA },
    vertexShader: `varying vec3 vN; void main() { vN = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `uniform vec3 uMoonL; uniform vec3 uMoonE; uniform vec3 uMoonN; uniform vec3 uMoonF; uniform sampler2D uMoonTex; uniform float uMoonTexOn; uniform float uMoonA;
      varying vec3 vN;
      void main() {
        vec3 n = normalize(vN);
        float lon = atan(dot(n, uMoonE), dot(n, uMoonF)), lat = asin(clamp(dot(n, uMoonN), -1.0, 1.0));
        vec3 alb = mix(vec3(0.62), texture2D(uMoonTex, vec2(0.5 + lon / 6.2831853, 0.5 + lat / 3.1415927)).rgb, uMoonTexOn);
        float mu = dot(n, normalize(uMoonL));
        float lit = smoothstep(-0.03, 0.06, mu) * (0.8 + 0.2 * max(mu, 0.0));
        gl_FragColor = vec4(alb * (0.03 + 1.25 * lit), uMoonA);
      }`,
    transparent: true, depthWrite: false,
  });
  const moon = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), moonMat);
  moon.scale.setScalar(MOON_R); moon.renderOrder = 4; moon.frustumCulled = false; moon.visible = false;
  sky.add(moon);
  S.moonTex = 'loading';
  ASSETS.then((a) => {
    // planet colours from data/assets.json (a "#rrggbb" a name), else the ones in BODIES; Mars, Jupiter and Saturn's are the
    // science check's, from Payne et al. 2026's measured spectra
    BODIES.forEach((b, i) => { const v = a.planetColours[b[0]]; if (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v)) { const c = new THREE.Color(v), m = Math.max(c.r, c.g, c.b, 1e-3); bodyCol.set([c.r / m, c.g / m, c.b / m], i * 3); /* (hue only: brightness is the magnitude's) */ } });
    bodyGeo.attributes.color.needsUpdate = true;
    new THREE.TextureLoader().load('data/' + a.moon.file, (tx) => { tx.minFilter = THREE.LinearFilter; tx.generateMipmaps = false; uMoonTex.value = tx; uMoonTexOn.value = 1; moon.visible = true; bodySize[1] = 0; bodyGeo.attributes.size.needsUpdate = true; S.moonTex = 'on'; },
      undefined, () => { S.moonTex = 'failed (the phase point is drawn instead)'; S.errors.push(a.moon.file); });
  });
  const bodyLabels = BODIES.map((b) => { const L = { kind: 2, centre: [0, -1, 0], text: b[0], colour: '#ffd88a' }; labels.push(L); return L; });
  function updateBodies(date) {
    const t = A.MakeTime(date), obs = new A.Observer(S.loc.lat, S.loc.lon, 10);
    const eqs = {};
    BODIES.forEach((b, i) => {
      const eq = A.Equator(b[0], t, obs, true, true), h = A.Horizon(t, obs, eq.ra, eq.dec, null);
      const v = SK.roomFromAltAz(h.altitude, h.azimuth);
      bodyPos.set(v, i * 3); eqs[b[0]] = { eq, v };
      if (b[0] === 'Sun') S.sunAlt = h.altitude;
      // the name sits just under the body
      const lv = SK.roomFromAltAz(h.altitude - (b[1] > 20 ? 3.2 : 2.4), h.azimuth), L = bodyLabels[i];
      if (labelGeo) { const a = labelGeo.attributes.centre; for (let k = 0; k < 4; k++) a.setXYZ(L.at * 4 + k, lv[0], lv[1], lv[2]); }
    });
    bodyGeo.attributes.position.needsUpdate = true;
    if (labelGeo) labelGeo.attributes.centre.needsUpdate = true;
    // CODELAB-SKY (v0.2.0): the Moon's lit fraction and its bright side (Astronomy Engine), once a second like the rest
    const ill = A.Illumination('Moon', t), mi = 1, m = eqs.Moon.v, sv = eqs.Sun.v, sm = sv[0] * m[0] + sv[1] * m[1] + sv[2] * m[2];
    const tg = [sv[0] - sm * m[0], sv[1] - sm * m[1], sv[2] - sm * m[2]], tl = Math.hypot(tg[0], tg[1], tg[2]) || 1;
    bodyPhase[mi] = ill.phase_fraction; bodyLimb.set([tg[0] / tl, tg[1] / tl, tg[2] / tl], mi * 3);
    bodyGeo.attributes.phase.needsUpdate = true; bodyGeo.attributes.limb.needsUpdate = true;
    // position angle of the bright limb, from the celestial north through east (Meeus 48.5), for the record
    const sE = eqs.Sun.eq, mE = eqs.Moon.eq, a0 = sE.ra * 15 * D, d0 = sE.dec * D, a = mE.ra * 15 * D, dd = mE.dec * D;
    const chi = Math.atan2(Math.cos(d0) * Math.sin(a0 - a), Math.sin(d0) * Math.cos(dd) - Math.cos(d0) * Math.sin(dd) * Math.cos(a0 - a)) / D;
    const el = A.MoonPhase(t);
    S.moon = { fraction: ill.phase_fraction, phaseAngle: ill.phase_angle, elongation: el, waning: el > 180, limbAngle: (chi + 360) % 360 };
    // CODELAB-SKY (v0.3.0): the Moon sphere: where, lit from where (Sun and Moon at their true distances), which way up
    const mv = new THREE.Vector3(m[0], m[1], m[2]).normalize(), sd = sE.dist, md = mE.dist;
    const Lv = new THREE.Vector3(sv[0] * sd - mv.x * md, sv[1] * sd - mv.y * md, sv[2] * sd - mv.z * md).normalize();
    const pr = SK.apply(Mr(date, S.loc.lat, S.loc.lon), [0, 0, 1]), np = new THREE.Vector3(pr[0], pr[1], pr[2]);
    np.addScaledVector(mv, -np.dot(mv)).normalize();
    moon.position.copy(mv).multiplyScalar(R - 2);
    uMoonL.value.copy(Lv); uMoonN.value.copy(np); uMoonF.value.copy(mv).negate(); uMoonE.value.crossVectors(mv, np).normalize();
    uMoonA.value = Math.max(Math.min(1, Math.max(0, (mv.y + 0.02) / 0.03)), S.ground === 'clear' ? 0.6 : 0);
    S.moon.lightPhaseAngle = Math.acos(Math.max(-1, Math.min(1, Lv.dot(mv.clone().negate())))) / D;
    // CODELAB-SKY (v0.3.0): the planets' size and brightness from their magnitudes
    S.planets = {};
    BODIES.forEach((b, i) => { if (i < 2) return; const mg = A.Illumination(b[0], t).mag, lk = SK.planetLook(mg); bodySize[i] = lk.size; bodyBright[i] = lk.alpha; S.planets[b[0]] = { mag: mg, size: lk.size, alpha: lk.alpha }; });
    bodyGeo.attributes.size.needsUpdate = true; bodyGeo.attributes.bright.needsUpdate = true;
    uSun.value.set(sv[0], sv[1], sv[2]); uSunAlt.value = S.sunAlt; S.twilight = SK.twilight(S.sunAlt);
    // CODELAB-SKY: daylight: from the Sun at -12 degrees to sunrise the sky turns a deep blue and the stars dim to half.
    // Not a true daytime sky (that would hide every star): a sky viewer used at noon should still show the sky.
    const day = Math.max(0, Math.min(1, (S.sunAlt + 12) / 12));
    uDay.value = day;
    // (v0.3.0: the sky's colour is the dome's, above, from the Sun's altitude)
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
  function showSign(first, ms, lines) { S.sign = first; S.signLines = lines || null; S.signUntil = performance.now() + (ms || 2500); }
  function drawSign(now) {
    sign.visible = now < S.signUntil || S.scrubbing;
    if (!sign.visible) return;
    const d = new Date(clock() + S.offset);
    const when = d.toLocaleString([], { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    VRE.drawText(sign, S.signLines && !S.scrubbing ? S.signLines : [S.scrubbing ? 'Time ' + fmtOffset(S.offset) : S.sign || '', when + ' · ' + S.loc.name]);
  }

  // ---------- actions (the same from the hand, the viewer's button, the keys and the desktop buttons) ----------
  const act = {
    // (v0.4.0) the lit patch: on, lines and names only round the aim; off, all over the sky as before. Key S, or ?spot=0
    spot(on) { S.spot = on == null ? !S.spot : !!on; uSpotOn.value = S.spot ? 1 : 0; store.set('skySpot', S.spot); showSign(S.spot ? 'Names and lines only where you look' : 'Names and lines all over the sky'); },
    lines(on) { S.lines = on == null ? !S.lines : !!on; uShowC.value = S.lines ? 1 : 0; store.set('skyLines', S.lines); showSign(S.lines ? 'Constellations on' : 'Constellations off'); },
    scrubBy(hours) { S.offset += hours * 3600000; showSign('Time ' + fmtOffset(S.offset)); },
    now() { S.offset = 0; showSign('Back to now'); },
    // the way you face now is north (no compass, or a compass you do not trust)
    faceNorth() { const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion); S.north = SK.northTurn(SK.heading(f.x, f.z), 0); S.northMode = 'manual'; showSign('North is where you face'); },
    // line up with the compass again, at once
    compass() { if (S.compass == null) return act.faceNorth(); S.northMode = 'compass'; S.north = compassTurn(); showSign('Lined up with the compass'); },
    // CODELAB-SKY (v0.2.0): the ground, solid or see-through; kept on the phone
    ground(mode) { S.ground = mode === 'solid' || mode === 'clear' ? mode : S.ground === 'clear' ? 'solid' : 'clear'; store.set('skyGround', S.ground); applyGround(); redrawGround(); showSign(S.ground === 'clear' ? 'Ground: see-through' : 'Ground: solid'); },
    // CODELAB-SKY (v0.2.0): home (inside the home screen) or the setup page (on its own), the same as Exit
    home(by) { S.leftBy = by || 'exit'; way.reset(); exit(); },
  };
  // CODELAB-SKY (v0.2.0, QC C1): every way out runs stop() first, so the listeners this page put on the home's own
  // window (the compass, below) are taken off; VRE.exitTo alone, inside the home, skips stop() and left them there
  const exitTo = VRE.exitTo(stop, S);
  function exit() { if (S.on && VRE.host) stop(); exitTo(); }
  // a pick by the head: a pinch, or the viewer's button, while the head is on a button. true if it was one.
  function pickAimed(by) { const a = aimAt(); if (a.btn === 'home') { act.home(by); return true; } if (a.btn === 'ground') { act.ground(); return true; } return false; }

  // ---------- the head, the viewer's button ----------
  const head = VRE.head({
    camera, el: renderer.domElement, onTurn: () => resize(),
    onTap: () => { if (!TOUCH || !S.on) return; if (pickAimed('button')) return; const t = performance.now(); if (t - S.lastTap < 450) act.now(); else act.compass(); S.lastTap = t; }, // CODELAB-SKY (v0.2.0): on a button, the button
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
      if (!S.scrubbing && P.moved <= SCRUB_DEAD && now - P.t0 < 700) { if (!pickAimed('pinch')) act.lines(); } // CODELAB-SKY (v0.2.0): on a button, the button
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
    uTime.value = now / 1000; // CODELAB-SKY (v0.3.0): the twinkling's clock
    // the Sun, Moon and planets: once a second, or ten times a second while time is being run on
    const t = date.getTime();
    if ((now - S.planetsAt > 1000 || (!(Math.abs(t - S.planetsFor) <= 60000) && now - S.planetsAt > 100)) && labelGeo) { updateBodies(date); S.planetsAt = now; S.planetsFor = t; }
    // CODELAB-SKY (v0.2.0): the buttons: light the one the head is on; resting on Home for 2.5 s goes home
    const a = aimAt(), hot = a.L ? a.L.at : -1;
    S.aim = a.btn; uHot.value = hot;
    uAim.value.copy(aimL); // (v0.4.0) aimAt has just worked this out: the head's aim in the room's frame
    const w = way.step(now, a.pitch);
    if (w.home) { act.home('look'); return; }
    if (w.part > 0.1) { S.homePart = w.part; showSign('Going home… ' + Math.round(w.part * 100) + '%', 300); S.signLines = ['Going home… ' + Math.round(w.part * 100) + '%', 'Pinch to go now; look up to stay']; }
    else if (S.homePart) { S.homePart = 0; S.signLines = null; S.signUntil = 0; }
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
    $('setup').hidden = true; $('vr').hidden = false; $('mid').hidden = true; /* (v0.4.0: the pale line between the two eyes is gone, at the owner's word; it showed down the middle of the view) */ $('desk').hidden = STEREO;
    S.on = true;
    resize();
    head.recenter();
    // CODELAB-SKY (v0.2.0): looking down is ordinary use now, so a home that offers lookDown is asked to turn its
    // look-down way out off for the Sky (holding the button still goes home). Found at run time: a home without it keeps
    // its own way, and the Sky says so (FEET_LABELS above)
    S.hook = HOOK ? (VRE.host.lookDown(false) === true ? 'asked, but still on' : 'off for the Sky') : LENT ? 'none: the home\'s look-down way applies' : 'not inside a home';
    way.reset(); S.leftBy = '';
    showSign('Sky over ' + S.loc.name, 7000, ['Sky over ' + S.loc.name + ' · ' + (S.ground === 'clear' ? 'see-through ground' : 'solid ground'), (FEET_HOME ? 'Home: looking at your feet goes home; or hold the button' : 'Home: look straight down at Home and pinch, or wait' + (LENT ? '; or hold the button' : ''))]);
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
  $('leave').onclick = () => act.home('exit'); // inside the home, Exit goes back to it; here, to the setup page (CODELAB-SKY v0.2.0: through exit(), which runs stop())
  // CODELAB-SKY (v0.2.0, QC C1): the home can take this page away itself (its button held): the frame is removed
  // without a word to it. Its leaving is seen here, and the listeners on the home's window are taken off then too.
  addEventListener('pagehide', () => { listenCompass(false); if (S.on) { S.on = false; pinch.reset(); } });
  $('turnExit').onclick = stop;
  addEventListener('resize', () => { if (S.on) resize(); });
  document.addEventListener('visibilitychange', () => { if (document.hidden && S.on && !LENT) stop(); });
  // the desktop's keys and buttons
  $('bLines').onclick = () => act.lines(); $('bBack').onclick = () => act.scrubBy(-1); $('bFwd').onclick = () => act.scrubBy(1); $('bNow').onclick = () => act.now(); $('bNorth').onclick = () => act.faceNorth(); $('bGround').onclick = () => act.ground(); // CODELAB-SKY (v0.2.0)
  addEventListener('keydown', (e) => {
    if (!S.on) return;
    const k = e.key.toLowerCase();
    if (k === 'l') act.lines(); else if (k === 'n') act.now(); else if (k === 'c') act.faceNorth(); else if (k === 'g') act.ground(); else if (k === 's') act.spot(); // CODELAB-SKY (v0.2.0): G, the ground; (v0.4.0) S, the lit patch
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
    // CODELAB-SKY (v0.2.0): the ground, the buttons, the Moon, and where a room direction lands on the screen
    get spot() { return { on: S.spot, uSpotOn: uSpotOn.value, inDeg: SPOT_IN, outDeg: SPOT_OUT, aim: [uAim.value.x, uAim.value.y, uAim.value.z], stored: store.get('skySpot', null) }; },
    get ground() { return { mode: S.ground, uClear: uClear.value, transparent: groundMat.transparent, opacity: groundMat.opacity, stored: store.get('skyGround', null) }; },
    get aim() { return S.aim; }, get feet() { return { hook: HOOK, feetHome: FEET_HOME, hint: FEET_LABELS.map((L) => L.text), groundAlt: GROUND_ALT, state: S.hook || '' }; }, buttons(on) { uBtn.value = on ? 1 : 0; },
    // CODELAB-SKY (v0.3.0): what is drawn, for the checks: layers on and off, the Milky Way and the air's dimming, a narrow view
    get look3() { return { q: LOW ? 'low' : 'normal', mw: S.mw, mwOn: uMWon.value, halo: uHalo.value, ext: uExt.value, moonTex: S.moonTex, moonShown: moon.visible, twilight: S.twilight, sunAlt: S.sunAlt, planets: S.planets, assets: S.assets, moonDeg: 1.3, planetRGB: Object.fromEntries(BODIES.map((b, i) => [b[0], [bodyCol[i * 3], bodyCol[i * 3 + 1], bodyCol[i * 3 + 2]]])) }; },
    layers(o, keep) { sky.children.forEach((c) => { if (c === dome) return; if (c.userData.keep == null) c.userData.keep = c.visible; c.visible = o === true ? c.userData.keep : false; }); moon.visible = (o === true || keep === 'moon') && uMoonTexOn.value === 1; },
    moonTex(on) { uMoonTexOn.value = on && uMoonTex.value ? 1 : 0; },
    mw(on) { uMWon.value = on && uMW.value ? 1 : 0; }, ext(on) { uExt.value = on ? 1 : 0; }, halo(on) { uHalo.value = on && !LOW ? 1 : 0; }, zoom(fov) { camera.fov = fov || 78; camera.updateProjectionMatrix(); },
    frames() { return S.frames; }, moon() { return S.moon && Object.assign({}, S.moon); },
    screenOf(v, r) { const p = new THREE.Vector3(v[0], v[1], v[2]).normalize().multiplyScalar(r || R - 2).applyMatrix4(sky.matrixWorld).project(camera), b = renderer.domElement.getBoundingClientRect(); return { x: b.left + ((p.x + 1) / 2) * b.width, y: b.top + ((1 - p.y) / 2) * b.height, z: p.z }; },
    bodyVec(name) { const i = BODIES.findIndex((b) => b[0] === name); return [bodyPos[i * 3], bodyPos[i * 3 + 1], bodyPos[i * 3 + 2]]; },
    limbVec() { return [bodyLimb[3], bodyLimb[4], bodyLimb[5]]; },
  };
})();
