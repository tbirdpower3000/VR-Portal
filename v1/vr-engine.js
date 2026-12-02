// VR engine for tbirdpower3000's phone VR games (Google Cardboard, 2015).
// The parts every game shares, taken out of Skeet VR and Fruit Slicer VR, where the same code used to be kept twice:
//   VRE.mirror / VRE.subdivide   the two rules of repetition: the two eyes, and the picture split into parts
//   VRE.store            saved settings and rounds (this browser only)
//   VRE.qr()             the QR code on a setup page
//   VRE.screen()         the drawing surface, with its resolution lowered while frames run slow
//   VRE.lens()           fitting each eye's picture to the viewer's lenses
//   VRE.lensKit()        the same fitting for a page with several drawing surfaces and its own cameras (the atlas; 1.9.0)
//   VRE.handRig          the atlas's own camera, hand finder, and the keeping of them going (1.10.0)
//   VRE.orient()         which way the phone is turned, for a page that uses the answer its own way (the atlas; 1.11.0)
//   VRE.textPlane / VRE.drawText   signs made of text, in the scene
//   VRE.OneEuro / VRE.med3         the filters that steady a hand
//   VRE.Motion           the atlas's tracker for a moving hand: lead on fast moves, more smoothing on a jittery still one
//   VRE.camera()         opening the rear camera (the player's choice of lens, 60 pictures a second, recovery)
//   VRE.lensChoice()     the Auto / Fisheye / Regular choice on a setup page
//   VRE.hands()          the hand finder (graphics chip first, processor if not; looking at part of the picture)
//   VRE.head()           which way the head is turned, from the phone's motion sensors (the games' own text, shared from 1.7.0)
//   VRE.eyes() VRE.homeStart() VRE.exitTo()   drawing the two eyes; starting when opened from the home screen; Exit (shared from 1.7.0)
//   VRE.steady() VRE.glide() VRE.handGuard()   steady, continuous hand control: cleaned sightings, gliding movement, false input refused
//   VRE.lookGate()       when to look for the hand: never a repeated time, at most so many times a second, fewer when the view is slow
//   VRE.fileStore()      large data files kept in the phone's own store after the first download
//   VRE.recorder()       keeps what the hand finder saw during play (points, no picture), for tuning against a real hand
//   VRE.pinchSense()     the pinch: measured for each hand, and learnt from it when switched on (1.21.0)
//   VRE.effort()         how hard the arm worked: height, reach and travel of the hand, as one figure (1.22.0)
//   VRE.sound()          tones and noise, placed left or right
// It is a plain script with no build step. three.js must be loaded before it. Each game loads this file from the
// folder v1. Additions that leave existing parts working as they did (1.1, 1.2, ...) are made here in place and reach
// every game on its next load; a change that would break a game goes in a new folder (v2) that games move to one by one.
(function () {
  'use strict';
  if (!window.THREE) { console.error('vr-engine: three.js must be loaded first'); return; }
  const $ = (id) => document.getElementById(id);
  const D = Math.PI / 180;
  const VRE = { version: '1.27.0' };

  // ---------- running inside the VR Portal home ----------
  // The home screen can run a game inside itself, in a frame that fills the screen, so that going into a game is not a
  // change of page: nothing is asked again and the view never drops out. The home page leaves a note for the game
  // (window.VRE_HOST on the page that holds the frame): its open camera, its sound, a way to say "I am running" and a
  // way back. A game finds it here. On its own page there is no host and everything works as it always did.
  Object.defineProperty(VRE, 'host', { get() { try { return window.parent !== window && window.parent.VRE_HOST ? window.parent.VRE_HOST : null; } catch (e) { return null; } } });

  // ---------- the two rules of repetition ----------
  // Around: a headset is the same thing twice, mirrored. Work for the left (-1) and the right (+1) is written once.
  VRE.mirror = function (fn) { return [-1, 1].map((side) => fn(side)); };
  // Down: the picture split into overlapping parts, each half the size of the one above, to a given depth. Depth 0 is
  // the whole picture; depth 1 is nine half-size parts (a three-by-three grid, each overlapping its neighbours by
  // half); depth 2 is quarter-size parts, and so on. The parts come back in the order worth looking in when searching
  // for a hand: the middle first, then below it, then the sides, then above.
  VRE.subdivide = function (depth) {
    if (!(depth > 0)) return [{ s: 1, cx: 0.5, cy: 0.5 }];
    const s = Math.pow(0.5, depth), cells = [];
    for (let cy = s / 2; cy <= 1 - s / 2 + 1e-9; cy += s / 2) for (let cx = s / 2; cx <= 1 - s / 2 + 1e-9; cx += s / 2) cells.push({ s, cx, cy });
    const cost = (c) => { const dx = c.cx - 0.5, dy = c.cy - 0.5; return (dy > 0 ? 4 * dy : 16 * -dy) + 8 * Math.abs(dx) + (dx > 0 ? 0.1 : 0); };
    return cells.sort((a, b) => cost(a) - cost(b));
  };

  // ---------- saved settings ----------
  const store = (VRE.store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} },
  });

  // ---------- the QR code on a setup page ----------
  // needs <div id="qr"> and <p id="qrUrl"> on the page, and vendor/qrcode-generator.js beside it
  VRE.qr = function () {
    // a QR code for this page's own address (without any ?options), so it can be opened on the phone by scanning the screen
    (function () {
      const url = location.origin + location.pathname;
      $('qrUrl').textContent = url;
      const sc = document.createElement('script');
      sc.src = 'vendor/qrcode-generator.js'; // qrcode-generator 1.4.4, Kazuhiko Arase, MIT licence
      sc.onload = () => {
        try {
          const q = qrcode(0, 'M');
          q.addData(url);
          q.make();
          $('qr').innerHTML = q.createSvgTag({ cellSize: 6, margin: 0, scalable: true });
        } catch (e) { $('qr').hidden = true; }
      };
      sc.onerror = () => { $('qr').hidden = true; };
      document.head.appendChild(sc);
    })();
  };

  // ---------- the drawing surface ----------
  // playing(): whether a round is being played now, so the frame rate saved with a round is the round's own
  // sharp: { max, min } pixels drawn for each point of the screen. Games draw at 2 at most and may drop to 1 when
  // pictures run late. A page of words cannot: through the lenses an iPhone at 2 shows only 8 pixels to a degree, at 1
  // only 4, and nothing can be read. So the home screen asks for the screen's full 3 and never goes under 2.5.
  VRE.screen = function (playing, sharp) {
    const PR_MAX = Math.min(devicePixelRatio || 1, (sharp && sharp.max) || 2), PR_MIN = Math.min(PR_MAX, (sharp && sharp.min) || 1);
    const renderer = new THREE.WebGLRenderer({ antialias: (devicePixelRatio || 1) < 2, powerPreference: 'high-performance' });
    renderer.setPixelRatio(PR_MAX);
    VRE.aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy() || 1); // how well the graphics chip can keep a slanted picture sharp
    const perf = { pr: PR_MAX, ft: 16.7, hold: 0, upAfter: 0, n: 0, sum: 0 };
    function pace(now, gap) {
      if (!(gap > 0 && gap < 500)) return;
      perf.ft += (gap - perf.ft) * 0.05;
      if (playing()) { perf.n++; perf.sum += gap; }
      if (now < perf.hold) return;
      let pr = perf.pr;
      if (perf.ft > 21 && pr > PR_MIN) { pr = Math.max(PR_MIN, pr - 0.25); perf.upAfter = now + 10000; }
      else if (perf.ft < 17.5 && pr < PR_MAX && now > perf.upAfter) pr = Math.min(PR_MAX, pr + 0.25);
      if (pr !== perf.pr) { perf.pr = pr; renderer.setPixelRatio(pr); perf.hold = now + 1500; perf.ft = 16.7; }
    }
    perf.min = PR_MIN; perf.max = PR_MAX;
    return { renderer, perf, pace, PR_MAX };
  };

  // ---------- fitting the picture to the viewer's lenses ----------
  // needs the setup page's controls: <input id="lensOn">, <input id="lensSize">, <output id="lensSizeO">
  VRE.lens = function ({ renderer, scene, camera, stereo }) {
    // The viewer is the Google Cardboard of 2015 (I/O 2015, "version 2"), with the figures from Google's own viewer profile:
    // lenses 63.9 mm apart, 39.3 mm from the screen, their centres 35 mm above the edge the phone rests on, and a
    // pincushion stretch of 1 + k1 r^2 + k2 r^4 (r measured from the lens's centre, in screen-to-lens distances).
    // Each eye's picture is drawn flat into an off-screen picture, with its middle on the lens's own axis and at the size
    // that makes angles true, and then put on the screen through the opposite of the lens's stretch, so the lens undoes
    // it. Google's design figures for this lens are a round field 80 degrees across, the eye 18 mm behind it, and the
    // screen seen as if 0.67 m away. So the picture is drawn out to 45 degrees from the lens's axis and fades to black
    // from 41, just past the designed field; drawing no wider keeps it sharp and quick.
    const VIEWER = { lensSep: 63.9, toScreen: 39.3, baseline: 35, k1: 0.33582564, k2: 0.55348791, maxDeg: 45 };
    const PT_PER_MM = 460 / 3 / 25.4; // an iPhone's screen: 460 pixels to the inch, three pixels to the point
    const BEZEL_MM = 2.8;             // from the phone's edge to where its screen begins
    const lens = Object.assign({ on: true, size: 100 }, store.get('vrLens', {}), { rt: null, key: '', eyeL: new THREE.PerspectiveCamera(), eyeR: new THREE.PerspectiveCamera() });
    $('lensOn').checked = !!lens.on; $('lensSize').value = lens.size; $('lensSizeO').textContent = lens.size + '%';
    const lensSave = () => { lens.on = $('lensOn').checked; lens.size = +$('lensSize').value; $('lensSizeO').textContent = lens.size + '%'; lens.key = ''; store.set('vrLens', { on: lens.on, size: lens.size }); };
    $('lensOn').onchange = lensSave; $('lensSize').oninput = lensSave;
    const lensStretch = (r) => r * (1 + VIEWER.k1 * r * r + VIEWER.k2 * r * r * r * r);
    // Where on the page a direction shows, for one eye: for things that are not drawn in the 3D picture but laid over
    // it (a video player is a page element; it cannot be put through the lens shader). vx, vy: the direction as
    // tangents from that eye's straight-ahead (right and up are positive); side: -1 the left eye, 1 the right.
    // Gives the spot in the view's own points (from its top left) and s, how much the lens shrinks things there
    // compared with its centre (1 at the centre). The lens stretch is undone by a few rounds of Newton's method.
    lens.place = (vx, vy, side) => {
      const v = Math.hypot(vx, vy), u = lensMat.uniforms, c = (side < 0 ? u.cL : u.cR).value;
      let p = v;
      for (let i = 0; i < 6 && v > 0; i++) { const p2 = p * p; p -= (lensStretch(p) - v) / (1 + 3 * VIEWER.k1 * p2 + 5 * VIEWER.k2 * p2 * p2); }
      const k = v > 1e-6 ? p / v : 1;
      return { x: (c.x + (vx * k) / u.size.value.x) * lens.w, y: (1 - (c.y + (vy * k) / u.size.value.y)) * lens.h, s: k };
    };
    const lensMat = new THREE.ShaderMaterial({
      depthTest: false, depthWrite: false,
      uniforms: { map: { value: null }, size: { value: new THREE.Vector2() }, cL: { value: new THREE.Vector2() }, cR: { value: new THREE.Vector2() }, fL: { value: new THREE.Vector4() }, fR: { value: new THREE.Vector4() }, k: { value: new THREE.Vector2(VIEWER.k1, VIEWER.k2) }, rmax: { value: 1 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: [
        'precision highp float;',
        'uniform sampler2D map; uniform vec2 size, cL, cR, k; uniform vec4 fL, fR; uniform float rmax; varying vec2 vUv;',
        'void main() {',
        '  bool right = vUv.x > 0.5;',
        '  vec2 c = right ? cR : cL; vec4 f = right ? fR : fL;',
        '  vec2 p = (vUv - c) * size;',                       // this spot on the screen, from the lens centre, in screen-to-lens distances
        '  float r2 = dot(p, p);',
        '  vec2 v = p * (1.0 + k.x * r2 + k.y * r2 * r2);',   // where the lens makes that spot appear: the direction to show there
        '  vec2 t = vec2((v.x + f.x) / (f.x + f.y), (v.y + f.z) / (f.z + f.w));',
        '  float shade = 1.0 - smoothstep(rmax * 0.87, rmax, length(v));',
        '  if (t.x < 0.0 || t.x > 1.0 || t.y < 0.0 || t.y > 1.0) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);',
        '  else gl_FragColor = vec4(texture2D(map, vec2((t.x + (right ? 1.0 : 0.0)) * 0.5, t.y)).rgb * shade, 1.0);',
        '}',
      ].join('\n'),
    });
    const lensScene = new THREE.Scene(), lensCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const lensQuad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), lensMat);
    lensQuad.frustumCulled = false;
    lensScene.add(lensQuad);
    const lensM = new THREE.Matrix4();
    // works out, for this screen, how far each eye can see each way and where the lens centres fall; remade when the
    // screen, the picture size or the drawing resolution changes
    function lensFit(w, h) {
      const pr = renderer.getPixelRatio(), key = [w, h, pr, lens.size].join();
      if (key === lens.key) return;
      lens.key = key;
      const mm = PT_PER_MM * (lens.size / 100), wmm = w / mm, hmm = h / mm, d = VIEWER.toScreen, cap = Math.tan(VIEWER.maxDeg * D);
      const see = (dist) => Math.min(cap, lensStretch(Math.max(0, dist) / d)); // how far out the eye sees through the lens, as a tangent
      const below = Math.min(hmm * 0.7, Math.max(hmm * 0.3, VIEWER.baseline - BEZEL_MM)); // the lens centre above the picture's lower edge
      const outer = see((wmm - VIEWER.lensSep) / 2), inner = see(VIEWER.lensSep / 2), down = see(below), up = see(hmm - below);
      const u = lensMat.uniforms;
      u.size.value.set(wmm / d, hmm / d);
      u.rmax.value = cap;
      lens.w = w; lens.h = h; lens.unit = w / (wmm / d); // (unit: points of screen to one screen-to-lens distance; at the lens centre that is one unit of tangent)
      lens.fov = { outer: Math.atan(outer) / D, inner: Math.atan(inner) / D, up: Math.atan(up) / D, down: Math.atan(down) / D };
      // One eye is worked out and the other is its mirror image: the lens centre sits the same distance the other side
      // of the middle, and "towards the nose" and "towards the ear" change places.
      const n = camera.near, f = camera.far;
      VRE.mirror((side) => {
        const eye = side < 0 ? { c: u.cL, f: u.fL, cam: lens.eyeL } : { c: u.cR, f: u.fR, cam: lens.eyeR };
        const lft = side < 0 ? outer : inner, rgt = side < 0 ? inner : outer;
        eye.c.value.set(0.5 + (side * VIEWER.lensSep) / 2 / wmm, below / hmm);
        eye.f.value.set(lft, rgt, down, up);
        eye.cam.projectionMatrix.makePerspective(-lft * n, rgt * n, up * n, -down * n, n, f);
        eye.cam.projectionMatrixInverse.copy(eye.cam.projectionMatrix).invert();
        eye.cam.matrixAutoUpdate = false;
      });
      // the off-screen picture: as sharp at its middle as the screen is there, held to a size a phone draws comfortably
      const perTan = d * mm * pr, most = VRE.eyeCap || 1500, k = Math.min(1, most / ((outer + inner) * perTan), most / ((up + down) * perTan)); // (the home screen raises the cap: words need every pixel)
      const ew = Math.max(64, Math.round((outer + inner) * perTan * k)), eh = Math.max(64, Math.round((up + down) * perTan * k));
      if (lens.rt) lens.rt.dispose();
      lens.rt = new THREE.WebGLRenderTarget(ew * 2, eh, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
      lens.ew = ew; lens.eh = eh;
      u.map.value = lens.rt.texture;
    }
    function lensRender(w, h) {
      lensFit(w, h);
      const rt = lens.rt, half = stereo.eyeSep / 2;
      [[lens.eyeL, -half, 0], [lens.eyeR, half, lens.ew]].forEach(([cam, dx, x]) => {
        cam.matrix.copy(camera.matrixWorld).multiply(lensM.makeTranslation(dx, 0, 0));
        cam.matrixWorld.copy(cam.matrix);
        cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
        rt.viewport.set(x, 0, lens.ew, lens.eh); rt.scissor.set(x, 0, lens.ew, lens.eh); rt.scissorTest = true;
        renderer.setRenderTarget(rt);
        renderer.clear();
        renderer.render(scene, cam);
      });
      renderer.setRenderTarget(null);
      renderer.setScissorTest(false);
      renderer.setViewport(0, 0, w, h);
      renderer.render(lensScene, lensCam);
    }
    scene.add(new THREE.HemisphereLight(0xffffff, 0x334455, 1.0));
    const sun = new THREE.DirectionalLight(0xffffff, 0.7);
    sun.position.set(1, 3, 2);
    scene.add(sun);
    lens.uniforms = lensMat.uniforms; // for checks
    return { lens, lensFit, lensRender, VIEWER };
  };

  // ---------- signs made of text ----------
  VRE.textPlane = function (w, h, cw, ch) {
    const c = document.createElement('canvas');
    c.width = cw; c.height = ch;
    const tex = new THREE.CanvasTexture(c);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false }));
    m.renderOrder = 20;
    m.userData = { c, x: c.getContext('2d'), tex, last: '' };
    return m;
  }
  VRE.drawText = function (m, lines, opt) {
    const key = JSON.stringify(lines) + (opt && opt.ring != null ? opt.ring.toFixed(2) : '');
    if (key === m.userData.last) return;
    m.userData.last = key;
    const { c, x, tex } = m.userData;
    x.clearRect(0, 0, c.width, c.height);
    if (!opt || opt.bg !== false) {
      x.fillStyle = 'rgba(7,11,20,0.72)';
      const r = 26;
      x.beginPath(); x.moveTo(r, 0); x.arcTo(c.width, 0, c.width, c.height, r); x.arcTo(c.width, c.height, 0, c.height, r); x.arcTo(0, c.height, 0, 0, r); x.arcTo(0, 0, c.width, 0, r); x.fill();
    }
    x.textAlign = 'center'; x.textBaseline = 'middle';
    const n = lines.length;
    lines.forEach((ln, i) => {
      const big = i === 0;
      x.font = `${big ? (VRE.type ? 600 : 700) : 500} ${big ? Math.min(64, c.height / (n + 0.6)) : Math.min(40, c.height / (n + 1.6))}px ${VRE.type ? VRE.type.stack : 'system-ui, sans-serif'}`; // (where the engine carries its own lettering, VRE.type (v2), signs are set in it, the first line in semibold; elsewhere as before)
      x.fillStyle = big ? '#ffd88a' : '#e9eef5';
      x.fillText(ln, c.width / 2, (c.height * (i + 0.5 + (big ? 0 : 0.15))) / n);
    });
    if (opt && opt.ring != null) {
      x.strokeStyle = '#ffd88a'; x.lineWidth = 8;
      x.beginPath(); x.arc(c.width - 50, 50, 26, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * opt.ring); x.stroke();
    }
    tex.needsUpdate = true;
  }

  // ---------- filters ----------
  VRE.OneEuro = class OneEuro {
    constructor(minCut, beta) { this.minCut = minCut; this.beta = beta; this.reset(); }
    reset() { this.x = null; this.dx = 0; this.t = null; }
    a(c, dt) { const r = 2 * Math.PI * c * dt; return r / (r + 1); }
    f(v, t) {
      if (this.x === null) { this.x = v; this.t = t; return v; }
      const dt = Math.max(1e-3, (t - this.t) / 1000);
      this.t = t;
      this.dx += this.a(1, dt) * ((v - this.x) / dt - this.dx);
      this.x += this.a(this.minCut + this.beta * Math.abs(this.dx), dt) * (v - this.x);
      return this.x;
    }
  }
  VRE.med3 = () => { const q = []; return { f(v) { q.push(v); if (q.length > 3) q.shift(); return q.length < 3 ? v : [...q].sort((a, b) => a - b)[1]; }, reset() { q.length = 0; } }; };

  // ---------- following a moving hand ----------
  // Taken from the Planetary Modeling Atlas's hand control, where it was tuned against alternatives. It is fed a point
  // in "camera pictures" (0..1 across) each time the hand is seen, and gives back: lead, the point led ahead of a fast
  // hand to cancel the camera's delay; fast, 0..1, how far to trust that lead over the smoothed point; and calm, 1 down
  // to 0.4, a factor for the smoothing filter's cutoff that turns the smoothing up while a nearly still hand jitters.
  // ---- fast and accelerating moves: an alpha-beta-gamma tracker (position, velocity and acceleration, predicted then
  // corrected each frame) runs beside the smoothing. When the hand moves fast it takes over, leading the hand by up to
  // 60 ms to cancel the camera's delay, and it stops leading the moment the hand decelerates, so a fast stop doesn't
  // overshoot. Its gains rise with acceleration, so a sudden start is followed at once. A first-order high-pass filter
  // (4 Hz) on the raw position picks out the quick, jittery part of the motion; while the hand is nearly still, a strong
  // high-pass signal turns the smoothing up.
  VRE.Motion = class Motion {
    constructor() {
      this.reset();
    }
    reset() {
      this.p = null;
      this.v = [0, 0];
      this.a = [0, 0];
      this.t = null;
      this.hp = [0, 0];
      this.z0 = null;
      this.speed = 0;
      this.fast = 0;
      this.hpMag = 0;
      this.vl = [0, 0];
    }
    step(z, t) {
      if (!this.p) {
        this.p = [z[0], z[1]];
        this.z0 = [z[0], z[1]];
        this.t = t;
        return { lead: [z[0], z[1]], fast: 0, calm: 1 };
      }
      const dt = Math.max(1e-3, Math.min(0.1, (t - this.t) / 1000));
      this.t = t;
      // high-pass: y[n] = k (y[n-1] + x[n] − x[n-1]), k = RC / (RC + dt), cutoff 4 Hz
      const rc = 1 / (2 * Math.PI * 4),
        k = rc / (rc + dt);
      for (let i = 0; i < 2; i++) this.hp[i] = k * (this.hp[i] + z[i] - this.z0[i]);
      this.z0 = [z[0], z[1]];
      this.hpMag += (Math.hypot(this.hp[0], this.hp[1]) - this.hpMag) * 0.2;
      // alpha-beta-gamma: alpha from 0.5 (smooth) to 0.9 (follow) with acceleration; beta and gamma from the standard relations
      const acc = Math.hypot(this.a[0], this.a[1]),
        alpha = 0.5 + 0.4 * Math.min(1, acc / 25),
        beta = 2 * (2 - alpha) - 4 * Math.sqrt(1 - alpha),
        gamma = (beta * beta) / (2 * alpha);
      for (let i = 0; i < 2; i++) {
        const pp = this.p[i] + this.v[i] * dt + 0.5 * this.a[i] * dt * dt,
          vp = this.v[i] + this.a[i] * dt,
          r = z[i] - pp;
        this.p[i] = pp + alpha * r;
        this.v[i] = vp + (beta * r) / dt;
        this.a[i] = this.a[i] * 0.9 + (2 * gamma * r) / (dt * dt);
      }
      // the velocity averaged over about 0.15 s: a tremor's back-and-forth cancels out, a real move doesn't, so a shaky but
      // still hand never counts as fast
      const kv = 1 - Math.exp(-dt / 0.08); // speed averaged over 80 ms (was 150): the lead starts sooner
      for (let i = 0; i < 2; i++) this.vl[i] += (this.v[i] - this.vl[i]) * kv;
      this.speed = Math.hypot(this.vl[0], this.vl[1]); // in camera pictures per second
      const s = Math.max(0, Math.min(1, (this.speed - 0.15) / 0.35)); // the lead fades in from ordinary reaching speeds (was from 0.6)
      this.fast = s * s * (3 - 2 * s);
      const braking = this.vl[0] * this.a[0] + this.vl[1] * this.a[1] < 0,
        lead = braking ? 0 : 0.06 * this.fast;
      // while nearly still, strong high-pass energy (jitter) asks for more smoothing: 1 = none needed, down to 0.4
      const calm = this.speed < 0.3 ? Math.max(0.4, Math.min(1, 1 - (this.hpMag - 0.002) / 0.008)) : 1;
      return { lead: [this.p[0] + this.vl[0] * lead, this.p[1] + this.vl[1] * lead], fast: this.fast, calm };
    }
  }

  // ---------- the rear camera ----------
  // vid: the page's <video>; plainKey: the name under which "leave this phone on the ordinary camera" is remembered;
  // info: an object that is given .cam (the camera's name), .camFps (pictures a second it settled on), .camLens (the lens
  // asked for) and .camWide (whether the widest camera was found and used)
  // lens: a function giving the player's choice of lens: 'auto' (the widest, unless it has failed twice on this phone),
  // 'wide' (always try the widest, the fisheye view) or 'regular' (the ordinary rear camera, not zoomed out)
  VRE.LENSES = ['auto', 'wide', 'regular'];
  // the choice of lens on a setup page: radio buttons named "camLens" with those three values, kept for every game
  VRE.lensChoice = function () {
    const radios = [...document.querySelectorAll('input[name=camLens]')], saved = store.get('vrCamLens', 'auto');
    radios.forEach((r) => { r.checked = r.value === (VRE.LENSES.includes(saved) ? saved : 'auto'); r.onchange = () => store.set('vrCamLens', r.value); });
    return () => { const r = radios.find((x) => x.checked); return r && VRE.LENSES.includes(r.value) ? r.value : 'auto'; };
  };
  VRE.camera = function ({ vid, plainKey, info, lens }) {
    // One rear camera is opened: the widest one when the fisheye lens is chosen (or Auto has not seen it fail). The phone lists its rear cameras by name once the
    // camera is allowed. A separate ultra-wide (0.5x) camera is taken first; failing that, a combined camera ("Triple",
    // "Dual Wide") that can zoom out to the ultra-wide lens; failing that, the ordinary one. Whichever opens is then zoomed
    // out as far as it goes, and a candidate is kept only if it really is a rear camera.
    const camSize = { width: { ideal: 1280 }, height: { ideal: 720 } };
    // The camera is asked for 60 pictures a second where it can give them: the hand is then seen twice as often, so the
    // blade or crosshair is fresher and a fast hand moves less between sightings. It is a wish, not a demand, so a camera
    // that only does 30 still opens; and if a phone refuses the request outright, it is asked again without it.
    const openCam = (how) =>
      navigator.mediaDevices.getUserMedia({ audio: false, video: Object.assign({}, how, camSize, { frameRate: { ideal: 60 } }) })
        .catch(() => navigator.mediaDevices.getUserMedia({ audio: false, video: Object.assign({}, how, camSize) }));
    const stopCam = (st) => st.getTracks().forEach((t) => t.stop());
    async function zoomOut(track) {
      try {
        const z = track.getCapabilities && track.getCapabilities().zoom;
        if (z && z.min != null && track.getSettings().zoom > z.min) await track.applyConstraints({ advanced: [{ zoom: z.min }] });
      } catch (e) {}
    }
    async function startCamera() {
      // inside the home screen the camera is already open there, and is handed over as it is: nothing is asked for
      // again, and the picture does not stop and start
      const host = VRE.host;
      if (host && host.stream && host.stream.active) {
        // (a game that took the home's own video element as its picture has nothing to set up: it is already playing)
        if (vid !== host.video) {
          vid.srcObject = (host.video && host.video.srcObject) || host.stream;
          const pl = vid.play();
          if (pl && pl.catch) pl.catch(() => {});
        }
        Object.assign(info, host.info || {});
        for (let i = 0; i < 60 && vid.readyState < 2; i++) await new Promise((r) => setTimeout(r, 50));
        return host.stream;
      }
      let st = await openCam({ facingMode: { ideal: 'environment' } });
      let track = st.getVideoTracks()[0], switched = false;
      // The widest camera is tried unless it has failed to give a picture twice running on this phone. One failure is
      // not held against it (a phone can be slow to start a camera once), and a success wipes the slate.
      const fails = +store.get(plainKey, 0) || 0; // an earlier version saved true here after one failure; that counts as one
      const want = lens ? lens() : 'auto', tryWide = want === 'wide' || (want === 'auto' && fails < 2);
      info.camLens = want;
      info.camWide = want === 'regular' ? 'not asked for' : tryWide ? 'tried' : 'given up after two failures';
      if (want === 'regular' && /ultra/i.test(track.label || '')) {
        // the phone handed over its fisheye camera by itself: look for an ordinary rear one instead
        try {
          const plain = (await navigator.mediaDevices.enumerateDevices()).find((d) => d.kind === 'videoinput' && d.deviceId && /back|rear|environment/i.test(d.label) && !/ultra|front|selfie|tele/i.test(d.label));
          if (plain) { stopCam(st); st = await openCam({ deviceId: { exact: plain.deviceId } }); track = st.getVideoTracks()[0]; }
        } catch (e) {}
      }
      if (tryWide) try {
        const front = /front|selfie|facetime|user/i, cur = track.getSettings ? track.getSettings().deviceId : null;
        const cams = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'videoinput' && d.deviceId && !front.test(d.label));
        const rank = (d) => (/ultra/i.test(d.label) ? 0 : /triple/i.test(d.label) ? 1 : /dual.*wide|wide.*dual/i.test(d.label) ? 2 : 9);
        const wider = cams.filter((d) => rank(d) < 9 && rank(d) < rank({ label: track.label || '' })).sort((x, y) => rank(x) - rank(y));
        for (const d of wider) {
          if (d.deviceId === cur) break;
          stopCam(st);
          let got = null;
          try { got = await openCam({ deviceId: { exact: d.deviceId } }); } catch (e) {}
          const facing = got && got.getVideoTracks()[0].getSettings ? got.getVideoTracks()[0].getSettings().facingMode : null;
          if (got && facing !== 'user') { st = got; track = st.getVideoTracks()[0]; switched = true; break; }
          if (got) stopCam(got);
          st = await openCam({ facingMode: { ideal: 'environment' } });
          track = st.getVideoTracks()[0];
        }
      } catch (e) {}
      if (track.readyState === 'ended') { st = await openCam({ facingMode: { ideal: 'environment' } }); track = st.getVideoTracks()[0]; }
      if (want !== 'regular') await zoomOut(track); // the ordinary lens is left at its own view
      // The video is started without waiting on it: a camera that opens but never gives a picture would otherwise hold
      // the game at the setup page for good. A wider camera that gives no picture within four seconds is given up for
      // this time: the ordinary camera is opened in its place, and the failure is counted.
      const pictures = async (ms) => { const t0 = performance.now(); while (performance.now() - t0 < ms) { if (vid.readyState >= 2 && vid.videoWidth > 0) return true; await new Promise((r) => setTimeout(r, 100)); } return false; };
      const show = () => { vid.srcObject = st; const pl = vid.play(); if (pl && pl.catch) pl.catch(() => {}); };
      show();
      if (switched && !(await pictures(4000))) {
        store.set(plainKey, fails + 1);
        info.camWide = 'gave no picture';
        switched = false;
        stopCam(st);
        st = await openCam({ facingMode: { ideal: 'environment' } });
        track = st.getVideoTracks()[0];
        show();
      }
      if (!(await pictures(3000))) { stopCam(st); throw new Error('The camera gave no picture'); }
      if (switched) { store.set(plainKey, 0); info.camWide = 'in use'; }
      info.cam = track.label || '';
      info.camFps = (track.getSettings && Math.round(track.getSettings().frameRate || 0)) || 0; // what the camera settled on
      return st;
    }
    return { startCamera, stopCam };
  };

  // ---------- the lens fitting, for a page with several drawing surfaces ----------
  // The same fitting as VRE.lens, in the form the Planetary Atlas needs and from where it was first written (its own
  // text, moved here in 1.9.0 so the atlas and the games share one): any number of drawing surfaces (the atlas has
  // one for a globe and one for the map), each with its own off-screen pictures; the scene, the camera and the
  // distance between the eyes given afresh at every picture (the atlas sets the eyes by how far away the world is);
  // and sharpness stepped down when pictures run late, by the size of the off-screen picture rather than the screen's
  // pixel ratio. Smooth comes before sharp: over 20 ms between pictures for a second, each eye is drawn a step less
  // sharp (down to 55% across); quick for five seconds, a step sharper again, but not within twelve seconds of a step down.
  //   const kit = VRE.lensKit({ size: () => 100, onPace: (ms) => {} });   size: the picture size in percent (the vrLens setting)
  //   kit.render(renderer, scene, camera, halfEyeDistance)                 one picture, both eyes, through the lens
  //   kit.all()                                                            each surface's state: { q, ema, ew, eh, ... }
  VRE.lensKit = function (opts) {
    const o = opts || {}, sizeOf = () => +(o.size ? o.size() : 100) || 100;
    const VIEWER = { lensSep: 63.9, toScreen: 39.3, baseline: 35, k1: 0.33582564, k2: 0.55348791, maxDeg: 45 }, PT_PER_MM = 460 / 3 / 25.4, BEZEL_MM = 2.8;
    const lensM = new THREE.Matrix4(), lensCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1), lensOf = new Map(), sz = new THREE.Vector2(), LENS_Q = o.steps || [1, 0.85, 0.7, 0.55];
    const lensStretch = (x) => x * (1 + VIEWER.k1 * x * x + VIEWER.k2 * x * x * x * x);
    function lensFor(r) {
      let L = lensOf.get(r);
      if (L) return L;
      const mat = new THREE.ShaderMaterial({
        depthTest: false, depthWrite: false,
        uniforms: { map: { value: null }, size: { value: new THREE.Vector2() }, cL: { value: new THREE.Vector2() }, cR: { value: new THREE.Vector2() }, fL: { value: new THREE.Vector4() }, fR: { value: new THREE.Vector4() }, k: { value: new THREE.Vector2(VIEWER.k1, VIEWER.k2) }, rmax: { value: 1 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: [
          'precision highp float;',
          'uniform sampler2D map; uniform vec2 size, cL, cR, k; uniform vec4 fL, fR; uniform float rmax; varying vec2 vUv;',
          'void main() {',
          '  bool right = vUv.x > 0.5;',
          '  vec2 c = right ? cR : cL; vec4 f = right ? fR : fL;',
          '  vec2 p = (vUv - c) * size;',                       // this spot on the screen, from the lens centre, in screen-to-lens distances
          '  float r2 = dot(p, p);',
          '  vec2 v = p * (1.0 + k.x * r2 + k.y * r2 * r2);',   // where the lens makes that spot appear: the direction to show there
          '  vec2 t = vec2((v.x + f.x) / (f.x + f.y), (v.y + f.z) / (f.z + f.w));',
          '  float shade = 1.0 - smoothstep(rmax * 0.87, rmax, length(v));',
          '  if (t.x < 0.0 || t.x > 1.0 || t.y < 0.0 || t.y > 1.0) gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0);',
          '  else gl_FragColor = vec4(texture2D(map, vec2((t.x + (right ? 1.0 : 0.0)) * 0.5, t.y)).rgb * shade, 1.0);',
          '}',
        ].join('\n'),
      });
      const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
      quad.frustumCulled = false;
      const sc = new THREE.Scene();
      sc.add(quad);
      L = { q: 1, ema: 16.7, last: 0, slowAt: 0, fastAt: 0, holdTo: 0, mat, sc, rt: null, key: '', eyeL: new THREE.PerspectiveCamera(), eyeR: new THREE.PerspectiveCamera(), ew: 0, eh: 0, ext: null };
      L.eyeL.matrixAutoUpdate = L.eyeR.matrixAutoUpdate = false;
      lensOf.set(r, L);
      return L;
    }
    // for this screen: how far each eye sees each way through its lens, and where the lens centres fall
    function lensFit(r, L, w, h) {
      const pr = r.getPixelRatio(), size = sizeOf(), key = [w, h, pr, size, L.q].join();
      if (key === L.key) return;
      L.key = key;
      const mm = PT_PER_MM * (size / 100), wmm = w / mm, hmm = h / mm, d = VIEWER.toScreen, cap = Math.tan(VIEWER.maxDeg * D),
        see = (dist) => Math.min(cap, lensStretch(Math.max(0, dist) / d)),
        below = Math.min(hmm * 0.7, Math.max(hmm * 0.3, VIEWER.baseline - BEZEL_MM)), // the lens centre above the picture's lower edge
        outer = see((wmm - VIEWER.lensSep) / 2), inner = see(VIEWER.lensSep / 2), down = see(below), up = see(hmm - below), u = L.mat.uniforms;
      u.size.value.set(wmm / d, hmm / d);
      u.cL.value.set(0.5 - VIEWER.lensSep / 2 / wmm, below / hmm);
      u.cR.value.set(0.5 + VIEWER.lensSep / 2 / wmm, below / hmm);
      u.fL.value.set(outer, inner, down, up);
      u.fR.value.set(inner, outer, down, up);
      u.rmax.value = cap;
      L.ext = { outer, inner, up, down };
      // the off-screen picture: as sharp at its middle as the screen is there, held to a size a phone draws comfortably
      const perTan = d * mm * pr, k = Math.min(1, 1500 / ((outer + inner) * perTan), 1500 / ((up + down) * perTan));
      L.ew = Math.max(64, Math.round((outer + inner) * perTan * k * L.q));
      L.eh = Math.max(64, Math.round((up + down) * perTan * k * L.q));
      if (L.rt) L.rt.dispose();
      L.rt = new THREE.WebGLRenderTarget(L.ew * 2, L.eh, { minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: true });
      u.map.value = L.rt.texture;
    }
    function lensPace(L) {
      const now = performance.now(), dt = now - L.last;
      L.last = now;
      if (!(dt > 0 && dt < 250)) return void (L.slowAt = L.fastAt = 0); // the first picture, or the view was away
      L.ema += (dt - L.ema) * 0.1;
      if (o.onPace) o.onPace(L.ema, L);
      const i = LENS_Q.indexOf(L.q);
      if (L.ema > 20) {
        L.fastAt = 0;
        if (!L.slowAt) L.slowAt = now;
        else if (now - L.slowAt > 1000 && i < LENS_Q.length - 1) { L.q = LENS_Q[i + 1]; L.slowAt = 0; L.holdTo = now + 12000; } // not straight back up: a view that only just fits would flip between the two
      } else if (L.ema < 17.5) {
        L.slowAt = 0;
        if (!L.fastAt) L.fastAt = now;
        else if (now - L.fastAt > 5000 && now > L.holdTo && i > 0) { L.q = LENS_Q[i - 1]; L.fastAt = 0; }
      } else L.slowAt = L.fastAt = 0;
    }
    function render(r, sc, cam, half) {
      const L = lensFor(r);
      r.getSize(sz);
      lensPace(L);
      lensFit(r, L, sz.x, sz.y);
      const e = L.ext, n = cam.near, f = cam.far;
      [[L.eyeL, -half, 0, -e.outer, e.inner], [L.eyeR, half, L.ew, -e.inner, e.outer]].forEach(([c, dx, x, lft, rgt]) => {
        c.near = n;
        c.far = f; // (a drawing surface may work its depth out from the camera's far distance)
        c.projectionMatrix.makePerspective(lft * n, rgt * n, e.up * n, -e.down * n, n, f);
        c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
        c.matrix.copy(cam.matrixWorld).multiply(lensM.makeTranslation(dx, 0, 0));
        c.matrixWorld.copy(c.matrix);
        c.matrixWorldInverse.copy(c.matrixWorld).invert();
        L.rt.viewport.set(x, 0, L.ew, L.eh);
        L.rt.scissor.set(x, 0, L.ew, L.eh);
        L.rt.scissorTest = true;
        r.setRenderTarget(L.rt);
        r.clear();
        r.render(sc, c);
      });
      r.setRenderTarget(null);
      r.setScissorTest(false);
      r.setViewport(0, 0, sz.x, sz.y);
      r.render(L.sc, lensCam);
    }
    return { render, of: lensFor, all: () => [...lensOf.values()], steps: LENS_Q };
  };

  // ---------- the atlas's hand rig: its camera, its finder, and keeping them going ----------
  // Moved here from the Planetary Atlas as it stood (1.10.0), the second stage of the atlas onto this engine; the
  // atlas keeps its own way of doing these, which is not the games' (VRE.camera chooses among lenses, VRE.hands looks
  // at part of the picture; the atlas opens the rear camera plainly and looks at the whole picture for two hands).
  //   openCamera()            the rear camera at 1280 by 720, 60 pictures a second where it can; gives { stream, vid }
  //   finder(MP, hands)       the hand finder on the graphics chip, for so many hands
  //   keeper({ hand, makeFinder, stop, start })   gives keep(t), to call every picture: a paused video is started
  //       again; a camera that has ended, or a picture that has not changed for four seconds, gets the hands
  //       restarted (stop, then start), at most once every five seconds; a finder that keeps failing while the camera
  //       is fine is made afresh with the camera left open. `hand` is the page's own record: state, stream, vid, lm,
  //       errs, lent, test, and what this keeps on it (wdT, wdAt, remakeAt, remakes, making, retryAt, restarts).
  VRE.handRig = {
    async openCamera() {
      // 60 pictures a second where the camera can give them (a wish, so a 30-a-second camera still opens): the hand is seen twice as often
      const strm = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 60 } } });
      const v = document.createElement('video');
      v.playsInline = true;
      v.muted = true;
      v.setAttribute('playsinline', '');
      v.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none';
      document.body.appendChild(v);
      v.srcObject = strm;
      const pl = v.play(); // not waited on: a camera that never gives a picture must not hold anything up
      if (pl && pl.catch) pl.catch(() => {});
      return { stream: strm, vid: v };
    },
    // the library and its model are fetched once and kept by the browser
    async finder(MP, hands) {
      const { FilesetResolver, HandLandmarker } = await import(MP + '/vision_bundle.mjs');
      const fs = await FilesetResolver.forVisionTasks(MP + '/wasm');
      return HandLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task', delegate: 'GPU' },
        runningMode: 'VIDEO', numHands: hands || 1, minHandDetectionConfidence: 0.5, minTrackingConfidence: 0.5,
      });
    },
    keeper({ hand, makeFinder, stop, start }) {
      return function keep(t) {
        if (hand.test || hand.lent) return; // (a lent camera is watched over by the home screen)
        const v = hand.vid,
          tr = hand.stream && hand.stream.getVideoTracks()[0];
        if (v && v.paused) {
          const pl = v.play();
          if (pl && pl.catch) pl.catch(() => {});
        }
        if (v && v.currentTime !== hand.wdT) {
          hand.wdT = v.currentTime;
          hand.wdAt = t;
        } else if (!hand.wdAt) hand.wdAt = t;
        const dead = !tr || tr.readyState === 'ended',
          stuck = t - hand.wdAt > 4000,
          failing = (hand.errs || 0) > 30;
        if (failing && !dead && !stuck && hand.state === 'on') {
          if (hand.making || t < (hand.remakeAt || 0)) return;
          hand.remakeAt = t + 3000;
          hand.remakes = (hand.remakes || 0) + 1;
          hand.errs = 0;
          const old = hand.lm;
          hand.lm = null; // nothing is looked for until the new one is ready
          try {
            if (old) old.close();
          } catch (e) {}
          hand.making = true;
          makeFinder()
            .catch(() => {
              hand.errs = 31; // could not be made: tried again in three seconds
            })
            .then(() => {
              hand.making = false;
            });
          return;
        }
        if ((dead || stuck) && t > (hand.retryAt || 0)) {
          hand.retryAt = t + 5000;
          hand.restarts = (hand.restarts || 0) + 1;
          hand.errs = 0;
          hand.wdAt = 0;
          stop();
          start();
        }
      };
    },
  };

  // ---------- the hand finder ----------
  // vid: the page's <video>; MP: the address of MediaPipe Tasks Vision
  // count: how many hands to find at once (1, or 2 for the home screen, which lends two-hand finding to the atlas).
  VRE.hands = function ({ vid, MP, count }) {
    const COUNT = count === 2 ? 2 : 1;
    // Inside the home screen its hand finder is lent as well, already loaded and already working on this very camera
    // picture. A second one, made here, cost seconds and memory, and on the phone (28 Nov) it did not see the hand.
    if (VRE.host && VRE.host.hands) return (COUNT === 2 && VRE.host.hands2) || VRE.host.hands; // (a page that asks for two hands is lent the home's two-hand finder: until 1.16.0 it was lent the one-hand one whatever it asked, so a game with a blade for each hand never had both at once inside the home)
    let landmarker = null;
    // The hand finder. It is tried on the phone's graphics chip first, which is quickest. If that cannot be set up, or it
    // is set up but then fails on picture after picture, the same hand finder is made on the ordinary processor instead:
    // slower, but it runs everywhere. What went wrong is kept, to be shown on the setup page and saved with the round.
    const HAND_MODEL = 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';
    const handSys = { on: '', err: '', make: null, fails: 0, swapping: false };
    // Hand shapes (1.13.0), for a page that asks: setGestures(true) changes the hand finder for Google's gesture
    // recogniser, which is the same hand finder with a small reader of hand shapes after it. The hand's points come
    // out exactly as before, from one look, so everything that used them goes on working; and with them comes a name
    // for each hand's shape: Open_Palm, Closed_Fist, Pointing_Up, Thumb_Up, Thumb_Down, Victory, ILoveYou, or None.
    // gestures.all[i] is the shape of the i-th hand of the last look. setGestures(false) puts the plain finder back.
    // Nothing changes for a page that never asks.
    const GEST_MODEL = 'https://storage.googleapis.com/mediapipe-models/gesture_recognizer/gesture_recognizer/float16/1/gesture_recognizer.task';
    const G = { on: false, all: [], err: '', busy: false };
    let modRef = null, fsRef = null, plainMake = null;
    async function setGestures(on) {
      on = !!on;
      if (G.busy) { G.want = on; return G.on; } // (asked again while the last asking is still being made: remembered, and done when that one is; until 1.16.2 it was dropped, and the switch and the finder could disagree)
      if (on === G.on) return G.on;
      if (!modRef || !plainMake || !landmarker) { G.err = 'the hand finder is not loaded yet'; return G.on; }
      G.busy = true; G.err = '';
      try {
        const gestMake = async (delegate) => {
          const r = await modRef.GestureRecognizer.createFromOptions(fsRef, { baseOptions: { modelAssetPath: GEST_MODEL, delegate }, runningMode: 'VIDEO', numHands: COUNT, minHandDetectionConfidence: 0.5, minTrackingConfidence: 0.5 });
          r.detectForVideo = (src, ts) => { const res = r.recognizeForVideo(src, ts), gs = (res && res.gestures) || []; G.all = gs.map((g) => (g && g[0] ? { name: g[0].categoryName || '', score: g[0].score || 0 } : { name: '', score: 0 })); return res; };
          return r;
        };
        const make = on ? gestMake : plainMake; let next;
        try { next = await make(handSys.on || 'GPU'); } catch (e) { if (handSys.on === 'CPU') throw e; next = await make('CPU'); }
        const old = landmarker; landmarker = next; handSys.make = make; handSys.fails = 0; // (make: so a change to the processor, if the graphics chip fails, keeps the kind in use)
        try { old.close(); } catch (e) {}
        G.on = on; if (!on) G.all = [];
      } catch (e) { G.err = errText(e); }
      G.busy = false;
      if (G.want != null) { const w = G.want; G.want = null; if (w !== G.on) return setGestures(w); }
      return G.on;
    }
    const errText = (e) => String((e && (e.message || e.name)) || e || 'unknown').slice(0, 120);
    async function loadHands() {
      handSys.err = '';
      let mod;
      try { mod = await import(MP + '/vision_bundle.mjs'); }
      catch (e) { await new Promise((r) => setTimeout(r, 600)); mod = await import(MP + '/vision_bundle.mjs?again=1'); } // one more try at fetching it
      const fs = await mod.FilesetResolver.forVisionTasks(MP + '/wasm');
      modRef = mod; fsRef = fs;
      handSys.make = plainMake = (delegate) => mod.HandLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: HAND_MODEL, delegate },
        runningMode: 'VIDEO', numHands: COUNT, minHandDetectionConfidence: 0.5, minTrackingConfidence: 0.5,
      });
      try { landmarker = await handSys.make('GPU'); handSys.on = 'GPU'; }
      catch (e) { handSys.err = 'graphics chip: ' + errText(e); landmarker = await handSys.make('CPU'); handSys.on = 'CPU'; }
      handSys.fails = 0;
    }
    // Looking for the hand in part of the picture. Through the widest camera a hand at arm's length is only about a
    // tenth of the picture's width, and the hand finder, which first shrinks the picture to a small square, cannot make
    // out a hand that small. So it is given a part of the picture half as wide and half as tall, in which the hand looks
    // twice the size. That part follows the hand. While no hand is found, the part steps round the picture (the middle
    // first, then below, the sides and above, then the whole picture for a hand held close), three looks at each place.
    const ROI_GRID = VRE.subdivide(1).map((c) => [c.cx, c.cy]); // the places to look, from one rule (see VRE.subdivide)
    const roi = { s: 0.5, cx: 0.5, cy: 0.5, sUsed: 1, lUsed: 0, tUsed: 0, lost: 0, k: 0, found: 0, moves: 0, cv: document.createElement('canvas') };
    roi.x = roi.cv.getContext('2d');
    function roiSource() {
      const vw = vid.videoWidth, vh = vid.videoHeight;
      if (roi.s >= 1 || !vw || !vh) { roi.sUsed = 1; roi.lUsed = roi.tUsed = 0; return vid; }
      // Looking for two hands (roi.two): the part follows one hand, and the other may be anywhere. So every eighth look
      // is at the whole picture, where a second hand can be noticed if it is large enough to find there.
      roi.n = (roi.n || 0) + 1;
      if (roi.two && roi.n % 8 === 0) { roi.sUsed = 1; roi.lUsed = roi.tUsed = 0; return vid; }
      const s = roi.s, l = Math.max(0, Math.min(1 - s, roi.cx - s / 2)), t = Math.max(0, Math.min(1 - s, roi.cy - s / 2)), w = 640, h = Math.max(2, Math.round((640 * vh) / vw));
      if (roi.cv.width !== w || roi.cv.height !== h) { roi.cv.width = w; roi.cv.height = h; }
      roi.x.drawImage(vid, l * vw, t * vh, s * vw, s * vh, 0, 0, w, h);
      roi.sUsed = s; roi.lUsed = l; roi.tUsed = t;
      return roi.cv;
    }
    // after a look: put the hand's points back into whole-picture terms, and decide where to look next
    // lm: the hand being followed. all: every hand found in this look (when two are wanted); the others' points are put
    // back into whole-picture terms too, and with two hands in sight the part is set to hold them both.
    function roiAfter(lm, all) {
      const others = (all || []).filter((h) => h && h !== lm);
      if (others.length) { const s = roi.sUsed, l = roi.lUsed, t = roi.tUsed; for (const h of others) for (const q of h) { q.x = l + q.x * s; q.y = t + q.y * s; } }
      roi.count = lm ? 1 + others.length : 0;
      if (lm) {
        let x0 = 1, x1 = 0, y0 = 1, y1 = 0;
        for (const q of lm) { if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y; }
        const s = roi.sUsed, l = roi.lUsed, t = roi.tUsed, size = Math.max(x1 - x0, y1 - y0);
        for (const q of lm) { q.x = l + q.x * s; q.y = t + q.y * s; }
        if (others.length) { // two hands: the part is the box round both, with room to spare, and never under half the picture
          let a0 = 1, a1 = 0, b0 = 1, b1 = 0;
          for (const h of [lm].concat(others)) for (const q of h) { if (q.x < a0) a0 = q.x; if (q.x > a1) a1 = q.x; if (q.y < b0) b0 = q.y; if (q.y > b1) b1 = q.y; }
          roi.lost = 0; roi.found++;
          roi.s = Math.max(0.5, Math.min(1, Math.max(a1 - a0, b1 - b0) * 1.4)); roi.cx = (a0 + a1) / 2; roi.cy = (b0 + b1) / 2;
          return;
        }
        const mx = l + ((x0 + x1) / 2) * s, my = t + ((y0 + y1) / 2) * s;
        roi.lost = 0; roi.found++;
        if (s < 1 && size > 0.7) roi.s = 1;                                                        // held close: the whole picture
        else if (s >= 1 && size < 0.22) { roi.s = 0.5; roi.cx = mx; roi.cy = my; roi.moves++; }    // small: look closer, round the hand
        else if (s < 1 && (x0 < 0.12 || x1 > 0.88 || y0 < 0.12 || y1 > 0.88)) { roi.cx = mx; roi.cy = my; roi.moves++; } // nearing the edge of the part: move the part
      } else if (++roi.lost >= 3) {
        roi.lost = 0; roi.k = (roi.k + 1) % (ROI_GRID.length + 1);
        if (roi.k === ROI_GRID.length) roi.s = 1; else { roi.s = 0.5; roi.cx = ROI_GRID[roi.k][0]; roi.cy = ROI_GRID[roi.k][1]; }
      }
    }
    // ---- two hands, wherever they are (1.20.0) ----
    // The part of the picture that is looked at follows one hand, so a second hand was only ever found when it was
    // beside the first: held apart, it was never looked at (the owner: "the two hands isn't working"). lookApart keeps
    // a place for each hand. With both known and near each other, one part holds them both, as before. With both
    // known and apart, the looks take turns: one at this hand's part, the next at the other's, each hand seen at half
    // the rate and each as large in its part as a hand alone. With one known, every fifth look is spent searching
    // the rest of the picture for the other, a place at a time. With none, the places are stepped through.
    //   const r = hands.lookApart(time, now, rightFirst)   in place of lm.detectForVideo + roiAfter. time: the stamp
    //   given to the hand finder (never repeated). rightFirst: with both known, the one further right is the main hand.
    //   r.main      the main hand's 21 points, in whole-picture terms, or null
    //   r.fresh     the main hand was seen in this very look (when false, r.main is where it was last seen: a look
    //               spent on the other hand, or searching, says nothing new about the main one)
    //   r.all, r.worlds, r.handed   the main hand and then the other, each as last seen within 0.4 s
    //   r.otherFresh, r.mode ('both' | 'main' | 'other' | 'search' | 'sweep')
    // Asked for by the caller: a page that does not call it has the hand finder exactly as it was.
    const ap = { main: null, other: null, n: 0, cell: 0, sweep: 0, looks: 0, searches: 0, turns: 0, founds: 0, crop: { l: 0, t: 0, s: 1 }, cv: null, out: { main: null, fresh: false, otherFresh: false, all: [], worlds: [], handed: [], mode: '' } };
    const AP_LIVE = 400, AP_S = 0.5;
    const apCrop = (cx, cy, s) => {
      const vw = vid.videoWidth, vh = vid.videoHeight; s = Math.max(0.3, Math.min(1, s));
      if (s >= 1 || !vw || !vh) { ap.crop.l = ap.crop.t = 0; ap.crop.s = 1; return vid; }
      const l = Math.max(0, Math.min(1 - s, cx - s / 2)), t = Math.max(0, Math.min(1 - s, cy - s / 2)), w = 640, h = Math.max(2, Math.round((640 * vh) / vw));
      if (!ap.cv) { ap.cv = document.createElement('canvas'); ap.x = ap.cv.getContext('2d'); }
      if (ap.cv.width !== w || ap.cv.height !== h) { ap.cv.width = w; ap.cv.height = h; }
      ap.x.drawImage(vid, l * vw, t * vh, s * vw, s * vh, 0, 0, w, h);
      ap.crop.l = l; ap.crop.t = t; ap.crop.s = s; return ap.cv;
    };
    const apBox = (pts) => { let x0 = 1, x1 = 0, y0 = 1, y1 = 0; for (const q of pts) { if (q.x < x0) x0 = q.x; if (q.x > x1) x1 = q.x; if (q.y < y0) y0 = q.y; if (q.y > y1) y1 = q.y; } return { x0, x1, y0, y1, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, size: Math.max(x1 - x0, y1 - y0) }; };
    const apSet = (slot, pts, world, handed, now) => { const b = apBox(pts); return Object.assign(slot || {}, { pts, world, handed, cx: b.cx, cy: b.cy, size: b.size, x0: b.x0, x1: b.x1, y0: b.y0, y1: b.y1, t: now }); };
    const apOne = (h) => apCrop(h.cx, h.cy, h.size > 0.35 ? 1 : Math.max(AP_S, h.size * 2.2)); /* (a hand held close fills more than the half-size part: then the whole picture) */
    function lookApart(time, now, rightFirst) {
      if (ap.main && now - ap.main.t >= AP_LIVE) ap.main = null;
      if (ap.other && now - ap.other.t >= AP_LIVE) ap.other = null;
      if (!ap.main && ap.other) { ap.main = ap.other; ap.other = null; }
      if (rightFirst && ap.main && ap.other && ap.other.cx > ap.main.cx + 0.03) { const x = ap.main; ap.main = ap.other; ap.other = x; }
      const M = ap.main, O = ap.other; ap.n++; ap.looks++;
      let mode, src;
      if (M && O) {
        const w = Math.max(Math.max(M.x1, O.x1) - Math.min(M.x0, O.x0), Math.max(M.y1, O.y1) - Math.min(M.y0, O.y0)) * 1.35;
        if (w <= 0.7) { mode = 'both'; src = apCrop((Math.min(M.x0, O.x0) + Math.max(M.x1, O.x1)) / 2, (Math.min(M.y0, O.y0) + Math.max(M.y1, O.y1)) / 2, Math.max(AP_S, w)); }
        else if (ap.n % 2) { mode = 'main'; src = apOne(M); } else { mode = 'other'; src = apOne(O); ap.turns++; }
      } else if (M) {
        if (ap.n % 5 === 0) { // a look spent searching: the next place that is not where the main hand is
          let c = null; for (let k = 0; k < ROI_GRID.length && !c; k++) { ap.cell = (ap.cell + 1) % ROI_GRID.length; const g = ROI_GRID[ap.cell]; if (Math.hypot(g[0] - M.cx, g[1] - M.cy) > 0.22) c = g; }
          if (c) { mode = 'search'; src = apCrop(c[0], c[1], AP_S); ap.searches++; }
        }
        if (!mode) { mode = 'main'; src = apOne(M); }
      } else { mode = 'sweep'; ap.sweep = (ap.sweep + 1) % ((ROI_GRID.length + 1) * 2); const k = ap.sweep >> 1; src = k === ROI_GRID.length ? apCrop(0.5, 0.5, 1) : apCrop(ROI_GRID[k][0], ROI_GRID[k][1], AP_S); } /* (two looks at each place, the whole picture last, for a hand held close) */
      const res = landmarker.detectForVideo(src, time), found = (res && res.landmarks) || [], worlds = (res && res.worldLandmarks) || [], handed = (res && (res.handednesses || res.handedness)) || [];
      const c = ap.crop; let mFresh = false, oFresh = false;
      const seen = found.map((pts, i) => { for (const q of pts) { q.x = c.l + q.x * c.s; q.y = c.t + q.y * c.s; } const b = apBox(pts); return { pts, i, cx: b.cx, cy: b.cy, used: false }; });
      const nearest = (slot) => { let best = null, bd = 0.3; for (const f of seen) { if (f.used) continue; const d = Math.hypot(f.cx - slot.cx, f.cy - slot.cy); if (d < bd) { bd = d; best = f; } } return best; };
      if (ap.main) { const f = nearest(ap.main); if (f) { f.used = true; apSet(ap.main, f.pts, worlds[f.i], handed[f.i], now); mFresh = true; } }
      if (ap.other) { const f = nearest(ap.other); if (f) { f.used = true; apSet(ap.other, f.pts, worlds[f.i], handed[f.i], now); oFresh = true; } }
      for (const f of seen) { if (f.used) continue; /* (a hand that is neither: a first hand, or a second one found, unless it is the main hand seen twice) */
        if (!ap.main) { ap.main = apSet(null, f.pts, worlds[f.i], handed[f.i], now); mFresh = true; f.used = true; }
        else if (!ap.other && Math.hypot(f.cx - ap.main.cx, f.cy - ap.main.cy) > 0.1) { ap.other = apSet(null, f.pts, worlds[f.i], handed[f.i], now); oFresh = true; f.used = true; ap.founds++; } }
      const out = ap.out; out.mode = mode; out.main = ap.main ? ap.main.pts : null; out.fresh = mFresh; out.otherFresh = oFresh; out.looked = mode !== 'other' && mode !== 'search';
      out.all.length = out.worlds.length = out.handed.length = 0;
      [ap.main, ap.other].forEach((h) => { if (h) { out.all.push(h.pts); out.worlds.push(h.world); out.handed.push(h.handed); } });
      roi.count = out.all.length; if (ap.main) { roi.lost = 0; roi.found++; }
      return out;
    }
    // the graphics-chip hand finder has failed on twenty pictures running: change to the processor one
    async function handSwap(e) {
      if (handSys.swapping || handSys.on !== 'GPU' || !handSys.make) return;
      handSys.swapping = true;
      handSys.err = 'graphics chip, while running: ' + errText(e);
      try { const next = await handSys.make('CPU'); try { landmarker.close(); } catch (x) {} landmarker = next; handSys.on = 'CPU'; handSys.fails = 0; }
      catch (x) { handSys.err += '; processor: ' + errText(x); }
      handSys.swapping = false;
    }
    // which of the hands found is the one already being followed: the nearest to where it was last seen (a point in
    // whole-picture terms), so the two do not swap places from one look to the next
    function pick(all, last) {
      if (!all || all.length < 2 || !last) return 0;
      const s = roi.sUsed, l = roi.lUsed, t = roi.tUsed, d = (h) => Math.hypot(l + h[9].x * s - last.x, t + h[9].y * s - last.y);
      return d(all[1]) < d(all[0]) ? 1 : 0;
    }
    return { lookApart: COUNT === 2 ? lookApart : null, apart: ap, handSys, errText, loadHands, handSwap, roi, roiSource, roiAfter, pick, count: COUNT, get lm() { return landmarker; }, gestures: G, setGestures };
  };

  // ---------- a cursor for each hand ----------
  // For an app in which the hands themselves do the pointing (two blades, two brushes), where the home's way (the
  // head aims, a hand gives the order) would be the wrong tool. Each app chooses: this is asked for, never imposed.
  // Give it every hand found in a look; it keeps two cursors, 'L' and 'R', and says which hand is which from one look
  // to the next: by where they were (so the two do not swap when they pass near each other), and, for a hand that
  // appears with no history, by which side of the picture it is on (through a back camera, the left of the picture is
  // your left). A cursor is a place in the picture (u, v from 0 to 1, of the fingertip unless another point is asked
  // for), with its speed, so it can be carried forward between camera pictures.
  //   const hc = VRE.handCursors();                       hands = VRE.hands({ vid, MP, count: 2 })
  //   hc.feed(res.landmarks, now)                         after hands.roiAfter(lm, all), so the points are whole-picture
  //   hc.L, hc.R -> { id, ok, u, v, vu, vv, t, i }           hc.at(hc.L, now, out) -> [u, v] now, carried forward
  VRE.handCursors = function (o) {
    o = o || {};
    const TIP = o.point == null ? 8 : o.point, LIVE = o.live || 350, CARRY = o.carry == null ? 0.05 : o.carry;
    const mk = (id) => ({ id, ok: false, u: 0.5, v: 0.5, vu: 0, vv: 0, t: -1e9 });
    const C = { L: mk('L'), R: mk('R'), looks: 0, both: 0 };
    const put = (c, p, now) => {
      const ds = (now - c.t) / 1000;
      if (c.ok && ds > 0 && ds < 0.2) { c.vu += ((p.u - c.u) / ds - c.vu) * 0.5; c.vv += ((p.v - c.v) / ds - c.vv) * 0.5; } else c.vu = c.vv = 0;
      c.ok = true; c.u = p.u; c.v = p.v; c.t = now; c.fed = now; c.i = p.i; // (i: which of the hands given this one was, for a page that wants the rest of its points)
    };
    const dist = (c, p) => Math.hypot(c.u - p.u, c.v - p.v);
    C.feed = (all, now) => {
      const pts = (all || []).map((h, i) => (h && h[TIP] ? { u: h[TIP].x, v: h[TIP].y, i } : null)).filter(Boolean).slice(0, 2);
      const liveL = now - C.L.t < LIVE, liveR = now - C.R.t < LIVE;
      C.looks++;
      if (pts.length === 2) {
        C.both++;
        let lFirst;
        if (liveL && liveR) lFirst = dist(C.L, pts[0]) + dist(C.R, pts[1]) <= dist(C.L, pts[1]) + dist(C.R, pts[0]); // (both known: whichever pairing moves them least)
        else if (liveL) lFirst = dist(C.L, pts[0]) <= dist(C.L, pts[1]);
        else if (liveR) lFirst = dist(C.R, pts[1]) <= dist(C.R, pts[0]);
        else lFirst = pts[0].u <= pts[1].u;                                                                          // (neither known: by side)
        put(C.L, pts[lFirst ? 0 : 1], now); put(C.R, pts[lFirst ? 1 : 0], now);
      } else if (pts.length === 1) {
        const p = pts[0];
        const c = liveL && liveR ? (dist(C.L, p) <= dist(C.R, p) ? C.L : C.R) : liveL ? C.L : liveR ? C.R : p.u < 0.5 ? C.L : C.R;
        put(c, p, now);
      }
      if (C.L.fed !== now) C.L.ok = false;
      if (C.R.fed !== now) C.R.ok = false;
      return C;
    };
    // where a cursor is now: where it was last seen, carried forward by its speed for at most a twentieth of a second
    C.at = (c, now, out) => {
      const a = Math.min(CARRY, Math.max(0, (now - c.t) / 1000)), cl = (x) => Math.max(0, Math.min(1, x));
      out = out || [0, 0]; out[0] = cl(c.u + c.vu * a); out[1] = cl(c.v + c.vv * a); return out;
    };
    C.reset = () => { [C.L, C.R].forEach((c) => { c.ok = false; c.t = -1e9; c.vu = c.vv = 0; }); };
    return C;
  };

  // ---------- hand tracks: each hand followed, and known as your left or your right ----------
  // (1.18.0; the owner: "an aim bot that constantly locates our hands so that the software can better differentiate
  // between them".) The hand cursors above tell two hands apart by where they were, and a hand with no history by
  // which side of the picture it is on. That goes wrong when a hand reaches across, or comes back into view on the
  // other side: the right hand is then taken for the left for as long as it stays in sight. A track here is followed
  // the same way (each new sighting goes to the track whose expected place it is nearest), and also keeps asking
  // which hand it really is, from three clues weighed together:
  //   the arm's lean   the wrist to one side of the knuckles: a right arm comes in from the right
  //   the label        what the hand finder itself calls the hand, when it is passed in (it names them as in a
  //                    mirror, so through a back camera its "Left" is your right)
  //   the side         which half of the picture the hand is in: the weakest clue, and the only one cursors use
  // A track whose clues say, for half a second without a break, that it is the other hand, is handed over: the two
  // tracks change places (or the one hand moves to the other track), and T.swaps counts it. Between looks a track is
  // carried forward by its speed, so the place asked for is where the hand is now, not where it was last seen.
  //   const ht = VRE.handTracks();                 { mirrored: true } for a front camera; { point: 8 } to follow a fingertip
  //   ht.feed(res.landmarks, now, res.handednesses)   after hands.roiAfter(lm, all); the third is optional
  //   ht.L, ht.R -> { id, ok, u, v, vu, vv, t, i, lean, sure }   as a cursor, with how sure it is of its name (-1 to 1)
  //   ht.at(ht.R, now, out) -> [u, v] now            ht.who(i) -> 'L' | 'R' | '' for hand i of the last look
  //   ht.reset()                                     ht.looks, ht.both, ht.swaps
  // Grading itself (1.19.0; the owner: "can we have the aim bot grade itself to improve accuracy"). Asked for with
  // { learn: true }; without it nothing here runs and the tracks behave exactly as in 1.18.0. Every look is also a
  // test the tracker can mark for itself, because the next sighting is the answer:
  //   where the hand would be   Before a track takes a new sighting it has already said where it expected the hand
  //                             (carried forward at its full speed, at half, or not at all). The miss of each is
  //                             kept as a running figure and the best of the three is the one used from then on:
  //                             full speed for a hand that sweeps, none for a hand that only trembles.
  //   which hand it is          Each clue is marked against the other two whenever they are plain. A clue that is
  //                             right most of the time keeps its weight; one that is no better than a coin loses
  //                             most of it; and if the hand finder's label is steadily the opposite of the arm and
  //                             the side, its sense is turned round (some cameras and browsers give it mirrored).
  //   ht.grade() -> { score (0 to 100), looks, miss (of the picture's width), carry (1, 0.5 or 0), clues: { lean,
  //                   label, side } each the share of looks it was right, turned (the label's sense was turned) }
  //   ht.learned() -> what it has learnt, to keep; VRE.handTracks({ learn: true, learned }) starts from it
  VRE.handTracks = function (o) {
    o = o || {};
    const PT = o.point == null ? 9 : o.point, LIVE = o.live || 400, CARRY = o.carry == null ? 0.08 : o.carry, GATE = o.gate || 0.28, SWAP_MS = o.swapMs || 500, FLIP = o.mirrored ? -1 : 1;
    const cl = (x, a, b) => Math.max(a, Math.min(b, x));
    const mk = (id) => ({ id, ok: false, u: 0.5, v: 0.5, vu: 0, vv: 0, t: -1e9, i: -1, lean: 0, says: 0, sure: 0, wrong: 0, fed: -1 });
    const T = { L: mk('L'), R: mk('R'), looks: 0, both: 0, swaps: 0 };
    // what it has learnt by marking itself (only with { learn: true }): the three ways of carrying a track forward
    // and the miss of each; each clue's share of looks it was right, and how many were marked; the label's sense
    const LEARN = !!o.learn, BASE = { lean: 0.45, label: 0.35, side: 0.2, thumb: 0.3 }, CARRIES = [1, 0.5, 0];
    // (1.24.0) a fourth clue, only with { thumb: true }: which side of the hand the thumb is on. Seen from the back, a
    // right hand's thumb is on the left and a left hand's on the right: the sign of the turn from the wrist-to-index-
    // knuckle line to the wrist-to-little-finger-knuckle line. Which face of the hand is toward the camera is not known,
    // so, like the finder's label, it is marked against the other clues, turned round if it is steadily the opposite,
    // and loses its say if it is no better than a coin. It reads from one look, where the arm's lean fails (a hand
    // pointed straight ahead) and the label assumes a mirrored picture. Without the option nothing here changes.
    const THUMB = !!o.thumb;
    const G = { miss: [0.02, 0.02, 0.02], best: 0, n: 0, right: { lean: 0.75, label: 0.75, side: 0.75 }, seen: { lean: 0, label: 0, side: 0 }, turn: 1, thumbTurn: 1 };
    if (THUMB) { G.right.thumb = 0.75; G.seen.thumb = 0; }
    if (LEARN && o.learned && typeof o.learned === 'object') { const L = o.learned; if (Array.isArray(L.miss) && L.miss.length === 3 && L.miss.every((x) => x >= 0 && x < 1)) { G.miss = L.miss.slice(); G.best = G.miss.indexOf(Math.min.apply(null, G.miss)); } (THUMB ? ['lean', 'label', 'side', 'thumb'] : ['lean', 'label', 'side']).forEach((k) => { if (L.right && L.right[k] >= 0 && L.right[k] <= 1) G.right[k] = L.right[k]; if (L.seen && L.seen[k] >= 0) G.seen[k] = Math.min(400, L.seen[k]); }); if (L.turn === -1) G.turn = -1; if (THUMB && L.thumbTurn === -1) G.thumbTurn = -1; if (L.n >= 0) G.n = L.n; }
    const weight = (k) => (!LEARN || G.seen[k] < 40 ? BASE[k] : BASE[k] * (0.25 + 0.75 * cl((G.right[k] - 0.5) * 2.5, 0, 1))); /* (not until forty looks have been marked; a clue right three looks in four or less has lost most of its say) */
    const mark = (k, own, rest) => { if (Math.abs(rest) < 0.5 || Math.abs(own) < 0.2) return; G.right[k] += ((own * rest > 0 ? 1 : 0) - G.right[k]) * 0.04; G.seen[k]++; }; /* (marked only when the other clues are plain) */
    // how much a sighting looks like a right hand (1) or a left (-1): the clues there are, weighed
    const clue = (h, u, label) => {
      const side = cl((u - 0.5) / 0.25, -1, 1) * FLIP, lean = h[0] && h[9] ? cl((h[0].x - h[9].x) / 0.08, -1, 1) * FLIP : null;
      const c = label && (label[0] || label), name = c && (c.categoryName || c.label), lab = name === 'Left' || name === 'Right' ? (name === 'Left' ? 1 : -1) * FLIP * cl(c.score == null ? 1 : c.score, 0, 1) : null;
      if (LEARN) {
        if (lean != null && lab != null) mark('side', side, (BASE.lean * lean + BASE.label * lab * G.turn) / (BASE.lean + BASE.label));
        if (lab != null) mark('lean', lean == null ? 0 : lean, (BASE.label * lab * G.turn + BASE.side * side) / (BASE.label + BASE.side));
        if (lab != null && lean != null) { mark('label', lab * G.turn, (BASE.lean * lean + BASE.side * side) / (BASE.lean + BASE.side)); if (G.seen.label >= 40 && G.right.label < 0.3) { G.turn = -G.turn; G.right.label = 1 - G.right.label; G.turned = (G.turned || 0) + 1; } } /* (steadily the opposite of the arm and the side together: its sense is turned round) */
      }
      let thumbSay = null;
      if (THUMB) { /* (the thumb's side: see THUMB above) */
        const ax = h[5] && h[0] ? h[5].x - h[0].x : 0, ay = h[5] && h[0] ? h[5].y - h[0].y : 0, bx = h[17] && h[0] ? h[17].x - h[0].x : 0, by = h[17] && h[0] ? h[17].y - h[0].y : 0, nn = Math.hypot(ax, ay) * Math.hypot(bx, by);
        const th = nn > 1e-9 ? cl(((ax * by - ay * bx) / nn) * 2, -1, 1) * FLIP : null;
        if (th != null && LEARN) { const others = lab != null && lean != null ? (BASE.lean * lean + BASE.label * lab * G.turn + BASE.side * side) / (BASE.lean + BASE.label + BASE.side) : lean != null ? (BASE.lean * lean + BASE.side * side) / (BASE.lean + BASE.side) : 0; mark('thumb', th * G.thumbTurn, others); if (G.seen.thumb >= 40 && G.right.thumb < 0.3) { G.thumbTurn = -G.thumbTurn; G.right.thumb = 1 - G.right.thumb; } }
        if (th != null) thumbSay = th * (LEARN ? G.thumbTurn : 1);
      }
      let sum = weight('side') * side, w = weight('side');
      if (thumbSay != null) { sum += weight('thumb') * thumbSay; w += weight('thumb'); }
      if (lean != null) { sum += weight('lean') * lean; w += weight('lean'); }
      if (lab != null) { sum += weight('label') * lab * (LEARN ? G.turn : 1); w += weight('label'); }
      return sum / w;
    };
    const spot = [0, 0];
    T.at = (c, now, out) => { const a = Math.min(CARRY, Math.max(0, (now - c.t) / 1000)) * (LEARN ? CARRIES[G.best] : 1); out = out || [0, 0]; out[0] = cl(c.u + c.vu * a, 0, 1); out[1] = cl(c.v + c.vv * a, 0, 1); return out; };
    const far = (c, p, now) => { T.at(c, now, spot); return Math.hypot(spot[0] - p.u, spot[1] - p.v); };
    const put = (c, p, now) => {
      const ds = (now - c.t) / 1000, fresh = now - c.t >= LIVE;
      if (LEARN && !fresh && ds > 0.005 && ds < 0.15) { for (let k = 0; k < 3; k++) { const e = Math.hypot(c.u + c.vu * ds * CARRIES[k] - p.u, c.v + c.vv * ds * CARRIES[k] - p.v); G.miss[k] += (e - G.miss[k]) * 0.05; } G.n++; let b = G.best; for (let k = 0; k < 3; k++) if (G.miss[k] < G.miss[b] * 0.92) b = k; G.best = b; } /* (the answer to the last guess: where the hand really was. Another way of carrying takes over only when it is clearly better.) */
      if (!fresh && ds > 0 && ds < 0.2) { c.vu += ((p.u - c.u) / ds - c.vu) * 0.5; c.vv += ((p.v - c.v) / ds - c.vv) * 0.5; } else c.vu = c.vv = 0;
      c.says = fresh ? p.e : c.says + (p.e - c.says) * 0.25; if (fresh) c.wrong = 0;
      c.ok = true; c.u = p.u; c.v = p.v; c.t = now; c.fed = now; c.i = p.i; c.lean = p.lean;
    };
    const swap = () => { const keep = ['ok', 'u', 'v', 'vu', 'vv', 't', 'i', 'lean', 'says', 'fed']; keep.forEach((k) => { const x = T.L[k]; T.L[k] = T.R[k]; T.R[k] = x; }); T.L.wrong = T.R.wrong = 0; T.swaps++; };
    T.feed = (all, now, labels) => {
      const pts = []; (all || []).forEach((h, i) => { if (h && h[PT] && pts.length < 2) pts.push({ u: h[PT].x, v: h[PT].y, i, lean: h[0] && h[9] ? (h[0].x - h[9].x) * FLIP : 0, e: clue(h, h[PT].x, labels && labels[i]) }); });
      const liveL = now - T.L.t < LIVE, liveR = now - T.R.t < LIVE;
      T.looks++;
      if (pts.length === 2) {
        T.both++;
        let lFirst;
        if (liveL && liveR) lFirst = far(T.L, pts[0], now) + far(T.R, pts[1], now) <= far(T.L, pts[1], now) + far(T.R, pts[0], now);
        else if (liveL) lFirst = far(T.L, pts[0], now) <= far(T.L, pts[1], now);
        else if (liveR) lFirst = far(T.R, pts[1], now) <= far(T.R, pts[0], now);
        else lFirst = pts[0].e !== pts[1].e ? pts[0].e < pts[1].e : pts[0].u * FLIP <= pts[1].u * FLIP; /* (neither known: the one that looks more like a left hand is the left) */
        put(T.L, pts[lFirst ? 0 : 1], now); put(T.R, pts[lFirst ? 1 : 0], now);
      } else if (pts.length === 1) {
        const p = pts[0], dL = liveL ? far(T.L, p, now) : 9, dR = liveR ? far(T.R, p, now) : 9, near = dL <= dR ? T.L : T.R;
        put(Math.min(dL, dR) < GATE ? near : p.e > 0 ? T.R : T.L, p, now); /* (near where a track expects its hand: that track's; else a hand with no history, placed by its clues) */
      }
      [T.L, T.R].forEach((c) => { if (c.fed !== now) c.ok = false; });
      // is each track the hand it is named for? A track that has looked like the other hand for half a second is handed over.
      const agree = (c) => (c.id === 'R' ? c.says : -c.says);
      [T.L, T.R].forEach((c) => { c.sure = c.ok ? agree(c) : 0; if (c.ok && agree(c) < -0.3) { if (!c.wrong) c.wrong = now; } else c.wrong = 0; });
      const due = (c) => c.ok && c.wrong && now - c.wrong >= SWAP_MS, other = (c) => (c === T.L ? T.R : T.L);
      const c = due(T.L) ? T.L : due(T.R) ? T.R : null;
      if (c && (!other(c).ok || agree(other(c)) < 0.3)) { swap(); T.L.sure = T.L.ok ? agree(T.L) : 0; T.R.sure = T.R.ok ? agree(T.R) : 0; } /* (not when the other track is plainly its own hand: two right hands cannot be) */
      return T;
    };
    T.who = (i) => (T.L.ok && T.L.i === i ? 'L' : T.R.ok && T.R.i === i ? 'R' : '');
    T.grade = () => { const ks = (THUMB ? ['lean', 'label', 'side', 'thumb'] : ['lean', 'label', 'side']).filter((k) => G.seen[k] >= 10), share = ks.length ? ks.reduce((s, k) => s + Math.max(G.right[k], 0.5), 0) / ks.length : 0.75, miss = G.miss[G.best];
      return Object.assign({ score: Math.round(100 * (0.5 * (1 - Math.min(1, miss / 0.04)) + 0.5 * cl((share - 0.5) * 2, 0, 1))), looks: G.n, miss: +miss.toFixed(4), carry: CARRIES[G.best], clues: Object.assign({ lean: +G.right.lean.toFixed(2), label: +G.right.label.toFixed(2), side: +G.right.side.toFixed(2) }, THUMB ? { thumb: +G.right.thumb.toFixed(2) } : {}), marked: Object.assign({}, G.seen), turned: G.turn < 0, learning: LEARN }, THUMB ? { thumbTurned: G.thumbTurn < 0 } : {}); };
    T.learned = () => Object.assign({ miss: G.miss.map((x) => +x.toFixed(5)), right: Object.assign({}, G.right), seen: Object.assign({}, G.seen), turn: G.turn, n: G.n }, THUMB ? { thumbTurn: G.thumbTurn } : {});
    T.reset = () => { [T.L, T.R].forEach((c) => { c.ok = false; c.t = -1e9; c.vu = c.vv = 0; c.says = 0; c.wrong = 0; c.sure = 0; }); };
    return T;
  };

  // ---------- a hand shape, held ----------
  // A hand passes through many shapes on its way to somewhere, and a hand at rest looks like an open palm. So a shape
  // is an order only when it has been held: the same name, sure enough (0.6 or more), at every look for `ms` (600 by
  // default). It is then given once, and not again until the hand has let go of it (another shape, or none, for 250 ms).
  //   const gh = VRE.gestureHold({ ms: 600, onGesture: (name) => {} });   gh.feed(name, score, now) at each look
  VRE.gestureHold = function (o) {
    o = o || {};
    const MS = o.ms || 600, MIN = o.min || 0.6, FREE = o.free || 250;
    const H = { name: '', since: 0, fired: '', gone: 0, count: 0 };
    H.feed = (name, score, now) => {
      const n = name && name !== 'None' && (score == null || score >= MIN) ? name : '';
      if (H.fired) { // one has been given: wait for the hand to let go of it
        if (n === H.fired) { H.gone = 0; return null; }
        if (!H.gone) H.gone = now;
        if (now - H.gone < FREE) return null;
        H.fired = ''; H.gone = 0; H.name = ''; 
      }
      if (n !== H.name) { H.name = n; H.since = now; return null; }
      if (n && now - H.since >= MS) { H.fired = n; H.count++; if (o.onGesture) o.onGesture(n); return n; }
      return null;
    };
    H.reset = () => { H.name = ''; H.fired = ''; H.gone = 0; };
    return H;
  };

  // ---------- the page's real size ----------
  // What the page measures, not what the browser says. On an iPhone, a page opened from the home screen icon with the
  // phone already on its side can go on reporting an upright window (innerWidth less than innerHeight) while it is
  // laid out sideways (seen 28 Nov 2026: the view came up a quarter-turn round, the two eyes one above the other).
  // So the size is read off an unseen box that fills the page, at most five times a second; (true) reads it now.
  VRE.pageSize = (() => {
    let el = null, at = -1e9, w = 0, h = 0;
    return (fresh) => {
      const now = performance.now();
      if (fresh || now - at > 200 || !w) {
        at = now;
        if (!el && document.body) { el = document.createElement('div'); el.style.cssText = 'position:fixed;left:0;top:0;right:0;bottom:0;visibility:hidden;pointer-events:none;z-index:-1'; document.body.appendChild(el); }
        w = (el && el.clientWidth) || innerWidth; h = (el && el.clientHeight) || innerHeight;
      }
      return [w, h];
    };
  })();

  // ---------- the phone's own turning ----------
  // Which way the phone is turned, as a quaternion, from the motion sensors: the Planetary Atlas's own text (it was the
  // games' before it was VRE.head's, and all three were the same), moved here in 1.11.0 as the third stage of the atlas
  // onto this engine, for a page that does its own thing with the answer (the atlas walks round a world with it; it
  // does not simply point a camera). It also tells a phone lying on its side under rotation lock (an upright page, the
  // phone's right-hand edge pointing up or down): `rot` is then 90 or -90, and onTurn(rot) is called when it changes.
  // The page's shape is measured (VRE.pageSize), not taken from the browser's word, as in VRE.head.
  //   const ori = VRE.orient({ onTurn: (rot) => {}, touch });   touch: is this a phone (default: by its touch screen)
  //   addEventListener('deviceorientation', ori.handle);        then ori.q, ori.rot, ori.motion
  VRE.orient = function (opts) {
    const o = opts || {}, TOUCH = o.touch != null ? !!o.touch : 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    const q = new THREE.Quaternion(), q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), zee = new THREE.Vector3(0, 0, 1), eul = new THREE.Euler(), q0 = new THREE.Quaternion(), va = new THREE.Vector3();
    const api = {
      q, rot: 0, motion: false,
      handle(e) {
        if (!e || e.alpha == null) return;
        api.motion = true;
        eul.set(e.beta * D, e.alpha * D, -e.gamma * D, 'YXZ');
        q.setFromEuler(eul).multiply(q1);
        let a = (screen.orientation && screen.orientation.angle) != null ? screen.orientation.angle : window.orientation || 0;
        const pg = VRE.pageSize();
        if (TOUCH && pg[1] > pg[0]) {
          // rotation lock keeps the page upright: the phone's right-hand edge points up or down when it is on its side
          const ry = va.set(1, 0, 0).applyQuaternion(q).y, nr = ry > 0.6 ? 90 : ry < -0.6 ? -90 : Math.abs(ry) < 0.3 ? 0 : api.rot;
          if (nr !== api.rot) { api.rot = nr; if (o.onTurn) o.onTurn(nr); }
          a = api.rot;
        } else if (api.rot !== 0) { api.rot = 0; if (o.onTurn) o.onTurn(0); } // (the page itself is sideways now: no quarter turn is wanted)
        q.multiply(q0.setFromAxisAngle(zee, -a * D));
      },
    };
    return api;
  };

  // ---------- the head ----------
  // Which way the head is turned, from the phone's motion sensors. Taken out of Skeet VR v0.20 by slicing its own text
  // (the sensor reading, the rotation-lock handling, the turn of the view, the drag that stands in on a desktop), so it
  // behaves as it did there. What it does:
  //   - the phone's sensors give its attitude; that is turned into the direction the viewer is looking;
  //   - with the phone's rotation lock on, the page stays upright when the phone goes sideways into the viewer; the
  //     sensors still show which way it was turned, and the whole view is drawn a quarter turn round to match;
  //   - "straight ahead" is wherever you are facing when recenter() is called. Call it as play BEGINS, not when Start is
  //     pressed: at the press the phone is still in the hand, not in the viewer (lab notebook, 23 Nov);
  //   - with no motion sensors (a desktop), dragging the picture looks around.
  // const head = VRE.head({ camera, el: renderer.domElement, onTurn, onTap });
  //   await head.ask()     from the Start button's own press, with nothing waited for before it: an iPhone only asks
  //                        the first time, and only then. Gives 'granted', 'refused' or 'none' (no sensors to ask).
  //   head.apply()         every picture: turns the camera
  //   head.recenter()      the way you face now becomes straight ahead
  //   head.fit(view, renderer)   sizes and turns the view for the phone as it is held; gives { w, h, ready }
  //   head.motion, head.rot, head.jumped (true for the one picture after straight ahead was set again)
  VRE.head = function (o_) {
    const camera = o_.camera, el = o_.el;
    const TOUCH = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    let rot = 0, fitW = 0, fitH = 0; // (fitW, fitH: the page's size when the view was last fitted)
    const devQ = new THREE.Quaternion(), yawQ = new THREE.Quaternion();
    const q1 = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2), zee = new THREE.Vector3(0, 0, 1), eul = new THREE.Euler(), q0 = new THREE.Quaternion();
    let haveMotion = false, drag = { yaw: 0, pitch: 0 }, recentre = true, listening = false;
    const fwd = new THREE.Vector3(), upY = new THREE.Vector3(0, 1, 0);
    function onOrient(e) {
      if (e.alpha == null) return;
      haveMotion = true;
      eul.set(e.beta * D, e.alpha * D, -e.gamma * D, 'YXZ');
      devQ.setFromEuler(eul).multiply(q1);
      let o = (screen.orientation && screen.orientation.angle) != null ? screen.orientation.angle : window.orientation || 0;
      // The page changed shape since the view was last fitted (the phone was turned, rotation lock was let go) and
      // nothing said so: a page saved to the home screen does not always get the browser's "resize". Seen on the
      // phone, 28 Nov 2026: a sideways page still drawing the quarter-turned view, the two eyes one above the other.
      // The sensors tick many times a second, so the mismatch is caught here and the page told to fit again.
      const pg = VRE.pageSize();
      if (fitW && (pg[0] !== fitW || pg[1] !== fitH)) { fitW = pg[0]; fitH = pg[1]; if (pg[0] > pg[1]) rot = 0; if (o_.onTurn) o_.onTurn(rot); }
      if (TOUCH && pg[1] > pg[0]) {
        // the page is upright: is the phone itself on its side? Its right-hand edge points up or down when it is.
        const ry = fwd.set(1, 0, 0).applyQuaternion(devQ).y, nr = ry > 0.6 ? 90 : ry < -0.6 ? -90 : Math.abs(ry) < 0.3 ? 0 : rot;
        if (nr !== rot) { rot = nr; if (o_.onTurn) o_.onTurn(rot); }
        o = rot;
      }
      devQ.multiply(q0.setFromAxisAngle(zee, -o * D));
    }
    function applyHead() {
      api.jumped = false;
      if (haveMotion) {
        if (recentre) {
          fwd.set(0, 0, -1).applyQuaternion(devQ);
          yawQ.setFromAxisAngle(upY, -Math.atan2(-fwd.x, -fwd.z));
          recentre = false; api.jumped = true;
        }
        camera.quaternion.copy(yawQ).multiply(devQ);
      } else if (drag.q) { if (VRE.v2 && recentre) { recentre = false; api.jumped = true; } camera.quaternion.fromArray(drag.q).normalize(); } // a replayed head, in tests
      else {
        if (VRE.v2 && recentre) { recentre = false; api.jumped = true; } // (v2: straight ahead set again while dragging to look is said too, so what follows the view can follow)
        eul.set(drag.pitch, drag.yaw, 0, 'YXZ');
        camera.quaternion.setFromEuler(eul);
      }
      camera.updateMatrixWorld(true);
    }
    let pd = null;
    el.addEventListener('pointerdown', (e) => { pd = [e.clientX, e.clientY, false]; });
    el.addEventListener('pointermove', (e) => {
      if (!pd || haveMotion) return;
      const dx = e.clientX - pd[0], dy = e.clientY - pd[1];
      if (Math.abs(dx) + Math.abs(dy) > 4) pd[2] = true;
      drag.yaw -= dx * 0.004; drag.pitch = Math.max(-1.2, Math.min(1.2, drag.pitch - dy * 0.004));
      pd[0] = e.clientX; pd[1] = e.clientY;
    });
    el.addEventListener('pointerup', () => {
      if (pd && !pd[2] && o_.onTap) o_.onTap(); // the viewer's button is a tap on the screen
      pd = null;
    });
    const api = {
      jumped: false,
      get motion() { return haveMotion; },
      get rot() { return rot; },
      get quaternion() { return camera.quaternion; },
      apply: applyHead,
      recenter() { recentre = true; if (VRE.v2) { drag.yaw = 0; drag.pitch = 0; } }, // (in the games, v1: with no motion sensors, where the picture is dragged, nothing changes; in v2 the drag is undone too)
      async ask() {
        let answer = 'none';
        // motion: iPhone asks once, and only from a button press
        try {
          if (window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function') {
            const r = await DeviceOrientationEvent.requestPermission();
            answer = r === 'granted' ? 'granted' : 'refused';
          }
        } catch (e) { answer = 'refused'; }
        if (!listening) { window.addEventListener('deviceorientation', onOrient); listening = true; }
        return answer;
      },
      stop() { window.removeEventListener('deviceorientation', onOrient); listening = false; },
      // the view's size and turn for the phone as it is held now (the page's size, and the quarter turn if rotation lock is on)
      fit(view, renderer) {
        const pg = VRE.pageSize(true), pw = pg[0], ph = pg[1], pageLand = !TOUCH || pw > ph;
        fitW = pw; fitH = ph;
        if (pageLand) rot = 0;
        const turned = !pageLand && rot !== 0, w = turned ? ph : pw, h = turned ? pw : ph;
        const st = view.style;
        st.width = w + 'px'; st.height = h + 'px';
        st.transform = `translate(-50%, -50%) rotate(${rot}deg)`;
        renderer.setSize(w, h, false);
        camera.aspect = w / h;
        camera.updateProjectionMatrix();
        return { w, h, ready: pageLand || turned, turned, rot };
      },
      test: { look(yawDeg, pitchDeg) { drag.yaw = yawDeg * D; drag.pitch = pitchDeg * D; drag.q = null; }, quat(q) { drag.q = q; } },
    };
    return api;
  };

  // ---------- drawing the two eyes ----------
  // One picture's drawing, as both games did it: through the lens fitting if it is on, else the two eyes side by side,
  // else (no viewer: a desktop) one plain view. w and h are the view's size in screen points.
  // VRE.eyes({ renderer, scene, camera, stereo, lens, lensRender, both }, w, h)   both: draw for two eyes
  VRE.eyes = function (o, w, h) {
    const renderer = o.renderer, scene = o.scene, camera = o.camera, stereo = o.stereo;
    renderer.setScissorTest(false);
    renderer.clear();
    if (o.both && o.lens.on) o.lensRender(w, h);
    else if (o.both) {
      stereo.update(camera);
      renderer.setScissorTest(true);
      renderer.setScissor(0, 0, w / 2, h); renderer.setViewport(0, 0, w / 2, h);
      renderer.render(scene, stereo.cameraL);
      renderer.setScissor(w / 2, 0, w / 2, h); renderer.setViewport(w / 2, 0, w / 2, h);
      renderer.render(scene, stereo.cameraR);
    } else {
      renderer.setViewport(0, 0, w, h);
      renderer.render(scene, camera);
    }
  };

  // ---------- a game opened from the home screen ----------
  // Call once the game's start() exists. Three cases:
  //   - inside the home screen (VRE.host): the start page is hidden and the game starts at once; the home's camera,
  //     sound, hand finder and motion are lent, so there is nothing to wait for;
  //   - on its own page with ?from=home: a link back is shown, and the game starts in VR without the start page. A phone
  //     that has already been allowed motion on this site carries on at once; one that wants to be asked again will
  //     only ask after a press, so the whole screen becomes the button, for one press of the viewer's button;
  //   - otherwise nothing: the start page as usual.
  // Permissions cannot be handed from page to page; what a phone remembers for this site, it remembers by itself.
  VRE.homeStart = function (start, opt) {
    const $ = (id) => document.getElementById(id), Q = new URLSearchParams(location.search);
    const TOUCH = 'ontouchstart' in window || navigator.maxTouchPoints > 0;
    if (VRE.host) { const s = $((opt && opt.setup) || 'setup'); if (s) s.hidden = true; start(); return 'inside'; }
    if (Q.get('from') !== 'home') return '';
    if ($('backHome')) $('backHome').hidden = false;
    const tap = document.createElement('div'), side = TOUCH && VRE.pageSize(true)[1] > VRE.pageSize()[0];
    tap.id = 'tapStart';
    tap.style.cssText = 'position:fixed;inset:0;z-index:99;display:flex;flex-direction:' + (side ? 'column' : 'row') + ';background:#070b14;color:#e9eef5;font:600 1.4rem system-ui,sans-serif;text-align:center;cursor:pointer';
    tap.innerHTML = [0, 1].map(() => '<div style="flex:1;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;padding:12px"><span style="width:84px;height:84px;border-radius:50%;border:6px solid #ffd88a;box-sizing:border-box"></span><b>Press the button to start</b></div>').join('');
    document.body.appendChild(tap);
    const begin = () => { if (!tap.parentNode) return; tap.remove(); start(); };
    tap.onclick = begin;
    const asks = window.DeviceOrientationEvent && typeof DeviceOrientationEvent.requestPermission === 'function';
    let flowing = false;
    const hear = (e) => { if (e.alpha != null) flowing = true; };
    addEventListener('deviceorientation', hear);
    setTimeout(() => { removeEventListener('deviceorientation', hear); if (flowing || !asks) begin(); }, 600);
    return 'own page';
  };
  // The Exit button's job. Inside the home screen, Exit goes back to it: the camera is the home's and is left open, and
  // the home takes the frame away. On the game's own page, Exit is the game's own stop().
  VRE.exitTo = (stop, S) => () => { if (VRE.host && VRE.host.back) { S.on = false; S.stream = null; VRE.host.back(); } else stop(); };

  // ---------- steady, continuous hand control ----------
  // The hand tells the software what to do; it does not hold the thing it moves. Three pieces, proved in the atlas
  // (v15mk2.66) and copied from it unchanged:
  //   VRE.steady(minCut, beta)   cleans each sighting: the middle of the last three (drops a one-sighting spike), then a
  //                              One Euro filter. f(value, now) gives the cleaned value; .speed how fast it is moving.
  //   VRE.glide(s, to, tau, dt, top)   moves s.x toward `to` every picture, smoothly and never past it; s is { x, v }.
  //                              Use it for a cursor (tau about 0.03 s) and for anything the hand orders about: add the
  //                              hand's movement to a wanted value and glide the real thing there (tau about 0.11 s).
  //   VRE.handGuard(opts)        refuses false input: a sighting that jumps or changes size too much, a pinch seen once.
  VRE.steady = function (minCut, beta) {
    let x = null, dx = 0, t = 0, a1 = 0, a2 = 0, n = 0;
    const al = (c, dt) => { const r = 2 * Math.PI * c * dt; return r / (r + 1); };
    return {
      get speed() { return dx; },
      reset() { x = null; n = 0; },
      f(v, now) {
        const m = n < 2 ? v : Math.max(Math.min(a1, a2), Math.min(Math.max(a1, a2), v)); // the middle of the last three
        a1 = a2; a2 = v; n++;
        if (x === null || now - t > 250) { x = m; dx = 0; t = now; return x; }
        const dt = Math.max(0.001, (now - t) / 1000);
        t = now;
        dx += ((m - x) / dt - dx) * al(1, dt);
        x += (m - x) * al(minCut + beta * Math.abs(dx), dt);
        return x;
      },
    };
  };
  VRE.glide = function (s, to, tau, dt, top) {
    const w = 2 / Math.max(1e-4, tau), k = w * dt, e = 1 / (1 + k + 0.48 * k * k + 0.235 * k * k * k);
    let ch = s.x - to;
    if (top) { const lim = top * tau; ch = Math.max(-lim, Math.min(lim, ch)); to = s.x - ch; }
    const tmp = (s.v + w * ch) * dt;
    s.v = (s.v - w * tmp) * e;
    let out = to + (ch + tmp) * e;
    if ((to - s.x > 0) === (out > to)) { out = to; s.v = 0; } // would pass it: stop on it
    return (s.x = out);
  };
  // const guard = VRE.handGuard();  each sighting:
  //   const how = guard.sighting(now, u, v, palmWidth);   'ok' use it · 'doubt' do not use it (the hand is where it was)
  //                                                        · 'again' the hand has really moved or was just found: start afresh
  //   const pinching = guard.pinch(closedNow);            true/false, changed only when seen twice running
  VRE.handGuard = function (opts) {
    const o = Object.assign({ palms: 2.5, floor: 0.12, grow: 1.6, shrink: 0.55, patience: 2, pinchTwice: 2, gap: 200 }, opts || {});
    let lu = 0, lv = 0, ls = 0, lt = -1e9, doubt = 0, pinch = false, pn = 0;
    return {
      refused: 0,
      sighting(now, u, v, size) {
        const ds = now - lt;
        if (!(ds > 0 && ds < o.gap) || !(ls > 0)) { lu = u; lv = v; ls = size; lt = now; doubt = 0; return 'again'; }
        const far = Math.hypot(u - lu, v - lv) > Math.max(o.floor, o.palms * ls) * Math.max(1, ds / 33), odd = size > ls * o.grow || size < ls * o.shrink;
        if (far || odd) {
          if (++doubt <= o.patience) { this.refused++; lt = now; return 'doubt'; }
          lu = u; lv = v; ls = size; lt = now; doubt = 0; return 'again';
        }
        doubt = 0; lu = u; lv = v; ls += (size - ls) * 0.4; lt = now;
        return 'ok';
      },
      pinch(closed) {
        if (closed === pinch) pn = 0;
        else if (++pn >= o.pinchTwice) { pinch = closed; pn = 0; }
        return pinch;
      },
      reset() { lt = -1e9; doubt = 0; pinch = false; pn = 0; },
    };
  };

  // ---------- when to look for the hand ----------
  // Looking for the hand takes several milliseconds of the same time the picture is drawn in, and a picture that
  // arrives late when the head turns is what makes VR hard to bear. So the head comes first. The gate says whether
  // to look now:
  //   - never with a time that is not later than the last one (after a repeated time MediaPipe refuses every later
  //     picture; two views drawn in one frame did exactly this in the atlas);
  //   - never twice for the same camera picture;
  //   - at most `max` times a second (default 60), and at most `slowMax` (default 30) while the view is running slow.
  //   const gate = VRE.lookGate({ max: 60, slowMax: 30 });   if (gate(now, vid.currentTime, viewIsSlow)) detect...
  VRE.lookGate = function (opts) {
    const o = Object.assign({ max: 60, slowMax: 30 }, opts || {});
    let lastNow = -Infinity, lastPic = -1;
    const gate = (now, picTime, slow) => {
      if (!(now > lastNow) || picTime === lastPic) return false;
      if (now - lastNow < 1000 / (slow ? o.slowMax : o.max) - 2) return false; // 2 ms of give, so 60 a second passes at 60
      lastNow = now; lastPic = picTime; gate.looks++;
      return true;
    };
    gate.looks = 0;
    gate.reset = () => { lastNow = -Infinity; lastPic = -1; };
    return gate;
  };

  // ---------- the phone's own store of downloaded files ----------
  // For large data files (a world's maps, a level). The first time a file is asked for it is downloaded and kept in the
  // browser's Cache Storage; after that it is read from there: at once, without the network, and without the page
  // holding it in memory between uses. Each time a stored file is read, the site is asked in the background whether
  // it has changed; a newer file replaces the stored one and is used from the next read. Where the store is not
  // allowed (private browsing, a page opened from a file), it simply downloads as usual.
  //   const files = VRE.fileStore('my-game-v1');   const r = await files.get('data/level1.json');   const d = await r.json();
  //   files.keep(['a.json', 'b.json'])  forgets every stored file not in the list;  files.clear()  forgets them all
  VRE.fileStore = function (name) {
    const can = () => typeof caches !== 'undefined' && /^https?:$/.test(location.protocol);
    const tag = (r) => r.headers.get('etag') || r.headers.get('last-modified');
    const abs = (u) => new URL(u, location.href).href;
    return {
      async get(url) {
        if (!can()) return fetch(url);
        try {
          const store = await caches.open(name), hit = await store.match(url);
          if (hit) {
            fetch(url, { cache: 'no-cache' }).then((r) => { if (r.ok && tag(r) !== tag(hit)) return store.put(url, r); }).catch(() => {});
            return hit;
          }
          const r = await fetch(url);
          if (!r.ok) return r;
          // read whole first, then stored: storing a copy while the page reads the original can stall
          const buf = await r.arrayBuffer(), head = { 'content-type': r.headers.get('content-type') || 'application/octet-stream' };
          ['etag', 'last-modified'].forEach((h) => r.headers.get(h) && (head[h] = r.headers.get(h)));
          store.put(url, new Response(buf, { headers: head })).catch(() => {});
          return new Response(buf, { headers: head });
        } catch (e) { return fetch(url); }
      },
      async has(url) { try { return can() && !!(await (await caches.open(name)).match(url)); } catch (e) { return false; } },
      async keep(urls) { try { if (!can()) return; const want = urls.map(abs), store = await caches.open(name); for (const k of await store.keys()) if (!want.includes(k.url)) await store.delete(k); } catch (e) {} },
      async clear() { try { if (can()) await caches.delete(name); } catch (e) {} },
    };
  };

  // ---------- recording a hand, for tuning ----------
  // Keeps what the hand finder saw during play, so that changes to the tracking can be tried against a real hand and
  // not only a stand-in. For every look at the camera picture it keeps: the time, how old the picture was, where the
  // head pointed when it was taken, and, if a hand was found, its 21 points in the picture and in 3D. It also keeps
  // named moments of the game (a throw, a shot). There is no picture in it. It stays in the page until the player
  // saves or copies it, and is gone on reload. Numbers are whole numbers to keep the file small: times in
  // milliseconds; positions and directions times 10,000.
  //   rec.start(meta)                       begin, with facts about this run (game, version, camera)
  //   rec.frame(t, age, quat, lm, world, x) one look: quat is the head's [x, y, z, w]; lm and world may be null
  //   rec.event(t, name, data)              a named moment
  //   rec.stop()  rec.json()  rec.save(name)  rec.copy()  rec.size()
  VRE.recorder = function () {
    const R = { on: false, t0: 0, meta: null, f: [], e: [], MAX: 6000 }; // 6000 looks is over three minutes
    const i4 = (v) => Math.round(v * 10000);
    const rec = {
      get on() { return R.on; },
      get frames() { return R.f.length; },
      start(meta) { R.on = true; R.t0 = performance.now(); R.meta = Object.assign({ engine: VRE.version, when: new Date().toISOString() }, meta || {}); R.f = []; R.e = []; },
      stop() { R.on = false; },
      frame(t, age, quat, lm, world, extra) {
        if (!R.on || R.f.length >= R.MAX) return;
        const row = [Math.round(t - R.t0), Math.round(age || 0), i4(quat[0]), i4(quat[1]), i4(quat[2]), i4(quat[3]), lm ? 1 : 0];
        if (lm) {
          for (let i = 0; i < 21; i++) row.push(i4(lm[i].x), i4(lm[i].y));
          for (let i = 0; i < 21; i++) { const w = world && world[i]; row.push(w ? i4(w.x) : 0, w ? i4(w.y) : 0, w ? i4(w.z) : 0); }
          row.push(world ? 1 : 0);
        }
        if (extra) for (const v of extra) row.push(Math.round(v * 1000));
        R.f.push(row);
      },
      event(t, name, data) { if (R.on && R.e.length < 2000) R.e.push([Math.round(t - R.t0), name, data == null ? null : data]); },
      size() { return R.f.length ? rec.json().length : 0; },
      json() { return JSON.stringify({ v: 1, what: 'vr-hand-recording', meta: R.meta, f: R.f, e: R.e }); },
      async copy() { await navigator.clipboard.writeText(rec.json()); },
      // hands the recording to the phone as a file: the share sheet where there is one (Save to Files, AirDrop), else a download
      async save(name) {
        const file = new File([rec.json()], name || 'hand-recording.json', { type: 'application/json' });
        try { if (navigator.canShare && navigator.canShare({ files: [file] })) { await navigator.share({ files: [file], title: file.name }); return 'shared'; } } catch (e) { if (e && e.name === 'AbortError') return 'cancelled'; }
        const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 30000);
        return 'downloaded';
      },
    };
    return rec;
  };

  // ---------- the pinch, measured and learnt (1.21.0) ----------
  // The owner: "improve the data and recognition of pinches, use lessons from prior builds or hand control games".
  // Every page used one fixed rule: thumb tip to index tip over wrist to middle knuckle, closed below 0.30, open above
  // 0.48, seen twice running. It suits an average hand at an average distance. Two earlier builds did better, and this
  // part brings their lessons here, so the home and the games can share them:
  //  - Hand Hub's measure that tilting the palm does not change: the hand's size is the mean of two bones (wrist to
  //    middle knuckle, and the knuckles' width scaled to match), so a hand turned edge-on does not look small.
  //  - The atlas's learning: how open this hand rests (a slow average of the open hand) and how far its pinches close
  //    (the middle of the last five firmest points); then it closes two thirds of the way from open to firm and lets go
  //    a third of the way, inside safe limits. A hand whose pinch never quite reached 0.30 (a near miss: the fingers
  //    closed most of the way and opened again) counts that as one of its firm points, so the rule comes to meet it.
  //  - The atlas's flicker rule: three pinches that let go within 160 ms inside ten seconds widen the gap.
  //  - Hand Hub's deliberate pinch: a hand that comes into view already closed does not pinch until it has opened once.
  // Learning only changes anything when it is switched on (`learn`, or the saved switch vrPinchLearnOn); off, the
  // pinch is decided exactly as before. Either way it measures, and keeps the measures for each hand on this phone
  // (vrPinchHands), so that switched on it starts from what it has already seen. The figures go in the report.
  //   const p = VRE.pinchSense({ side: 'main' })   side names the hand whose measures are kept ('main', 'other');
  //                                                 with no side nothing is kept and nothing is learnt
  //   p.feed(points, now)        one sighting (21 points, the 3D ones where there are any) or null: true while pinched
  //   p.pinching, p.ratio        the answer, and the gap as it was judged
  //   p.levels                   { on, off, learnt }: where it closes and opens now
  //   VRE.pinchSense.info(side)  the figures for the report;  VRE.pinchSense.lines()  one line for each hand seen
  //   VRE.pinchSense.levels(side) where that hand closes and opens now
  //   VRE.pinchTimedOn()         the Quick pinch switch (1.23.0): a pinch seen closing fast is believed at once
  //   VRE.pinchLearnOn()         the saved switch;  VRE.pinchRatio(points, tilt)  the gap of one sighting
  const PD3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
  VRE.pinchRatio = (p, tilt) => {
    if (!p || p.length < 21) return null;
    const tip = PD3(p[4], p[8]);
    if (!tilt) return tip / Math.max(1e-6, PD3(p[0], p[9]));
    return tip / Math.max(1e-6, (PD3(p[0], p[9]) + 1.35 * PD3(p[5], p[17])) / 2);
  };
  VRE.pinchLearnOn = () => !!VRE.store.get('vrPinchLearnOn', false);
  // (1.23.0) Quick pinch, its own switch (vrPinchTimed), off to begin with. A pinch had to be seen on two looks running:
  // with the hands apart each hand is looked at every other time, so that cost about four looks, and a quick pinch
  // could fall between them. Switched on, a closing pinch is believed at once when the fingers were seen closing fast
  // (2.5 palm-lengths a second or more since the last sighting, now below the closing level). Letting go keeps the
  // two-look rule, so a held drag is not dropped. (The research also offered "closed for 45 ms by the clock": left out,
  // as time can only be seen to pass on a second sighting, which the two-look rule already takes.) (Closing speed as
  // the sign of a pinch's start: Qiu et al. 2026, a study of bare-hand pinches.)
  VRE.pinchTimedOn = () => !!VRE.store.get('vrPinchTimed', false);
  const PINCH_MEM = { hands: null, stats: {} };
  const pinchHand = (side) => {
    if (!PINCH_MEM.hands) { const v = VRE.store.get('vrPinchHands', null); PINCH_MEM.hands = v && typeof v === 'object' && !Array.isArray(v) ? v : {}; }
    let h = PINCH_MEM.hands[side];
    if (!h || typeof h !== 'object') h = PINCH_MEM.hands[side] = {};
    if (!(isFinite(h.open) && h.open > 0 && h.open < 3)) h.open = null; /* (what was saved is checked: a bad figure is dropped, not used) */
    h.mins = Array.isArray(h.mins) ? h.mins.filter((m) => isFinite(m) && m >= 0 && m < 1.5).slice(-5) : [];
    h.nOn = isFinite(h.nOn) ? Math.max(-0.06, Math.min(0, h.nOn)) : 0; h.nOff = isFinite(h.nOff) ? Math.max(0, Math.min(0.12, h.nOff)) : 0;
    return h;
  };
  const pinchStat = (side) => PINCH_MEM.stats[side] || (PINCH_MEM.stats[side] = { looks: 0, pinches: 0, flickers: 0, near: 0, carried: 0, lost: 0, held: [], widened: 0 });
  const pinchSave = () => { try { VRE.store.set('vrPinchHands', PINCH_MEM.hands); } catch (e) { /* (a full or refused store only loses the memory, not the pinch) */ } };
  const pinchFirm = (h) => { if (h.mins.length < 3) return null; const s = h.mins.slice().sort((a, b) => a - b); return s[s.length >> 1]; };
  const pinchLevels = (side, learn) => {
    if (!learn || !side) return { on: 0.3, off: 0.48, learnt: false };
    const h = pinchHand(side), firm = pinchFirm(h), gap = h.open != null && firm != null ? h.open - firm : 0, known = gap > 0.15;
    const on = Math.max(0.16, Math.min(0.42, (known ? h.open - (2 / 3) * gap : 0.3) + h.nOn));
    const off = Math.max(on + 0.08, Math.min(0.62, (known ? h.open - gap / 3 : 0.48) + h.nOff));
    return { on: +on.toFixed(3), off: +off.toFixed(3), learnt: known };
  };
  VRE.pinchSense = function (opts) {
    const o = Object.assign({ twice: 2, coast: 200, near: 0.08 }, opts || {}), side = o.side || '';
    const wantLearn = () => !!side && (typeof o.learn === 'function' ? o.learn() : o.learn == null ? VRE.pinchLearnOn() : !!o.learn);
    const wantTimed = () => (typeof o.timed === 'function' ? o.timed() : o.timed == null ? !!side && VRE.pinchTimedOn() : !!o.timed);
    let lastR = null, lastT = 0, saysT = 0;
    let pinch = false, n = 0, ratio = 1, lostAt = 0, openSeen = false, onAt = 0, dip = Infinity, minIn = Infinity, flicks = [], last = null;
    const S = side ? pinchStat(side) : null, H = side ? pinchHand(side) : null;
    const api = {
      get pinching() { return pinch; },
      get ratio() { return ratio; },
      get levels() { return last || pinchLevels(side, wantLearn()); },
      feed(pts, now) {
        now = now || performance.now();
        if (!pts) {
          if (pinch && o.coast > 0) { lostAt = lostAt || now; if (now - lostAt <= o.coast) return true; }
          if (pinch && S) S.lost++;
          pinch = false; n = 0; lostAt = 0; openSeen = false; dip = Infinity; minIn = Infinity; lastR = null; saysT = 0; return false;
        }
        lostAt = 0;
        const learn = wantLearn(), L = (last = pinchLevels(side, learn)), tilt = VRE.pinchRatio(pts, true);
        ratio = learn ? tilt : VRE.pinchRatio(pts, false); /* (off: the gap exactly as it has always been measured) */
        if (S) {
          S.looks++;
          // measuring, whether or not it is learning: the open hand (a slow average, only while open and clear of a dip)
          const T = pinchLevels(side, true);
          if (!pinch && tilt > T.on + 0.1) H.open = H.open == null ? tilt : H.open + (tilt - H.open) * 0.02;
          if (pinch) minIn = Math.min(minIn, tilt);
          else if (tilt < T.on + o.near && tilt >= T.on) dip = Math.min(dip, tilt);
          else if (dip < Infinity && tilt > T.on + o.near + 0.07) { S.near++; H.mins.push(+dip.toFixed(3)); H.mins = H.mins.slice(-5); dip = Infinity; pinchSave(); } /* (a near miss: closed most of the way and opened again) */
        }
        if (!pinch && ratio > L.off) openSeen = true;
        const says = pinch ? !(ratio > L.off) : ratio < L.on;
        const fast = lastR != null && now - lastT < 150 && (lastR - ratio) / Math.max(0.001, (now - lastT) / 1000) >= 2.5; lastR = ratio; lastT = now;
        if (says === pinch) { n = 0; saysT = 0; return pinch; }
        if (!saysT) saysT = now;
        const quick = says && !pinch && wantTimed() && fast; /* (quick pinch: seen closing fast) */
        if (++n < o.twice && !quick) return pinch;
        n = 0; saysT = 0;
        if (says && !openSeen) { if (S && !api._carried) { S.carried++; api._carried = true; } if (learn) return pinch; } /* (a hand that came into view already closed: counted; learning, it must open first) */
        api._carried = false;
        pinch = says;
        if (pinch) { onAt = now; dip = Infinity; minIn = tilt; if (S) S.pinches++; }
        else {
          openSeen = true;
          if (S) {
            S.held.push(Math.round(now - onAt)); if (S.held.length > 20) S.held.shift();
            if (minIn < Infinity) { H.mins.push(+minIn.toFixed(3)); H.mins = H.mins.slice(-5); }
            if (now - onAt < 160) {
              S.flickers++; flicks = flicks.filter((t) => now - t < 10000); flicks.push(now);
              if (flicks.length >= 3 && learn) { flicks = []; H.nOn = Math.max(-0.06, H.nOn - 0.02); H.nOff = Math.min(0.12, H.nOff + 0.04); S.widened++; }
            }
            pinchSave();
          }
          minIn = Infinity;
        }
        return pinch;
      },
      reset() { pinch = false; n = 0; lostAt = 0; openSeen = false; dip = Infinity; minIn = Infinity; lastR = null; saysT = 0; },
    };
    return api;
  };
  VRE.pinchSense.info = (side) => {
    const S = PINCH_MEM.stats[side], H = pinchHand(side), L = pinchLevels(side, VRE.pinchLearnOn()), firm = pinchFirm(H);
    const held = S && S.held.length ? S.held.slice().sort((a, b) => a - b)[S.held.length >> 1] : 0;
    return { side, learn: VRE.pinchLearnOn(), on: L.on, off: L.off, learnt: L.learnt, open: H.open == null ? null : +H.open.toFixed(2), firm: firm == null ? null : +firm.toFixed(2), firms: H.mins.length,
      looks: S ? S.looks : 0, pinches: S ? S.pinches : 0, flickers: S ? S.flickers : 0, near: S ? S.near : 0, carried: S ? S.carried : 0, lost: S ? S.lost : 0, widened: S ? S.widened : 0, heldMs: held };
  };
  VRE.pinchSense.lines = () => Object.keys(PINCH_MEM.stats).filter((s) => PINCH_MEM.stats[s].looks).map((s) => {
    const i = VRE.pinchSense.info(s);
    return 'Pinch, ' + (s === 'main' ? 'picking hand' : s === 'other' ? 'other hand' : s) + ': ' + (i.learn ? (i.learnt ? 'learnt' : 'learning') : 'fixed') + ', closes below ' + i.on + ', opens above ' + i.off +
      '; open hand ' + (i.open == null ? '?' : i.open) + ', firm pinch ' + (i.firm == null ? '? (' + i.firms + ' of 3 seen)' : i.firm) + '; ' + i.pinches + ' pinches, ' + i.near + ' near misses, ' + i.flickers + ' flickers' + (i.widened ? ' (gap widened ' + i.widened + 'x)' : '') + ', ' + i.carried + ' came in closed, ' + i.lost + ' lost while held; held ' + (i.heldMs / 1000).toFixed(2) + ' s (middle)';
  });
  VRE.pinchSense.levels = (side) => pinchLevels(side || 'main', VRE.pinchLearnOn()); /* (where a hand closes and opens now: the drawn hand goes gold by the same rule) */
  VRE.pinchSense.forget = () => { PINCH_MEM.hands = {}; PINCH_MEM.stats = {}; pinchSave(); };

  // ---------- the arm's effort (1.22.0) ----------
  // Nothing said whether a change was kinder to the shoulder. This turns what the camera already sees into one figure:
  // how high the hand is held in the room (from where it is in the picture and where the head points: at eye level the
  // arm is raised to the shoulder; far below it, the arm hangs), and how far out it reaches (a hand that looks smaller
  // than this hand's nearest is further from the body). Each sighting scores 0 (low and near) to 100 (at eye level and
  // stretched out): three quarters height, a quarter reach. The meter adds up time, and the path the hand travels.
  // It sees the hand, not the shoulder: an arm raised by bending the elbow reads as one raised from the shoulder. It is
  // an index to compare two versions on the same person, not a measure of fatigue. (A study of mid-air arms, CHI 2014,
  // "Consumed Endurance", found the least effort with the arm bent and working midway down: low here.)
  //   const ef = VRE.effort()
  //   ef.feed(hands, now, { pitch, across, aspect })   each look: hands, a list of 21 points each across and down the
  //                                     camera picture (0..1), empty when none; pitch, where the head points (radians, up
  //                                     is positive); across, the picture's width in degrees; aspect, its height / width
  //   ef.get()   { secs, handSecs, score, highPct, travel }    ef.line()   the report's words    ef.reset()
  VRE.effort = function () {
    const E = {};
    let last = 0, near = 0, px = null, py = 0, pt = 0, secs = 0, handSecs = 0, sum = 0, high = 0, travel = 0, looks = 0;
    E.feed = (hands, now, o) => {
      o = o || {};
      const dt = last ? Math.min(0.25, Math.max(0, (now - last) / 1000)) : 0; last = now; secs += dt; looks++;
      if (!hands || !hands.length) return null;
      const aspect = o.aspect > 0 ? o.aspect : 0.75, vfov = (o.across > 0 ? o.across : 68) * aspect * D, pitch = o.pitch || 0;
      let best = -1, bx = 0, by = 0;
      for (const p of hands) {
        if (!p || p.length < 21) continue;
        const el = pitch + (0.5 - p[9].y) * vfov, h = Math.max(0, Math.min(1, (el / D + 55) / 55)); /* (55 degrees or more below eye level: 0; at eye level: 1) */
        const size = Math.hypot((p[9].x - p[0].x) / aspect, p[9].y - p[0].y); /* (wrist to knuckle, in picture heights) */
        near = Math.max(near * 0.9995, size); /* (this hand's nearest, let go of slowly) */
        const r = near > 0 ? Math.max(0, Math.min(1, (1 - size / near) / 0.6)) : 0, e = 100 * (0.75 * h + 0.25 * r);
        if (e > best) { best = e; bx = p[9].x / aspect; by = p[9].y; E.h = h; }
      }
      if (best < 0) return null;
      handSecs += dt; sum += best * dt; if (E.h > 0.6) high += dt;
      if (px != null && now - pt < 300) travel += Math.hypot(bx - px, by - py);
      px = bx; py = by; pt = now;
      return best;
    };
    E.get = () => ({ secs: Math.round(secs), handSecs: Math.round(handSecs), score: handSecs ? Math.round(sum / handSecs) : 0, highPct: handSecs ? Math.round((100 * high) / handSecs) : 0, travel: handSecs ? +((travel * 60) / handSecs).toFixed(1) : 0, looks });
    E.line = () => { const g = E.get(); return 'Arm effort: ' + g.score + ' of 100 with a hand in view (' + g.handSecs + ' s of ' + g.secs + '); held high (within 22 degrees of eye level) ' + g.highPct + '% of that; travel ' + g.travel + ' picture-heights a minute'; };
    E.reset = () => { last = 0; px = null; secs = handSecs = sum = high = travel = looks = 0; };
    return E;
  };

  // ---------- the arm, as a body (1.25.0) ----------
  // (The owner's drawing: a sphere round the hand, a cylinder or two for the arm, spheres at the joints, "so that the
  // tracking and game has a better transform between them".) The camera sees a hand as a patch of a flat picture: where
  // it is across and down is sure, how far off it is is not, and now and then a sighting is plain wrong. A body knows
  // more: the hand is on an arm of fixed length, hung from a shoulder that stays put below and to the side of the eyes.
  // This holds each hand to that body:
  //   how far      from the hand's size. The finder gives the hand's shape in metres as well as its place in the
  //                picture, but its sense of the hand's size is poor (more than 10 cm out at arm's length, in a 2023
  //                study, against 1 to 2 cm with the true size). So the shape is taken from it and the size set to a
  //                hand's (9.5 cm wrist to middle knuckle): the span across the view, over how wide it looks, is the
  //                distance, tilted or not. Without the finder's metres, a palm of 8 cm is assumed
  //   the shoulder below and to the side of the eyes, turned with the body: the body follows the head's turn slowly
  //   the reach    the hand is never put beyond the arm's length (and 5 percent) from the shoulder, nor inside the chest
  //   a doubt      a sighting that would need the hand to move faster than a hand can (5 m/s) is not used; seen twice
  //                running it is believed (the hand really moved, or was found again)
  //   steadiness   distance, the noisiest part, is smoothed harder than direction
  //   the elbow    from shoulder and wrist with the arm's two lengths, hanging down and a little out, as elbows do
  // and gives the game a steadier transform: the hand's place, the wrist, the elbow, the shoulder, the forearm's way,
  // and a ray to aim along, from a point 0.6 of the way from shoulder to wrist, through the hand: steadier than the
  // hand's own angle, and unlike a ray from the shoulder alone, it still feels held by the hand.
  // All places are in metres from the eyes, in the room's own axes (y up, -z ahead at the start).
  //   const arm = VRE.armModel({ side: 'R' })     'L' for the left; { upper: 0.32, fore: 0.25, hand: 0.095 } to fit (a
  //                    grown-up of 1.70 m; the body's usual proportions)
  //   arm.feed(lm | null, now, { across, aspect, turn, zoom, q, worlds })   each look: lm, the hand's 21 points across and
  //                    down the camera's picture (0..1); across, the picture's width in degrees; aspect, height / width;
  //                    turn, zoom, as the passthrough gives them; q, the head's turn (a THREE.Quaternion); worlds, the
  //                    hand's 21 points in metres when the finder gives them
  //   arm.ok, arm.hand, arm.wrist, arm.elbow, arm.shoulder (Vector3s), arm.fore (the forearm's way, a unit Vector3),
  //   arm.aimFrom, arm.aimWay (the ray to aim along), arm.dist (eyes to hand), arm.stretched (held to the reach),
  //   arm.doubts, arm.looks, arm.stretches (counts, for a report), arm.reset()
  // It grades itself (the owner: "can we have the arm tracking grade itself", then "grade pinches, loss of tracking,
  // instability"), from six marks, each 0..1 and averaged over about a second, so a game can trust it more or less,
  // and a report can say how it went:
  //   seen      how often a look finds the hand (loss of tracking)    agree   do the hand's spans give the same distance
  //   steady    instability: how little the distance, and the way to the hand, jump from one look to the next beyond
  //             where the hand's own movement was taking them          reach   how seldom the hand is held to the reach
  //   believed  how seldom a sighting is too fast to be a hand
  //   pinch     how clearly thumb and finger are together or apart: a gap in the band between (a third to a half of
  //             the hand's own length) is unclear; a pinch that opens or closes again within a fifth of a second flickers
  //   arm.grade (0..100, now), arm.word ('good' 75 or more, 'fair' 50 or more, else 'poor'), arm.marks { the six },
  //   arm.pinched (thumb and finger together, as the arm reads it), arm.average() (the grade over every look so far),
  //   arm.tally() { pinches, flickers, losses, longestLoss (ms), jumps (looks marked unsteady), doubts, stretches }
  // (1.26.0) Where the hand is going: the way to it, from the eyes, in the room, s seconds after it was last seen, as
  // it was moving then (so a turn of the head alone does not move it):
  //   arm.ahead(s, out)  a unit Vector3 (out, if given), or null before the hand is seen;  arm.seenAt  when last seen
  // (1.27.0) The joints, as a rig would have them (the owner: "can we add joints to the elbow ... you don't have to
  // simulate them, just move them"): each is set from the tracked hand every look, with nothing simulated.
  //   arm.joints.shoulder / .elbow / .wrist   { at: Vector3, q: Quaternion }: at the joint; its turn sends local +z
  //                    along the bone leaving it (to the elbow, the wrist, the hand) and local +x along the elbow's
  //                    hinge, so a model of an upper arm, a forearm or a hand hung on it moves with the arm
  //   arm.hinge        the elbow's axis (a unit Vector3: the forearm swings about it)
  //   arm.bend         how far the elbow is bent, in degrees: 0 straight, about 150 fully folded
  VRE.armModel = function (o) {
    o = Object.assign({ side: 'R', upper: 0.32, fore: 0.25, hand: 0.095, palm: 0.08, down: 0.2, out: 0.17, back: 0.08, top: 5, lost: 400 }, o || {});
    const V = () => new THREE.Vector3(), sgn = o.side === 'L' ? -1 : 1, REACH = (o.upper + o.fore) * 1.05 + 0.07, IN = 0.15;
    const A = { ok: false, hand: V(), wrist: V(), elbow: V(), shoulder: V(), fore: new THREE.Vector3(0, 0, -1), aimFrom: V(), aimWay: new THREE.Vector3(0, 0, -1), dist: 0, stretched: false, hinge: new THREE.Vector3(1, 0, 0), bend: 0, joints: { shoulder: { at: V(), q: new THREE.Quaternion() }, elbow: { at: V(), q: new THREE.Quaternion() }, wrist: { at: V(), q: new THREE.Quaternion() } }, doubts: 0, looks: 0, stretches: 0, grade: 0, word: 'poor', marks: { seen: 0, agree: 0, steady: 0, reach: 1, believed: 1, pinch: 1 }, pinched: false };
    let gSum = 0, gN = 0, spread = 1, pinchAt = -1e9, wasOk = false, lostAt = 0;
    const T = { pinches: 0, flickers: 0, losses: 0, longestLoss: 0, jumps: 0 };
    A.tally = () => Object.assign({ doubts: A.doubts, stretches: A.stretches }, T);
    const gap = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
    const readPinch = (lm, worlds, now, dt) => { // thumb tip to finger tip, over the wrist to the middle knuckle
      const P = worlds && worlds.length >= 21 ? worlds : lm, len = gap(P[0], P[9]); if (len < 1e-5) return;
      const r = gap(P[4], P[8]) / len, CLOSE = 0.33, OPEN = 0.5, now2 = r < CLOSE ? true : r > OPEN ? false : A.pinched;
      mark('pinch', r < CLOSE || r > OPEN ? 1 : 0, dt); /* (in the band between, unclear) */
      if (now2 !== A.pinched) { if (now - pinchAt < 200) { T.flickers++; A.marks.pinch *= 0.5; } pinchAt = now; if (now2) T.pinches++; A.pinched = now2; }
    };
    const mark = (k, x, dt) => { const M = A.marks; M[k] += (Math.max(0, Math.min(1, x)) - M[k]) * Math.min(1, dt * 2.5); }; /* (about a second's memory) */
    const regrade = () => { const M = A.marks; A.grade = Math.round(100 * (0.2 * M.seen + 0.15 * M.agree + 0.2 * M.steady + 0.1 * M.reach + 0.15 * M.believed + 0.2 * M.pinch)); A.word = A.grade >= 75 ? 'good' : A.grade >= 50 ? 'fair' : 'poor'; gSum += A.grade; gN++; };
    A.average = () => (gN ? Math.round(gSum / gN) : 0);
    const jt1 = V(), jt2 = V(), jx = V(), jy = V(), jm = new THREE.Matrix4();
    const way = V(), ray = V(), tmp = V(), tmp2 = V(), q0 = new THREE.Quaternion(), yAxis = new THREE.Vector3(0, 1, 0), meas = V(), side = V(), fwd = V();
    let body = null, t = 0, seen = -1e9, doubt = 0, az = null, el = 0, lnD = 0, vAz = 0, vEl = 0;
    const toRay = (p, v, out) => { let dx = (p.x - 0.5) * v.k, dy = (0.5 - p.y) * v.k * v.aspect; if (v.a) { const ox = dx; dx = ox * v.c - dy * v.s; dy = ox * v.s + dy * v.c; } return out.set(dx, dy, -1); }; /* (as the drawn hand places the picture in the view) */
    const ang = (a, b, v) => toRay(a, v, tmp).normalize().angleTo(toRay(b, v, tmp2).normalize());
    // how far off the hand is: its span across the view, over how wide it looks (pairs that are not too foreshortened)
    const distance = (lm, v, worlds) => {
      const pairs = [[5, 17], [0, 9], [0, 5], [0, 17]], ds = [];
      pairs.forEach((pr) => { const th = ang(lm[pr[0]], lm[pr[1]], v); if (th < 1e-4) return; let span;
        if (worlds && worlds.length >= 21) { const a = worlds[pr[0]], b = worlds[pr[1]], w0 = worlds[0], w9 = worlds[9], own = Math.hypot(w0.x - w9.x, w0.y - w9.y, (w0.z || 0) - (w9.z || 0)); if (own < 1e-4) return; span = (Math.hypot(a.x - b.x, a.y - b.y) * o.hand) / own; if (span < 0.02) return; } /* (its span across the view, the depth part left out, at a true hand's size) */
        else span = { '5,17': o.palm, '0,9': o.palm * 1.2, '0,5': o.palm * 1.15, '0,17': o.palm * 1.0 }[pr.join()];
        ds.push(span / th); });
      if (!ds.length) return 0;
      ds.sort((x, y) => x - y); spread = worlds && ds.length > 1 ? (ds[ds.length - 1] - ds[0]) / ds[Math.floor(ds.length / 2)] : 1; /* (with guessed spans, how well they agree says nothing: half marks) */
      return worlds ? ds[Math.floor(ds.length / 2)] : ds[0]; /* (with true spans, the middle one; with guessed ones, the nearest, which the least tilted pair gives) */
    };
    const fit = () => { // the reach, and the elbow
      const S = A.shoulder; tmp.copy(A.hand).sub(S); let L = tmp.length(); A.stretched = false;
      if (L > REACH) { tmp.multiplyScalar(REACH / L); L = REACH; A.stretched = true; A.stretches++; } else if (L < IN) { tmp.multiplyScalar(IN / Math.max(L, 1e-4)); L = IN; }
      A.hand.copy(S).add(tmp);
      const dir = tmp.clone().normalize(); A.wrist.copy(A.hand).addScaledVector(dir, -0.07);
      const W = A.wrist.clone().sub(S), c = Math.max(Math.abs(o.upper - o.fore) + 0.01, Math.min(o.upper + o.fore - 0.005, W.length())), wd = W.normalize();
      const x = (o.upper * o.upper - o.fore * o.fore + c * c) / (2 * c), h = Math.sqrt(Math.max(0, o.upper * o.upper - x * x));
      const pole = side.clone().multiplyScalar(0.5).add(new THREE.Vector3(0, -1, 0)).addScaledVector(fwd, -0.3); pole.addScaledVector(wd, -pole.dot(wd)).normalize(); /* (down, a little out and back) */
      A.elbow.copy(S).addScaledVector(wd, x).addScaledVector(pole, h);
      A.fore.copy(A.wrist).sub(A.elbow).normalize();
      A.aimFrom.copy(S).lerp(A.wrist, 0.6); A.aimWay.copy(A.hand).sub(A.aimFrom).normalize();
      // the joints: the hinge is square to both bones; each joint's turn is built from its bone and the hinge
      const up = jt1.copy(A.elbow).sub(S).normalize(); A.bend = (up.angleTo(A.fore) * 180) / Math.PI;
      jt2.copy(up).cross(A.fore); if (jt2.lengthSq() < 1e-8) jt2.copy(pole).cross(up); A.hinge.copy(jt2.normalize());
      const orient = (J, at, along) => { J.at.copy(at); jx.copy(A.hinge); jx.addScaledVector(along, -jx.dot(along)).normalize(); jy.copy(along).cross(jx); jm.makeBasis(jx, jy, along); J.q.setFromRotationMatrix(jm); };
      orient(A.joints.shoulder, S, up); orient(A.joints.elbow, A.elbow, A.fore); orient(A.joints.wrist, A.wrist, jt1.copy(A.hand).sub(A.wrist).normalize());
      A.dist = A.hand.length();
    };
    A.feed = (lm, now, v) => {
      v = v || {}; const dt = t ? Math.min(0.25, Math.max(0.001, (now - t) / 1000)) : 0.033; t = now;
      // the body turns after the head, slowly; the shoulder is held to it
      const q = v.q || q0; way.set(0, 0, -1).applyQuaternion(q); const hy = Math.atan2(way.x, -way.z);
      if (body === null) body = hy; else { let d = hy - body; d = Math.atan2(Math.sin(d), Math.cos(d)); body += d * Math.min(1, dt * 0.8); }
      fwd.set(Math.sin(body), 0, -Math.cos(body)); side.set(Math.cos(body), 0, Math.sin(body)).multiplyScalar(sgn);
      A.shoulder.set(0, -o.down, 0).addScaledVector(side, o.out).addScaledVector(fwd, -o.back);
      if (!lm || lm.length < 21) { mark('seen', 0, dt); regrade(); if (now - seen > o.lost) { if (A.ok) { T.losses++; lostAt = seen; } A.ok = false; } return A; }
      const k = 2 * Math.tan((((v.across) || 68) * Math.PI) / 360) * (v.zoom > 0 ? v.zoom : 1), an = ((v.turn) || 0) * Math.PI / 180, view = { k, aspect: v.aspect || 0.75, a: an, c: Math.cos(an), s: Math.sin(an) };
      const d = distance(lm, view, v.worlds); if (!(d > 0.05 && d < 3)) { mark('seen', 0, dt); regrade(); return A; }
      mark('seen', 1, dt); readPinch(lm, v.worlds, now, dt); if (!A.ok && lostAt) { T.longestLoss = Math.max(T.longestLoss, Math.round(now - lostAt)); lostAt = 0; } mark('agree', v.worlds ? 1 - spread / 0.5 : 0.5, dt);
      // the palm's middle, as a direction from the eyes in the room
      const mid = { x: (lm[0].x + lm[5].x + lm[9].x + lm[13].x + lm[17].x) / 5, y: (lm[0].y + lm[5].y + lm[9].y + lm[13].y + lm[17].y) / 5 };
      toRay(mid, view, ray).normalize().applyQuaternion(q);
      const mAz = Math.atan2(ray.x, -ray.z), mEl = Math.asin(Math.max(-1, Math.min(1, ray.y))), mLn = Math.log(d);
      meas.copy(ray).multiplyScalar(d);
      const fresh = now - seen > o.lost || az === null; A.looks++;
      if (!fresh) { // too fast to be a hand? then a doubt, until seen twice
        const was = new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).multiplyScalar(Math.exp(lnD));
        const span = Math.max(0.001, (now - seen) / 1000);
        if (meas.distanceTo(was) / span > o.top && doubt < 1) { doubt++; A.doubts++; mark('believed', 0, dt); regrade(); return A; }
      }
      doubt = 0; mark('believed', 1, dt);
      if (!fresh) { const sp = Math.max(0.001, (now - seen) / 1000); let pa = mAz - (az + vAz * sp); pa = Math.atan2(Math.sin(pa), Math.cos(pa)); const off = Math.hypot(pa, mEl - (el + vEl * sp)), s = 1 - Math.max(Math.abs(mLn - lnD) / 0.15, off / 0.05); mark('steady', s, dt); if (s < 0.3) T.jumps++; } /* (beyond where its movement was taking it: 15 percent in distance, or 3 degrees, is no marks) */
      if (fresh) { az = mAz; el = mEl; lnD = mLn; vAz = vEl = 0; }
      else { const span = Math.max(0.001, (now - seen) / 1000); let dAz = mAz - az; dAz = Math.atan2(Math.sin(dAz), Math.cos(dAz));
        const fast = Math.min(1, Math.hypot(dAz, mEl - el) / span / 1.5), kd = 0.55 + 0.4 * fast, kl = 0.18 + 0.25 * fast; /* (direction followed closely, more so when moving; distance smoothed harder) */
        const az0 = az, el0 = el; az += dAz * kd; el += (mEl - el) * kd; lnD += (mLn - lnD) * kl; vAz += ((az - az0) / span - vAz) * 0.4; vEl += ((el - el0) / span - vEl) * 0.4; }
      seen = now; A.ok = true;
      A.hand.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el)).multiplyScalar(Math.exp(lnD));
      fit(); mark('reach', A.stretched ? 0 : 1, dt); regrade();
      return A;
    };
    A.ahead = (s, out) => { if (az === null) return null; const a = az + vAz * s, e = Math.max(-1.5, Math.min(1.5, el + vEl * s)); return (out || new THREE.Vector3()).set(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e)); };
    Object.defineProperty(A, 'seenAt', { get: () => seen });
    A.reset = () => { body = null; az = null; seen = -1e9; doubt = 0; A.ok = false; };
    return A;
  };

  // ---------- sound ----------
  // Every sound is made from tones and filtered noise, so there are no sound files to download. Sounds are placed left
  // or right to match where things are. wake() must be called from a button press, which is when a browser allows sound.
  VRE.sound = function (camera) {
    let ac = null;
    const snd = { on: true, out: null, noise: null, meter: null, n: {} };
    function sndInit() {
      if (snd.out || !ac) return;
      const comp = ac.createDynamicsCompressor();
      snd.out = ac.createGain();
      snd.out.gain.value = 0.7;
      snd.meter = ac.createAnalyser();
      snd.out.connect(comp); comp.connect(snd.meter); snd.meter.connect(ac.destination);
      snd.noise = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
      const d = snd.noise.getChannelData(0);
      for (let k = 0; k < d.length; k++) d[k] = Math.random() * 2 - 1;
    }
    // where a sound sits: -1 hard left to 1 hard right, from the direction of a point in the room
    const panTmp = new THREE.Vector3(), panQ = new THREE.Quaternion();
    const panOf = (pos) => Math.max(-1, Math.min(1, panTmp.copy(pos).applyQuaternion(panQ.copy(camera.quaternion).invert()).normalize().x * 1.6));
    // Where a sound comes from. `pan` is either a number (-1 hard left to 1 hard right), or a place in the room,
    // { x, y, z }: then the sound is put there in 3D (HRTF, which shapes it as your own ears would; the browser's default
    // is a plain left-right balance, so it is asked for by name) and stays there as your head turns, once listen() is
    // called every picture.
    function chain(pan, gain) {
      const g = ac.createGain();
      g.gain.value = gain;
      if (pan && typeof pan === 'object' && ac.createPanner) {
        const p = ac.createPanner();
        p.panningModel = 'HRTF'; p.distanceModel = 'inverse'; p.refDistance = 1.5; p.rolloffFactor = 0.5;
        if (p.positionX) { p.positionX.value = pan.x; p.positionY.value = pan.y; p.positionZ.value = pan.z; } else p.setPosition(pan.x, pan.y, pan.z);
        g.connect(p); p.connect(snd.out);
        snd.placed = (snd.placed || 0) + 1; snd.model = p.panningModel;
        return g;
      }
      if (typeof pan !== 'number') pan = 0;
      if (ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = pan || 0; g.connect(p); p.connect(snd.out); } else g.connect(snd.out);
      return g;
    }
    function tone(type, f0, f1, dur, gain, pan, delay) {
      const t = ac.currentTime + (delay || 0), o = ac.createOscillator(), g = chain(pan, 1);
      o.type = type;
      o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.008); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      o.connect(g); o.start(t); o.stop(t + dur + 0.02);
    }
    function hiss(kind, f0, f1, q, dur, gain, pan, delay) {
      const t = ac.currentTime + (delay || 0), src = ac.createBufferSource(), flt = ac.createBiquadFilter(), g = chain(pan, 1);
      src.buffer = snd.noise; src.loop = true;
      flt.type = kind; flt.Q.value = q;
      flt.frequency.setValueAtTime(f0, t); flt.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
      g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(gain, t + 0.012); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      src.connect(flt); flt.connect(g); src.start(t, Math.random() * 0.5); src.stop(t + dur + 0.02);
    }
    // the listener is the head: call every picture so that placed sounds stay where they are as the head turns
    const lf = new THREE.Vector3(), lu = new THREE.Vector3();
    function listen() {
      if (!ac || !ac.listener) return;
      const L = ac.listener;
      lf.set(0, 0, -1).applyQuaternion(camera.quaternion); lu.set(0, 1, 0).applyQuaternion(camera.quaternion);
      if (L.forwardX) { L.forwardX.value = lf.x; L.forwardY.value = lf.y; L.forwardZ.value = lf.z; L.upX.value = lu.x; L.upY.value = lu.y; L.upZ.value = lu.z; }
      else if (L.setOrientation) L.setOrientation(lf.x, lf.y, lf.z, lu.x, lu.y, lu.z);
    }
    return { snd, sndInit, panOf, tone, hiss, listen, wake() { try { ac = ac || (VRE.host && VRE.host.audio) || new (window.AudioContext || window.webkitAudioContext)(); ac.resume(); } catch (e) {} } /* inside the home screen its sound is used: it is already awake, where a new one would stay silent until a press */, get ac() { return ac; } };
  };

  // ---------- things: telling the objects in the room apart ----------
  // The camera's picture is handed to a small recogniser that runs on the phone itself (Google's object detector,
  // from the same library that finds the hand; nothing is sent anywhere). It knows about eighty everyday things:
  // person, chair, couch, bed, table, tv, laptop, cup, bottle, book, plant, cat, dog and so on. It gives a name, how
  // sure it is, and a box in the picture. From the box, the camera's view across and the way the head is turned, each
  // thing gets a direction in the room, and the directions are remembered: a map of what is where, kept on the phone
  // for the home and the games alike.
  //
  // A look costs tens of milliseconds, in which no picture is drawn. So it is not left running: things.scan(ms) looks
  // every 400 ms for a while (the wearer turns round the room), then stops by itself; the map stays.
  //
  //   const things = VRE.things();                await things.load();        // the recogniser, once
  //   things.scan(20000);                                                     // look round for 20 seconds
  //   things.look(video, now, { yaw, pitch, across, aspect, turn });          // each picture; does nothing unless scanning and due
  //   things.where('tv') -> { name, yaw, pitch, wide, score, n } or null      things.all() -> every thing, surest first
  //   VRE.things.saved() -> the map as last kept on this phone (for a game that only wants to read it)
  //   VRE.things({ share: other })  borrows another one's recogniser instead of fetching a second (1.17.0): one on the
  //                                 phone, not two; give that other one detMin, the faintest sighting either will take
  VRE.things = function (o) {
    o = o || {};
    const KEY = o.key || 'vrThings', MODEL = o.model || 'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite';
    const D2 = Math.PI / 180, T = { on: false, ready: false, loading: false, list: [], map: [], looks: 0, ms: 0, err: '', every: o.every || 400, min: o.min || 0.5, until: 0 };
    let det = null, last = -1e9;
    try { const was = VRE.store.get(KEY, []); if (Array.isArray(was)) T.map = was.filter((m) => m && typeof m.name === 'string' && isFinite(m.yaw) && isFinite(m.pitch)); } catch (e) {}
    T.use = (d) => { det = d; T.ready = !!d; return T; }; // (a recogniser made elsewhere; the checks use a made-up one)
    T.detector = () => { if (det) det.__vreShared = true; return det; }; // (1.17.0: for another VRE.things to borrow; a lent recogniser is marked, see look)
    T.load = async (MP) => {
      if (det || T.loading) return T.ready;
      T.loading = true; T.err = '';
      if (o.share) { // (1.17.0: wait for the other one's recogniser, fetching it if nobody has yet, and use that)
        const S = o.share;
        try { while (S.loading) await new Promise((r) => setTimeout(r, 100)); if (!S.ready) await S.load(MP); det = S.detector(); T.ready = !!det; T.err = det ? '' : S.err || 'no recogniser'; } catch (e) { T.err = String((e && e.message) || e).slice(0, 120); }
        T.loading = false; return T.ready;
      }
      try {
        const base = MP || 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14', mod = await import(base + '/vision_bundle.mjs');
        const fs = await mod.FilesetResolver.forVisionTasks(base + '/wasm');
        det = await mod.ObjectDetector.createFromOptions(fs, { baseOptions: { modelAssetPath: MODEL, delegate: 'GPU' }, runningMode: 'VIDEO', scoreThreshold: o.detMin || T.min, maxResults: o.max || 8 });
        T.ready = true;
      } catch (e) { T.err = String((e && e.message) || e).slice(0, 120); }
      T.loading = false; return T.ready;
    };
    // what the recogniser gave, as plain things: a name, how sure (0 to 1), and a box as parts of the picture
    T.read = (res, vw, vh) => ((res && res.detections) || []).map((d) => {
      const b = d.boundingBox, c = d.categories && d.categories[0]; if (!b || !c || !(vw > 0) || !(vh > 0) || c.score < T.min) return null;
      const x = b.originX / vw, y = b.originY / vh, w = b.width / vw, h = b.height / vh;
      return { name: c.categoryName, score: +c.score.toFixed(2), x, y, w, h, cx: x + w / 2, cy: y + h / 2 };
    }).filter(Boolean);
    // where a thing in the picture is, as angles off the camera's own axis: across is the picture's view from side to
    // side in degrees, aspect its height over its width, turn a quarter-turn of the picture (rotation lock)
    T.dir = (thing, across, aspect, turn) => {
      const k = 2 * Math.tan(((across || 68) * D2) / 2); let dx = (thing.cx - 0.5) * k, dy = (0.5 - thing.cy) * k * (aspect || 0.75);
      if (turn) { const a = turn * D2, c = Math.cos(a), s2 = Math.sin(a), ox = dx; dx = ox * c - dy * s2; dy = ox * s2 + dy * c; }
      return { yaw: Math.atan(dx), pitch: Math.atan(dy), wide: Math.atan(thing.w * k) };
    };
    const apart = (a, b) => Math.hypot((((a.yaw - b.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * Math.cos(a.pitch), a.pitch - b.pitch);
    // remember what was seen: the same name within 20 degrees is the same thing, seen again (its place is eased
    // towards the new sighting); otherwise it is another one of them. Four of a kind at most, forty things in all.
    T.note = (list, view) => {
      const v = view || {};
      (list || []).forEach((th) => {
        const d = T.dir(th, v.across, v.aspect, v.turn), at = { yaw: (v.yaw || 0) + d.yaw, pitch: (v.pitch || 0) + d.pitch };
        const same = T.map.filter((m) => m.name === th.name), near = same.find((m) => apart(m, at) < 20 * D2);
        if (near) { const k = 0.3, dy = ((at.yaw - near.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI; near.yaw += dy * k; near.pitch += (at.pitch - near.pitch) * k; near.wide += (d.wide - near.wide) * k; near.score = Math.max(near.score, th.score); near.n++; }
        else if (same.length < 4 && T.map.length < 40) T.map.push({ name: th.name, yaw: at.yaw, pitch: at.pitch, wide: d.wide, score: th.score, n: 1 });
      });
      return T.map;
    };
    T.scan = (ms) => { T.on = true; T.until = performance.now() + (ms || 20000); return T; };
    T.stop = () => { if (!T.on) return; T.on = false; T.keep(); if (o.onDone) o.onDone(T); };
    T.keep = () => { try { VRE.store.set(KEY, T.map.map((m) => ({ name: m.name, yaw: +m.yaw.toFixed(3), pitch: +m.pitch.toFixed(3), wide: +m.wide.toFixed(3), score: m.score, n: m.n }))); } catch (e) {} };
    T.forget = () => { T.map = []; T.list = []; T.keep(); };
    // each picture: does nothing unless a scan is on, the recogniser is ready, the camera has a picture and a look is due
    T.look = (video, now, view) => {
      if (!T.on) return null;
      if (performance.now() > T.until) { T.stop(); return null; }
      if (!det || !video || video.readyState < 2 || !video.videoWidth || now - last < T.every) return null;
      last = now; const t0 = performance.now();
      let ts = now; if (det.__vreShared) { if (det.__vreT != null && now <= det.__vreT) ts = det.__vreT + 1; det.__vreT = ts; } /* (1.17.0: a recogniser lent to another must be asked at ever later times, or it refuses; one not lent is asked at now, as before) */
      try { T.list = T.read(det.detectForVideo(video, ts), video.videoWidth, video.videoHeight); } catch (e) { T.err = String((e && e.message) || e).slice(0, 120); return null; }
      T.ms = performance.now() - t0; T.looks++;
      T.note(T.list, Object.assign({ aspect: video.videoHeight / video.videoWidth }, view));
      return T.list;
    };
    T.all = () => T.map.slice().sort((a, b) => b.n * b.score - a.n * a.score);
    T.where = (name) => T.all().find((m) => m.name === name) || null;
    return T;
  };
  VRE.things.saved = (key) => { try { const m = VRE.store.get(key || 'vrThings', []); return Array.isArray(m) ? m : []; } catch (e) { return []; } };

  window.VRE = VRE;
})();
