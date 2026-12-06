// VR engine for tbirdpower3000's phone VR games (Google Cardboard, 2015).
// The parts every game shares, taken out of Skeet VR and Fruit Slicer VR, where the same code used to be kept twice:
//   VRE.mirror / VRE.subdivide   the two rules of repetition: the two eyes, and the picture split into parts
//   VRE.store            saved settings and rounds (this browser only)
//   VRE.qr()             the QR code on a setup page
//   VRE.screen()         the drawing surface, with its resolution lowered while frames run slow
//   VRE.lens()           fitting each eye's picture to the viewer's lenses
//   VRE.textPlane / VRE.drawText   signs made of text, in the scene
//   VRE.OneEuro / VRE.med3         the filters that steady a hand
//   VRE.Motion           the atlas's tracker for a moving hand: lead on fast moves, more smoothing on a jittery still one
//   VRE.camera()         opening the rear camera (the player's choice of lens, 60 pictures a second, recovery)
//   VRE.lensChoice()     the Auto / Fisheye / Regular choice on a setup page
//   VRE.hands()          the hand finder (graphics chip first, processor if not; looking at part of the picture)
//   VRE.head()           which way the head is turned, from the phone's motion sensors (new in v2, taken out of Skeet VR)
//   VRE.angle() VRE.sizeAt()   sizes by angle: how much of the view a thing covers (new in v2)
//   VRE.pinch()          thumb to index, steady against one-off sightings (new in v2)
//   VRE.pointer()        look and pinch: a ring where you aim, hover, pick, drag, hold; resting the ring when no hand is seen (new in v2)
//   VRE.windows()        floating windows that can be moved, sized and closed, and remember where they were left (new in v2)
//   VRE.readApps() VRE.loadApps() VRE.home()   the home screen of icons, from apps.json (new in v2)
//   VRE.passthrough() VRE.skyTexture()   the room through the camera, blended with a scene (new in v2)
//   VRE.shell()          all of the above set up and run in the right order, for a page that is a few lines (new in v2)
//   VRE.paint()          a sheet to draw on in the room: the ring or the hand is the brush, a pinch puts it down (2.24.0)
//   VRE.video()          a YouTube video on a screen in the room, one player an eye; a profile of what is watched, kept as text; what plays next (2.17.0, moved out of the home page)
//   VRE.steady() VRE.glide() VRE.handGuard()   steady, continuous hand control: cleaned sightings, gliding movement, false input refused
//   VRE.lookGate()       when to look for the hand: never a repeated time, at most so many times a second, fewer when the view is slow
//   VRE.fileStore()      large data files kept in the phone's own store after the first download
//   VRE.recorder()       keeps what the hand finder saw during play (points, no picture), for tuning against a real hand
//   VRE.sound()          tones and noise, placed left or right
// It is a plain script with no build step. three.js must be loaded before it. Each game loads this file from the
// folder v1. Additions that leave existing parts working as they did (1.1, 1.2, ...) are made here in place and reach
// every game on its next load; a change that would break a game goes in a new folder (v2) that games move to one by one.
(function () {
  'use strict';
  if (!window.THREE) { console.error('vr-engine: three.js must be loaded first'); return; }
  const $ = (id) => document.getElementById(id);
  const D = Math.PI / 180;
  const VRE = { version: '2.99.14', v2: true };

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

  // =====================================================================================================================
  // v2: the spatial home. Look and pinch, floating windows, a home screen of icons, a see-through mode.
  // What a phone in a browser cannot do, and so what this does not try: it cannot see your eyes, so the middle of
  // your view stands in for where you are looking (a small ring marks it); and it cannot tell where you are standing,
  // only which way you are turned, so things stay put as your head turns but cannot hold their place as you walk.
  // =====================================================================================================================

  // ---------- sizes by angle ----------
  // In a viewer what matters is how much of your view a thing covers, not how many pixels: a target must cover at least
  // 3 degrees to be picked comfortably with the head. A thing w wide at distance d covers 2 atan(w / 2d).
  VRE.angle = (w, d) => (2 * Math.atan(w / (2 * d))) / D;   // degrees covered by a width w seen from d away
  VRE.sizeAt = (deg, d) => 2 * d * Math.tan((deg * D) / 2); // the width that covers deg degrees from d away
  VRE.MIN_TARGET_DEG = 3;
  // Words follow the same rule, and the sums matter. Through a 2015 Cardboard an iPhone's screen is 237 points to the
  // unit of tangent, so at the middle of the view one degree is about 4 pixels drawn at 1 pixel a point, 8 at 2, and
  // 12 at the screen's full 3. Words need about 20 pixels of height to read with ease, and the lens fitting softens
  // them a little more. Tried on the phone, 28 Nov: 1.4 degrees was hard to read, then 1.75 degrees was "still
  // unreadable", both drawn at 2 or under. So words are 2.3 degrees tall or more, and the home screen is drawn at 3.
  VRE.TEXT_DEG = 2.3;
  // keeps a picture of words sharp when it is seen at a slant or made smaller
  VRE.sharp = (tex) => { tex.anisotropy = VRE.aniso || 1; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; return tex; };

  // ---------- the pinch ----------
  // Thumb tip to index tip, measured against the hand's own size so it reads the same near and far. It closes below
  // `on` and opens above `off` (two levels, so it cannot flutter at one), and a change must be seen twice running, so a
  // single odd sighting neither pinches nor lets go. The hand can be anywhere the camera sees it, low by the waist too.
  // coast: a pinch that is being held rides through a short loss of the hand (a missed look or two, a blurred
  // picture) for this many thousandths of a second before it is let go. Without it one missed look ended a drag
  // and cancelled a pick. The big hand-tracking kits do the same; the cost is that a hand really taken away
  // counts as letting go a fifth of a second late. An open hand that is lost is not held: only a pinch is.
  // (2.79.0) The rule itself now lives in the shared engine, VRE.pinchSense, which also measures each hand's pinches and,
  // when Pinch learns my hand is on, learns them. Given no `side`, it is the plain fixed rule it always was.
  VRE.pinch = function (opts) {
    return VRE.pinchSense(Object.assign({ twice: 2, coast: 200 }, opts || {}));
  };
  // ---------- look and pinch ----------
  // The head aims, the hand acts. A ring in the middle of the view shows where you are aiming; whatever it rests on
  // lights up (hover), and a pinch picks it. The hand need not point at anything.
  //   - A target is a flat patch on an object: half-width hw and half-height hh in the object's own units, or round.
  //   - The target is LOCKED when the pinch begins: the pick goes to what was lit at that moment, wherever the head has
  //     drifted to by the time the fingers open (pinching nudges the head; the training page showed what that costs).
  //   - Pinch and let go: pick. Pinch and move the hand, or turn the head (or both): drag (for targets that can be
  //     moved: a window's bar or corner, a tile, a model). Pinch and hold still:
  //     "more" for the target, or, on empty space for a second, straight ahead is set again.
  //   - No hand seen for three seconds: resting the ring on a target for a second picks it instead (the ring fills).
  //     A thing that can only be dragged is picked up that way and put down by holding the head still.
  //   - press() is the viewer's button or a tap on the screen: it picks what is lit.
  // const pointer = VRE.pointer({ camera, sound, onRecenter, onPick });
  //   const t = pointer.add({ object, hw, hh, round, on: { hover(bool), select(hit), hold(), dragStart(), drag(d), dragEnd() } })
  //   pointer.update(now, { pinch, seen, at })   every picture, after the head has been applied; at: where the hand
  //                                            is in the camera's picture ({ x, y }, 0 to 1), for dragging by hand
  //   pointer.handView = () => ({ across, w, h, turn })   what the camera's picture covers (the home sets it)
  VRE.pointer = function (o) {
    const camera = o.camera;
    const HOLD_MS = 800, EMPTY_HOLD_MS = 1000, DRAG_DEG = 2.5, NO_HAND_MS = 3000, DWELL_MS = 1000, STICK = 1.15, BELIEF_TAU = 0.6;
    // Four of these can be changed on the phone (the home's Tuning window, VRE.tune, a later part): each is asked for
    // at the moment it is used, and is the number written here when nothing was changed or that part is not there.
    const tuned = (key, normal) => (VRE.tune ? VRE.tune.get(key) : normal), holdMs = () => tuned('hold', HOLD_MS), dwellMs = () => tuned('rest', DWELL_MS), approachDeg = () => tuned('brought', APPROACH_DEG), handGain = () => tuned('move', HAND_GAIN);
    // Dragging by hand (2.54.0; the owner: "I want hand tracking to work better for moving and enlarging windows").
    // While a pinch holds a thing, the hand's move since the pinch began is added to the head's turn: a window's bar
    // moves the window, its corner sizes it, a tile is carried, a model is turned. It is the hand's move, not where it
    // is, so it works wherever the camera sees the hand, low at the waist included, and the arm never has to be raised.
    // The move is measured at the knuckle of the middle finger, which closing the fingers hardly shifts, eased (the
    // finder's places tremble), and turned into degrees of the camera's view; HAND_GAIN times that is how far the thing
    // goes (a hand moved across a tenth of a 100-degree picture, a few centimetres, moves a window 15 degrees).
    // A move of HAND_DRAG_DEG of the camera's view (about 5 cm at arm's length) starts a drag, as DRAG_DEG of the head's
    // turn does: well over what the knuckle shifts as the fingers close, so a pinch meant to open a tile does not carry it.
    // A drag the hand starts then goes from where the hand is, so nothing jumps by the move it took to start it.
    // A sighting that jumps HAND_JUMP of the picture in one go (the finder took the other hand) moves nothing: the start is moved with it.
    const HAND_GAIN = 1.5, HAND_DRAG_DEG = 5, HAND_JUMP = 0.15, hs = { x: 0, y: 0, ok: false }, h0 = { x: 0, y: 0, ok: false };
    const handDeg = () => {
      if (!h0.ok || !hs.ok) return [0, 0];
      const V = (api.handView && api.handView()) || {}, across = V.across || 68, asp = V.w > 0 && V.h > 0 ? V.h / V.w : 0.75;
      let dx = (hs.x - h0.x) * across, dy = -(hs.y - h0.y) * across * asp; /* (down the picture is down the view) */
      if (V.turn) { const t = V.turn * D, c = Math.cos(t), s2 = Math.sin(t), ox = dx; dx = ox * c - dy * s2; dy = ox * s2 + dy * c; } /* (a picture taken a quarter-turned, as with rotation lock: the same turn the paint brush makes) */
      return [dx, dy];
    };
    const P = {
      targets: [], hover: null, hit: null, lock: null, lockHit: null, down: false, drag: false, held: false, t0: 0,
      mode: 'pinch', lastSeen: -1e9, dwellOn: null, dwellT: 0, beliefOn: false, belief: [], beliefT: 0, spent: null, cool: 0, carry: null, fill: 0, seen: false,
      picks: 0, misses: 0,
    };
    const fwd = new THREE.Vector3(), f0 = new THREE.Vector3(), org = new THREE.Vector3(), a = new THREE.Vector3(), b = new THREE.Vector3(), inv = new THREE.Matrix4();
    // Resting the ring picks a thing only if the ring was BROUGHT to it. With the tiles in rows of four, straight ahead
    // is a gap little over a degree wide, and a head that is merely held still sways across a tile's edge (the QC
    // review, 30 Nov 2026: with no hand in view, Paint or Room measure opened themselves seconds after Start). So a
    // crossing counts only if the ring is at least APPROACH_DEG from where it pointed nine tenths of a second before:
    // a turn of the head, however slow and careful (three degrees a second is enough), and not sway.
    const APPROACH_DEG = 2.5, trail = [];
    // (2.53.0) The turn is measured from where the ring pointed nine tenths of a second before it came onto the thing,
    // and is checked again at every picture for ARM_WINDOW_MS after that, not only at the moment it came on. A slow,
    // careful turn (under three degrees a second, or with Brought set high) that carries on into the thing now counts
    // once it has turned far enough in all; sway that stays near the edge still does not. The QC review, 30 Nov 2026:
    // before this, a turn too slow at the moment of crossing was never counted until the ring left and came back.
    // But a turn only counts while it goes one way: once the ring has come back towards where it started by more than
    // BACK_DEG, it is sway, and nothing is armed until the ring comes onto a thing afresh. (Without this, a head swaying
    // a degree and a quarter each way could reach two and a half degrees from one end of its sway to the other.)
    const ARM_WINDOW_MS = 2500, BACK_DEG = 0.6, fromV = new THREE.Vector3();
    const startFrom = (now) => {
      let k = -1; for (let i = 0; i < trail.length; i++) { if (now - trail[i].t >= 900) k = i; else break; } if (k < 0) return -1; /* (-1: no picture that old yet; 0: it came here but turned back on the way; 1: it came one way) */
      fromV.copy(trail[k].v); let max = 0;
      for (let i = k + 1; i <= trail.length; i++) { const d = (i < trail.length ? trail[i].v : fwd).angleTo(fromV) / D; if (d > max) max = d; else if (d < max - BACK_DEG) return 0; }
      P.fromMax = max; return 1;
    };
    // which part of a thing the ring is on, for things with parts (a window's switches, the paint sheet's tools)
    const zoneNow = () => (P.hover && P.hover.on.zone ? P.hover.on.zone(P.hit) : '');
    const yawOf = (v) => Math.atan2(v.x, -v.z), pitchOf = (v) => Math.asin(Math.max(-1, Math.min(1, v.y)));
    let yaw0 = 0, pitch0 = 0, stillSince = 0, stillRef = new THREE.Vector3();

    // the ring: one thing in the scene, seen by both eyes (the mirror rule does the rest). It sits at the distance of
    // whatever it rests on, so the two eyes agree about where it is.
    const ring = new THREE.Group();
    const mat = (c, op) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: op, depthTest: false, depthWrite: false });
    const outer = new THREE.Mesh(new THREE.RingGeometry(0.0075, 0.0105, 40), mat(0xe9eef5, 0.9));
    const fillM = new THREE.Mesh(new THREE.CircleGeometry(0.0075, 32), mat(0xffd88a, 0.95));
    const dot = new THREE.Mesh(new THREE.CircleGeometry(0.0016, 12), mat(0xe9eef5, 0.9));
    [outer, fillM, dot].forEach((m) => { m.renderOrder = 60; ring.add(m); });
    fillM.scale.setScalar(0.001);
    camera.add(ring);
    const REST = 1.5;
    ring.position.set(0, 0, -REST); ring.scale.setScalar(REST);

    const shown = (obj) => { for (let x = obj; x; x = x.parent) if (!x.visible) return false; return true; };
    function cast() {
      camera.getWorldPosition(org);
      camera.getWorldDirection(fwd);
      let best = null, bs = Infinity, bx = 0, by = 0, bp = -1;
      for (const t of P.targets) {
        if (t.off || !shown(t.object)) continue;
        inv.copy(t.object.matrixWorld).invert();
        a.copy(org).applyMatrix4(inv); b.copy(org).add(fwd).applyMatrix4(inv).sub(a);
        if (Math.abs(b.z) < 1e-9) continue;
        const s = -a.z / b.z;
        if (!(s > 0)) continue;
        const x = a.x + b.x * s, y = a.y + b.y * s, k = t === P.hover ? STICK : 1; // what is lit keeps the ring a little past its edge
        if (!(t.round ? Math.hypot(x, y) <= t.hw * k : Math.abs(x) <= t.hw * k && Math.abs(y) <= t.hh * k)) continue;
        // where two things lie one over the other, a control (a window's bar, dot or corner) comes before an icon, and an
        // icon before a window's panel; among equals, the nearer one, with what is already lit holding on a little
        const pri = t.pri || 0;
        if (pri > bp || (pri === bp && s < bs + (t === P.hover ? 0.02 : 0))) { best = t; bs = s; bx = x; by = y; bp = pri; }
      }
      return best ? { t: best, s: bs, x: bx, y: by } : null;
    }
    const tick = (f) => { if (o.sound && o.sound.snd.on && o.sound.ac) o.sound.tone('sine', f, f * 0.98, 0.05, 0.12, 0); };
    function setHover(h) {
      const t = h ? h.t : null;
      if (t !== P.hover) {
        if (P.hover && P.hover.on.hover) P.hover.on.hover(false);
        P.hover = t;
        if (t && t.on.hover) t.on.hover(true);
        if (t) tick(880);
        P.dwellOn = null; P.spent = null;
      }
      P.hit = h ? { x: h.x, y: h.y, s: h.s } : null;
      if (t && t.on.move) t.on.move(P.hit);
    }
    function pick(t, hit) {
      if (t) { P.picks++; tick(1320); if (t.on.select) t.on.select(hit || P.hit); } else P.misses++;
      if (o.onPick) o.onPick(t, hit);
    }
    const dragInfo = () => { const hd = P.down ? handDeg() : [0, 0], g = handGain() * D; return { dyaw: ((yawOf(fwd) - yaw0 + Math.PI * 3) % (Math.PI * 2)) - Math.PI + hd[0] * g, dpitch: pitchOf(fwd) - pitch0 + hd[1] * g, yaw: yawOf(fwd), pitch: pitchOf(fwd), hand: hd }; }; /* (hand: the hand's own move, in degrees of the camera's view) */
    function begin() { f0.copy(fwd); yaw0 = yawOf(fwd); pitch0 = pitchOf(fwd); h0.x = hs.x; h0.y = hs.y; h0.ok = hs.ok; }

    const api = {
      state: P, ring,
      // the view has jumped of itself: what the ring was brought to is forgotten, and nothing is armed for ms
      settle(ms) { P.armedT = null; P.armed = false; P.dwellOn = null; P.fromT = 0; P.belief.length = 0; P.noArm = performance.now() + (ms || 1500); },
      // (2.82.0) rest by belief: off, a rest starts again whenever the ring leaves the thing; on, it adds up (see the rest block)
      belief(on) { if (on != null) { P.beliefOn = !!on; P.belief.length = 0; } return !!P.beliefOn; },
      add(t) { t.on = t.on || {}; if (t.hh == null) t.hh = t.hw; P.targets.push(t); return t; },
      remove(t) { const i = P.targets.indexOf(t); if (i >= 0) P.targets.splice(i, 1); if (P.hover === t) setHover(null); if (P.lock === t) { P.lock = null; P.down = false; } if (P.carry === t) P.carry = null; },
      // how many degrees of the view a target covers (its smaller side), from where the camera is
      degOf(t) { t.object.getWorldPosition(a); camera.getWorldPosition(b); const s = new THREE.Vector3().setFromMatrixScale(t.object.matrixWorld).x; return VRE.angle(2 * Math.min(t.hw, t.hh) * s, a.distanceTo(b)); },
      press() { cast(); pick(P.hover, P.hit); },
      // resting the ring to pick, with no hand in view: on or off, at any time (2.54.0: a switch in the home's Settings). Off,
      // only a pinch or the viewer's button picks; a rest that was filling stops at once.
      dwell(on) { if (on != null) { o.allowDwell = !!on; if (!on) { P.dwellOn = null; P.fill = 0; } } return o.allowDwell !== false; },
      // let go of whatever a pinch had hold of, without picking it (the two-hand stretch takes the pinch over)
      cancel() { if (!P.down) return; P.down = false; if (P.drag && P.lock && P.lock.on.dragEnd) P.lock.on.dragEnd(); P.lock = null; P.drag = false; P.held = false; P.fill = 0; },
      update(now, inp) {
        const pinch = !!(inp && inp.pinch), seen = !!(inp && inp.seen), at = inp && inp.at;
        if (seen && at && isFinite(at.x) && isFinite(at.y)) { if (!hs.ok) { hs.x = at.x; hs.y = at.y; hs.ok = true; } else if (Math.hypot(at.x - hs.x, at.y - hs.y) > HAND_JUMP) { h0.x += at.x - hs.x; h0.y += at.y - hs.y; hs.x = at.x; hs.y = at.y; } else { hs.x += (at.x - hs.x) * 0.5; hs.y += (at.y - hs.y) * 0.5; } } else if (!seen) hs.ok = false; /* (where the hand is, eased) */
        if (seen) P.lastSeen = now;
        P.seen = seen;
        P.mode = o.allowDwell !== false && now - P.lastSeen > NO_HAND_MS ? 'dwell' : 'pinch';
        const h = cast();
        if (!trail.length || now - trail[trail.length - 1].t > 80) { const q = trail.length > 20 ? trail.shift() : { t: 0, v: new THREE.Vector3() }; q.t = now; q.v.copy(fwd); trail.push(q); } /* (where the ring has been pointing, twelve times a second, for the last second and a half) */
        // Resting the ring picks a thing only if the ring was brought to it: the ring crossed onto a thing that was
        // already there. A thing that appears under a ring that is already resting (the tile straight ahead when the
        // room first shows, tiles coming back when a window closes, a window opening) is not picked: on the phone
        // (29 Nov 2026) the tile straight ahead at Start, the video screen, launched itself every time.
        //   - "already there": in view before the ring came onto it (by a few pictures: 150 ms). A thing that appears
        //     under the ring is lit in the very picture it appears, so the two moments coincide;
        //   - it is remembered by which thing it was, so slipping off its edge and back changes nothing;
        //   - when the view jumps of itself (straight ahead set again, a game handing back, the room first
        //     appearing) nothing can be armed for a while, and what was armed is forgotten: see settle().
        // (An earlier rule judged by how fast the head was turning. It let a tile launch after a game, after Recenter
        // and while the viewer was still being seated, and missed a slow, careful approach: the QC bot's review.)
        if (P.updAt == null) api.settle(3000); else if (now - P.updAt > 1000) api.settle(1500); // (first picture; or back after a pause)
        P.updAt = now;
        for (let i = 0; i < P.targets.length; i++) { const t = P.targets[i]; if (shown(t.object)) { if (!t.since) t.since = now; } else t.since = 0; }
        const was = P.hover;
        if (!P.down && !P.carry) setHover(h);
        else P.hit = h && h.t === (P.lock || P.carry) ? { x: h.x, y: h.y, s: h.s } : P.hit;
        if (P.hover !== was) { // the ring came onto a thing that was already there: brought far enough, it is armed now, as before; coming one way but not yet far enough, it is watched for a while
          P.fromT = 0;
          if (P.hover && now > (P.noArm || 0) && P.hover.since && now - P.hover.since > 150) { const way = startFrom(now); if (way >= 0 && fwd.angleTo(fromV) / D >= approachDeg()) P.armedT = P.hover; else if (way === 1) P.fromT = now; }
        }
        if (P.hover && P.fromT && P.armedT !== P.hover) { const d = fwd.angleTo(fromV) / D; if (d > P.fromMax) P.fromMax = d; else if (d < P.fromMax - BACK_DEG) P.fromT = 0; /* (turned back: sway) */ }
        if (P.hover && P.fromT && P.armedT !== P.hover && now - P.fromT <= ARM_WINDOW_MS && fwd.angleTo(fromV) / D >= approachDeg()) P.armedT = P.hover; /* (2.44.1: and it was brought there by a turn of the head, not by the head's own sway: see APPROACH_DEG; 2.53.0: checked for a while, not only at the crossing) */
        if (P.armedT && !shown(P.armedT.object)) P.armedT = null;
        P.armed = !!P.hover && P.armedT === P.hover;
        P.fill = 0;
        if (pinch && !P.down) { // the pinch begins: what is lit now is what it is for
          P.down = true; P.lock = P.hover; P.lockHit = P.hit; P.drag = false; P.held = false; P.t0 = now; begin();
          if (P.carry) { if (P.carry.on.dragEnd) P.carry.on.dragEnd(); P.carry = null; }
        } else if (pinch && P.down) {
          if (!h0.ok && hs.ok) { h0.x = hs.x; h0.y = hs.y; h0.ok = true; } /* (the hand was not yet placed when the pinch began: its move counts from now) */
          const hd = handDeg(), moved = fwd.angleTo(f0) / D, handMoved = Math.hypot(hd[0], hd[1]), L = P.lock, still = moved < DRAG_DEG && handMoved < HAND_DRAG_DEG;
          if (!P.drag && L && L.on.drag && !still) { P.drag = true; if (handMoved >= HAND_DRAG_DEG) { h0.x = hs.x; h0.y = hs.y; } if (L.on.dragStart) L.on.dragStart(); } /* (2.54.0: a drag the hand started goes from where the hand is now, so it does not jump; the head's turn counts from the pinch, as it always has) */
          if (P.drag) L.on.drag(dragInfo());
          else if (!P.held && still) {
            const need = L ? holdMs() : EMPTY_HOLD_MS;
            P.fill = Math.min(1, (now - P.t0) / need);
            if (now - P.t0 >= need) { P.held = true; if (L) { if (L.on.hold) L.on.hold(); } else if (o.onRecenter) o.onRecenter(); }
          }
        } else if (!pinch && P.down) { // the fingers open (or the hand was lost, and then nothing is picked)
          P.down = false;
          if (P.drag) { if (P.lock.on.dragEnd) P.lock.on.dragEnd(); }
          else if (!P.held && seen) pick(P.lock, P.lockHit);
          P.lock = null; P.drag = false;
        } else if (P.mode === 'dwell') {
          if (P.carry) { // being carried by the head: put down when the head has been still for a second
            P.carry.on.drag(dragInfo());
            if (fwd.angleTo(stillRef) / D > 1.2) { stillRef.copy(fwd); stillSince = now; }
            P.fill = Math.min(1, (now - stillSince) / dwellMs());
            if (now - stillSince >= dwellMs()) { if (P.carry.on.dragEnd) P.carry.on.dragEnd(); P.carry = null; P.cool = now + 1200; }
          } else if (P.beliefOn) {
            // (2.82.0, from the hand-control research: adding up the evidence for each thing over a rest picked more
            // surely and sooner than a timer that starts again, in a study of resting the eyes on targets, GI 2021.)
            // Each thing rested on keeps a belief: the thing under the ring adds to it as it stays, and every belief
            // fades (over BELIEF_TAU seconds). The pick comes when a belief reaches the level that a steady rest reaches
            // in exactly the Rest to pick time, so a steady rest picks when it always did, and a wobble off the thing for
            // a moment costs a little, not the whole rest. It grows only on a thing that is armed (brought there by a
            // turn of the head), as before: a still head opens nothing.
            const B = P.belief, dt = Math.min(0.1, Math.max(0, (now - (P.beliefT || now)) / 1000)), fade = Math.exp(-dt / BELIEF_TAU), z = zoneNow(); P.beliefT = now;
            for (let i = B.length - 1; i >= 0; i--) { B[i].v *= fade; if (B[i].v < 0.004 || !shown(B[i].t.object)) B.splice(i, 1); }
            if (P.hover && P.armed && P.hover.dwell !== false && (P.hover !== P.spent || z !== P.spentZone) && now > P.cool) {
              let b = null; for (let i = 0; i < B.length; i++) if (B[i].t === P.hover && B[i].zone === z) b = B[i];
              if (!b && B.length < 8) { b = { t: P.hover, zone: z, v: 0 }; B.push(b); }
              if (b) b.v += dt;
            }
            const mark = BELIEF_TAU * (1 - Math.exp(-dwellMs() / 1000 / BELIEF_TAU)); let lead = null; for (let i = 0; i < B.length; i++) if (!lead || B[i].v > lead.v) lead = B[i];
            P.fill = lead && lead.t === P.hover ? Math.min(1, lead.v / mark) : 0;
            if (lead && lead.v >= mark && lead.t === P.hover && lead.zone === z) {
              const t = P.hover; B.length = 0;
              P.spent = t; P.spentZone = z; P.cool = now + 600; P.beliefPicks = (P.beliefPicks || 0) + 1;
              if (t.on.drag && !t.on.select) { P.carry = t; begin(); stillRef.copy(fwd); stillSince = now; if (t.on.dragStart) t.on.dragStart(); }
              else pick(t, P.hit);
            }
          } else if (P.hover && P.armed && P.hover.dwell !== false && (P.hover !== P.spent || zoneNow() !== P.spentZone) && now > P.cool) {
            if (P.dwellOn !== P.hover || zoneNow() !== P.dwellZone) { P.dwellOn = P.hover; P.dwellZone = zoneNow(); P.dwellT = now; } /* (a rest is on one part of a thing: moving to another part of the same window starts a new one) */
            P.fill = Math.min(1, (now - P.dwellT) / dwellMs());
            if (now - P.dwellT >= dwellMs()) {
              const t = P.hover;
              P.spent = t; P.spentZone = zoneNow(); P.dwellOn = null; P.cool = now + 600; // the ring must leave and come back before it picks the same thing again
              if (t.on.drag && !t.on.select) { P.carry = t; begin(); stillRef.copy(fwd); stillSince = now; if (t.on.dragStart) t.on.dragStart(); }
              else pick(t, P.hit);
            }
          } else P.dwellOn = null;
        }
        // the ring: on the thing it rests on, gold while that thing is lit, filling as a hold or a rest runs
        const d = P.hit && (P.hover || P.lock || P.carry) ? Math.max(0.3, P.hit.s * 0.985) : REST;
        ring.position.z = -d; ring.scale.setScalar(d);
        const lit = !!(P.hover || P.lock || P.carry);
        outer.material.color.setHex(lit ? 0xffd88a : P.mode === 'dwell' ? 0x9fb0c6 : seen ? 0x7fc8ff : 0xe9eef5);
        outer.scale.setScalar(P.down ? 0.8 : 1);
        fillM.scale.setScalar(Math.max(0.001, P.fill));
      },
    };
    return api;
  };

  // ---------- floating windows ----------
  // A window is a flat panel of frosted glass about a metre and a half away, drawn from a canvas. Under it is a bar:
  // pinch the bar and move your hand (or turn your head), and the window goes with it, keeping its distance and turning to face you.
  // Beside the bar, a dot closes it and a corner makes it larger or smaller. Windows stay where they are put while your
  // head turns; they are never fixed to your head. (They cannot stay behind as you walk: the phone cannot tell.)
  // At most four are open; opening a fifth closes the one used longest ago. Where each was left is remembered.
  // const wins = VRE.windows({ scene, camera, pointer, sound, key: 'myLayout' });
  //   const w = wins.open({ id, title, w, h, draw(ctx, W, H, win), spots: [{ id, x, y, w, h, label, select(win), slide(frac, win) }] })
  //   w.redraw()  w.close()   wins.list   wins.layout()
  //   wins.onDrop = (w) => {}   wins.onOpen = (w) => {}   told when a window is let go by its bar, and when one opens (the second screen uses both)
  VRE.windows = function (o) {
    const R = o.R || 1.5, MAX = o.max || 4, key = o.key || 'vrWindows', scene = o.scene, camera = o.camera, pointer = o.pointer; let NEAR = o.near || R; /* (near: the distance windows float at. They are drawn for R; nearer, they are made smaller in step, so they fill the same angle and only their depth changes) */
    const list = [], saved = store.get(key, {});
    const INK = '#e9eef5', GOLD = '#ffd88a', F = (w, px) => (VRE.type ? VRE.type.font(w, px) : w + ' ' + px + 'px system-ui, sans-serif'); // (the lettering comes from VRE.type: one face, two weights)
    const fwd = new THREE.Vector3();
    const rr = (x, a, b, w, h, r) => { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); };
    const save = () => { const out = {}; Object.keys(saved).forEach((k) => (out[k] = saved[k])); list.forEach((w) => (out[w.id] = { yaw: +(w.yaw / D).toFixed(1), pitch: +(w.pitch / D).toFixed(1), s: +w.s.toFixed(2), open: true })); Object.assign(saved, out); store.set(key, saved); };
    const glyph = (size, drawFn) => { // a small flat sign (the bar, the dot, the corner), drawn once
      const c = document.createElement('canvas'); c.width = c.height = 128;
      const x = c.getContext('2d'); drawFn(x);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size[0], size[1]), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, depthWrite: false, opacity: 0.75 }));
      m.renderOrder = 31;
      return m;
    };
    function place(w) { // on a ball round you, R away, facing you
      w.g.position.set(Math.sin(w.yaw) * Math.cos(w.pitch) * NEAR, Math.sin(w.pitch) * NEAR, -Math.cos(w.yaw) * Math.cos(w.pitch) * NEAR);
      w.g.lookAt(0, 0, 0);
      w.g.scale.setScalar((w.s * NEAR) / R);
      w.g.updateMatrixWorld(true);
    }
    function paint(w) {
      const { c, x } = w, W = c.width, H = c.height;
      x.clearRect(0, 0, W, H);
      // the same glass as the tiles, thicker: a window carries small words, so it lets less of the room through
      const T = VRE.style.win; // (the colours, corners and rim come from the style in use: see VRE.styles)
      rr(x, 3, 3, W - 6, H - 6, T.rad);
      const g = x.createLinearGradient(0, 0, 0, H);
      g.addColorStop(0, T.body[0]); g.addColorStop(1, T.body[1]); // dark enough that light words stand clear of whatever is behind
      x.fillStyle = g; x.fill();
      x.save(); x.clip(); if (T.sheen) { const sheen = x.createLinearGradient(0, 0, 0, Math.min(H * 0.4, 260)); sheen.addColorStop(0, 'rgba(255,255,255,' + T.sheen + ')'); sheen.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = sheen; x.fillRect(0, 0, W, Math.min(H * 0.4, 260)); } x.restore();
      const rim = x.createLinearGradient(0, 0, 0, H); rim.addColorStop(0, T.rim[0]); rim.addColorStop(0.4, T.rim[1]); rim.addColorStop(1, T.rim[2]);
      rr(x, 4, 4, W - 8, H - 8, Math.max(2, T.rad - 1)); x.lineWidth = 3; x.strokeStyle = rim; x.stroke();
      x.fillStyle = T.ink; x.font = F(600, 54); x.textAlign = 'left'; x.textBaseline = 'middle';
      x.fillText(w.title, 34, 44);
      x.fillStyle = T.rule; x.fillRect(28, 76, W - 56, 2);
      x.save(); x.translate(0, 84);
      if (w.spec.draw) w.spec.draw(x, W, H - 84, w);
      (w.spec.spots || []).forEach((sp) => { // the parts of the window that can be picked
        if (sp.hide && sp.hide(w)) return; /* (2.78.0: a part put away for now, as the buttons of a menu that is not the one open: not drawn, and not picked) */
        const hot = w.hot === sp;
        rr(x, sp.x, sp.y, sp.w, sp.h, Math.min(30, T.rad, sp.h / 2));
        x.fillStyle = hot ? T.hot[0] : T.spot[0]; x.fill();
        x.lineWidth = hot ? 4 : 2; x.strokeStyle = hot ? T.hot[1] : T.spot[1]; x.stroke();
        if (sp.slide) { // a slider: a track with a knob at its value
          const v = Math.max(0, Math.min(1, sp.value ? sp.value(w) : 0));
          x.fillStyle = 'rgba(127,200,255,0.55)'; rr(x, sp.x + 6, sp.y + sp.h / 2 - 5, (sp.w - 12) * v, 10, 5); x.fill();
          x.fillStyle = T.ink; x.beginPath(); x.arc(sp.x + 6 + (sp.w - 12) * v, sp.y + sp.h / 2, Math.min(18, sp.h / 2 - 4), 0, 7); x.fill();
        }
        if (sp.paint) sp.paint(x, sp, hot, w); // (a part that draws itself: a picture card, say)
        if (sp.toggle) { // a switch (2.43.0; Norman: show the state, do not spell it): its name on the left, and on the right a track with a knob, lit and to the right when on
          const on = !!sp.toggle(w), tw = 96, th = 52, tx = sp.x + sp.w - tw - 22, ty = sp.y + (sp.h - th) / 2;
          rr(x, tx, ty, tw, th, th / 2); x.fillStyle = on ? T.hot[1] : 'rgba(255,255,255,0.14)'; x.fill(); x.lineWidth = 2; x.strokeStyle = on ? T.hot[1] : T.spot[1]; x.stroke();
          x.fillStyle = on ? '#10141f' : T.ink; x.beginPath(); x.arc(on ? tx + tw - th / 2 : tx + th / 2, ty + th / 2, th / 2 - 7, 0, 7); x.fill();
          x.fillStyle = T.ink; x.textAlign = 'left'; x.textBaseline = 'middle'; x.font = F(500, 52); const room = sp.w - tw - 62, nw = x.measureText(sp.name || '').width; if (nw > room) x.font = F(500, Math.max(40, Math.floor((52 * room) / nw))); /* (a name too long is set smaller, never squeezed sideways) */ x.fillText(sp.name || '', sp.x + 24, sp.y + sp.h / 2 + 2);
        }
        if (sp.label && !sp.toggle) { x.fillStyle = T.ink; x.font = F(600, 52); x.textAlign = 'center'; x.textBaseline = 'middle'; const words = typeof sp.label === 'function' ? sp.label(w) : sp.label, room = sp.w - 22, wide = sp.slide ? 0 : x.measureText(words).width; if (wide > room) x.font = F(600, Math.max(42, Math.floor((52 * room) / wide))); /* (2.78.0: words too long for their button are set smaller, never run over its edge) */ x.fillText(words, sp.x + sp.w / 2, sp.y + sp.h / 2 + (sp.slide ? -sp.h / 2 - 34 : 3)); }
      });
      x.restore();
      w.tex.needsUpdate = true;
    }
    function spotAt(w, hit) { // the part of the window under the ring, from where the ring is on the panel
      if (!hit) return null;
      const px = (hit.x / w.w + 0.5) * w.c.width, py = (0.5 - hit.y / w.h) * w.c.height - 84;
      return (w.spec.spots || []).find((sp) => !(sp.hide && sp.hide(w)) && px >= sp.x && px <= sp.x + sp.w && py >= sp.y && py <= sp.y + sp.h) || null;
    }
    const frac = (w, sp, hit) => Math.max(0, Math.min(1, ((hit.x / w.w + 0.5) * w.c.width - sp.x - 6) / (sp.w - 12)));
    function close(w, quiet) {
      const i = list.indexOf(w);
      if (i < 0) return;
      list.splice(i, 1);
      w.targets.forEach((t) => pointer.remove(t));
      scene.remove(w.g);
      w.tex.dispose();
      saved[w.id] = Object.assign(saved[w.id] || {}, { yaw: +(w.yaw / D).toFixed(1), pitch: +(w.pitch / D).toFixed(1), s: +w.s.toFixed(2), open: false });
      store.set(key, saved);
      if (w.spec.onGone) { try { w.spec.onGone(w); } catch (e) {} } /* (2.52.0: called however the window went, closed by its dot or cleared away with the rest (closeAll is quiet and skips onClose): for what a window put in the room and must take out again) */
      if (!quiet && w.spec.onClose) w.spec.onClose(w);
    }
    const api = {
      list, R, MAX, place, save,
      restyle() { list.forEach(paint); }, // (the style was changed: every open window is painted again in it)
      get NEAR() { return NEAR; },
      near(n) { NEAR = n || R; list.forEach(place); return NEAR; }, /* (move every window to this distance, now and from here on; nothing: back to R) */
      // Words in a window, at a size that can be read through the lenses (60 pixels: 2.3 degrees at this distance),
      // wrapped to the window's width. Give it the lines or paragraphs; it gives back where the words ended.
      text(x, W, lines, opt) {
        const px = (opt && opt.px) || 60, left = (opt && opt.x) || 34, width = (opt && opt.w) || W - left - 34;
        let y = (opt && opt.y) || 12;
        x.fillStyle = (opt && opt.color) || VRE.style.win.ink; x.textAlign = 'left'; x.textBaseline = 'top'; x.font = F(500, px);
        (Array.isArray(lines) ? lines : [lines]).forEach((para) => {
          let line = '';
          String(para).split(' ').forEach((wd) => { if (line && x.measureText(line + ' ' + wd).width > width) { x.fillText(line, left, y); y += px * 1.22; line = wd; } else line = line ? line + ' ' + wd : wd; });
          x.fillText(line, left, y); y += px * 1.22 + ((opt && opt.gap) || 0);
        });
        return y;
      },
      layout: () => store.get(key, {}),
      get: (id) => list.find((w) => w.id === id) || null,
      closeAll() { list.slice().forEach((w) => close(w, true)); },
      open(spec) {
        let w = api.get(spec.id);
        if (w) { w.used = performance.now(); return w; }
        if (list.length >= MAX) close(list.slice().sort((p, q) => p.used - q.used)[0]); // the one used longest ago makes room
        const ww = spec.w || 0.9, hh = spec.h || 0.6, PX = spec.px || 1000; // (px: the window's drawing points to a metre; fewer makes everything on it larger)
        const c = document.createElement('canvas'); c.width = Math.round(ww * PX); c.height = Math.round(hh * PX);
        const tex = VRE.sharp(new THREE.CanvasTexture(c));
        const panel = new THREE.Mesh(new THREE.PlaneGeometry(ww, hh), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
        panel.renderOrder = 30;
        const g = new THREE.Group();
        g.add(panel);
        w = { id: spec.id, title: spec.title || '', spec, w: ww, h: hh, c, x: c.getContext('2d'), tex, g, panel, targets: [], hot: null, used: performance.now(), yaw: 0, pitch: -8 * D, s: 1,
          redraw() { paint(w); }, close() { close(w); } };
        // where it opens: where it was left, or straight ahead of where you are looking now and a little below eye level
        const was = saved[spec.id];
        if (was && typeof was.yaw === 'number') { w.yaw = was.yaw * D; w.pitch = (was.pitch || 0) * D; w.s = Math.max(0.6, Math.min(1.8, was.s || 1)); }
        else {
          camera.getWorldDirection(fwd);
          w.yaw = Math.atan2(fwd.x, -fwd.z);
          const near = (y) => list.some((q) => Math.abs(((q.yaw - y + Math.PI * 3) % (Math.PI * 2)) - Math.PI) < 24 * D);
          for (let k = 1; near(w.yaw) && k <= 6; k++) w.yaw += (k % 2 ? 1 : -1) * k * 38 * D; // not on top of another window
        }
        // the bar, the dot that closes, the corner that sizes
        // The three handles under a window, made larger and made to say what they are (2.40.0; the owner, 29 Nov 2026:
        // "I haven't figured how to use the pinch controls to manipulate the windows"). Rest the ring on one and a line
        // of words appears beneath: what it is for and what to do. The cross closes; the long bar moves; the corner sizes.
        const tip = VRE.textPlane(1.0, 0.225, 800, 180); tip.position.set(0, -hh / 2 - 0.27, 0); /* (two lines: what it is, in large letters, and what to do) */ tip.renderOrder = 31; tip.visible = false;
        const lit = (m, words) => (on) => { m.material.opacity = on ? 1 : 0.8; m.scale.setScalar(on ? 1.12 : 1); if (on) VRE.drawText(tip, words); tip.visible = on; w.tip = on ? words.join(': ') : ''; };
        const bar = glyph([0.46, 0.1], (x) => { x.fillStyle = 'rgba(9,14,27,0.85)'; rr(x, 2, 30, 124, 68, 34); x.fill(); x.strokeStyle = INK; x.lineWidth = 5; x.stroke(); x.fillStyle = INK; rr(x, 26, 56, 76, 16, 8); x.fill(); });
        bar.position.set(0, -hh / 2 - 0.08, 0);
        const dotM = glyph([0.1, 0.1], (x) => { x.fillStyle = INK; x.beginPath(); x.arc(64, 64, 52, 0, 7); x.fill(); x.strokeStyle = '#070b14'; x.lineWidth = 12; x.lineCap = 'round'; x.beginPath(); x.moveTo(42, 42); x.lineTo(86, 86); x.moveTo(86, 42); x.lineTo(42, 86); x.stroke(); });
        dotM.position.set(-0.33, -hh / 2 - 0.08, 0);
        const corner = glyph([0.12, 0.12], (x) => { x.fillStyle = 'rgba(9,14,27,0.85)'; x.beginPath(); x.arc(64, 64, 58, 0, 7); x.fill(); x.strokeStyle = INK; x.lineWidth = 5; x.stroke(); x.lineWidth = 12; x.lineCap = 'round'; x.beginPath(); x.moveTo(40, 40); x.lineTo(88, 88); x.moveTo(88, 60); x.lineTo(88, 88); x.lineTo(60, 88); x.moveTo(40, 68); x.lineTo(40, 40); x.lineTo(68, 40); x.stroke(); });
        corner.position.set(ww / 2 + 0.01, -hh / 2 - 0.02, 0);
        g.add(tip);
        g.add(bar, dotM, corner);
        let y0 = 0, p0 = 0, s0 = 1;
        // the patches that can be picked are larger than what is drawn, so each covers 3 degrees or more
        w.targets.push(pointer.add({ object: bar, hw: 0.23, hh: 0.055, kind: 'bar', pri: 2, win: w, on: {
          hover: lit(bar, ['Move', 'pinch, move your hand, let go']), dragStart() { y0 = w.yaw; p0 = w.pitch; w.used = performance.now(); },
          drag(d) { w.yaw = y0 + d.dyaw; w.pitch = Math.max(-50 * D, Math.min(50 * D, p0 + d.dpitch)); place(w); }, dragEnd() { if (api.onDrop) api.onDrop(w); save(); } } })); /* (onDrop, 2.56.0: the second screen takes a window let go on it) */
        w.targets.push(pointer.add({ object: dotM, hw: 0.06, round: true, kind: 'close', pri: 2, win: w, on: { hover: lit(dotM, ['Close', 'pinch']), select() { close(w); } } }));
        w.targets.push(pointer.add({ object: corner, hw: 0.065, hh: 0.065, kind: 'size', pri: 2, win: w, on: {
          hover: lit(corner, ['Size', 'pinch; right or down to grow']), dragStart() { s0 = w.s; }, drag(d) { w.s = Math.max(0.6, Math.min(1.8, s0 * Math.exp((d.dyaw - d.dpitch) * 1.6))); place(w); }, dragEnd: save } }));
        w.targets.push(pointer.add({ object: panel, hw: ww / 2, hh: hh / 2, kind: 'panel', win: w, dwell: true, on: {
          zone(hit) { const sp = spotAt(w, hit); return sp ? 's' + (w.spec.spots || []).indexOf(sp) : ''; }, /* (each switch or button is its own place to rest the ring on) */
          hover(on) { if (!on && w.hot) { w.hot = null; paint(w); } },
          move(hit) { const sp = spotAt(w, hit); if (sp !== w.hot) { w.hot = sp; paint(w); } },
          select(hit) { const sp = spotAt(w, hit); w.used = performance.now(); if (!sp) return; if (sp.slide) sp.slide(frac(w, sp, hit), w); else if (sp.select) sp.select(w); paint(w); },
        } }));
        list.push(w);
        if (api.onOpen) api.onOpen(w); /* (2.56.0: the second screen, when it is up, gives a new window a place on it) */
        scene.add(g);
        place(w);
        paint(w);
        save();
        // it comes in softly, over a fifth of a second by the clock (a thing that pops into a moving view is easily missed)
        { const t0 = performance.now(), mats = [panel, bar, dotM, corner].map((m) => [m.material, m.material.opacity]);
          mats.forEach((r) => { r[0].opacity = 0; }); w.fadeIn = 0;
          const step = () => { const f = Math.min(1, (performance.now() - t0) / 200); w.fadeIn = f; if (list.indexOf(w) < 0) return; mats.forEach((r) => { r[0].opacity = r[1] * f; }); if (f < 1) requestAnimationFrame(step); };
          requestAnimationFrame(step); }
        if (o.sound && o.sound.snd.on && o.sound.ac) o.sound.tone('sine', 520, 780, 0.12, 0.14, { x: w.g.position.x, y: w.g.position.y, z: w.g.position.z });
        return w;
      },
    };
    return api;
  };

  // ---------- the list of apps ----------
  // apps.json is a list of { name, icon, kind, url or app, color }: kind "page" opens a web page (a game), kind "window"
  // opens a window that the page itself provides, named by `app`. An entry that is not right is left out with a warning,
  // and the rest still load: adding an app never needs a change to the code.
  VRE.readApps = function (json) {
    const apps = [], skipped = [];
    (Array.isArray(json) ? json : json && Array.isArray(json.apps) ? json.apps : []).forEach((e, i) => {
      const why = !e || typeof e !== 'object' ? 'not an entry'
        : typeof e.name !== 'string' || !e.name.trim() ? 'no name'
        : e.kind !== 'page' && e.kind !== 'window' ? 'kind must be "page" or "window"'
        : e.kind === 'page' && (typeof e.url !== 'string' || !/^(https:\/\/|\.{0,2}\/|[\w-]+[\w./-]*(\?|#|$))/.test(e.url) || /^\s*javascript:/i.test(e.url)) ? 'a page needs a url (https, or a path on this site)'
        : e.kind === 'window' && (typeof e.app !== 'string' || !e.app) ? 'a window needs an app name'
        : '';
      if (why) { skipped.push({ index: i, name: e && e.name, why }); try { console.warn('apps.json: entry ' + i + ' left out (' + why + ')'); } catch (x) {} return; }
      // options (2.76.0): a game's own choices, shown on its card so they are made before it starts. Each is kept in the phone's storage under
      // the name the game itself reads: { key, label, default } is a switch (on or off); with choices: [[value, words], ...] it is one of a few.
      const options = (Array.isArray(e.options) ? e.options : []).filter((q) => q && typeof q.key === 'string' && /^[A-Za-z][A-Za-z0-9]{2,40}$/.test(q.key) && typeof q.label === 'string' && q.label.trim()).slice(0, 6).map((q) => { /* (at most six: three rows of two; four until 2.80.0) */
        const choices = Array.isArray(q.choices) ? q.choices.filter((c) => Array.isArray(c) && typeof c[0] === 'string' && c[0].length <= 20 && typeof c[1] === 'string' && c[1].trim()).slice(0, 4).map((c) => [c[0], c[1].trim().slice(0, 18)]) : null;
        return choices && choices.length > 1 ? { key: q.key, label: q.label.trim().slice(0, 14), choices, def: choices.some((c) => c[0] === q.default) ? q.default : choices[0][0] } : { key: q.key, label: q.label.trim().slice(0, 18), def: q.default === true }; });
      apps.push({ options, direct: e.direct === true, /* direct: picked, it opens at once, with no card first */ inside: e.inside === true, about: typeof e.about === 'string' ? e.about.trim().slice(0, 90) : '', name: e.name.trim().slice(0, 24), icon: typeof e.icon === 'string' && e.icon ? [...e.icon].slice(0, 2).join('') : e.name.trim()[0].toUpperCase(), kind: e.kind, url: e.url, app: e.app, color: /^#[0-9a-f]{6}$/i.test(e.color || '') ? e.color : '#35507a', group: typeof e.group === 'string' && /^[a-z]{1,12}$/.test(e.group) ? e.group : '' /* (group: which set of tiles it sits with on a home that groups them; left out, a page goes with the games and a window with the tools) */ });
    });
    return { apps, skipped };
  };
  VRE.loadApps = async function (url) {
    try { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(r.status); return VRE.readApps(await r.json()); }
    catch (e) { try { console.warn('apps.json could not be read: ' + (e && e.message)); } catch (x) {} return { apps: [], skipped: [], failed: true }; }
  };
  // the address a game is opened at from the home screen: it is told where it was opened from, so it can offer the way back
  VRE.fromHome = (url) => url + (url.includes('?') ? '&' : '?') + 'from=home';

  // ---------- the home screen ----------
  // Round icons on a gentle curve a metre and a half away, a little below eye level. Each covers about 7 degrees, with
  // 11 degrees from one to the next, so the ring cannot rest on two at once. Look at one and pinch: a game opens as its
  // own page; a window app opens a window.
  // const home = VRE.home({ scene, pointer, apps, onPage(url, app), onWindow(app) });   home.show(true / false)
  // With shape: 'tile' each app is a card in place of a round icon: its sign over its name, 15 degrees wide and 10.5
  // tall, three to a row, the name in letters over 2 degrees tall.
  VRE.home = function (o) {
    const TILE = o.shape === 'tile';
    const R = o.R || 1.5, PER_ROW = o.perRow || (TILE ? 3 : 4), STEP = (TILE ? 16.2 : 11) * D, ROW = (TILE ? 11.6 : 11.5) * D, TOP = (o.pitch != null ? o.pitch : -1) * D, ICON = VRE.sizeAt(7, R) / 2;
    const TW = VRE.sizeAt(15, R), TH = VRE.sizeAt(10.5, R), LIFT0 = o.lift || 0; let LIFT = LIFT0; /* (lift: if given, the tile aimed at comes this far towards you, in metres: real depth, seen by the two eyes. The home sets it from a button in Settings: api.setLift) */
    const card = (app) => {
      // a tile carries only what can be read at a glance: its sign, and its name in letters over two degrees tall
      const c = document.createElement('canvas'); c.width = 600; c.height = 420;
      const x = c.getContext('2d'), rr = (a, b, w, h, r) => { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); };
      // Glass, as far as a phone can afford it (2.31.0; after Apple's and Google's guidance for things that float in a
      // room: see-through before solid, round before square, a light rim and a soft shadow for depth). The room is not
      // blurred behind it: that would be a second pass over the camera's picture at every frame. It is tinted, lit from
      // above and rimmed, and the words carry their own faint shadow so they stand clear of a bright room.
      // (the colours, corners, rim and shadow come from the style in use: see VRE.styles)
      const T = VRE.style.tile, IN = T.inset || 16, CW = 600 - IN * 2, CH = 420 - IN * 2 - 6, RAD = T.rad, tint = VRE.styleTint(app);
      const BOX = { a: IN, b: IN, w: CW, h: CH, r: RAD, rr }, TL = VRE.tileLayers; /* (2.65.0: the tile's ground in more layers: 27-tile.js) */
      if (TL) TL.contact(x, T, BOX);
      x.save(); x.shadowColor = T.shadow[0]; x.shadowBlur = T.shadow[1]; x.shadowOffsetY = T.shadow[2]; rr(IN, IN, CW, CH, RAD); x.fillStyle = T.shadow[3]; x.fill(); x.restore();
      const body = T.body(app), g = x.createLinearGradient(0, IN, 0, IN + CH);
      g.addColorStop(0, body[0]); g.addColorStop(1, body[1]);
      rr(IN, IN, CW, CH, RAD); x.fillStyle = g; x.fill();
      if (T.sheen) { x.save(); x.clip(); const sheen = x.createLinearGradient(0, IN, 0, IN + CH * 0.5); sheen.addColorStop(0, 'rgba(255,255,255,' + T.sheen + ')'); sheen.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = sheen; x.fillRect(IN, IN, CW, CH * 0.5); x.restore(); }
      if (TL) TL.under(x, app, T, BOX, T.layout === 'big' ? IN + CH * 0.40 : 108);
      { const rc = T.rimApp ? [tint, tint, tint] : T.rim, rim = x.createLinearGradient(0, IN, 0, IN + CH); rim.addColorStop(0, rc[0]); rim.addColorStop(0.5, rc[1]); rim.addColorStop(1, rc[2]);
        x.save(); if (T.glow) { x.shadowColor = tint; x.shadowBlur = T.glow; } rr(IN + 2, IN + 2, CW - 4, CH - 4, Math.max(2, RAD - 2)); x.lineWidth = T.rimW; x.strokeStyle = rim; x.stroke(); x.restore(); }
      if (TL) TL.over(x, T, BOX);
      if (T.layout === 'big') { // the sign leads, large; the name follows, one size and one weight for every tile
        const key = VRE.icons ? VRE.icons.keyOf(app) : '', cy = IN + CH * 0.40;
        if (T.badge && VRE.badge) VRE.badge.draw(x, app, 300, cy, 160, T.badge); /* (2.62.0: the sign in layers, with a halo and its own shadow: 26-badge.js) */ else if (!key || !VRE.icons.draw(x, key, 300, cy, T.iconSize || 1.4, T.icon(app), T.iconW)) { x.fillStyle = T.glyph; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = (/[\u0000-\u00ff]/.test(app.icon[0]) ? '700 120px ' : '120px ') + 'system-ui, sans-serif'; x.fillText(app.icon, 300, cy + 6); } // (an app with no drawing of ours keeps its own sign)
        const FACE2 = VRE.type ? VRE.type.stack : 'system-ui, sans-serif', AW2 = CW - 44, nm = T.short ? T.short(app.name) : app.name;
        x.font = T.nameWeight + ' ' + T.nameSize + 'px ' + FACE2;
        const wd2 = x.measureText(nm).width, px2 = wd2 > AW2 ? Math.max(44, Math.floor((T.nameSize * AW2) / wd2)) : T.nameSize; // (only a name too long even when shortened is set smaller)
        c.fit = px2; c.icon = key; c.label = nm; c.face = T.nameWeight + ' ' + FACE2; x.font = T.nameWeight + ' ' + px2 + 'px ' + FACE2; if (VRE.type) VRE.type.track(x, -0.01);
        x.fillStyle = T.text; x.textAlign = 'center'; x.textBaseline = 'middle'; x.shadowColor = T.textShadow; x.shadowBlur = 6; x.shadowOffsetY = 2;
        x.fillText(nm, 300, IN + CH * 0.81); x.shadowColor = 'transparent'; if (VRE.type) VRE.type.track(x, 0);
        return VRE.sharp(new THREE.CanvasTexture(c));
      }
      if (T.badge && VRE.badge) VRE.badge.draw(x, app, 300 + (T.nameShift || 0), 108, T.badge.size || 156, T.badge); /* (2.62.0: the sign as a badge in layers, standing off the tile: 26-badge.js) */
      else {
        x.fillStyle = T.disc(app); x.beginPath(); x.arc(300, 116, 72, 0, 7); x.fill();
        if (T.discHi) { const hi = x.createRadialGradient(276, 88, 6, 300, 116, 72); hi.addColorStop(0, 'rgba(255,255,255,' + T.discHi + ')'); hi.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = hi; x.fill(); }
        if (T.discRing || T.discApp) { x.save(); if (T.discApp && T.glow) { x.shadowColor = tint; x.shadowBlur = T.glow * 0.7; } x.lineWidth = T.discApp || 3; x.strokeStyle = T.discApp ? tint : T.discRing; x.stroke(); x.restore(); }
        x.fillStyle = T.glyph; x.textAlign = 'center'; x.textBaseline = 'middle';
        x.font = (/[\u0000-ÿ]/.test(app.icon[0]) ? '700 84px ' : '84px ') + 'system-ui, sans-serif'; x.fillText(app.icon, 300, 122);
      }
      x.fillStyle = T.text; x.textAlign = 'center'; x.textBaseline = 'middle';
      /* the name, in a size that fits: never squeezed sideways (a long single word is set smaller, down to 60) */
      const FACE = VRE.type ? VRE.type.stack : 'system-ui, sans-serif', AW = CW - 56 - (T.nameShift || 0) * 2, NX = 300 + (T.nameShift || 0) /* (2.70.0: a page with a margin writes its name to the right of it) */, WT = VRE.type && VRE.type.hand && VRE.type.hand.on ? '400 ' : '600 '; /* (2.68.0: the hand face's one weight) */ /* (names in semibold: the heaviest weight filled in and ran together through the lenses) */
      x.font = WT + '84px ' + FACE;
      const words = app.name.split(' '); let l1 = '', l2 = '';
      words.forEach((wd) => { if (!l2 && x.measureText((l1 + ' ' + wd).trim()).width < AW) l1 = (l1 + ' ' + wd).trim(); else l2 = (l2 + ' ' + wd).trim(); });
      const widest = Math.max(x.measureText(l1).width, x.measureText(l2).width), px = Math.max(60, Math.min(84, Math.floor((84 * AW) / Math.max(1, widest))));
      c.fit = px; c.face = WT + FACE; x.font = WT + px + 'px ' + FACE;
      x.shadowColor = T.textShadow; x.shadowBlur = 8; x.shadowOffsetY = 2;
      x.fillText(l1, NX, l2 ? 252 : 292, AW + 30); if (l2) x.fillText(l2, NX, 252 + px * 1.06, AW + 30);
      x.shadowColor = 'transparent';
      return VRE.sharp(new THREE.CanvasTexture(c));
    };
    // what you are aiming at wears an outline (after Google's guidance for glasses: an outline says "this one" more
    // plainly than a change of size, and the name on the tile does not move). One picture, shared by every tile.
    let rimTex = null;
    const outlineTex = () => {
      if (rimTex) return rimTex;
      const c = document.createElement('canvas'); c.width = 600; c.height = 420;
      const x = c.getContext('2d'), IN = VRE.style.tile.inset || 16, CW = 600 - IN * 2, CH = 420 - IN * 2 - 6, RAD = VRE.style.tile.rad, OL = VRE.style.tile.outline;
      x.beginPath(); x.moveTo(IN + RAD, IN); x.arcTo(IN + CW, IN, IN + CW, IN + CH, RAD); x.arcTo(IN + CW, IN + CH, IN, IN + CH, RAD); x.arcTo(IN, IN + CH, IN, IN, RAD); x.arcTo(IN, IN, IN + CW, IN, RAD); x.closePath();
      x.shadowColor = OL[1]; x.shadowBlur = 12; x.lineWidth = 9; x.strokeStyle = OL[0]; x.stroke();
      return (rimTex = VRE.sharp(new THREE.CanvasTexture(c)));
    };
    const g = new THREE.Group(), icons = [];
    o.scene.add(g);
    const disc = (app) => {
      const c = document.createElement('canvas'); c.width = c.height = 256;
      const x = c.getContext('2d'), gr = x.createRadialGradient(96, 80, 20, 128, 128, 128);
      gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.12, app.color); gr.addColorStop(1, '#0b1424');
      x.fillStyle = gr; x.beginPath(); x.arc(128, 128, 120, 0, 7); x.fill();
      x.lineWidth = 6; x.strokeStyle = 'rgba(233,238,245,0.55)'; x.stroke();
      x.fillStyle = '#ffffff'; x.textAlign = 'center'; x.textBaseline = 'middle';
      x.font = (/[\u0000-ÿ]/.test(app.icon[0]) ? '700 120px ' : '120px ') + 'system-ui, sans-serif';
      x.fillText(app.icon, 128, 136);
      return new THREE.CanvasTexture(c);
    };
    // Moving them about (movable: true, with a key to remember the order under). Pinch a tile and turn your head: it
    // comes with you. Let go and it settles into the nearest place on the grid, and the tile that was there takes the
    // place it left. A pinch without a turn of the head is still a pick. The order is kept on this phone.
    const MOVE = !!o.movable, orderKey = o.key || 'vrHomeOrder';
    if (MOVE) { const saved = store.get(orderKey, []); if (Array.isArray(saved) && saved.length) o.apps = o.apps.slice().sort((a, b) => { const x = saved.indexOf(a.name), y = saved.indexOf(b.name); return (x < 0 ? 1e3 : x) - (y < 0 ? 1e3 : y); }); }
    // Groups (2.43.0; the design pass, after Mueller-Brockmann's grids and the Gestalt rule that like things sit
    // together): o.groups = [{ id, label }, ...] sets the tiles out group by group, each under its own small heading,
    // each group's tiles in a row of their own (wrapping at o.groupRow, four to begin with). A tile's group is the one
    // its app names, or by its kind: a page goes with the first group, a window with the second. Tiles are moved about
    // within their own group. With no groups given, the tiles fill one grid as before.
    const GROUPS = Array.isArray(o.groups) && o.groups.length ? o.groups : null, G_ROW = o.groupRow || 4, HEAD = (o.headDeg || 3.6) * D;
    const groupOf = (app) => { if (!GROUPS) return 0; const k = GROUPS.findIndex((gr) => gr.id === app.group); return k >= 0 ? k : Math.min(GROUPS.length - 1, app.kind === 'page' ? 0 : 1); };
    if (GROUPS) o.apps = o.apps.map((a, k) => [a, k]).sort((p, q) => groupOf(p[0]) - groupOf(q[0]) || p[1] - q[1]).map((p) => p[0]); // (group by group, each in the order it had)
    const SLOTS = [], HEADS = [];
    if (GROUPS) {
      const counts = GROUPS.map((gr, k) => o.apps.filter((a) => groupOf(a) === k).length), rowsOf = (n) => Math.ceil(n / G_ROW);
      const total = counts.reduce((t, n) => t + (n ? HEAD + rowsOf(n) * ROW : 0), 0);
      let at = TOP + total / 2; // (the whole block is centred where the plain grid was)
      counts.forEach((n, k) => {
        if (!n) return;
        HEADS.push({ k, label: GROUPS[k].label, pitch: at - HEAD / 2 }); at -= HEAD;
        for (let r = 0; r < rowsOf(n); r++) { const inRow = Math.min(G_ROW, n - r * G_ROW); for (let c = 0; c < inRow; c++) SLOTS.push({ yaw: (c - (inRow - 1) / 2) * STEP, pitch: at - ROW / 2, g: k }); at -= ROW; }
      });
    }
    const rows = Math.ceil(o.apps.length / PER_ROW);
    const slot = (i) => { // where the i-th place on the grid is
      if (GROUPS) return SLOTS[i];
      const r = Math.floor(i / PER_ROW), inRow = Math.min(PER_ROW, o.apps.length - r * PER_ROW), k = i - r * PER_ROW;
      return { yaw: (k - (inRow - 1) / 2) * STEP, pitch: TOP - r * ROW + ((rows - 1) * ROW) / 2 };
    };
    const put = (ic, yaw, pitch) => { ic.yaw = yaw; ic.pitch = pitch; ic.holder.position.set(Math.sin(yaw) * Math.cos(pitch) * R, Math.sin(pitch) * R, -Math.cos(yaw) * Math.cos(pitch) * R); ic.holder.lookAt(0, 0, 0); ic.holder.updateMatrixWorld(true); };
    const api = { moves: 0, locked: false };
    const openOne = (app) => { if (o.onOpen) o.onOpen(app); if (app.kind === 'page') { if (o.onPage) o.onPage(VRE.fromHome(app.url), app); else location.assign(VRE.fromHome(app.url)); } else if (o.onWindow) o.onWindow(app); }; /* (onOpen: told of every app opened, whichever kind: for "Continue") */
    o.apps.forEach((app, i) => {
      const { yaw, pitch } = slot(i);
      const m = new THREE.Mesh(TILE ? new THREE.PlaneGeometry(TW, TH) : new THREE.CircleGeometry(ICON, 48), new THREE.MeshBasicMaterial({ map: TILE ? card(app) : disc(app), transparent: true, depthTest: false, depthWrite: false }));
      m.renderOrder = 25;
      const holder = new THREE.Group();
      holder.position.set(Math.sin(yaw) * Math.cos(pitch) * R, Math.sin(pitch) * R, -Math.cos(yaw) * Math.cos(pitch) * R);
      holder.lookAt(0, 0, 0);
      const label = VRE.textPlane(ICON * 3.6, ICON * 0.86, 432, 104);
      label.position.set(0, -ICON * 1.56, 0);
      VRE.drawText(label, [app.name], { bg: false });
      label.visible = !TILE; // a tile carries its own name
      holder.add(m, label);
      const rimM = TILE ? new THREE.Mesh(new THREE.PlaneGeometry(TW, TH), new THREE.MeshBasicMaterial({ map: outlineTex(), transparent: true, depthTest: false, depthWrite: false })) : null;
      if (rimM) { rimM.renderOrder = 26; rimM.visible = false; holder.add(rimM); }
      g.add(holder);
      const t = o.pointer.add({ object: m, hw: TILE ? TW / 2 : ICON * 1.08, hh: TILE ? TH / 2 : ICON * 1.08, round: !TILE, kind: 'icon', pri: 1, app, on: {
        hover(on) { m.scale.setScalar(on ? (TILE ? (LIFT ? 1 : 1.03) : 1.16) : 1); if (TILE && LIFT) { m.position.z = on ? LIFT : 0; m.updateMatrixWorld(true); } if (rimM) { rimM.visible = on; rimM.scale.setScalar(on && !LIFT ? 1.03 : 1); rimM.position.z = on ? LIFT : 0; } m.material.color.setScalar(on || !TILE ? 1 : 0.92); label.material.opacity = on ? 1 : 0.8; },
        select() { openOne(app); },
      } });
      label.material.opacity = 0.8;
      if (TILE) m.material.color.setScalar(0.92);
      const ic = { app, mesh: m, rim: rimM, holder, target: t, yaw, pitch, slot: i };
      icons.push(ic);
      if (MOVE) {
        let y0 = 0, p0 = 0;
        t.on.dragStart = () => { if (api.locked) return; y0 = ic.yaw; p0 = ic.pitch; m.renderOrder = 27; holder.scale.setScalar(1.12); }; // lifted a little, and drawn over the others
        t.on.drag = (d) => !api.locked && put(ic, y0 + d.dyaw, Math.max(-55 * D, Math.min(55 * D, p0 + d.dpitch)));
        t.on.dragEnd = () => {
          if (api.locked) return;
          m.renderOrder = 25; holder.scale.setScalar(1);
          // the nearest place on the grid; whoever is there swaps with this one
          let best = ic.slot, bd = Infinity;
          for (let j = 0; j < icons.length; j++) { const q = slot(j); if (GROUPS && q.g !== slot(ic.slot).g) continue; /* (a tile stays in its own group) */ const dd = Math.hypot((q.yaw - ic.yaw) * Math.cos(ic.pitch), q.pitch - ic.pitch); if (dd < bd) { bd = dd; best = j; } }
          const other = icons.find((x) => x.slot === best);
          if (other && other !== ic) { other.slot = ic.slot; const q = slot(other.slot); put(other, q.yaw, q.pitch); api.moves++; }
          ic.slot = best;
          const q = slot(best); put(ic, q.yaw, q.pitch);
          store.set(orderKey, icons.slice().sort((a, b) => a.slot - b.slot).map((x) => x.app.name));
          if (o.onMoved) o.onMoved(ic, other && other !== ic ? other : null);
        };
      }
    });
    // each group's heading: small, quiet words above its row
    const headDraw = (m, label) => { const u = m.userData, x = u.x; x.clearRect(0, 0, u.c.width, u.c.height); x.font = VRE.type ? VRE.type.font(600, 62) : '600 62px system-ui, sans-serif'; if (VRE.type) VRE.type.track(x, 0.12); /* (62 of the sign's 90: letters 2.3 degrees tall, the least that reads through the lenses) */ x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = (VRE.style.tile.head || VRE.style.win.ink); x.shadowColor = 'rgba(0,0,0,0.6)'; x.shadowBlur = 6; x.fillText(label.toUpperCase(), u.c.width / 2, u.c.height / 2 + 2); x.shadowColor = 'transparent'; if (VRE.type) VRE.type.track(x, 0); u.tex.needsUpdate = true; u.last = label; }; // (small capitals, spaced out, in the style's own ink: gold is kept for the tile aimed at)
    const heads = HEADS.map((h) => { const m = VRE.textPlane(VRE.sizeAt(22.67, R), VRE.sizeAt(3.4, R), 600, 90); headDraw(m, h.label); m.material.opacity = 0.7; m.renderOrder = 24;
      m.position.set(0, Math.sin(h.pitch) * R, -Math.cos(h.pitch) * R); m.lookAt(0, 0, 0); g.add(m); return { label: h.label, pitch: h.pitch, mesh: m, k: h.k }; });
    Object.assign(api, { heads, groups: GROUPS ? GROUPS.map((gr) => gr.id) : null, groupOf: (app) => (GROUPS ? GROUPS[groupOf(app)].id : '') });
    Object.assign(api, { setLift(v) { icons.forEach((ic) => { if (ic.target.on.hover) ic.target.on.hover(false); }); LIFT = v || 0; return LIFT; }, get lift() { return LIFT; } });
    // the style was changed: every tile's picture is drawn again in it, and the outline with them
    api.restyle = () => { const old = rimTex; rimTex = null; icons.forEach((ic) => { if (!TILE) { const lb = ic.holder.children.find((ch) => ch.userData && ch.userData.c); if (lb) { lb.userData.last = ''; VRE.drawText(lb, [ic.app.name], { bg: false }); } return; } /* (a round icon's name is a sign beneath it: written again, in the lettering now in use) */ const was = ic.mesh.material.map; ic.mesh.material.map = card(ic.app); ic.mesh.material.needsUpdate = true; if (was) was.dispose(); if (ic.rim) { ic.rim.material.map = outlineTex(); ic.rim.material.needsUpdate = true; } }); if (old) old.dispose(); heads.forEach((h) => headDraw(h.mesh, h.label)); };
    api.kit = { head: headDraw, put, card, outline: outlineTex, TW, TH, STEP, ROW, TH_DEG: 10.5 * D, pointer: o.pointer, open: openOne }; /* (what another way of setting the tiles out needs: see 17-wall.js) */
    Object.assign(api, { group: g, icons, R, slot, show(on) { g.visible = on; }, order: () => icons.slice().sort((a, b) => a.slot - b.slot).map((x) => x.app.name) });
    Object.defineProperty(api, 'shown', { get: () => g.visible });
    return api;
  };

  // ---------- a sky to stand in, drawn here ----------
  // One picture of a whole surrounding (twice as wide as tall, the way a world map wraps a globe): dusk above, a soft
  // glow along the horizon, stars, and dark ground. Made by this code, so there is nothing to download.
  VRE.skyTexture = function () {
    const c = document.createElement('canvas'); c.width = 1024; c.height = 512;
    const x = c.getContext('2d'), g = x.createLinearGradient(0, 0, 0, 512);
    g.addColorStop(0, '#04070f'); g.addColorStop(0.38, '#0b1730'); g.addColorStop(0.5, '#2a3f6b'); g.addColorStop(0.505, '#0a1322'); g.addColorStop(1, '#05080f');
    x.fillStyle = g; x.fillRect(0, 0, 1024, 512);
    let s = 11; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 520; i++) { const y = Math.acos(rnd()) / Math.PI * 512 * 0.98, b = 0.35 + rnd() * 0.65; x.fillStyle = `rgba(${220 + (rnd() * 35) | 0},${225 + (rnd() * 30) | 0},255,${b})`; x.fillRect(rnd() * 1024, y, rnd() < 0.12 ? 2 : 1, rnd() < 0.12 ? 2 : 1); }
    x.strokeStyle = 'rgba(127,200,255,0.10)'; x.lineWidth = 1;
    for (let k = 1; k <= 6; k++) { const y = 256 + 256 * (1 - 1 / (1 + k * 0.5)) * 0.9; x.beginPath(); x.moveTo(0, y); x.lineTo(1024, y); x.stroke(); }
    const t = new THREE.CanvasTexture(c);
    return t;
  };

  // ---------- see-through ----------
  // The rear camera's picture behind everything, the same flat picture in both eyes: it shows the room, it does not
  // give it depth. One dial blends three things: the camera as it is (0), the camera dimmed so windows stand out (0.5),
  // and a whole surrounding scene in place of the room (1).
  // The picture is the very video that the hand finder already reads, sent to the graphics chip once a picture; it is
  // never opened or decoded a second time. It is laid out by angle (the camera's view across, in degrees), so a thing
  // straight ahead in the room is straight ahead in the viewer. The widest camera sees more than the eye does through
  // the lenses, so only the middle of its picture ends up in view.
  // const pass = VRE.passthrough({ camera, scene, vid, across: 100 });   pass.set(0..1)   pass.update()  each picture
  VRE.passthrough = function (o) {
    const FAR = 90, camera = o.camera;
    // The camera gives 60 pictures a second; the room behind everything does not need them all. Each one sent to the
    // graphics chip costs time the drawing needs (the phone's report of 28 Nov: 41 pictures a second at home, 97% of
    // them late). So the picture is sent 30 times a second at most, and not at all while the sky covers it.
    const tex = new THREE.Texture(o.vid);
    tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.format = THREE.RGBFormat;
    let sentAt = 0;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, depthTest: false, depthWrite: false }));
    plane.renderOrder = -20; plane.position.z = -FAR; plane.frustumCulled = false;
    camera.add(plane);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(60, 48, 24), new THREE.MeshBasicMaterial({ map: o.sky || VRE.skyTexture(), side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false }));
    sky.renderOrder = -10; sky.frustumCulled = false; sky.scale.x = -1; // seen from inside, so flipped to read the right way round
    o.scene.add(sky);
    const P = { value: 0, across: o.across || 100, base: o.across || 100, w: 0, h: 0, turn: 0, live: false };
    const api = {
      plane, sky, state: P,
      get value() { return P.value; },
      // 0 the room as the camera sees it, 0.5 the room dimmed, 1 the scene in its place
      set(v) {
        P.value = v = Math.max(0, Math.min(1, v));
        const b = v <= 0.5 ? 1 - v * 1.3 : 0.35 * (1 - (v - 0.5) * 2);
        plane.material.color.setScalar(Math.max(0, b));
        sky.material.opacity = v <= 0.5 ? 0 : (v - 0.5) * 2;
        sky.visible = v > 0.5;
        plane.visible = P.live && v < 1;
        if (!P.live) { sky.visible = true; sky.material.opacity = 1; } // no camera: the scene is all there is
        if (P.dark) { sky.visible = false; plane.visible = false; }    // black: neither the room nor the scene, nothing but what floats in it
      },
      // dark(true): a completely black surrounding, for watching a video with nothing else in sight; dark(false): back to the dial's setting
      dark(on) { P.dark = !!on; this.set(P.value); return P.dark; },
      get isDark() { return !!P.dark; },
      get view() { return { across: P.across, w: P.w, h: P.h, turn: P.turn, live: P.live, zoom: P.zoom || 1 }; }, /* (what the camera's picture covers: for placing what is recognised in it) */
      // the camera's view across, in degrees (the widest lens is about 100, the ordinary one about 68), and whether the
      // picture is turned a quarter with the phone (rotation lock)
      update(turnDeg) {
        const vw = o.vid.videoWidth, vh = o.vid.videoHeight, live = !!(vw && vh && o.vid.readyState >= 2);
        if (live !== P.live) { P.live = live; api.set(P.value); }
        const t = performance.now();
        if (live && plane.visible && t - sentAt >= 1000 / (o.perSecond || 30) - 2) { sentAt = t; tex.needsUpdate = true; P.sent = (P.sent || 0) + 1; }
        if (!live || (vw === P.w && vh === P.h && (turnDeg || 0) === P.turn)) return;
        P.w = vw; P.h = vh; P.turn = turnDeg || 0;
        size();
      },
      // across(degrees): a new view across for the camera's picture, laid out again at once. (Why: when the camera
      // zooms in by f, its picture covers 1/f of the angle it did; the picture is then laid over that smaller angle,
      // so the room keeps its size in the viewer instead of swelling. The hand finder and the bird tracker read
      // view.across each picture, so they follow it with no change of their own.)
      across(deg) {
        if (!(deg > 0)) return P.across;
        if (Math.abs(deg - P.across) < 1e-6) return P.across; /* (unchanged: nothing to do) */
        P.across = deg;
        if (P.w && P.h) size(); /* (no picture yet: update() sizes it when the first one comes) */
        return P.across;
      },
      dispose() { camera.remove(plane); o.scene.remove(sky); tex.dispose(); },
    };
    // the picture's size and turn in the view, from the camera's view across (shared by update() and across())
    function size() {
      const vw = P.w, vh = P.h;
      // True size first: the picture as wide as the camera's own view. But the eye sees about 42 degrees up and down
      // through the lens, more than a sideways camera picture is tall, and bands of black above and below spoil it
      // more than a little enlargement does. So it is enlarged just enough to cover the view (P.zoom says by how much;
      // 1 is true size). Turned a quarter with the phone, width and height swap roles.
      // The enlargement is worked out from the angle given at the start (P.base), not from P.across: when across() narrows
      // the angle for a zoomed camera, the picture shrinks with it and the room stays its size (black shows round the
      // smaller picture), rather than being blown up again to cover the view, which would make the room swell.
      const trueW = 2 * FAR * Math.tan((P.across * D) / 2), baseW = 2 * FAR * Math.tan((P.base * D) / 2), cover = 2 * FAR * Math.tan(42 * D), turned = Math.abs(P.turn) === 90;
      const tall = (trueW * vh) / vw, baseTall = (baseW * vh) / vw, need = Math.max(cover / (turned ? baseW : baseTall), cover / (turned ? baseTall : baseW), 1);
      P.zoom = need;
      plane.scale.set(trueW * need, tall * need, 1);
      plane.rotation.z = P.turn * D;
    }
    api.set(o.value != null ? o.value : 0);
    return api;
  };

  // ---------- the floor: lines of equal distance ----------
  // A flat picture has no depth; a floor with lines on it has. The lines here are level sets: each joins the places
  // that are the same distance from something. With a room measured (three or more corners marked at the foot of the
  // walls), that something is the nearest wall: the walls themselves are drawn, and inside them a line every half
  // metre in from the walls, like the contours of a map. With no room measured, it is you: rings every half metre
  // out from where you stand. The lines lie at floor height (your eye height below the eyes), so the two eyes see
  // them running away at their true distances, and what floats in the room is seen to float above a floor.
  // floor.dist(x, z) is the rule itself: inside the marks, how far to the nearest wall; outside them, the same with
  // a minus sign; with no room, how far from you.
  VRE.floor = function (o) {
    const N = o.px || 1024, c = document.createElement('canvas'); c.width = c.height = N;
    const x = c.getContext('2d'), tex = new THREE.CanvasTexture(c); tex.anisotropy = 4;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2; mesh.renderOrder = -5; mesh.frustumCulled = false; mesh.visible = false; o.scene.add(mesh);
    const F = { mesh, canvas: c, h: 1.2, pts: [], ext: 4.2, step: o.step || 0.5, drawn: 0, ms: 0 };
    F.dist = (px, pz) => {
      const P = F.pts; if (P.length < 3) return Math.sqrt(px * px + pz * pz);
      let best = 1e9, inside = false;
      for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
        const a = P[j], b = P[i], ex = b.x - a.x, ez = b.z - a.z, t = Math.max(0, Math.min(1, ((px - a.x) * ex + (pz - a.z) * ez) / (ex * ex + ez * ez || 1)));
        const dx = px - a.x - ex * t, dz = pz - a.z - ez * t, d = dx * dx + dz * dz; if (d < best) best = d;
        if ((a.z > pz) !== (b.z > pz) && px < ((b.x - a.x) * (pz - a.z)) / (b.z - a.z) + a.x) inside = !inside;
      }
      return inside ? Math.sqrt(best) : -Math.sqrt(best);
    };
    F.set = (h, pts) => {
      const t0 = performance.now();
      F.h = h || 1.2; F.pts = (pts || []).map((q) => ({ x: q.x, z: q.z })); const room = F.pts.length >= 3;
      F.ext = room ? Math.min(9, Math.max(1.5, ...F.pts.map((q) => Math.max(Math.abs(q.x), Math.abs(q.z)))) + 0.3) : 4.2;
      const img = x.createImageData(N, N), px = img.data, E = F.ext, S = F.step, SIG = 0.022;
      for (let j = 0; j < N; j++) {
        const wz = ((j + 0.5) / N - 0.5) * 2 * E; // (the top of the picture is straight ahead)
        for (let i = 0; i < N; i++) {
          const wx = ((i + 0.5) / N - 0.5) * 2 * E, d = F.dist(wx, wz), k = (j * N + i) * 4;
          let a = 0, r = 190, g = 222, b = 255;
          if (room) {
            if (d > -0.035) { const m = d - Math.floor(d / S) * S, e = Math.min(m, S - m); a = 0.06 + 0.5 * Math.exp(-(e * e) / (SIG * SIG));
              if (Math.abs(d) < 0.035) { a = 0.9; r = 255; g = 216; b = 138; } } // (the walls themselves, in the gold of the posts)
          } else if (d > 0.45 && d < E - 0.05) { const m = d - Math.floor(d / S) * S, e = Math.min(m, S - m); a = 0.55 * Math.exp(-(e * e) / (SIG * SIG)) * (1 - d / E); } // (rings, fainter further out; none under your feet)
          px[k] = r; px[k + 1] = g; px[k + 2] = b; px[k + 3] = Math.round(a * 255);
        }
      }
      x.putImageData(img, 0, 0); tex.needsUpdate = true;
      mesh.scale.set(2 * E, 2 * E, 1); mesh.position.set(0, -F.h, 0); mesh.updateMatrixWorld(true);
      F.drawn++; F.ms = performance.now() - t0; return F;
    };
    F.show = (on) => { mesh.visible = !!on; };
    return F;
  };

  // ---------- the shell: everything a spatial page needs, in one call ----------
  // Makes the drawing surface, the two eyes and the lens fitting, the head, the sound, the ring and (if asked) the
  // camera and the hand finder, and runs them every picture in the right order: the head first, then the hand, then the
  // ring, then the page's own work, then the drawing. A page built on it is a few lines: what is in the room.
  // const sh = VRE.shell({ hands: true, onFrame(now, dt, sh), onStart(sh), onExit(sh) });
  //   sh.start()   from the Start button's own press (the phone only asks about motion then)
  //   sh.scene, sh.camera, sh.head, sh.pointer, sh.sound, sh.vid, sh.hand { seen, pinch }, sh.info, sh.say(text)
  VRE.shell = function (o) {
    o = o || {};
    const $ = (id) => document.getElementById(id);
    const TOUCH = 'ontouchstart' in window || navigator.maxTouchPoints > 0, Q = new URLSearchParams(location.search);
    const STEREO = Q.has('stereo') ? Q.get('stereo') !== '0' : TOUCH;
    const MP = 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14';
    if (!$('vreStyle')) {
      const st = document.createElement('style'); st.id = 'vreStyle';
      st.textContent = '#vreVr{position:fixed;inset:0;background:#000;overflow:hidden;z-index:50}#vreView{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%)}#vreView canvas{display:block;width:100%;height:100%}' +
        '#vreMid{position:absolute;left:50%;top:0;bottom:0;width:2px;margin-left:-1px;background:rgba(255,255,255,.35);pointer-events:none;z-index:1}#vreBtns{position:absolute;left:50%;bottom:6px;transform:translateX(-50%);display:flex;gap:8px;z-index:3}' +
        '#vreBtns button{font:500 15px system-ui,sans-serif;color:#e9eef5;background:rgba(233,238,245,.14);border:0;border-radius:10px;padding:8px 14px}' +
        '#vreTurn{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;padding:24px;background:rgba(7,11,20,.92);color:#e9eef5;font:1.1rem system-ui,sans-serif;z-index:2}#vreVr [hidden]{display:none!important}#vreVid{position:fixed;left:0;top:0;width:2px;height:2px;opacity:0;pointer-events:none}' +
        '#vreDevBox{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:70;pointer-events:none;display:flex;align-items:flex-end;justify-content:space-around;padding-bottom:9%;box-sizing:border-box}' +
        '#vreWayBox{position:absolute;left:50%;top:50%;transform:translate(-50%,-50%);z-index:75;pointer-events:none;display:flex;align-items:center;justify-content:space-around}' +
        '.vreWay{width:34%;max-width:200px;margin-top:-12%;background:rgba(7,11,20,.88);border:2px solid #ffd88a;border-radius:12px;padding:8px 10px;text-align:center;font:600 12px/1.3 system-ui,sans-serif;color:#e9eef5}.vreWay i{display:block;height:6px;margin-top:6px;border-radius:3px;background:rgba(233,238,245,.2);overflow:hidden}.vreWay i b{display:block;height:100%;width:0;background:#ffd88a}' +
        '.vreDev{width:36%;max-width:190px;background:rgba(0,0,0,.82);border:2px solid #c0392b;border-radius:8px;overflow:hidden;font:600 9px/1.25 ui-monospace,Menlo,monospace;color:#fff}.vreDev canvas{display:block;width:100%;height:auto}.vreDev pre{margin:0;padding:3px 5px;white-space:pre-wrap;font:inherit}';
      document.head.appendChild(st);
    }
    const root = document.createElement('div'); root.id = 'vreVr'; root.hidden = true;
    root.innerHTML = '<div id="vreView"><div id="vreMid"></div></div><div id="vreTurn" hidden>📱↻ Turn the phone sideways and put it in the viewer.</div><div id="vreBtns"><button id="vreRecenter">Recenter</button><button id="vreExit">Exit</button></div><div id="vreDevBox" hidden></div><div id="vreWayBox" hidden></div><video id="vreVid" playsinline muted></video>';
    (o.mount || document.body).appendChild(root);
    // the lens fitting reads its switch and size from the page; a page without them gets them, hidden, set from what was saved
    ['lensOn', 'lensSize', 'lensSizeO'].forEach((id) => { if (!$(id)) { const e = document.createElement(id === 'lensSizeO' ? 'output' : 'input'); e.id = id; if (id === 'lensOn') { e.type = 'checkbox'; e.checked = true; } if (id === 'lensSize') { e.type = 'range'; e.min = 80; e.max = 125; e.value = 100; } e.hidden = true; root.appendChild(e); } });

    const S = { on: false, ready: true, w: 1, h: 1, counting: false, count: 0, hands: false, why: '', stream: null };
    VRE.eyeCap = 2200;
    const { renderer, perf, pace } = VRE.screen(() => S.on, { max: 3, min: 2.5 });
    renderer.autoClear = false;
    // The line between the two eyes is part of the view, not of the page: with the phone's rotation lock on the view is
    // drawn a quarter turn round, and the line has to turn with it to stay between the lenses (it did not, at first:
    // it ran across both eyes, seen on the phone on 28 Nov).
    $('vreView').appendChild(renderer.domElement);
    const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(78, 1, 0.05, 300);
    scene.add(camera);
    const stereo = new THREE.StereoCamera();
    stereo.eyeSep = 0.064;
    const { lens, lensRender } = VRE.lens({ renderer, scene, camera, stereo });
    const sound = VRE.sound(camera);
    const vid = $('vreVid'), info = {};
    const hand = { seen: false, pinch: false, looks: 0, found: 0, t: 0, count: 0, tally: [0, 0, 0], gesture: '', gestures: {}, get two() { return two; } };
    const gestHold = VRE.gestureHold({ ms: 600 });
    // How many hands are in view: none, one or two. Kept for every look, whoever asked for it (this page or a game it
    // lent the finder to, and counted before a game is handed only its one hand): hand.count is the latest answer,
    // hand.tally how many looks found none, one and two.
    const counted = (n) => { hand.count = Math.min(2, n | 0); hand.tally[hand.count]++; };
    const pinch = VRE.pinch({ side: 'main' }), gate = VRE.lookGate({ max: 30, slowMax: 20 }), guard = VRE.handGuard();
    let hands = null, cam = null, wake = null, last = 0;
    const head = VRE.head({ camera, el: renderer.domElement, onTurn: layout, onTap: () => { if (S.on) pointer.press(); } });
    const pointer = VRE.pointer({ camera, sound, allowDwell: o.dwell !== false, onRecenter: () => { head.recenter(); note('Straight ahead set', 1200); }, onPick: (t, hit) => o.onPick && o.onPick(t, hit, sh) });
    // a line of words in front of you for a moment (the count before straight ahead is set, "straight ahead set")
    const noteM = VRE.textPlane(1.1, 0.26, 880, 208);
    noteM.position.set(0, -0.32, -1.45); noteM.renderOrder = 70; noteM.visible = false;
    camera.add(noteM);
    let noteUntil = 0;
    function note(text, ms) { VRE.drawText(noteM, Array.isArray(text) ? text : [text]); noteM.visible = true; noteUntil = performance.now() + (ms || 1500); }
    // ---------- the dev view: what the hand finder sees ----------
    // A small panel in each eye, on top of everything (a game running inside this page too): the camera's picture with
    // the hand's 21 points drawn on it, the part of the picture being searched, and the figures: whether a hand is
    // seen, how often it is looked for and found, how long a look takes, the pinch. It is drawn about eight times a
    // second, so it costs little. It is not fitted to the lenses, so it sits near the middle of each eye, low down.
    const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [17, 18], [18, 19], [19, 20], [0, 17]];
    const dev = {
      on: !!store.get('vrDev', false), lm: null, by: '', at: 0, ms: 0, log: [], el: null, timer: 0,
      saw(lm, by, ms) { // one look's answer: the hand's points in whole-picture terms, or nothing
        const t = performance.now();
        dev.lm = lm ? lm.map((q) => ({ x: q.x, y: q.y })) : null; dev.by = by; dev.at = t; dev.ms += ((ms || 0) - dev.ms) * 0.2;
        dev.log.push([t, lm ? 1 : 0]); while (dev.log.length && t - dev.log[0][0] > 2000) dev.log.shift();
      },
      figures() {
        const n = dev.log.length, found = dev.log.filter((r) => r[1]).length, L = dev.lm, hs = hands && hands.handSys;
        const d = (a, b) => Math.hypot(L[a].x - L[b].x, L[a].y - L[b].y);
        return { seen: !!L && performance.now() - dev.at < 500, by: dev.by, perSec: n / 2, foundPct: n ? Math.round((100 * found) / n) : 0, ms: dev.ms, palm: L ? d(5, 17) : 0, gap: L ? d(4, 8) / Math.max(1e-6, d(0, 9)) : 0, pinch: hand.pinch, finder: hs ? hs.on || 'none' : 'none', fails: hs ? hs.fails : 0, part: hands ? hands.roi.sUsed : 1, cam: vid.videoWidth + 'x' + vid.videoHeight };
      },
      draw() {
        if (!dev.el) return;
        const c = dev.el.querySelector('canvas'), x = c.getContext('2d'), W = c.width, H = c.height, F = dev.figures();
        x.fillStyle = '#000'; x.fillRect(0, 0, W, H);
        if (vid.readyState >= 2) { try { x.drawImage(vid, 0, 0, W, H); } catch (e) {} }
        if (hands && hands.roi.sUsed < 1) { x.strokeStyle = 'rgba(127,200,255,0.9)'; x.lineWidth = 2; x.strokeRect(hands.roi.lUsed * W, hands.roi.tUsed * H, hands.roi.sUsed * W, hands.roi.sUsed * H); } // the part of the picture being searched
        if (dev.lm && F.seen) {
          x.strokeStyle = hand.pinch ? '#ffd88a' : '#7CFC8A'; x.lineWidth = 3; x.beginPath();
          BONES.forEach(([a, b]) => { x.moveTo(dev.lm[a].x * W, dev.lm[a].y * H); x.lineTo(dev.lm[b].x * W, dev.lm[b].y * H); }); x.stroke();
          x.fillStyle = '#fff'; [4, 8].forEach((i) => { x.beginPath(); x.arc(dev.lm[i].x * W, dev.lm[i].y * H, 5, 0, 7); x.fill(); });
        }
        const lines = [
          (F.seen ? 'HAND SEEN' : 'no hand') + (F.by ? ' (' + F.by + ' looking)' : ''),
          F.perSec.toFixed(0) + ' looks/s, found ' + F.foundPct + '%, ' + F.ms.toFixed(0) + ' ms each',
          'finder: ' + (F.finder === 'GPU' ? 'graphics chip' : F.finder === 'CPU' ? 'processor' : F.finder) + (F.fails ? ', failing x' + F.fails : '') + ', part ' + (F.part < 1 ? 'half' : 'whole'),
          'palm ' + (F.palm * 100).toFixed(0) + '% of picture, pinch gap ' + F.gap.toFixed(2) + (F.pinch ? ' PINCHED' : ''),
          'hands in view: ' + (hand.count === 2 ? 'TWO' : hand.count === 1 ? 'one' : 'none') + (S.front ? ' · FRONT camera: left and right are swapped' : ' · back camera'),
        ];
        dev.el.querySelector('pre').textContent = lines.join('\n');
        const twin = dev.el.nextSibling; // the same panel for the other eye
        if (twin && twin.className === 'vreDev') { const tc = twin.querySelector('canvas'); tc.getContext('2d').drawImage(c, 0, 0); twin.querySelector('pre').textContent = lines.join('\n'); twin.style.borderColor = dev.el.style.borderColor = F.seen ? '#7CFC8A' : '#c0392b'; }
        else dev.el.style.borderColor = F.seen ? '#7CFC8A' : '#c0392b';
      },
      show() {
        clearInterval(dev.timer);
        const box = $('vreDevBox');
        box.hidden = !(dev.on && S.on);
        if (box.hidden) return;
        if (!box.firstChild) {
          const one = () => { const d = document.createElement('div'); d.className = 'vreDev'; d.innerHTML = '<canvas width="320" height="180"></canvas><pre></pre>'; return d; };
          box.appendChild(one()); if (STEREO) box.appendChild(one());
        }
        dev.el = box.firstChild;
        dev.timer = setInterval(dev.draw, 125);
      },
      set(on) { dev.on = !!on; store.set('vrDev', dev.on); dev.show(); },
    };
    function layout() {
      const f = head.fit($('vreView'), renderer);
      // the dev view lies over the view, sized and turned as it is, so its two panels fall in the two eyes
      const vs = $('vreView').style;
      [$('vreDevBox').style, $('vreWayBox').style].forEach((bs) => { bs.width = vs.width; bs.height = vs.height; bs.transform = vs.transform; });
      S.w = f.w; S.h = f.h; S.ready = f.ready; S.turned = f.turned; S.rot = f.rot;
      $('vreTurn').hidden = !(S.on && !S.ready);
      $('vreMid').hidden = !STEREO || !S.ready;
    }
    addEventListener('resize', () => S.on && layout());
    // The time handed to the hand finder with each look. It must always be later than the last, or the finder refuses
    // every picture after. One clock serves every caller (this page, and a game it has lent the finder to), and if two
    // looks fall in the same thousandth of a second (a fast machine; seen in the checks, 28 Nov) the second is nudged on.
    // The front camera (the one that faces the player), for trying the hand finder with the phone out of the viewer:
    // prop the phone up, turn the dev view on, and watch your own hand being found. It is a testing aid: seen from the
    // front, left and right are swapped. A phone gives a page one camera at a time, so the back one is closed first.
    async function openFront() {
      const st = await navigator.mediaDevices.getUserMedia({ audio: false, video: { facingMode: { ideal: 'user' }, width: { ideal: 1280 }, height: { ideal: 720 } } });
      vid.srcObject = st; const pl = vid.play(); if (pl && pl.catch) pl.catch(() => {});
      const tr = st.getVideoTracks()[0];
      info.cam = tr.label || 'front camera'; info.camFps = (tr.getSettings && Math.round(tr.getSettings().frameRate || 0)) || 0;
      return st;
    }
    // cameraFace() answers at once which is in use (true: the front); cameraFace(true or false) switches, and answers when done
    function cameraFace(front) { return front == null ? !!S.front : faceTo(!!front); }
    async function faceTo(front) {
      if (!S.on || !S.stream || !cam || S.game || S.facing || front === !!S.front) return !!S.front;
      S.facing = true; S.camRetry = performance.now() + 20000; // (the camera's health check stands back meanwhile)
      S.stream.getTracks().forEach((t) => t.stop());
      try { if (front) { S.stream = await openFront(); S.front = true; } else { S.front = false; S.stream = await cam.startCamera(); } }
      catch (err) { S.front = false; try { S.stream = await cam.startCamera(); } catch (e2) {} }
      S.facing = false; S.camRetry = performance.now() + 3000; S.mutedSince = 0;
      return !!S.front;
    }
    let lastStamp = 0;
    const stamp = () => (lastStamp = Math.max(performance.now(), lastStamp + 0.05));
    // one look for the hand: at most 30 a second, never with a repeated time, fewer when the view runs slow
    function lookForHand(now) {
      // While no hand is in sight it is looked for 15 times a second, not 30: a look takes time out of the picture's
      // own, and here the head does the aiming, so nothing is lost but a fifteenth of a second in noticing a hand.
      if (!hand.seen && now - (hand.lookAt || 0) < 62) return;
      if (!hands || !hands.lm || vid.readyState < 2 || !gate(now, vid.currentTime, perf.ft > 22)) return;
      hand.lookAt = now;
      let res = null;
      const t0 = performance.now();
      if (twoOn() && hands.lookApart) { // (2.62.0) two hands, wherever they are: a place kept for each, looked at in turn; see the engine's lookApart
        let r = null;
        try { r = hands.lookApart(stamp(), now, !hand.pinch && !two.stretch); hands.handSys.fails = 0; }
        catch (e) { if (++hands.handSys.fails >= 20) hands.handSwap(e); return; }
        hand.looks++; hand.apartMode = r.mode;
        const all = r.all, lm = r.main, wr = { worldLandmarks: r.worlds };
        hand.all = all; hand.worlds = r.worlds; hand.handed = r.handed; hand.allAt = now;
        counted(all.length);
        const took = performance.now() - t0; hand.lookMs = (hand.lookMs || took) + (took - (hand.lookMs || took)) * 0.1; hand.lookN = (hand.lookN || 0) + 1;
        if (!r.looked) { if (r.otherFresh) twoStep(now, all, 0, wr); return; } /* (a look spent on the other hand, or searching for it: it says nothing new about the main hand, whose state stands) */
        dev.saw(r.fresh ? lm : null, 'home', took);
        if (!r.fresh || !lm) { hand.gesture = ''; if (!lm) { hand.seen = false; hand.pinch = pinch.feed(null); twoStep(now, all, 0, wr, true); } return; } /* (looked for and not found this once: it is kept a moment, as a hand always is) */
        hand.at = { x: lm[9].x, y: lm[9].y };
        const how = guard.sighting(now, lm[8].x, lm[8].y, Math.hypot(lm[5].x - lm[17].x, lm[5].y - lm[17].y));
        if (how === 'doubt') return;
        hand.found++; hand.seen = true; hand.t = now;
        hand.pinch = pinch.feed(r.worlds[0] || lm);
        twoStep(now, all, 0, wr, !r.otherFresh);
        return;
      }
      const leadView = o.lead ? o.lead() : null; /* (2.90.0: lead the search, when the page asks: VRE.handLead) */
      if (leadView && VRE.handLead && !hand.lead) hand.lead = VRE.handLead({ hands });
      if (leadView && hand.lead) hand.lead.before(now, leadView, camera.quaternion);
      try { res = hands.lm.detectForVideo(hands.roiSource(), stamp()); hands.handSys.fails = 0; }
      catch (e) { if (++hands.handSys.fails >= 20) hands.handSwap(e); return; }
      hand.looks++;
      const all = (res && res.landmarks) || []; let pi = hands.pick(all, hand.at);
      if (twoOn() && all.length === 2 && !hand.pinch && !two.stretch) pi = all[0][9].x > all[1][9].x ? 0 : 1; /* (two hands, each with its own order: the one on the right is the one that picks) */
      const lm = all[pi];
      hands.roiAfter(lm, all);
      if (leadView && hand.lead) hand.lead.after(lm || null, lm && res && res.worldLandmarks ? res.worldLandmarks[pi] : null, now, leadView, camera.quaternion);
      hand.all = all; hand.worlds = (res && res.worldLandmarks) || []; hand.handed = (res && (res.handednesses || res.handedness)) || []; hand.allAt = now; /* (every hand of this look, in whole-picture terms: for a page that gives each hand its own cursor) */
      counted(all.length);
      if (lm) hand.at = { x: lm[9].x, y: lm[9].y };
      const took = performance.now() - t0;
      hand.lookMs = (hand.lookMs || took) + (took - (hand.lookMs || took)) * 0.1; hand.lookN = (hand.lookN || 0) + 1;
      dev.saw(lm, 'home', took);
      { const gs = hands.gestures, g1 = gs && gs.on && lm ? gs.all[pi] : null; hand.gesture = g1 ? g1.name : ''; const fired = gs && gs.on ? gestHold.feed(g1 ? g1.name : '', g1 ? g1.score : 0, now) : null; if (fired) { hand.gestures[fired] = (hand.gestures[fired] || 0) + 1; if (o.onGesture) o.onGesture(fired); } } /* (a hand shape held for six tenths of a second is an order, given once) */
      if (!lm) { hand.seen = false; hand.pinch = pinch.feed(null); twoStep(now, all, pi, res); return; }
      const how = guard.sighting(now, lm[8].x, lm[8].y, Math.hypot(lm[5].x - lm[17].x, lm[5].y - lm[17].y));
      if (how === 'doubt') return; // a sighting that jumped: not believed, the hand is where it was
      hand.found++; hand.seen = true; hand.t = now;
      hand.pinch = pinch.feed((res.worldLandmarks && res.worldLandmarks[pi]) || lm);
      twoStep(now, all, pi, res);
    }
    // Two hands, each with its own order (o.twoHands() says whether; the head still does all the aiming). With both
    // hands in the picture, the right-hand one is the one that picks, as one hand does alone. The other one's pinch,
    // made and let go, is a second order (o.onSecond: the home goes back with it). Both pinched at once is a stretch:
    // o.onStretch(ratio, 'start' | 'move' | 'end'), the ratio being how far apart the hands are against how far they
    // were when the second pinch closed; pull them apart to make a thing larger, bring them together to make it
    // smaller. A stretch takes the pinch away from the ring, so nothing is picked or dragged by it, and the picking
    // hand must open before it can pick again.
    const two = { seen: false, pinch: false, stretch: false, hold: false, used: false, t0: 0, d0: 0, ratio: 1, backs: 0, stretches: 0 }, pinch2 = VRE.pinch({ side: 'other' });
    const twoOn = () => !!(o.twoHands && o.twoHands());
    function twoStep(now, all, pi, res, stale) { /* (stale: the other hand was not looked at this time, so its pinch is as it was: the same sighting is never counted twice) */
      const on = twoOn() && all.length === 2 && !!all[pi], was = two.pinch, oi = 1 - pi;
      if (!hand.pinch) two.hold = false;
      two.seen = on;
      if (!(stale && on)) two.pinch = pinch2.feed(on ? (res.worldLandmarks && res.worldLandmarks[oi]) || all[oi] : null);
      if (!on) { if (two.stretch) { two.stretch = false; if (o.onStretch) o.onStretch(two.ratio, 'end'); } two.used = true; return; } // (the other hand gone from sight: whatever it was doing is dropped, and is no order)
      if (two.pinch && !was) { two.t0 = now; two.used = false; }
      if (two.pinch && hand.pinch) {
        const d = Math.hypot(all[pi][9].x - all[oi][9].x, all[pi][9].y - all[oi][9].y) || 1e-6;
        if (!two.stretch) { two.stretch = true; two.hold = true; two.used = true; two.d0 = d; two.ratio = 1; two.stretches++; pointer.cancel(); if (o.onStretch) o.onStretch(1, 'start'); }
        else { two.ratio += (d / two.d0 - two.ratio) * 0.4; if (o.onStretch) o.onStretch(two.ratio, 'move'); } // (eased: the hands' places tremble)
      } else if (two.stretch) { two.stretch = false; if (o.onStretch) o.onStretch(two.ratio, 'end'); }
      if (!two.pinch && was && !two.used && now - two.t0 < 1500) { two.backs++; if (o.onSecond) o.onSecond(); } // (made and let go within a second and a half, with no stretch: the second order)
    }
    function frame(now) {
      if (!S.on) return;
      requestAnimationFrame(frame);
      if (S.paused) { last = now; return; } // a game is running in front: nothing is drawn or looked for here meanwhile
      const gap = now - last; last = now;
      pace(now, gap);
      if (S.counting && now >= S.count) { S.counting = false; head.recenter(); noteM.visible = false; if (o.onReady) o.onReady(sh); }
      head.apply();
      // the camera's own health: if it has ended (a game switched it off, the phone took it back), it is opened again,
      // quietly, at most once every five seconds. Within one visit the phone does not ask a second time.
      if (S.stream && cam && now > (S.camCheck || 0)) {
        S.camCheck = now + 1000;
        const tr = S.stream.getVideoTracks()[0];
        // a camera that has gone quiet (the phone "mutes" it when the page was out of sight, and does not always wake it):
        // first the picture is told to play again; if it is still quiet four seconds on, it is opened afresh
        if (tr && tr.readyState === 'live' && tr.muted) { S.mutedSince = S.mutedSince || now; if (vid.paused) { const pl = vid.play(); if (pl && pl.catch) pl.catch(() => {}); } } else S.mutedSince = 0;
        if ((!tr || tr.readyState === 'ended' || (S.mutedSince && now - S.mutedSince > 4000)) && now > (S.camRetry || 0)) {
          S.mutedSince = 0;
          S.camRetry = now + 5000; S.camRestarts = (S.camRestarts || 0) + 1;
          (S.front ? openFront() : cam.startCamera()).then((st) => { S.stream = st; }).catch(() => {});
        }
      }
      // (hand control can be switched off here at home: then the hand is not looked for, which leaves the picture all
      // its time, and things are picked by the button or by resting the ring. The finder stays loaded, to lend to a game.)
      if (S.hands && !S.handsOff) { lookForHand(now); if (hand.seen && now - hand.t > 500) { hand.seen = false; hand.pinch = pinch.feed(null); } }
      else if (hand.seen || hand.pinch) { hand.seen = false; hand.pinch = pinch.feed(null); }
      if (S.counting) VRE.drawText(noteM, ['Put the phone in the viewer', 'Starting in ' + Math.max(1, Math.ceil((S.count - now) / 1000))]);
      else { if (head.jumped) pointer.settle(1500); pointer.update(now, { pinch: hand.pinch && !two.hold, seen: hand.seen, at: hand.at }); /* (at: so a thing held by a pinch can be moved by the hand: 2.54.0) */ if (noteM.visible && now > noteUntil) noteM.visible = false; }
      if (sound.listen) sound.listen();
      if (o.onFrame) o.onFrame(now, Math.min(0.1, gap / 1000), sh);
      const w = S.w, h = S.h;
      renderer.setScissorTest(false); renderer.setViewport(0, 0, w, h); renderer.clear();
      if (!STEREO) renderer.render(scene, camera);
      else if (lens.on) lensRender(w, h);
      else {
        stereo.aspect = 0.5; stereo.update(camera); renderer.setScissorTest(true);
        renderer.setScissor(0, 0, w / 2, h); renderer.setViewport(0, 0, w / 2, h); renderer.render(scene, stereo.cameraL);
        renderer.setScissor(w / 2, 0, w / 2, h); renderer.setViewport(w / 2, 0, w / 2, h); renderer.render(scene, stereo.cameraR);
      }
    }
    const say = (t) => { if (o.status) o.status.textContent = t || ''; };
    const sh = {
      renderer, scene, camera, stereo, lens, head, sound, pointer, vid, hand, info, perf, pace, S, STEREO, TOUCH, note, say, root, dev,
      get hands() { return hands; },
      // hand control at home, on or off (kept for next time under the key given, if any)
      cameraFace, // cameraFace(true): the front camera; (false): the back one; (): which is in use. Answers once the switch is made.
      // hand shapes as orders: gestures(true) asks the hand finder to name them too (see VRE.hands), gestures(false) stops it; (): are they on. o.onGesture(name) is called for a shape held.
      async gestures(on) { if (on != null && hands && hands.setGestures) { await hands.setGestures(on); gestHold.reset(); if (!on) hand.gesture = ''; } return !!(hands && hands.gestures && hands.gestures.on); },
      get gestureErr() { return (hands && hands.gestures && hands.gestures.err) || ''; },
      handControl(on, key) { if (on != null) { S.handsOff = !on; if (key) store.set(key, !!on); } return !!S.hands && !S.handsOff; },
      // Start. The sound is woken and the motion question asked at once, from the press itself; the camera comes after.
      async start() {
        if (S.on) return;
        sound.wake(); sound.sndInit();
        const answer = await head.ask();
        S.motion = answer;
        say(answer === 'refused' ? 'Motion was not allowed, so the view cannot follow your head. You can drag the picture to look around. To be asked again, reload the page.' : '');
        S.hands = false; S.why = ''; S.camErr = ''; S.camAsked = false;
        const yes = (v) => (typeof v === 'function' ? !!v() : !!v), wantHands = yes(o.hands), wantCam = yes(o.camera); // asked at Start, so a tick box on the page counts
        S.camAsked = wantHands || wantCam; // (was a camera asked for at all at this Start?)
        if (wantHands || wantCam) {
          if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) S.why = 'This browser gives no camera here';
          else {
            cam = cam || VRE.camera({ vid, plainKey: o.plainKey || 'vrHomePlainCam', info, lens: o.camLens || (() => 'auto') });
            try { S.stream = await cam.startCamera(); } catch (e) { S.why = 'The camera was not allowed or did not open'; S.camErr = String((e && (e.name || e.message)) || e).slice(0, 80); } // (camErr: the browser's own word for it, for the report)
          }
          if (S.stream && wantHands) {
            hands = hands || VRE.hands({ vid, MP, count: 2 }); // both hands are found; the ring follows one, and a borrower (the atlas) may use both
            try { if (!hands.lm) await hands.loadHands(); S.hands = true; } catch (e) { S.why = 'The hand finder could not be loaded'; }
          }
          if (S.why && answer !== 'refused') say(S.why + '. Rest the ring on a thing for a second to pick it, or press the viewer\'s button.');
        }
        root.hidden = false;
        // straight ahead is set as the count ends, with the phone already in the viewer, not when Start was pressed
        S.counting = true; S.count = performance.now() + (o.countMs != null ? o.countMs : 3000) + 400;
        S.on = true;
        layout();
        try { if (navigator.wakeLock) wake = await navigator.wakeLock.request('screen'); } catch (e) {}
        noteM.visible = true; head.recenter(); pinch.reset(); guard.reset(); gate.reset();
        dev.show();
        if (o.onStart) o.onStart(sh);
        last = performance.now();
        requestAnimationFrame(frame);
      },
      // Runs a game inside this page, in a frame over the whole screen (only a page of this same site can be: another
      // site's page is opened the ordinary way). The camera, the sound and the motion sensors stay with this page and
      // are lent to the game, so nothing is asked again. This page goes quiet when the game says it is running, and
      // wakes when the game's Exit is pressed.
      canHost(url) { try { return new URL(url, location.href).origin === location.origin; } catch (e) { return false; } },
      play(url, opt) {
        if (S.game) return S.game;
        if (VRE.host) return null; // one level only: a page that is itself running inside a home screen does not run another inside itself
        const fr = document.createElement('iframe');
        fr.allow = 'camera; microphone; gyroscope; accelerometer; magnetometer; xr-spatial-tracking; autoplay; fullscreen; screen-wake-lock';
        fr.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;border:0;z-index:60;background:#000;opacity:0;pointer-events:none';
        const G = (S.game = { frame: fr, url, shown: false, t0: performance.now(), lookDown: true }); // (lookDown: does looking at your feet go home from this page; see VRE_HOST.lookDown)
        // (2.99.14) the game's own picture: the largest canvas showing in its page, for the Webcam's "what you see" while it plays
        G.canvas = () => { try { let best = null, area = 0; fr.contentDocument.querySelectorAll('canvas').forEach((c) => { const r = c.getBoundingClientRect(), a = r.width * r.height; if (a > area && c.width > 0 && getComputedStyle(c).display !== 'none') { area = a; best = c; } }); return best; } catch (e) { return null; } };
        // The way home from inside a game, without taking the viewer off, the same in every game and at any moment:
        // look down at your feet and keep looking for a second and a half, or hold the viewer's button for as long.
        // A card in each eye says so when the game starts, and fills while you do either. (After a round a game waits
        // for another; before this there was no way out but the Exit button on the glass.)
        const way = $('vreWayBox'), LOOK_DOWN = -48, HOLD_MS = 1500, wf = new THREE.Vector3();
        if (!way.firstChild) { const one = () => { const d = document.createElement('div'); d.className = 'vreWay'; d.innerHTML = '<span></span><i><b></b></i>'; return d; }; way.appendChild(one()); if (STEREO) way.appendChild(one()); }
        const card = (text, part) => { way.hidden = !text; if (!text) return; way.querySelectorAll('.vreWay').forEach((d) => { d.firstChild.textContent = text; d.querySelector('b').style.width = Math.round(100 * Math.max(0, Math.min(1, part))) + '%'; d.querySelector('i').style.visibility = part == null ? 'hidden' : 'visible'; }); };
        let downSince = 0, pressSince = 0, hintUntil = 0;
        const watch = () => {
          if (S.game !== G || !G.shown) return;
          const t = performance.now();
          head.apply(); // (nothing is drawn here meanwhile; this only reads which way the head is turned)
          const pitch = Math.asin(Math.max(-1, Math.min(1, wf.set(0, 0, -1).applyQuaternion(camera.quaternion).y))) / D;
          downSince = G.lookDown && pitch < LOOK_DOWN ? downSince || t : 0;
          const held = Math.max(downSince ? t - downSince : 0, pressSince ? t - pressSince : 0);
          if (held >= HOLD_MS) return window.VRE_HOST && window.VRE_HOST.back();
          if (held > 250) card('Going home\u2026', held / HOLD_MS);
          else if (t < hintUntil) card(G.lookDown ? 'To go home: look down at your feet, or hold the button' : 'To go home: hold the button', null);
          else card('', 0);
        };
        const press = () => { pressSince = performance.now(); }, lift = () => { pressSince = 0; };
        const show = () => {
          if (G.shown || S.game !== G) return;
          G.shown = true; fr.style.opacity = '1'; fr.style.pointerEvents = 'auto'; S.paused = true;
          hintUntil = performance.now() + 5000;
          G.watch = setInterval(watch, 100);
          try { const w = fr.contentWindow; w.addEventListener('pointerdown', press, true); w.addEventListener('pointerup', lift, true); w.addEventListener('pointercancel', lift, true); } catch (e) {}
          if (opt && opt.onShown) opt.onShown();
        };
        const pass = (e) => { // the motion sensors, passed on: a frame is not always given them itself
          try { const w = fr.contentWindow; if (w && w.DeviceOrientationEvent && e.alpha != null) w.dispatchEvent(new w.DeviceOrientationEvent('deviceorientation', { alpha: e.alpha, beta: e.beta, gamma: e.gamma, absolute: e.absolute })); } catch (x) {}
        };
        window.addEventListener('deviceorientation', pass);
        // The hand finder, lent. It must never be handed a time earlier than one it has had, and a frame keeps its own
        // clock, which starts again from nothing; so whatever time the game gives, this page's own clock is used.
        let lent = null;
        if (hands && hands.lm) {
          let took = 0, lastAt = null;
          const look = (src, both) => {
            lent.looks++;
            const t0 = performance.now();
            try {
              const res = real().detectForVideo(src, stamp());
              counted(res && res.landmarks ? res.landmarks.length : 0);
              // a game is lent one hand, and the same one from look to look: with two in sight, the one it had
              if (!both && res && res.landmarks && res.landmarks.length > 1) {
                const i = hands.pick(res.landmarks, lastAt), one = (a) => (a && a[i] ? [a[i]] : []);
                return { landmarks: one(res.landmarks), worldLandmarks: one(res.worldLandmarks), handednesses: one(res.handednesses) };
              }
              return res;
            } finally { took = performance.now() - t0; }
          };
          const real = () => hands.lm;
          const mk = (both) => {
            const L = { handSys: hands.handSys, errText: hands.errText, loadHands: async () => {}, handSwap: hands.handSwap, roi: hands.roi, roiSource: hands.roiSource, pick: hands.pick, count: both ? 2 : 1, /* (pick and count: what a page's own finder has, so a page written for its own works with the lent one) */
              roiAfter(lm, all) { if (both) hands.roi.two = true; hands.roiAfter(lm, both ? all : null); if (lm) lastAt = { x: lm[9].x, y: lm[9].y }; dev.saw(lm, 'game', took); } }; // (the dev view is told what each look found, whoever asked for it)
            Object.defineProperty(L, 'lm', { get() { return real() ? { detectForVideo: (src) => look(src, both), close() {} } : null; } });
            Object.defineProperty(L, 'looks', { get: () => lent.looks });
            if (both && hands.lookApart) { L.apart = hands.apart; L.lookApart = (time, now, rightFirst) => { lent.looks++; const t0 = performance.now(); try { const r = hands.lookApart(stamp(), now, rightFirst); counted(r.all.length); dev.saw(r.fresh ? r.main : null, 'game', performance.now() - t0); return r; } finally { took = performance.now() - t0; } }; } /* (two hands wherever they are, lent too: a game with a thing for each hand finds them apart as the home does; this page's own clock, as for every look) */
            return L;
          };
          lent = { looks: 0 };
          lent.one = mk(false); lent.two = mk(true);
        }
        window.VRE_HOST = {
          hands: lent ? lent.one : null,   // one hand, for a game
          hands2: lent ? lent.two : null,  // both hands, for a borrower that can use them (the atlas's two-hand zoom)
          // the home's own video element, playing the camera. A game uses this very element as its picture; a second
          // element showing the same camera, inside the frame, may sit frozen on a phone, and then nothing is looked for
          video: vid,
          // What a game is given as "the camera" is a stand-in that cannot be switched off. A game stops its camera
          // when its page goes out of sight, and being taken away by the home is going out of sight: on the phone
          // (28 Nov) that switched the home's own camera off, and the home had to ask for it again. The picture
          // itself the game gets from the video element above.
          stream: S.stream ? { active: true, id: S.stream.id, lent: true, getTracks: () => [], getAudioTracks: () => [], getVideoTracks: () => S.stream.getVideoTracks().map((t) => ({ label: t.label, kind: t.kind, readyState: t.readyState, getSettings: () => t.getSettings(), getCapabilities: () => (t.getCapabilities ? t.getCapabilities() : {}), applyConstraints: async () => {}, stop() {} })) } : null,
          audio: sound.ac, info,
          ready: show,
          // For a page in which looking down is part of its use (a sky all round you, the ground under your feet):
          // lookDown(false) and looking at your feet no longer goes home from this page; holding the button still
          // does, and the card says only that. lookDown(true) puts it back; lookDown() changes nothing. All three
          // answer with what is now in force. It belongs to this one running of this one page: the next page begins
          // with it on, and a call from a page that is no longer the one running changes nothing (and is told "on").
          lookDown(on) { if (S.game !== G) return true; if (on != null) { G.lookDown = !!on; if (!G.lookDown) downSince = 0; } return G.lookDown; },
          back() {
            if (S.game !== G) return;
            window.removeEventListener('deviceorientation', pass);
            clearInterval(G.watch); clearTimeout(G.timer); way.hidden = true;
            if (hands) hands.roi.two = false;
            S.game = null; window.VRE_HOST = null;
            const real = S.stream;
            fr.remove();
            // whatever the game did on its way out, this page's picture is put back as it was
            if (real && vid.srcObject !== real) { vid.srcObject = real; const pl = vid.play(); if (pl && pl.catch) pl.catch(() => {}); }
            else if (real && vid.paused) { const pl = vid.play(); if (pl && pl.catch) pl.catch(() => {}); }
            S.paused = false; pinch.reset(); guard.reset(); gate.reset(); head.recenter();
            if (opt && opt.onBack) opt.onBack();
          },
        };
        G.timer = setTimeout(show, 15000); // a game that never says it is running is shown anyway
        fr.src = url;
        root.appendChild(fr);
        return G;
      },
      stop() {
        if (!S.on) return;
        if (S.game && window.VRE_HOST) window.VRE_HOST.back();
        S.on = false;
        dev.show();
        head.stop();
        root.hidden = true;
        if (S.stream) { S.stream.getTracks().forEach((t) => t.stop()); S.stream = null; vid.srcObject = null; }
        S.front = false; // the next Start opens the back camera again
        try { if (wake) wake.release(); } catch (e) {}
        wake = null;
        if (o.onExit) o.onExit(sh);
      },
    };
    $('vreRecenter').onclick = () => head.recenter();
    $('vreExit').onclick = () => sh.stop();
    return sh;
  };

  // ---------- paint: a sheet to draw on ----------
  // A white sheet floating in the room, with a strip of tools along its foot. A pinch puts the brush down; opening
  // the fingers lifts it. Where the brush is, is one of two things, switched on the strip:
  //   Head: the ring is the brush tip. Pinch and turn your head. No arm travel at all.
  //   Hand: the pinching fingers are the brush. The middle of the camera's picture is spread over the whole sheet,
  //         so a small movement of the hand covers it; a gold dot on the sheet shows where the brush is.
  //   Both: each hand is a brush of its own (VRE.handCursors says which is which): a gold dot for the right hand, a
  //         blue one for the left; each draws while its own fingers are pinched, so two lines can be drawn at once.
  // The tools are picked the usual way, by ring and pinch: eight colours, three widths, Eraser, Undo, Clear, Head or
  // Hand, Close. What is drawn is kept as strokes (so Undo is exact), for as long as the page stays open.
  //   const paint = VRE.paint({ onChange });   onChange(open): the sheet was opened or closed
  //   paint.attach(shell);   paint.open() / close() / toggle();   paint.update() each picture while paint.on
  VRE.paint = function (opts) {
    const o = opts || {};
    let sh = null, target = null;
    const PW = 1200, PH = 720, BAR = 170, CW = PW, CH = PH + BAR, MW = 1.5, MH = MW * CH / CW; // the sheet in points; the whole board in points and in metres
    const COLS = ['#111111', '#d62828', '#f77f00', '#fcbf49', '#2a9d8f', '#1d6fa5', '#6a4c93', '#ffffff'], SIZES = [6, 14, 30];
    const S = { on: false, mode: ['hand', 'both'].indexOf(store.get('vrPaintMode', 'head')) >= 0 ? store.get('vrPaintMode', 'head') : 'head', col: 0, size: 1, erase: false, strokes: [], cur: null, last: null, hx: 0.5, hy: 0.5, hseen: false, drawn: 0, aim: store.get('vrPaintAim', 'spread') === 'finger' ? 'finger' : 'spread' };
    const c = document.createElement('canvas'); c.width = CW; c.height = CH;
    const x = c.getContext('2d'), tex = VRE.sharp(new THREE.CanvasTexture(c));
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(MW, MH), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false })); /* (2.54.0: marked see-through, though it is not, so it is drawn after the scene behind: as solid, the Sky, Waves and Hangar were drawn over it and Paint seemed not to open) */
    mesh.renderOrder = 28;
    const dot = new THREE.Mesh(new THREE.RingGeometry(0.008, 0.013, 24), new THREE.MeshBasicMaterial({ color: 0xffb000, depthTest: false, depthWrite: false, transparent: true }));
    dot.renderOrder = 29; dot.visible = false;
    const g = new THREE.Group(); g.add(mesh); g.add(dot); g.visible = false;
    // both hands: a cursor, a pinch, a dot and a stroke of its own for each
    const HC = VRE.handCursors(), B = {};
    ['L', 'R'].forEach((id) => { const d = new THREE.Mesh(new THREE.RingGeometry(0.008, 0.013, 24), new THREE.MeshBasicMaterial({ color: id === 'R' ? 0xffb000 : 0x3aa0ff, depthTest: false, depthWrite: false, transparent: true })); d.renderOrder = 29; d.visible = false; g.add(d); B[id] = { id, dot: d, pd: VRE.pinch(), pinch: false, seen: false, hx: 0.5, hy: 0.5, cur: null, last: null }; });
    // Where a hand is on the sheet (2.39.0; the phone, 29 Nov 2026: "too jumpy or too big"). The hand's place in the
    // camera's picture is spread over the sheet: the middle SPAN of the picture is the whole sheet. It was six tenths,
    // so a hand's width of movement crossed a sixth of the sheet; it is now eight and a half tenths (three tenths
    // less brush for the same hand). And each sighting is cleaned before it is used (VRE.steady: the middle of the
    // last three, then a filter that is heavy while the hand is slow, for a steady line, and light while it is
    // fast, so a quick stroke is not left behind), where before it was only eased by a fixed part at each picture.
    // (The reach can be changed on the phone: the home's Tuning window, VRE.tune 'reach'. It is asked for each time a
    // hand is placed; a span given when the sheet was made comes before it, and 0.85 stands when nothing was changed.)
    const SPAN = o.span || 0.85, span = () => (o.span || !VRE.tune ? SPAN : VRE.tune.get('reach')), onSheet = (u) => { const s = span(); return Math.max(0, Math.min(1, (u - (1 - s) / 2) / s)); };
    const mkSteady = () => ({ x: VRE.steady(1.3, 6), y: VRE.steady(1.3, 6) }), ST = { one: mkSteady(), L: mkSteady(), R: mkSteady() };
    // Where the hand is on the sheet, two ways (S.aim):
    //   'spread'  the middle SPAN of the camera's picture is the whole sheet (above): a place for the hand, not a sight of it.
    //   'finger'  the brush is where the finger is SEEN to be on the sheet (2.40.0). The fingertip's place in the
    //             camera's picture is a direction from the head (the picture's view across, in degrees, sets the
    //             scale: tan of half of it is half the picture's width); that line of sight is followed to the
    //             sheet, and the brush is where it lands. The room is drawn by the same directions, and the lenses
    //             bend both alike (the engine's lens fitting is the bending of light at the lens, as Google measured
    //             it for this viewer, applied to the whole view), so the dot sits on the finger you see. It is off by
    //             the few centimetres between the phone's camera and your eyes. Off the sheet's edge, no brush.
    const fa = new THREE.Vector3(), fb = new THREE.Vector3(), finv = new THREE.Matrix4();
    const fingerAt = (u, v) => {
      const V = o.view && o.view(); if (!V || !sh || !(V.w > 0) || !(V.h > 0)) return null;
      const k = 2 * Math.tan(((V.across || 68) * D) / 2); let dx = (u - 0.5) * k, dy = (0.5 - v) * k * (V.h / V.w);
      if (V.turn) { const a = V.turn * D, cs = Math.cos(a), sn = Math.sin(a), ox = dx; dx = ox * cs - dy * sn; dy = ox * sn + dy * cs; }
      sh.camera.updateMatrixWorld(); finv.copy(mesh.matrixWorld).invert();
      fa.set(0, 0, 0).applyMatrix4(sh.camera.matrixWorld); fb.set(dx, dy, -1).applyMatrix4(sh.camera.matrixWorld);
      fa.applyMatrix4(finv); fb.applyMatrix4(finv).sub(fa);
      if (Math.abs(fb.z) < 1e-9) return null; const t = -fa.z / fb.z; if (!(t > 0)) return null;
      const hx = (fa.x + fb.x * t) / MW + 0.5, hy = ((0.5 - (fa.y + fb.y * t) / MH) * CH) / PH;
      return hx < 0 || hx > 1 || hy < 0 || hy > 1 ? null : [hx, hy];
    };
    const placeOf = (u, v) => (S.aim === 'finger' ? fingerAt(u, v) : [onSheet(u), onSheet(v)]);
    const steadyAt = (st, p, now, fresh) => { if (fresh) { st.x.reset(); st.y.reset(); } return [st.x.f(p[0], now), st.y.f(p[1], now)]; };
    const liftBoth = () => { ['L', 'R'].forEach((id) => { const b = B[id]; b.cur = null; b.last = null; b.dot.visible = false; b.seen = false; b.pinch = false; b.pd.feed(null); }); HC.reset(); };
    // the strip of tools: where each one is, in the board's points
    const tools = [];
    COLS.forEach((col, i) => tools.push({ id: 'col' + i, x: 14 + i * 84, y: PH + 10, w: 76, h: 70, pick() { S.col = i; S.erase = false; } }));
    SIZES.forEach((sz, i) => tools.push({ id: 'size' + i, x: 700 + i * 96, y: PH + 10, w: 88, h: 70, pick() { S.size = i; } }));
    [['erase', 'Eraser', () => { S.erase = !S.erase; }], ['undo', 'Undo', () => { S.strokes.pop(); redraw(); }], ['clear', 'Clear', () => { if (S.strokes.length) { S.strokes.push({ clear: true }); redraw(); } }],
      ['mode', () => (S.mode === 'head' ? 'Brush: head' : S.mode === 'hand' ? 'Brush: hand' : 'Brush: both'), () => { up(); liftBoth(); S.mode = S.mode === 'head' ? 'hand' : S.mode === 'hand' ? 'both' : 'head'; store.set('vrPaintMode', S.mode); if (sh) sh.note(S.mode === 'head' ? ['The ring is the brush', 'Pinch and turn your head'] : S.mode === 'hand' ? ['Your hand is the brush', 'Pinch to draw; the dot shows where'] : ['Each hand is a brush', 'Pinch with either to draw', 'Gold: right. Blue: left'], 2600); }],
      ['close', 'Close', () => api.close()]].forEach((t, i) => tools.push({ id: t[0], x: 14 + i * 236, y: PH + 90, w: 226, h: 70, label: t[1], pick: t[2] }));
    const toolAt = (px, py) => tools.find((t) => px >= t.x && px <= t.x + t.w && py >= t.y && py <= t.y + t.h) || null;
    function seg(s, a, b) { x.strokeStyle = s.erase ? '#ffffff' : COLS[s.col]; x.lineWidth = s.w; x.lineCap = 'round'; x.lineJoin = 'round'; x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); }
    function bar() {
      x.fillStyle = '#131c2e'; x.fillRect(0, PH, CW, BAR);
      tools.forEach((t) => {
        const on = (t.id === 'col' + S.col && !S.erase) || t.id === 'size' + S.size || (t.id === 'erase' && S.erase), hot = S.hot === t;
        x.fillStyle = t.id.indexOf('col') === 0 ? COLS[+t.id.slice(3)] : hot ? 'rgba(255,216,138,0.30)' : 'rgba(233,238,245,0.12)';
        x.fillRect(t.x, t.y, t.w, t.h);
        x.lineWidth = on ? 7 : hot ? 4 : 2; x.strokeStyle = on ? '#ffd88a' : hot ? '#ffd88a' : 'rgba(233,238,245,0.45)'; x.strokeRect(t.x + 1, t.y + 1, t.w - 2, t.h - 2);
        if (t.id.indexOf('size') === 0) { x.fillStyle = '#e9eef5'; x.beginPath(); x.arc(t.x + t.w / 2, t.y + t.h / 2, SIZES[+t.id.slice(4)] / 2 + 2, 0, 7); x.fill(); }
        if (t.label) { x.fillStyle = '#e9eef5'; x.font = VRE.type ? VRE.type.font(600, 42) : '600 42px system-ui, sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(typeof t.label === 'function' ? t.label() : t.label, t.x + t.w / 2, t.y + t.h / 2 + 2); }
      });
      tex.needsUpdate = true;
    }
    function redraw() { // the sheet, from its strokes
      x.save(); x.beginPath(); x.rect(0, 0, PW, PH); x.clip();
      x.fillStyle = '#ffffff'; x.fillRect(0, 0, PW, PH);
      let from = 0; S.strokes.forEach((s, i) => { if (s.clear) from = i + 1; });
      S.strokes.slice(from).forEach((s) => { if (s.pts.length === 1) seg(s, s.pts[0], [s.pts[0][0] + 0.01, s.pts[0][1]]); for (let i = 1; i < s.pts.length; i++) seg(s, s.pts[i - 1], s.pts[i]); });
      x.restore(); bar();
    }
    // the brush is put down at, moved to, or lifted from a place on the sheet (in the sheet's points)
    // (h: whose brush: the sheet's own single one, or one hand's when each hand has its own)
    function down(px, py, h) { h = h || S; h.cur = { col: S.col, w: S.erase ? SIZES[S.size] * 2.4 : SIZES[S.size], erase: S.erase, pts: [[px, py]] }; S.strokes.push(h.cur); if (S.strokes.length > 600) S.strokes.shift(); h.last = [px, py]; S.drawn++; x.save(); x.beginPath(); x.rect(0, 0, PW, PH); x.clip(); seg(h.cur, h.last, [px + 0.01, py]); x.restore(); tex.needsUpdate = true; }
    function move(px, py, h) { h = h || S; if (!h.cur || Math.hypot(px - h.last[0], py - h.last[1]) < 1.5) return; x.save(); x.beginPath(); x.rect(0, 0, PW, PH); x.clip(); seg(h.cur, h.last, [px, py]); x.restore(); h.cur.pts.push([px, py]); h.last = [px, py]; tex.needsUpdate = true; }
    function up(h) { h = h || S; h.cur = null; h.last = null; }
    const toPx = (hit) => [(hit.x / MW + 0.5) * CW, (0.5 - hit.y / MH) * CH];
    function front() { // in front of where you are looking, a little below the line of sight
      const f = new THREE.Vector3(); sh.camera.getWorldDirection(f);
      const yaw = Math.atan2(f.x, -f.z), pitch = Math.max(-12, Math.min(14, Math.asin(Math.max(-1, Math.min(1, f.y))) * 180 / Math.PI)) * Math.PI / 180 - 0.03;
      g.position.set(Math.sin(yaw) * Math.cos(pitch) * 1.5, Math.sin(pitch) * 1.5, -Math.cos(yaw) * Math.cos(pitch) * 1.5); g.lookAt(0, 0, 0); g.updateMatrixWorld(true);
    }
    const api = {
      S, mesh, canvas: c, tools, PW, PH, both: B, cursors: HC, get span() { return span(); }, onSheet, fingerAt,
      aim(a) { if (a === 'finger' || a === 'spread') { S.aim = a; store.set('vrPaintAim', a); up(); liftBoth(); S.hseen = false; } return S.aim; }, // (where a hand's brush is: 'spread' over the sheet, or on the 'finger' as seen)
      get on() { return S.on; },
      attach(shell) {
        sh = shell; sh.scene.add(g);
        target = sh.pointer.add({ object: mesh, hw: MW / 2, hh: MH / 2, kind: 'paint', pri: 1, dwell: true, on: {
          zone(hit) { const p = toPx(hit), t = toolAt(p[0], p[1]); return t ? t.id : ''; },
          hover(on) { if (!on && S.hot) { S.hot = null; bar(); } },
          move(hit) { const p = toPx(hit), t = toolAt(p[0], p[1]); if (t !== S.hot) { S.hot = t; bar(); } },
          select(hit) { const p = toPx(hit), t = toolAt(p[0], p[1]); if (t && !S.strokeHere) { t.pick(); bar(); } }, // (a pinch let go on a tool picks it, unless that pinch was a stroke)
        } });
      },
      open() { if (S.on || !sh) return; S.on = true; g.visible = true; front(); redraw(); if (o.onChange) o.onChange(true); sh.note(S.mode === 'head' ? ['Paint', 'Pinch and turn your head to draw'] : S.mode === 'hand' ? ['Paint', 'Pinch and move your hand to draw'] : ['Paint', 'Pinch with either hand to draw'], 2800); },
      close() { if (!S.on) return; S.on = false; g.visible = false; dot.visible = false; up(); liftBoth(); if (o.onChange) o.onChange(false); },
      toggle() { if (S.on) api.close(); else api.open(); },
      // each picture while the sheet is open
      update() {
        if (!S.on) return;
        if (sh.head.jumped) front(); // (straight ahead was set again: the sheet comes with it)
        const P = sh.pointer.state, onMe = P.lock === target || (!P.down && P.hover === target), hit = onMe && P.hit ? toPx(P.hit) : null, onBar = !!hit && hit[1] > PH;
        let pen = null; // where the brush is, when it is down
        if (S.mode === 'both') {
          // each hand: its fingertip's place in the middle six tenths of the picture, spread over the sheet and eased; its own pinch puts its own brush down
          const H = sh.hand, fresh = !!(H.all && sh.handControl() && performance.now() - (H.allAt || 0) < 400), ringOnBar = P.hover === target && onBar;
          if (fresh && H.allAt !== S.fedAt) { S.fedAt = H.allAt; HC.feed(H.all, H.allAt); ['L', 'R'].forEach((id) => { const cu = HC[id], b = B[id]; b.pinch = b.pd.feed(cu.ok ? (H.worlds && H.worlds[cu.i]) || H.all[cu.i] : null); }); }
          ['L', 'R'].forEach((id) => {
            const cu = HC[id], b = B[id], raw = fresh && cu.ok ? placeOf(cu.u, cu.v) : null, seen = !!raw; /* (seen: found, and, when the brush is on the finger, on the sheet) */
            if (seen && (cu.t !== b.fedT || !b.seen)) { const p = steadyAt(ST[id], raw, cu.t, !b.seen); b.fedT = cu.t; b.hx = p[0]; b.hy = p[1]; } /* (a new sighting of this hand: cleaned, then used) */
            b.seen = seen; b.dot.visible = seen; if (seen) b.dot.position.set((b.hx - 0.5) * MW, (0.5 - b.hy * PH / CH) * MH, 0.002);
            if (seen && b.pinch && !ringOnBar) { if (!b.cur) { down(b.hx * PW, b.hy * PH, b); S.strokeHere = true; } else move(b.hx * PW, b.hy * PH, b); }
            else if (b.cur) up(b);
          });
          dot.visible = false; if (S.cur) up();
          if (!P.down && !sh.hand.pinch && !B.L.pinch && !B.R.pinch) S.strokeHere = false;
          return;
        }
        if (S.mode === 'head') { if (P.down && P.lock === target && hit && !onBar) pen = hit; }
        else {
          // the hand: midway between thumb tip and finger tip, the middle six tenths of the picture spread over the sheet, eased
          const L = sh.dev && sh.dev.lm, raw1 = L && sh.hand.seen ? placeOf((L[4].x + L[8].x) / 2, (L[4].y + L[8].y) / 2) : null, seen = !!raw1;
          if (seen && (sh.hand.t !== S.fedT || !S.hseen)) { const p = steadyAt(ST.one, raw1, sh.hand.t, !S.hseen); S.fedT = sh.hand.t; S.hx = p[0]; S.hy = p[1]; } /* (a new sighting: cleaned, then used) */
          S.hseen = seen;
          dot.visible = seen; if (seen) dot.position.set((S.hx - 0.5) * MW, (0.5 - S.hy * PH / CH) * MH, 0.002);
          if (seen && sh.hand.pinch && !(P.hover === target && onBar)) pen = [S.hx * PW, S.hy * PH];
        }
        if (S.mode === 'head') dot.visible = false;
        if (pen) { if (!S.cur) { down(pen[0], pen[1]); S.strokeHere = true; } else move(pen[0], pen[1]); }
        else { if (S.cur) up(); if (!P.down && !sh.hand.pinch) S.strokeHere = false; }
      },
    };
    redraw();
    return api;
  };

  // ---------- a video screen in the room, and what plays next ----------
  // Moved here whole from the home page in 2.17.0, so any page built on the shell can have it.
  //   const video = VRE.video({ room, onFade });   room (optional): { label(), step() } for the Room button: the page's own choice of surroundings;
  //                                           onFade(shown): the video's buttons have faded away or come back, so the page can do the same with its own
  //   video.attach(shell, windows);           once the shell and its windows exist
  //   video.open() / video.close() / video.place()   place() each picture while video.VID.on
  //   video.REC: the profile and the choosing (works before attach: it needs only the phone's store)
  // Kept on the phone under: vrHomeVideo (the pasted link), vrHomeYtKey (the owner's key), vrHomeTaste (the profile), vrHomeVideoSize2.
  VRE.video = function (opts) {
    const room = (opts && opts.room) || null;
    let sh = null, wins = null;
    // ---------- what plays next: our own recommendations ----------
    // With a YouTube key (the owner's own, pasted on the start page and kept on this phone only), the video screen plays
    // on by itself. Where the videos come from: (1) the creator of the pasted video, and every channel since followed:
    // their newest uploads; (2) one search for videos like the pasted one, which brings in other channels.
    // How the next one is chosen: each video not yet seen gets a score, and the best plays (one time in seven, the
    // second or third best, so it does not get stuck in a rut):
    //     2 for a followed channel + what has been learned about that channel + half of what has been learned about
    //     each word of its title + up to 1 for being new (fading over 30 days)
    // What is learned, from what is done and not said: watched to the end (70% or more), +1 for the channel and a
    // little for the title's words; left in the first 30%, -1; "More like this" +2 and the channel is followed;
    // "Less like this" -3 and it is unfollowed. Everything learned stays on the phone (vrHomeTaste).
    // YouTube's free allowance is 10,000 points a day: a creator's uploads cost 1, a search 100. So uploads are asked
    // for again at most every 6 hours a channel, and a search at most every 12 hours unless little is lined up.
    const REC = (() => {
      const key = () => String(VRE.store.get('vrHomeYtKey', '') || '').trim();
      const T = Object.assign({ ch: {}, words: {}, seen: [], pool: [], fetched: {} }, VRE.store.get('vrHomeTaste', {}));
      let gen = 0; // (counts each forgetting: an answer from YouTube that arrives after the profile was cleared or replaced is dropped)
      const st = { calls: 0, err: '', cur: null }, session = {}; // (session: what has played in this visit, so nothing comes round twice)
      const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
      const save = () => {
        T.seen = T.seen.slice(-400); T.pool = T.pool.filter((v) => !v.bad).slice(-250);
        const w = Object.keys(T.words); if (w.length > 300) w.sort((a, b) => Math.abs(T.words[a]) - Math.abs(T.words[b])).slice(0, w.length - 300).forEach((k) => delete T.words[k]);
        VRE.store.set('vrHomeTaste', T);
      };
      const api = async (path, q) => {
        st.calls++;
        const r = await fetch('https://www.googleapis.com/youtube/v3/' + path + '?' + new URLSearchParams(Object.assign({ key: key() }, q)));
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error((j.error && j.error.message) || 'YouTube answered ' + r.status);
        return j;
      };
      const wordsOf = (title) => [...new Set(String(title || '').toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3))].slice(0, 12);
      const chOf = (id, name) => { const c = (T.ch[id] = T.ch[id] || { name: name || '', w: 0, follow: false }); if (name && !c.name) c.name = name; return c; };
      const add = (v) => { if (v.id && !T.pool.some((p) => p.id === v.id)) T.pool.push(v); };
      const fresh = () => T.pool.filter((v) => !v.bad && T.seen.indexOf(v.id) < 0);
      function score(v, now) {
        const c = T.ch[v.ch] || { w: 0, follow: false }, age = (now - (Date.parse(v.at || '') || 0)) / 864e5;
        let s = (c.follow ? 2 : 0) + c.w + (age >= 0 && age < 30 ? 1 - age / 30 : 0);
        wordsOf(v.title).forEach((w) => (s += (T.words[w] || 0) * 0.5));
        if (v.ord != null) s += 3 - Math.min(2.5, v.ord * 0.02); // (from the playlist the owner pasted: in its own order, and ahead of what was merely found)
        return s;
      }
      function pick(now, chance) {
        let list = fresh().map((v) => [score(v, now), v]).sort((a, b) => b[0] - a[0]);
        // nothing new is lined up (always so without a key, once the profile's own links are used up): then something
        // from the profile that went down well before and has not played in this visit
        if (!list.length) list = T.pool.filter((v) => !v.bad && !session[v.id]).map((v) => [score(v, now), v]).filter((r) => r[0] >= 0).sort((a, b) => b[0] - a[0]);
        if (!list.length) return null;
        const top = list.slice(0, 3);
        return (chance < 1 / 7 && top.length > 1 ? top[1 + Math.floor(chance * 7 * (top.length - 1))] : top[0])[1];
      }
      async function fill(seedId) {
        const now = Date.now(), g = gen, stale = () => g !== gen;
        try {
          let seed = null;
          if (seedId) {
            const known = T.pool.find((v) => v.id === seedId);
            if (known) seed = known;
            else {
              const j = await api('videos', { part: 'snippet', id: seedId }), s = j.items && j.items[0] && j.items[0].snippet;
              if (stale()) return st;
              if (s) { seed = { id: seedId, ch: s.channelId, chName: s.channelTitle, title: s.title, at: s.publishedAt }; add(seed); }
            }
            if (seed) chOf(seed.ch, seed.chName).follow = true; // the creator of a video the owner chose is followed
          }
          const follows = Object.keys(T.ch).filter((id) => T.ch[id].follow).sort((a, b) => T.ch[b].w - T.ch[a].w).slice(0, 6);
          for (const id of follows) {
            if (now - (T.fetched[id] || 0) < 6 * 36e5 || !/^UC/.test(id)) continue;
            const j = await api('playlistItems', { part: 'snippet', playlistId: 'UU' + id.slice(2), maxResults: 25 }); // (a channel's uploads list has the channel's own id with UU for UC)
            if (stale()) return st;
            (j.items || []).forEach((it) => { const s = it.snippet || {}; add({ id: s.resourceId && s.resourceId.videoId, ch: id, chName: s.channelTitle, title: s.title, at: s.publishedAt }); });
            T.fetched[id] = now;
          }
          if (seed && (now - (T.fetched.search || 0) > 12 * 36e5 || fresh().length < 8)) {
            const q = wordsOf(seed.title).slice(0, 4).join(' ') || seed.chName || '';
            if (q) {
              const j = await api('search', { part: 'snippet', type: 'video', videoEmbeddable: 'true', maxResults: 15, q });
              if (stale()) return st;
              (j.items || []).forEach((it) => { const s = it.snippet || {}; chOf(s.channelId, s.channelTitle); add({ id: it.id && it.id.videoId, ch: s.channelId, chName: s.channelTitle, title: s.title, at: s.publishedAt }); });
              T.fetched.search = now;
            }
          }
          st.err = '';
        } catch (e) { st.err = String((e && e.message) || e).slice(0, 120); }
        if (!stale()) save();
        return st;
      }
      function began(v) { st.cur = v; session[v.id] = true; add(v); v.last = new Date().toISOString().slice(0, 10); if (T.seen.indexOf(v.id) < 0) T.seen.push(v.id); save(); }
      // what the player itself says about the video now playing (its name, who made it): all there is to go on without a key
      function meta(title, author) {
        const v = st.cur; if (!v || (v.title && v.ch)) return false;
        if (!v.title && title) v.title = title;
        if (!v.ch && author) { v.ch = 'name:' + author; v.chName = author; chOf(v.ch, author); }
        save(); return true;
      }
      // ---- the profile as a text file: what has been watched, what is followed, what is lined up; plain, and editable ----
      function toText() {
        const now = Date.now(), L = ['VR Portal video profile', '# Saved ' + new Date().toISOString().slice(0, 16).replace('T', ' ') + ' UTC. A plain text file: you may read and edit it.',
          '# To line up more videos, add YouTube links at the end, one to a line, and load the file again.', '#', '# channel | points | follow or - | name | id'];
        Object.keys(T.ch).sort((a, b) => (T.ch[b].follow - T.ch[a].follow) || T.ch[b].w - T.ch[a].w).forEach((id) => { const c = T.ch[id]; L.push(['channel', (+c.w.toFixed(1)), c.follow ? 'follow' : '-', (c.name || '').replace(/\|/g, '/'), id].join(' | ')); });
        L.push('#', '# What would play next, as things stand:');
        fresh().map((v) => [score(v, now), v]).sort((a, b) => b[0] - a[0]).slice(0, 8).forEach((r, i) => L.push('#   ' + (i + 1) + '. ' + (r[1].title || r[1].id) + (r[1].chName ? ' (' + r[1].chName + ')' : '') + '  [' + r[0].toFixed(1) + ' points]'));
        L.push('#', '# video | seen or new | id | channel id | date | title');
        T.pool.filter((v) => !v.bad).forEach((v) => L.push(['video', T.seen.indexOf(v.id) >= 0 ? 'seen' : 'new', v.id, v.ch || '', (v.last || v.at || '').slice(0, 10), (v.title || '').replace(/\n/g, ' ')].join(' | ')));
        L.push('#', '# word | points | word (words from the names of videos, and how they have gone down)');
        Object.keys(T.words).sort((a, b) => Math.abs(T.words[b]) - Math.abs(T.words[a])).slice(0, 60).forEach((w) => L.push(['word', +T.words[w].toFixed(1), w].join(' | ')));
        L.push('#', '# Add YouTube links below, one to a line:');
        return L.join('\n') + '\n';
      }
      function fromText(text) {
        const got = { channels: 0, videos: 0, words: 0, links: 0 };
        forget();
        String(text || '').split(/\r?\n/).forEach((line) => {
          const t = line.trim(); if (!t || t[0] === '#' || /^VR Portal video profile/i.test(t)) return;
          const p = t.split('|').map((x) => x.trim());
          if (p[0] === 'channel' && p.length >= 5 && p[4]) { T.ch[p[4]] = { name: p[3], w: clamp(+p[1] || 0, -6, 6), follow: p[2] === 'follow' }; got.channels++; }
          else if (p[0] === 'video' && p.length >= 6 && /^[\w-]{11}$/.test(p[2])) { add({ id: p[2], ch: p[3], chName: (T.ch[p[3]] || {}).name || '', at: p[4], last: p[4], title: p.slice(5).join(' | ') }); if (p[1] === 'seen') T.seen.push(p[2]); got.videos++; }
          else if (p[0] === 'word' && p.length >= 3 && p[2]) { T.words[p[2].toLowerCase()] = clamp(+p[1] || 0, -3, 3); got.words++; }
          else { const id = vidId(t); if (id && !T.pool.some((v) => v.id === id)) { add({ id, ch: '', title: '', at: '' }); got.links++; } }
        });
        save();
        return got;
      }
      // how the last one went: 'end' (it played out), 'skip' (Next), 'more', 'less', 'bad' (it would not play); frac: how much of it was watched
      function went(how, frac) {
        const v = st.cur; if (!v || !v.ch) return 0;
        if (how === 'bad') { v.bad = true; save(); return 0; }
        const c = chOf(v.ch, v.chName), d = how === 'more' ? 2 : how === 'less' ? -3 : frac >= 0.7 ? 1 : frac < 0.3 ? -1 : 0;
        c.w = clamp(c.w + d, -6, 6);
        if (how === 'more') c.follow = true; if (how === 'less') c.follow = false;
        wordsOf(v.title).forEach((w) => (T.words[w] = clamp((T.words[w] || 0) + d * 0.3, -3, 3)));
        save();
        return d;
      }
      function forget() { gen++; T.ch = {}; T.words = {}; T.seen = []; T.pool = []; T.fetched = {}; st.cur = null; Object.keys(session).forEach((k) => delete session[k]); save(); }
      const summary = () => { const f = Object.keys(T.ch).filter((id) => T.ch[id].follow).map((id) => T.ch[id].name || id); return (f.length ? 'Following: ' + f.slice(0, 8).join(', ') + '. ' : '') + fresh().length + ' videos lined up.'; };
      // the videos of a playlist, in its order (ids are all the player gives; names come as each is played)
      function addList(listId, ids) { let n = 0; (ids || []).slice(0, 200).forEach((id, i) => { if (!/^[\w-]{11}$/.test(id)) return; const had = T.pool.find((v) => v.id === id); if (had) { had.ord = i; had.list = listId; } else { T.pool.push({ id, ch: '', title: '', at: '', ord: i, list: listId }); n++; } }); T.fetched['list:' + listId] = Date.now(); save(); return n; }
      return { on: () => !!key(), T, st, fill, pick, began, went, meta, score, fresh, forget, summary, wordsOf, toText, fromText, addList };
    })();
    // ---------- a video screen in the room ----------
    // A YouTube video on a screen that stays put in the room, the way a headset's own video app shows one. A web page
    // cannot draw another site's video into its 3D picture (the browser forbids reading it), so the video is YouTube's
    // own player, laid over the view: one player for each eye, kept in step, each put where the lens will show it at
    // the same place in the room. Left alone by this: 360 and VR videos (the player shows them flat on a phone).
    // The left player carries the sound; the right one is silent. It starts silent: a phone lets a video start by
    // itself only without sound, and Sound is then tried from the window's button.
    const VID = { on: false, box: null, eyes: [], players: [], ready: 0, timer: 0, W: 480, H: 270, shrink: 1, half: +VRE.store.get('vrHomeVideoSize2', 0.56) || 0.56 /* half the screen's width as a tangent: 0.56 is 58 degrees across */, log: { opened: 0, ready: 0, played: false, sound: '', err: '' } };
    const vidId = (text) => { const t = String(text || '').trim(), m = /(?:[?&]v=|youtu\.be\/|\/embed\/|\/shorts\/|\/live\/)([\w-]{11})/.exec(t); return m ? m[1] : /^[\w-]{11}$/.test(t) ? t : ''; };
    const vidList = (text) => { const m = /[?&]list=([\w-]{10,})/.exec(String(text || '')); return m ? m[1] : ''; }; // a playlist link: Next and Previous then work in the viewer
    const VID_FIRST = 'aqz-KE-bpKQ'; // a free film (Big Buck Bunny, from the Blender Foundation), until the owner pastes a link
    function closeVideo(stay) {
      if (!VID.on) return;
      const back = VID.fromWall && !stay; VID.fromWall = false;
      VID.out = ''; VID.apart = false; VID.offAt = 0; VID.grace = 0; VID.mv = null; VID.userPaused = false; VID.rate = 1; // (nothing of one video's troubles is carried to the next)
      VID.inFront = null; VID.fade = null; VID.busyAt = null; VID.dim = false; if (VID.btns === false && opts && opts.onFade) opts.onFade(true); VID.btns = true;
      VID.on = false; VID.closedAt = performance.now(); clearInterval(VID.timer);
      VID.players.forEach((p) => { try { p.destroy(); } catch (e) {} });
      VID.players = []; VID.eyes = []; VID.ready = 0;
      if (VID.box) { VID.box.remove(); VID.box = null; }
      const w = wins.get('video'); if (w) w.close();
      if (back && sh && sh.S.on && !sh.S.game) setTimeout(() => { if (!VID.on && !wins.get('wall') && sh.S.on && !sh.S.game) openWall(); }, 60); // (back to the wall it was chosen from)
    }
    // How fine a picture YouTube sends is its own choice, made from the size of the player it is given. So a finer
    // picture is asked for by making each player larger (in its own points) and drawing it smaller: the same size in
    // the room, more detail in it. Three steps; the larger ones take more of the connection and of the phone.
    const QUAL = [['standard', 480, 270], ['high', 854, 480], ['top', 1280, 720]];
    const SHARP = 'vreSharp';
    const EDGE0 = [17, 30, 45], EDGE_STEP = 10, EDGE_MAX = 90; // (the starting Edge for each picture size: 30 measured at high, the others scaled to their width, unmeasured)
    function openVideo() {
      if (VID.on) { closeVideo(); sh.note('Video closed', 1200); return; }
      VID.q = Math.max(0, Math.min(2, Math.round(+store.get('vrHomeVideoQ', 1)) || 0)); VID.W = QUAL[VID.q][1]; VID.H = QUAL[VID.q][2];
      VID.sharp = !!store.get('vrHomeVideoSharp', false);
      // "Edge": how much more of the player's left side to slide off the screen, on top of the phone's margin, in the
      // player's own points. The phone (29 Nov 2026, Picture: high) still showed a black strip of about 30 points after
      // the margin was taken off, so the margin alone is not the whole of it. The page cannot see inside YouTube's frame
      // to measure the strip, so the owner steps it from the window until the strip is gone; kept for each picture size.
      VID.edge = Math.max(0, Math.min(EDGE_MAX, Math.round(+store.get('vrHomeVideoEdge' + VID.q, EDGE0[VID.q])) || 0));
      // "Sharpen": the nearest a page can come to the sharpening pass of a game upscaler. The video's own pixels cannot
      // be read (it is another site's), so nothing can be rebuilt from them; but the browser can be asked to run a
      // small sharpening filter over the player as it draws it, at the player's full size, before it is scaled down.
      if (!document.getElementById(SHARP)) { const d = document.createElement('div'); d.style.cssText = 'position:absolute;width:0;height:0;overflow:hidden'; d.innerHTML = '<svg width="0" height="0"><filter id="' + SHARP + '" x="0" y="0" width="100%" height="100%"><feConvolveMatrix order="3" preserveAlpha="true" kernelMatrix="0 -0.6 0 -0.6 3.4 -0.6 0 -0.6 0"/></filter></svg>'; document.body.appendChild(d); }
      const sharpen = () => VID.eyes.forEach((E) => { const f = VID.sharp && VID.sharpNow !== false ? 'url(#' + SHARP + ') contrast(1.04) saturate(1.06)' : ''; if (E.hold.style.filter !== f) E.hold.style.filter = f; }); /* (sharpNow: the sharpening rests while the screen is off towards the edge of the view; see placeVideo) */
      VID.sharpen = sharpen; VID.sharpNow = true; VID.sharpAt = 0;
      const resume = VID.resume; VID.resume = null;
      const link = VRE.store.get('vrHomeVideo', ''), list = resume && resume.single ? '' : vidList(link), auto = !list; // (a card picked on the wall plays that one video: the pasted playlist is not handed to YouTube, which would start wherever it had last got to)
      // // (resume: reopened at another quality: the same video, from where it was) // (it plays on by itself unless a playlist was pasted, which runs its own order)
      const lined = auto && !vidId(link) ? REC.pick(Date.now(), 1) : null; // (no link, but things are lined up from before: start with the best of them)
      const id = (resume && resume.id) || vidId(link) || (list ? '' : lined ? lined.id : VID_FIRST);
      VID.list = list; VID.title = ''; VID.auto = auto; VID.asked = {};
      // on to the next video, chosen by REC; how: why this one is being left
      const advance = (how) => {
        const a = VID.players[0]; if (!a || !a.loadVideoById) return;
        let frac = 0; try { const d = a.getDuration ? a.getDuration() : 0; frac = how === 'end' ? 1 : d > 0 ? a.getCurrentTime() / d : 0; } catch (e) {}
        REC.went(how, frac);
        const v = REC.pick(Date.now(), Math.random());
        if (!v) { sh.note(['Nothing more is lined up', REC.st.err || (REC.on() ? 'Paste another link to start from' : 'Add links to your video profile')], 2800); return; }
        VID.players.forEach((p) => { try { p.loadVideoById(v.id); } catch (e) {} });
        REC.began(v); VID.log.auto = (VID.log.auto || 0) + 1;
        if (REC.on() && REC.fresh().length < 5) REC.fill(v.id); // (little left: ask for more, starting from this one)
      };
      VID.advance = advance;
      // The black strip down the left of the video (the phone, 28 Nov 2026: a strip about 59 points wide in both eyes, the
      // picture pushed right by as much and cut off at the right). On an iPhone held sideways the screen has a margin kept
      // clear of the camera island, and a page that draws under it (as this one must) can read its width. YouTube's
      // player reads the same figure from inside its frame and leaves that much of its own left edge empty, though the
      // frame is nowhere near the island. So the frame is made that much wider and slid that much to the left: the empty
      // strip falls outside the screen's edge, where it is cut off, and the picture fills the screen.
      const notch = () => {
        if (typeof window.__notch === 'number') return window.__notch; // (for the checks)
        if (!VID.probe) { VID.probe = document.createElement('div'); VID.probe.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)'; document.body.appendChild(VID.probe); }
        try { const cs = getComputedStyle(VID.probe); VID.margins = [cs.paddingLeft, cs.paddingRight, cs.paddingTop, cs.paddingBottom].map((v) => Math.round(parseFloat(v) || 0)); } catch (err) {} // (all four, for the report)
        return Math.max(0, Math.round(parseFloat(getComputedStyle(VID.probe).paddingLeft) || 0));
      };
      const fitNotch = () => {
        VID.notch = notch(); const n = VID.notch + (VID.edge || 0);
        VID.players.forEach((p) => { try { const f = p.getIframe && p.getIframe(); if (!f || f.__notch === n) return; f.__notch = n; f.style.display = 'block'; f.style.maxWidth = 'none'; f.style.width = VID.W + n + 'px'; f.style.height = VID.H + 'px'; f.style.marginLeft = -n + 'px'; if (p.setSize) p.setSize(VID.W + n, VID.H); } catch (e) {} });
      };
      VID.on = true; VID.log.opened++; VID.log.err = '';
      const box = (VID.box = document.createElement('div'));
      box.id = 'vidBox'; box.style.cssText = 'position:absolute;left:0;top:0;right:0;bottom:0;pointer-events:none;overflow:hidden;z-index:1';
      const n = sh.STEREO ? 2 : 1;
      for (let i = 0; i < n; i++) {
        const eye = document.createElement('div'), hold = document.createElement('div'), slot = document.createElement('div');
        eye.style.cssText = 'position:absolute;top:0;bottom:0;overflow:hidden;' + (n === 2 ? 'width:50%;left:' + (i ? '50%' : '0') : 'left:0;right:0');
        hold.style.cssText = 'position:absolute;left:0;top:0;width:' + VID.W + 'px;height:' + VID.H + 'px;transform-origin:50% 50%;visibility:hidden;background:#000;border-radius:6px;overflow:hidden;will-change:transform';
        hold.appendChild(slot); eye.appendChild(hold); box.appendChild(eye); VID.eyes.push({ eye, hold, slot });
      }
      document.getElementById('vreView').appendChild(box);
      sharpen();
      const P0 = () => { const a = VID.players[0]; return a && a.playVideo ? a : null; };
      const B = (id, col, row, label, select) => ({ id, x: 30 + col * 312, y: 125 + row * 120, w: 290, h: 100, label, select });
      // the bar along the top: how far through the video is; pinch on it and turn your head to wind through it
      const clock = (s) => { s = Math.max(0, Math.round(s || 0)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
      const span = () => { const a = P0(); let d = 0, t = 0; try { d = a && a.getDuration ? a.getDuration() || 0 : 0; t = a ? a.getCurrentTime() || 0 : 0; } catch (e) {} return [VID.windTo != null && performance.now() - VID.windAt < 1500 ? VID.windTo : t, d]; };
      const bar = { id: 'wind', x: 30, y: 30, w: 1226, h: 75, label: () => { const s = span(); return s[1] ? clock(s[0]) + ' of ' + clock(s[1]) : 'Pinch here and turn your head to wind'; }, value: () => { const s = span(); return s[1] ? Math.max(0, Math.min(1, s[0] / s[1])) : 0; },
        slide(f) { const a = P0(), s = span(); if (!a || !s[1]) return; VID.windTo = Math.max(0, Math.min(s[1] - 1, f * s[1])); VID.windAt = performance.now(); if (VID.windAt - (VID.windSent || 0) > 220) { VID.windSent = VID.windAt; a.seekTo(VID.windTo, true); } clearTimeout(VID.windT); VID.windT = setTimeout(() => { const p = P0(); if (p && VID.windTo != null) p.seekTo(VID.windTo, true); }, 260); } }; // (the player is told at most four times a second while winding, and once more where the winding stopped)
      const from = () => { const v = REC.st.cur, c = v && REC.T.ch[v.ch]; return VID.auto && c ? 'From ' + (c.name || 'this channel') + (c.follow ? ' (following)' : '') : ''; };
      const win = wins.open({ id: 'video', title: 'Video', w: 1.3, h: 0.8,
        draw(x, W) { wins.text(x, W, [VID.log.err || (VID.ready < VID.eyes.length ? 'Loading the video' : VID.title || ''), from()], { px: 44, y: 610 }); },
        spots: [bar,
          B('play', 0, 0, () => (VID.playing ? 'Pause' : 'Play'), () => { const a = P0(); if (!a) return; VID.userPaused = !!VID.playing; if (VID.playing) a.pauseVideo(); else { // Play also clears whatever the eyes were doing: both shown, both asked to play, five seconds before anything is judged
            VID.apart = false; VID.offAt = 0; VID.out = ''; VID.grace = performance.now() + 5000; VID.eyes.forEach((E) => { E.blank = false; }); VID.players.forEach((pl) => { try { pl.playVideo(); } catch (err) {} }); } }), // (userPaused: paused by the owner, not held for an advert)
          B('back', 1, 0, 'Back 10 s', () => { const a = P0(); if (a) a.seekTo(Math.max(0, a.getCurrentTime() - 10), true); }),
          B('fwd', 2, 0, 'On 10 s', () => { const a = P0(); if (a) a.seekTo(a.getCurrentTime() + 10, true); }),
          B('sound', 3, 0, () => (VID.sound ? 'Sound off' : 'Sound on'), () => { const a = P0(); if (!a) return; VID.sound = !VID.sound; if (VID.sound) { a.unMute(); a.setVolume(100); a.playVideo(); VID.log.sound = 'asked'; } else a.mute(); }),
          B('prev', 0, 1, 'Previous', () => { const a = P0(); if (!a) return; if (VID.list) a.previousVideo(); else a.seekTo(0, true); }),
          B('next', 1, 1, 'Next', () => { const a = P0(); if (!a) return; if (VID.list) a.nextVideo(); else if (VID.auto) advance('skip'); else sh.note(['One video only', 'Paste a playlist link, or add a', 'YouTube key for auto-play'], 2600); }),
          B('size', 2, 1, () => 'Size ' + (VID.half < 0.5 ? 'S' : VID.half < 0.65 ? 'M' : 'L'), () => { VID.half = VID.half < 0.5 ? 0.56 : VID.half < 0.65 ? 0.7 : 0.42; VRE.store.set('vrHomeVideoSize2', VID.half); }),
          B('close', 3, 1, 'Close', () => closeVideo()),
        ].concat(auto ? [
          Object.assign(B('more', 0, 2, 'More like this', () => { const v = REC.st.cur; REC.went('more', 1); sh.note(v && v.chName ? ['Following', v.chName] : 'Noted', 1800); win.redraw(); }), { w: 446 }),
          Object.assign(B('less', 2, 2, 'Less like this', () => { sh.note('Noted: less of that', 1500); advance('less'); }), { x: 498, w: 446 }),
        ] : []).concat([
          // the room round the screen, changed from here: your own room, your room dimmed, or the dusk sky (the Surroundings window has the fine dial)
          B('room', 3, 2, () => 'Room: ' + (room ? room.label() : '-'), () => { const said = room && room.step(); if (said) sh.note(said, 1300); win.redraw(); }),
          Object.assign(B('qual', 0, 3, () => 'Picture: ' + QUAL[VID.q][0], () => { const a = P0(); let t = 0; try { t = a ? a.getCurrentTime() || 0 : 0; } catch (err) {} const nq = (VID.q + 1) % 3; store.set('vrHomeVideoQ', nq); VID.resume = { id: (REC.st.cur && REC.st.cur.id) || '', t }; sh.note(['Picture: ' + QUAL[nq][0], 'Loading it again'], 2200); const fw = VID.fromWall; closeVideo(true); VID.fromWall = fw; openVideo(); }), { w: 394 }),
          Object.assign(B('sharp', 2, 3, () => 'Sharpen: ' + (VID.sharp ? 'on' : 'off'), () => { VID.sharp = !VID.sharp; store.set('vrHomeVideoSharp', VID.sharp); sharpen(); win.redraw(); }), { x: 438, w: 394 }),
          // a black strip down the video's left: each pinch slides the picture 10 more of its points to the left, then round to none
          Object.assign(B('edge', 3, 3, () => 'Edge: ' + VID.edge, () => { VID.edge = VID.edge + EDGE_STEP > EDGE_MAX ? 0 : VID.edge + EDGE_STEP; store.set('vrHomeVideoEdge' + VID.q, VID.edge); fitNotch(); sh.note(VID.edge ? ['Edge ' + VID.edge, 'Pinch again if the black strip is still there'] : 'Edge: none', 1600); win.redraw(); }), { x: 846, w: 380 }),
        ]) });
      VID.win = win;
      // The screen opens in front of you, its middle where you are looking (kept between a little below and a little
      // above level), not where its window was last left: on the phone (29 Nov 2026) it had been left far down, opened
      // there by itself, and could not be found. Setting straight ahead again (Recenter) brings it back in front too.
      const inFront = () => {
        const f = new THREE.Vector3(); sh.camera.getWorldDirection(f);
        const up = Math.max(-8, Math.min(18, Math.asin(Math.max(-1, Math.min(1, f.y))) * 180 / Math.PI)) * Math.PI / 180;
        win.yaw = Math.atan2(f.x, -f.z);
        win.pitch = up - (Math.atan((0.8 * (win.s || 1) * 0.4) / 2 / 1.5) + Math.atan(VID.half * 0.5625) + 0.035);
      };
      inFront(); VID.inFront = inFront;
      // An iPhone in Low Power Mode draws 30 pictures a second and will not start a video by itself: said here, where it matters
      if (sh.perf && sh.perf.ft > 30 && sh.perf.ft < 37) setTimeout(() => { if (VID.on) sh.note(['Low Power Mode looks to be on', 'Videos may not start: switch it off'], 5000); }, 1200);
      const make = () => {
        if (!VID.on) return;
        VID.eyes.forEach((E, i) => {
          const vars = { playsinline: 1, controls: 0, rel: 0, fs: 0, disablekb: 1, mute: 1, autoplay: 1, iv_load_policy: 3 };
          if (list) { vars.listType = 'playlist'; vars.list = list; }
          if (resume && resume.t > 3) vars.start = Math.floor(resume.t);
          const opts = { width: VID.W + notch() + (VID.edge || 0), height: VID.H, playerVars: vars }; if (id) opts.videoId = id;
          VID.players[i] = new YT.Player(E.slot, Object.assign(opts, {
            events: {
              onReady(ev) { VID.ready++; VID.log.ready++; fitNotch(); try { ev.target.mute(); ev.target.playVideo(); } catch (e) {} if (win.redraw) win.redraw(); },
              onStateChange(ev) { if (i === 0) { VID.playing = ev.data === 1; if (ev.data === 1) VID.userPaused = false; if (VID.playing) VID.log.played = true; if (ev.data === 0 && VID.auto) advance('end'); if (win.redraw) win.redraw(); } }, // (0: the video played out: on to the next)
              onError(ev) { VID.log.err = ev.data === 101 || ev.data === 150 ? 'This video may only be played on YouTube itself' : ev.data === 100 ? 'This video was not found' : 'The video did not play (' + ev.data + ')'; if (win.redraw) win.redraw(); if (i === 0 && VID.auto) { clearTimeout(VID.badT); VID.badT = setTimeout(() => { if (VID.on) advance('bad'); }, 1200); } }, // (auto-play: one that will not play is set aside and the next tried)
            } }));
        });
        // the right-hand player follows the left: same state, and pulled back in step when it drifts a quarter of a second
        VID.timer = setInterval(() => {
          fitNotch(); // (the phone may have been turned the other way up since)
          const a = VID.players[0], b = VID.players[1];
          if (!a || !a.getPlayerState) return;
          const st = a.getPlayerState();
          if (st === 1 && VID.near && win.redraw) win.redraw(); // (the bar moves on while the buttons are in use)
          if (VID.sound && VID.log.sound === 'asked' && st === 1) VID.log.sound = a.isMuted && a.isMuted() ? 'refused' : 'on';
          try { const d = a.getVideoData ? a.getVideoData() || {} : {}, t = d.title || ''; if (t !== VID.title) { VID.title = t; VID.log.err = ''; if (win.redraw) win.redraw(); }
            if (VID.auto && t && REC.st.cur && (!d.video_id || d.video_id === REC.st.cur.id) && REC.meta(t, d.author || '') && win.redraw) win.redraw(); } catch (e) {} // (the film's name, under the buttons; and into the profile, when that is all that is known of it)
          // "channels like it": a video from a channel not yet followed that has held attention for 45 seconds is offered, once
          if (VID.auto && st === 1) { const v = REC.st.cur, c = v && REC.T.ch[v.ch]; if (c && !c.follow && !VID.asked[v.ch] && a.getCurrentTime() > 45) { VID.asked[v.ch] = true; sh.note(['This is from ' + (c.name || 'a new channel'), 'Pick More like this to follow it'], 4500); } }
          if (!b || !b.getPlayerState) return;
          if (VID.list && a.getPlaylistIndex && b.playVideoAt && a.getPlaylistIndex() >= 0 && a.getPlaylistIndex() !== b.getPlaylistIndex()) { b.playVideoAt(a.getPlaylistIndex()); return; } // (the same film of the list in both eyes)
          // ---- the same picture in both eyes ----
          // The two players are separate, and YouTube may give one of them an advert and not the other; or one may
          // simply fail to start (an iPhone in Low Power Mode will not start a video by itself). The player does not
          // say which. An earlier version paused the good eye to wait for the other; on the phone (29 Nov 2026, Low
          // Power Mode, after an advert) that left one eye on a still picture and the other blank for good, and no
          // button helped. So now NOTHING IS PAUSED here, and nothing can be left waiting:
          //   - an eye is "out" when it is not playing (unstarted, loading, cued, or the left one paused by nobody
          //     here), or says it is playing while its clock stands still and the other's runs;
          //   - one eye out, for a second (two and a half if it is only loading): for the first 20 seconds the eye
          //     that is out is the one shown and the playing eye is hidden, since it is most likely an advert, which
          //     should be seen; after 20 seconds it is taken to be stuck, and the playing eye is shown instead;
          //   - both out: the left eye, which has the sound, is shown;
          //   - an eye that is out is asked to play every two seconds;
          //   - when neither is out, both are shown and the right is brought to the left's moment.
          const now2 = performance.now(), tA = a.getCurrentTime() || 0, tB = b.getCurrentTime() || 0, sB = b.getPlayerState(), E0 = VID.eyes[0], E1 = VID.eyes[1];
          const mv = (VID.mv = VID.mv || [{ t: -1, at: 0, run: 0 }, { t: -1, at: 0, run: 0 }]);
          [tA, tB].forEach((t, i) => { const m = mv[i], d = t - m.t; if (d > 0.04 && d < 1.5) { if (++m.run >= 2) m.at = now2; } else m.run = 0; m.t = t; }); // (a clock "runs" when it has gone forward by small steps twice in a row; a jump is not running)
          const movA = now2 - mv[0].at < 1000, movB = now2 - mv[1].at < 1000, idle = (s) => s === -1 || s === 3 || s === 5;
          const aOut = idle(st) || st === 2 || (st === 1 && !movA && movB), bOut = idle(sB) || (sB === 1 && !movB && movA); // (the right eye paused is no sign: only the follower below pauses it, and starts it again)
          const slow = !aOut ? sB === 3 : !bOut ? st === 3 : false; // (only loading: given longer before anything is done)
          const off = !VID.userPaused && now2 > (VID.grace || 0) && (aOut || bOut);
          if (off) VID.offAt = VID.offAt || now2; else VID.offAt = 0;
          const since = off ? now2 - VID.offAt : 0;
          if (off && since > (slow ? 2500 : 900)) {
            if (!VID.apart) { VID.apart = true; VID.log.adverts = (VID.log.adverts || 0) + 1; VID.told = false; }
            const stuck = since > (VID.switchMs || 20000);
            VID.out = aOut && bOut ? 'ab' : aOut ? 'a' : 'b';
            if (aOut && bOut) { E0.blank = false; E1.blank = true; }
            else if (aOut) { E0.blank = stuck; E1.blank = !stuck; }
            else { E1.blank = stuck; E0.blank = !stuck; }
            if (stuck && !VID.told) { VID.told = true; VID.log.stuck = (VID.log.stuck || 0) + 1; sh.note(aOut && bOut ? ['The video has not started', 'Low Power Mode stops it: switch it off'] : ['One eye has not started', 'Showing the other'], 4000); }
            if (now2 - (VID.nudgeAt || 0) > 2000) { VID.nudgeAt = now2; try { if (aOut) a.playVideo(); if (bOut) b.playVideo(); } catch (err) {} }
            return;
          }
          if (VID.apart && !off) { // neither is out: together again
            VID.apart = false; VID.out = ''; E0.blank = false; E1.blank = false; mv[0].at = mv[1].at = now2; VID.grace = now2 + 3000; // (three seconds before anything is judged again: the jump below sets a player loading)
            if (Math.abs(tA - tB) > 0.6) b.seekTo(tA + 0.05, true);
            if (b.getPlayerState() !== 1 && st === 1) b.playVideo();
            return;
          }
          if (!VID.apart) { VID.out = ''; if (E0) E0.blank = false; if (E1) E1.blank = false; }
          if (off) return; // (not yet a second: wait and see)
          // In step to a sixteenth of a second. A small drift is closed by running the right eye a little fast or
          // slow (it is silent, so that cannot be heard, and nothing stops to reload); only a large one is jumped.
          const rate = (r) => { if (VID.rate !== r && b.setPlaybackRate) { try { b.setPlaybackRate(r); } catch (err) {} VID.rate = r; } };
          if (st === 1) {
            if (sB !== 1) b.playVideo();
            const d = tA - tB;
            if (Math.abs(d) > 0.6) { b.seekTo(tA + 0.05, true); rate(1); VID.log.jumps = (VID.log.jumps || 0) + 1; }
            else if (Math.abs(d) > 0.06) rate(d > 0 ? 1.25 : 0.75);
            else rate(1);
          } else if (st === 2 && sB === 1) b.pauseVideo();
        }, 250);
      };
      if (auto) (REC.on() ? REC.fill(id === VID_FIRST ? '' : id) : Promise.resolve()).then(() => { const v = REC.T.pool.find((p) => p.id === id); REC.began(v || { id }); if (VID.on && win.redraw) win.redraw(); if (REC.st.err) VID.log.err = 'Auto-play: ' + REC.st.err; });
      withYT(make, () => { VID.log.err = 'YouTube could not be reached'; if (win.redraw) win.redraw(); });
    }
    // YouTube's player library, loaded once; then(fn) when it is there
    function withYT(fn, fail) {
      if (window.YT && window.YT.Player) { fn(); return; }
      const prev = window.onYouTubeIframeAPIReady;
      window.onYouTubeIframeAPIReady = () => { if (prev) prev(); fn(); };
      if (!document.getElementById('ytApi')) { const s = document.createElement('script'); s.id = 'ytApi'; s.src = 'https://www.youtube.com/iframe_api'; s.onerror = () => { if (fail) fail(); }; document.head.appendChild(s); }
    }
    // A pasted playlist, turned into cards. Without a key the only thing that will say what is in a playlist is the
    // player itself: a small one is made out of sight with the list cued (not played), asked for the list's video
    // ids, and thrown away. Asked again for the same list at most every six hours.
    function fetchList(listId, done) {
      if (!listId || VID.listBusy || Date.now() - (REC.T.fetched['list:' + listId] || 0) < 6 * 36e5) return false;
      VID.listBusy = true;
      const box = document.createElement('div'); box.style.cssText = 'position:fixed;left:-4000px;top:0;width:200px;height:113px;overflow:hidden;visibility:hidden;pointer-events:none';
      const slot = document.createElement('div'); box.appendChild(slot); document.body.appendChild(box);
      let pl = null, tries = 0;
      const end = (ids) => { VID.listBusy = false; try { if (pl && pl.destroy) pl.destroy(); } catch (err) {} box.remove(); const n = ids ? REC.addList(listId, ids) : 0; VID.log.list = (ids ? ids.length : 0) + ' videos read from the playlist, ' + n + ' new'; if (!ids) VID.log.list = 'the playlist could not be read'; if (done) done(n); };
      withYT(() => {
        pl = new YT.Player(slot, { width: 200, height: 113, playerVars: { listType: 'playlist', list: listId, playsinline: 1, mute: 1, autoplay: 0 }, events: {
          onReady() { const poll = setInterval(() => { let ids = null; try { ids = pl.getPlaylist && pl.getPlaylist(); } catch (err) {} if (ids && ids.length) { clearInterval(poll); end(ids); } else if (++tries > 24) { clearInterval(poll); end(null); } }, 300); },
          onError() { end(null); } } });
      }, () => end(null));
      return true;
    }
    // ---------- the wall: videos to choose from, as a wall of pictures ----------
    // Three shelves: Up next (what the choosing rule would play, best first), Watch again (what has been watched,
    // latest first) and Following (videos of followed channels, newest first), six to a page. A card is the video's
    // picture, its name and its maker; pinch it and it plays on the screen. Closing the screen comes back here.
    // The pictures are YouTube's own small ones (i.ytimg.com), drawn into the window; if the phone will not let a
    // page use them, a card shows a plain panel with the name instead. What is on the shelves is the profile: with
    // no key, only what has been watched or added by link; with a key, the makers' newest and videos like them.
    const thumbs = {};
    const thumb = (id, again) => {
      let t = thumbs[id];
      if (!t) {
        t = thumbs[id] = { img: new Image(), ok: false, bad: false };
        t.img.crossOrigin = 'anonymous';
        t.img.onload = () => { t.ok = true; VID.log.thumbs = (VID.log.thumbs || 0) + 1; again(); };
        t.img.onerror = () => { t.bad = true; VID.log.thumbsBad = (VID.log.thumbsBad || 0) + 1; };
        t.img.src = 'https://i.ytimg.com/vi/' + id + '/mqdefault.jpg';
      }
      return t;
    };
    const WALL = { tab: 'next', page: 0 };
    const shelf = (tab) => {
      const now = Date.now(), T = REC.T, seen = (v) => T.seen.indexOf(v.id) >= 0, ok = T.pool.filter((v) => !v.bad);
      let list = tab === 'again' ? ok.filter(seen).sort((a, b) => String(b.last || '').localeCompare(String(a.last || '')))
        : tab === 'follow' ? ok.filter((v) => T.ch[v.ch] && T.ch[v.ch].follow).sort((a, b) => String(b.at || '').localeCompare(String(a.at || '')))
        : REC.fresh().map((v) => [REC.score(v, now), v]).sort((a, b) => b[0] - a[0]).map((r) => r[1]);
      if (tab === 'next') { // the link pasted on the start page comes first, and a free film when there is nothing at all
        const pasted = vidId(store.get('vrHomeVideo', ''));
        if (pasted && !list.some((v) => v.id === pasted)) list = [T.pool.find((v) => v.id === pasted) || { id: pasted, title: 'The video you pasted' }].concat(list);
        if (!list.length && !ok.length) list = [{ id: VID_FIRST, title: 'Big Buck Bunny (a free film, to try the screen)', chName: 'Blender Foundation' }];
      }
      return list;
    };
    function playFromWall(id) {
      const w = wins.get('wall'); if (w) w.close();
      if (VID.on) closeVideo(true);
      VID.resume = { id, t: 0, single: true }; VID.fromWall = true; openVideo();
    }
    function openWall() {
      const had = wins.get('wall'); if (had) { had.close(); return null; }
      const PER = 6, pages = () => Math.max(1, Math.ceil(shelf(WALL.tab).length / PER));
      const tab = (id, x, w, label) => ({ id: 'tab-' + id, x, y: 20, w, h: 78, label: () => label, select() { WALL.tab = id; WALL.page = 0; win.redraw(); }, paint(c, sp) { if (WALL.tab === id) { c.fillStyle = 'rgba(255,216,138,0.9)'; c.fillRect(sp.x + 18, sp.y + sp.h - 9, sp.w - 36, 5); } } });
      const lines = (c, text, max, n) => { const words = String(text || '').split(/\s+/), out = []; let cur = ''; words.forEach((wd) => { const t = cur ? cur + ' ' + wd : wd; if (c.measureText(t).width > max && cur) { out.push(cur); cur = wd; } else cur = t; }); if (cur) out.push(cur); if (out.length > n) { out.length = n; out[n - 1] = out[n - 1].replace(/.{0,3}$/, '') + '...'; } return out; };
      const card = (i) => ({ id: 'card' + i, x: 30 + (i % 3) * 515, y: 118 + Math.floor(i / 3) * 400, w: 495, h: 384,
        select() { const v = shelf(WALL.tab)[WALL.page * PER + i]; if (v) playFromWall(v.id); },
        paint(c, sp, hot) {
          const v = shelf(WALL.tab)[WALL.page * PER + i];
          if (!v) { c.clearRect(sp.x - 3, sp.y - 3, sp.w + 6, sp.h + 6); c.fillStyle = 'rgba(8,13,26,0.92)'; c.fillRect(sp.x - 3, sp.y - 3, sp.w + 6, sp.h + 6); return; } // (an empty place on the shelf: no card)
          const t = thumb(v.id, () => { const w = wins.get('wall'); if (w) w.redraw(); }), px = sp.x + 8, py = sp.y + 8, pw = sp.w - 16, ph = Math.round(pw * 9 / 16);
          if (t.ok) { try { c.drawImage(t.img, px, py, pw, ph); } catch (err) { t.ok = false; t.bad = true; } }
          if (!t.ok) { c.fillStyle = 'rgba(127,200,255,0.16)'; c.fillRect(px, py, pw, ph); c.fillStyle = INK2; c.font = (VRE.type ? VRE.type.font(700, 90) : '700 90px system-ui, sans-serif'); c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('▶', px + pw / 2, py + ph / 2); }
          if (REC.T.seen.indexOf(v.id) >= 0) { c.fillStyle = 'rgba(8,13,26,0.78)'; c.fillRect(px, py + ph - 44, 170, 44); c.fillStyle = INK2; c.font = (VRE.type ? VRE.type.font(600, 36) : '600 36px system-ui, sans-serif'); c.textAlign = 'left'; c.textBaseline = 'middle'; c.fillText('Watched', px + 12, py + ph - 21); }
          // (words: 44 points on a wall drawn a quarter larger than its canvas, about 2.1 degrees: near the 2.3 that reads easily, the most that fits two lines to a card)
          c.fillStyle = INK2; c.font = (VRE.type ? VRE.type.font(600, 44) : '600 44px system-ui, sans-serif'); c.textAlign = 'left'; c.textBaseline = 'top';
          const tl = lines(c, v.title || 'A video (named when it plays)', pw - 8, 2);
          tl.forEach((ln, k) => c.fillText(ln, px + 4, py + ph + 6 + k * 48));
          if (v.chName && tl.length < 2) { c.fillStyle = 'rgba(233,238,245,0.66)'; c.font = (VRE.type ? VRE.type.font(500, 38) : '500 38px system-ui, sans-serif'); c.fillText(lines(c, v.chName, pw - 8, 1)[0] || '', px + 4, py + ph + 6 + 50); }
        } });
      const INK2 = '#e9eef5';
      const win = wins.open({ id: 'wall', title: 'Videos', w: 2.0, h: 1.275, px: 800,
        draw(c, W) {
          const n = shelf(WALL.tab).length;
          c.fillStyle = 'rgba(233,238,245,0.7)'; c.font = (VRE.type ? VRE.type.font(500, 40) : '500 40px system-ui, sans-serif'); c.textAlign = 'right'; c.textBaseline = 'middle';
          c.fillText(n ? (WALL.page + 1) + ' of ' + pages() : '', 1240, 59);
          if (!n) wins.text(c, W, WALL.tab === 'again' ? ['Nothing watched yet.'] : WALL.tab === 'follow' ? ['No channels followed yet.', 'Pick More like this while a video plays.'] : ['Nothing is lined up.', 'Add links to your profile file, or a', 'YouTube key, on the start page.'], { px: 50, y: 330 });
        },
        spots: [tab('next', 30, 300, 'Up next'), tab('again', 345, 360, 'Watch again'), tab('follow', 720, 300, 'Following'),
          { id: 'prev', x: 1260, y: 20, w: 150, h: 78, label: '‹', select() { WALL.page = (WALL.page - 1 + pages()) % pages(); win.redraw(); } },
          { id: 'next', x: 1420, y: 20, w: 150, h: 78, label: '›', select() { WALL.page = (WALL.page + 1) % pages(); win.redraw(); } },
        ].concat([0, 1, 2, 3, 4, 5].map(card)) });
      VID.log.wall = (VID.log.wall || 0) + 1;
      fetchList(vidList(store.get('vrHomeVideo', '')), () => { const w = wins.get('wall'); if (w) w.redraw(); }); // (a pasted playlist's videos become cards, in its order)
      if (REC.on() && REC.fresh().length < 6) REC.fill('').then(() => { const w = wins.get('wall'); if (w) w.redraw(); }); // (with a key: the followed makers' newest are fetched as the wall opens)
      return win;
    }
    // each picture: where the screen is in the room (above its window, so moving the window moves the screen), and so where each eye's player goes
    const vq = new THREE.Quaternion(), vc = new THREE.Vector3(), vu = new THREE.Vector3();
    function placeVideo() {
      const w = wins.get('video');
      if (!w) { closeVideo(true); return; } // (its window was closed from outside, by its own dot or by Home: no going back to the wall)
      if (sh.head.jumped && VID.inFront) VID.inFront(); // (straight ahead was set again: the screen comes with it)
      // The window of buttons is small while it is not being used, so the screen has the room, and grows to full size as
      // the ring comes near it (within 13 degrees; it stays grown until the ring is 20 degrees off). It grows downwards:
      // its top edge stays where it was, so the screen above it never moves.
      const halfH = (k) => Math.atan(((w.h || 0.45) * (w.s || 1) * k) / 2 / 1.5), pd = w.pitch - (halfH(VID.shrink) - halfH(0.4)); // (pd: where the window is drawn)
      sh.camera.getWorldDirection(vu);
      // "Near" is the window's own patch of the view, with a little to spare at the sides and below, and nothing to
      // spare above: above its top edge is the screen, and looking at the lower part of the picture (the captions)
      // must not keep the buttons awake (the phone, 29 Nov: "the buttons still stay when focusing just on the video").
      { const D2 = Math.PI / 180, cy = Math.atan2(vu.x, -vu.z), cp = Math.asin(Math.max(-1, Math.min(1, vu.y))), dy = Math.abs(((cy - w.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
        const halfW = Math.atan((1.3 * (w.s || 1) * VID.shrink) / 2 / 1.5), top = w.pitch + halfH(0.4), bottom = pd - halfH(VID.shrink), slack = (VID.near ? 5 : 2) * D2;
        VID.near = dy < halfW + slack && cp < top + (VID.near ? 1 : -0.5) * D2 && cp > bottom - slack - 3 * D2; }
      { const tn = performance.now(), dt = Math.min(200, tn - (VID.lastT || tn)); VID.lastT = tn; VID.shrink += ((VID.near ? 1 : 0.4) - VID.shrink) * (1 - Math.exp(-dt / 80)); } // (eased by the clock, not by the picture count: the same third of a second on a slow phone as on a fast one)
      if (w.g) { w.g.position.set(Math.sin(w.yaw) * Math.cos(pd) * 1.5, Math.sin(pd) * 1.5, -Math.cos(w.yaw) * Math.cos(pd) * 1.5); w.g.lookAt(0, 0, 0); w.g.scale.setScalar((w.s || 1) * VID.shrink); w.g.updateMatrixWorld(true); }
      // The buttons go away when left alone: two seconds after the ring was last on them or a pinch was last made,
      // with the video playing, they fade out over a second and a half, and cannot be picked once gone. Looking at where
      // they were, or pinching, brings them back at once. While the video is paused they stay.
      {
        const tf = performance.now(), dtf = Math.min(200, tf - (VID.lastF || tf)); VID.lastF = tf;
        if (VID.near || sh.hand.pinch || !VID.playing || VID.busyAt == null) VID.busyAt = tf;
        const want = tf - VID.busyAt > 2000 ? 0 : 1;
        VID.fade = VID.fade == null ? 1 : VID.fade + (want - VID.fade) * (1 - Math.exp(-dtf / (want ? 70 : 450))); // (back in a blink; away in a second and a half)
        if (want && VID.fade > 0.995) VID.fade = 1; if (!want && VID.fade < 0.02) VID.fade = 0;
        if (w.g) {
          const each = (fn) => w.g.traverse((o) => { const m = o.material; if (m && m.opacity != null) fn(m); });
          if (VID.fade < 1) { if (!VID.dim) { each((m) => { m.userData.op = m.opacity; m.userData.tr = m.transparent; m.transparent = true; }); VID.dim = true; } each((m) => { m.opacity = (m.userData.op == null ? 1 : m.userData.op) * VID.fade; }); }
          else if (VID.dim) { each((m) => { if (m.userData.op != null) { m.opacity = m.userData.op; m.transparent = !!m.userData.tr; m.needsUpdate = true; } }); VID.dim = false; }
          w.g.visible = VID.fade > 0;
        }
        const shownNow = VID.fade > 0; if (shownNow !== VID.btns) { VID.btns = shownNow; if (opts && opts.onFade) opts.onFade(shownNow); } // (the page hides its own buttons with them)
      }
      VID.off = halfH(0.4) + Math.atan(VID.half * 0.5625) + 0.035; // (the small window's half, half the screen, and a gap: fixed, whatever the window is doing)
      const yaw = w.yaw, pitch = w.pitch + VID.off, dir = (p, out) => out.set(Math.sin(yaw) * Math.cos(p), Math.sin(p), -Math.cos(yaw) * Math.cos(p));
      vq.copy(sh.camera.quaternion).invert();
      dir(pitch, vc).applyQuaternion(vq); dir(pitch + 0.05, vu).applyQuaternion(vq);
      const front = vc.z < -0.25 && vu.z < -0.2, vx = front ? vc.x / -vc.z : 0, vy = front ? vc.y / -vc.z : 0;
      const roll = front ? Math.atan2(vu.x / -vu.z - vx, vu.y / -vu.z - vy) : 0, L = sh.lens, S = sh.S;
      // Smooth before sharp (the phone, 29 Nov 2026: with Sharpen on, the view "stays slow" for as long as the screen is
      // near the edge of it). The sharpening is worked out by the browser over the whole player, again whenever the
      // player is drawn at a new size, and towards the edge of a lens the size changes with every small movement of the
      // head; at the middle it hardly changes at all. So it is on only while the screen is being looked at: it rests
      // once the middle of the screen is 23 degrees from the middle of the view, and comes back, after four tenths of a
      // second, within 18. One switch each way, not one at every picture.
      { const r = front ? Math.hypot(vx, vy) : 9, tn = performance.now(), want = r < (VID.sharpNow ? 0.42 : 0.32);
        if (want === VID.sharpNow) VID.sharpAt = tn; else if (!want || tn - VID.sharpAt > 400) { VID.sharpNow = want; VID.sharpAt = tn; VID.log.rests = (VID.log.rests || 0) + (want ? 0 : 1); if (VID.sharpen) VID.sharpen(); } }
      VID.eyes.forEach((E, i) => {
        const side = VID.eyes.length === 2 ? (i ? 1 : -1) : 0, vxe = vx - side * (0.032 / 2.2); // (each eye sees a screen 2.2 m off a little to its own side)
        let x, y, unit, s = 1, off = 0;
        if (side && L.on && L.place && L.unit) { const p = L.place(vxe, vy, side); x = p.x; y = p.y; s = p.s; unit = L.unit; off = i ? S.w / 2 : 0; }
        else { const tanH = Math.tan((sh.camera.fov * Math.PI) / 360), ew = side ? S.w / 2 : S.w; unit = S.h / 2 / tanH; x = ew / 2 + vxe * unit; y = S.h / 2 - vy * unit; }
        // (in: once shown, a screen stays shown a little further out than where it comes back, so a head held at the limit does not switch it on and off at every picture)
        const k = (2 * VID.half * unit * s) / VID.W, show = front && Math.hypot(vxe, vy) < (E.in ? 1.0 : 0.93) && VID.ready > i && !E.blank; // (blank: this eye is held back while the other plays out an advert)
        E.in = show;
        const vis = show ? 'visible' : 'hidden'; if (E.hold.style.visibility !== vis) E.hold.style.visibility = vis;
        if (show) E.hold.style.transform = 'translate(' + (x - off - VID.W / 2).toFixed(1) + 'px,' + (y - VID.H / 2).toFixed(1) + 'px) rotate(' + roll.toFixed(4) + 'rad) scale(' + k.toFixed(4) + ')';
        E.at = show ? { x: x, y: y, k: k } : null;
      });
    }
    return { VID, REC, WALL, shelf, fetchList, vidId, vidList, open: openVideo, close: closeVideo, place: placeVideo, wall: openWall, attach(s, w) { sh = s; wins = w; } };
  };
  // ---------- styles: how tiles and windows look ----------
  // One place for the look of the home's tiles and windows, so a look can be changed, added or taken away without
  // touching the code that lays them out. A style says, for a tile and for a window: the ground (its two colours, top
  // and bottom), the sheen, the rim, the corners, the shadow, the words' colour, and the outline of the tile aimed at.
  // Windows keep a dark ground and light words in every style: what apps draw inside them is drawn in light colours.
  //   VRE.styles            the looks, by name          VRE.style            the one in use
  //   VRE.setStyle(name)    change it, and keep it on this phone; then ask home.restyle() and windows.restyle()
  {
    const W = (a) => 'rgba(255,255,255,' + a + ')';
    const hex = (c) => { const m = /^#?([0-9a-f]{6})$/i.exec(c || ''); const n = m ? parseInt(m[1], 16) : 0x35507a; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
    const mix = (c, to, k, a) => { const p = hex(c); return 'rgba(' + p.map((v, i) => Math.round(v + (to[i] - v) * k)).join(',') + ',' + a + ')'; };
    // an app's colour brought to a set strength and lightness, so that a row of them sits together: the hue is the
    // app's own, the rest is the style's (Itten: a palette is made by holding two of the three constant)
    const tone = (c, sat, light, a, shift) => { /* (shift, 2.65.0: turn the hue this many degrees; a gradient that turns its hue a little reads richer than one that only darkens) */
      const p = hex(c).map((v) => v / 255), mx = Math.max(p[0], p[1], p[2]), mn = Math.min(p[0], p[1], p[2]), d = mx - mn;
      let h = 0; if (d > 1e-6) h = mx === p[0] ? ((p[1] - p[2]) / d) % 6 : mx === p[1] ? (p[2] - p[0]) / d + 2 : (p[0] - p[1]) / d + 4; h = (h * 60 + 360 + (shift || 0)) % 360;
      return 'hsla(' + Math.round(h) + ',' + Math.round((d < 0.06 ? 0.08 : sat) * 100) + '%,' + Math.round(light * 100) + '%,' + (a == null ? 1 : a) + ')';
    };
    const SHORT = { 'Planetary Atlas': 'Atlas', 'Room measure': 'Measure', 'HVAC calculator': 'Calculator' }; /* (2.88.0) */
    VRE.styles = {
      // tinted glass: see-through, lit from above, a light rim (the first look, 2.31.0)
      glass: { label: 'Glass',
        tile: { layers: { wash: 0.24, contact: 0.55, grain: 0.035, glow: 0.22, vignette: 0.28, lip: 0.35, spec: 0.55 }, badge: { plate: 'app', size: 156, depth: 9, ground: 0.5, bevel: 0.5, gloss: 0.34, halo: 0.16, glyphShadow: 0.45 }, rad: 76, shadow: ['rgba(0,0,0,0.5)', 20, 7, 'rgba(8,13,26,0.35)'], body: () => ['rgba(58,76,112,0.50)', 'rgba(12,18,34,0.62)'], sheen: 0.17, rim: [W(0.78), W(0.28), W(0.16)], rimW: 4, disc: (app) => app.color, discHi: 0.34, discRing: W(0.4), glyph: '#ffffff', text: '#ffffff', textShadow: 'rgba(0,0,0,0.55)', outline: ['#fff3d6', 'rgba(255,216,138,0.9)'] },
        win: { rad: 46, body: ['rgba(44,60,94,0.88)', 'rgba(9,14,27,0.91)'], sheen: 0.12, rim: [W(0.62), W(0.22), W(0.14)], ink: '#e9eef5', rule: 'rgba(233,238,245,0.16)', spot: [W(0.10), 'rgba(233,238,245,0.35)'], hot: ['rgba(255,216,138,0.26)', '#ffd88a'] } },
      // paper: light cards with dark words and a soft shadow; easy to read in a bright room
      paper: { label: 'Paper', hand: true, /* (2.68.0: its words hand-printed) */
        tile: { layers: { wash: 0.14, contact: 0.30, grain: 0.07, glow: 0.16, vignette: 0.10, lip: 0.12 }, badge: { sketch: true, size: 156, glyphW: 8 }, /* (2.63.0: drawn by hand: 26-badge.js) */ rad: 54, shadow: ['rgba(0,0,0,0.45)', 22, 9, 'rgba(0,0,0,0.10)'], body: () => ['rgba(250,247,240,0.96)', 'rgba(232,227,216,0.96)'], sheen: 0, rim: ['rgba(255,255,255,0.95)', 'rgba(210,204,190,0.9)', 'rgba(170,163,148,0.9)'], rimW: 3, disc: (app) => app.color, discHi: 0.22, discRing: 'rgba(0,0,0,0.12)', glyph: '#ffffff', text: '#1c2230', textShadow: 'rgba(255,255,255,0)', outline: ['#1d6fa5', 'rgba(29,111,165,0.85)'] },
        win: { rad: 36, body: ['rgba(52,58,70,0.94)', 'rgba(30,34,43,0.95)'], sheen: 0.05, rim: ['rgba(250,247,240,0.85)', 'rgba(250,247,240,0.35)', 'rgba(250,247,240,0.25)'], ink: '#f4f1ea', rule: 'rgba(250,247,240,0.22)', spot: ['rgba(250,247,240,0.12)', 'rgba(250,247,240,0.45)'], hot: ['rgba(120,190,240,0.30)', '#8fd0ff'] } },
      // neon: near black, each tile edged and lit in its own app's colour
      neon: { label: 'Neon',
        tile: { layers: { glow: 0.22, vignette: 0.35, spec: 0.18 }, badge: { plate: 'dark', size: 150, rimApp: 4, glow: 16, glyph: (app) => VRE.styleTint(app), glyphGlow: 14, halo: 0.10 }, rad: 40, shadow: ['rgba(0,0,0,0)', 0, 0, 'rgba(0,0,0,0)'], body: () => ['rgba(6,8,14,0.86)', 'rgba(2,3,6,0.90)'], sheen: 0, rim: null, rimApp: 1, rimW: 6, glow: 18, disc: () => 'rgba(0,0,0,0)', discHi: 0, discRing: null, discApp: 5, glyph: '#ffffff', text: '#ffffff', textShadow: 'rgba(0,0,0,0.6)', outline: ['#ffffff', 'rgba(255,255,255,0.95)'] },
        win: { rad: 26, body: ['rgba(8,10,18,0.93)', 'rgba(2,3,6,0.95)'], sheen: 0, rim: ['rgba(90,230,255,0.95)', 'rgba(90,230,255,0.55)', 'rgba(180,110,255,0.75)'], ink: '#eafcff', rule: 'rgba(90,230,255,0.45)', spot: ['rgba(90,230,255,0.07)', 'rgba(90,230,255,0.6)'], hot: ['rgba(255,90,200,0.25)', '#ff7bd5'] } },
      // colour: each tile filled with its own app's colour, bold and flat
      colour: { label: 'Colour',
        tile: { layers: { contact: 0.45, grain: 0.04, glow: 0.22, vignette: 0.30, lip: 0.30, spec: 0.45 }, badge: { plate: 'frost', size: 156, depth: 7, ground: 0.35, bevel: 0.45, gloss: 0.26, halo: 0.14, glyphShadow: 0.4 }, rad: 64, shadow: ['rgba(0,0,0,0.45)', 18, 8, 'rgba(0,0,0,0.20)'], body: (app) => [mix(app.color, [255, 255, 255], 0.16, 0.95), mix(app.color, [0, 0, 0], 0.30, 0.95)], sheen: 0.10, rim: [W(0.55), W(0.2), W(0.1)], rimW: 3, disc: () => W(0.18), discHi: 0, discRing: W(0.55), glyph: '#ffffff', text: '#ffffff', textShadow: 'rgba(0,0,0,0.45)', outline: ['#ffffff', 'rgba(255,255,255,0.9)'] },
        win: { rad: 40, body: ['rgba(38,50,84,0.93)', 'rgba(16,22,42,0.95)'], sheen: 0.08, rim: [W(0.5), W(0.2), W(0.12)], ink: '#f2f5fb', rule: 'rgba(242,245,251,0.2)', spot: ['rgba(120,150,255,0.18)', 'rgba(170,190,255,0.5)'], hot: ['rgba(255,200,90,0.30)', '#ffc85a'] } },
      // plain: flat and solid, square-ish, nothing see-through: the cheapest to draw and the highest contrast
      plain: { label: 'Plain',
        tile: { badge: { plate: 'flat', size: 150, round: 0.16 }, rad: 18, shadow: ['rgba(0,0,0,0)', 0, 0, 'rgba(0,0,0,0)'], body: () => ['rgba(24,28,36,1)', 'rgba(24,28,36,1)'], sheen: 0, rim: [W(0.9), W(0.9), W(0.9)], rimW: 4, disc: (app) => app.color, discHi: 0, discRing: null, glyph: '#ffffff', text: '#ffffff', textShadow: 'rgba(0,0,0,0)', outline: ['#ffd400', 'rgba(255,212,0,0)'] },
        win: { rad: 14, body: ['rgba(24,28,36,1)', 'rgba(24,28,36,1)'], sheen: 0, rim: [W(0.9), W(0.9), W(0.9)], ink: '#ffffff', rule: W(0.5), spot: ['rgba(255,255,255,0.08)', W(0.75)], hot: ['rgba(255,212,0,0.25)', '#ffd400'] } },
      // studio (2.42.0): the design pass by the book. One family of line icons, drawn large, leads; the name follows in
      // one size and one weight for every tile and is never shrunk (long names are shortened instead); every app's
      // colour is brought to one strength and lightness; a quiet neutral ground with more air round it; and gold means
      // one thing only: this is the one you are aiming at.
      studio: { label: 'Studio',
        tile: { layers: { wash: 0.16, contact: 0.40, grain: 0.03, glow: 0.14, vignette: 0.22, lip: 0.25, spec: 0.22 }, badge: { k: 1.55, glyphW: 7, glyph: (app) => tone(app.color, 0.62, 0.72), haloColour: (app) => tone(app.color, 0.62, 0.55), halo: 0.22, glyphShadow: 0.5 }, layout: 'big', inset: 30, rad: 58, shadow: ['rgba(0,0,0,0.42)', 18, 6, 'rgba(0,0,0,0.18)'], body: () => ['rgba(34,37,46,0.80)', 'rgba(20,22,29,0.86)'], sheen: 0.05, rim: [W(0.30), W(0.12), W(0.08)], rimW: 2,
          icon: (app) => tone(app.color, 0.62, 0.72), iconW: 7, iconSize: 1.55, nameSize: 62, nameWeight: 600, short: (name) => SHORT[name] || name.replace(/ VR$/, ''), text: '#eef0f4', textShadow: 'rgba(0,0,0,0.35)', glyph: '#ffffff', outline: ['#ffd88a', 'rgba(255,216,138,0.85)'] },
        win: { rad: 40, body: ['rgba(34,37,46,0.93)', 'rgba(18,20,26,0.95)'], sheen: 0.04, rim: [W(0.32), W(0.14), W(0.10)], ink: '#eef0f4', rule: W(0.14), spot: [W(0.07), W(0.26)], hot: ['rgba(255,216,138,0.22)', '#ffd88a'] } },
      // water (2.66.0): each sign sealed in a small glass vial of water in the app's colour, which sloshes as the head
      // turns and ripples when aimed at (28-water.js); the tiles are dark glass so the water is what catches the eye
      water: { label: 'Water',
        tile: { layers: { contact: 0.5, grain: 0.03, glow: 0.24, vignette: 0.3, lip: 0.3, spec: 0.6, wash: 0.22 }, badge: { vial: true, size: 156 }, rad: 70, shadow: ['rgba(0,0,0,0.5)', 20, 7, 'rgba(8,13,26,0.35)'], body: () => ['rgba(30,52,82,0.55)', 'rgba(6,14,28,0.66)'], sheen: 0.14, rim: ['rgba(200,230,255,0.75)', 'rgba(200,230,255,0.25)', 'rgba(200,230,255,0.14)'], rimW: 4, disc: (app) => app.color, discHi: 0.3, discRing: W(0.4), glyph: '#ffffff', text: '#ffffff', textShadow: 'rgba(0,0,0,0.55)', outline: ['#fff3d6', 'rgba(255,216,138,0.9)'] },
        win: { rad: 46, body: ['rgba(30,52,82,0.88)', 'rgba(6,14,28,0.92)'], sheen: 0.12, rim: ['rgba(200,230,255,0.62)', 'rgba(200,230,255,0.22)', 'rgba(200,230,255,0.14)'], ink: '#e9f3ff', rule: 'rgba(233,243,255,0.16)', spot: [W(0.10), 'rgba(233,243,255,0.35)'], hot: ['rgba(255,216,138,0.26)', '#ffd88a'] } },
      // notebook (2.70.0): from the owner's own drawings in a ruled spiral notebook: the page ruled in pale blue with a red
      // margin and punched holes; each sign drawn in a ballpoint ink of its app's hue, gone over twice, wobbling and
      // running on past its ends, shaded by loose hatching (29-notebook.js); the words hand-printed
      notebook: { label: 'Notebook', hand: true,
        tile: { layers: { contact: 0.3, grain: 0.05, vignette: 0.06, ruled: 1, holes: 1 }, badge: { notebook: true, size: 150, glyphW: 7 }, nameShift: 34, rad: 12, shadow: ['rgba(0,0,0,0.42)', 18, 7, 'rgba(0,0,0,0.10)'], body: () => ['rgba(247,243,232,0.97)', 'rgba(236,231,217,0.97)'], sheen: 0, rim: ['rgba(255,255,255,0.7)', 'rgba(200,192,175,0.6)', 'rgba(170,160,140,0.7)'], rimW: 2, disc: (app) => app.color, discHi: 0, discRing: null, glyph: '#2a2a35', text: '#23232e', textShadow: 'rgba(255,255,255,0)', outline: ['#c98a12', 'rgba(201,138,18,0.8)'] },
        win: { rad: 20, body: ['rgba(40,44,56,0.95)', 'rgba(24,27,36,0.96)'], sheen: 0.04, rim: ['rgba(247,243,232,0.8)', 'rgba(247,243,232,0.35)', 'rgba(247,243,232,0.25)'], ink: '#f4f0e6', rule: 'rgba(150,180,215,0.35)', spot: ['rgba(247,243,232,0.10)', 'rgba(247,243,232,0.42)'], hot: ['rgba(255,216,138,0.26)', '#ffd88a'] } },
    };
    VRE.styleNames = Object.keys(VRE.styles);
    const kept = store.get('vrStyle', 'glass');
    VRE.styleName = VRE.styles[kept] ? kept : 'glass';
    VRE.style = VRE.styles[VRE.styleName];
    VRE.setStyle = (name) => { if (VRE.styles[name]) { VRE.styleName = name; VRE.style = VRE.styles[name]; store.set('vrStyle', name); if (VRE.type && VRE.type.useHand) VRE.type.useHand(!!VRE.style.hand); } return VRE.styleName; }; /* (2.68.0: a style may ask for the hand-printed lettering) */
    VRE.tone = tone; /* (2.62.0: for the badges, 26-badge.js) */
    VRE.styleTint = (app, a) => mix(app.color, [255, 255, 255], 0.25, a == null ? 1 : a); // (an app's colour, lightened a little: for an edge or a glow in it)
  }
  // ---------- icons: one family of line drawings ----------
  // The tiles' signs were emoji: pictures from several families (some flat, some glossy, some plain marks) that the
  // phone draws as it pleases. A style may ask for these instead: one family, drawn here, all in the same line, the
  // same weight and the same roundness, in whatever colour the style gives. Each is drawn in a box 100 across,
  // centred on nought, and scaled where it is put.
  //   VRE.icons.keyOf(app)                        which drawing suits an app (by what it opens, else by its name)
  //   VRE.icons.draw(x, key, cx, cy, k, colour, w) -> true if there is such a drawing (else draw the app's own sign)
  {
    const TAU = Math.PI * 2;
    const L = (x, pts, close) => { x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); if (close) x.closePath(); x.stroke(); };
    const C = (x, cx, cy, r, fill) => { x.beginPath(); x.arc(cx, cy, r, 0, TAU); if (fill) x.fill(); else x.stroke(); };
    const DRAW = {
      target(x) { C(x, 0, 0, 40); C(x, 0, 0, 23); C(x, 0, 0, 6, true); },
      fruit(x) { C(x, -2, 6, 33); L(x, [[-2, -27], [-2, -40]]); x.beginPath(); x.moveTo(-2, -36); x.quadraticCurveTo(14, -48, 24, -36); x.quadraticCurveTo(10, -28, -2, -36); x.stroke(); L(x, [[-42, 34], [40, -22]]); },
      planet(x) { C(x, 0, 0, 24); x.save(); x.rotate(-0.38); x.beginPath(); x.ellipse(0, 0, 46, 13, 0, 0.62, TAU - 3.76); x.stroke(); x.restore(); },
      star(x) { const s = (cx, cy, r) => { x.beginPath(); x.moveTo(cx, cy - r); x.quadraticCurveTo(cx, cy, cx + r, cy); x.quadraticCurveTo(cx, cy, cx, cy + r); x.quadraticCurveTo(cx, cy, cx - r, cy); x.quadraticCurveTo(cx, cy, cx, cy - r); x.closePath(); x.stroke(); }; s(-6, 4, 38); s(30, -28, 14); },
      play(x) { x.beginPath(); const a = -44, b = -30, w = 88, h = 60, r = 14; x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); x.stroke(); x.beginPath(); x.moveTo(-10, -14); x.lineTo(16, 0); x.lineTo(-10, 14); x.closePath(); x.fill(); x.stroke(); },
      brush(x) { L(x, [[38, -40], [-2, 0]]); x.beginPath(); x.moveTo(-2, 0); x.quadraticCurveTo(-30, 2, -28, 26); x.quadraticCurveTo(-26, 40, -42, 40); x.quadraticCurveTo(-8, 46, 6, 22); x.quadraticCurveTo(12, 10, -2, 0); x.closePath(); x.fill(); x.stroke(); },
      half(x) { C(x, 0, 0, 38); x.beginPath(); x.arc(0, 0, 38, -Math.PI / 2, Math.PI / 2); x.closePath(); x.fill(); },
      cross(x) { C(x, 0, 0, 26); C(x, 0, 0, 5, true); L(x, [[0, -44], [0, -30]]); L(x, [[0, 30], [0, 44]]); L(x, [[-44, 0], [-30, 0]]); L(x, [[30, 0], [44, 0]]); },
      ruler(x) { L(x, [[-38, 36], [40, 36], [-38, -38]], true); L(x, [[-38, 14], [-26, 14]]); L(x, [[-38, -8], [-26, -8]]); L(x, [[-14, 36], [-14, 24]]); L(x, [[10, 36], [10, 24]]); },
      magnifier(x) { C(x, -9, -9, 27); L(x, [[11, 11], [40, 40]]); },
      bricks(x) { [[-40, 4, 38, 30], [2, 4, 38, 30], [-19, -30, 38, 30]].forEach((r) => L(x, [[r[0], r[1]], [r[0] + r[2], r[1]], [r[0] + r[2], r[1] + r[3]], [r[0], r[1] + r[3]]], true)); },
      bird(x) { L(x, [[-42, -4], [-18, -24], [0, -2], [18, -24], [42, -4]]); L(x, [[0, -2], [0, 14]]); C(x, 26, 26, 8); L(x, [[4, 16], [20, 24]]); },
      cube(x) { L(x, [[0, -42], [36, -22], [36, 20], [0, 42], [-36, 20], [-36, -22]], true); L(x, [[-36, -22], [0, -2], [36, -22]]); L(x, [[0, -2], [0, 42]]); },
      /* (a figure with its arms held out in front) */
      walker(x) { C(x, 0, -26, 13); L(x, [[-12, -8], [-12, 40], [12, 40], [12, -8]], true); L(x, [[-12, -2], [-40, -12]]); L(x, [[12, -2], [40, -12]]); },
      gear(x) { C(x, 0, 0, 13); C(x, 0, 0, 29); for (let i = 0; i < 8; i++) { const a = (i * TAU) / 8, c = Math.cos(a), s = Math.sin(a); L(x, [[c * 31, s * 31], [c * 43, s * 43]]); } },
      screens(x) { const box = (a, b, w, h) => L(x, [[a, b], [a + w, b], [a + w, b + h], [a, b + h]], true); box(-44, -26, 50, 36); box(-2, -14, 46, 34); L(x, [[18, 20], [18, 32]]); L(x, [[4, 34], [32, 34]]); }, /* (2.56.0: two screens, one before the other: the Second screen) */
      boat(x) { L(x, [[-44, 20], [44, 20], [32, 40], [-32, 40]], true); L(x, [[-6, 20], [-6, -44]]); x.beginPath(); x.moveTo(-2, -40); x.quadraticCurveTo(22, -8, 34, 12); x.lineTo(-2, 12); x.closePath(); x.stroke(); }, /* (2.73.0: a sailing boat, hull, mast and filled sail: the Sailing game) */
      gauge(x) { C(x, 0, -6, 36); L(x, [[0, -6], [22, -26]]); C(x, 0, -6, 5, true); L(x, [[-10, 30], [-10, 44], [10, 44], [10, 30]]); }, /* (2.88.0: a refrigerant gauge, the HVAC calculator) */
      home(x) { L(x, [[-40, 0], [0, -38], [40, 0]]); L(x, [[-28, -8], [-28, 38], [28, 38], [28, -8]]); L(x, [[-9, 38], [-9, 12], [9, 12], [9, 38]]); },
    };
    const BY_APP = { wall: 'play', video: 'play', paint: 'brush', surroundings: 'half', recenter: 'cross', room: 'ruler', things: 'magnifier', models: 'cube', blocks: 'bricks', birds: 'bird', webcam: 'screens', settings: 'gear', home: 'home', screen: 'screens' };
    const BY_NAME = [[/sail|boat/i, 'boat'], [/skeet|clay|shoot/i, 'target'], [/fruit|slice/i, 'fruit'], [/atlas|planet|solar/i, 'planet'], [/sky|star/i, 'star'], [/zombie|siege/i, 'walker'], [/video|film|watch/i, 'play'], [/paint|draw/i, 'brush'], [/setting/i, 'gear'], [/measure|room/i, 'ruler'], [/hvac|calculator/i, 'gauge']];
    VRE.icons = {
      names: Object.keys(DRAW),
      keyOf(app) { if (!app) return ''; if (app.app && BY_APP[app.app]) return BY_APP[app.app]; const hit = BY_NAME.find((r) => r[0].test(app.name || '')); return hit ? hit[1] : ''; },
      draw(x, key, cx, cy, k, colour, w) {
        const f = DRAW[key]; if (!f) return false;
        x.save(); x.translate(cx, cy); x.scale(k, k); x.strokeStyle = colour; x.fillStyle = colour; x.lineWidth = w || 7; x.lineCap = 'round'; x.lineJoin = 'round'; f(x); x.restore();
        return true;
      },
    };
  }
  // ---------- type: the lettering ----------
  // Until 2.44.0 every sign asked for a face that was never loaded, so the phone's own was used, and nearly all of it
  // in the heaviest weight. Now one face is shipped with the engine and loaded by it: Inter (SIL Open Font License; see
  // fonts/), made for screens, in two weights: medium for running words, semibold for names and titles. No heavier
  // weight is used: at the sizes read through a lens, bold letters fill in and run together.
  //   VRE.type.stack     the family to draw with: Inter, then the phone's own if it could not be had
  //   VRE.type.font(weight, px) -> a canvas font string, the weight held to 500 or 600
  //   VRE.type.ready     settles when the face is in (or could not be had): draw again then
  // (2.68.0; the owner: "can we make the font look hand drawn in the paper one".) A second face, Patrick Hand (SIL Open
  // Font License; see fonts/), hand-printed but plain to read, one weight. A style that says hand: true (Paper) has
  // every word drawn in it while it is the style: names, headings, windows. Every other style keeps Inter. If it cannot
  // be had, Inter is used.
  //   VRE.type.useHand(on)   draw in the hand-printed face (on) or Inter; setStyle calls it; returns whether it is in use
  //   VRE.type.hand          { stack, loaded, failed, on }
  //   VRE.type.track(ctx, em)   letter spacing, where the browser can do it (a little tighter for large words,
  //                             a little wider for small capitals); elsewhere it does nothing
  {
    const SELF = (typeof document !== 'undefined' && document.currentScript && document.currentScript.src) || '';
    const base = SELF ? new URL('../fonts/', SELF).href : 'fonts/', FACE = 'Inter';
    const T = { face: FACE, base, stack: '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif', loaded: false, failed: '', weights: [500, 600] };
    const INTER = T.stack, HAND = '"Patrick Hand", "Inter", system-ui, -apple-system, "Segoe UI", sans-serif';
    T.hand = { stack: HAND, loaded: false, failed: '', on: false };
    T.useHand = (on) => { T.hand.on = !!on; T.stack = on ? HAND : INTER; return T.hand.on; };
    T.font = (weight, px) => (T.hand.on ? 400 : weight >= 600 ? 600 : 500) + ' ' + Math.round(px) + 'px ' + T.stack; /* (the hand face has one weight: a heavier one asked for would be made up by the browser) */
    T.track = (x, em) => { try { if ('letterSpacing' in x) x.letterSpacing = em ? (em * 100).toFixed(1) / 100 + 'em' : '0px'; } catch (e) {} };
    T.ready = (async () => {
      try {
        if (typeof FontFace === 'undefined' || !document.fonts) throw new Error('this browser cannot load a face from a page');
        const faces = T.weights.map((w) => new FontFace(FACE, 'url(' + base + 'inter-latin-' + w + '.woff2) format("woff2")', { weight: String(w), style: 'normal', display: 'swap' }));
        const got = await Promise.all(faces.map((f) => f.load()));
        got.forEach((f) => document.fonts.add(f));
        T.loaded = true;
      } catch (e) { T.failed = String((e && e.message) || e).slice(0, 100); }
      try { const h = new FontFace('Patrick Hand', 'url(' + base + 'patrick-hand-latin-400.woff2) format("woff2")', { weight: '400', style: 'normal', display: 'swap' }); document.fonts.add(await h.load()); T.hand.loaded = true; } catch (e) { T.hand.failed = String((e && e.message) || e).slice(0, 100); }
      return T.loaded;
    })();
    VRE.type = T;
    T.useHand(!!(VRE.style && VRE.style.hand)); /* (a style kept from last time may be Paper) */
  }
  // ---------- backdrop: Waves, a moving scene to stand in ----------
  // A second kind of scene for the inside of the sky's sphere, beside the still picture of 07-sky.js: a deep colour
  // that lightens toward a level horizon, and three soft bands of light that rise, fall and drift across it very
  // slowly. Our own design; it is drawn by the graphics chip from a few lines of arithmetic, with no picture to load.
  //   VRE.backdrop.names             the palettes: 'tide', 'heather', 'ember'
  //   VRE.backdrop.label(name)       the name to show: 'Tide', 'Heather', 'Ember'
  //   VRE.backdrop.make(name)        -> a material for the inside of a sphere centred on the head
  //   VRE.backdrop.update(mat, ms)   each picture WHILE IT IS IN VIEW: sets the time from the clock (milliseconds) and
  //                                  takes the material's opacity. Not called, nothing moves and nothing is worked out.
  // What it costs, for each point of the picture: four sines, three divisions, no picture lookups, no loops, nothing
  // thrown away. The time comes from the clock, so the drift is the same at 30 and at 60 pictures a second.
  // Comfort: the colour depends on height alone, so the horizon is a level line that never tilts or turns; only the
  // bands move, about a degree a second at most, and their brightness changes over minutes, never in a flash.
  {
    // each palette: low (underfoot), high (overhead), glow (along the horizon), and the three bands' light
    const PAL = {
      tide: { label: 'Tide', low: [0.004, 0.016, 0.035], high: [0.012, 0.050, 0.120], glow: [0.030, 0.150, 0.200], a: [0.10, 0.62, 0.60], b: [0.16, 0.36, 0.78], c: [0.34, 0.74, 0.56] },
      heather: { label: 'Heather', low: [0.022, 0.008, 0.035], high: [0.062, 0.028, 0.125], glow: [0.210, 0.085, 0.180], a: [0.74, 0.34, 0.56], b: [0.44, 0.30, 0.80], c: [0.82, 0.50, 0.46] },
      ember: { label: 'Ember', low: [0.032, 0.012, 0.006], high: [0.095, 0.040, 0.026], glow: [0.250, 0.110, 0.040], a: [0.86, 0.50, 0.16], b: [0.74, 0.27, 0.15], c: [0.88, 0.70, 0.36] },
    };
    // The time is kept under one whole turn of all four waves (their speeds are whole multiples of 0.005 a second, so
    // after 400 pi seconds, about 21 minutes, every wave is back where it began and the picture carries on unbroken).
    // Small numbers keep the arithmetic exact on a phone's graphics chip.
    const PERIOD = 400 * Math.PI;
    const VERT = [
      'uniform float uTime;',
      'varying vec3 vDir;',
      'varying vec4 vPhase;',
      'void main() {',
      '  vDir = (modelMatrix * vec4(position, 0.0)).xyz;', /* (the direction out from the head, in the room's own axes: up is up) */
      '  vPhase = mod(uTime * vec4(0.05, 0.04, 0.03, 0.06), 6.2831853);', /* (how far along each wave is: the same for the whole picture, so worked out here and not for every point) */
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
      '}'].join('\n');
    // Where a band sits is worked out finely (highp), or it would creep in visible steps; colour is not (mediump).
    const FRAG = [
      '#ifdef GL_FRAGMENT_PRECISION_HIGH',
      '#define FINE highp',
      '#else',
      '#define FINE mediump',
      '#endif',
      'precision mediump float;',
      'uniform vec3 uLow; uniform vec3 uHigh; uniform vec3 uGlow; uniform vec3 uA; uniform vec3 uB; uniform vec3 uC;',
      'uniform float uOpacity;',
      'varying FINE vec3 vDir;',
      'varying FINE vec4 vPhase;',
      'void main() {',
      '  FINE vec3 d = normalize(vDir);',
      '  FINE float y = d.y;',
      '  FINE float w1 = sin(d.x * 3.3 + vPhase.x);',
      '  FINE float w2 = sin(d.z * 2.7 - vPhase.y);',
      '  FINE float w3 = sin((d.x + d.z) * 2.0 + vPhase.z);',
      '  FINE float w4 = sin((d.x - d.z) * 4.1 - vPhase.w);',
      '  FINE float da = (y - 0.21 - 0.12 * w1 - 0.06 * w2) / (0.065 + 0.025 * w3);', /* (how far this point is from the middle of each band, in band widths) */
      '  FINE float db = (y - 0.48 - 0.11 * w3 + 0.06 * w1) / (0.095 + 0.030 * w4);',
      '  FINE float dc = (y - 0.05 - 0.08 * w2 - 0.05 * w4) / (0.045 + 0.015 * w1);',
      '  float ra = (0.26 + 0.10 * w4) / (1.0 + da * da);', /* (bright at the middle, fading smoothly to nothing: no edge anywhere) */
      '  float rb = (0.17 + 0.07 * w2) / (1.0 + db * db);',
      '  float rc = (0.20 + 0.08 * w3) / (1.0 + dc * dc);',
      '  float up = smoothstep(-0.55, 0.85, y);',
      '  float hz = 1.0 - min(1.0, abs(y - 0.02) * 2.6);',
      '  vec3 col = mix(uLow, uHigh, up) + uGlow * (hz * hz * 0.5);',
      '  col += (uA * ra + uB * rb + uC * rc) * smoothstep(-0.30, 0.02, y);', /* (the bands belong to the sky: they fade out below the horizon) */
      '  col += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;', /* (a grain finer than one step of colour, so the slow gradient does not show as stripes) */
      '  gl_FragColor = vec4(col, uOpacity);',
      '}'].join('\n');
    VRE.backdrop = {
      names: Object.keys(PAL), PERIOD,
      label: (name) => (PAL[name] ? PAL[name].label : ''),
      make(name) {
        const p = PAL[name] || PAL.tide, v = (k) => ({ value: new THREE.Vector3(p[k][0], p[k][1], p[k][2]) });
        const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false,
          uniforms: { uTime: { value: 0 }, uOpacity: { value: 1 }, uLow: v('low'), uHigh: v('high'), uGlow: v('glow'), uA: v('a'), uB: v('b'), uC: v('c') } });
        m.userData.backdrop = PAL[name] ? name : 'tide';
        return m;
      },
      update(m, nowMs) {
        const u = m.uniforms;
        u.uTime.value = ((nowMs / 1000) % PERIOD + PERIOD) % PERIOD;
        u.uOpacity.value = m.opacity; /* (the surroundings dial fades the scene in over the room by the material's opacity) */
        return u.uTime.value;
      },
    };
  }
  // ---------- wall: the home's tiles as a wall of panels ----------
  // A second way of setting out the home's tiles, beside the groups in rows (06-home.js): a wide wall curving round
  // you at eye level, in three panels, each a slab of glass with its heading, and a bar beneath:
  //   CONTINUE   the thing you last opened, ready to open again, with the time and the date beneath it
  //   GAMES      the games, two across and two down
  //   TOOLS      the tools, likewise
  //   the bar    the home's own (surroundings, straight ahead, second screen, settings: four since 2.56.0), side by side under the middle
  // The rows stand either side of level, so the ring begins in the gap between them, on nothing.
  // The same tiles are used: the wall only moves them, makes them a little smaller, and adds the slabs, the headings,
  // the Continue tile and the clock. Switching it off puts every tile back where the rows had it.
  //   const wall = VRE.wall(home, { recent: 'Paint' });   wall.set(true | false);   wall.setRecent(name);   wall.on
  VRE.wall = function (home, o) {
    o = o || {};
    const K = home.kit, R = home.R, S = 0.9, STEP = K.STEP * S, ROW = K.ROW * S, GAP = 2.5 * D, TOP = (o.pitch != null ? o.pitch : 0) * D;
    const at = (yaw, pitch, r) => new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch) * r, Math.sin(pitch) * r, -Math.cos(yaw) * Math.cos(pitch) * r);
    // the columns, the whole wall centred on straight ahead: Continue | Games Games | Tools Tools; and the bar's three under the middle
    const LEFT = -(5 * STEP + 2 * GAP) / 2, C = { cont: LEFT + STEP / 2 };
    C.games = [C.cont + STEP + GAP, C.cont + 2 * STEP + GAP]; C.tools = [C.games[1] + STEP + GAP, C.games[1] + 2 * STEP + GAP]; const NB = Math.max(4, home.icons.filter((ic) => home.groupOf(ic.app) === 'home').length); C.bar = []; for (let i = 0; i < NB; i++) C.bar.push((i - (NB - 1) / 2) * STEP); /* (2.56.0: four, the Second screen among them; 2.98.0: as many as the home's own, five with the Webcam; centred) */
    // rows: two, or three when a panel has a fifth or sixth tile (then the wall is taller, and still centred on level)
    const most = Math.max.apply(null, ['games', 'tools'].map((g) => home.icons.filter((ic) => home.groupOf(ic.app) === g).length)), NR = Math.min(4, Math.max(2, Math.ceil(most / 2))); /* (2.73.0: as many rows as the fuller panel needs, two across: four for seven games) */
    const TOPW = TOP + (NR % 2 ? ROW / 2 : 0); /* (an odd number of rows is set half a row higher, so that level falls in a gap between rows and the ring begins on nothing) */
    const rowsY = Array.from({ length: NR }, (_, r) => TOPW + ((NR - 1) / 2 - r) * ROW), HEAD_Y = rowsY[0] + ROW / 2 + 2.6 * D, BAR_Y = rowsY[NR - 1] - ROW / 2 - 5.2 * D - ROW / 2;
    const W = { on: false, extras: new THREE.Group(), recent: null, places: [], moved: 0 };
    W.extras.visible = false; home.group.add(W.extras);
    // where each tile goes on the wall: by its group, in the order the rows had; a fifth game or tool has no place and is left out of sight
    const place = () => {
      const seen = { games: 0, tools: 0, home: 0 }, order = home.icons.slice().sort((a, b) => a.slot - b.slot);
      W.places = order.map((ic) => {
        const g = home.groupOf(ic.app), n = seen[g]++;
        if (g === 'home') return n < C.bar.length ? { ic, yaw: C.bar[n], pitch: BAR_Y, s: S } : { ic, hide: true };
        if (!C[g] || n >= NR * 2) return { ic, hide: true };
        return { ic, yaw: C[g][n % 2], pitch: rowsY[Math.floor(n / 2)], s: S };
      });
    };
    // a slab of glass behind a panel, and its heading
    const slab = (yaw0, yaw1, label, bar) => {
      const wide = yaw1 - yaw0 + STEP + 1.4 * D, tall = bar ? ROW + 1.6 * D : ROW * NR + 7.4 * D, mid = (yaw0 + yaw1) / 2, cy = bar ? BAR_Y : (rowsY[0] + rowsY[NR - 1]) / 2 + 1.6 * D;
      const c = document.createElement('canvas'); c.width = Math.round(120 * wide / D / 10); c.height = Math.round(120 * tall / D / 10);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * (R + 0.06) * Math.tan(wide / 2), 2 * (R + 0.06) * Math.tan(tall / 2)), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, depthWrite: false }));
      m.position.copy(at(mid, cy, R + 0.06)); m.lookAt(0, 0, 0); m.renderOrder = 23; m.userData = { c, label, kind: 'slab' };
      const h = VRE.textPlane(VRE.sizeAt(wide / D, R), VRE.sizeAt(3.2, R), Math.round(190 * wide / D / 10), 90);
      h.position.copy(at(mid, HEAD_Y, R)); h.lookAt(0, 0, 0); h.renderOrder = 24; h.material.opacity = 0.78; h.userData.label = label; h.userData.kind = 'head';
      W.extras.add(m, h); return { m, h };
    };
    const paintSlab = (m) => { const c = m.userData.c, x = c.getContext('2d'), T = VRE.style.win, w = c.width, h = c.height, r = 34;
      x.clearRect(0, 0, w, h); x.beginPath(); x.moveTo(r, 2); x.arcTo(w - 2, 2, w - 2, h - 2, r); x.arcTo(w - 2, h - 2, 2, h - 2, r); x.arcTo(2, h - 2, 2, 2, r); x.arcTo(2, 2, w - 2, 2, r); x.closePath();
      const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,0.10)'); g.addColorStop(0.5, 'rgba(255,255,255,0.045)'); g.addColorStop(1, 'rgba(255,255,255,0.03)'); x.fillStyle = 'rgba(8,12,22,0.34)'; x.fill(); x.fillStyle = g; x.fill();
      const rim = x.createLinearGradient(0, 0, 0, h); rim.addColorStop(0, T.rim[0]); rim.addColorStop(0.5, T.rim[1]); rim.addColorStop(1, T.rim[2]); x.lineWidth = 2; x.strokeStyle = rim; x.globalAlpha = 0.6; x.stroke(); x.globalAlpha = 1; m.material.map.needsUpdate = true; };
    const paintHead = (h) => { const u = h.userData, x = u.x; x.clearRect(0, 0, u.c.width, u.c.height); const F = (px) => (VRE.type ? VRE.type.font(600, px) : '600 ' + px + 'px system-ui, sans-serif'), words = u.label.toUpperCase(); if (VRE.type) VRE.type.track(x, 0.1); x.font = F(60); const ww = x.measureText(words).width, room = u.c.width - 44; if (ww > room) x.font = F(Math.max(42, Math.floor((60 * room) / ww))); /* (a heading too long for its panel is set smaller, never cut off) */ x.textAlign = 'left'; x.textBaseline = 'middle'; x.fillStyle = VRE.style.win.ink; x.shadowColor = 'rgba(0,0,0,0.6)'; x.shadowBlur = 6; x.fillText(words, 22, u.c.height / 2 + 2); x.shadowColor = 'transparent'; if (VRE.type) VRE.type.track(x, 0); u.tex.needsUpdate = true; };
    const slabs = [slab(C.cont, C.cont, 'Continue'), slab(C.games[0], C.games[1], 'Games'), slab(C.tools[0], C.tools[1], 'Tools'), slab(C.bar[0], C.bar[C.bar.length - 1], '', true)];
    // the Continue tile: a tile of its own that shows, and opens, whatever was opened last
    const cont = { app: null, holder: new THREE.Group() };
    cont.mesh = new THREE.Mesh(new THREE.PlaneGeometry(K.TW, K.TH), new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false })); cont.mesh.renderOrder = 25;
    cont.rim = new THREE.Mesh(new THREE.PlaneGeometry(K.TW, K.TH), new THREE.MeshBasicMaterial({ map: K.outline(), transparent: true, depthTest: false, depthWrite: false })); cont.rim.renderOrder = 26; cont.rim.visible = false;
    cont.holder.add(cont.mesh, cont.rim); cont.holder.position.copy(at(C.cont, rowsY[0], R)); cont.holder.lookAt(0, 0, 0); cont.holder.scale.setScalar(S); W.extras.add(cont.holder);
    cont.target = K.pointer.add({ object: cont.mesh, hw: K.TW / 2, hh: K.TH / 2, kind: 'icon', pri: 1, on: {
      hover(on) { cont.mesh.scale.setScalar(on ? 1.03 : 1); cont.rim.visible = on; cont.rim.scale.setScalar(on ? 1.03 : 1); cont.mesh.material.color.setScalar(on ? 1 : 0.92); },
      select() { if (cont.app) K.open(cont.app); } } });
    cont.mesh.material.color.setScalar(0.92);
    // the time and the date, beneath it: read once a minute, and only while the wall is up
    const clock = VRE.textPlane(K.TW * S, K.TH * S * 0.62, 510, 220); clock.position.copy(at(C.cont, rowsY[1] + 1.4 * D, R)); clock.lookAt(0, 0, 0); clock.renderOrder = 24; W.extras.add(clock);
    const paintClock = () => { const u = clock.userData, x = u.x, d = new Date(), F = (w, px) => (VRE.type ? VRE.type.font(w, px) : w + ' ' + px + 'px system-ui, sans-serif');
      const t = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }), day = d.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short' });
      if (u.last === t + day + VRE.styleName) return; u.last = t + day + VRE.styleName; W.clock = t + ' ' + day;
      x.clearRect(0, 0, u.c.width, u.c.height); x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = VRE.style.win.ink; x.shadowColor = 'rgba(0,0,0,0.6)'; x.shadowBlur = 6;
      x.font = F(600, 104); x.fillText(t, u.c.width / 2, 78); x.globalAlpha = 0.74; x.font = F(500, 56); x.fillText(day, u.c.width / 2, 170); x.globalAlpha = 1; x.shadowColor = 'transparent'; u.tex.needsUpdate = true; };
    let timer = 0;
    W.setRecent = (name) => { const ic = home.icons.find((i) => i.app.name === name) || home.icons.find((i) => home.groupOf(i.app) === 'games') || home.icons[0]; if (!ic) return null; cont.app = ic.app; W.recent = ic.app.name; const was = cont.mesh.material.map; cont.mesh.material.map = K.card(ic.app); cont.mesh.material.needsUpdate = true; if (was) was.dispose(); return W.recent; };
    W.restyle = () => { slabs.forEach((s) => { paintSlab(s.m); paintHead(s.h); }); cont.rim.material.map = K.outline(); cont.rim.material.needsUpdate = true; if (cont.app) W.setRecent(cont.app.name); clock.userData.last = ''; paintClock(); };
    // up or down: the tiles are moved to the wall and made smaller, or put back in their rows as they were
    W.set = (on) => {
      on = !!on; W.on = on; W.extras.visible = on; cont.target.off = !on;
      home.heads.forEach((h) => { h.mesh.visible = !on; });
      home.locked = on; /* (tiles are not carried about while they are on the wall) */
      if (on) { place(); W.places.forEach((p) => { p.ic.holder.visible = !p.hide; if (!p.hide) { K.put(p.ic, p.yaw, p.pitch); p.ic.holder.scale.setScalar(p.s); p.ic.holder.updateMatrixWorld(true); } }); W.restyle(); clearInterval(timer); timer = setInterval(paintClock, 20000); }
      else { clearInterval(timer); home.icons.forEach((ic) => { const q = home.slot(ic.slot); ic.holder.visible = true; ic.holder.scale.setScalar(1); K.put(ic, q.yaw, q.pitch); }); }
      W.moved++; return W.on;
    };
    W.columns = C; W.rows = rowsY; W.barY = BAR_Y; W.rowsDown = NR; W.slabs = slabs; W.cont = cont; W.clockMesh = clock; W.scale = S;
    cont.target.off = true; W.setRecent(o.recent || '');
    return W;
  };
  // ---------- viewer: a model to look at in the round ----------
  // A thing made of parts, floating in the room, seen by both eyes at its true depth. It can be turned, pulled apart
  // into its parts and put back, and gone through part by part (the one chosen stays solid, the rest fade). Made for
  // looking over something that is to be printed in pieces before it is printed.
  //   VRE.models             the models built in, by name: each { title, scale, parts: [...], build(add) }
  //   const v = VRE.viewer({ scene, camera, pointer });
  //   await v.open(name or model)  v.close()  v.pull(0..1)  v.pick(i or -1)  v.turning(on)  v.update(now)  each picture while v.on
  // A part is { id, name, col, ex: [x, y, z] how far it moves when pulled apart (in the model's own units), desc, spec }.
  // A model is drawn in its own units (millimetres, say) and shown at `scale` metres a unit; with no scale given it
  // is fitted to `size` metres across (0.42 unless said).
  //
  // ANY project can have its model shown, without a line of code: a model may be written down as plain data (JSON)
  // and read with VRE.viewer.read(description, itsAddress):
  //   { "title": "...", "size": 0.42, "parts": [
  //   ("kit": true beside the title marks loose pieces on a tray, not one thing put together: a picked piece is then shown by itself, large)
  //       { "id": "base", "name": "Base", "colour": "#8fa3b8", "move": [0, -40, 0], "about": "...", "spec": "PETG",
  //         "shapes": [ { "box": [120, 6, 80], "at": [0, 0, 0] },
  //                     { "cylinder": [10, 30], "at": [0, 18, 0], "turn": [0, 0, 0], "colour": "#333333", "opacity": 0.6 },
  //                     { "plate": [120, 80, 8, 4], "holes": [[30, 20, 4, 20, 0]] },      a rounded sheet: width, height, corner, thickness
  //                     { "ring": [24, 18, 10] },                                      outer radius, inner radius, thickness
  //                     { "stl": "base.stl" } ] } ] }                                  a print file, beside the description
  // "move" is how far the part goes when pulled apart; left out, parts move straight out from the model's middle.
  // VRE.viewer.list(address) reads a list of such models: [ { "id", "title", "url" }, ... ] (see models/ in this repo).
  {
    // ---- the owner's headset in seven printed modules (from his own drawing of it, "Modular Headset Sketch", 23 Nov 2026) ----
    const HEADSET = {
      title: 'Modular headset', scale: 0.0024, lift: -0.02,
      parts: [
        { id: 'tray', name: 'Phone tray', col: 0xd9601a, ex: [0, 0, -120], desc: 'Clamps the phone, with an open corner for the cameras and LiDAR. The only part that changes with the phone.', spec: 'PETG, swap per phone' },
        { id: 'phone', name: 'iPhone 15 Pro', col: 0x2a3442, ex: [0, 0, -62], desc: 'Shown for fit. Screen faces the lenses, cameras face out through the tray window.', spec: 'not printed' },
        { id: 'frame', name: 'Main frame', col: 0x8fa3b8, ex: [0, 0, 0], desc: 'The dark box between screen and lenses, with a centre wall. Carries the rail on all four sides.', spec: 'PETG, matte black inside' },
        { id: 'lens', name: 'Lens carriers', col: 0x4f86b8, ex: [0, 0, 62], desc: 'Two carriers that slide sideways on rods to match your eye spacing. Reprint to fit other lenses.', spec: '37 mm lenses, 56 to 72 mm spacing' },
        { id: 'face', name: 'Face cushion', col: 0x6f7d5c, ex: [0, 0, 120], desc: 'Flexible ring that seals out light, with a nose notch. Presses onto the frame; no screws.', spec: 'TPU, washable' },
        { id: 'strap', name: 'Strap clips', col: 0xb89a3e, ex: [58, 0, 0], mirror: true, desc: 'Slide onto the side rails and take a 25 mm elastic strap.', spec: 'PETG, 2 side + 1 top' },
        { id: 'addon', name: 'Rail add-ons', col: 0xa0527a, ex: [0, 52, 0], desc: 'Anything with the rail shoe: here the trigger button, and a blank block for a fan, battery or light.', spec: 'button + accessory block' },
      ],
      build(add) {
        const rr = (t, w, h, r, cx, cy) => { const x = (cx || 0) - w / 2, y = (cy || 0) - h / 2; t.moveTo(x + r, y); t.lineTo(x + w - r, y); t.quadraticCurveTo(x + w, y, x + w, y + r); t.lineTo(x + w, y + h - r); t.quadraticCurveTo(x + w, y + h, x + w - r, y + h); t.lineTo(x + r, y + h); t.quadraticCurveTo(x, y + h, x, y + h - r); t.lineTo(x, y + r); t.quadraticCurveTo(x, y, x + r, y); return t; };
        const extrude = (shape, d) => { const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, curveSegments: 10 }); g.translate(0, 0, -d / 2); return g; };
        const box = (w, h, d) => new THREE.BoxGeometry(w, h, d), PI = Math.PI;
        { // the main frame: a tube with a centre wall, and the dovetail rail on four sides
          const s = rr(new THREE.Shape(), 158, 92, 14); s.holes.push(rr(new THREE.Path(), 150, 84, 11));
          add('frame', extrude(s, 44)); add('frame', box(2.4, 84, 30), 0, 0, -6);
          const rail = (len) => { const sh = new THREE.Shape(); sh.moveTo(-10, 0); sh.lineTo(10, 0); sh.lineTo(7.5, 4); sh.lineTo(-7.5, 4); sh.lineTo(-10, 0); return extrude(sh, len); };
          add('frame', rail(110), 0, 46, 0, { rot: [0, PI / 2, 0] }); add('frame', rail(110), 0, -46, 0, { rot: [PI, PI / 2, 0] });
          add('frame', rail(36), 79, 0, 0, { rot: [0, 0, -PI / 2] }); add('frame', rail(36), -79, 0, 0, { rot: [0, 0, PI / 2] });
        }
        { // the phone tray: a back plate with the camera corner open, and lips that hold the phone
          const s = rr(new THREE.Shape(), 158, 92, 14); s.holes.push(rr(new THREE.Path(), 46, 44, 9, 49, 12));
          add('tray', extrude(s, 3), 0, 0, -36); add('tray', box(120, 4, 12), 0, 38, -29); add('tray', box(120, 4, 12), 0, -38, -29); add('tray', box(4, 40, 12), -76, 0, -29); add('tray', box(4, 22, 12), 76, -22, -29);
        }
        { // the phone: a slab, the camera island and the LiDAR dot on its back
          add('phone', extrude(rr(new THREE.Shape(), 146.6, 70.6, 9), 8.25), 0, 0, -28, { opacity: 0.92 });
          add('phone', extrude(rr(new THREE.Shape(), 38, 38, 9), 2.4), 50, 12, -33.3, { color: 0x3a4656 });
          const lens = new THREE.CylinderGeometry(7, 7, 2, 24);
          [[41, 20], [41, 4], [58, 12]].forEach((p) => add('phone', lens, p[0], p[1], -35.2, { rot: [PI / 2, 0, 0], color: 0x10161f }));
          add('phone', new THREE.CylinderGeometry(3, 3, 1, 16), 58, 26, -34.8, { rot: [PI / 2, 0, 0], color: 0x10161f });
        }
        { // the lens carriers on two rods
          const rod = new THREE.CylinderGeometry(1.6, 1.6, 146, 12);
          add('lens', rod, 0, 31, 14, { rot: [0, 0, PI / 2], color: 0x9aa7b5 }); add('lens', rod, 0, -31, 14, { rot: [0, 0, PI / 2], color: 0x9aa7b5 });
          [-32, 32].forEach((x) => {
            const s = new THREE.Shape(); s.absarc(0, 0, 24, 0, PI * 2, false); const h = new THREE.Path(); h.absarc(0, 0, 18.5, 0, PI * 2, true); s.holes.push(h);
            add('lens', extrude(s, 10), x, 0, 14); add('lens', box(14, 10, 8), x, 29, 14); add('lens', box(14, 10, 8), x, -29, 14);
            add('lens', new THREE.CylinderGeometry(18.5, 18.5, 3, 40), x, 0, 14, { rot: [PI / 2, 0, 0], color: 0x7fb4d6, opacity: 0.5 });
          });
        }
        { // the face cushion: a soft ring with a nose notch
          const s = rr(new THREE.Shape(), 164, 98, 26), h = new THREE.Path(), w = 128, hh = 66, r = 22, x = -w / 2, y = -hh / 2;
          h.moveTo(x + r, y); h.lineTo(-17, y); h.quadraticCurveTo(0, y - 24, 17, y); h.lineTo(x + w - r, y); h.quadraticCurveTo(x + w, y, x + w, y + r); h.lineTo(x + w, y + hh - r); h.quadraticCurveTo(x + w, y + hh, x + w - r, y + hh);
          h.lineTo(x + r, y + hh); h.quadraticCurveTo(x, y + hh, x, y + hh - r); h.lineTo(x, y + r); h.quadraticCurveTo(x, y, x + r, y); s.holes.push(h);
          add('face', extrude(s, 16), 0, 0, 30);
        }
        [1, -1].forEach((sg) => { add('strap', box(7, 40, 30), sg * 87, 0, 0); add('strap', box(3, 26, 40), sg * 91, 0, 30, { color: 0x56606b, opacity: 0.85 }); }); // the strap clips, one each side, with a stub of strap
        { // the rail add-ons: the trigger button with its lever, and a blank block
          add('addon', box(22, 12, 28), 34, 57, 0); add('addon', box(5, 5, 34), 34, 56, -20, { color: 0xc98aa9 }); add('addon', new THREE.CylinderGeometry(6, 6, 5, 20), 34, 65, 4, { color: 0xc98aa9 });
          add('addon', box(46, 16, 30), -26, 59, 0); for (let i = -2; i <= 2; i++) add('addon', box(2, 16.4, 22), -26 + i * 8, 59, 0, { color: 0x7d3f60 });
        }
      },
    };
    VRE.models = { headset: HEADSET };

    // ---- a model written down as plain data, and print files (STL) ----
    const hexOf = (c, d) => { const m = /^#?([0-9a-f]{6})$/i.exec(String(c || '')); return m ? parseInt(m[1], 16) : d; };
    const n3 = (a, d) => (Array.isArray(a) ? [0, 1, 2].map((k) => (isFinite(+a[k]) ? +a[k] : d == null ? 0 : d)) : [d || 0, d || 0, d || 0]);
    // an STL print file, either kind (binary, or the one written out in words), as a shape
    const readSTL = (buf) => {
      const dv = new DataView(buf), nTri = buf.byteLength >= 84 ? dv.getUint32(80, true) : 0, pos = [];
      if (nTri > 0 && 84 + nTri * 50 === buf.byteLength) { for (let t = 0; t < nTri; t++) { const b = 84 + t * 50 + 12; for (let k = 0; k < 9; k++) pos.push(dv.getFloat32(b + k * 4, true)); } }
      else { const txt = new TextDecoder().decode(buf), re = /vertex\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)\s+([-+0-9.eE]+)/g; let m; while ((m = re.exec(txt))) pos.push(+m[1], +m[2], +m[3]); }
      if (pos.length < 9 || pos.length % 9) throw new Error('not an STL file that can be read');
      for (let i = 0; i < pos.length; i++) if (!isFinite(pos[i])) throw new Error('an STL file with a number in it that is not a number');
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.computeVertexNormals(); return g;
    };
    const roundRect = (t, w, h, r, cx, cy) => { r = Math.max(0, Math.min(r || 0, w / 2, h / 2)); const x = (cx || 0) - w / 2, y = (cy || 0) - h / 2; t.moveTo(x + r, y); t.lineTo(x + w - r, y); t.quadraticCurveTo(x + w, y, x + w, y + r); t.lineTo(x + w, y + h - r); t.quadraticCurveTo(x + w, y + h, x + w - r, y + h); t.lineTo(x + r, y + h); t.quadraticCurveTo(x, y + h, x, y + h - r); t.lineTo(x, y + r); t.quadraticCurveTo(x, y, x + r, y); return t; };
    const slab = (shape, d) => { const g = new THREE.ExtrudeGeometry(shape, { depth: d, bevelEnabled: false, curveSegments: 12 }); g.translate(0, 0, -d / 2); return g; };
    const shapeOf = async (sh, base) => {
      if (sh.box) { const v = n3(sh.box, 10); return new THREE.BoxGeometry(v[0], v[1], v[2]); }
      if (sh.cylinder) return new THREE.CylinderGeometry(+sh.cylinder[0] || 5, +sh.cylinder[0] || 5, +sh.cylinder[1] || 10, Math.max(6, Math.min(64, +sh.cylinder[2] || 28)));
      if (sh.sphere) return new THREE.SphereGeometry(+sh.sphere[0] || +sh.sphere || 5, 24, 16);
      if (sh.plate) { const p = sh.plate, s2 = roundRect(new THREE.Shape(), +p[0] || 10, +p[1] || 10, +p[2] || 0); (sh.holes || []).forEach((h) => s2.holes.push(roundRect(new THREE.Path(), +h[0] || 1, +h[1] || 1, +h[2] || 0, +h[3] || 0, +h[4] || 0))); return slab(s2, +p[3] || 2); }
      if (sh.ring) { const r = sh.ring, s2 = new THREE.Shape(); s2.absarc(0, 0, +r[0] || 10, 0, Math.PI * 2, false); const h = new THREE.Path(); h.absarc(0, 0, Math.min(+r[1] || 0, (+r[0] || 10) - 0.01), 0, Math.PI * 2, true); if (+r[1] > 0) s2.holes.push(h); return slab(s2, +r[2] || 2); }
      if (sh.stl) { const r = await fetch(new URL(sh.stl, base).href); if (!r.ok) throw new Error(sh.stl + ' could not be fetched (' + r.status + ')'); const b = await r.arrayBuffer(); if (b.byteLength > 15e6) throw new Error(sh.stl + ' is too big to show on a phone (over 15 MB)'); return readSTL(b); }
      return null;
    };
    const PALETTE = [0x8fa3b8, 0xd9601a, 0x4f86b8, 0x6f7d5c, 0xb89a3e, 0xa0527a, 0x5c8a8a, 0x9a6b4a];
    const readModel = (spec, base) => {
      if (!spec || !Array.isArray(spec.parts) || !spec.parts.length) throw new Error('a model needs a list of parts');
      const here = base || location.href;
      const parts = spec.parts.slice(0, 40).map((p, i) => ({ id: String(p.id || 'part' + (i + 1)), name: String(p.name || p.id || 'Part ' + (i + 1)).slice(0, 40), col: hexOf(p.colour || p.color, PALETTE[i % PALETTE.length]), ex: Array.isArray(p.move) ? n3(p.move) : null, desc: String(p.about || p.desc || '').slice(0, 200), spec: String(p.spec || '').slice(0, 80), shapes: Array.isArray(p.shapes) ? p.shapes.slice(0, 200) : [],
        /* (2.77.0, for a building's systems: which layer a part belongs to (supply, return, equipment...), and the documents there are for a piece of equipment) */
        layer: typeof p.layer === 'string' ? p.layer.trim().toLowerCase().replace(/[^a-z0-9 -]/g, '').slice(0, 16) : '', docs: (Array.isArray(p.docs) ? p.docs : []).filter((d) => d && typeof d.title === 'string').slice(0, 5).map((d) => ({ title: d.title.trim().slice(0, 28), confidence: /^(exact|series|likely|not-found)$/.test(d.confidence) ? d.confidence : '' })) }));
      return { id: String(spec.id || ''), kit: !!spec.kit, sim: typeof spec.sim === 'string' && /^[\w.-]{1,60}$/.test(spec.sim) ? spec.sim : '', /* (2.84.0: simulation data beside the model, for VRE.sim) */ unit: ['mm', 'cm', 'm', 'in'].indexOf(spec.unit) >= 0 ? spec.unit : 'mm', title: String(spec.title || 'Model').slice(0, 40), scale: +spec.scale > 0 ? Math.min(1, +spec.scale) : 0, size: +spec.size > 0 ? Math.max(0.1, Math.min(0.6, +spec.size)) : 0.42, lift: 0, parts, from: here,
        /* (2.77.0: where the air goes, for VRE.site: each a kind (supply or return) and the points it passes, in the model's own units) */
        air: (Array.isArray(spec.air) ? spec.air : []).filter((a) => a && Array.isArray(a.path) && a.path.length > 1).slice(0, 24).map((a) => ({ kind: ['supply', 'return', 'hot', 'cool', 'refrigerant'].indexOf(a.kind) >= 0 ? a.kind : 'supply', path: a.path.slice(0, 12).map((q) => n3(q)) })),
        /* (the print files are fetched together, not one after another: a kit of 22 came in one at a time) */
        async build(add) { const jobs = []; parts.forEach((p) => p.shapes.forEach((sh) => jobs.push(shapeOf(sh, here).then((g) => ({ p, sh, g }), (e) => ({ p, sh, e }))))); const done = await Promise.all(jobs); let bad = null; for (const { p, sh, g, e } of done) { if (e) { bad = bad || e; continue; } if (!g) continue; const at = n3(sh.at), tn = sh.turn ? n3(sh.turn).map((d) => (d * Math.PI) / 180) : null; add(p.id, g, at[0], at[1], at[2], { rot: tn, color: sh.colour || sh.color ? hexOf(sh.colour || sh.color, p.col) : undefined, opacity: isFinite(+sh.opacity) && sh.opacity !== null && sh.opacity !== undefined ? Math.max(0.05, Math.min(1, +sh.opacity)) : undefined }); } if (bad) throw bad; } };
    };
    const fetchModel = async (url) => { const r = await fetch(url, { cache: 'no-cache' }); if (!r.ok) throw new Error(url + ' could not be fetched (' + r.status + ')'); return readModel(await r.json(), new URL(url, location.href).href); };
    // the list of models a page offers: the ones built in, then those listed at the address given (each fetched only when shown)
    const listModels = async (url) => {
      const out = Object.keys(VRE.models).map((k) => ({ id: k, title: VRE.models[k].title, builtIn: true }));
      try { const r = await fetch(url, { cache: 'no-cache' }); if (r.ok) { const j = await r.json(), base = new URL(url, location.href).href; (Array.isArray(j) ? j : j.models || []).slice(0, 60).forEach((m) => { if (m && typeof m.url === 'string') out.push({ id: String(m.id || m.url), title: String(m.title || m.id || m.url).slice(0, 40), url: new URL(m.url, base).href }); }); } } catch (e) {}
      return out;
    };

    const UNITS = { mm: 0.001, cm: 0.01, m: 1, in: 0.0254 }; /* (how many metres one of the model's units is) */
    VRE.viewer = function (o) {
      const V = { on: false, name: '', model: null, t: 0.72, sel: -1, turn: true, yaw: -0.62, pitch: 0.3, groups: {}, root: null, lights: null, target: null, turned: 0 };
      const edge = new THREE.LineBasicMaterial({ color: 0x1b2f47, transparent: true, opacity: 0.55 });
      let lastT = 0, y0 = 0, p0 = 0;
      const layout = () => { V.model.parts.forEach((p) => { const g = V.groups[p.id]; if (p.mirror) { g.position.set(0, 0, 0); g.children.forEach((m) => { m.position.x = m.userData.x0 + Math.sign(m.userData.x0) * p.ex[0] * V.t; }); } else g.position.set(p.ex[0] * V.t, p.ex[1] * V.t, p.ex[2] * V.t); }); };
      const shade = () => { V.model.parts.forEach((p, i) => { const on = V.sel < 0 || V.sel === i; V.groups[p.id].userData.mats.forEach((m) => { m.opacity = on ? m.userData.base : m.userData.base * 0.12; m.depthWrite = on; }); V.groups[p.id].renderOrder = on ? 12 : 11; }); };
      const pose = () => { V.root.rotation.set(V.pitch, V.yaw, 0, 'YXZ'); V.root.updateMatrixWorld(true); };
      V.open = async (name, at) => {
        const model = typeof name === 'string' ? VRE.models[name] : name; if (!model || V.on || V.opening) return false;
        // where it will float: straight ahead of where you are looking now (or where the last one was, if told), a little above level, a metre and a tenth away
        const f = new THREE.Vector3(); o.camera.getWorldDirection(f); const yaw = at && isFinite(at.yaw) ? at.yaw : Math.atan2(f.x, -f.z), R = 1.1, pitch = 0.07; /* (a little above level: its window of controls sits below) */
        V.place = { yaw, R };
        V.opening = true; V.model = model; V.name = typeof name === 'string' ? name : model.id || model.title || ''; V.sel = -1; V.groups = {}; V.err = '';
        try { return await openNow(model, yaw, R, pitch); } finally { V.opening = false; } /* (2.53.0: a model whose file is wrong in a way the build did not catch no longer leaves the viewer "opening" for good, so that it never opens again until the page is loaded again: the QC review) */
      };
      const openNow = async (model, yaw, R, pitch) => {
        const root = new THREE.Group(), inner = new THREE.Group(); root.add(inner);
        model.parts.forEach((p) => { const g = new THREE.Group(); g.userData = { def: p, mats: [] }; V.groups[p.id] = g; inner.add(g); });
        const add = (id, geo, x, y, z, opt) => {
          opt = opt || {}; const g = V.groups[id]; if (!g || !geo) return null;
          const m = new THREE.MeshLambertMaterial({ color: opt.color != null ? opt.color : g.userData.def.col, transparent: true, opacity: opt.opacity != null ? opt.opacity : 1, side: THREE.DoubleSide });
          m.userData.base = m.opacity; g.userData.mats.push(m);
          const mesh = new THREE.Mesh(geo, m); mesh.position.set(x || 0, y || 0, z || 0); if (opt.rot) mesh.rotation.set(opt.rot[0], opt.rot[1], opt.rot[2]); mesh.userData.x0 = mesh.position.x;
          const tris = (geo.index ? geo.index.count : geo.attributes.position.count) / 3;
          if (tris < 20000) mesh.add(new THREE.LineSegments(new THREE.EdgesGeometry(geo, 28), edge)); /* (a very fine print file is shown without its edges drawn: finding them would hold the picture up) */
          g.add(mesh); return mesh;
        };
        try { await model.build(add); } catch (e) { V.err = String((e && e.message) || e).slice(0, 120); }
        // its size: as the model says, or fitted to `size` metres across its largest measure; and where no part says how it moves, each goes straight out from the middle
        inner.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(inner), dim = box.getSize(new THREE.Vector3()), mid = box.getCenter(new THREE.Vector3()), big = Math.max(dim.x, dim.y, dim.z) || 1;
        // its measures, in the model's own units (millimetres unless it says): the whole, and each part
        const r1 = (n) => Math.round(n * 10) / 10; V.unit = UNITS[model.unit] ? model.unit : 'mm'; V.dims = { all: [r1(dim.x), r1(dim.y), r1(dim.z)], parts: {} };
        V.boxes = {}; model.parts.forEach((p) => { const b = new THREE.Box3().setFromObject(V.groups[p.id]); const d = b.isEmpty() ? new THREE.Vector3() : b.getSize(new THREE.Vector3()); V.dims.parts[p.id] = [r1(d.x), r1(d.y), r1(d.z)]; V.boxes[p.id] = { mid: b.isEmpty() ? mid.clone() : b.getCenter(new THREE.Vector3()), span: Math.max(d.x, d.y, d.z) || 1 }; });
        V.inner = inner; V.mid = model.scale ? null : mid.clone(); V.lifeOn = false;
        V.span = big; V.scale = V.scale0 = model.scale || (model.size || 0.42) / big; inner.scale.setScalar(V.scale);
        if (!model.scale) inner.position.copy(mid).multiplyScalar(-V.scale); /* (a fitted model is also centred) */
        model.parts.forEach((p) => { if (p.ex) return; const b = new THREE.Box3().setFromObject(V.groups[p.id]); const c = b.isEmpty() ? mid.clone() : b.getCenter(new THREE.Vector3()); const d = c.sub(mid); p.ex = d.length() > big * 0.02 ? d.normalize().multiplyScalar(big * 0.55).toArray() : [0, 0, 0]; p.auto = true; });
        V.root = root; V.on = true; V.opening = false;
        root.position.set(Math.sin(yaw) * Math.cos(pitch) * R, Math.sin(pitch) * R + (model.lift || 0), -Math.cos(yaw) * Math.cos(pitch) * R);
        V.yaw = -yaw - 0.62; V.pitch = 0.3; V.viewNow = 'corner'; /* (seen from a corner to begin with: -yaw turns its front to you wherever you were looking) */
        // its own light (only this has surfaces that take light), gone again when it closes
        V.lights = new THREE.Group(); V.lights.add(new THREE.HemisphereLight(0xffffff, 0x4a5868, 0.52)); const sun = new THREE.DirectionalLight(0xffffff, 0.42); /* (soft: brighter, and every colour washes out to white) */ sun.position.set(2, 4, 3); V.lights.add(sun);
        o.scene.add(V.lights); o.scene.add(root);
        // a patch to take hold of: pinch on the model and move your hand (or turn your head), and it turns with it
        const grab = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.5), new THREE.MeshBasicMaterial({ visible: false })); grab.position.copy(root.position); grab.lookAt(0, 0, 0); o.scene.add(grab); V.grab = grab;
        V.target = o.pointer.add({ object: grab, hw: 0.31, hh: 0.25, kind: 'model', pri: 0, dwell: false, on: {
          dragStart() { y0 = V.yaw; p0 = V.pitch; V.held = true; V.viewNow = ''; }, drag(d) { V.yaw = y0 + d.dyaw * 2.2; V.pitch = Math.max(-1.2, Math.min(1.2, p0 - d.dpitch * 2.2)); pose(); }, dragEnd() { V.held = false; V.turned++; } } });
        layout(); shade(); pose(); lastT = 0;
        return true;
      };
      V.close = () => { if (!V.on) return; V.on = false; V.held = false; /* (a model put away while it was held would never turn again) */ o.pointer.remove(V.target); o.scene.remove(V.root); o.scene.remove(V.lights); o.scene.remove(V.grab);
        V.root.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.material && m.material !== edge && m.material.dispose) m.material.dispose(); }); V.root = null; V.groups = {}; V.target = null; };
      V.pull = (t) => { V.t = Math.max(0, Math.min(1, +t || 0)); if (V.on) { layout(); if (V.alone) refit(); } return V.t; };
      // A kit (a model marked "kit": loose pieces set out on a tray, not one thing put together) shows a picked piece by
      // itself: the others are put away and the piece is brought to the middle and shown as large as the whole kit was.
      const refit = () => { if (!V.on || !V.inner) return; const alone = !!V.model.kit && V.sel >= 0, p = alone ? V.model.parts[V.sel] : null, bx = p ? V.boxes[p.id] : null;
        const sc = V.lifeOn ? UNITS[V.unit] : bx ? (V.model.size || 0.42) / bx.span : V.scale0; V.scale = sc; V.inner.scale.setScalar(sc);
        if (bx) V.inner.position.copy(bx.mid).add(V.groups[p.id].position).multiplyScalar(-sc); else if (V.mid) V.inner.position.copy(V.mid).multiplyScalar(-sc); else V.inner.position.set(0, 0, 0);
        V.model.parts.forEach((q, i) => { V.groups[q.id].visible = !alone || i === V.sel; }); V.alone = alone; V.root.updateMatrixWorld(true); };
      V.pick = (i) => { const n = V.model ? V.model.parts.length : 0; V.sel = i == null || i < 0 || i >= n ? -1 : i; if (V.on) { shade(); refit(); } return V.sel; };
      V.step = (by) => { const n = V.model.parts.length; return V.pick(V.sel < 0 ? (by > 0 ? 0 : n - 1) : V.sel + by >= n || V.sel + by < 0 ? -1 : V.sel + by); }; // (on from the last part is "all of them" again)
      V.turning = (on) => { V.turn = on == null ? !V.turn : !!on; if (V.turn) V.viewNow = ''; return V.turn; };
      // each picture: it turns slowly by itself (ten degrees a second, by the clock) unless held or told not to
      V.update = (now) => { if (!V.on) return; const dt = lastT ? Math.min(0.1, (now - lastT) / 1000) : 0; lastT = now; if (V.turn && !V.held) { V.yaw += dt * 0.175; pose(); } };
      V.part = () => (V.model && V.sel >= 0 ? V.model.parts[V.sel] : null);
      // ---- for engineering: its measures, life size, and the square-on views of a drawing ----
      // the measures of the whole model, or of the part picked: [across, up, deep] in V.unit
      V.size = () => (V.dims ? (V.part() ? V.dims.parts[V.part().id] : V.dims.all) : [0, 0, 0]);
      // how many times life size it is shown (1 is life size)
      V.times = () => V.scale / UNITS[V.unit || 'mm'];
      // life size on or off; refused (false) for a thing more than a metre across, which would not fit in front of you
      V.life = (on) => { if (!V.on) return false; on = on == null ? !V.lifeOn : !!on; const what = V.alone ? V.boxes[V.model.parts[V.sel].id].span : V.span; if (on && what * UNITS[V.unit] > 1) return false; V.lifeOn = on; refit(); return true; };
      // a square-on view, as on a drawing: 'front', 'top', 'side' (its right side), or 'corner'; it stops turning so the view holds
      V.view = (name) => { if (!V.on) return ''; const f = -V.place.yaw, to = { front: [f, 0], top: [f, Math.PI / 2], side: [f - Math.PI / 2, 0], corner: [f - 0.62, 0.3] }[name]; if (!to) return ''; V.turn = false; V.yaw = to[0]; V.pitch = to[1]; V.viewNow = name; pose(); return name; };
      return V;
    };
    VRE.viewer.read = readModel; VRE.viewer.fetch = fetchModel; VRE.viewer.list = listModels; VRE.viewer.stl = readSTL;
  }
  // ---------- hangar: a workshop hall to stand in ----------
  // A third kind of scene for the inside of the sky's sphere, beside the still Sky (07-sky.js) and Waves
  // (16-backdrop.js): a big dim hall. A concrete floor in slabs with two yellow lanes, steel walls with ribs and a
  // striped band at their foot, a roof of trusses, and two rows of warm work lights that pool on the floor. Our own
  // design; drawn by the graphics chip from a few lines of arithmetic, with no picture to load.
  //   VRE.hangar.names            ['hangar']
  //   VRE.hangar.label(name)      'Hangar'
  //   VRE.hangar.make(name)       -> a material for the inside of a sphere centred on the head
  //   VRE.hangar.update(mat, ms)  each picture while it is in view: takes the material's opacity, and lets the lights
  //                               breathe very slightly (two parts in a hundred, over half a minute)
  // The hall is 16 m wide, 8 m high and 48 m long; you stand in its middle, eyes 1.5 m above the floor. It does not
  // move: it is a room, and a room that stays put is the steadiest thing to look at.
  // Smooth before sharp: every line is drawn wider and fainter the farther off it is, so far lines melt into the
  // haze instead of flickering as the head turns. What it costs, for each point: four divisions, a dozen fract and
  // smoothstep, one exp, no picture lookups, no loops.
  {
    const VERT = [
      'varying vec3 vDir;',
      'void main() {',
      '  vDir = (modelMatrix * vec4(position, 0.0)).xyz;', /* (the direction out from the head, in the room's own axes: up is up) */
      '  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);',
      '}'].join('\n');
    const FRAG = [
      '#ifdef GL_FRAGMENT_PRECISION_HIGH',
      '#define FINE highp',
      '#else',
      '#define FINE mediump',
      '#endif',
      'precision mediump float;',
      'uniform float uOpacity; uniform float uGlow;',
      'varying FINE vec3 vDir;',
      /* how near a point is to the nearest of a set of lines `per` apart: 1 on the line, 0 a width away; wider and softer with distance t */
      'float ln(FINE float u, float per, float w, FINE float t) { FINE float d = abs(fract(u / per + 0.5) - 0.5) * per; float ww = w + t * 0.006; return (1.0 - smoothstep(ww, ww * 2.0 + 0.004, d)) * w / ww; }',
      'void main() {',
      '  FINE vec3 d = normalize(vDir);',
      '  FINE float tx = 8.0 / max(abs(d.x), 0.0001);', /* (how far along this line of sight the side walls, the floor or roof, and the end walls are) */
      '  FINE float ty = (d.y < 0.0 ? 1.5 : 6.5) / max(abs(d.y), 0.0001);',
      '  FINE float tz = 24.0 / max(abs(d.z), 0.0001);',
      '  FINE float t = min(tx, min(ty, tz));',
      '  FINE vec3 p = d * t;',
      '  vec3 warm = vec3(1.0, 0.72, 0.42);',
      /* the nearest lamp: two rows, 4 m either side of the middle, one every 6 m along the hall */
      '  FINE float lx = abs(p.x) - 4.0;',
      '  FINE float lz = (fract(p.z / 6.0 + 0.5) - 0.5) * 6.0;',
      '  FINE float r2 = lx * lx + lz * lz;',
      '  vec3 col;',
      '  if (t == ty && d.y < 0.0) {', /* the floor: slabs 2 m square, two yellow lanes, a pool of light under each lamp */
      '    col = vec3(0.105, 0.110, 0.118);',
      '    col *= 1.0 - 0.55 * max(ln(p.x, 2.0, 0.012, t), ln(p.z, 2.0, 0.012, t));',
      '    col = mix(col, vec3(0.42, 0.33, 0.05), 0.85 * ln(abs(p.x) - 6.0, 400.0, 0.05, t));',
      '    col += warm * (0.34 * uGlow / (1.0 + r2 * 0.20));',
      '  } else if (t == ty) {', /* the roof: trusses across every 4 m, rails along every 2 m, and the lamps themselves */
      '    col = vec3(0.040, 0.045, 0.054);',
      '    col += vec3(0.085, 0.092, 0.105) * max(ln(p.z, 4.0, 0.14, t), 0.6 * ln(p.x, 2.0, 0.04, t));',
      '    col += warm * (uGlow * (0.9 * (1.0 - smoothstep(0.10, 0.20, r2)) + 0.30 / (1.0 + r2 * 0.7)));',
      '  } else {', /* a wall: ribs every 4 m, a seam every 2.5 m up, a striped band at its foot; the end walls carry a great door */
      '    FINE float u = t == tx ? p.z : p.x;',
      '    float lit = 1.0 - smoothstep(-1.5, 6.5, p.y);', /* (the lamps light the foot of the wall more than its top) */
      '    col = vec3(0.062, 0.072, 0.090) * (0.50 + 1.2 * lit);',
      '    col += vec3(0.050, 0.058, 0.070) * ln(u, 4.0, 0.10, t);',
      '    col *= 1.0 - 0.45 * ln(p.y - 1.0, 2.5, 0.015, t);',
      '    if (t != tx) { float door = (1.0 - smoothstep(4.9, 5.0, abs(p.x))) * (1.0 - smoothstep(4.4, 4.5, p.y)); col = mix(col, vec3(0.085, 0.088, 0.092) * (0.6 + 0.6 * lit) * (1.0 - 0.4 * ln(p.y, 1.0, 0.02, t)), door); }',
      '    float band = 1.0 - smoothstep(-1.12, -1.08, p.y);',
      '    float stripe = smoothstep(0.42, 0.50, abs(fract((u + p.y) * 0.9) - 0.5) * 2.0);',
      '    col = mix(col, mix(vec3(0.020, 0.020, 0.020), vec3(0.30, 0.235, 0.035), stripe), band * 0.8 / (1.0 + t * 0.05));', /* (far off the stripes run together into one dull band) */
      '  }',
      '  float haze = 1.0 - exp(-t * 0.030);', /* (the far end is lost in a blue-grey haze, a little warmed by the lamps) */
      '  col = mix(col, vec3(0.046, 0.052, 0.062) + warm * 0.012, haze);',
      '  col += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;', /* (a grain finer than one step of colour, so the slow gradients do not show as stripes) */
      '  gl_FragColor = vec4(col, uOpacity);',
      '}'].join('\n');
    VRE.hangar = {
      names: ['hangar'], PERIOD: 32,
      label: (name) => (name === 'hangar' ? 'Hangar' : ''),
      make() {
        const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, uniforms: { uOpacity: { value: 1 }, uGlow: { value: 1 } } });
        m.userData.backdrop = 'hangar';
        return m;
      },
      update(m, nowMs) {
        const u = m.uniforms;
        u.uOpacity.value = m.opacity; /* (the surroundings dial fades the scene in over the room by the material's opacity) */
        u.uGlow.value = 1 + 0.02 * Math.sin((nowMs / 1000) * (2 * Math.PI / 32)); /* (the lights breathe: two parts in a hundred, once in 32 seconds; too little and too slow to be seen as a flicker) */
        return u.uGlow.value;
      },
    };
  }
  // ---------- blocks: a table to build on, one block at a time ----------
  // A free-building game of our own. A table of 8 by 8 squares floats in front of you, below eye level. Where you
  // look, a faint block shows where the next one would go: on the table, or against the side or top of a block
  // already there. An order (a pinch, or the viewer's button) puts it down. Remove takes away the block looked at.
  // The head aims; the hand only gives the order.
  //   const b = VRE.blocks({ scene, camera, pointer, sound, key });
  //   b.open()  b.close()  b.update(now) each picture while b.on
  //   b.act()                 does what the mode says at the place aimed at (this is what the order calls)
  //   b.setMode('place' | 'remove')   b.nextColour(+1 | -1)   b.undo()   b.clear()
  //   b.put(i, j, k, colour)  b.take(i, j, k)  b.has(i, j, k)  b.count()  b.cellWorld(i, j, k) -> a point in the room
  //   b.aim                   { place: [i, j, k] or null, hit: [i, j, k] or null }: what the ring is on now
  // What is built is kept on the phone (key, 'vrBlocks' unless said) and is there next time.
  // Cost: all the blocks of one colour are one drawing (an instanced mesh), so seven drawings at most; finding the place aimed at is a walk of at most 300
  // short steps along the line of sight, with no lookups of the picture.
  {
    const N = 8, K = 6, C = 0.12, MAX = N * N * K;
    const COLOURS = [['Orange', 0xd9601a], ['Blue', 0x3f7fc0], ['Green', 0x5c9a52], ['Yellow', 0xd9b23a], ['Red', 0xb8423a], ['White', 0xd8dde4], ['Slate', 0x4a5568]];
    VRE.blocks = function (o) {
      const KEY = o.key || 'vrBlocks';
      const B = { on: false, mode: 'place', colour: 0, colours: COLOURS.map((c) => c[0]), N, K, cell: C, aim: { place: null, hit: null }, placed: 0, removed: 0, undone: 0, root: null, place: null };
      const cells = new Map(), past = [];
      const id = (i, j, k) => i + j * N + k * N * N, inside = (i, j, k) => i >= 0 && j >= 0 && k >= 0 && i < N && j < N && k < K;
      const centre = (i, j, k, v) => v.set((i - (N - 1) / 2) * C, (k + 0.5) * C, (j - (N - 1) / 2) * C);
      let mesh = null, ghost = null, mark = null, lights = null, grab = null, target = null;
      const m4 = new THREE.Matrix4(), v3 = new THREE.Vector3(), org = new THREE.Vector3(), dir = new THREE.Vector3();
      const keep = () => { const out = []; cells.forEach((c, n) => out.push([n % N, Math.floor(n / N) % N, Math.floor(n / (N * N)), c])); try { VRE.store.set(KEY, out); } catch (e) {} };
      const read = () => { cells.clear(); let a = []; try { a = VRE.store.get(KEY, []); } catch (e) {} if (Array.isArray(a)) a.slice(0, MAX).forEach((q) => { if (Array.isArray(q) && inside(q[0] | 0, q[1] | 0, q[2] | 0)) cells.set(id(q[0] | 0, q[1] | 0, q[2] | 0), Math.max(0, Math.min(COLOURS.length - 1, q[3] | 0))); }); };
      /* (one drawing for each colour: all the blocks of a colour are drawn together) */
      const draw = () => { if (!mesh) return; const n = mesh.map(() => 0); cells.forEach((c, at) => { centre(at % N, Math.floor(at / N) % N, Math.floor(at / (N * N)), v3); m4.makeTranslation(v3.x, v3.y, v3.z); mesh[c].setMatrixAt(n[c]++, m4); }); mesh.forEach((m, c) => { m.count = n[c]; m.instanceMatrix.needsUpdate = true; }); };
      const tone = (f) => { try { if (o.sound && o.sound.ac && o.sound.snd.on) o.sound.tone('sine', f, f * 1.2, 0.05, 0.12, 0); } catch (e) {} };
      // each face of a block: its colour, a shade darker toward the edge, so blocks of one colour side by side still read as blocks
      const face = () => { const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); x.fillStyle = '#b9b9b9'; x.fillRect(0, 0, 64, 64); x.fillStyle = '#ffffff'; x.fillRect(3, 3, 58, 58); const t = new THREE.CanvasTexture(c); return t; };

      B.has = (i, j, k) => cells.has(id(i, j, k));
      B.colourAt = (i, j, k) => (B.has(i, j, k) ? cells.get(id(i, j, k)) : -1);
      B.drawn = () => (mesh ? mesh.map((m) => m.count) : []); /* (how many blocks of each colour are being drawn) */
      B.count = () => cells.size;
      B.put = (i, j, k, c, quiet) => { if (!inside(i, j, k) || B.has(i, j, k) || cells.size >= MAX) return false; c = c == null ? B.colour : c; cells.set(id(i, j, k), c); if (!quiet) { past.push(['put', i, j, k, c]); if (past.length > 60) past.shift(); B.placed++; } draw(); keep(); return true; };
      B.take = (i, j, k, quiet) => { if (!B.has(i, j, k)) return false; const c = cells.get(id(i, j, k)); cells.delete(id(i, j, k)); if (!quiet) { past.push(['take', i, j, k, c]); if (past.length > 60) past.shift(); B.removed++; } draw(); keep(); return true; };
      B.undo = () => { const p = past.pop(); if (!p) return false; if (p[0] === 'put') B.take(p[1], p[2], p[3], true); else if (p[0] === 'take') B.put(p[1], p[2], p[3], p[4], true); else if (p[0] === 'clear') { p[1].forEach((q) => cells.set(q[0], q[1])); draw(); keep(); } B.undone++; return true; };
      B.clear = () => { if (!cells.size) return false; past.push(['clear', Array.from(cells.entries())]); cells.clear(); draw(); keep(); return true; };
      B.setMode = (m) => { B.mode = m === 'remove' ? 'remove' : 'place'; return B.mode; };
      B.nextColour = (by) => { B.colour = (B.colour + (by || 1) + COLOURS.length) % COLOURS.length; if (ghost) ghost.material.color.setHex(COLOURS[B.colour][1]); return B.colour; };
      B.cellWorld = (i, j, k) => { const p = centre(i, j, k, new THREE.Vector3()); return B.root ? B.root.localToWorld(p) : p; };
      // what the line of sight meets first: the table, or a block
      B.find = () => {
        const a = B.aim; a.place = null; a.hit = null; if (!B.root) return a;
        o.camera.getWorldPosition(org); o.camera.getWorldDirection(dir); B.root.worldToLocal(org); dir.transformDirection(m4.copy(B.root.matrixWorld).invert());
        const H = N * C / 2; let has = false, pi = 0, pj = 0, pk = 0; /* (the last empty cell the line came through: three numbers, not a new list at every step) */
        for (let t = 0.3; t < 3.3; t += 0.01) {
          const x = org.x + dir.x * t, y = org.y + dir.y * t, z = org.z + dir.z * t, i = Math.floor((x + H) / C), j = Math.floor((z + H) / C), k = Math.floor(y / C);
          if (y < 0) { if (i >= 0 && j >= 0 && i < N && j < N && !B.has(i, j, 0)) a.place = [i, j, 0]; break; } /* (the table: a block may stand on any free square) */
          if (!inside(i, j, k)) { has = false; continue; }
          if (B.has(i, j, k)) { a.hit = [i, j, k]; a.place = has ? [pi, pj, pk] : null; break; } /* (a block: the next one goes against the face looked at) */
          has = true; pi = i; pj = j; pk = k;
        }
        return a;
      };
      B.act = () => { const a = B.find(); let did = false; if (B.mode === 'remove') { if (a.hit) did = B.take(a.hit[0], a.hit[1], a.hit[2]); } else if (a.place) did = B.put(a.place[0], a.place[1], a.place[2]); tone(did ? (B.mode === 'remove' ? 300 : 520) : 160); return did; };
      B.open = (at) => {
        if (B.on) return false; read();
        const f = new THREE.Vector3(); o.camera.getWorldDirection(f); const yaw = at && isFinite(at.yaw) ? at.yaw : Math.atan2(f.x, -f.z), R = 1.25, DOWN = 0.42; /* (the table's near edge is 29 degrees below level, just above the Home button; its far edge 14) */
        B.place = { yaw, R };
        const root = new THREE.Group(); root.position.set(Math.sin(yaw) * R, -DOWN, -Math.cos(yaw) * R); root.rotation.y = -yaw; B.root = root;
        // the table: a dark sheet, lines between its squares, a rim
        const top = new THREE.Mesh(new THREE.PlaneGeometry(N * C, N * C), new THREE.MeshBasicMaterial({ color: 0x18212e, transparent: true, opacity: 0.88, side: THREE.DoubleSide, depthWrite: false })); top.rotation.x = -Math.PI / 2; top.renderOrder = 9; root.add(top);
        const pts = [], H = N * C / 2; for (let n = 0; n <= N; n++) { const q = -H + n * C; pts.push(q, 0.001, -H, q, 0.001, H, -H, 0.001, q, H, 0.001, q); }
        const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)); const lines = new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: 0x7f93ad, transparent: true, opacity: 0.55 })); lines.renderOrder = 10; root.add(lines);
        const box = new THREE.BoxGeometry(C, C, C), tex = face();
        mesh = COLOURS.map((c) => { const m = new THREE.InstancedMesh(box, new THREE.MeshLambertMaterial({ map: tex, color: c[1], transparent: true }) /* (transparent only so that it is drawn after the scene behind, which is drawn late and over everything solid) */, MAX); m.count = 0; m.frustumCulled = false; m.renderOrder = 11; root.add(m); return m; });
        ghost = new THREE.Mesh(new THREE.BoxGeometry(C * 0.98, C * 0.98, C * 0.98), new THREE.MeshBasicMaterial({ color: COLOURS[B.colour][1], transparent: true, opacity: 0.42, depthWrite: false })); ghost.visible = false; ghost.renderOrder = 12; root.add(ghost);
        mark = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(C * 1.06, C * 1.06, C * 1.06)), new THREE.LineBasicMaterial({ color: 0xff5a4a, depthTest: false, transparent: true })); mark.visible = false; mark.renderOrder = 13; root.add(mark);
        lights = new THREE.Group(); lights.add(new THREE.HemisphereLight(0xffffff, 0x55606e, 0.5)); const sun = new THREE.DirectionalLight(0xffffff, 0.34); sun.position.set(1.5, 4, 2.5); lights.add(sun);
        o.scene.add(lights); o.scene.add(root); root.updateMatrixWorld(true); draw();
        // one patch over the whole table and what stands on it takes the order; where exactly is worked out from the line of sight
        grab = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.3), new THREE.MeshBasicMaterial({ visible: false })); grab.position.set(root.position.x * 0.9, -DOWN + 0.3, root.position.z * 0.9); grab.lookAt(0, 0, 0); o.scene.add(grab);
        target = o.pointer.add({ object: grab, hw: 0.75, hh: 0.65, kind: 'blocks', pri: -1, /* (below everything else: its patch is wide and near, and at 0 it lay over the left half of its own window, so Mode and Undo could not be picked) */ dwell: false, on: { select() { B.act(); } } });
        B.on = true; return true;
      };
      B.close = () => { if (!B.on) return; B.on = false; o.pointer.remove(target); [B.root, lights, grab].forEach((x) => o.scene.remove(x)); B.root.traverse((m) => { if (m.geometry) m.geometry.dispose(); if (m.material) { if (m.material.map) m.material.map.dispose(); m.material.dispose(); } }); B.root = null; mesh = ghost = mark = lights = grab = target = null; B.aim.place = B.aim.hit = null; };
      // each picture: the faint block (or, to remove, a red frame) follows where you look
      B.update = () => { if (!B.on) return; const a = B.find(), rm = B.mode === 'remove';
        if (!rm && a.place) { centre(a.place[0], a.place[1], a.place[2], ghost.position); ghost.visible = true; } else ghost.visible = false;
        if (rm && a.hit) { centre(a.hit[0], a.hit[1], a.hit[2], mark.position); mark.visible = true; } else mark.visible = false; };
      return B;
    };
  }
  // ---------- tracker: a box on a bird, and a line to where it will be ----------
  // For watching birds. The phone's recogniser (VRE.things: Google's object detector, on the phone, nothing sent)
  // finds a bird in the camera's picture a few times a second. Each sighting is turned into a direction in the room
  // (so turning your head is not mistaken for the bird moving), and from the last second and a half of sightings the
  // tracker works out which way and how fast it is going, whether it is turning, and whether it is coming nearer.
  // It draws, in the room, over the bird: a box of four corners, a line from it to a ring where it should be in
  // LEAD seconds, and a faint trail of where it has been. Our own drawing.
  //
  // Two pieces, so the sums can be checked without a camera:
  //   const k = VRE.lead();                      the sums alone
  //   k.see(t, dir, wide, score)                 a sighting: time in seconds, a unit vector, its width in radians, how sure
  //   k.at(t) -> unit vector                     where it is judged to be at time t (now, or ahead)
  //   k.speed -> degrees a second   k.turning -> degrees a second, each second   k.nearer -> part of its width a second
  //   k.sure -> 0..1                k.age(t) -> seconds since it was last seen     k.n -> sightings in use
  //
  //   const b = VRE.birds({ scene, camera, things, lead: 1 });
  //   b.start()  b.stop()  b.update(now, video, view) each picture  b.setLead(seconds)
  //   b.setFollow('birds' | 'animals' | 'any' | 'drones')   birds only; the ten animals the recogniser knows (bird, cat, dog, horse,
  //                                              sheep, cow, elephant, bear, zebra, giraffe); or anything it knows, to try it indoors;
  //                                              or a small dark speck moving on the sky (o.speck, VRE.speck: no recogniser needed)
  //   b.target -> { name, score, speed, turning, nearer, sure, lost } or null
  //   b.pic -> { cx, cy, w, h, t }               where the one followed was last seen in the camera's picture (parts of it), and when
  //   b.picNow, b.picLead -> { cx, cy, ok }      where it is judged to be now, and in b.lead seconds, put back into the picture (ok false: behind the camera)
  //   b.picTrail (Float32Array(32): x, y pairs), b.picTrailAt (Float32Array(16): seconds), b.picTrailN, b.picTrailHead
  //                                              its last 16 places in the picture, as a ring (the next one written at picTrailHead); emptied when it is gone
  // What goes into the judgement: every sighting's time and place, how sure the recogniser was (a surer sighting
  // counts for more), the way the head was turned, the box's size from one sighting to the next, and the time since
  // the last one. When the bird is lost the line carries on from its last course for 1.2 seconds, fading, then goes.
  {
    const D = Math.PI / 180;
    VRE.lead = function (o) {
      o = o || {};
      const SPAN = o.span || 1.5, MAXN = o.max || 10, K = { n: 0, speed: 0, turning: 0, nearer: 0, sure: 0, last: -1e9 };
      const S = []; let fit = null;
      // The sightings are laid out flat about the latest one (east and north of it, in radians along the sky), where a
      // steady course is a straight line however far it runs. Each of the two numbers is fitted against time, weighted
      // by how sure the sighting was: as a straight line, and as a curve; the curve is believed only when the sightings
      // plainly do not lie on a line (a wobble in them must not be read as a turn).
      const r = new THREE.Vector3(), e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), tmp = new THREE.Vector3();
      const flat = (v) => { const c = Math.max(-1, Math.min(1, v.dot(r))), a = Math.acos(c); if (a < 1e-9) return [0, 0]; tmp.copy(v).addScaledVector(r, -c).normalize(); return [tmp.dot(e1) * a, tmp.dot(e2) * a]; };
      const round = (x, y, out) => { const a = Math.hypot(x, y); if (a < 1e-9) return out.copy(r); return out.copy(r).multiplyScalar(Math.cos(a)).addScaledVector(e1, (x / a) * Math.sin(a)).addScaledVector(e2, (y / a) * Math.sin(a)).normalize(); };
      const fitTo = (pts, m, pick) => { const A = [], b = []; for (let i = 0; i < m; i++) { A.push(new Array(m).fill(0)); b.push(0); } pts.forEach((s) => { const p = [1, s.x, s.x * s.x]; for (let i = 0; i < m; i++) { for (let c = 0; c < m; c++) A[i][c] += s.w * p[i] * p[c]; b[i] += s.w * p[i] * pick(s); } });
        const M = A.map((row, i) => row.concat(b[i])); for (let i = 0; i < m; i++) { let p = i; for (let q = i + 1; q < m; q++) if (Math.abs(M[q][i]) > Math.abs(M[p][i])) p = q; if (Math.abs(M[p][i]) < 1e-12) return null; const sw = M[i]; M[i] = M[p]; M[p] = sw; for (let q = 0; q < m; q++) if (q !== i) { const f = M[q][i] / M[i][i]; for (let c = i; c <= m; c++) M[q][c] -= f * M[i][c]; } } return M.map((row, i) => row[m] / row[i]); };
      const val = (c, x) => c[0] + (c[1] || 0) * x + (c[2] || 0) * x * x;
      const missOf = (pts, cx, cy) => { let e = 0, ws = 0; pts.forEach((s) => { e += s.w * Math.hypot(val(cx, s.x) - s.px, val(cy, s.x) - s.py); ws += s.w; }); return ws ? e / ws : 0; };
      const solve = () => {
        const n = S.length; K.n = n; if (!n) { fit = null; K.speed = K.turning = K.nearer = K.sure = 0; return; }
        const t0 = S[n - 1].t; r.copy(S[n - 1].v); e1.set(0, 1, 0).cross(r); if (e1.lengthSq() < 1e-6) e1.set(1, 0, 0); e1.normalize(); e2.copy(r).cross(e1).normalize(); /* (east, and north) */
        const pts = S.map((s) => { const p = flat(s.v); return { x: s.t - t0, px: p[0], py: p[1], w: s.w, wide: s.wide }; });
        let cx = [0], cy = [0], miss = 0;
        if (n >= 2) { cx = fitTo(pts, 2, (s) => s.px) || [0]; cy = fitTo(pts, 2, (s) => s.py) || [0]; miss = missOf(pts, cx, cy);
          if (n >= 6 && t0 - S[0].t >= 0.6) { const near = pts.filter((s) => s.x >= -0.85), qx = fitTo(near, 3, (s) => s.px), qy = fitTo(near, 3, (s) => s.py); /* (a turn is read from the last 0.85 s: older sightings belong to a different part of the bend) */ if (qx && qy && near.length >= 5) { const m2 = missOf(near, qx, qy); if (miss > 0.4 * D && m2 < miss * 0.3) { cx = qx; cy = qy; miss = m2; } } } }
        const cw = n >= 2 ? fitTo(pts, 2, (s) => s.wide) : null;
        const vel = Math.hypot(cx[1] || 0, cy[1] || 0), acc = 2 * Math.hypot(cx[2] || 0, cy[2] || 0);
        // Looking ahead, even a believed turn is trusted only so far: it may move the ring at most 40% as far as the straight course does.
        fit = { t0, cx, cy, r: r.clone(), e1: e1.clone(), e2: e2.clone(), bend: (x) => { const bow = (acc / 2) * x * x, run = vel * x; return bow > 0.4 * run && bow > 0 ? (0.4 * run) / bow : 1; } };
        K.speed = vel / D; K.turning = acc / D; K.nearer = cw && cw[0] > 1e-6 ? (cw[1] || 0) / cw[0] : 0;
        // how sure: more sightings, surer sightings, and a course the sightings agree with
        let sc = 0; S.forEach((s) => { sc += s.score; });
        K.sure = Math.max(0, Math.min(1, (Math.min(n, 6) / 6) * (sc / n) * (1 / (1 + miss / D / 2))));
      };
      K.see = (t, dir, wide, score) => {
        if (S.length && t <= S[S.length - 1].t) return K;
        S.push({ t, v: dir.clone().normalize(), wide: wide || 0, score: score == null ? 1 : score, w: 0.3 + (score == null ? 1 : score) });
        while (S.length > MAXN || (S.length > 1 && t - S[0].t > SPAN)) S.shift();
        K.last = t; solve(); return K;
      };
      K.at = (t, out) => { out = out || new THREE.Vector3(); if (!fit) return out.set(0, 0, -1); const x = Math.max(-SPAN, Math.min(4, t - fit.t0)), bend = x > 0 ? fit.bend(x) : 1, f = (c) => c[0] + (c[1] || 0) * x + (c[2] || 0) * x * x * bend; r.copy(fit.r); e1.copy(fit.e1); e2.copy(fit.e2); return round(f(fit.cx), f(fit.cy), out); };
      K.age = (t) => t - K.last;
      K.past = () => S.map((s) => s.v);
      K.wide = () => (S.length ? S[S.length - 1].wide : 0);
      K.clear = () => { S.length = 0; solve(); K.last = -1e9; };
      return K;
    };

    VRE.birds = function (o) {
      const R = 6, COAST = 1.2, GATE = 14 * D;
      const BASE = o.every || 250, okLead = (s) => Math.max(0.25, Math.min(3, isFinite(+s) && +s > 0 ? +s : 1));
      const B = { on: false, lead: okLead(o.lead), any: false, follow: 'birds', target: null, looks: 0, seen: 0, lost: 0, every: o.every || 250, k: VRE.lead(), name: '', group: null, pic: { cx: 0.5, cy: 0.5, w: 0, h: 0, t: -1e9 },
        picNow: { cx: 0.5, cy: 0.5, ok: false }, picLead: { cx: 0.5, cy: 0.5, ok: false }, picTrail: new Float32Array(32), picTrailAt: new Float32Array(16), picTrailN: 0, picTrailHead: 0 }; /* (all made once: filled in again, never made new) */
      const T = o.things; let lastLook = -1e9, lastSeenList = [];
      const g = new THREE.Group(); g.visible = false; g.renderOrder = 40; B.group = g;
      // Strokes are thin flat strips, not lines: a line is one dot of the screen wide whatever is asked, too fine to see in a viewer.
      const THICK = R * Math.tan(0.28 * D), flat = (c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false, side: THREE.DoubleSide }), strip = new THREE.PlaneGeometry(1, 1);
      // the box: four corners, each two short strokes (placed and sized each picture, always the same thickness to the eye)
      const box = new THREE.Group(), amber = flat(0xffc94a), arms = []; box.renderOrder = 41; g.add(box);
      [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach((c) => { [0, 1].forEach((up) => { const m = new THREE.Mesh(strip, amber); m.renderOrder = 41; m.userData = { c, up }; box.add(m); arms.push(m); }); });
      const setBox = (size) => { const l = Math.max(size * 0.28, THICK * 2); arms.forEach((m) => { const c = m.userData.c, h = size / 2; if (m.userData.up) { m.position.set(c[0] * h, c[1] * (h - l / 2), 0); m.scale.set(THICK, l, 1); } else { m.position.set(c[0] * (h - l / 2), c[1] * h, 0); m.scale.set(l, THICK, 1); } }); };
      // the line to where it will be, and the ring there with a dot in it
      const mint = flat(0x9dffb0), line = new THREE.Mesh(strip, mint); line.renderOrder = 41; line.frustumCulled = false; g.add(line);
      const ring = new THREE.Mesh(new THREE.RingGeometry(0.72, 1, 28), mint); ring.renderOrder = 42; g.add(ring);
      const dot = new THREE.Mesh(new THREE.CircleGeometry(0.24, 12), mint); dot.renderOrder = 42; ring.add(dot);
      const ex = new THREE.Vector3(), ey = new THREE.Vector3(), seg = new THREE.Vector3();
      // the trail: where it has been
      const trailG = new THREE.BufferGeometry(); trailG.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(30), 3)); trailG.setDrawRange(0, 0);
      const trail = new THREE.Points(trailG, new THREE.PointsMaterial({ color: 0xffc94a, size: 0.16, transparent: true, opacity: 0.7, depthTest: false, depthWrite: false })); trail.renderOrder = 40; trail.frustumCulled = false; g.add(trail);
      o.scene.add(g);
      const q = new THREE.Quaternion(), v = new THREE.Vector3(), now3 = new THREE.Vector3(), then3 = new THREE.Vector3();
      // where a thing in the picture is, as a direction in the room: its place off the camera's axis, turned as the head is turned
      // (view.zoom: the home enlarges the camera's picture to fill the view, 1.34 times for a 16:9 camera; what is seen through it is that much farther from the middle, and that much wider)
      B.dirOf = (thing, view) => { const a = T.dir(thing, view.across, view.aspect, view.turn), z = view.zoom > 0 ? view.zoom : 1; v.set(Math.tan(a.yaw) * z, Math.tan(a.pitch) * z, -1).normalize(); o.camera.getWorldQuaternion(q); return { dir: v.clone().applyQuaternion(q), wide: 2 * Math.atan(Math.tan(a.wide / 2) * z) }; };
      // the other way round: a direction in the room put back into the camera's picture, by undoing each step of dirOf (for the
      // close-up window's lead line, so it allows for the head having turned since the sighting). V: the view of the last picture.
      const V = { across: 68, aspect: 0.75, turn: 0, zoom: 1 }, qi = new THREE.Quaternion(), pv = new THREE.Vector3();
      B.toPic = (dir, out) => {
        o.camera.getWorldQuaternion(qi); qi.invert(); pv.copy(dir).applyQuaternion(qi);
        if (pv.z > -1e-3) { out.ok = false; return out; } /* (behind or beside the camera: not in the picture at all) */
        const z = V.zoom > 0 ? V.zoom : 1, k = 2 * Math.tan(((V.across || 68) * D) / 2); let dx = pv.x / -pv.z / z, dy = pv.y / -pv.z / z;
        if (V.turn) { const a = -V.turn * D, c = Math.cos(a), s2 = Math.sin(a), ox = dx; dx = ox * c - dy * s2; dy = ox * s2 + dy * c; } /* (the picture's quarter turn, undone) */
        out.cx = dx / k + 0.5; out.cy = 0.5 - dy / (k * (V.aspect || 0.75)); out.ok = true; return out;
      };
      // (2.96.0) where the speck being followed should be in this picture, for the speck finder: it keeps a spot there even
      // if the spot has not moved in the picture, as happens when the wearer follows it with their head. Nothing when
      // nothing is being followed, so a new speck must still move to be believed.
      const nearAt = { cx: 0, cy: 0, ok: false }, nearDir = new THREE.Vector3();
      const nearOf = (t) => { if (!B.k.n || B.k.age(t) > 0.6) return null; B.k.at(t, nearDir); B.toPic(nearDir, nearAt); return nearAt.ok ? nearAt : null; };
      // what it will follow: birds only; or any of the ten animals the recogniser knows; or anything it knows
      const ANIMALS = ['bird', 'cat', 'dog', 'horse', 'sheep', 'cow', 'elephant', 'bear', 'zebra', 'giraffe'];
      // (drones: only the speck finder's 'drone?' sightings; and the other choices never take one of those)
      const wanted = (th) => B.follow === 'drones' ? th.name === 'drone?' : th.name !== 'drone?' && (B.follow === 'any' || (B.follow === 'animals' ? ANIMALS.indexOf(th.name) >= 0 : th.name === 'bird'));
      // a look's findings: the one being followed is the sighting nearest to where it was expected (within a gate that widens with its speed); with none being followed, the surest
      B.take = (list, t, view) => {
        B.looks++; lastSeenList = list || [];
        const c = lastSeenList.filter(wanted).map((th) => Object.assign({ th }, B.dirOf(th, view)));
        let pick = null;
        if (B.k.n && B.k.age(t) < COAST) { const exp = B.k.at(t), gate = GATE + B.k.speed * D * Math.max(0.1, B.k.age(t)); let best = gate; c.forEach((x) => { if (x.th.name !== B.name) return; const d = exp.angleTo(x.dir); if (d < best) { best = d; pick = x; } }); }
        else { B.k.clear(); B.picTrailN = 0; c.forEach((x) => { if (!pick || x.th.score > pick.th.score) pick = x; }); if (pick) B.name = pick.th.name; }
        if (pick) { B.k.see(t, pick.dir, pick.wide, pick.th.score); B.seen++; B.score = pick.th.score; const P = B.pic; P.cx = pick.th.cx; P.cy = pick.th.cy; P.w = pick.th.w; P.h = pick.th.h; P.t = t; /* (where it last was in the camera's picture, for the home's close-up window and its zoom; one object, filled in again) */
          const h = B.picTrailHead; B.picTrail[h * 2] = P.cx; B.picTrail[h * 2 + 1] = P.cy; B.picTrailAt[h] = t; B.picTrailHead = (h + 1) % 16; if (B.picTrailN < 16) B.picTrailN++; /* (the trail in the picture: a ring of the last 16 places) */ }
        return pick;
      };
      B.start = () => { if (B.on) return; B.on = true; B.k.clear(); B.target = null; if (T && T.scan) T.scan(1e10); };
      B.stop = () => { B.on = false; g.visible = false; B.target = null; if (T) T.on = false; };
      B.setLead = (s) => { B.lead = okLead(s); return B.lead; };
      B.setFollow = (what) => { B.follow = what === 'any' || what === 'animals' || (what === 'drones' && o.speck) ? what : 'birds'; /* (drones only when a speck finder was given) */ B.any = B.follow === 'any'; B.k.clear(); B.target = null; return B.follow; };
      B.setAny = (on) => B.setFollow(on ? 'any' : 'birds') === 'any';
      B.animals = ANIMALS;
      // each picture: a look when one is due; then the drawing is put where the bird is judged to be at this very moment
      B.update = (nowMs, video, view) => {
        if (!B.on) return null;
        const t = nowMs / 1000;
        // following drones: the speck finder looks in place of the recogniser (it needs no model loaded, so no T.ready);
        // it is asked through o.speck each time, so a test can put its own look in place
        if (B.follow === 'drones' && o.speck) { if (nowMs - lastLook >= B.every) { lastLook = nowMs; B.every = Math.max(BASE, Math.min(700, (o.speck.ms || 0) * 6)); const aspect = video && video.videoWidth ? video.videoHeight / video.videoWidth : 0.75; B.take(o.speck.look(video, nowMs, nearOf(t)), t, Object.assign({ aspect }, view)); } }
        else if (T && T.ready && nowMs - lastLook >= B.every) { const n0 = T.looks; B.every = Math.max(BASE, Math.min(700, (T.ms || 0) * 6)); /* (a look stops the picture for as long as it takes: on a slow phone they are spaced out to six times a look's length) */ T.every = B.every; const list = T.look(video, nowMs, Object.assign({ aspect: video && video.videoWidth ? video.videoHeight / video.videoWidth : 0.75 }, view)); if (T.looks !== n0) { lastLook = nowMs; B.take(list, t, Object.assign({ aspect: video.videoHeight / video.videoWidth }, view)); } }
        const k = B.k, age = k.age(t);
        if (!k.n || age > COAST) { if (B.target) B.lost++; B.target = null; B.picTrailN = 0; B.picNow.ok = B.picLead.ok = false; g.visible = false; return null; }
        const fade = age < 0.35 ? 1 : Math.max(0.15, 1 - (age - 0.35) / (COAST - 0.35));
        k.at(t, now3); k.at(t + B.lead, then3);
        if (view) { V.across = view.across || 68; V.turn = view.turn || 0; V.zoom = view.zoom > 0 ? view.zoom : 1; } V.aspect = video && video.videoWidth ? video.videoHeight / video.videoWidth : 0.75;
        B.toPic(now3, B.picNow); B.toPic(then3, B.picLead);
        const wide = Math.max(2.5 * D, Math.min(40 * D, k.wide() * 1.25)), size = 2 * R * Math.tan(wide / 2);
        box.position.copy(now3).multiplyScalar(R); box.lookAt(0, 0, 0); setBox(size); amber.opacity = 0.95 * fade;
        // the line runs from the box's edge to the ring's edge, laid flat to you and turned along the bird's course
        const ringR = R * Math.tan(1.1 * D); seg.copy(then3).sub(now3).multiplyScalar(R); const len = seg.length(), from = Math.min(len, size * 0.6), to = Math.max(from, len - ringR);
        line.visible = to - from > THICK;
        if (line.visible) { line.position.copy(now3).multiplyScalar(R).addScaledVector(seg, (from + to) / 2 / len); line.lookAt(0, 0, 0); ex.set(1, 0, 0).applyQuaternion(line.quaternion); ey.set(0, 1, 0).applyQuaternion(line.quaternion); line.rotateZ(Math.atan2(seg.dot(ey), seg.dot(ex))); line.scale.set(to - from, THICK, 1); }
        mint.opacity = 0.95 * fade;
        ring.position.copy(then3).multiplyScalar(R); ring.lookAt(0, 0, 0); ring.scale.setScalar(ringR); /* (the ring is 2.2 degrees across whatever the bird's size) */
        const past = k.past(), tp = trailG.attributes.position; for (let i = 0; i < past.length && i < 10; i++) tp.setXYZ(i, past[i].x * R, past[i].y * R, past[i].z * R); tp.needsUpdate = true; trailG.setDrawRange(0, Math.min(10, past.length));
        g.visible = true;
        const tg = B.target || {}; tg.name = B.name; tg.score = B.score; tg.speed = k.speed; tg.turning = k.turning; tg.nearer = k.nearer; tg.sure = k.sure; tg.lost = age > 0.35; tg.age = age; tg.lead = now3.angleTo(then3) / D; B.target = tg; /* (one target, filled in again each picture) */
        return B.target;
      };
      B.parts = { box, line, ring, trail };
      return B;
    };
  }
  // ---------- tuning: the numbers that set how the home feels, changed on the phone ----------
  // How long the ring must rest before it picks, how far the head must turn to count as bringing the ring to a thing,
  // how long a pinch is held before it carries, how much arm the brush needs: only the owner can judge these, and each
  // try used to cost a new version. Here each is a number with a name in plain words, a range worth trying and a
  // step; the home's Tuning window moves them, and the parts that use them read them at the moment of use.
  //   VRE.tune.list()          every number: { key, name, unit, def, min, max, step, feel, value }
  //   VRE.tune.get(key)        what it is now: what was kept, or its normal value when nothing was kept (or what
  //                            was kept is not a number in its range)
  //   VRE.tune.set(key, v)     kept within its range and on its step, remembered on this phone; gives back what was kept
  //   VRE.tune.reset(key)      back to normal (no key: all of them)
  //   VRE.tune.changed()       only those that are not at their normal value
  //   VRE.tune.line()          the same as a line of words for the report
  // Nothing kept means every number is its normal value, and the home behaves exactly as it did before this part.
  // (2.54.0: and Hand move, how far a thing held by a pinch goes for a move of the hand.)
  // The normal values here are the constants in the parts that use them (03-pointer.js, 11-paint.js): a check holds
  // the two together. Kept under one name in the phone's storage, 'vrTune': { rest: 800, ... }, only what was changed.
  VRE.tune = (function () {
    const KEY = 'vrTune';
    const DEFS = [
      { key: 'rest', name: 'Rest to pick', unit: 'ms', def: 1000, min: 600, max: 2000, step: 100, feel: 'Lower: a rest picks sooner, and more by accident. Higher: safer, and slower.' },
      { key: 'brought', name: 'Brought, not swayed', unit: 'degrees', def: 2.5, min: 1.5, max: 4, step: 0.25, feel: 'Lower: a small sway can open things. Higher: a slow, careful turn may not count.' },
      { key: 'hold', name: 'Hold to carry', unit: 'ms', def: 800, min: 400, max: 1500, step: 100, feel: 'Lower: a pinch becomes a hold sooner. Higher: a slow pinch is still a pick.' },
      { key: 'move', name: 'Hand move', unit: 'times', def: 1.5, min: 0.5, max: 3, step: 0.25, feel: 'Lower: steadier and more exact. Higher: a small move of the hand goes further.' },
      { key: 'reach', name: 'Paint reach', unit: '', def: 0.85, min: 0.5, max: 1, step: 0.05, feel: 'Lower: less arm crosses the sheet, with more jitter. Higher: more arm, a steadier line.' },
    ];
    const by = {}; DEFS.forEach((d) => { by[d.key] = d; });
    const fit = (d, v) => { const n = Math.round((Math.max(d.min, Math.min(d.max, v)) - d.min) / d.step) * d.step + d.min; return +Math.max(d.min, Math.min(d.max, n)).toFixed(4); }; /* (within the range, on a step, with no stray digits) */
    const good = (d, v) => typeof v === 'number' && isFinite(v) && v >= d.min && v <= d.max;
    let now = null; /* (what is kept, read from the phone's storage once and then held here: the pointer asks at every picture) */
    const read = () => { now = {}; let was = null; try { was = store.get(KEY, null); } catch (e) {} if (was && typeof was === 'object') DEFS.forEach((d) => { if (good(d, was[d.key])) now[d.key] = fit(d, was[d.key]); }); return now; };
    const keep = () => { const out = {}; DEFS.forEach((d) => { if (now[d.key] != null && now[d.key] !== d.def) out[d.key] = now[d.key]; }); store.set(KEY, out); };
    const get = (key) => { const d = by[key]; if (!d) return undefined; const v = (now || read())[key]; return v == null ? d.def : v; };
    const T = {
      key: KEY, get,
      list: () => DEFS.map((d) => Object.assign({}, d, { value: get(d.key) })),
      set(key, v) { const d = by[key]; if (!d) return undefined; v = +v; if (!isFinite(v)) return get(key); if (!now) read(); now[key] = fit(d, v); keep(); return now[key]; },
      reset(key) { if (!now) read(); if (key == null) now = {}; else delete now[key]; keep(); return key == null ? undefined : get(key); },
      changed: () => T.list().filter((d) => d.value !== d.def),
      load: () => { read(); return T; }, /* (read again what the phone has kept: for the checks, and for a page that changed it by another road) */
      // "Rest to pick: 800 ms", and for the report "Rest to pick 800 ms (normal 1000)"
      words: (d) => d.name + ': ' + d.value + (d.unit ? ' ' + d.unit : ''),
      line() { const c = T.changed(); return 'Tuning: ' + (c.length ? c.map((d) => d.name + ' ' + d.value + (d.unit ? ' ' + d.unit : '') + ' (normal ' + d.def + ')').join('; ') : 'nothing changed'); },
    };
    return T;
  })();
  // ---------- a second screen: one wide panel beside the tiles, to put the windows on side by side ----------
  // (2.56.0; the owner: "can we make a tile that can work as a second screen for windows", meaning a second wall for the
  // home's own windows.) Until now a window opened in front of you and the tiles stepped aside for it, so in practice one
  // window was open at a time. The second screen is a wide, gently curved sheet of glass beside the tiles (to the right of
  // them, as a second monitor sits beside the first), with four places on it in two rows of two (the home keeps at most
  // four windows open). While it is up the tiles stay where they are: open a tile in front, and its window goes to a free
  // place on the screen; let a window go on it by its bar, and it goes to the nearest free place there; Gather here
  // brings every open window onto it. A window is sized to fit its place (never below the smallest a window can be).
  // Pinch its Gather here button and move the hand (or turn the head) to move the screen round you, its windows with it.
  // Taking the screen down leaves the windows where they are. Whether it is up, and where it was left, is kept on the phone.
  // It is a curved band, not a flat board, so every part of it is the same distance off and faces you; it is a little
  // farther off than the windows, so they sit in front of it; and it is drawn see-through, so it is drawn after the scene
  // behind (a solid thing is drawn over by the Sky, Waves and Hangar: the lesson of 2.54.0).
  //   const scr = VRE.secondScreen({ scene, pointer, wins, at: () => yaw })    at: where its middle goes up the first time
  //   scr.show(on)   scr.on   scr.gather()   scr.slots: [{ yaw, pitch }]   scr.slotOf(w) -> index or -1
  VRE.secondScreen = function (o) {
    const wins = o.wins, pointer = o.pointer, key = o.key || 'vrSecondScreen', WR = wins.R || 1.5;
    const R = WR + 0.15, SPAN = 104 * D, TOP = 20 * D, BOT = -44 * D, COLS = 2, ROWS = 2, GAP = 4 * D, BAR = 0.2;
    const SW = SPAN / COLS, SH = (TOP - BOT) / ROWS; // (each place: its share of the sheet; the gap is kept clear round a window)
    const turn = (a) => ((a + Math.PI * 3) % (Math.PI * 2)) - Math.PI, changed = () => { if (o.onChange) o.onChange(); }; /* (onChange: windows came onto it or left it: the home tidies its tiles) */
    const S = { on: false, yaw: 0, slots: [], gathered: 0, dropped: 0, opened: 0 };
    const g = new THREE.Group(); g.visible = false; o.scene.add(g);
    const yTop = R * Math.tan(TOP), yBot = R * Math.tan(BOT);
    const sheet = new THREE.Mesh(new THREE.CylinderGeometry(R, R, yTop - yBot, 48, 1, true, Math.PI - SPAN / 2, SPAN),
      new THREE.MeshBasicMaterial({ color: 0x0d1626, transparent: true, opacity: 0.34, side: THREE.BackSide, depthTest: false, depthWrite: false }));
    sheet.position.y = (yTop + yBot) / 2; sheet.renderOrder = 18; g.add(sheet);
    // each place marked by a faint outline, so the screen shows where a window will go
    const outline = (wA, hA) => {
      const c = document.createElement('canvas'); c.width = 512; c.height = Math.max(64, Math.round((512 * Math.tan(hA / 2)) / Math.tan(wA / 2)));
      const x = c.getContext('2d'); x.strokeStyle = 'rgba(233,238,245,0.34)'; x.lineWidth = 6; x.setLineDash([26, 18]);
      const r = 28, W = c.width - 8, H = c.height - 8; x.beginPath(); x.moveTo(4 + r, 4); x.arcTo(4 + W, 4, 4 + W, 4 + H, r); x.arcTo(4 + W, 4 + H, 4, 4 + H, r); x.arcTo(4, 4 + H, 4, 4, r); x.arcTo(4, 4, 4 + W, 4, r); x.closePath(); x.stroke();
      const m = new THREE.Mesh(new THREE.PlaneGeometry(2 * (R - 0.02) * Math.tan(wA / 2), 2 * (R - 0.02) * Math.tan(hA / 2)), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false, depthWrite: false }));
      m.renderOrder = 19; return m;
    };
    const marks = [];
    for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const s = { dyaw: (c - (COLS - 1) / 2) * SW, pitch: TOP - SH * (r + 0.5), yaw: 0 };
      const m = outline(SW - GAP, SH - GAP), Rm = R - 0.02;
      m.position.set(Math.sin(s.dyaw) * Math.cos(s.pitch) * Rm, Math.sin(s.pitch) * Rm, -Math.cos(s.dyaw) * Math.cos(s.pitch) * Rm); m.lookAt(0, 0, 0); g.add(m); marks.push(m);
      S.slots.push(s);
    }
    // Gather here: a button above the middle of the screen
    const btn = VRE.textPlane(0.56, 0.13, 560, 130); const pB = TOP + 4.5 * D;
    btn.position.set(0, Math.sin(pB) * R, -Math.cos(pB) * R); btn.lookAt(0, 0, 0); btn.renderOrder = 32; g.add(btn);
    const drawBtn = (lit) => VRE.drawText(btn, [lit ? 'Pinch: gather. Move: carry' : 'Gather here']);
    drawBtn(false);
    let target = null;
    // how large a window may be to fit a place: as large as its place allows, never below 0.6 (a window's least) or above 1.8
    const fitScale = (w) => { const sw = (2 * WR * Math.tan((SW - GAP) / 2)) / w.w, sh = (2 * WR * Math.tan((SH - GAP) / 2)) / (w.h + BAR); return Math.max(0.6, Math.min(1.8, sw, sh)); };
    const near = (w, s) => Math.abs(turn(w.yaw - s.yaw)) < SW / 2 && Math.abs(w.pitch - s.pitch) < SH / 2;
    const api = {
      state: S, group: g, get on() { return S.on; }, get slots() { return S.slots; },
      // which place a window is in (its middle within the place), or -1
      slotOf(w) { return S.slots.findIndex((s) => near(w, s)); },
      // whether a direction is on the screen
      covers(yaw, pitch) { return S.on && Math.abs(turn(yaw - S.yaw)) < SPAN / 2 && pitch < TOP && pitch > BOT; },
      // put a window in a place: in the middle of it (a little high, as its bar hangs below), as large as the place allows
      fit(w, i) { const s = S.slots[i]; if (!s) return false; w.yaw = s.yaw; w.pitch = s.pitch + 1.5 * D; w.s = fitScale(w); return true; },
      // a free place: the first with no other window in it (nearest to a direction, when one is given)
      free(except, yaw, pitch) {
        const taken = (i) => wins.list.some((q) => q !== except && near(q, S.slots[i]));
        const idx = S.slots.map((s, i) => i).filter((i) => !taken(i));
        if (yaw == null) return idx.length ? idx[0] : -1;
        idx.sort((a, b) => Math.hypot(turn(S.slots[a].yaw - yaw), S.slots[a].pitch - pitch) - Math.hypot(turn(S.slots[b].yaw - yaw), S.slots[b].pitch - pitch));
        return idx.length ? idx[0] : -1;
      },
      // turn the screen to face a direction (its windows go with it when moved by its button)
      aim(yaw) { S.yaw = turn(yaw); g.rotation.y = -S.yaw; g.updateMatrixWorld(true); S.slots.forEach((s) => { s.yaw = turn(S.yaw + s.dyaw); }); return S.yaw; },
      show(on) {
        on = !!on; if (on === S.on) return S.on;
        S.on = on; g.visible = on; const kept = store.get(key, {}) || {}; store.set(key, { on, yaw: kept.yaw });
        if (on) {
          api.aim(typeof kept.yaw === 'number' ? kept.yaw * D : o.at ? o.at() : 0);
          let y0 = 0, held = [];
          target = pointer.add({ object: btn, hw: 0.28, hh: 0.065, kind: 'gather', pri: 2, on: { hover: drawBtn, select() { api.gather(); },
            dragStart() { y0 = S.yaw; held = wins.list.map((w) => [w, api.slotOf(w), turn(w.yaw - S.yaw)]).filter((h) => h[1] >= 0); },
            drag(d) { api.aim(y0 + d.dyaw); held.forEach((h) => { h[0].yaw = turn(S.yaw + h[2]); wins.place(h[0]); }); },
            dragEnd() { wins.save(); store.set(key, { on: S.on, yaw: +(S.yaw / D).toFixed(1) }); S.moved = (S.moved || 0) + 1; } } });
        } else if (target) { pointer.remove(target); target = null; }
        changed(); return S.on;
      },
      // every open window onto the screen, the one used last first, each in a place of its own
      gather() {
        if (!S.on) return 0;
        let n = 0; wins.list.slice().sort((a, b) => b.used - a.used).forEach((w, k) => { if (k < S.slots.length && api.fit(w, k)) { wins.place(w); n++; } });
        wins.save(); S.gathered++; changed(); return n;
      },
    };
    // a window let go on the screen goes to the nearest free place there (or the nearest place, when all are taken)
    wins.onDrop = (w) => { if (!api.covers(w.yaw, w.pitch)) return; let i = api.free(w, w.yaw, w.pitch); if (i < 0) i = S.slots.map((s, k) => k).sort((a, b) => Math.hypot(turn(S.slots[a].yaw - w.yaw), S.slots[a].pitch - w.pitch) - Math.hypot(turn(S.slots[b].yaw - w.yaw), S.slots[b].pitch - w.pitch))[0]; api.fit(w, i); wins.place(w); S.dropped++; changed(); };
    // a window that opens while the screen is up goes to a free place on it
    wins.onOpen = (w) => { if (!S.on) return; const i = api.free(w); if (i >= 0) { api.fit(w, i); S.opened++; } };
    return api;
  };
  // ---------- a drawn hand: your own hand, as the hand finder sees it ----------
  // (2.58.0; the owner: "add a simulated hand when in the main menu".) The hand finder gives 21 points for each hand it
  // sees (the wrist, and four along each finger). Here they are joined up into a hand of plain blocks, drawn where the
  // real hand is in the camera's picture, half a metre in front of the eyes, moving as the real one moves. It is drawn
  // the way the Planetary Atlas draws its hand: thin pale-blue lines joint to joint with a dot at each joint, the whole
  // of it gold while thumb and finger are counted as together, and at half the real hand's size (shrunk about the
  // middle knuckle, so it stays where the hand is) so that it does not cover what you are looking at. The lines are
  // thin blocks, not one-dot lines, which a phone in a viewer shows too faintly. It shows what the finder has hold of. It gives no orders and is never aimed with: the head still aims.
  //   const hm = VRE.handModel({ camera });         { tints: [0xbfeccf, 0xcfe6ff] } gives the two hands a colour each
  //   hm.update(hands, view, aspect, now, worlds)   each picture (worlds: the same hands' points in metres, if had).
  //                                         hands: a list of hands, each 21 points { x, y, z } across and
  //                                         down the whole camera picture (0..1), or null for none; view: the camera
  //                                         picture's place in the view ({ across, turn, zoom }, the passthrough's);
  //                                         aspect: the picture's height over its width
  //   hm.shown                              how many hands are drawn now (0, 1 or 2)
  //   hm.hands[i].tip(k)                    where point k of hand i is, in the head's own frame (for checks)
  // Nothing is made while it runs: two hands' worth of blocks are made once and moved.
  VRE.handModel = function (o) {
    const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];
    const DIST = 0.5, THICK = 0.005, DOT = 0.0105, LIVE = 300, DRAWN = o.drawn > 0 ? o.drawn : 0.5; /* (how far off it is drawn, in metres; how thick a line is and how wide a joint's dot; how long a hand not seen stays drawn, in ms; its size as a share of the real hand's) */
    const D2 = Math.PI / 180, box = new THREE.BoxGeometry(1, 1, 1);
    const paint = { skin: new THREE.MeshBasicMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false }), gold: new THREE.MeshBasicMaterial({ color: 0xffd88a, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false }) }; /* (the atlas's two colours) */
    const group = new THREE.Group(); group.renderOrder = 60; o.camera.add(group);
    const tints = o.tints || [0xcfe6ff, 0xcfe6ff]; /* (the first hand's colour and the second's: a page that knows which is the left and which the right can give each its own) */
    const AHEAD = new THREE.Vector3(0, 0, 1), way = new THREE.Vector3(), q = new THREE.Quaternion();
    const mk = (n) => { const g = new THREE.Group(), pts = [], bones = [], dots = [], skin = paint.skin.clone(); skin.color.setHex(tints[n]);
      for (let i = 0; i < 21; i++) pts.push(new THREE.Vector3());
      BONES.forEach(() => { const m = new THREE.Mesh(box, skin); m.renderOrder = 60; g.add(m); bones.push(m); });
      for (let i = 0; i < 21; i++) { const m = new THREE.Mesh(box, skin); m.renderOrder = 61; m.scale.setScalar(DOT); g.add(m); dots.push(m); }
      g.visible = false; group.add(g);
      return { g, pts, bones, dots, skin, t: -1e9, fresh: true, pinch: false, tip(k) { return pts[k]; } }; };
    const H = { group, hands: [mk(0), mk(1)], shown: 0, looks: 0 };
    let last = 0;
    const d3 = (p, r) => Math.hypot(p.x - r.x, p.y - r.y, (p.z || 0) - (r.z || 0));
    H.update = (hands, view, aspect, now, worlds) => {
      const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000)); last = now;
      const k = 2 * Math.tan((((view && view.across) || 68) * D2) / 2) * ((view && view.zoom > 0) ? view.zoom : 1), a = ((view && view.turn) || 0) * D2, c = Math.cos(a), s = Math.sin(a), ease = 1 - Math.exp(-dt * 26);
      H.shown = 0;
      for (let i = 0; i < 2; i++) {
        const hd = H.hands[i], lm = hands && hands[i] && hands[i].length >= 21 ? hands[i] : null;
        if (lm) {
          const mx = lm[9].x, my = lm[9].y;
          for (let j = 0; j < 21; j++) { const p = lm[j]; let dx = (mx + (p.x - mx) * DRAWN - 0.5) * k, dy = (0.5 - (my + (p.y - my) * DRAWN)) * k * (aspect || 0.75); if (a) { const ox = dx; dx = ox * c - dy * s; dy = ox * s + dy * c; }
            way.set(dx, dy, -1).multiplyScalar(DIST * (1 + Math.max(-0.3, Math.min(0.3, (p.z || 0) * 0.6 * DRAWN)))); /* (z: a point nearer the camera than the wrist is drawn a little nearer) */
            if (hd.fresh) hd.pts[j].copy(way); else hd.pts[j].lerp(way, ease); }
          hd.fresh = false; hd.t = now;
          const w = worlds && worlds[i] && worlds[i].length >= 21 ? worlds[i] : lm, learn = !!(VRE.pinchLearnOn && VRE.pinchLearnOn()), gap = learn ? VRE.pinchRatio(w, true) : d3(w[4], w[8]) / Math.max(1e-6, d3(w[0], w[9])); /* (measured in the hand's own space when the finder gives it, as the home's pinch is) */
          const lv = learn ? VRE.pinchSense.levels('main') : { on: 0.3, off: 0.48 }; /* (the home's own two levels, so the gold comes and goes when a pinch does: learnt ones when Pinch learns my hand is on, 2.79.0) */
          hd.pinch = hd.pinch ? gap < lv.off : gap < lv.on;
        }
        const on = now - hd.t < LIVE;
        hd.g.visible = on; if (!on) { hd.fresh = true; hd.pinch = false; continue; }
        H.shown++;
        for (let b = 0; b < BONES.length; b++) { const m = hd.bones[b], p0 = hd.pts[BONES[b][0]], p1 = hd.pts[BONES[b][1]], len = way.copy(p1).sub(p0).length();
          m.position.copy(p0).add(p1).multiplyScalar(0.5); if (len > 1e-6) { q.setFromUnitVectors(AHEAD, way.multiplyScalar(1 / len)); m.quaternion.copy(q); } m.scale.set(THICK, THICK, len); m.material = hd.pinch ? paint.gold : hd.skin; }
        for (let j = 0; j < 21; j++) { const m = hd.dots[j]; m.position.copy(hd.pts[j]); m.material = hd.pinch ? paint.gold : hd.skin; }
      }
      if (H.shown) H.looks++;
      return H.shown;
    };
    H.hide = () => { H.hands.forEach((hd) => { hd.g.visible = false; hd.t = -1e9; hd.fresh = true; }); H.shown = 0; };
    return H;
  };
  // ---------- wheel: the home's tiles on a wheel that rolls ----------
  // (2.60.0; the owner's sketch, "Tile wheel": you inside a drum lying on its side, the tiles on its inner wall.) A
  // third way of setting out the home's tiles, beside the rows (06-home.js) and the wall (17-wall.js). Each group of
  // tiles (games, tools, the home's own) is a section on the inside of a great wheel whose axle runs from your left
  // to your right through where you stand. One section at a time is in front of you and has the view to itself (the
  // owner: "per section view so each tile is larger"): its tiles a third larger than in the rows, three across, under
  // its heading. The name of the section before it stands above, and of the one after it below. The wheel has no
  // end: after the last section comes the first again.
  // It is rolled by looking, with no hand: rest your eyes on the name above (or below) for a moment and the wheel
  // rolls that section round to you; keep looking there and it rolls on, a section at a time. Only the section in
  // front can be picked, and not while the wheel is moving, so nothing is picked by a roll.
  //   const wh = VRE.wheel(home);   wh.set(true | false);   wh.update(now, dt, pitch, live)   each picture: pitch is
  //   how far above level the head is looking (radians), live whether the tiles are in use (no window, no game)
  //   wh.roll(+1 | -1)   one row on (the row below comes up) or back;   wh.on, wh.pos, wh.front, wh.rolls
  // The same tiles are used: the wheel only moves them. Switching it off puts every tile back where the rows had it.
  VRE.wheel = function (home, o) {
    o = o || {};
    const K = home.kit, R = home.R, BIG = 1.3, ACROSS = 3, RW = K.ROW * BIG, TURN = 2 * RW + 18 * D; /* (how much larger a tile is than in the rows; how many across; a row's height at that size; the angle from one section to the next round the wheel) */
    const CUE = RW + 9.5 * D, EDGE = CUE - 4 * D, REST = 450, AGAIN = 900; /* (where the next sections' names stand, above and below level; looking this far up or down is looking at one; this long there rolls the wheel, and this much longer rolls it again) */
    const ids = home.groups || [''], n = ids.length;
    const W = { on: false, pos: 0, to: 0, rolls: 0, rows: [], front: ids[0], moving: false };
    const wrap = (d) => { d = ((d % n) + n) % n; return d > n / 2 ? d - n : d; }; /* (how many sections from the front, the short way round) */
    const rowsNow = () => ids.map((id) => home.icons.filter((ic) => home.groupOf(ic.app) === id).sort((a, b) => a.slot - b.slot));
    const headOf = (k) => home.heads.find((x) => x.k === k) || home.heads[k];
    // the names of the sections before and after, which are what is looked at to roll the wheel
    const cues = [1, -1].map((up) => { const m = VRE.textPlane(VRE.sizeAt(22.67, R), VRE.sizeAt(3.4, R), 600, 90); m.material.opacity = 0.55; m.renderOrder = 24; m.visible = false; m.position.set(0, Math.sin(up * CUE) * R, -Math.cos(up * CUE) * R); m.lookAt(0, 0, 0); home.group.add(m); return { m, up, label: '' }; });
    const cueDraw = () => { const f = ((Math.round(W.to) % n) + n) % n; cues.forEach((c) => { const k = (((f - c.up) % n) + n) % n, h = headOf(k), label = (c.up > 0 ? '\u25B2  ' : '\u25BC  ') + (h ? h.label : ids[k]); if (label !== c.label) { c.label = label; K.head(c.m, label); } }); };
    const lay = () => {
      W.moving = Math.abs(W.to - W.pos) > 0.04;
      for (let k = 0; k < n; k++) {
        const d = wrap(k - W.pos), a = Math.abs(d), s = Math.max(0, 1 - a * 0.9), seen = s > 0.12, mid = -d * TURN, row = W.rows[k], front = a < 0.5, AC = Math.max(ACROSS, Math.ceil(row.length / 2)), down = Math.ceil(row.length / AC); /* (2.73.0: a section of more than six takes as many across as keeps it to two rows, so the gap between them stays at eye level: seven games, four across) */
        for (let j = 0; j < row.length; j++) { const ic = row[j]; ic.holder.visible = seen; ic.target.off = !(front && !W.moving); if (!seen) continue;
          const r = Math.floor(j / AC), inRow = Math.min(AC, row.length - r * AC), c = j - r * AC, z = BIG * (0.55 + 0.45 * s);
          K.put(ic, (c - (inRow - 1) / 2) * K.STEP * z, mid + ((down - 1) / 2 - r) * K.ROW * z); ic.holder.scale.setScalar(z); ic.holder.updateMatrixWorld(true);
          if (!front || W.moving) { ic.mesh.material.color.setScalar(0.42 + 0.5 * s); ic.dim = true; } else if (ic.dim) { ic.mesh.material.color.setScalar(0.92); ic.dim = false; } }
        const h = headOf(k);
        if (h) { const hp = mid + (down * RW) / 2 + 2.6 * D; h.mesh.visible = front; h.mesh.position.set(0, Math.sin(hp) * R, -Math.cos(hp) * R); h.mesh.lookAt(0, 0, 0); }
      }
      W.front = ids[((Math.round(W.to) % n) + n) % n];
      cues.forEach((c) => { c.m.visible = n > 1 && !W.moving; }); if (!W.moving) cueDraw();
    };
    W.roll = (by) => { if (!W.on) return W.to; W.to += by > 0 ? 1 : -1; W.rolls++; lay(); return W.to; }; /* (set out again at once, so picking is off from the instant it starts to roll, not from the next picture) */
    let at = 0, since = 0, next = 0;
    W.update = (now, dt, pitch, live) => {
      if (!W.on) return;
      const zone = !live ? 0 : pitch > EDGE ? -1 : pitch < -EDGE ? 1 : 0; /* (looking up is looking at the row before; down, the row after) */
      if (zone !== at) { at = zone; since = now; next = REST; }
      else if (zone && now - since >= next) { W.roll(zone); next += AGAIN; }
      if (W.pos !== W.to) { W.pos += (W.to - W.pos) * (1 - Math.exp(-Math.min(0.1, dt) * 9)); if (Math.abs(W.to - W.pos) < 0.004) { W.pos = W.to; if (Math.abs(W.to) >= n * 4) { W.to = W.pos = ((W.to % n) + n) % n; } } lay(); }
    };
    W.set = (on) => {
      on = !!on; if (on === W.on) return W.on;
      W.on = on; home.locked = on; /* (tiles are not carried about while they are on the wheel) */
      if (on) { W.rows = rowsNow(); W.pos = W.to = 0; at = 0; cues.forEach((c) => { c.label = ''; }); lay(); }
      else { cues.forEach((c) => { c.m.visible = false; });
        home.icons.forEach((ic) => { const q = home.slot(ic.slot); ic.holder.visible = true; ic.holder.scale.setScalar(1); ic.target.off = false; ic.mesh.material.color.setScalar(0.92); K.put(ic, q.yaw, q.pitch); });
        home.heads.forEach((h) => { h.mesh.visible = true; h.mesh.position.set(0, Math.sin(h.pitch) * R, -Math.cos(h.pitch) * R); h.mesh.lookAt(0, 0, 0); });
      }
      return W.on;
    };
    W.restyle = () => { cues.forEach((c) => { c.label = ''; }); if (W.on) cueDraw(); };
    W.turn = TURN; W.edge = EDGE; W.ids = ids; W.cues = cues; W.big = BIG;
    return W;
  };
  // ---------- badge: a tile's sign, drawn in layers so that it stands off the tile ----------
  // (2.62.0; the owner: "give them more depth and layering".) The sign was a small flat disc with an emoji on it. It is
  // now a badge built up from the back, each layer lit from above as the tile is:
  //   1. a soft shadow on the tile beneath it              (it is held off the tile, not printed on it)
  //   2. its edge: the plate's thickness, a darker band    (it has a side, so it reads as a solid thing)
  //   3. the plate's face, lighter at the top               (light falls from above)
  //   4. a bevel: a bright inner rim at the top, a shade at the bottom
  //   5. a gloss over the upper half
  //   6. the sign itself, one of the line drawings in 14-icons.js, with a soft halo behind it and its own shadow on the
  //      plate, so it floats above the face as the plate floats above the tile.
  // A style says which layers it wants and how strong (VRE.styles[..].tile.badge); a layer at 0 is left out, so Plain
  // stays flat. Drawn once into the tile's picture when the tile is made or restyled: nothing is added to the picture
  // loop. See .claude/skills/art-director for the rules this follows.
  // (2.63.0; the owner: "for the paper icons can we make them look hand drawn".) With sketch: true (Paper) the same layers
  // are drawn by hand instead: a watercolour wash in the app's colour, printed a little off its outline as real paint
  // is; a wobbly ink outline gone over twice; pencil hatching for the shadow; the sign in ink, gone over twice. The
  // wobble comes from the app's name, so a tile looks the same every time it is drawn.
  //   VRE.badge.draw(x, app, cx, cy, S, B)   draw app's badge, S pixels across, centred on cx, cy, as B says
  {
    const rr = (x, a, b, w, h, r) => { x.beginPath(); x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); };
    const val = (v, app) => (typeof v === 'function' ? v(app) : v);
    // the plate's colours, from the app's own colour brought to one strength and lightness (so a row sits together)
    const PLATES = {
      app: (app) => ({ top: VRE.tone(app.color, 0.60, 0.68, 1, 14), mid: VRE.tone(app.color, 0.58, 0.52), bottom: VRE.tone(app.color, 0.64, 0.36, 1, -16), edge: VRE.tone(app.color, 0.55, 0.20, 1, -22) }), /* (2.65.0: three stops, the hue turned warmer at the top and cooler at the foot) */
      flat: (app) => ({ top: VRE.tone(app.color, 0.55, 0.45), bottom: VRE.tone(app.color, 0.55, 0.45), edge: VRE.tone(app.color, 0.55, 0.45) }),
      frost: () => ({ top: 'rgba(255,255,255,0.34)', bottom: 'rgba(255,255,255,0.14)', edge: 'rgba(0,0,0,0.26)' }),
      dark: () => ({ top: 'rgba(16,20,30,0.96)', bottom: 'rgba(4,6,10,0.96)', edge: 'rgba(0,0,0,0.9)' }),
    };
    // (2.63.0) drawing by hand: a wobble that is the same for the same name, and a rounded box drawn with it
    const seeded = (name) => { let h = 2166136261; for (const ch of String(name)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; };
    const wobbly = (x, a, b, w, h, r, amp, rnd) => {
      const pts = [], add = (px, py) => pts.push([px + (rnd() - 0.5) * amp, py + (rnd() - 0.5) * amp]), N = 5;
      const corner = (cx, cy, a0) => { for (let i = 0; i <= 3; i++) { const t = a0 + (i / 3) * (Math.PI / 2); add(cx + Math.cos(t) * r, cy + Math.sin(t) * r); } };
      const edge = (x0, y0, x1, y1) => { for (let i = 1; i < N; i++) add(x0 + ((x1 - x0) * i) / N, y0 + ((y1 - y0) * i) / N); };
      corner(a + w - r, b + r, -Math.PI / 2); edge(a + w, b + r, a + w, b + h - r); corner(a + w - r, b + h - r, 0); edge(a + w - r, b + h, a + r, b + h);
      corner(a + r, b + h - r, Math.PI / 2); edge(a, b + h - r, a, b + r); corner(a + r, b + r, Math.PI); edge(a + r, b, a + w - r, b);
      x.beginPath(); const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]; let m = mid(pts[pts.length - 1], pts[0]); x.moveTo(m[0], m[1]);
      pts.forEach((p, i) => { m = mid(p, pts[(i + 1) % pts.length]); x.quadraticCurveTo(p[0], p[1], m[0], m[1]); }); x.closePath();
    };
    const INK = '#2b2a33';
    const sketch = (x, app, cx, cy, S, B) => {
      const rnd = seeded(app.name), h = S / 2, a = cx - h, b = cy - h, R = S * 0.26, amp = S * 0.035;
      // pencil hatching below and to the right: the shadow, drawn as a hand would shade it
      x.save(); wobbly(x, a + S * 0.06, b + S * 0.09, S, S, R, amp, rnd); x.clip(); x.strokeStyle = 'rgba(60,56,70,0.45)'; x.lineWidth = Math.max(3, S * 0.022); /* (thick enough not to shimmer in the lenses) */ x.lineCap = 'round';
      for (let t = -S; t < S * 1.2; t += S * 0.1) { x.beginPath(); x.moveTo(a + t + (rnd() - 0.5) * 3, b + S * 1.2); x.lineTo(a + t + S * 1.1 + (rnd() - 0.5) * 3, b - S * 0.05); x.stroke(); } x.restore();
      // the watercolour wash: paper first (so the hatching does not show through), then the colour, a little off the line
      wobbly(x, a, b, S, S, R, amp, rnd); x.fillStyle = 'rgb(247,243,234)'; x.fill();
      const wash = x.createRadialGradient(cx - S * 0.18, cy - S * 0.2, S * 0.05, cx, cy, S * 0.75); wash.addColorStop(0, VRE.tone(app.color, 0.6, 0.84)); wash.addColorStop(1, VRE.tone(app.color, 0.62, 0.66));
      wobbly(x, a + S * 0.035, b + S * 0.03, S * 0.95, S * 0.95, R, amp * 1.4, rnd); x.fillStyle = wash; x.globalAlpha = 0.92; x.fill(); x.globalAlpha = 1;
      // the ink outline, gone over twice
      x.lineJoin = 'round'; x.lineCap = 'round';
      wobbly(x, a, b, S, S, R, amp, rnd); x.strokeStyle = INK; x.lineWidth = Math.max(2, S * 0.024); x.stroke();
      wobbly(x, a, b, S, S, R, amp * 1.2, rnd); x.globalAlpha = 0.45; x.lineWidth = Math.max(1, S * 0.012); x.stroke(); x.globalAlpha = 1;
      // the sign in ink: a light first pass a little off, then the line itself
      const key = VRE.icons ? VRE.icons.keyOf(app) : '', k = (S / 100) * 0.64, w = B.glyphW || 8;
      if (key) {
        x.save(); x.globalAlpha = 0.5; x.translate(cx, cy); x.rotate(0.04); x.translate(-cx + S * 0.012, -cy + S * 0.01); VRE.icons.draw(x, key, cx, cy, k, INK, w * 0.75); x.restore();
        x.save(); x.translate(cx, cy); x.rotate(-0.015); x.translate(-cx, -cy); VRE.icons.draw(x, key, cx, cy, k, INK, w); x.restore();
      } else { x.save(); x.fillStyle = INK; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = Math.round(S * 0.52) + 'px system-ui, sans-serif'; x.fillText(app.icon, cx, cy + S * 0.04); x.restore(); }
      return key;
    };
    const draw = (x, app, cx, cy, S, B) => {
      B = B || {};
      if (B.notebook && VRE.notebook) return VRE.notebook.badge(x, app, cx, cy, S, B); /* (2.70.0: the Notebook style, drawn as the owner draws: 29-notebook.js) */
      if (B.vial && VRE.water) return VRE.water.drawVial(x, app, cx, cy, S, B); /* (2.66.0: the Water style's sealed vial: 28-water.js) */
      if (B.sketch) { const key = sketch(x, app, cx, cy, S, B); if (x.canvas) { x.canvas.badge = key; x.canvas.sketch = true; } return key; }
      const h = S / 2, a = cx - h, b = cy - h, R = S * (B.round != null ? B.round : 0.3), D = B.plate ? B.depth || 0 : 0, tint = VRE.styleTint(app);
      const P = B.plate ? PLATES[B.plate](app) : null;
      if (P) {
        // 1 and 2: the edge, one plate's thickness lower, casting the shadow on the tile (or, in Neon, the glow)
        x.save();
        if (B.glow) { x.shadowColor = tint; x.shadowBlur = B.glow; } else if (B.ground) { x.shadowColor = 'rgba(0,0,0,' + B.ground + ')'; x.shadowBlur = S * 0.1; x.shadowOffsetY = S * 0.04; }
        rr(x, a, b + D, S, S, R); x.fillStyle = P.edge; x.fill(); x.restore();
        // 3: the face
        const g = x.createLinearGradient(a + S * 0.2, b, a + S * 0.8, b + S); g.addColorStop(0, P.top); if (P.mid) g.addColorStop(0.5, P.mid); g.addColorStop(1, P.bottom); /* (lit from above and a little to the left: the gradient runs on a slant) */
        rr(x, a, b, S, S, R); x.fillStyle = g; x.fill();
        x.save(); rr(x, a, b, S, S, R); x.clip();
        // 4: the bevel, light on the upper rim and shade on the lower
        if (B.bevel) { const bv = x.createLinearGradient(0, b, 0, b + S); bv.addColorStop(0, 'rgba(255,255,255,' + B.bevel + ')'); bv.addColorStop(0.45, 'rgba(255,255,255,0)'); bv.addColorStop(1, 'rgba(0,0,0,' + B.bevel * 0.6 + ')'); rr(x, a + 2, b + 2, S - 4, S - 4, Math.max(2, R - 2)); x.lineWidth = Math.max(2, S * 0.022); x.strokeStyle = bv; x.stroke(); }
        // 5: the gloss, a curved sheet of light over the upper half
        if (B.gloss) { const gl = x.createLinearGradient(0, b, 0, b + S * 0.5); gl.addColorStop(0, 'rgba(255,255,255,' + B.gloss + ')'); gl.addColorStop(1, 'rgba(255,255,255,0)'); x.beginPath(); x.moveTo(a, b); x.lineTo(a + S, b); x.lineTo(a + S, b + S * 0.36); x.quadraticCurveTo(cx, b + S * 0.56, a, b + S * 0.36); x.closePath(); x.fillStyle = gl; x.fill(); }
        x.restore();
        // Neon: a lit rim in the app's colour round the dark plate
        if (B.rimApp) { x.save(); x.shadowColor = tint; x.shadowBlur = B.glow || 10; rr(x, a + 1.5, b + 1.5, S - 3, S - 3, Math.max(2, R - 1.5)); x.lineWidth = B.rimApp; x.strokeStyle = tint; x.stroke(); x.restore(); }
      }
      // 6: the sign. A halo behind it, then the sign with its own shadow on the plate (or its own glow)
      const key = VRE.icons ? VRE.icons.keyOf(app) : '', k = B.k || (S / 100) * 0.68, w = B.glyphW || 9, col = val(B.glyph, app) || '#ffffff';
      if (key) {
        if (B.halo) { x.save(); x.globalAlpha = B.halo; VRE.icons.draw(x, key, cx, cy, k, val(B.haloColour, app) || col, w * 2.8); x.restore(); }
        x.save();
        if (B.glyphGlow) { x.shadowColor = tint; x.shadowBlur = B.glyphGlow; } else if (B.glyphShadow) { x.shadowColor = 'rgba(0,0,0,' + B.glyphShadow + ')'; x.shadowBlur = S * 0.035; x.shadowOffsetY = S * 0.028; }
        VRE.icons.draw(x, key, cx, cy, k, col, w); x.restore();
      } else { // an app with no drawing of ours keeps its own sign, with the same shadow
        x.save(); if (B.glyphShadow) { x.shadowColor = 'rgba(0,0,0,' + B.glyphShadow + ')'; x.shadowBlur = S * 0.035; x.shadowOffsetY = S * 0.028; }
        x.fillStyle = col; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = (/[\u0000-ÿ]/.test(app.icon[0]) ? '700 ' : '') + Math.round(S * 0.52) + 'px system-ui, sans-serif'; x.fillText(app.icon, cx, cy + S * 0.04); x.restore();
      }
      if (x.canvas) x.canvas.badge = key; /* (what the tile's picture carries: which drawing its badge is, for the checks) */
      return key;
    };
    VRE.badge = { draw, plates: Object.keys(PLATES) };
  }
  // ---------- tile layers: the ground of a tile, built up in layers ----------
  // (2.65.0; the owner: "can we make the background tiles look more polished, add a few layers for it".) A tile was a
  // shadow, a two-colour ground, a sheen and a rim. These layers go between them, each lit from above as the badge is:
  //   contact   a second, tight shadow under the soft one     (held just off the room, not floating vaguely)
  //   grain     a fine speckle, like paper or frosted glass    (a surface, not a flat colour)
  //   glow      the app's colour, soft, behind the badge       (ties the tile to its app)
  //   wash      the app's colour, pooling towards the foot   (blends the tile with its badge)
  //   vignette  darker towards the edges                       (the tile reads as gently curved)
  //   lip       a dark line along the inside of the bottom     (the tile has a thickness)
  //   spec      a bright line where the top edge meets light   (drawn last, over the rim)
  // A style says which it wants, and how strong, in VRE.styles[..].tile.layers; a layer it leaves out is not drawn,
  // so Plain stays flat. Drawn once into the tile's picture: nothing is added to each frame.
  //   VRE.tileLayers.contact(x, T, box)            first of all, before the soft shadow
  //   VRE.tileLayers.under(x, app, T, box, badgeY)  after the ground and sheen, before the rim
  //   VRE.tileLayers.over(x, T, box)               after the rim
  //   box = { a, b, w, h, r, rr }   the tile's rectangle, its corner, and the function that traces a rounded box
  {
    const seeded = (name) => { let h = 2166136261; for (const ch of String(name)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; };
    const L = (T) => T.layers || {};
    VRE.tileLayers = {
      contact(x, T, B) {
        const c = L(T).contact; if (!c) return;
        x.save(); x.shadowColor = 'rgba(0,0,0,' + c + ')'; x.shadowBlur = 5; x.shadowOffsetY = 3; B.rr(B.a + 6, B.b + 6, B.w - 12, B.h - 6, B.r); x.fillStyle = 'rgba(0,0,0,' + c * 0.5 + ')'; x.fill(); x.restore();
        x.save(); x.globalCompositeOperation = 'destination-out'; B.rr(B.a, B.b, B.w, B.h, B.r); x.fillStyle = '#000'; x.fill(); x.restore(); /* (only what falls outside the tile is kept: a see-through tile stays as see-through as it was) */
      },
      under(x, app, T, B, badgeY) {
        const Y = L(T); if (!Y.grain && !Y.glow && !Y.vignette && !Y.lip && !Y.wash && !Y.ruled) return;
        x.save(); B.rr(B.a, B.b, B.w, B.h, B.r); x.clip();
        if (Y.grain) { const rnd = seeded(app.name), n = Math.round(B.w * B.h * 0.012); for (let i = 0; i < n; i++) { const v = rnd() < 0.5; x.fillStyle = v ? 'rgba(255,255,255,' + Y.grain + ')' : 'rgba(0,0,0,' + Y.grain + ')'; x.fillRect(B.a + rnd() * B.w, B.b + rnd() * B.h, 2, 2); } }
        if (Y.ruled && VRE.notebook) { x.restore(); VRE.notebook.ruled(x, B); x.save(); B.rr(B.a, B.b, B.w, B.h, B.r); x.clip(); } /* (2.70.0: a ruled page: 29-notebook.js) */
        if (Y.wash) { const ws = x.createLinearGradient(0, B.b + B.h * 0.25, 0, B.b + B.h); ws.addColorStop(0, VRE.tone(app.color, 0.55, 0.45, 0)); ws.addColorStop(1, VRE.tone(app.color, 0.55, 0.45, Y.wash, -12)); x.fillStyle = ws; x.fillRect(B.a, B.b, B.w, B.h); } /* (2.65.0: the app's colour pooling towards the foot of its tile, so tile and badge are one piece) */
        if (Y.glow) { const cx = B.a + B.w / 2, gl = x.createRadialGradient(cx, badgeY, 10, cx, badgeY, B.w * 0.42); gl.addColorStop(0, VRE.styleTint(app, Y.glow)); gl.addColorStop(1, VRE.styleTint(app, 0)); x.fillStyle = gl; x.fillRect(B.a, B.b, B.w, B.h); }
        if (Y.vignette) { const cx = B.a + B.w / 2, cy = B.b + B.h * 0.42, vg = x.createRadialGradient(cx, cy, B.h * 0.35, cx, cy, B.w * 0.62); vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,' + Y.vignette + ')'); x.fillStyle = vg; x.fillRect(B.a, B.b, B.w, B.h); }
        if (Y.lip) { const lp = x.createLinearGradient(0, B.b + B.h - 22, 0, B.b + B.h); lp.addColorStop(0, 'rgba(0,0,0,0)'); lp.addColorStop(1, 'rgba(0,0,0,' + Y.lip + ')'); x.fillStyle = lp; x.fillRect(B.a, B.b + B.h - 22, B.w, 22); }
        x.restore();
      },
      over(x, T, B) {
        if (x.canvas) x.canvas.layers = Object.keys(L(T)).filter((k) => L(T)[k]).join(); /* (which layers the picture has: for the checks) */
        if (L(T).holes && VRE.notebook) VRE.notebook.holes(x, B); /* (2.70.0: holes punched through the page) */
        const s = L(T).spec; if (!s) return;
        x.save(); B.rr(B.a, B.b, B.w, B.h, B.r); x.clip();
        const sp = x.createLinearGradient(B.a, 0, B.a + B.w, 0); sp.addColorStop(0, 'rgba(255,255,255,0)'); sp.addColorStop(0.3, 'rgba(255,255,255,' + s + ')'); sp.addColorStop(0.7, 'rgba(255,255,255,' + s + ')'); sp.addColorStop(1, 'rgba(255,255,255,0)');
        x.beginPath(); x.moveTo(B.a + B.r, B.b + 5); x.lineTo(B.a + B.w - B.r, B.b + 5); x.lineWidth = 3; x.lineCap = 'round'; x.strokeStyle = sp; x.stroke(); x.restore();
      },
    };
  }
  // ---------- water: each tile's sign sealed in a glass vial of water that answers you ----------
  // (2.66.0; the owner: "could we make a liquid water icon that has reactive water ... almost like the icons are sealed
  // glass with water in them".) In the Water style each badge is a small sealed vial. The tile's picture holds what does
  // not move: the vial's back glass and the sign on it (drawVial, called by 26-badge.js). Over it lies a small live
  // layer, one flat square per tile drawn by a short shader, with what does move:
  //   - the water, in the app's colour, deeper and darker towards the bottom, with light playing through it;
  //   - its surface: a bright meniscus line, small waves that never stop, and a tilt;
  //   - the glass in front: a glint down one side and a rim.
  // It answers you: turn your head and the water lags behind and sloshes back, damped like real water in a small jar;
  // look up or down and it bobs; rest the ring on a tile and its water rises a little and rings out in ripples.
  // The squares are children of the tiles, so they follow every layout, lift and drag. They exist only in the Water
  // style; in every other style there is nothing to draw and update() returns at once.
  // (2.67.0; the owner: "could we make the tile with the water burst and fill the bigger space as we open into the next
  // thing".) Open a tile in Water and its vial splashes, and a sheet of its water bursts out of the vial with a
  // rippling edge, fills the space the window or card opens into, then drains away downwards to show it: about nine
  // tenths of a second in all. It covers that space only, never the whole view, and it is no target for the ring.
  //   const water = VRE.water(home);  each frame: water.update(now, camera, tilesShown)   on opening: water.burst(app)
  {
    const VERT = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const FRAG = [
      'precision mediump float;',
      'uniform vec3 uCol; uniform float uTime, uTilt, uBob, uRip, uLevel, uPhase;',
      'varying vec2 vUv;',
      'float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }',
      'void main() {',
      '  vec2 p = vUv - 0.5;',
      '  float d = box(p, vec2(0.40), 0.12);',
      '  if (d > 0.0) discard;',
      '  float t = uTime + uPhase;',
      '  float ring = uRip * 0.022 * sin(length(p - vec2(0.0, 0.1)) * 38.0 - t * 9.0);',
      '  float surf = uLevel - 0.5 + uBob + uTilt * p.x + 0.010 * sin(p.x * 17.0 + t * 2.1) + 0.006 * sin(p.x * 29.0 - t * 3.3) + ring;',
      '  float below = surf - p.y;',
      '  float inW = smoothstep(-0.008, 0.008, below);',
      '  float depth = clamp(below / 0.75, 0.0, 1.0);',
      '  vec3 top = mix(uCol, vec3(1.0), 0.38), deep = uCol * 0.62;',
      '  vec3 col = mix(top, deep, depth);',
      '  float c = sin(p.x * 23.0 + t * 1.3 + sin(p.y * 11.0 + t)) * sin(p.y * 19.0 - t * 1.7 + p.x * 7.0);',
      '  col += 0.10 * smoothstep(0.55, 1.0, c) * (1.0 - depth);',
      '  float a = 0.74 * inW;',
      '  float men = smoothstep(0.018, 0.0, abs(below));',
      '  col = mix(col, vec3(1.0), men * 0.75); a = max(a, men * 0.85);',
      '  float glint = smoothstep(0.035, 0.0, abs(p.x + 0.26 + p.y * 0.18)) * smoothstep(-0.3, 0.3, p.y);',
      '  float rim = smoothstep(-0.025, 0.0, d);',
      '  col = mix(col, vec3(1.0), glint * 0.55 + rim * 0.35);',
      '  a = max(a, glint * 0.45 + rim * 0.5);',
      '  gl_FragColor = vec4(col, a);',
      '}',
    ].join('\n');
    // the burst: a sheet of the app's water that floods out from the vial and then drains away
    const FLOOD = [
      'precision mediump float;',
      'uniform vec3 uCol; uniform float uTime, uFill, uDrain, uAsp; uniform vec2 uOrg;',
      'varying vec2 vUv;',
      'float box(vec2 p, vec2 b, float r) { vec2 q = abs(p) - b + r; return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r; }',
      'void main() {',
      '  vec2 p = (vUv - 0.5) * vec2(uAsp, 1.0);',
      '  float sheet = box(p, vec2(uAsp * 0.5 - 0.01, 0.49), 0.08);',
      '  if (sheet > 0.0) discard;',
      '  vec2 q = p - uOrg; float r = length(q), ang = atan(q.y, q.x);',
      '  float edge = uFill * (uAsp + 0.6) * (1.0 + 0.07 * sin(ang * 7.0 + uTime * 6.0) + 0.05 * sin(ang * 13.0 - uTime * 9.0));',
      '  float inside = smoothstep(edge, edge - 0.035, r);',
      '  float lvl = 0.52 - uDrain * 1.15 + 0.025 * sin(p.x * 9.0 + uTime * 5.0) + 0.012 * sin(p.x * 23.0 - uTime * 7.0);',
      '  float below = smoothstep(lvl + 0.008, lvl - 0.008, p.y);',
      '  float depth = clamp((lvl - p.y) / 1.0, 0.0, 1.0);',
      '  vec3 col = mix(mix(uCol, vec3(1.0), 0.35), uCol * 0.6, depth);',
      '  float c = sin(p.x * 14.0 + uTime * 1.7 + sin(p.y * 8.0 + uTime)) * sin(p.y * 12.0 - uTime * 2.1 + p.x * 5.0);',
      '  col += 0.09 * smoothstep(0.55, 1.0, c);',
      '  float foam = smoothstep(0.03, 0.0, abs(r - edge + 0.015)) * (1.0 - step(0.999, uFill)) + smoothstep(0.02, 0.0, abs(p.y - lvl)) * step(0.001, uDrain);',
      '  col = mix(col, vec3(1.0), foam * 0.7);',
      '  float a = inside * below * 0.82 + foam * inside * below * 0.15;',
      '  gl_FragColor = vec4(col, a);',
      '}',
    ].join('\n');
    // the still part, in the tile's picture: the vial's back glass, the sign on it, and the vial's shadow on the tile
    const drawVial = (x, app, cx, cy, S) => {
      const h = S / 2, a = cx - h, b = cy - h, R = S * 0.24;
      const rr = (a2, b2, w, hh, r) => { x.beginPath(); x.moveTo(a2 + r, b2); x.arcTo(a2 + w, b2, a2 + w, b2 + hh, r); x.arcTo(a2 + w, b2 + hh, a2, b2 + hh, r); x.arcTo(a2, b2 + hh, a2, b2, r); x.arcTo(a2, b2, a2 + w, b2, r); x.closePath(); };
      x.save(); x.shadowColor = 'rgba(0,0,0,0.5)'; x.shadowBlur = S * 0.1; x.shadowOffsetY = S * 0.05; rr(a, b, S, S, R); x.fillStyle = 'rgba(8,14,26,0.70)'; x.fill(); x.restore();
      const g = x.createLinearGradient(0, b, 0, b + S); g.addColorStop(0, 'rgba(255,255,255,0.16)'); g.addColorStop(1, 'rgba(255,255,255,0.03)'); rr(a, b, S, S, R); x.fillStyle = g; x.fill();
      x.lineWidth = Math.max(2, S * 0.025); x.strokeStyle = 'rgba(220,235,255,0.55)'; x.stroke();
      const key = VRE.icons ? VRE.icons.keyOf(app) : '';
      x.save(); x.shadowColor = 'rgba(0,0,0,0.5)'; x.shadowBlur = S * 0.03; x.shadowOffsetY = S * 0.02;
      if (key) VRE.icons.draw(x, key, cx, cy, (S / 100) * 0.6, '#ffffff', 9); else { x.fillStyle = '#fff'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = Math.round(S * 0.5) + 'px system-ui, sans-serif'; x.fillText(app.icon, cx, cy + S * 0.04); }
      x.restore();
      if (x.canvas) { x.canvas.badge = key; x.canvas.vial = true; }
      return key;
    };
    VRE.water = function (home) {
      const W = { on: false, tilt: 0, tv: 0, bob: 0, bv: 0, yaw: null, pitch: null, t0: 0, last: 0, items: [], made: false };
      const dir = new THREE.Vector3();
      const make = () => {
        const B = VRE.styles.water.tile.badge, S = B.size || 156, TW = home.kit.TW, TH = home.kit.TH;
        const geo = new THREE.PlaneGeometry((S / 600) * TW, (S / 420) * TH);
        home.icons.forEach((ic, i) => {
          const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthTest: false, depthWrite: false,
            uniforms: { uCol: { value: new THREE.Color().setStyle(VRE.tone(ic.app.color, 0.78, 0.55).replace(/hsla\((.*),[^,]*\)$/, 'hsl($1)')) } /* (the app's hue, made clear and bright: deep water in a dark colour reads as ink) */, uTime: { value: 0 }, uTilt: { value: 0 }, uBob: { value: 0 }, uRip: { value: 0 }, uLevel: { value: 0.58 }, uPhase: { value: i * 1.7 } } });
          const m = new THREE.Mesh(geo, mat); m.renderOrder = 25.5; m.position.set(0, ((210 - 108) / 420) * TH, 0.001); m.visible = false; m.userData.water = true;
          ic.mesh.add(m); W.items.push({ ic, m, rip: 0, lvl: 0.58 });
        });
        W.made = true;
      };
      const show = (on) => { W.on = on; W.items.forEach((it) => { it.m.visible = on; }); };
      const FW = 1.3, FH = 0.85; /* (the space filled when no window opens: in metres, where the tile was) */
      const scene = () => home.group.parent, tmp = new THREE.Vector3();
      W.burst = (app, newest) => { /* (newest: a function giving the window opened last, so the water can fill that window's space) */
        if (VRE.styleName !== 'water') return false;
        const it = W.items.find((x) => x.ic.app === app) || W.items.find((x) => x.ic.app.name === (app && app.name)); if (!it) return false;
        if (W.flood) { scene().remove(W.flood.m); W.flood.m.material.dispose(); }
        it.rip = 2; it.lvl = 0.9; /* (the vial itself splashes) */
        const mat = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FLOOD, transparent: true, depthTest: false, depthWrite: false,
          uniforms: { uCol: { value: it.m.material.uniforms.uCol.value.clone() }, uTime: { value: 0 }, uFill: { value: 0 }, uDrain: { value: 0 }, uAsp: { value: FW / FH }, uOrg: { value: new THREE.Vector2(0, 0.08) } } });
        const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), mat); m.renderOrder = 60; m.userData.flood = true; m.scale.set(FW, FH, 1);
        it.ic.mesh.getWorldPosition(tmp); tmp.multiplyScalar(Math.max(0.5, (tmp.length() - 0.12) / tmp.length())); m.position.copy(tmp); m.lookAt(0, 0, 0);
        const vial = new THREE.Vector3(); it.m.getWorldPosition(vial);
        const before = newest ? newest() : null;
        scene().add(m); W.flood = { m, t0: 0, vial, newest, before, placed: false }; W.bursts = (W.bursts || 0) + 1; place(W.flood);
        return true;
      };
      // the sheet goes where the next thing opened (a window or a card), at its size, a little in front of it; with no
      // new window (a page, Paint) it stays where the tile was. The flood starts from where the vial is.
      const place = (F) => {
        const w = F.newest && !F.placed ? F.newest() : null;
        if (w && w !== F.before && w.g) { w.g.updateMatrixWorld(true); const s = w.g.scale.x; w.g.getWorldPosition(tmp); tmp.multiplyScalar(Math.max(0.4, (tmp.length() - 0.05) / tmp.length())); F.m.position.copy(tmp); F.m.lookAt(0, 0, 0); F.m.scale.set(w.w * s * 1.04, w.h * s * 1.04, 1); F.placed = true; }
        F.m.updateMatrixWorld(true); const v = F.m.worldToLocal(F.vial.clone()), u = F.m.material.uniforms;
        u.uAsp.value = F.m.scale.x / F.m.scale.y; u.uOrg.value.set(Math.max(-0.9, Math.min(0.9, v.x * u.uAsp.value)), Math.max(-0.7, Math.min(0.7, v.y)));
      };
      const ease = (t) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
      const flow = (now) => { /* (the burst runs whether or not the tiles are shown: they step aside as the window opens) */
        const F = W.flood; if (!F) return;
        if (!F.t0) F.t0 = now;
        if (!F.placed && now - F.t0 < 250) place(F); /* (a window opens a frame or two after the pick) */
        const t = (now - F.t0) / 1000, u = F.m.material.uniforms;
        u.uTime.value = t; u.uFill.value = ease(t / 0.32); u.uDrain.value = ease((t - 0.38) / 0.5);
        if (t > 0.92) { scene().remove(F.m); F.m.geometry.dispose(); F.m.material.dispose(); W.flood = null; }
      };
      W.update = (now, camera, shown) => {
        flow(now);
        const want = VRE.styleName === 'water' && shown !== false;
        if (!want) { if (W.on) show(false); W.yaw = null; return; }
        if (!W.made) make();
        if (!W.on) show(true);
        const dt = Math.min(0.05, W.last ? (now - W.last) / 1000 : 0.016); W.last = now;
        camera.getWorldDirection(dir);
        const yaw = Math.atan2(dir.x, -dir.z), pitch = Math.asin(Math.max(-1, Math.min(1, dir.y)));
        let wy = 0, wp = 0;
        if (W.yaw != null && dt > 0) { let dy = yaw - W.yaw; if (dy > Math.PI) dy -= 2 * Math.PI; if (dy < -Math.PI) dy += 2 * Math.PI; wy = dy / dt; wp = (pitch - W.pitch) / dt; }
        W.yaw = yaw; W.pitch = pitch;
        // a damped spring: the head's turn pushes the water one way, and it settles back (about a second and a half)
        W.tv += (-38 * W.tilt - 3.2 * W.tv - 2.2 * Math.max(-3, Math.min(3, wy))) * dt; W.tilt = Math.max(-0.45, Math.min(0.45, W.tilt + W.tv * dt));
        W.bv += (-30 * W.bob - 3.0 * W.bv + 0.12 * Math.max(-3, Math.min(3, wp))) * dt; W.bob = Math.max(-0.06, Math.min(0.06, W.bob + W.bv * dt));
        const time = (now - (W.t0 || (W.t0 = now))) / 1000;
        W.items.forEach((it) => {
          const aimed = !!(it.ic.rim && it.ic.rim.visible), u = it.m.material.uniforms;
          it.rip += ((aimed ? 1 : 0) - it.rip) * Math.min(1, dt * (aimed ? 6 : 1.5)); it.lvl += ((aimed ? 0.66 : 0.58) - it.lvl) * Math.min(1, dt * 4);
          u.uTime.value = time; u.uTilt.value = W.tilt; u.uBob.value = W.bob; u.uRip.value = it.rip; u.uLevel.value = it.lvl;
        });
      };
      Object.defineProperty(W, 'shown', { get: () => W.on });
      Object.defineProperty(W, 'bursting', { get: () => !!W.flood });
      return W;
    };
    VRE.water.drawVial = drawVial;
  }
  // ---------- notebook: a style drawn the way the owner draws ----------
  // (2.70.0; from a photograph of the owner's own drawings in a ruled spiral notebook, "can we have this be its own
  // separate style instead of replacing the other".) What the drawings do, and so what this does:
  //   - the page: off-white ruled paper, pale blue lines, a red margin, holes punched down the left (through which,
  //     here, the room shows);
  //   - the pen goes over a line twice, a little off the first time (the boat's hull, the clouds);
  //   - lines wobble gently and run on past their end; a closed shape overlaps where it meets itself (the clouds);
  //   - shading is loose diagonal strokes, not a fill (the sea, the sand); a small filled part is pressed solid;
  //   - ink, no colour plates: each sign in a dark ballpoint ink of its app's hue (the brown pen), names hand-printed.
  // The signs are the same line drawings as every other style (14-icons.js), drawn through a pen that turns each
  // straight line, arc and curve into a hand's line. The wobble is seeded by the app's name: the same every time.
  //   VRE.pen(ctx, seed, { amp, passes })   a drawing surface that draws like a hand (give it to VRE.icons.draw)
  //   VRE.notebook.ruled(x, B)  the ruled page        VRE.notebook.holes(x, B)  the punched holes
  //   VRE.notebook.badge(x, app, cx, cy, S, B)        a sign in ink with hatched shade under it
  {
    const seeded = (name) => { let h = 2166136261; for (const ch of String(name)) h = Math.imul(h ^ ch.charCodeAt(0), 16777619); return () => { h = Math.imul(h ^ (h >>> 15), 2246822507); h = Math.imul(h ^ (h >>> 13), 3266489909); return ((h ^= h >>> 16) >>> 0) / 4294967296; }; };
    VRE.pen = function (real, seed, o) {
      o = o || {}; const rnd = typeof seed === 'function' ? seed : seeded(seed), AMP = o.amp != null ? o.amp : 1.6, PASSES = o.passes || 2;
      let subs = [], cur = null;
      const add = (x, y) => { if (!cur) { cur = { pts: [[x, y]], closed: false }; subs.push(cur); return; } const p = cur.pts[cur.pts.length - 1], d = Math.hypot(x - p[0], y - p[1]), n = Math.max(1, Math.ceil(d / 5)); for (let i = 1; i <= n; i++) cur.pts.push([p[0] + ((x - p[0]) * i) / n, p[1] + ((y - p[1]) * i) / n]); };
      const curve = (fx, n) => { for (let i = 0; i <= n; i++) { const q = fx(i / n); add(q[0], q[1]); } };
      // a hand's line through the points: a slow wobble along its length, running on past its ends
      const trace = (pts, closed, amp, ph, ov) => {
        if (pts.length < 2) return;
        const P = pts.slice(); if (closed) P.push(P[1] || P[0]);
        const a = P[0], b = P[1], y = P[P.length - 2], z = P[P.length - 1], la = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, lz = Math.hypot(z[0] - y[0], z[1] - y[1]) || 1;
        if (!closed) P.unshift([a[0] - ((b[0] - a[0]) / la) * ov * 0.6, a[1] - ((b[1] - a[1]) / la) * ov * 0.6]);
        P.push([z[0] + ((z[0] - y[0]) / lz) * ov, z[1] + ((z[1] - y[1]) / lz) * ov]);
        let s = 0; real.beginPath();
        P.forEach((p, i) => { if (i) s += Math.hypot(p[0] - P[i - 1][0], p[1] - P[i - 1][1]); const dx = amp * (Math.sin(s * 0.08 + ph[0]) + 0.45 * Math.sin(s * 0.21 + ph[1])), dy = amp * (Math.sin(s * 0.07 + ph[2]) + 0.45 * Math.sin(s * 0.19 + ph[3])); if (i) real.lineTo(p[0] + dx, p[1] + dy); else real.moveTo(p[0] + dx, p[1] + dy); });
        real.stroke();
      };
      const exact = () => { real.beginPath(); subs.forEach((sp) => { sp.pts.forEach((p, i) => (i ? real.lineTo(p[0], p[1]) : real.moveTo(p[0], p[1]))); if (sp.closed) real.closePath(); }); };
      const own = {
        beginPath() { subs = []; cur = null; },
        moveTo(x, y) { cur = null; add(x, y); },
        lineTo(x, y) { add(x, y); },
        closePath() { if (cur) { cur.closed = true; cur = null; } },
        arc(cx, cy, r, a0, a1, ccw) { let d = a1 - a0; if (ccw) { if (d > 0) d -= Math.PI * 2; } else if (d < 0) d += Math.PI * 2; d = Math.max(-Math.PI * 2, Math.min(Math.PI * 2, d)); const full = Math.abs(d) >= Math.PI * 2 - 1e-3; curve((t) => [cx + Math.cos(a0 + d * t) * r, cy + Math.sin(a0 + d * t) * r], Math.max(8, Math.ceil((Math.abs(d) * r) / 5))); if (full && cur) { cur.closed = true; cur = null; } },
        ellipse(cx, cy, rx, ry, rot, a0, a1, ccw) { let d = a1 - a0; if (ccw) { if (d > 0) d -= Math.PI * 2; } else if (d < 0) d += Math.PI * 2; const c = Math.cos(rot), s = Math.sin(rot); curve((t) => { const u = a0 + d * t, px = Math.cos(u) * rx, py = Math.sin(u) * ry; return [cx + px * c - py * s, cy + px * s + py * c]; }, Math.max(10, Math.ceil((Math.abs(d) * Math.max(rx, ry)) / 5))); },
        quadraticCurveTo(qx, qy, x, y) { const p = cur ? cur.pts[cur.pts.length - 1] : [qx, qy]; curve((t) => [(1 - t) * (1 - t) * p[0] + 2 * (1 - t) * t * qx + t * t * x, (1 - t) * (1 - t) * p[1] + 2 * (1 - t) * t * qy + t * t * y], 12); },
        arcTo(x1, y1) { add(x1, y1); }, /* (a hand does not round a box's corner the way a machine does) */
        stroke() {
          const lw = real.lineWidth, al = real.globalAlpha;
          for (let k = 0; k < PASSES; k++) { const ph = [rnd() * 6.28, rnd() * 6.28, rnd() * 6.28, rnd() * 6.28]; real.lineWidth = k ? lw * 0.7 : lw; real.globalAlpha = al * (k ? 0.7 : 1); subs.forEach((sp) => trace(sp.pts, sp.closed, AMP * (k ? 1.7 : 1), ph, 3 + rnd() * 3)); }
          real.lineWidth = lw; real.globalAlpha = al;
        },
        fill() { // a small part pressed solid; a larger one hatched, the way the sea is shaded
          let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; subs.forEach((sp) => sp.pts.forEach((p) => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }));
          if (x1 - x0 < 18 && y1 - y0 < 18) { const fs = real.fillStyle; real.fillStyle = real.strokeStyle; exact(); real.fill(); real.fillStyle = fs; return; }
          real.save(); exact(); real.clip(); const lw = real.lineWidth; real.lineWidth = lw * 0.5;
          for (let t = x0 - (y1 - y0); t < x1 + 6; t += 7) { real.beginPath(); real.moveTo(t + rnd() * 1.5, y1 + 2); real.lineTo(t + (y1 - y0) + 4 + rnd() * 1.5, y0 - 2); real.stroke(); }
          real.lineWidth = lw; real.restore();
        },
      };
      return new Proxy({}, { get: (t, k) => (k in own ? own[k] : typeof real[k] === 'function' ? real[k].bind(real) : real[k]), set: (t, k, v) => { real[k] = v; return true; } });
    };
    const INK = '#2a2a35';
    VRE.notebook = {
      ruled(x, B) { // pale blue rules, a red margin
        x.save(); B.rr(B.a, B.b, B.w, B.h, B.r); x.clip();
        x.strokeStyle = 'rgba(110,145,185,0.42)'; x.lineWidth = 2; for (let y = B.b + 44; y < B.b + B.h - 6; y += 30) { x.beginPath(); x.moveTo(B.a, y); x.lineTo(B.a + B.w, y); x.stroke(); }
        x.strokeStyle = 'rgba(214,92,86,0.62)'; x.lineWidth = 2.5; x.beginPath(); x.moveTo(B.a + 66, B.b); x.lineTo(B.a + 66, B.b + B.h); x.stroke();
        x.restore();
      },
      holes(x, B) { // punched through the page, so the room shows; a faint edge round each
        [0.2, 0.5, 0.8].forEach((f) => { const cx = B.a + 30, cy = B.b + B.h * f;
          x.save(); x.globalCompositeOperation = 'destination-out'; x.beginPath(); x.arc(cx, cy, 10, 0, Math.PI * 2); x.fill(); x.restore();
          x.beginPath(); x.arc(cx, cy, 11, 0, Math.PI * 2); x.strokeStyle = 'rgba(120,110,95,0.45)'; x.lineWidth = 2; x.stroke(); });
      },
      badge(x, app, cx, cy, S, B) {
        const rnd = seeded(app.name), key = VRE.icons ? VRE.icons.keyOf(app) : '', ink = VRE.tone(app.color, 0.55, 0.30);
        // a little hatched shade under the sign, as under the boat
        x.save(); x.strokeStyle = 'rgba(42,42,53,0.42)'; x.lineWidth = 3; x.lineCap = 'round';
        let sx = cx - S * 0.38; /* (strokes of uneven length, slant and gap, a few long, as the sea is shaded) */
        while (sx < cx + S * 0.34) { const len = S * (0.05 + rnd() * rnd() * 0.16), ang = -0.55 - rnd() * 0.45, sy = cy + S * 0.47 + (rnd() - 0.5) * S * 0.06; x.beginPath(); x.moveTo(sx, sy); x.quadraticCurveTo(sx + Math.cos(ang) * len * 0.5 + rnd() * 2, sy + Math.sin(ang) * len * 0.5, sx + Math.cos(ang) * len, sy + Math.sin(ang) * len); x.stroke(); sx += S * (0.035 + rnd() * 0.07); }
        x.restore();
        if (key) VRE.icons.draw(VRE.pen(x, rnd, { amp: 1.7 }), key, cx, cy, (S / 100) * 0.74, ink, B.glyphW || 7);
        else { x.save(); x.fillStyle = INK; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = Math.round(S * 0.5) + 'px system-ui, sans-serif'; x.fillText(app.icon, cx, cy); x.restore(); }
        if (x.canvas) { x.canvas.badge = key; x.canvas.notebook = true; }
        return key;
      },
    };
  }
  // ---------- ink world: a scene drawn the way the owner draws ----------
  // (2.71.0; the owner, of their notebook drawing: "can we also make a scene based off this".) You stand inside the
  // drawing: a ruled page all round you, a horizon drawn in pen, the sea below it shaded in loose hatching, outlined
  // clouds, gulls, a rock with an arch, a sun half set with its lines on the water, a sailing boat with its sail filled,
  // and, round behind you, a headland and the rocket from the facing page climbing on a trail of dots. Every line goes
  // through VRE.pen (29-notebook.js), so it is gone over twice, wobbles and runs on past its ends, as the owner's do.
  // How it is drawn: the band about the horizon (from 35 degrees below to 40 above) is one picture of ink only, 4096 by
  // 1024, drawn once, laid round you as on the inside of a drum so the horizon stays a straight level line; the paper
  // and its faint blue rules, everywhere, are worked out by a short shader. It never moves; nothing is done each
  // picture but to pass on the surroundings dial's fade.
  //   VRE.inkWorld.names ['notebook']   .label(name)   .make(name) -> a material for the inside of the sky's sphere
  //   VRE.inkWorld.update(mat, ms)      each picture while in view: takes the material's opacity, and moves the boat and gulls
  //   VRE.inkWorld.attach(sky, on)      the home calls this when a scene is chosen: the boat and gulls are shown with it
  // (2.72.0; the owner: "can the gulls and boat move in the scene".) The boat and the gulls are no longer in the still
  // picture: each is a small pen drawing of its own, standing just inside the sky. The boat rocks and bobs on the
  // water and drifts along the horizon, round you in about a quarter of an hour; the gulls glide in slow loops and
  // flap now and then (two drawings, wings up and wings out). Everything moves slowly, a degree or two a second at
  // most, and only while the scene is in view.
  {
    const W = 4096, H = 1024, H0 = -0.70, H1 = 0.84; /* (the band, as heights on a drum of radius 1: tan of 35 below and 40 above) */
    const M = 320; /* (drawn with a margin each side, then wrapped, so a stroke crossing the join behind you carries on unbroken) */
    const yOf = (h) => H * (1 - (h - H0) / (H1 - H0)), xOf = (deg) => M + W * (0.5 + deg / 360); /* (straight ahead is the middle; positive to the right) */
    const draw = () => {
      const c = document.createElement('canvas'); c.width = W + 2 * M; c.height = H;
      const x = c.getContext('2d'), INK = 'rgba(38,38,48,0.92)', rnd = (() => { let s = 7; return () => ((s = (s * 16807) % 2147483647) / 2147483647); })();
      const pen = (amp, passes) => VRE.pen(x, rnd, { amp: amp || 2.5, passes: passes || 2 });
      x.lineCap = 'round'; x.lineJoin = 'round';
      const line = (pts, w, col, amp, closed) => { const p = pen(amp); p.strokeStyle = col || INK; p.lineWidth = w || 4; p.beginPath(); pts.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); if (closed) p.closePath(); p.stroke(); };
      const hz = yOf(0);
      // the horizon, all the way round, in pieces as a hand draws a long line
      for (let a = -180; a < 180;) { const len = 25 + rnd() * 40, b = Math.min(180, a + len); line([[xOf(a) - 6, hz + (rnd() - 0.5) * 3], [xOf(b) + 6, hz + (rnd() - 0.5) * 3]], 4); a = b; }
      // the sea: loose strokes, nearer ones longer and steeper; short wavy ripples between
      for (let row = 0; row < 18; row++) { /* (sparse, as the owner's sea is: strokes in loose groups with paper between) */
        const h = -0.03 - row * row * 0.0016 - row * 0.012, y = yOf(h); if (y > H - 40) break;
        const n = 16 + row * 2;
        for (let i = 0; i < n; i++) { if (rnd() < 0.4) continue; const xx = M + rnd() * W, len = 16 + Math.min(row, 10) * 3 + rnd() * 30, slope = 0.3 + rnd() * 0.35; const p = pen(1.6, 1); p.strokeStyle = 'rgba(38,38,48,' + (0.35 + rnd() * 0.3) + ')'; p.lineWidth = 2.5 + Math.min(row, 10) * 0.06; p.beginPath(); p.moveTo(xx, y + len * slope * 0.5); p.lineTo(xx + len, y - len * slope * 0.5); p.stroke(); }
        if (row % 3 === 1) for (let i = 0; i < 8; i++) { const xx = M + rnd() * W, wv = 30 + rnd() * 50; line([[xx, y], [xx + wv * 0.33, y - 4], [xx + wv * 0.66, y + 2], [xx + wv, y - 2]], 2.5, 'rgba(38,38,48,0.45)', 1.2); }
      }
      // a cloud: a lumpy outline, closed with an overlap, as the owner's are
      const cloud = (deg, h, wDeg, hgt) => { const cx = xOf(deg), cy = yOf(h), w = (W / 360) * wDeg, pts = []; for (let i = 0; i <= 28; i++) { const t = (i / 28) * Math.PI * 2, bump = 1 + 0.12 * Math.sin(t * 5 + deg) + 0.06 * Math.sin(t * 9); pts.push([cx + Math.cos(t) * w * 0.5 * bump, cy + Math.sin(t) * hgt * 0.5 * bump * (Math.sin(t) > 0 ? 0.7 : 1)]); } line(pts, 4, INK, 3, true); };
      [[-70, 0.5, 26, 150], [-20, 0.62, 30, 170], [28, 0.5, 22, 130], [95, 0.56, 28, 160], [150, 0.46, 24, 130], [-130, 0.6, 30, 150], [-160, 0.42, 18, 110]].forEach((k) => cloud(k[0], k[1], k[2], k[3]));
      // the sun, half set, and its lines on the water
      { const sx = xOf(22), r = 62; const pts = []; for (let i = 0; i <= 18; i++) { const t = Math.PI + (i / 18) * Math.PI; pts.push([sx + Math.cos(t) * r, hz + Math.sin(t) * r]); } line(pts, 4);
        for (let i = 0; i < 5; i++) { const y = hz + 10 + i * 12, w = 70 - i * 11; line([[sx - w, y], [sx + w, y]], 3, 'rgba(38,38,48,0.7)', 1.2); } }
      // a rock with an arch through it, on the horizon to the left
      { const rx = xOf(-48), s = 90; line([[rx - s, hz], [rx - s * 0.9, hz - s * 0.55], [rx - s * 0.5, hz - s * 0.95], [rx + s * 0.1, hz - s], [rx + s * 0.55, hz - s * 0.7], [rx + s * 0.75, hz]], 4);
        line([[rx - s * 0.35, hz], [rx - s * 0.25, hz - s * 0.4], [rx + s * 0.1, hz - s * 0.45], [rx + s * 0.3, hz]], 3.5);
        const p = pen(1.4, 1); p.strokeStyle = 'rgba(38,38,48,0.6)'; p.lineWidth = 2.5; for (let i = 0; i < 9; i++) { const xx = rx - s * 0.85 + i * s * 0.19; p.beginPath(); p.moveTo(xx, hz - 4); p.lineTo(xx + s * 0.2, hz - s * (0.3 + rnd() * 0.35)); p.stroke(); } }
      // behind you: a headland sloping into the sea, hatched
      { const x0 = xOf(140), x1 = xOf(215); line([[x0, hz], [x0 + 120, hz - 70], [x0 + 300, hz - 110], [x1 - 260, hz - 120], [x1 - 80, hz - 60], [x1, hz]], 4);
        const p = pen(1.4, 1); p.strokeStyle = 'rgba(38,38,48,0.55)'; p.lineWidth = 2.5; for (let xx = x0 + 40; xx < x1 - 40; xx += 26 + rnd() * 18) { p.beginPath(); p.moveTo(xx, hz - 6); p.lineTo(xx + 34, hz - 50 - rnd() * 40); p.stroke(); } }
      // and, high behind you, the rocket from the facing page, climbing on its dots
      { const ry = yOf(0.27); [xOf(-176)].forEach((X) => {
          line([[X - 14, ry + 70], [X - 14, ry - 40], [X, ry - 80], [X + 14, ry - 40], [X + 14, ry + 70]], 4, 'rgba(110,60,40,0.9)', 1.5, true); line([[X - 14, ry + 10], [X + 14, ry + 10]], 3, 'rgba(110,60,40,0.9)');
          [[-10, 96], [0, 104], [10, 96]].forEach((k) => line([[X + k[0] * 0.5, ry + 74], [X + k[0], ry + k[1]]], 2.5, 'rgba(110,60,40,0.8)', 1));
          for (let i = 0; i < 40; i++) { const a = rnd() * Math.PI * 2, d = 40 + rnd() * 140; x.fillStyle = 'rgba(38,38,48,0.7)'; x.beginPath(); x.arc(X + Math.cos(a) * d * 0.6, ry + 60 + Math.abs(Math.sin(a)) * d, 2.5 + rnd() * 2, 0, Math.PI * 2); x.fill(); } }); }
      const o = document.createElement('canvas'); o.width = W; o.height = H; const ox = o.getContext('2d');
      ox.drawImage(c, M, 0, W, H, 0, 0, W, H); ox.drawImage(c, 0, 0, M, H, W - M, 0, M, H); ox.drawImage(c, W + M, 0, M, H, 0, 0, M, H); /* (what ran past either end is laid in at the other) */
      const t = new THREE.CanvasTexture(o); t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; t.wrapS = THREE.RepeatWrapping; /* (no smaller copies: they would show a seam where the picture meets itself behind you) */
      return t;
    };
    const VERT = 'varying vec3 vDir; void main() { vDir = (modelMatrix * vec4(position, 0.0)).xyz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
    const FRAG = [
      'precision mediump float;',
      'uniform sampler2D uInk; uniform float uOpacity;',
      'varying vec3 vDir;',
      'void main() {',
      '  vec3 d = normalize(vDir);',
      '  float h = d.y / max(length(d.xz), 0.05);',
      '  float u = atan(d.x, -d.z) / 6.2831853 + 0.5;',
      '  vec3 col = vec3(0.955, 0.94, 0.90);',
      '  float g = abs(fract(h / 0.065 + 0.5) - 0.5) * 0.065;',
      '  float rule = smoothstep(0.0035, 0.0012, g) * 0.32 * smoothstep(2.2, 0.5, abs(h));',
      '  col = mix(col, vec3(0.50, 0.64, 0.80), rule);',
      '  float v = (h - (' + H0.toFixed(2) + ')) / (' + (H1 - H0).toFixed(2) + ');',
      '  if (v > 0.0 && v < 1.0) { vec4 ink = texture2D(uInk, vec2(u, v)); col = mix(col, ink.rgb, ink.a * smoothstep(0.0, 0.16, v)); }',
      '  col *= 0.90 + 0.10 * smoothstep(3.0, 0.3, abs(h));',
      '  gl_FragColor = vec4(col, uOpacity);',
      '}'].join('\n');
    // the boat and the gulls, each drawn once in pen on a picture of its own
    const PAPER = 'rgb(244,240,230)', INK2 = 'rgba(38,38,48,0.92)', PX = W / 360; /* (pixels of the band to a degree across: the same scale here) */
    const sketch = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.lineCap = 'round'; x.lineJoin = 'round'; fn(x, VRE.pen(x, 'ink world ' + w + h, { amp: 2.2 })); const t = new THREE.CanvasTexture(c); t.minFilter = THREE.LinearFilter; t.generateMipmaps = false; return t; };
    const boatTex = () => sketch(512, 512, (x, p) => {
      const bx = 256, by = 420, L = 330, D = 54, mx = bx - L * 0.05, top = by - 360;
      const hull = [[bx - L * 0.5, by], [bx + L * 0.5, by], [bx + L * 0.42, by + D * 0.8], [bx + L * 0.3, by + D], [bx - L * 0.3, by + D], [bx - L * 0.45, by + D * 0.6]];
      x.fillStyle = PAPER; x.beginPath(); hull.forEach((q, i) => (i ? x.lineTo(q[0], q[1]) : x.moveTo(q[0], q[1]))); x.closePath(); x.fill(); /* (paper inside, so the sea's strokes do not show through) */
      x.beginPath(); x.moveTo(mx + 4, top); x.quadraticCurveTo(mx + L * 0.2, top + 120, mx + L * 0.48, by - 18); x.lineTo(mx + 4, by - 18); x.closePath(); x.fill();
      p.strokeStyle = INK2; p.lineWidth = 5; p.beginPath(); hull.forEach((q, i) => (i ? p.lineTo(q[0], q[1]) : p.moveTo(q[0], q[1]))); p.closePath(); p.stroke();
      p.lineWidth = 3; p.beginPath(); p.moveTo(bx - L * 0.47, by + 10); p.lineTo(bx + L * 0.47, by + 10); p.stroke();
      p.lineWidth = 5; p.beginPath(); p.moveTo(mx, by + 2); p.lineTo(mx, top); p.stroke();
      p.lineWidth = 4.5; p.beginPath(); p.moveTo(mx + 4, top); p.lineTo(mx + 4, by - 18); p.lineTo(mx + L * 0.48, by - 18); p.stroke();
      p.beginPath(); p.moveTo(mx + 4, top); p.quadraticCurveTo(mx + L * 0.2, top + 120, mx + L * 0.48, by - 18); p.stroke();
      p.strokeStyle = 'rgba(38,38,48,0.6)'; p.lineWidth = 3; [[-0.55, 0.3], [0.5, 0.3], [-0.6, 0.7], [0.58, 0.8]].forEach((k) => { p.beginPath(); p.moveTo(bx + L * k[0], by + D * k[1]); p.lineTo(bx + L * (k[0] + 0.15 * Math.sign(k[0])), by + D * k[1] + 6); p.stroke(); });
    });
    const gullTex = (up) => sketch(128, 64, (x, p) => { const s = 46, gx = 64, gy = 40; p.strokeStyle = INK2; p.lineWidth = 4; const lift = up ? 0.55 : 0.18, tip = up ? 0.2 : 0.05;
      p.beginPath(); p.moveTo(gx - s, gy - s * tip); p.quadraticCurveTo(gx - s * 0.5, gy - s * lift * 1.4, gx, gy); p.stroke();
      p.beginPath(); p.moveTo(gx, gy); p.quadraticCurveTo(gx + s * 0.5, gy - s * lift * 1.4, gx + s, gy - s * tip); p.stroke(); });
    // where things are: a direction from the head, by degrees across and up, at a set distance inside the sky
    const DIST = 50, up3 = new THREE.Vector3(0, 1, 0), ORIGIN = new THREE.Vector3(), M4 = new THREE.Matrix4();
    const place = (mesh, yawDeg, pitchDeg, rollDeg) => { const y = (yawDeg * Math.PI) / 180, pt = (pitchDeg * Math.PI) / 180; mesh.position.set(Math.sin(y) * Math.cos(pt) * DIST, Math.sin(pt) * DIST, -Math.cos(y) * Math.cos(pt) * DIST); mesh.quaternion.setFromRotationMatrix(M4.lookAt(ORIGIN, mesh.position, up3)); if (rollDeg) mesh.rotateZ((rollDeg * Math.PI) / 180); };
    const sizeOf = (deg) => 2 * DIST * Math.tan((deg * Math.PI) / 360);
    const GULLS = [[-8, 13, 1.2, 0.0], [6, 9, -0.9, 1.3], [-30, 5, 1.4, 2.1], [40, 14, -1.1, 3.0], [60, 9, 1.0, 4.2], [-95, 12, -1.3, 5.1], [120, 11, 1.1, 0.7], [-150, 13, -1.0, 2.6]]; /* (start across, height, drift in degrees a second (the sign is the way round), phase) */
    let actors = null;
    const makeActors = () => {
      const g = new THREE.Group(), mat = (t) => new THREE.MeshBasicMaterial({ map: t, transparent: true, depthTest: false, depthWrite: false });
      const bw = sizeOf(512 / PX), bgeo = new THREE.PlaneGeometry(bw, bw); bgeo.translate(0, (bw * (420 - 256)) / 512, 0); /* (the boat turns and bobs about its waterline) */
      const boat = new THREE.Mesh(bgeo, mat(boatTex())); boat.renderOrder = -9; boat.frustumCulled = false; g.add(boat);
      const frames = [gullTex(false), gullTex(true)], gw = sizeOf(128 / PX * 0.8), ggeo = new THREE.PlaneGeometry(gw, gw / 2);
      const gulls = GULLS.map((k) => { const m = new THREE.Mesh(ggeo, mat(frames[0])); m.renderOrder = -8; m.frustumCulled = false; g.add(m); return { m, k }; });
      return { g, boat, gulls, frames, mats: [boat.material].concat(gulls.map((q) => q.m.material)) };
    };
    const move = (A, ms) => {
      const t = ms / 1000;
      place(A.boat, 10 + ((t * 0.4) % 360), -6.8 + 0.12 * Math.sin(t * 1.1), 2.2 * Math.sin(t * 0.8)); /* (drifts a degree every two and a half seconds; rises and dips a tenth of a degree; rocks two degrees each way) */
      A.gulls.forEach((q) => { const k = q.k, ph = k[3]; place(q.m, k[0] + k[2] * t + 4 * Math.sin(t * 0.25 + ph), k[1] + 1.5 * Math.sin(t * 0.33 + ph), 6 * Math.sin(t * 0.25 + ph + 1.57));
        const flapping = Math.sin(t * 0.4 + ph * 2) > 0.2, f = flapping && Math.sin(t * 7 + ph) > 0 ? 1 : 0; if (q.m.material.map !== A.frames[f]) { q.m.material.map = A.frames[f]; q.m.material.needsUpdate = true; } });
    };
    let tex = null;
    VRE.inkWorld = {
      names: ['notebook'],
      label: (name) => (name === 'notebook' ? 'Notebook' : ''),
      make() {
        tex = tex || draw();
        const m = new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, uniforms: { uInk: { value: tex }, uOpacity: { value: 1 } } });
        m.userData.backdrop = 'notebook';
        return m;
      },
      update(m, ms) { m.uniforms.uOpacity.value = m.opacity; if (actors && actors.g.visible) { actors.mats.forEach((a) => { a.opacity = m.opacity; }); move(actors, ms || 0); } return 0; },
      attach(sky, on) { if (!on && !actors) return; actors = actors || makeActors(); if (actors.g.parent !== sky) { sky.add(actors.g); actors.g.scale.set(1 / sky.scale.x, 1 / sky.scale.y, 1 / sky.scale.z); } actors.g.visible = !!on; if (on) move(actors, performance.now()); }, /* (carried by the sky, so hidden whenever it is; the sky is mirrored to be seen from inside, and this undoes it) */
      get actors() { return actors; },
    };
  }
  // ---------- flow: air (or water) past a model, in one slice, worked out as you watch ----------
  // (2.74.0; the owner: "add in flow simulations", then "air or water past my 3D models", then "build live slice".)
  // A flat cut is taken through the model in the 3D viewer, and that cut is stood in a small wind tunnel: the wind
  // comes from one side, parts round the shape, and leaves a wake. Lines of smoke are let in at the mouth of the
  // tunnel and carried along, so the flow can be seen; behind them the sheet is tinted by speed (blue slow, pale at
  // the wind's own speed, orange fast). It is worked out on the phone while you watch, a little at every picture.
  //
  // WHAT IT IS, AND IS NOT. It is a true calculation of a flowing fluid (the lattice Boltzmann method, nine
  // directions on a grid of 128 by 64 squares), not an animation. But it is one flat slice, so nothing flows round
  // the ends of the part; the grid is coarse; and the wind is slow and syrupy next to real air past a real part (a
  // Reynolds number of a hundred or so, where a hand-sized part in a breeze is in the tens of thousands). It shows
  // where a shape lets the flow by and where it holds it up. It gives no figure for drag or lift, and none is shown.
  //
  //   const fl = VRE.flow(viewer);          the 3D viewer (VRE.viewer) whose model is to be stood in the wind
  //   fl.set(true | false)                  the tunnel on or off. Off costs nothing: nothing is made or worked out.
  //   fl.cut('front' | 'top' | 'side')      which way the model is cut (no name: the next); the wind is along the cut
  //   fl.slide(k)                           where the cut is, through the model: 0 one face, 1 the other (no k: the next of seven)
  //   fl.wind(k)                            0 low, 1 middle, 2 high (no k: the next)
  //   fl.update(now)                        each picture, while the viewer is on
  //   fl.on, fl.axis, fl.pos, fl.speed, fl.info()   what it is doing: squares that are solid, steps a picture, the time they take
  // The slice is made from the model's own triangles (every one that crosses the cut gives a line; the lines are
  // filled), so it is the real shape at that depth, whatever the model. The whole of it is on the processor, with
  // one small picture sent to the graphics chip each time: it needs nothing a phone may lack.
  VRE.flow = function (viewer, o) {
    o = o || {};
    const W = 128, H = 64, N = W * H, TAU = 0.56, WINDS = [0.05, 0.08, 0.11], SLIDES = 7, BUDGET = 4.5; /* (the grid; how syrupy the fluid is; the three wind speeds, in squares a step; how many places the cut can be; and how many thousandths of a second a picture may spend on it) */
    const CX = [0, 1, 0, -1, 0, 1, -1, -1, 1], CY = [0, 0, 1, 0, -1, 1, 1, -1, -1], WT = [4 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 9, 1 / 36, 1 / 36, 1 / 36, 1 / 36], OPP = [0, 3, 4, 1, 2, 7, 8, 5, 6];
    const F = { on: false, axis: 'front', pos: 3, speed: 1, steps: 0, ms: 0, resets: 0, solid: 0, tris: 0, made: 0, err: '' };
    let fa = null, fb = null, solid = null, ux = null, uy = null, dye = null, dye2 = null, pix = null, tex = null, sheet = null, stamp = '', nSteps = 2, phase = 0;
    const eqInto = (arr, o9, r, vx, vy) => { const sq = 1.5 * (vx * vx + vy * vy); for (let i = 0; i < 9; i++) { const cu = CX[i] * vx + CY[i] * vy; arr[o9 + i] = WT[i] * r * (1 + 3 * cu + 4.5 * cu * cu - sq); } };
    const still = () => { const U = WINDS[F.speed]; for (let k = 0; k < N; k++) { eqInto(fa, k * 9, 1, solid[k] ? 0 : U, 0); ux[k] = solid[k] ? 0 : U; uy[k] = 0; } dye.fill(0); };
    // ---- the cut through the model: every triangle that crosses it gives a line, and the lines are filled ----
    const A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3(), M = new THREE.Matrix4(), INV = new THREE.Matrix4(), box = new THREE.Box3();
    const AX = { front: [0, 1, 2], top: [0, 2, 1], side: [2, 1, 0] }; /* (which of the model's measures run along the wind, across it, and through the cut) */
    const slice = () => {
      const inner = viewer.inner, ax = AX[F.axis], iu = ax[0], iv = ax[1], iw = ax[2];
      inner.updateMatrixWorld(true); INV.copy(inner.matrixWorld).invert();
      // the model's measures in its own units, from its triangles as they now stand (pulled apart or not; one part or all)
      const meshes = []; box.makeEmpty();
      (viewer.model ? viewer.model.parts.map((p) => viewer.groups[p.id]) : []).forEach((grp) => grp && grp.traverse((m) => { if (!m.isMesh || !m.geometry || !m.geometry.attributes.position || m === sheet) return; /* (2.78.0: the model's own parts only; the measures and the moving dots drawn on it are not part of its shape) */ let p = m, seen = true; while (p && p !== inner) { if (!p.visible) seen = false; p = p.parent; } if (!seen) return; M.multiplyMatrices(INV, m.matrixWorld); const g = m.geometry; if (!g.boundingBox) g.computeBoundingBox(); const b = g.boundingBox.clone().applyMatrix4(M); box.union(b); meshes.push([m, M.clone()]); }));
      if (!meshes.length || box.isEmpty()) return false;
      const lo = box.min.toArray(), hi = box.max.toArray(), eu = hi[iu] - lo[iu], ev = hi[iv] - lo[iv], ew = hi[iw] - lo[iw];
      const cell = Math.max((eu * 2.6) / W, (ev * 1.7) / H, 1e-9), w0 = lo[iw] + ew * (0.04 + 0.92 * (F.pos / (SLIDES - 1))); /* (the tunnel is two and a half times as long as the model and not quite twice as high; the cut never lies exactly on a face) */
      const u0 = (lo[iu] + hi[iu]) / 2 - W * cell * 0.3, v0 = (lo[iv] + hi[iv]) / 2 - H * cell * 0.5; /* (the model stands three tenths of the way down the tunnel) */
      // lines: for each triangle crossing the cut, the two points where its edges cross it, and which way up the tunnel the line runs
      const segs = []; let tris = 0;
      const P = [A, B, C], d = [0, 0, 0], q = [0, 0, 0, 0];
      for (const [m, mat] of meshes) { const pos = m.geometry.attributes.position, idx = m.geometry.index, n = idx ? idx.count : pos.count; tris += n / 3; if (tris > 400000) { F.err = 'too fine a model for a live slice'; return false; }
        for (let t = 0; t < n; t += 3) { for (let k = 0; k < 3; k++) { P[k].fromBufferAttribute(pos, idx ? idx.getX(t + k) : t + k).applyMatrix4(mat); d[k] = P[k].getComponent(iw) - w0; }
          if ((d[0] > 0) === (d[1] > 0) && (d[1] > 0) === (d[2] > 0)) continue; let c = 0;
          for (let k = 0; k < 3 && c < 4; k++) { const a = P[k], b = P[(k + 1) % 3], da = d[k], db = d[(k + 1) % 3]; if ((da > 0) === (db > 0)) continue; const s = da / (da - db); q[c++] = (a.getComponent(iu) + (b.getComponent(iu) - a.getComponent(iu)) * s - u0) / cell; q[c++] = (a.getComponent(iv) + (b.getComponent(iv) - a.getComponent(iv)) * s - v0) / cell; }
          if (c === 4) segs.push(q[0], q[1], q[2], q[3]); } }
      // fill: along each row of squares, between one crossing and the next (first in, then out, and so on)
      solid.fill(0); const xs = []; let count = 0;
      for (let y = 1; y < H - 1; y++) { const yc = y + 0.5; xs.length = 0;
        for (let s = 0; s < segs.length; s += 4) { const y1 = segs[s + 1], y2 = segs[s + 3]; if ((y1 > yc) === (y2 > yc)) continue; xs.push(segs[s] + ((yc - y1) / (y2 - y1)) * (segs[s + 2] - segs[s])); }
        if (xs.length < 2) continue; xs.sort((p, r) => p - r);
        for (let k = 0; k + 1 < xs.length; k += 2) { const x1 = Math.max(2, Math.ceil(xs[k] - 0.5)), x2 = Math.min(W - 3, Math.floor(xs[k + 1] - 0.5)); for (let x = x1; x <= x2; x++) { solid[y * W + x] = 1; count++; } } }
      F.solid = count; F.tris = Math.round(tris); F.err = count ? '' : 'the cut misses the model here';
      // the sheet: where the tunnel is, in the model's own measures
      const e = M.elements; e.fill(0); const col = (c0, i, len) => { e[c0 * 4 + i] = len; };
      col(0, iu, W * cell); col(1, iv, H * cell); col(2, iw, 1); e[12 + iu] = u0 + (W * cell) / 2; e[12 + iv] = v0 + (H * cell) / 2; e[12 + iw] = w0; e[15] = 1;
      sheet.matrix.copy(M); sheet.matrixAutoUpdate = false; sheet.matrixWorldNeedsUpdate = true; F.made++;
      F.at = +(w0).toFixed(2); F.cell = cell;
      return true;
    };
    // ---- one step of the fluid: each square's share going each way relaxes towards balance, then moves on one square ----
    const step = () => {
      const U = WINDS[F.speed], om = 1 / TAU;
      for (let y = 0; y < H; y++) { const edge = y === 0 || y === H - 1; for (let x = 0; x < W; x++) { const k = y * W + x, o9 = k * 9;
        if (solid[k]) continue;
        const f0 = fa[o9], f1 = fa[o9 + 1], f2 = fa[o9 + 2], f3 = fa[o9 + 3], f4 = fa[o9 + 4], f5 = fa[o9 + 5], f6 = fa[o9 + 6], f7 = fa[o9 + 7], f8 = fa[o9 + 8];
        let r = f0 + f1 + f2 + f3 + f4 + f5 + f6 + f7 + f8, vx = (f1 - f3 + f5 - f6 - f7 + f8) / r, vy = (f2 - f4 + f5 + f6 - f7 - f8) / r;
        if (x === 0 || edge) { r = 1; vx = U; vy = 0; } /* (the mouth of the tunnel, and its top and bottom: the wind as it comes) */
        ux[k] = vx; uy[k] = vy;
        const sq = 1.5 * (vx * vx + vy * vy);
        for (let i = 0; i < 9; i++) { const cu = CX[i] * vx + CY[i] * vy, eq = WT[i] * r * (1 + 3 * cu + 4.5 * cu * cu - sq), was = x === 0 || edge ? eq : fa[o9 + i], post = was + om * (eq - was);
          const nx = x + CX[i], ny = y + CY[i]; if (nx < 0 || nx >= W || ny < 0 || ny >= H) continue; const nk = ny * W + nx; if (solid[nk]) fb[o9 + OPP[i]] = post; else fb[nk * 9 + i] = post; } } }
      for (let y = 0; y < H; y++) { const o9 = (y * W + W - 1) * 9, p9 = (y * W + W - 2) * 9; for (let i = 0; i < 9; i++) fb[o9 + i] = fb[p9 + i]; } /* (out at the far end as it came) */
      const t = fa; fa = fb; fb = t;
    };
    // ---- the smoke: carried along by the flow, let in at the mouth in lines ----
    const smoke = (n) => {
      for (let y = 1; y < H - 1; y++) for (let x = 1; x < W; x++) { const k = y * W + x; if (solid[k]) { dye2[k] = 0; continue; }
        const sx = Math.max(0, Math.min(W - 1.001, x - ux[k] * n)), sy = Math.max(0, Math.min(H - 1.001, y - uy[k] * n)), x0 = sx | 0, y0 = sy | 0, fx = sx - x0, fy = sy - y0, a = y0 * W + x0;
        dye2[k] = (dye[a] * (1 - fx) + dye[a + 1] * fx) * (1 - fy) + (dye[a + W] * (1 - fx) + dye[a + W + 1] * fx) * fy; }
      for (let y = 0; y < H; y++) { dye2[y * W] = ((y + 2) % 6) < 2 ? 1 : 0; dye2[y * W + W - 1] = dye2[y * W + W - 2]; } /* (a line of smoke every sixth square up the mouth, two squares thick) */
      const t = dye; dye = dye2; dye2 = t;
    };
    const paint = () => { const U = WINDS[F.speed];
      for (let k = 0; k < N; k++) { const p = k * 4; if (solid[k]) { pix[p + 3] = 0; continue; }
        const s = Math.hypot(ux[k], uy[k]) / U, d = Math.min(1, dye[k]); let r, g, b;
        if (s < 1) { const t = s; r = 40 + 150 * t; g = 90 + 130 * t; b = 200 + 40 * t; } else { const t = Math.min(1, (s - 1) / 0.6); r = 190 + 65 * t; g = 220 - 80 * t; b = 240 - 190 * t; } /* (blue slow, pale at the wind's own speed, orange fast) */
        pix[p] = r + (255 - r) * d; pix[p + 1] = g + (255 - g) * d; pix[p + 2] = b + (255 - b) * d; pix[p + 3] = 95 + 125 * d; }
      tex.needsUpdate = true; };
    const make = () => { fa = new Float32Array(N * 9); fb = new Float32Array(N * 9); solid = new Uint8Array(N); ux = new Float32Array(N); uy = new Float32Array(N); dye = new Float32Array(N); dye2 = new Float32Array(N); pix = new Uint8Array(N * 4);
      tex = new THREE.DataTexture(pix, W, H, THREE.RGBAFormat); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
      sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide, depthWrite: false })); sheet.renderOrder = 5; sheet.frustumCulled = false; };
    const key = () => F.axis + '|' + F.pos + '|' + (viewer.name || '') + '|' + viewer.sel + '|' + (viewer.t || 0).toFixed(2) + '|' + (viewer.inner ? viewer.inner.scale.x.toFixed(6) : '');
    const SMALL = 0.6; /* (the model and its tunnel are shown at six tenths of the model's usual size while the wind is on, or the tunnel would fill the view) */
    const fresh = () => { if (!viewer.on || !viewer.inner) return false; if (sheet.parent !== viewer.inner) viewer.inner.add(sheet); if (viewer.root) viewer.root.scale.setScalar(SMALL); const ok = slice(); sheet.visible = ok; still(); stamp = key(); return ok; };
    F.set = (on) => { on = !!on; if (on === F.on) return F.on; if (on && (!viewer.on || !viewer.inner)) return false; F.on = on;
      if (on) { if (!sheet) make(); F.err = ''; fresh(); }
      else { if (viewer.root) viewer.root.scale.setScalar(1); if (sheet && sheet.parent) sheet.parent.remove(sheet); if (tex) tex.dispose(); if (sheet) { sheet.geometry.dispose(); sheet.material.dispose(); } fa = fb = solid = ux = uy = dye = dye2 = pix = tex = sheet = null; stamp = ''; }
      return F.on; };
    F.cut = (name) => { const names = ['front', 'top', 'side']; F.axis = AX[name] ? name : names[(names.indexOf(F.axis) + 1) % 3]; if (F.on) fresh(); return F.axis; };
    F.slide = (k) => { F.pos = k == null ? (F.pos + 1) % SLIDES : Math.max(0, Math.min(SLIDES - 1, Math.round(k * (SLIDES - 1)))); if (F.on) fresh(); return F.pos; };
    F.wind = (k) => { F.speed = k == null ? (F.speed + 1) % WINDS.length : Math.max(0, Math.min(WINDS.length - 1, k | 0)); if (F.on) still(); return F.speed; };
    F.update = (now) => {
      if (!F.on) return;
      if (!viewer.on || !viewer.inner) { F.set(false); return; } /* (the model was put away, or changed for another: the tunnel goes with it) */
      if (key() !== stamp || sheet.parent !== viewer.inner) { fresh(); return; } /* (another model, another part, pulled apart or put back: the cut is made again) */
      if (!sheet.visible) return;
      const t0 = performance.now(); for (let s = 0; s < nSteps; s++) step(); const took = performance.now() - t0;
      F.ms += (took - F.ms) * 0.1; F.steps = nSteps; nSteps = Math.max(1, Math.min(4, took > BUDGET ? nSteps - 1 : took < BUDGET * 0.5 ? nSteps + 1 : nSteps)); /* (as many steps as the picture can spare, one to four) */
      smoke(F.steps);
      if (!(ux[(H >> 1) * W + (W >> 1)] === ux[(H >> 1) * W + (W >> 1)]) || !isFinite(fa[((H >> 1) * W + W - 3) * 9])) { F.resets++; still(); } /* (the sums have run away, as they can at the highest wind round a sharp shape: begun again rather than shown as nonsense) */
      if ((phase = 1 - phase) === 0 || F.steps < 2) paint(); /* (the sheet is painted every other picture when the fluid is keeping up) */
    };
    F.info = () => ({ on: F.on, axis: F.axis, pos: F.pos, speed: F.speed, solid: F.solid, tris: F.tris, steps: F.steps, ms: +F.ms.toFixed(2), resets: F.resets, made: F.made, err: F.err, grid: W + 'x' + H });
    F.peek = () => ({ ux, uy, dye, solid, W, H, sheet, wind: WINDS[F.speed] }); /* (for checks) */
    return F;
  };
  // ---------- try-out: going through what is new, one thing at a time ----------
  // (2.75.0.) New things are shipped to be tried on the phone, and by 1 Dec 2026 over forty were waiting, none of
  // them judged: each new one was being built on others nobody had looked at. This keeps the list where the owner
  // is, in the viewer. One thing is shown at a time: what it is, how to turn it on, what to look for. The owner goes
  // and tries it, comes back, and answers Good, Needs work or Remove; the next unanswered thing comes up. The
  // answers are kept on the phone and go out as one line of the report, which is read back into the project's
  // memory (`node .claude/skills/project-state/state.cjs answers "<that line>"`).
  // The list is tryout.json, written from STATE.md by the same tool, so the two cannot drift apart.
  //   const t = VRE.tryout();            t.load(list) with [{ id, thing, how, look }]; answers for things no longer listed are dropped
  //   t.now()        the thing in front: { id, thing, how, look, n, of, said } (said: 'keep' | 'tune' | 'remove' | '')
  //   t.say(v)       answer for the thing in front, and on to the next unanswered one
  //   t.step(by)     to the next or the one before, answered or not
  //   t.left, t.done, t.line()           how many are left, how many answered, and the report's line
  // It only keeps the list and the answers: it switches nothing on, for the things are too various.
  VRE.tryout = function (o) {
    o = o || {};
    const KEY = o.key || 'vrTryout', ok = { keep: 1, tune: 1, remove: 1 };
    const T = { list: [], i: 0, said: {}, answered: 0 };
    const keep = () => { try { store.set(KEY, { said: T.said, at: T.list[T.i] ? T.list[T.i].id : '' }); } catch (e) {} };
    const count = () => { T.done = T.list.filter((x) => ok[T.said[x.id]]).length; T.left = T.list.length - T.done; };
    T.load = (list) => {
      T.list = (Array.isArray(list) ? list : []).filter((x) => x && typeof x.id === 'string' && x.id && typeof x.thing === 'string').map((x) => ({ id: x.id, thing: x.thing, how: String(x.how || ''), look: String(x.look || '') }));
      let was = null; try { was = store.get(KEY, null); } catch (e) {}
      T.said = {}; if (was && was.said && typeof was.said === 'object') T.list.forEach((x) => { if (ok[was.said[x.id]]) T.said[x.id] = was.said[x.id]; }); /* (an answer for a thing that is no longer waiting has been taken into the project's memory, and is let go) */
      const at = was && was.at ? T.list.findIndex((x) => x.id === was.at) : -1, first = T.list.findIndex((x) => !T.said[x.id]);
      T.i = at >= 0 ? at : first >= 0 ? first : 0; count(); return T.list.length;
    };
    T.now = () => { const x = T.list[T.i]; return x ? { id: x.id, thing: x.thing, how: x.how, look: x.look, n: T.i + 1, of: T.list.length, said: T.said[x.id] || '' } : null; };
    T.step = (by) => { const n = T.list.length; if (!n) return null; T.i = (((T.i + (by < 0 ? -1 : 1)) % n) + n) % n; keep(); return T.now(); };
    T.say = (v) => { const x = T.list[T.i]; if (!x || !ok[v]) return null; T.said[x.id] = v; T.answered++; count();
      for (let k = 1; k <= T.list.length; k++) { const j = (T.i + k) % T.list.length; if (!T.said[T.list[j].id]) { T.i = j; break; } } /* (on to the next one not yet answered; when all are, it stays) */
      keep(); return T.now(); };
    T.line = () => { count(); const by = { keep: [], tune: [], remove: [] }; T.list.forEach((x) => { const v = T.said[x.id]; if (by[v]) by[v].push(x.id); });
      return 'Try-out: answered ' + T.done + ' of ' + T.list.length + (T.done ? ' :: ' + ['keep', 'tune', 'remove'].filter((k) => by[k].length).map((k) => k + ': ' + by[k].join('; ')).join(' | ') : ''); };
    count();
    return T;
  };
  // ---------- site: a building's systems in the 3D viewer, a layer at a time, with the air shown moving ----------
  // (2.77.0; the owner: a companion for the trades, "lets focus on HVAC".) A house's heating and cooling is a model
  // like any other in the 3D viewer (the furnace, the coil, the ducts, the registers, the outdoor unit, each a part
  // that can be picked, measured and pulled apart), with two things a tradesperson needs that a printed part does not:
  //   layers    each part belongs to one (building, equipment, supply, return, refrigerant...). One layer can be
  //             shown by itself, the rest put away, so the supply ducts are not lost among the walls.
  //   the air   the model says where the air goes (from the furnace, along the trunk, out of each register; back
  //             through the return), and likewise the hot water of a boiler and the refrigerant of a split. Dots
  //             travel those paths, warm-coloured for supply and blue for return, red and blue for water, so the
  //             way the system works is seen at a glance. It is a picture of the route, drawn from the model's own
  //             description: nothing is calculated, and it says nothing of how much air or how fast.
  //   const st = VRE.site(viewer);     st.layers() -> the layers the model in the viewer has, in the order met
  //   st.layer(name | '' | undefined)  show one layer ('' all of them; no name: the next)   st.now -> the layer shown
  //   st.air(on)                       the moving air on or off (true only if the model describes any)
  //   st.docs(part)                    a line of words for a part's documents: "Installation (exact), Service (not found)"
  //   st.update(now)                   each picture while the viewer is on
  // A model with no layers and no air is left exactly as it was: this part does nothing to it.
  VRE.site = function (viewer) {
    const S = { now: '', airOn: false, dots: 0, model: null };
    const PER = 7, SPEED = 0.16; /* (dots on each path; and how much of a path a dot travels in a second) */
    const paint = { supply: new THREE.MeshBasicMaterial({ color: 0xffb057 }), return: new THREE.MeshBasicMaterial({ color: 0x6fb7ff }), hot: new THREE.MeshBasicMaterial({ color: 0xff5a4a }), cool: new THREE.MeshBasicMaterial({ color: 0x3f8fe0 }), refrigerant: new THREE.MeshBasicMaterial({ color: 0xe0a060 }) }; /* (warm air out, room air back; hot water out, cooler water back; refrigerant) */
    let group = null, paths = [], ball = null;
    const fresh = () => { if (S.model === viewer.model) return; S.model = viewer.model; S.now = ''; if (S.airOn) { S.airOn = false; clear(); } }; /* (another model: all its layers, and no air until asked) */
    const clear = () => { if (group) { if (group.parent) group.parent.remove(group); group = null; } paths = []; S.dots = 0; };
    S.layers = () => { const out = []; if (viewer.model) viewer.model.parts.forEach((p) => { if (p.layer && out.indexOf(p.layer) < 0) out.push(p.layer); }); return out; };
    S.layer = (name) => { fresh(); const L = S.layers(); if (!L.length) { S.now = ''; return ''; } S.now = name === undefined ? (S.now === '' ? L[0] : L[L.indexOf(S.now) + 1] || '') : L.indexOf(name) >= 0 ? name : ''; show(); return S.now; };
    const show = () => { if (!viewer.on || !viewer.model) return; viewer.model.parts.forEach((p, i) => { const g = viewer.groups[p.id]; if (g) g.visible = (!S.now || p.layer === S.now) && (!viewer.alone || i === viewer.sel); }); };
    S.air = (on) => { fresh(); on = on === undefined ? !S.airOn : !!on; if (!on || !viewer.on || !viewer.model || !viewer.model.air || !viewer.model.air.length) { S.airOn = false; clear(); return false; }
      clear(); group = new THREE.Group(); viewer.inner.add(group);
      const r = (viewer.span || 1) * 0.008; if (!ball) ball = new THREE.SphereGeometry(1, 8, 6);
      viewer.model.air.forEach((a) => { const pts = a.path.map((q) => new THREE.Vector3(q[0], q[1], q[2])), lens = []; let total = 0; for (let k = 1; k < pts.length; k++) { const d = pts[k].distanceTo(pts[k - 1]); lens.push(d); total += d; } if (!(total > 0)) return;
        const dots = []; for (let k = 0; k < PER; k++) { const m = new THREE.Mesh(ball, paint[a.kind] || paint.supply); m.scale.setScalar(r); m.renderOrder = 14; group.add(m); dots.push(m); S.dots++; }
        paths.push({ pts, lens, total, dots }); });
      S.airOn = paths.length > 0; if (!S.airOn) clear(); return S.airOn; };
    S.docs = (part) => (part && part.docs && part.docs.length ? part.docs.map((d) => d.title + (d.confidence ? ' (' + d.confidence.replace('-', ' ') + ')' : '')).join(', ') : '');
    S.update = (now) => {
      if (!viewer.on) { if (S.airOn || group) { S.airOn = false; clear(); } S.model = null; S.now = ''; return; }
      fresh(); if (S.now) show(); /* (the viewer shows every part again when one is picked: the layer is put back) */
      if (!S.airOn || !group) return;
      if (group.parent !== viewer.inner) { S.airOn = false; clear(); return; }
      const t = now / 1000;
      for (const p of paths) for (let k = 0; k < p.dots.length; k++) { let d = (((t * SPEED + k / p.dots.length) % 1) + 1) % 1 * p.total, i = 0; while (i < p.lens.length - 1 && d > p.lens[i]) { d -= p.lens[i]; i++; } p.dots[k].position.copy(p.pts[i]).lerp(p.pts[i + 1], Math.min(1, d / p.lens[i])); }
    };
    return S;
  };
  // ---------- dimensions on the model: its width, height and depth drawn on it, as on a drawing ----------
  // (2.78.0; the owner's sketch of the 3D viewer, a list at the left, the model in the middle, "current model
  // dimensions" along the bottom, and: "with the ability to put dimensions in the model".) Three dimension lines are
  // drawn on the model in the 3D viewer: across its front foot (width), up its front left edge (height), and along
  // its right foot (depth). Each has a tick at either end and its measure beside it, in the model's own units. They
  // are fixed to the model, so they turn with it; the figures turn to face you, so they can always be read. With a
  // part picked they are that part's measures; with none, the whole model's (while it is joined: pulled apart, the
  // whole is not one size, and no lines are drawn until a part is picked or it is joined again).
  //   const dm = VRE.dims(viewer, { camera });
  //   dm.set(true | false)      on or off (no word: the other)       dm.on
  //   dm.update()               each picture while the viewer is on: the figures face you, and the lines are drawn
  //                             again when the model, the part picked, or how far it is pulled apart has changed
  //   dm.now -> { what, size: [w, h, d], unit, words: ['185 mm', ...] }   what is being measured (for the strip of words, and checks)
  // The measures are taken from the model's own triangles as they stand (the box that just holds them), the same
  // way the viewer's own figures are. Nothing is made while it runs but when the thing measured changes.
  VRE.dims = function (viewer, o) {
    o = o || {};
    const D = { on: false, now: null, made: 0 };
    const LINE = 0.0035, TEXT_H = 0.05, TEXT_W = 0.2, GOLD = 0xffc45d; /* (a line's thickness, and a figure's height and width, in metres as seen: the letters are 2.3 degrees tall at the model's distance) */
    const lineMat = new THREE.MeshBasicMaterial({ color: GOLD, depthTest: false, transparent: true }), cube = new THREE.BoxGeometry(1, 1, 1);
    let group = null, labels = [], stamp = '';
    const M = new THREE.Matrix4(), INV = new THREE.Matrix4(), box = new THREE.Box3(), q = new THREE.Quaternion(), pq = new THREE.Quaternion();
    const fmt = (n) => (n >= 100 ? String(Math.round(n)) : String(Math.round(n * 10) / 10));
    const key = () => (viewer.name || '') + '|' + viewer.sel + '|' + (viewer.t || 0).toFixed(2) + '|' + (viewer.inner ? viewer.inner.scale.x.toFixed(7) : '') + '|' + (viewer.root ? viewer.root.scale.x : 1) + '|' + (viewer.model ? viewer.model.parts.map((p) => (viewer.groups[p.id] && viewer.groups[p.id].visible ? 1 : 0)).join('') : '');
    const clear = () => { if (group) { if (group.parent) group.parent.remove(group); labels.forEach((l) => { l.material.map.dispose(); l.material.dispose(); l.geometry.dispose(); }); } group = null; labels = []; };
    const bar = (a, b, thick) => { const m = new THREE.Mesh(cube, lineMat), d = b.clone().sub(a), len = d.length(); m.position.copy(a).add(b).multiplyScalar(0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), d.normalize()); m.scale.set(thick, thick, len); m.renderOrder = 40; return m; };
    const label = (words, at, h, w) => { const c = document.createElement('canvas'); c.width = 384; c.height = 96; const x = c.getContext('2d');
      x.fillStyle = 'rgba(10,14,20,0.78)'; const r = 22; x.beginPath(); x.moveTo(r, 2); x.arcTo(382, 2, 382, 94, r); x.arcTo(382, 94, 2, 94, r); x.arcTo(2, 94, 2, 2, r); x.arcTo(2, 2, 382, 2, r); x.closePath(); x.fill();
      x.fillStyle = '#ffc45d'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = (VRE.type ? VRE.type.font(600, 62) : '600 62px system-ui, sans-serif'); x.fillText(words, 192, 50, 360);
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthTest: false })); m.position.copy(at); m.renderOrder = 41; m.userData.words = words; return m; };
    const draw = () => {
      clear(); D.now = null; if (!viewer.on || !viewer.inner || !viewer.model) return false;
      stamp = key(); if (viewer.sel < 0 && (viewer.t || 0) > 0.02) return false; /* (pulled apart, the whole is not one size: a part can still be measured, and the whole when it is joined again) */
      const inner = viewer.inner, part = viewer.sel >= 0 ? viewer.model.parts[viewer.sel] : null, groups = part ? [viewer.groups[part.id]] : viewer.model.parts.map((p) => viewer.groups[p.id]);
      inner.updateMatrixWorld(true); INV.copy(inner.matrixWorld).invert(); box.makeEmpty();
      groups.forEach((g) => { if (!g || !g.visible) return; g.traverse((m) => { if (!m.isMesh || !m.geometry || !m.geometry.attributes.position) return; const geo = m.geometry; if (!geo.boundingBox) geo.computeBoundingBox(); M.multiplyMatrices(INV, m.matrixWorld); box.union(geo.boundingBox.clone().applyMatrix4(M)); }); });
      if (box.isEmpty()) return false;
      const lo = box.min, hi = box.max, size = [hi.x - lo.x, hi.y - lo.y, hi.z - lo.z], unit = viewer.unit || 'mm';
      const k = 1 / (viewer.scale * (viewer.root ? viewer.root.scale.x : 1)), off = 0.03 * k, tick = 0.012 * k, th = LINE * k; /* (k: how many of the model's units one metre as seen is, so lines and figures are the same size whatever the model's) */
      const V3 = (x, y, z) => new THREE.Vector3(x, y, z);
      group = new THREE.Group(); inner.add(group);
      const lines = [ /* [from, to, which way its ticks run, where its figure stands] */
        [V3(lo.x, lo.y, hi.z + off), V3(hi.x, lo.y, hi.z + off), V3(0, 0, 1), V3((lo.x + hi.x) / 2, lo.y - off * 0.9, hi.z + off * 2.2)],
        [V3(lo.x - off, lo.y, hi.z), V3(lo.x - off, hi.y, hi.z), V3(-1, 0, 0), V3(lo.x - off * 3.4, (lo.y + hi.y) / 2, hi.z)],
        [V3(hi.x + off, lo.y, lo.z), V3(hi.x + off, lo.y, hi.z), V3(1, 0, 0), V3(hi.x + off * 3.4, lo.y - off * 0.9, (lo.z + hi.z) / 2)] ];
      const words = size.map((s) => fmt(s) + ' ' + unit);
      lines.forEach((L, i) => { group.add(bar(L[0], L[1], th)); [L[0], L[1]].forEach((p) => group.add(bar(p.clone().addScaledVector(L[2], -tick), p.clone().addScaledVector(L[2], tick), th))); const lb = label(words[i], L[3], TEXT_H * k, TEXT_W * k); group.add(lb); labels.push(lb); });
      D.now = { what: part ? part.name : viewer.model.title, size: size.map((s) => Math.round(s * 10) / 10), unit, words }; D.made++;
      return true;
    };
    D.set = (on) => { on = on === undefined ? !D.on : !!on; D.on = on; if (on) draw(); else { clear(); D.now = null; stamp = ''; } return D.on; };
    D.update = () => {
      if (!D.on) return;
      if (!viewer.on || !viewer.inner) { clear(); D.now = null; stamp = ''; return; } /* (the model was put away: its lines go with it, and come back with the next) */
      if (key() !== stamp || (group && group.parent !== viewer.inner)) draw();
      if (!group || !o.camera) return;
      group.getWorldQuaternion(pq).invert(); o.camera.getWorldQuaternion(q); pq.multiply(q); for (let i = 0; i < labels.length; i++) labels[i].quaternion.copy(pq); /* (the figures face you, however the model is turned) */
    };
    D.peek = () => ({ group, labels }); /* (for checks) */
    return D;
  };
  // ---------- sim: a heating run worked out beforehand, shown in the 3D viewer: the warmth in a slice, the air moving ----------
  // (2.84.0; the owner: "bring the simulation into the vr view".) A model may name simulation data lying beside it
  // ("sim": "sim.json" in its description; models/hvac-detailed/sim_hvac.py writes it). The data is the house's air on a
  // grid of 20 cm cells: its temperature every 40 seconds of a twenty-minute heating run (sim-T.bin, a byte a cell:
  // 0..250 is 0..50 C, 255 a solid cell), the air's mean velocity while the system runs (sim-U.bin, three floats a cell),
  // and which zones were heating at each moment (sim.json). It was worked out from the equations of moving, warming air
  // (Navier-Stokes with buoyancy, and the heat equation) before it was shipped: nothing is calculated here but where the
  // drawn things go. Drawn inside the model, in its own millimetres, like the layers' moving dots (33-site.js).
  //   const sm = VRE.sim(viewer);
  //   sm.has()               the model in the viewer names simulation data
  //   sm.slice(kind)         '' (none) | 'floor' | 'head' | 'along'; no kind: the next. Fetches the data the first time.
  //   sm.air(on)             points carried by the air; no argument: switch. Fetches the data the first time.
  //   sm.play(on)            time running (about eight seconds for the twenty minutes); no argument: switch
  //   sm.clock()             "3:20"   sm.running()  the names of the zones heating now   sm.rooms()  [{ name, c }]
  //   sm.update(now)         each picture while the viewer is on
  // A model with no simulation is left exactly as it was: this part does nothing to it.
  VRE.sim = function (viewer) {
    const S = { model: null, data: null, loading: null, err: '', kind: '', airOn: false, playing: false, f: 0, group: null, plane: null, points: null };
    const KINDS = ['', 'floor', 'head', 'along'], HEIGHT = { floor: 500, head: 1500 }, ALONG_Z = -1400; /* (mm: the slices' heights, and the vertical one through the front rooms, near the supply registers) */
    const N = 500, STEP_MS = 250; /* (points carried by the air; and how long each 40-second frame is shown while time runs) */
    // the colour of a temperature, once for each of the 256 bytes: blue below the set point, white at it, orange to red above. No gold: gold means "aimed at".
    const STOPS = [[5, 0x1e3a8a], [12, 0x3b82f6], [17, 0x93c5fd], [21, 0xf8fafc], [25, 0xfb923c], [31, 0xea580c], [40, 0xb91c1c]];
    const LUT = new Uint8Array(256 * 3);
    { const c = new THREE.Color(), a = new THREE.Color(), b = new THREE.Color();
      for (let v = 0; v < 256; v++) { const t = v * 0.2; let i = 1; while (i < STOPS.length - 1 && t > STOPS[i][0]) i++;
        const lo = STOPS[i - 1], hi = STOPS[i], f = Math.max(0, Math.min(1, (t - lo[0]) / (hi[0] - lo[0])));
        c.copy(a.setHex(lo[1])).lerp(b.setHex(hi[1]), f); LUT[v * 3] = c.r * 255; LUT[v * 3 + 1] = c.g * 255; LUT[v * 3 + 2] = c.b * 255; } }
    const fresh = () => { if (S.model === viewer.model) return; S.model = viewer.model; clear(); S.data = null; S.loading = null; S.err = ''; S.kind = ''; S.airOn = false; S.playing = false; S.f = 0; };
    const clear = () => { if (S.group && S.group.parent) S.group.parent.remove(S.group); if (S.plane) { S.plane.material.map && S.plane.material.map.dispose(); S.plane.geometry.dispose(); S.plane.material.dispose(); } if (S.points) { S.points.geometry.dispose(); S.points.material.dispose(); } S.group = S.plane = S.points = null; S.drawn = -1; };
    S.has = () => !!(viewer.model && typeof viewer.model.sim === 'string' && viewer.model.sim);
    const load = () => {
      fresh(); if (S.data) return Promise.resolve(true); if (!S.has()) return Promise.resolve(false); if (S.loading) return S.loading;
      S.err = ''; /* (a new try: the last failure's words go) */
      const base = new URL(viewer.model.sim, viewer.model.from || location.href), model = viewer.model, get = (f) => fetch(new URL(f, base).href).then((r) => { if (!r.ok) throw new Error(f + ' could not be fetched (' + r.status + ')'); return r; });
      S.loading = get(base.href).then((r) => r.json()).then((m) => {
        const n = m && m.grid && m.grid.n; if (!Array.isArray(n) || n.length !== 3 || !(m.grid.dx_mm > 0) || !Array.isArray(m.on)) throw new Error('not simulation data that can be read');
        return Promise.all([get('sim-T.bin').then((r) => r.arrayBuffer()), get('sim-U.bin').then((r) => r.arrayBuffer())]).then(([tb, ub]) => {
          const cells = n[0] * n[1] * n[2], frames = m.on.length;
          if (tb.byteLength !== cells * frames || ub.byteLength !== cells * 12) throw new Error('the simulation files do not match their description');
          if (viewer.model !== model) return false; /* (another model came while it was fetched) */
          S.data = { m, nx: n[0], ny: n[1], nz: n[2], cells, frames, T: new Uint8Array(tb), U: new Float32Array(ub), o: m.grid.origin_mm, d: m.grid.dx_mm, inlets: (m.inlets || []).filter((q) => Array.isArray(q) && q.length === 3) };
          return true; }); })
        .catch((e) => { if (viewer.model !== model) return false; /* (a fetch for a model no longer shown fails quietly: it must not mark or unhook the one shown now) */ S.err = String((e && e.message) || e).slice(0, 80); S.loading = null; S.kind = ''; S.airOn = false; return false; });
      return S.loading; };
    const D = () => S.data;
    const byte = (i, j, k) => { const d = D(); return d.T[S.f * d.cells + (i * d.ny + j) * d.nz + k]; };
    const holder = () => { if (S.group && S.group.parent === viewer.inner) return S.group; if (S.group && S.group.parent) S.group.parent.remove(S.group); S.group = new THREE.Group(); viewer.inner.add(S.group); return S.group; };
    // the slice: one flat picture of the temperatures, a pixel a cell, redrawn only when the frame or the slice changes
    const drawSlice = () => {
      const d = D(); if (!d || !S.kind) { if (S.plane) S.plane.visible = false; return; }
      const horiz = S.kind !== 'along', w = d.nx, h = horiz ? d.nz : d.ny;
      if (!S.plane || S.plane.userData.w !== w || S.plane.userData.h !== h) {
        if (S.plane) { S.group.remove(S.plane); S.plane.material.map.dispose(); S.plane.material.dispose(); S.plane.geometry.dispose(); }
        const tex = new THREE.DataTexture(new Uint8Array(w * h * 4), w, h, THREE.RGBAFormat); tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearFilter;
        S.plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity: 0.82, side: THREE.DoubleSide, depthWrite: false }));
        S.plane.renderOrder = 13; S.plane.userData = { w, h }; holder().add(S.plane); }
      const px = S.plane.material.map.image.data, L = horiz ? (HEIGHT[S.kind] - d.o[1]) / d.d - 0.5 : (ALONG_Z - d.o[2]) / d.d - 0.5;
      const top = (horiz ? d.ny : d.nz) - 1, l0 = Math.max(0, Math.min(top, Math.floor(L))), l1 = Math.min(top, l0 + 1), fr = Math.max(0, Math.min(1, L - l0));
      for (let r = 0; r < h; r++) for (let i = 0; i < w; i++) {
        const a = horiz ? byte(i, l0, d.nz - 1 - r) : byte(i, r, l0), b = horiz ? byte(i, l1, d.nz - 1 - r) : byte(i, r, l1), q = (r * w + i) * 4;
        const v = a === 255 ? b : b === 255 ? a : Math.round(a + (b - a) * fr);
        if (v === 255) { px[q + 3] = 0; continue; } px[q] = LUT[v * 3]; px[q + 1] = LUT[v * 3 + 1]; px[q + 2] = LUT[v * 3 + 2]; px[q + 3] = 255; }
      S.plane.material.map.needsUpdate = true;
      const W = d.nx * d.d, H = h * d.d, at = (l0 + fr + 0.5) * d.d;
      S.plane.scale.set(W, H, 1); S.plane.rotation.set(horiz ? -Math.PI / 2 : 0, 0, 0);
      S.plane.position.set(d.o[0] + W / 2, horiz ? d.o[1] + at : d.o[1] + H / 2, horiz ? d.o[2] + H / 2 : d.o[2] + at); S.plane.visible = true; S.drawn = S.f + S.kind; };
    S.slice = (kind) => { fresh(); if (!S.has()) { S.kind = ''; return Promise.resolve(''); }
      S.kind = kind === undefined ? KINDS[(KINDS.indexOf(S.kind) + 1) % KINDS.length] : KINDS.indexOf(kind) >= 0 ? kind : '';
      if (!S.kind) { drawSlice(); return Promise.resolve(''); }
      viewer.pull(0); /* (the house put together: the slice is through the rooms where they stand) */
      const want = S.kind; return load().then((ok) => { if (!ok || S.kind !== want) return S.kind; holder(); drawSlice(); return S.kind; }); };
    // the air: points carried along the velocity field, coloured by the temperature where they are; a new one starts at a register or anywhere in the air
    const VEL = [0, 0, 0];
    const vel = (x, y, z) => { const d = D(), q0 = (x - d.o[0]) / d.d - 0.5, q1 = (y - d.o[1]) / d.d - 0.5, q2 = (z - d.o[2]) / d.d - 0.5;
      const b0 = Math.max(0, Math.min(d.nx - 2, Math.floor(q0))), b1 = Math.max(0, Math.min(d.ny - 2, Math.floor(q1))), b2 = Math.max(0, Math.min(d.nz - 2, Math.floor(q2)));
      const f0 = Math.max(0, Math.min(1, q0 - b0)), f1 = Math.max(0, Math.min(1, q1 - b1)), f2 = Math.max(0, Math.min(1, q2 - b2)); VEL[0] = VEL[1] = VEL[2] = 0;
      for (let c = 0; c < 8; c++) { const i = b0 + (c & 1), j = b1 + ((c >> 1) & 1), k = b2 + ((c >> 2) & 1), w = (c & 1 ? f0 : 1 - f0) * ((c >> 1) & 1 ? f1 : 1 - f1) * ((c >> 2) & 1 ? f2 : 1 - f2), u = ((i * d.ny + j) * d.nz + k) * 3;
        VEL[0] += w * d.U[u]; VEL[1] += w * d.U[u + 1]; VEL[2] += w * d.U[u + 2]; } return VEL; };
    const cellAt = (x, y, z) => { const d = D(), i = Math.round((x - d.o[0]) / d.d - 0.5), j = Math.round((y - d.o[1]) / d.d - 0.5), k = Math.round((z - d.o[2]) / d.d - 0.5);
      return i < 0 || j < 0 || k < 0 || i >= d.nx || j >= d.ny || k >= d.nz ? 255 : byte(i, j, k); };
    const spawn = (p, n, life, anywhere) => { const d = D();
      for (let tries = 0; tries < 12; tries++) { let x, y, z;
        if (!anywhere && d.inlets.length && Math.random() < 0.5) { const c = d.inlets[(Math.random() * d.inlets.length) | 0]; x = d.o[0] + (c[0] + 0.5 + (Math.random() - 0.5) * 2) * d.d; y = d.o[1] + (c[1] + 0.5 - Math.random() * 1.5) * d.d; z = d.o[2] + (c[2] + 0.5 + (Math.random() - 0.5) * 2) * d.d; }
        else { x = d.o[0] + Math.random() * d.nx * d.d; y = d.o[1] + Math.random() * d.ny * d.d; z = d.o[2] + Math.random() * d.nz * d.d; }
        p[n * 3] = x; p[n * 3 + 1] = y; p[n * 3 + 2] = z; if (cellAt(x, y, z) !== 255) break; }
      life[n] = 3 + Math.random() * 7; };
    const makePoints = () => { if (S.points) { if (S.points.parent) S.points.parent.remove(S.points); S.points.geometry.dispose(); S.points.material.dispose(); S.points = null; } /* (never two sets, never one left unfreed) */
      const geo = new THREE.BufferGeometry(), p = new Float32Array(N * 3), col = new Float32Array(N * 3), life = new Float32Array(N);
      geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      S.points = new THREE.Points(geo, new THREE.PointsMaterial({ size: 4, sizeAttenuation: false, vertexColors: true, depthWrite: false })); /* (4 pixels: wider than a line in a drawing, so it does not shimmer) */
      S.points.renderOrder = 14; S.points.frustumCulled = false; S.points.userData.life = life; holder().add(S.points); for (let n = 0; n < N; n++) spawn(p, n, life, true); };
    S.air = (on) => { fresh(); on = on === undefined ? !S.airOn : !!on; if (!on || !S.has()) { S.airOn = false; if (S.points) S.points.visible = false; return Promise.resolve(false); }
      S.airOn = true; viewer.pull(0); return load().then((ok) => { if (!ok || !S.airOn) { S.airOn = false; return false; } if (!S.points || S.points.parent !== holder()) makePoints(); S.points.visible = true; return true; }); };
    S.play = (on) => { fresh(); on = on === undefined ? !S.playing : !!on; if (on && !S.data) { S.playing = false; return false; } if (on && S.f >= S.data.frames - 1) S.f = 0; S.playing = on; S.lastStep = 0; return on; };
    S.clock = () => { const d = D(); if (!d) return '0:00'; const s = Math.round(S.f * (d.m.frame_s || 40)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
    S.running = () => { const d = D(); if (!d) return []; const on = d.m.on[S.f] || []; return (d.m.zones || []).filter((z, i) => on[i]); };
    S.rooms = () => { const d = D(); return d ? (d.m.rooms || []).map((r) => ({ name: r.name, c: r.temps[S.f] })) : []; };
    let last = 0;
    S.update = (now) => {
      if (!viewer.on) { if (S.group || S.kind || S.airOn) { clear(); S.kind = ''; S.airOn = false; S.playing = false; } S.model = null; return; }
      fresh(); const d = D(), dt = Math.min(0.05, last ? (now - last) / 1000 : 0); last = now; if (!d) return;
      if (S.group && S.group.parent !== viewer.inner) { clear(); if (S.kind) drawSlice(); if (S.airOn) makePoints(); } /* (the viewer was opened again: draw into its new model) */
      const apart = viewer.t > 0.02; /* (pulled apart, the walls and rooms are no longer where the air was worked out) */
      if (S.playing && now - S.lastStep >= STEP_MS) { S.lastStep = now; if (S.f < d.frames - 1) S.f++; else S.playing = false; }
      if (S.plane) S.plane.visible = !!S.kind && !apart; if (S.kind && S.drawn !== S.f + S.kind) drawSlice();
      if (!S.points) return; S.points.visible = S.airOn && !apart; if (!S.points.visible) return;
      const p = S.points.geometry.attributes.position.array, col = S.points.geometry.attributes.color.array, life = S.points.userData.life, k = dt * 1000;
      for (let n = 0; n < N; n++) { const x = p[n * 3], y = p[n * 3 + 1], z = p[n * 3 + 2]; vel(x, y, z);
        p[n * 3] = x + VEL[0] * k; p[n * 3 + 1] = y + VEL[1] * k; p[n * 3 + 2] = z + VEL[2] * k; life[n] -= dt;
        let v = cellAt(p[n * 3], p[n * 3 + 1], p[n * 3 + 2]); if (v === 255 || life[n] < 0) { spawn(p, n, life, false); v = cellAt(p[n * 3], p[n * 3 + 1], p[n * 3 + 2]); if (v === 255) v = 105; }
        col[n * 3] = LUT[v * 3] / 255; col[n * 3 + 1] = LUT[v * 3 + 1] / 255; col[n * 3 + 2] = LUT[v * 3 + 2] / 255; }
      S.points.geometry.attributes.position.needsUpdate = true; S.points.geometry.attributes.color.needsUpdate = true; };
    return S;
  };
  // ---------- the arm, drawn: the owner's sketch of it (2.89.0) ----------
  // The arm model (VRE.armModel, a part of v1) holds each hand to a body; this draws that body as the owner drew it:
  // a sphere round the hand, a cylinder for the forearm and one for the upper arm, a small sphere at the elbow and at
  // the shoulder. See-through, tinted as the drawn hand is (the left a little green, the right a little blue), and
  // only while the hand is drawn. It shows the arm's own grade: good, as above; fair, fainter; poor, fainter still and
  // the sphere round the hand amber, so a doubtful arm is seen to be doubtful. Every piece is made once and moved: nothing new is made for a picture.
  // (2.91.0) The elbow is a hinge, as the owner asked ("add joints to the elbow ... just move them"): a short drum
  // across the arm, along the elbow's axis, turned with the arm's joints (arm.joints, v1 1.27.0); the wrist a small
  // joint of its own. Moved each picture from the tracked hand, nothing simulated.
  //   const ad = VRE.armDraw({ scene })   each picture: ad.update([armL, armR], camera)   ad.hide()   ad.shown
  // (2.92.0, from the art-director's rules, after a picture of it) The sphere round the hand was a net of fine wire
  // lines: busy, and lines that thin shimmer in the lenses. It is now a clean ring that always faces the eyes, with a
  // faint fill: it reads as a ball round the hand. The hinge is solid. And the head comes before the hand: a piece of
  // the arm close to the eyes (a forearm pointing at them is a disc across the whole view) fades out, gone under
  // 12 cm, whole from 30 cm. Each piece has its own material, so each fades by itself.
  VRE.armDraw = function (o) {
    const g = new THREE.Group(); g.visible = false; o.scene.add(g);
    const tint = [0xa9e8b0, 0x9fd0ff], BASE = { upper: 0.28, fore: 0.28, hand: 0.12, ring: 0.7, elbow: 0.42, wrist: 0.32, shoulder: 0.28 };
    const sides = tint.map((c) => {
      const mk = (geo, key) => { const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: BASE[key], depthWrite: false, side: THREE.DoubleSide })); m.renderOrder = 28; g.add(m); return m; };
      const cylGeo = () => { const geo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true); geo.rotateX(Math.PI / 2); return geo; };
      const hingeGeo = new THREE.CylinderGeometry(0.03, 0.03, 0.1, 14, 1, false); hingeGeo.rotateZ(Math.PI / 2); /* (a drum along local x: the hinge's axis) */
      return { tint: c, upper: mk(cylGeo(), 'upper'), fore: mk(cylGeo(), 'fore'), hand: mk(new THREE.SphereGeometry(0.065, 20, 14), 'hand'), ring: mk(new THREE.RingGeometry(0.062, 0.067, 48), 'ring'), elbow: mk(hingeGeo, 'elbow'), wrist: mk(new THREE.SphereGeometry(0.028, 12, 8), 'wrist'), shoulder: mk(new THREE.SphereGeometry(0.045, 14, 10), 'shoulder') };
    });
    const KEYS = ['upper', 'fore', 'hand', 'ring', 'elbow', 'wrist', 'shoulder'];
    const q = new THREE.Quaternion(), AHEAD = new THREE.Vector3(0, 0, 1), d = new THREE.Vector3(), c = new THREE.Vector3();
    const bone = (m, a, b, r) => { d.copy(b).sub(a); const len = d.length(); m.position.copy(a).add(b).multiplyScalar(0.5); if (len > 1e-6) { q.setFromUnitVectors(AHEAD, d.multiplyScalar(1 / len)); m.quaternion.copy(q); } m.scale.set(r, r, Math.max(1e-4, len)); };
    const nearSeg = (a, b) => { d.copy(b).sub(a); const t = Math.max(0, Math.min(1, -a.dot(d) / Math.max(1e-9, d.lengthSq()))); return c.copy(a).addScaledVector(d, t).length(); }; /* (the eyes are at the group's middle) */
    const fade = (dist) => Math.max(0, Math.min(1, (dist - 0.12) / 0.18));
    const D = { shown: 0, sides }; /* (sides: each arm's pieces, for the checks) */
    D.update = (arms, camera) => {
      D.shown = 0; if (camera) g.position.copy(camera.position);
      for (let i = 0; i < 2; i++) { const A = arms && arms[i], S = sides[i], on = !!(A && A.ok);
        KEYS.forEach((k) => { S[k].visible = on; }); if (!on) continue; D.shown++;
        bone(S.upper, A.shoulder, A.elbow, 0.045); bone(S.fore, A.elbow, A.wrist, 0.035); S.hand.position.copy(A.hand); S.ring.position.copy(A.hand); if (camera) S.ring.quaternion.copy(camera.quaternion);
        S.elbow.position.copy(A.elbow); if (A.joints) S.elbow.quaternion.copy(A.joints.elbow.q); S.wrist.position.copy(A.wrist); S.shoulder.position.copy(A.shoulder);
        const f = A.word === 'poor' ? 0.45 : A.word === 'fair' ? 0.7 : 1, near = { upper: nearSeg(A.shoulder, A.elbow), fore: nearSeg(A.elbow, A.wrist), hand: A.hand.length() - 0.065, ring: A.hand.length() - 0.065, elbow: A.elbow.length() - 0.05, wrist: A.wrist.length() - 0.03, shoulder: A.shoulder.length() - 0.045 };
        KEYS.forEach((k) => { const m = S[k].material, n = fade(near[k]); m.opacity = BASE[k] * (k === 'ring' ? Math.max(f, 0.7) : f) * n; S[k].visible = n > 0.01; });
        S.ring.material.color.setHex(A.word === 'poor' ? 0xffb347 : S.tint); }
      g.visible = D.shown > 0; return D.shown;
    };
    D.hide = () => { g.visible = false; D.shown = 0; };
    return D;
  };
  // ---------- leading the search: the finder looks where the hand is going (2.90.0) ----------
  // (The owner: "can we improve the hand finder's accuracy", after the arm model.) The finder looks at a part of the
  // camera's picture half as wide as the whole, where a hand at arm's length is large enough to find, and that part
  // used to move only when the hand came near its edge; a quick move, or a turn of the head, could carry the hand out
  // of it, and then the part went round a fixed round of places. This leads it instead: an arm model (VRE.armModel)
  // follows the hand in the room, so it knows which way the hand is going, and it knows that the head's turn moves
  // the hand across the picture while the hand stays where it is. Before each look, the part is centred on where the
  // hand should be now: the hand stays in the middle of what is looked at, where the finder sees it best, and moves
  // little within it from one look to the next, which is what the finder's own following expects. When the hand is
  // missed, the next looks are where it was going, for as long as the arm model still holds it (0.4 s), and only then
  // the usual round. One hand only: while two are looked for, or the whole picture is, it leaves the part alone.
  //   const lead = VRE.handLead({ hands })   hands: what VRE.hands gives (its roi is the part that is moved)
  //   lead.before(now, view, q)    before a look: view, what the camera's picture covers (pass.view); q, the head's turn
  //   lead.after(lm, worlds, now, view, q)    after hands.roiAfter, with the hand followed (or null) and its metres
  //   lead.leads, lead.missLeads, lead.refound, lead.resets (head jumps), lead.arm, lead.at (the place led to, for the dev view)
  VRE.handLead = function (o) {
    const roi = o.hands.roi, arm = VRE.armModel({ side: 'R' }), dir = new THREE.Vector3(), qi = new THREE.Quaternion();
    const L = { arm, leads: 0, missLeads: 0, refound: 0, resets: 0, at: null, missed: false }, qWas = new THREE.Quaternion(); let qSet = false;
    // a sudden jump in the head's turn that no head makes in one look (Straight ahead set, or the sensor caught up):
    // where the hand was in the room no longer says where it is in the picture, so the arm starts again (QC, 2.90.0)
    const jumped = (q) => { const j = qSet && qWas.angleTo(q) > 0.35; qWas.copy(q); qSet = true; if (j) { arm.reset(); L.resets++; } return j; };
    const fv = { across: 0, aspect: 0.75, turn: 0, zoom: 1, q: null, worlds: null };
    // a way in the room, back to a place in the camera's picture: the arm model's own reckoning, the other way round
    const toPicture = (v, view, q) => {
      dir.copy(v).applyQuaternion(qi.copy(q).invert()); if (dir.z > -0.05) return null;
      const k = 2 * Math.tan(((view.across || 68) * Math.PI) / 360) * (view.zoom > 0 ? view.zoom : 1), aspect = view.w && view.h ? view.h / view.w : 0.75, an = ((view.turn || 0) * Math.PI) / 180;
      let dx = dir.x / -dir.z, dy = dir.y / -dir.z; if (an) { const c = Math.cos(an), s = Math.sin(an), ox = dx; dx = ox * c + dy * s; dy = -ox * s + dy * c; }
      return { x: dx / k + 0.5, y: 0.5 - dy / (k * aspect) };
    };
    L.before = (now, view, q) => {
      L.at = null; if (!view || !q) return; jumped(q); if (roi.two || roi.s >= 1 || !arm.ok) return;
      const s = Math.min(0.4, Math.max(0, (now - arm.seenAt) / 1000)), p = arm.ahead(s, dir) && toPicture(dir, view, q);
      if (!p || p.x < -0.1 || p.x > 1.1 || p.y < -0.1 || p.y > 1.1) return;
      roi.cx = Math.max(0, Math.min(1, p.x)); roi.cy = Math.max(0, Math.min(1, p.y)); roi.lost = Math.min(roi.lost, 1); /* (while led, the round of places waits) */
      L.at = { x: roi.cx, y: roi.cy }; L.leads++; if (L.missed) L.missLeads++;
    };
    L.after = (lm, worlds, now, view, q) => {
      if (!view || !q) return;
      if (lm && L.missed) L.refound++;
      L.missed = !lm && arm.ok;
      fv.across = view.across; fv.aspect = view.w && view.h ? view.h / view.w : 0.75; fv.turn = view.turn; fv.zoom = view.zoom; fv.q = q; fv.worlds = worlds || null; /* (one object, kept: nothing new each look) */
      arm.feed(lm || null, now, fv);
    };
    return L;
  };
  // ---------- ink: a 3D model drawn in pen on paper (2.93.0) ----------
  // (The owner: improve Sailing "based off this new work. I still want to keep the same style"; then "start with the
  // creatures".) A model from a library (asset-pipeline skill) is drawn the way the Notebook look and Sailing are drawn:
  //   paper    its body is the page's own colour, so it reads as a drawing, not a painted thing;
  //   outline  its back faces, pushed out along their normals by a width that stays the same on the screen near or
  //            far (about 0.2 degrees: thick enough not to shimmer in the lenses), drawn in ink;
  //   hatching shade is drawn, not painted: diagonal strokes on the side away from the light, closer and heavier as it
  //            darkens, and a second, crossing set in the deepest shade. The strokes are laid on the screen, as a pen
  //            lays them on a page, and they wobble a little along their length and run unevenly, as a hand's do
  //            (the owner's notebook: each line gone over, uneven hatching), never ruled.
  // Shade only on the side away from the light, the strokes thin and spaced 9 points apart: a small thing hatched more
  // densely than that turned to a smudge (Sailing's dolphins, 2 Dec 2026).
  //   VRE.ink3d.pixelRatio(renderer.getPixelRatio())   so the strokes are as far apart on every screen
  // One pair of materials for each kind of mesh (skinned or not) is shared by every model inked, so a crowd of them is
  // one shader each, made once. Skinned meshes keep their skeleton: an inked dolphin still swims.
  //   VRE.ink3d(root, { width, light, paper, ink })   inks every mesh under root, in place; returns root
  //   VRE.ink3d.mats   the shared materials, for the checks
  {
    const made = {};
    const mats = (sk, o) => {
      const key = (sk ? 's' : 'm') + o.width + o.paper + o.ink;
      if (made[key]) return made[key];
      const head = '#include <common>\n#include <skinning_pars_vertex>\n', body = '#include <skinbase_vertex>\n#include <beginnormal_vertex>\n#include <skinnormal_vertex>\n#include <begin_vertex>\n#include <skinning_vertex>\n';
      const paper = new THREE.ShaderMaterial({ skinning: sk, uniforms: { uL: { value: o.light.clone().normalize() }, uP: { value: new THREE.Color(o.paper) }, uI: { value: new THREE.Color(o.ink) }, uS: { value: o.spacing } },
        vertexShader: head + 'varying vec3 vN;\nvoid main() {\n' + body + 'vN = normalize(mat3(modelMatrix) * objectNormal);\ngl_Position = projectionMatrix * modelViewMatrix * vec4(transformed, 1.0);\n}',
        fragmentShader: 'uniform vec3 uL, uP, uI; uniform float uS; varying vec3 vN;\n' +
          'float strokes(float c, float along, float w) { float k = floor(c); float wob = 0.12 * sin(along * 0.9 + k * 2.3) + 0.06 * sin(along * 2.7 + k * 5.1); float f = abs(fract(c + wob) - 0.5); float gap = step(0.82, fract(sin(k * 12.9898 + floor(along * 0.18 + k) * 78.233) * 43758.5453)); return (1.0 - smoothstep(w, w + 0.09, 0.5 - f)) * (1.0 - gap); }\n' +
          'void main() { float l = clamp(dot(normalize(vN), uL) * 0.5 + 0.5, 0.0, 1.0); vec2 p = gl_FragCoord.xy / uS; float ink = 0.0;\n' +
          '  if (l < 0.62) ink = max(ink, strokes(p.x + p.y, p.x - p.y, mix(0.22, 0.06, smoothstep(0.3, 0.62, l))));\n' +
          '  if (l < 0.3) ink = max(ink, strokes(p.x - p.y + 0.37, p.x + p.y, mix(0.2, 0.06, smoothstep(0.1, 0.3, l))));\n' +
          '  gl_FragColor = vec4(mix(uP, uI, ink * 0.85), 1.0); }' });
      const edge = new THREE.ShaderMaterial({ skinning: sk, side: THREE.BackSide, uniforms: { uI: { value: new THREE.Color(o.ink) }, uW: { value: o.width } },
        vertexShader: head + 'uniform float uW;\nvoid main() {\n' + body + 'vec4 mv = modelViewMatrix * vec4(transformed, 1.0); vec3 n = normalize(normalMatrix * objectNormal); mv.xyz += n * uW * max(0.05, -mv.z);\ngl_Position = projectionMatrix * mv;\n}',
        fragmentShader: 'uniform vec3 uI; void main() { gl_FragColor = vec4(uI, 1.0); }' });
      return (made[key] = { paper, edge });
    };
    VRE.ink3d = function (root, o) {
      o = Object.assign({ width: 0.0035, light: new THREE.Vector3(0.4, 1, 0.5), paper: 0xf4f0e6, ink: 0x26262f, spacing: 9 * VRE.ink3d.ratio }, o || {});
      const add = [];
      root.traverse((m) => { if (!m.isMesh || m.userData.inkEdge) return; const sk = !!m.isSkinnedMesh, M = mats(sk, o); m.material = M.paper; m.frustumCulled = false;
        let e; if (sk) { e = new THREE.SkinnedMesh(m.geometry, M.edge); e.bind(m.skeleton, m.bindMatrix); } else e = new THREE.Mesh(m.geometry, M.edge);
        e.userData.inkEdge = true; e.frustumCulled = false; e.raycast = () => {}; add.push([m, e]); });
      add.forEach(([m, e]) => { e.position.copy(m.position); e.quaternion.copy(m.quaternion); e.scale.copy(m.scale); e.renderOrder = m.renderOrder; m.parent.add(e); });
      return root;
    };
    VRE.ink3d.mats = made;
    VRE.ink3d.ratio = 1; /* (the strokes are spaced in the screen's points, not its pixels: tell it the pixel ratio) */
    VRE.ink3d.pixelRatio = (r) => { const was = VRE.ink3d.ratio; VRE.ink3d.ratio = r > 0 ? r : 1; Object.keys(made).forEach((k) => { made[k].paper.uniforms.uS.value *= VRE.ink3d.ratio / was; }); };
  }
  // ---------- the camera's zoom and focus: ask what the phone offers, and ease the zoom (2.94.0) ----------
  // (Why: a hand at arm's length is small in a wide camera picture; if the phone lets the page zoom its camera, the
  // hand finder could see more of it. Phones differ a lot, and iPhone Safari may offer neither zoom nor focus, so this
  // part first asks, reports what it was told, and never guesses. It never throws: a missing question, a missing zoom
  // or a refused request is counted and shown in the report, not raised.)
  //   const Z = VRE.camZoom(track)   track: the camera's picture track (stream.getVideoTracks()[0])
  //   Z.probe()          what the camera offers: { zoom: {min,max,step,now} | null, focus: {modes, distance} | null, label, w, h }
  //   Z.set(target, nowMs)   target is a factor (1 = fully zoomed out); eased with a 0.6 s time constant, asked for at most 4 times a second
  //   Z.factor()         the last zoom the camera accepted, as a factor (1 when no zoom is offered)
  //   Z.line()           one plain sentence for the report; Z.applied, Z.refused are the counts
  VRE.camZoom = function (track) {
    const Z = { applied: 0, refused: 0, pending: false, last: null, at: 0, want: null, wantAt: null, focusAsked: false, caps: null };
    const ask = (fn) => { try { return (track && typeof track[fn] === 'function' && track[fn]()) || {}; } catch (e) { return {}; } };
    Z.probe = () => {
      const c = ask('getCapabilities'), s = ask('getSettings'), z = c.zoom, f = c.focusDistance;
      const zoom = z && typeof z.max === 'number' && typeof z.min === 'number' ? { min: z.min, max: z.max, step: z.step > 0 ? z.step : 0.1, now: typeof s.zoom === 'number' ? s.zoom : z.min } : null;
      const modes = Array.isArray(c.focusMode) ? c.focusMode.slice() : [];
      const focus = modes.length || f ? { modes, distance: f && typeof f.min === 'number' ? { min: f.min, max: f.max } : null } : null;
      Z.caps = { zoom, focus, label: (track && track.label) || '', w: s.width || 0, h: s.height || 0 };
      return Z.caps;
    };
    const caps = () => Z.caps || Z.probe();
    // the last zoom the camera accepted (not the one wanted), so the finder knows what the picture really covers
    Z.factor = () => { const zm = caps().zoom; return zm && zm.min > 0 ? (Z.last == null ? zm.now : Z.last) / zm.min : 1; };
    Z.set = (target, nowMs) => {
      const zm = caps().zoom; if (!zm || !track || typeof track.applyConstraints !== 'function' || !(zm.min > 0)) return;
      const f = Math.max(1, Math.min(zm.max / zm.min, +target || 1)), goal = f * zm.min;
      // ease: the wanted zoom moves toward the goal, a little each look (so the picture does not jump)
      const dt = Z.wantAt != null ? Math.max(0, Math.min(1, (nowMs - Z.wantAt) / 1000)) : 0; if (Z.want == null) Z.want = Z.last == null ? zm.now : Z.last;
      Z.want += (goal - Z.want) * (1 - Math.exp(-dt / 0.6)); Z.wantAt = nowMs;
      const v = Math.max(zm.min, Math.min(zm.max, Math.round(Z.want / zm.step) * zm.step)), cur = Z.last == null ? zm.now : Z.last;
      if (Z.pending || nowMs - Z.at < 250 || Math.abs(v - cur) < 1e-6) return;
      const adv = { zoom: v }; /* (focus 'continuous' is asked for once only, with the first zoom that is sent) */
      const fm = caps().focus; if (!Z.focusAsked && fm && fm.modes.indexOf('continuous') >= 0) { adv.focusMode = 'continuous'; Z.focusAsked = true; }
      Z.pending = true; Z.at = nowMs;
      let p; try { p = track.applyConstraints({ advanced: [adv] }); } catch (e) { p = Promise.reject(e); }
      Promise.resolve(p).then(() => { Z.pending = false; Z.applied++; Z.last = v; }, () => { Z.pending = false; Z.refused++; });
    };
    Z.line = () => {
      const c = caps(), zm = c.zoom, f = c.focus;
      return 'zoom ' + (zm ? zm.min + ' to ' + zm.max + ' (now ' + +(+(Z.last == null ? zm.now : Z.last)).toFixed(2) + ')' /* (rounded: a zoom of 2.4000000000000004 is 2.4) */ : 'not offered') +
        ', focus: ' + (f ? (f.modes.length ? f.modes.join(' / ') : 'modes not listed') + (f.distance ? ', distance ' + f.distance.min + ' to ' + f.distance.max : '') : 'not offered') +
        ', lens: ' + (c.label || 'not named') + ', ' + (c.w || '?') + ' by ' + (c.h || '?') + ', refused ' + Z.refused;
    };
    return Z;
  };
  // ---------- the speck finder: a small dark thing moving against the sky ----------
  // A drone far off is a few dark dots on a bright sky, too small for the recogniser to name. This finds such a speck
  // without one: it shrinks the camera's picture to 160 small pixels across, finds the plain bright sky in its upper
  // part, finds small dark spots with sky all round them, and keeps only the spots that move from look to look (a
  // dark mark on the lens, or a still bird on a wire, does not move, so it is left out). What it cannot do: it cannot
  // tell a drone from a high bird, or from anything else small and dark that crosses the sky; it only says "something
  // small is moving up there", so its sightings are named 'drone?' with a question mark. Head turning is not allowed
  // for here: when the head turns, a still speck moves across the picture as if it were flying, and a moving one may
  // seem still. The tracker's room directions handle that, after this has said where in the picture the speck is.
  //   const S = VRE.speck({ w: 160 })   w: how many small pixels across the shrunken picture is
  //   S.look(source, nowMs, near)  source, a video or a canvas; gives a list of sightings in the recogniser's own form,
  //                          { name: 'drone?', score, x, y, w, h, cx, cy }, all in parts of the picture (0..1).
  //                          near (2.96.0), { cx, cy } in parts of the picture or nothing: where the tracker expects the
  //                          speck it is already following. A spot there is given even if it has not moved in the picture:
  //                          a drone followed with the head stays near the middle of the picture, and was let go as still.
  //                          A new spot anywhere else must still move first (a mark on the lens never moves in the picture).
  // The sky (2.96.0): bright for its own height in this picture, not bright by a fixed number. A clear sky is a deeper
  // blue high up than near the horizon, and in a phone's picture its top can be darker than 110 of 255, where nothing
  // was found; now each row's sky is what is at least 0.8 of the brightness of that row's brighter quarter (never below
  // 60, never asked to be above 110).
  //   S.looks, S.ms (how long the last look took), S.found (sightings given, all told)
  VRE.speck = function (o) {
    o = o || {};
    const W = Math.max(16, Math.round(o.w || 160));
    // the numbers it goes by, in one place (so they can be tuned without reading the rest)
    const SKY_PART = 0.7; /* (the sky is looked for in the upper 70% of the picture only) */
    const SKY_BRIGHT = 110, SKY_FLOOR = 60, SKY_SHARE = 0.8; /* (sky is at least 0.8 of the brightness of the upper part's brighter quarter, between 60 and 110 of 255) */
    const SKY_EVEN = 12; /* (and differs from its neighbours by no more than this: plain sky, not a tree or a roof) */
    const DARKER = 25; /* (a spot is at least this much darker than the sky round it) */
    const AREA_MIN = 1, AREA_MAX = 40; /* (a spot is 1 to 40 small pixels: bigger is a cloud's edge or a bird close by) */
    const PATCH_MAX = 120; /* (a patch of not-sky bigger than this is not looked at for spots at all) */
    const MATCH = 12; /* (a spot is the same spot as last look's if it is within this many small pixels) */
    const MOVED = 1.5; /* (and it counts as moving if it has gone this far over the last looks) */
    const BACK = 4; /* (how many looks back the move is measured over) */
    const MAX = 16; /* (spots kept from one look; more than this and the rest are let go) */
    const S = { looks: 0, ms: 0, found: 0 };
    // kept between looks (nothing new is made for each picture, except what the browser makes inside getImageData)
    let cv = null, cx2 = null, H = 0, lum = null, sky = null, seen = null, stack = null, comp = null;
    const hist = new Uint32Array(256), rowCut = new Uint8Array(4096); /* (how many small pixels of a row at each brightness; each row's sky cut) */
    const out = [], pool = [];
    for (let i = 0; i < MAX; i++) pool.push({ name: 'drone?', score: 0, x: 0, y: 0, w: 0, h: 0, cx: 0, cy: 0 });
    // the spots of this look: where, how big, how dark
    const spots = []; for (let i = 0; i < MAX; i++) spots.push({ x: 0, y: 0, bw: 0, bh: 0, contrast: 0, track: -1 });
    let nSpots = 0;
    // the spots followed from look to look: their last few places (a ring of BACK + 1 places each)
    const tracks = [];
    for (let i = 0; i < MAX; i++) tracks.push({ live: false, held: 0, hx: new Float32Array(BACK + 1), hy: new Float32Array(BACK + 1), head: 0, used: false });
    // the size of the shrunken picture: made once, and again only if the camera's shape changes
    const fit = (sw, sh) => {
      const h = Math.max(8, Math.round((W * sh) / sw));
      if (cv && h === H) return true;
      if (!cv) {
        if (typeof document === 'undefined') return false;
        cv = document.createElement('canvas'); cv.width = W;
        cx2 = cv.getContext('2d', { willReadFrequently: true }); /* (it is read every look: tell the browser so it keeps it in memory, not on the graphics chip) */
        if (!cx2) { cv = null; return false; }
      }
      H = h; cv.height = H;
      lum = new Uint8Array(W * H); sky = new Uint8Array(W * H); seen = new Uint8Array(W * H); stack = new Int32Array(W * H); comp = new Int32Array(W * H);
      for (let i = 0; i < MAX; i++) tracks[i].live = false; /* (a new shape of picture: what was followed no longer lines up) */
      return true;
    };
    // the spots of this picture: plain sky first, then the dark patches inside it
    const findSpots = () => {
      const top = Math.floor(H * SKY_PART);
      // how bright each small pixel is (the usual weights for red, green and blue as the eye sees them)
      const px = cx2.getImageData(0, 0, W, H).data;
      for (let i = 0, j = 0; i < W * H; i++, j += 4) lum[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;
      // how bright the sky is at each height: the brightness three quarters of the way up each row's small pixels
      for (let y = 0; y < top && y < 4096; y++) { hist.fill(0); for (let x = 0; x < W; x++) hist[lum[y * W + x]]++;
        let q = 0, at = Math.floor(W * 0.75), b75 = 255; for (let v = 0; v < 256; v++) { q += hist[v]; if (q > at) { b75 = v; break; } }
        rowCut[y] = Math.max(SKY_FLOOR, Math.min(SKY_BRIGHT, Math.round(b75 * SKY_SHARE))); }
      // plain sky: bright, and even with the small pixels beside it
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = y * W + x; let ok = y < top && lum[i] >= rowCut[y];
        if (ok) {
          const v = lum[i];
          if (x > 0 && Math.abs(v - lum[i - 1]) > SKY_EVEN) ok = false;
          else if (x < W - 1 && Math.abs(v - lum[i + 1]) > SKY_EVEN) ok = false;
          else if (y > 0 && Math.abs(v - lum[i - W]) > SKY_EVEN) ok = false;
          else if (y < H - 1 && Math.abs(v - lum[i + W]) > SKY_EVEN) ok = false;
        }
        sky[i] = ok ? 1 : 0; seen[i] = 0;
      }
      // each patch of not-sky in the sky part, filled out from one small pixel to the ones joined to it
      nSpots = 0;
      for (let y0 = 1; y0 < top - 1; y0++) for (let x0 = 1; x0 < W - 1; x0++) {
        const i0 = y0 * W + x0; if (sky[i0] || seen[i0]) continue;
        let sp = 0, n = 0, inside = true, x1 = x0, x2 = x0, y1 = y0, y2 = y0;
        stack[sp++] = i0; seen[i0] = 1;
        while (sp > 0) {
          const i = stack[--sp], x = i % W, y = (i / W) | 0;
          if (n < PATCH_MAX) comp[n] = i; n++;
          if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y;
          if (x === 0 || x === W - 1 || y === 0 || y >= top - 1) { inside = false; } /* (it reaches the edge of the sky part: not sky on all sides) */
          if (x > 0 && !sky[i - 1] && !seen[i - 1] && y < top) { seen[i - 1] = 1; stack[sp++] = i - 1; }
          if (x < W - 1 && !sky[i + 1] && !seen[i + 1] && y < top) { seen[i + 1] = 1; stack[sp++] = i + 1; }
          if (y > 0 && !sky[i - W] && !seen[i - W]) { seen[i - W] = 1; stack[sp++] = i - W; }
          if (y < top - 1 && !sky[i + W] && !seen[i + W]) { seen[i + W] = 1; stack[sp++] = i + W; }
        }
        if (!inside || n > PATCH_MAX || nSpots >= MAX) continue;
        // the ring of sky round the patch, one small pixel out from the box that holds it: all of it must be sky
        let sum = 0, cnt = 0, ringOk = true;
        for (let y = y1 - 1; y <= y2 + 1 && ringOk; y++) for (let x = x1 - 1; x <= x2 + 1; x++) {
          if (y !== y1 - 1 && y !== y2 + 1 && x !== x1 - 1 && x !== x2 + 1) continue;
          const i = y * W + x; if (!sky[i]) { ringOk = false; break; } sum += lum[i]; cnt++;
        }
        if (!ringOk || !cnt) continue;
        const ring = sum / cnt, cut = ring - DARKER;
        // the spot itself: the small pixels of the patch clearly darker than that ring (the rest is its soft edge)
        let a = 0, wx = 0, wy = 0, wt = 0, darkest = 255, sx1 = W, sx2 = -1, sy1 = H, sy2 = -1;
        for (let k = 0; k < n; k++) {
          const i = comp[k], v = lum[i]; if (v > cut) continue;
          const x = i % W, y = (i / W) | 0, wgt = ring - v; /* (darker pixels pull the centre harder) */
          a++; wx += (x + 0.5) * wgt; wy += (y + 0.5) * wgt; wt += wgt; if (v < darkest) darkest = v;
          if (x < sx1) sx1 = x; if (x > sx2) sx2 = x; if (y < sy1) sy1 = y; if (y > sy2) sy2 = y;
        }
        if (a < AREA_MIN || a > AREA_MAX || wt <= 0) continue;
        const s = spots[nSpots++]; s.x = wx / wt; s.y = wy / wt; s.bw = sx2 - sx1 + 1; s.bh = sy2 - sy1 + 1; s.contrast = ring - darkest; s.track = -1;
      }
    };
    // each spot to the nearest spot followed from the last looks (the closest pairs first, so two near spots do not swap)
    const follow = () => {
      for (let t = 0; t < MAX; t++) tracks[t].used = false;
      for (;;) {
        let best = MATCH * MATCH, bs = -1, bt = -1;
        for (let s = 0; s < nSpots; s++) {
          if (spots[s].track >= 0) continue;
          for (let t = 0; t < MAX; t++) {
            const T = tracks[t]; if (!T.live || T.used) continue;
            const dx = spots[s].x - T.hx[T.head], dy = spots[s].y - T.hy[T.head], d = dx * dx + dy * dy;
            if (d <= best) { best = d; bs = s; bt = t; }
          }
        }
        if (bs < 0) break;
        const T = tracks[bt]; T.used = true; spots[bs].track = bt;
        T.head = (T.head + 1) % (BACK + 1); T.hx[T.head] = spots[bs].x; T.hy[T.head] = spots[bs].y; T.held++;
      }
      // a followed spot not seen this look is let go; a new spot starts to be followed
      for (let t = 0; t < MAX; t++) if (tracks[t].live && !tracks[t].used) tracks[t].live = false;
      for (let s = 0; s < nSpots; s++) {
        if (spots[s].track >= 0) continue;
        for (let t = 0; t < MAX; t++) {
          const T = tracks[t]; if (T.live) continue;
          T.live = true; T.used = true; T.held = 1; T.head = 0; T.hx[0] = spots[s].x; T.hy[0] = spots[s].y; spots[s].track = t; break;
        }
      }
    };
    S.look = (source, nowMs, near) => {
      const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
      out.length = 0; S.looks++;
      try {
        const sw = (source && (source.videoWidth || source.width)) || 0, sh = (source && (source.videoHeight || source.height)) || 0;
        if (!(sw > 0 && sh > 0) || !fit(sw, sh)) return out; /* (no picture yet: nothing to find, and nothing thrown) */
        cx2.drawImage(source, 0, 0, W, H);
        findSpots(); follow();
        for (let s = 0; s < nSpots && out.length < MAX; s++) {
          const sp = spots[s], T = tracks[sp.track]; if (!T) continue;
          const kept = !!near && near.cx >= 0 && near.cx <= 1 && Math.hypot(sp.x - near.cx * W, sp.y - near.cy * H) <= MATCH; /* (where the one followed should be) */
          if (!kept) {
            if (T.held < 2) continue; /* (seen once only: it cannot have moved yet) */
            const back = Math.min(BACK, T.held - 1), old = (T.head - back + BACK + 1) % (BACK + 1);
            const dx = T.hx[T.head] - T.hx[old], dy = T.hy[T.head] - T.hy[old];
            if (dx * dx + dy * dy < MOVED * MOVED) continue; /* (still: a mark on the lens, or something not flying) */
          }
          const c = Math.min(1, Math.max(0, (sp.contrast - DARKER) / 75)), held = Math.max(0, Math.min(1, (T.held - 2) / 6));
          const g = pool[out.length];
          g.score = Math.min(0.95, 0.3 + 0.4 * c + 0.25 * held); /* (clearer and longer held, more sure; never quite sure) */
          g.cx = sp.x / W; g.cy = sp.y / H;
          g.w = Math.max(0.03, (sp.bw + 2) / W); g.h = Math.max(0.03, (sp.bh + 2) / H);
          g.x = g.cx - g.w / 2; g.y = g.cy - g.h / 2;
          out.push(g);
        }
        S.found += out.length;
      } catch (e) {
        out.length = 0; /* (a picture the browser will not let us read, or one not ready: an empty list, never a fault) */
      } finally {
        S.ms = (typeof performance !== 'undefined' ? performance.now() : Date.now()) - t0;
      }
      return out;
    };
    return S;
  };
  // ---------- the self-test: a bot runs the app on this phone and measures it (2.95.0) ----------
  // (The owner: "use part of my VR for the simulation and the other for a bot on the simulation instead of just relying
  // on my cpu". The checks run on a cloud computer that draws in software; this runs on the phone itself, with its own
  // graphics chip, so its figures are the real device's.) A bot goes through a list of steps (a scene, a window, a
  // simulation), each for a set time, and while each runs it counts the pictures the phone draws: how many a second,
  // how many came late (over 25 ms), and the longest gap. It never turns the view (on a phone the view follows the head's
  // sensors alone); it opens things in front of you, the way a person's buttons do.
  //   const T = VRE.selftest()
  //   T.run(steps, { fast })   steps: [{ name, ms, start(), end(), extra() }], each start and end may return a promise;
  //                            extra() gives a few words of its own figures. fast: each step a quarter of a second (checks)
  //   T.running, T.at (the step now, from 0), T.results [{ name, fps, late, worst, extra, err }], T.lines(), T.stop()
  // The frame meter keeps only counts, so nothing is made for each picture.
  VRE.selftest = function () {
    const T = { running: false, at: -1, total: 0, results: [], when: '', stopped: false };
    const M = { on: false, n: 0, sum: 0, late: 0, worst: 0, last: 0 };
    const tick = (t) => {
      if (!M.on) return;
      if (M.last) { const g = t - M.last; M.n++; M.sum += g; if (g > 25) M.late++; if (g > M.worst) M.worst = g; }
      M.last = t; requestAnimationFrame(tick);
    };
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    T.stop = () => { T.stopped = true; };
    T.run = async (steps, o) => {
      if (T.running) return T.results;
      o = o || {}; T.running = true; T.stopped = false; T.results = []; T.total = steps.length; T.when = new Date().toISOString().slice(0, 16).replace('T', ' ');
      for (let i = 0; i < steps.length && !T.stopped; i++) {
        const s = steps[i], r = { name: s.name, fps: 0, late: 0, worst: 0, extra: '', err: '' };
        T.at = i;
        try { if (s.start) await s.start(); } catch (e) { r.err = String((e && e.message) || e).slice(0, 80); }
        await wait(o.fast ? 60 : 400); /* (the first pictures after opening something are not counted: loading is not drawing) */
        M.n = M.sum = M.late = M.worst = M.last = 0; M.on = true; requestAnimationFrame(tick);
        await wait(o.fast ? 250 : s.ms || 3000);
        M.on = false;
        r.fps = M.sum > 0 ? Math.round((1000 * M.n) / M.sum) : 0; r.late = M.n ? Math.round((100 * M.late) / M.n) : 0; r.worst = Math.round(M.worst);
        try { if (s.extra) r.extra = String(s.extra() || ''); } catch (e) {}
        try { if (s.end) await s.end(); } catch (e) { r.err = r.err || String((e && e.message) || e).slice(0, 80); }
        T.results.push(r);
      }
      T.running = false; T.at = -1;
      return T.results;
    };
    T.lines = () => (T.results.length ? ['Self-test (' + T.when + ', ' + T.results.length + ' steps' + (T.stopped ? ', stopped early' : '') + '):'].concat(T.results.map((r) => '  ' + r.name + ': ' + r.fps + ' pictures a second, ' + r.late + '% late, worst gap ' + r.worst + ' ms' + (r.extra ? '; ' + r.extra : '') + (r.err ? '; ERROR ' + r.err : ''))) : ['Self-test: not run']);
    return T;
  };
  // ---------- BirdTrack 0.7.0: the sky tracker, from the Bird-Tracking repository (made by scripts/sync-birdtrack.cjs; do not edit here) ----------
  // Finds small things in the sky in camera pictures, allowing for the camera's own turn, and follows each with a Kalman filter.
  // Used by part 43 (VRE.birds, Follow: drones). Its own description and checks are in that repository.
  {
    const self = {}, module = undefined; // (so the library hands itself to VRE.BirdTrack and to nothing else)
    /* BirdTrack: finding and following small things in the sky from a moving camera. No dependencies: it runs in a web page,
     * a worker or Node. It does not need VR Portal or three.js.
     *
     *   const bt = BirdTrack.create({ across: 100, aspect: 9 / 16, lead: 1 })
     *   bt.head(timeMs, q)         the camera's turn at a moment, as a quaternion {x, y, z, w} (from the phone's motion
     *                              sensor or a headset), as often as it is known. The camera looks along -z, x right, y up.
     *   bt.frame(picture, timeMs, extra)  extra (0.4.0): an outside recogniser's sightings of this picture, if any,
     *                              [{ cx, cy, w, h, score, name }] in parts of the picture; they are merged with the tracker's own.
     *   bt.frame(picture, timeMs)  a camera picture as it arrives: a video, a canvas or an image in a browser, or anywhere
     *                              { width, height, data } with one brightness (0..255) or four (RGBA) values a pixel.
     *                              Gives the targets (below).
     *   bt.targets(timeMs)         the targets followed, judged at any moment:
     *                              [{ id, dir: [x, y, z] (the direction to its centre), velocity: { across, up } and
     *                                 acceleration: { across, up } (degrees a second, and a second per second, on the sky round
     *                                 it), speed, ahead: [x, y, z] (where it will be in `lead` seconds), hits, sure, age (s) }]
     *   bt.at(id, timeMs)          where target id is judged to be at any moment (a direction), now or ahead
     *   bt.toPicture(dir, timeMs)  where a direction falls in the camera's picture now: { cx, cy } in parts of it, or null
     *   bt.calibration             { across, delayMs, learnt }: the lens's width and the camera's delay as learnt from the
     *                              pictures. bt.calibration = saved puts back what was learnt before (keep it per device).
     *
     * How it works:
     *  1. Each picture is shrunk to 320 brightness values across.
     *  2. The last picture is turned by however much the camera turned in between, read at the moments the two pictures
     *     were taken (the arrival time less the camera's delay). The sky, trees and houses then line up again. A pixel that
     *     has become clearly darker than the last picture anywhere close by, where that picture was plain (not an edge), has
     *     had something dark move into it. Such pixels in small patches are sightings; each is placed by the darkness-weighted
     *     middle of its patch.
     *  3. Each sighting is turned into a direction in the room, with the camera's turn at the picture's moment.
     *  4. Each target is a centre point with two vectors starting from it, velocity and acceleration, kept by a Kalman
     *     filter on the sky laid flat round it. A sighting goes to the target whose predicted centre is nearest, within a
     *     gate that widens with its speed and uncertainty. A sighting no target claims starts a new one, believed after 3.
     *     A target not seen for 1.2 s is dropped.
     *  5. Whenever the camera turns, the lens width and the delay are tried in pairs on the picture's edges (a treeline, a
     *     cloud's rim): the pair that lines the pictures up best is learnt. The delay shows only when the turning speed
     *     changes (at a steady speed the turn between two pictures is the same whatever the delay); a head's turning does.
     *  6. A dark spot where a target is expected is kept even if it did not move, so a hovering drone, once found, is held.
     *  7. Faint changes (half the usual darkening) are sightings too; a target that starts from them is believed only after
     *     5 sightings on a steady path (its sightings fall within 0.6 degrees of where it expected them).
     *  8. Still things: a small sharp dark spot with plain sky round it that stays at one place in the sky for 4 looks over
     *     0.75 s while the camera turns (so it crosses the picture) is in the world, not on the lens: it starts a target
     *     even though it never moved (a hovering drone). Options stills and faintSightings turn 7 and 8 off.
     *     Faint sightings and still things count only above the horizon (minElevation, 2 degrees): the camera's turn says
     *     which way is up (y up). Ordinary moving sightings count anywhere.
     * 11. Several methods at once (0.4.0): the motion finder, a spot finder (every small dark spot on plain sky, moving or
     *     not) and any outside recogniser's boxes (frame's extra). Sightings of the same thing by more than one are merged
     *     (place from the most precise, surer, named), count twice towards belief, and each target says which methods saw it
     *     (methods) and what it was called most (name). A target seen by the spot finder alone is believed once it has moved
     *     1 degree in the sky. Option spots turns the spot finder off.
     * 14. The graphics chip (0.7.0): in the background worker, with WebGPU, the heaviest step (each pixel lined up with the
     *     last picture and compared) is done on the graphics chip, with the same answer; bt.gpu says where it was done.
     *     Option gpu: false keeps it on the processor.
     * 13. A background thread (0.6.0): BirdTrack.worker(o) has the same calls but does its looking in a Web Worker, so the
     *     page's drawing never waits for a look; a picture that comes while a look is still being worked out is let go.
     * 12. The turn put right from the pictures (0.5.0): the motion sensor's turn between two pictures is corrected by the
     *     small extra turn that best lines up the sky's edges (up to about 1 degree), when that is clearly better. Option
     *     refine: false turns it off; bt.turnFix says what it did. (Steadying the head's turn itself the same way was tried
     *     and measured worse in the simulator, so sightings are still placed with the sensor's own reading.)
     * 10. Matching (0.3.0): each target's window grows with how far it can have gone (its speed, or any plausible speed up
     *     to maxRate degrees a second while it is new); pairs are scored as a share of the window; believed targets choose
     *     first; a target lost in the last 2 s takes back a sighting just where it should be.
     *  9. A mark on the lens: a target whose sightings stay at the very same place in the picture while the camera turns is
     *     on the lens, not in the sky, and is never believed.
     * The picture is shrunk to 640 values across by default (width): a 4-pixel target is then a quarter of a value, not a
     * sixteenth, and still stands out.
     */
    (function (root, factory) { const api = factory(); api.source = factory.toString(); /* (its own text, so BirdTrack.worker can start a copy in a background thread) */ if (typeof module === 'object' && module.exports) module.exports = api; else root.BirdTrack = api; })(typeof self !== 'undefined' ? self : this, function () {
      'use strict';
      const D = Math.PI / 180;
      // ---------- vectors [x, y, z] and quaternions { x, y, z, w } ----------
      const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
      const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
      const norm = (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
      const angle = (a, b) => Math.acos(Math.max(-1, Math.min(1, dot(a, b) / (Math.hypot(...a) * Math.hypot(...b)))));
      const qmul = (a, b) => ({ w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z, x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y, y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x, z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w });
      const qinv = (q) => ({ x: -q.x, y: -q.y, z: -q.z, w: q.w });
      const qrot = (q, v) => { const p = qmul(qmul(q, { x: v[0], y: v[1], z: v[2], w: 0 }), qinv(q)); return [p.x, p.y, p.z]; };
      const qmat = (q) => { const { x, y, z, w } = q; return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), 2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), 2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y)]; };
      const slerp = (a, b, t) => { let c = a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w, s = 1; if (c < 0) { c = -c; s = -1; } if (c > 0.9995) { const r = { x: a.x + (s * b.x - a.x) * t, y: a.y + (s * b.y - a.y) * t, z: a.z + (s * b.z - a.z) * t, w: a.w + (s * b.w - a.w) * t }, l = Math.hypot(r.x, r.y, r.z, r.w); return { x: r.x / l, y: r.y / l, z: r.z / l, w: r.w / l }; }
        const th = Math.acos(c), sa = Math.sin((1 - t) * th) / Math.sin(th), sb = (s * Math.sin(t * th)) / Math.sin(th); return { x: a.x * sa + b.x * sb, y: a.y * sa + b.y * sb, z: a.z * sa + b.z * sb, w: a.w * sa + b.w * sb }; };
      const ID = { x: 0, y: 0, z: 0, w: 1 };

      // ---------- the camera's turn over time: kept for 4 s, read at any moment between ----------
      function HeadHistory() {
        const T = [], Q = [];
        return {
          push(t, q) { if (T.length && t <= T[T.length - 1]) return; T.push(t); Q.push({ x: q.x, y: q.y, z: q.z, w: q.w }); while (T.length > 2 && t - T[0] > 4000) { T.shift(); Q.shift(); } },
          at(t) { const n = T.length; if (!n) return ID; if (t <= T[0]) return Q[0]; if (t >= T[n - 1]) return Q[n - 1]; let lo = 0, hi = n - 1; while (hi - lo > 1) { const m = (lo + hi) >> 1; if (T[m] <= t) lo = m; else hi = m; } return slerp(Q[lo], Q[hi], (t - T[lo]) / (T[hi] - T[lo])); },
          get n() { return T.length; },
        };
      }

      // ---------- the camera: a direction from a place in the picture, and back ----------
      const camK = (across) => 2 * Math.tan((across * D) / 2);
      const dirFromPic = (cx, cy, q, across, aspect) => { const k = camK(across); return norm(qrot(q, [(cx - 0.5) * k, (0.5 - cy) * k * aspect, -1])); };
      const picFromDir = (dir, q, across, aspect) => { const c = qrot(qinv(q), dir); if (c[2] > -1e-3) return null; const k = camK(across); return { cx: c[0] / -c[2] / k + 0.5, cy: 0.5 - c[1] / -c[2] / (k * aspect) }; };

      // ---------- a picture as brightness, W values across ----------
      function Shrinker(W) {
        let cv = null, g = null;
        return function (src) {
          if (src && src.lum && src.W === W) return src; // (already shrunk, as the background worker is given it)
          const sw = src.videoWidth || src.width, sh = src.videoHeight || src.height; if (!(sw > 0 && sh > 0)) return null;
          const H = Math.max(8, Math.round((W * sh) / sw)), lum = new Uint8Array(W * H);
          if (src.data && !(src.getContext)) { // plain numbers: one brightness or RGBA a pixel, averaged into each small pixel
            const ch = src.data.length >= sw * sh * 4 ? 4 : 1, sum = new Float64Array(W * H), cnt = new Float64Array(W * H);
            for (let y = 0; y < sh; y++) { const ty = Math.min(H - 1, Math.floor((y * H) / sh)); for (let x = 0; x < sw; x++) { const tx = Math.min(W - 1, Math.floor((x * W) / sw)), i = (y * sw + x) * ch, l = ch === 4 ? (src.data[i] * 77 + src.data[i + 1] * 150 + src.data[i + 2] * 29) >> 8 : src.data[i]; sum[ty * W + tx] += l; cnt[ty * W + tx]++; } }
            for (let i = 0; i < W * H; i++) lum[i] = cnt[i] ? Math.round(sum[i] / cnt[i]) : 0;
            return { lum, W, H };
          }
          if (!cv) { cv = typeof OffscreenCanvas !== 'undefined' ? new OffscreenCanvas(W, H) : document.createElement('canvas'); g = cv.getContext('2d', { willReadFrequently: true }); }
          if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
          g.drawImage(src, 0, 0, W, H); const px = g.getImageData(0, 0, W, H).data;
          for (let i = 0, j = 0; i < W * H; i++, j += 4) lum[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8;
          return { lum, W, H };
        };
      }

      // ---------- the motion finder, with the lens and delay learnt from the pictures ----------
      function MotionFinder(o) {
        const DARKER = o.darker || 20, FAINT = o.faint || (o.faintSightings === false ? DARKER : 10), EDGE = o.edge || 30, AREA_MAX = o.areaMax || 60, MAX = 12;
        // the widths tried: round the starting guess, from 0.7 to 1.3 times it (0.4.1; it was 90 to 124 degrees, which suits an
        // ultra-wide camera on its side but not a phone's main camera held upright, about 40 degrees across)
        const LAGS = [], ACROSS = [], A0 = Math.max(20, Math.min(150, o.across || 100)), STEP = Math.max(1, Math.round(A0 / 50)); for (let l = 0; l <= 150; l += 10) LAGS.push(l); for (let a = Math.round(A0 * 0.7); a <= Math.round(A0 * 1.3); a += STEP) ACROSS.push(a);
        const CAL_MIN = 6, score = new Float64Array(LAGS.length * ACROSS.length), cal = { across: o.across, delayMs: o.delayMs || 0, learnt: false, pairs: 0 };
        let prev = null, prevT = 0, mask = null, diff = null, stack = null, sumI = null, W = 0, H = 0;
        const samp = new Int32Array(1500);
        const bil = (img, x, y) => { const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, i = y0 * W + x0; return img[i] * (1 - fx) * (1 - fy) + img[i + 1] * fx * (1 - fy) + img[i + W] * (1 - fx) * fy + img[i + W + 1] * fx * fy; };
        const rel = (qc, qp) => qmat(qmul(qinv(qp), qc)); // a ray of this picture, in the last picture's camera
        function learn(cur, t, headAt, aspect) {
          const qa = headAt(t - 60), qb = headAt(prevT - 60), turn = 2 * Math.acos(Math.min(1, Math.abs(qa.x * qb.x + qa.y * qb.y + qa.z * qb.z + qa.w * qb.w)));
          if (turn < 1.5 * D) return;
          let n = 0; for (let y = 2; y < H - 2 && n < samp.length; y++) for (let x = 2 + (y & 1); x < W - 2 && n < samp.length; x += 2) { const i = y * W + x, gx = cur[i + 1] - cur[i - 1], gy = cur[i + W] - cur[i - W]; if (gx * gx + gy * gy > 400) samp[n++] = i; }
          if (n < 150) return;
          for (let li = 0; li < LAGS.length; li++) { const R = rel(headAt(t - LAGS[li]), headAt(prevT - LAGS[li]));
            for (let ai = 0; ai < ACROSS.length; ai++) { const k = camK(ACROSS[ai]); let sum = 0, cnt = 0;
              for (let s = 0; s < n; s++) { const i = samp[s], x = i % W, y = (i / W) | 0, rx = ((x + 0.5) / W - 0.5) * k, ry = (0.5 - (y + 0.5) / H) * k * aspect;
                const ax = R[0] * rx + R[1] * ry - R[2], ay = R[3] * rx + R[4] * ry - R[5], az = R[6] * rx + R[7] * ry - R[8]; if (az > -1e-3) continue;
                const px = (ax / -az / k + 0.5) * W - 0.5, py = (0.5 - ay / -az / (k * aspect)) * H - 0.5; if (px < 0 || py < 0 || px >= W - 1 || py >= H - 1) continue;
                sum += Math.abs(cur[i] - bil(prev, px, py)); cnt++; }
              score[li * ACROSS.length + ai] += cnt > n / 2 ? sum / cnt : 60; } }
          cal.pairs++; let best = 0; for (let c = 1; c < score.length; c++) if (score[c] < score[best]) best = c;
          if (cal.pairs >= CAL_MIN) { cal.delayMs = LAGS[Math.floor(best / ACROSS.length)]; cal.across = ACROSS[best % ACROSS.length]; cal.learnt = true; }
        }
        // (0.5.0) the turn between two pictures, put right from the pictures themselves. The motion sensor's turn is a little off
        // (a reading stamped a few milliseconds early or late, a slow drift), and then the sky's edges (clouds, a treeline) do not
        // line up and the finder must skip them or mistake them. Small extra turns, across and up, are tried on the edges of this
        // picture (2 small pixels apart up to 6 either way, then 1 round the best), and the one that lines them up best is used,
        // if it is clearly better than none. Too few edges (a plain sky): nothing to put right, and nothing to mistake.
        const fixSamp = new Int32Array(1200), fix = { across: 0, up: 0, used: 0, tried: 0, ok: false, a: 0, b: 0 };
        const mul3 = (A, B) => [0, 1, 2].flatMap((r) => [0, 1, 2].map((c) => A[r * 3] * B[c] + A[r * 3 + 1] * B[3 + c] + A[r * 3 + 2] * B[6 + c]));
        const small = (a, b) => { const ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b); return mul3([ca, 0, sa, 0, 1, 0, -sa, 0, ca], [1, 0, 0, 0, cb, -sb, 0, sb, cb]); }; // (a turn about the camera's up, then about its across)
        function refine(cur, R, k, aspect) {
          let n = 0; for (let y = 3; y < H - 3 && n < fixSamp.length; y += 2) for (let x = 3 + ((y >> 1) & 1); x < W - 3 && n < fixSamp.length; x += 2) { const i = y * W + x, gx = cur[i + 1] - cur[i - 1], gy = cur[i + W] - cur[i - W]; if (gx * gx + gy * gy > 100) fixSamp[n++] = i; }
          fix.tried++; fix.ok = false; fix.a = fix.b = 0; if (n < 120) return R;
          const cost = (M) => { let sum = 0, cnt = 0; for (let s = 0; s < n; s++) { const i = fixSamp[s], x = i % W, y = (i / W) | 0, rx = ((x + 0.5) / W - 0.5) * k, ry = (0.5 - (y + 0.5) / H) * k * aspect;
              const ax = M[0] * rx + M[1] * ry - M[2], ay = M[3] * rx + M[4] * ry - M[5], az = M[6] * rx + M[7] * ry - M[8]; if (az > -1e-3) continue;
              const px = (ax / -az / k + 0.5) * W - 0.5, py = (0.5 - ay / -az / (k * aspect)) * H - 0.5; if (px < 0 || py < 0 || px >= W - 1 || py >= H - 1) continue;
              sum += Math.abs(cur[i] - bil(prev, px, py)); cnt++; } return cnt > n / 2 ? sum / cnt : 1e9; };
          const px1 = Math.atan(k / W), base = cost(R); let best = base, bi = 0, bj = 0;
          for (let i = -6; i <= 6; i += 2) for (let j = -6; j <= 6; j += 2) { if (!i && !j) continue; const c = cost(mul3(small(i * px1, j * px1), R)); if (c < best) { best = c; bi = i; bj = j; } }
          const ci = bi, cj = bj, C = {}; C[ci + ',' + cj] = best; for (let i = ci - 1; i <= ci + 1; i++) for (let j = cj - 1; j <= cj + 1; j++) { if (i === ci && j === cj) continue; const c = !i && !j ? base : cost(mul3(small(i * px1, j * px1), R)); C[i + ',' + j] = c; if (c < best) { best = c; bi = i; bj = j; } }
          fix.ok = true; // (there were edges enough to measure the turn from the pictures)
          if (best > base * 0.95 || (!bi && !bj)) { fix.across = fix.up = 0; fix.a = fix.b = 0; return R; } // (not clearly better: the sensor's turn is kept)
          // a part of a small pixel, from the costs either side of the best (a parabola through three), where all three were measured
          const sub = (m, c0, p) => (m == null || p == null || m + p - 2 * c0 <= 0 ? 0 : Math.max(-0.5, Math.min(0.5, (m - p) / (2 * (m + p - 2 * c0)))));
          const fa = bi + sub(C[(bi - 1) + ',' + bj], best, C[(bi + 1) + ',' + bj]), fb = bj + sub(C[bi + ',' + (bj - 1)], best, C[bi + ',' + (bj + 1)]);
          fix.used++; fix.a = fa * px1; fix.b = fb * px1; fix.across = fix.a / D; fix.up = fix.b / D; return mul3(small(fix.a, fix.b), R);
        }
        function restore(saved) { if (!saved || !saved.learnt) return; const near = (L, v) => L.reduce((b, x, i) => (Math.abs(x - v) < Math.abs(L[b] - v) ? i : b), 0), li = near(LAGS, saved.delayMs), ai = near(ACROSS, saved.across); if (Math.abs(ACROSS[ai] - saved.across) > 4 || Math.abs(LAGS[li] - saved.delayMs) > 10) return; /* (the nearest width and delay on the lists; a calibration far outside them is not used) */ score.fill(30); score[li * ACROSS.length + ai] = 0; Object.assign(cal, { across: ACROSS[ai], delayMs: LAGS[li], learnt: true, pairs: CAL_MIN }); }
        // a look in three steps (0.7.0), so the middle one, the heaviest, can be done on the graphics chip: start (learning the
        // camera, the turn between the pictures, put right), mark (each pixel lined up and compared: the processor's own, below),
        // end (the marked pixels gathered into sightings, still spots where a target is expected, and this picture kept)
        function start(pic, t, headAt, aspect) {
          const cur = pic.lum;
          if (W !== pic.W || H !== pic.H) { W = pic.W; H = pic.H; prev = null; mask = new Uint8Array(W * H); diff = new Uint8Array(W * H); stack = new Int32Array(W * H); sumI = new Float64Array((W + 1) * (H + 1)); }
          if (prev && o.learn !== false) learn(cur, t, headAt, aspect);
          if (!prev) return { cur, t, first: true };
          const k = camK(cal.across), R0 = rel(headAt(t - cal.delayMs), headAt(prevT - cal.delayMs)), R = o.refine === false ? R0 : refine(cur, R0, k, aspect), NB = Math.max(1, Math.round(W / 320)); /* (NB: how far round the lined-up place the last picture is searched; the same angle, 1 pixel of 320, at any width) */
          return { cur, prev, t, k, R, NB, W, H, aspect, EDGE, FAINT };
        }
        function mark(c) {
          const { cur, k, R, NB, aspect } = c; let n = 0; mask.fill(0);
            for (let y = 1; y < H - 1; y++) { const ry = (0.5 - (y + 0.5) / H) * k * aspect;
              for (let x = 1; x < W - 1; x++) { const rx = ((x + 0.5) / W - 0.5) * k, ax = R[0] * rx + R[1] * ry - R[2], ay = R[3] * rx + R[4] * ry - R[5], az = R[6] * rx + R[7] * ry - R[8]; if (az > -1e-3) continue;
                const ix = Math.round((ax / -az / k + 0.5) * W - 0.5), iy = Math.round((0.5 - ay / -az / (k * aspect)) * H - 0.5); if (ix < NB || iy < NB || ix >= W - NB || iy >= H - NB) continue;
                let lo = 255, hi = 0; for (let dy = -NB; dy <= NB; dy++) for (let dx = -NB; dx <= NB; dx++) { const p = prev[(iy + dy) * W + ix + dx]; if (p < lo) lo = p; if (p > hi) hi = p; }
                if (hi - lo > EDGE) continue; const i = y * W + x, dd = lo - cur[i]; if (dd > FAINT) { mask[i] = 1; diff[i] = dd; n++; } } }
          return n;
        }
        // the graphics chip's answer put where mark would have put its own: diff from it, mask where it is not 0
        function marked(d) { let n = 0; for (let i = 0; i < d.length; i++) { const v = d[i]; diff[i] = v; mask[i] = v ? 1 : 0; if (v) n++; } return n; }
        function end(c, n, near) {
          const cur = c.cur, out = [], t = c.t;
          if (!c.first && n) for (let i0 = 0; i0 < W * H && out.length < MAX; i0++) { if (mask[i0] !== 1) continue;
              let sp = 0, a = 0, x1 = W, x2 = -1, y1 = H, y2 = -1, wx = 0, wy = 0, wt = 0, top = 0; stack[sp++] = i0; mask[i0] = 2;
              while (sp) { const i = stack[--sp], x = i % W, y = (i / W) | 0, w = 255 - cur[i]; a++; if (diff[i] > top) top = diff[i]; wx += (x + 0.5) * w; wy += (y + 0.5) * w; wt += w; if (x < x1) x1 = x; if (x > x2) x2 = x; if (y < y1) y1 = y; if (y > y2) y2 = y;
                for (const d of [-1, 1, -W, W, -W - 1, -W + 1, W - 1, W + 1]) { const j = i + d; if (j >= 0 && j < W * H && mask[j] === 1) { mask[j] = 2; stack[sp++] = j; } } }
              if (a > AREA_MAX || wt <= 0) continue;
              out.push({ cx: wx / wt / W, cy: wy / wt / H, w: (x2 - x1 + 1) / W, h: (y2 - y1 + 1) / H, score: Math.min(0.9, 0.45 + a * 0.03) * (top > DARKER ? 1 : 0.6), moved: true, faint: top <= DARKER }); }
          // a still dark spot with plain sky round it, where a target is expected: kept (a hovering drone)
          (near || []).forEach((nr) => { if (out.some((s) => Math.hypot((s.cx - nr.cx) * W, (s.cy - nr.cy) * H) < 6)) return;
            const nx = Math.round(nr.cx * W), ny = Math.round(nr.cy * H), vals = []; let best = 255, bx = -1, by = -1, edge = false;
            for (let y = ny - 6; y <= ny + 6; y++) for (let x = nx - 6; x <= nx + 6; x++) { if (x < 0 || y < 0 || x >= W || y >= H) continue; const l = cur[y * W + x]; vals.push(l); if (l < best) { best = l; bx = x; by = y; } }
            if (vals.length < 100) return; vals.sort((p, q) => p - q); const med = vals[vals.length >> 1];
            for (let i = -6; i <= 6 && !edge; i++) for (const [x, y] of [[nx + i, ny - 6], [nx + i, ny + 6], [nx - 6, ny + i], [nx + 6, ny + i]]) if (x >= 0 && y >= 0 && x < W && y < H && cur[y * W + x] < med - 25) edge = true;
            const dark = vals.filter((l) => l < med - 25).length;
            if (med >= 100 && dark >= 1 && dark <= 12 && !edge && med - best > 25) out.push({ cx: (bx + 0.5) / W, cy: (by + 0.5) / H, w: 2 / W, h: 2 / H, score: 0.5, moved: false }); });
          prev = cur.slice(); prevT = t; return out;
        }
        const look = (pic, t, headAt, aspect, near) => { const c = start(pic, t, headAt, aspect); return end(c, c.first ? 0 : mark(c), near); };
        // small sharp dark spots with plain bright sky all round them, anywhere in the picture (moving or not); the tracker
        // decides which are real by whether they stay put in the sky while the camera turns
        function spots(pic) {
          const cur = pic.lum, R = 4, R2 = 7, out = [], S = sumI, cnt = new Map();
          for (let y = 0; y < H; y++) { let row = 0; for (let x = 0; x < W; x++) { row += cur[y * W + x]; S[(y + 1) * (W + 1) + x + 1] = S[y * (W + 1) + x + 1] + row; } }
          const box = (x, y, r) => { const a = Math.max(0, x - r), b = Math.max(0, y - r), c = Math.min(W, x + r + 1), d = Math.min(H, y + r + 1); return (S[d * (W + 1) + c] - S[b * (W + 1) + c] - S[d * (W + 1) + a] + S[b * (W + 1) + a]) / ((c - a) * (d - b)); };
          for (let y = R2; y < H - R2 && out.length < 16; y++) for (let x = R2; x < W - R2 && out.length < 16; x++) {
            const l = cur[y * W + x]; if (l > cur[y * W + x - 1] || l > cur[y * W + x + 1] || l > cur[(y - 1) * W + x] || l > cur[(y + 1) * W + x]) continue; // (the darkest of its neighbours)
            const m = box(x, y, R2); if (m < 100 || m - l < 25) continue;
            // plain round it: the ring of the 15 by 15 square outside the middle 7 by 7 has nothing much darker than the sky
            let ok = true; for (let dy = -R2; dy <= R2 && ok; dy++) for (let dx = -R2; dx <= R2; dx++) { if (Math.abs(dx) <= R && Math.abs(dy) <= R) continue; if (cur[(y + dy) * W + x + dx] < m - 18) { ok = false; break; } }
            if (!ok) continue;
            let a = 0; for (let dy = -R; dy <= R; dy++) for (let dx = -R; dx <= R; dx++) if (cur[(y + dy) * W + x + dx] < m - 18) a++;
            if (a > 25) continue;
            const key = ((y / 3) | 0) * 1000 + ((x / 3) | 0); if (cnt.has(key)) continue; cnt.set(key, 1);
            out.push({ cx: (x + 0.5) / W, cy: (y + 0.5) / H, w: 3 / W, h: 3 / H, contrast: m - l });
          }
          return out;
        }
        return { look, start, mark, marked, end, spots, cal, restore, fix };
      }

      // ---------- a target: its centre and two vectors from it, kept by a Kalman filter ----------
      function Follower(o) {
        const Qj = o.q, SIG = o.sigmaDeg * D, TAU = o.tau, RECENTRE = Math.tan(20 * D);
        let r0 = null, e1 = null, e2 = null, X = null, P = null, tLast = 0;
        const basis = (d) => { r0 = norm(d); e1 = cross([0, 1, 0], r0); if (Math.hypot(...e1) < 1e-3) e1 = [1, 0, 0]; e1 = norm(e1); e2 = norm(cross(r0, e1)); };
        const flat = (d) => { const c = dot(d, r0); return c < 1e-3 ? null : [dot(d, e1) / c, dot(d, e2) / c]; };
        const round = (u, v) => norm([r0[0] + u * e1[0] + v * e2[0], r0[1] + u * e1[1] + v * e2[1], r0[2] + u * e1[2] + v * e2[2]]);
        const predict = (x, Pm, dt) => { const F = [[1, dt, dt * dt / 2], [0, 1, dt], [0, 0, 1]], d2 = dt * dt, d3 = d2 * dt, d4 = d3 * dt, d5 = d4 * dt, Qm = [[d5 / 20, d4 / 8, d3 / 6], [d4 / 8, d3 / 3, d2 / 2], [d3 / 6, d2 / 2, dt]];
          const xn = [x[0] + x[1] * dt + x[2] * d2 / 2, x[1] + x[2] * dt, x[2]], FP = F.map((r) => [0, 1, 2].map((j) => r[0] * Pm[0][j] + r[1] * Pm[1][j] + r[2] * Pm[2][j])), Pn = FP.map((r, i) => [0, 1, 2].map((j) => r[0] * F[j][0] + r[1] * F[j][1] + r[2] * F[j][2] + Qj * Qm[i][j])); return [xn, Pn]; };
        const update = (x, Pm, z, R) => { const S = Pm[0][0] + R, K = [Pm[0][0] / S, Pm[1][0] / S, Pm[2][0] / S], y = z - x[0]; return [[x[0] + K[0] * y, x[1] + K[1] * y, x[2] + K[2] * y], Pm.map((r, i) => r.map((v, j) => v - K[i] * Pm[0][j])), y]; };
        const start = () => [[0, 0, 0], [[SIG * SIG, 0, 0], [0, (40 * D) ** 2, 0], [0, 0, (40 * D) ** 2]]];
        const along = (x, s) => x[0] + x[1] * s + x[2] * (s > 0 ? TAU * TAU * (s / TAU - 1 + Math.exp(-s / TAU)) : s * s / 2);
        const F = {
          n: 0, last: -1e9, innov: 0, /* (innov: how far its sightings fall from where it expected them, smoothed: small on a steady path) */
          see(t, d, score) {
            if (F.n && t <= F.last) return; const R = (SIG * SIG) / Math.max(0.2, score || 1);
            if (!X) { basis(d); const a = start(), b = start(); X = [a[0], b[0]]; P = [a[1], b[1]]; }
            else { if (Math.hypot(X[0][0], X[1][0]) > RECENTRE) { const c = round(X[0][0], X[1][0]), ah = round(X[0][0] + X[0][1] * 0.1, X[1][0] + X[1][1] * 0.1); basis(c); const fa = flat(ah) || [0, 0]; X = [[0, fa[0] / 0.1, X[0][2]], [0, fa[1] / 0.1, X[1][2]]]; }
              const dt = Math.max(1e-3, t - tLast), pu = predict(X[0], P[0], dt), pv = predict(X[1], P[1], dt), z = flat(d);
              if (!z) { basis(d); const a = start(), b = start(); X = [a[0], b[0]]; P = [a[1], b[1]]; } else { const uu = update(pu[0], pu[1], z[0], R), vv = update(pv[0], pv[1], z[1], R); X = [uu[0], vv[0]]; P = [uu[1], vv[1]]; const miss = Math.hypot(uu[2], vv[2]); F.innov = F.n > 1 ? 0.6 * F.innov + 0.4 * miss : miss; } }
            tLast = t; F.n++; F.last = t;
          },
          at(t) { if (!X) return null; const s = Math.max(-1.5, Math.min(4, t - tLast)); return round(along(X[0], s), along(X[1], s)); },
          spread() { return X ? Math.sqrt(Math.max(P[0][0][0], P[1][0][0])) : 1; },
          vectors(t) { const s = Math.max(0, t - tLast), f = TAU * (1 - Math.exp(-s / TAU)), g = Math.exp(-s / TAU); return { velocity: { across: (X[0][1] + X[0][2] * f) / D, up: (X[1][1] + X[1][2] * f) / D }, acceleration: { across: (X[0][2] * g) / D, up: (X[1][2] * g) / D } }; },
          state() { return { r0, e1, e2, X, P, tLast, n: F.n, last: F.last, innov: F.innov }; }, /* (0.6.0: all it knows, to be sent from the background worker) */
          load(st) { r0 = st.r0; e1 = st.e1; e2 = st.e2; X = st.X; P = st.P; tLast = st.tLast; F.n = st.n; F.last = st.last; F.innov = st.innov; return F; },
        };
        return F;
      }

      // ---------- the tracker: pictures in, targets out ----------
      const DEFAULTS = { spots: true, maxRate: 40, minElevation: 2, stills: true, faintSightings: true, across: 100, aspect: 9 / 16, delayMs: 0, width: 640, lead: 1, coast: 1.2, confirm: 3, q: 0.05, tau: 0.8, sigmaDeg: 0.2, gateDeg: 3, learn: true, maxTargets: 6 };
      // a followed target as the user is told of it at time ts (s); the same for the tracker and for its background-worker form
      const describe = (k, ts, o) => { const v = k.f.vectors(ts), sp = Math.hypot(v.velocity.across, v.velocity.up);
        return { id: k.id, dir: k.f.at(ts), ahead: k.f.at(ts + o.lead), velocity: v.velocity, acceleration: v.acceleration, speed: sp, hits: k.hits, age: ts - k.f.last, size: k.size, methods: Object.assign({}, k.methods), name: Object.keys(k.names).sort((a, b) => k.names[b] - k.names[a])[0] || '', sure: Math.min(1, k.hits / 8) * (ts - k.f.last < 0.35 ? 1 : 0.5) }; };
      function create(o) {
        o = Object.assign({}, DEFAULTS, o || {});
        const heads = HeadHistory(), shrink = Shrinker(o.width), finder = MotionFinder(o), tracks = [], stills = [], lost = []; let nextId = 1, lastPic = null, lastSeen = [], lastRaw = [];
        // a mark on the lens: 6 sightings at the very same place in the picture (within half a pixel of 640) while the camera
        // turned more than 5 degrees. A target followed steadily by a head also stays nearly still in the picture, but a
        // person's following wanders by a pixel or more; a mark does not move at all. (A looser rule, 1.5 pixels over 3
        // sightings, threw away birds circling the person, which a head follows at a steady pace.)
        const onLens = (k) => { const P = k.pics; if (P.length < 2) return false; let spread = 0, turn = 0;
          for (let i = 0; i < P.length; i++) for (let j = i + 1; j < P.length; j++) { spread = Math.max(spread, Math.hypot(P[i][0] - P[j][0], (P[i][1] - P[j][1]) * o.aspect)); turn = Math.max(turn, angle(P[i][2], P[j][2])); }
          return spread < 0.5 / 640 && turn > (P.length < 6 ? 1.5 : 5) * D; }; /* (until 6 sightings, one that has not moved at all in the picture waits; at 6 it is a mark) */
        const ok = (k) => k.hits >= k.need && (!k.faintBorn || k.f.innov < 0.6 * D) && !onLens(k) && (!k.spotBorn || k.moved >= 1 * D); /* (a target born of the spot finder alone is believed only once it has moved 1 degree in the sky: a dark spot that never moves is a still thing, for the still-things rule) */
        const tally = (k, d) => { k.hits += d.methods.length > 1 ? 2 : 1; d.methods.forEach((m) => (k.methods[m] = (k.methods[m] || 0) + 1)); if (d.s.name) k.names[d.s.name] = (k.names[d.s.name] || 0) + 1; if (k.firstDir) k.moved = Math.max(k.moved || 0, angle(k.firstDir, d.dir)); if (d.s.still && k.spotBorn) { k.spotBorn = false; k.need = Math.min(k.need, k.hits); } }; /* (a still thing, shown to stay put in the sky while the camera turned, is believed though it never moved) */ /* (two methods agreeing count twice) */ /* (a target born of faint sightings is believed only once its path is steady) */
        const note = (k, d, fwd) => { const pos = d.spotPos || [d.s.cx, d.s.cy]; k.pics.push([pos[0], pos[1], fwd]); /* (the spot finder's place when it has one: whole pixels, so a mark on the lens shows as exactly still) */ if (k.pics.length > 8) k.pics.shift(); };
        const across = () => finder.cal.across, delay = () => finder.cal.delayMs;
        const bt = {
          head(t, q) { heads.push(t, q); },
          frame(src, t, extra, mk) { /* (mk, inside the background worker: the graphics chip's mark; then a promise is given back) */
            const pic = shrink(src); if (!pic) return bt.targets(t); lastPic = pic;
            const tp = t - delay(), qp = heads.at(tp), ts = tp / 1000;
            const near = tracks.filter((k) => ok(k) && ts - k.f.last < o.coast).map((k) => picFromDir(k.f.at(ts), qp, across(), o.aspect)).filter(Boolean);
            const c = finder.start(pic, t, (m) => heads.at(m), o.aspect);
            const rest = (n) => { const seen = finder.end(c, n, near);
            const qNow = qp, sky = Math.sin(o.minElevation * D), raw = seen.map((s) => ({ s, dir: dirFromPic(s.cx, s.cy, qNow, across(), o.aspect), methods: ['motion'] })).filter((d) => !d.s.faint || d.dir[1] > sky);
            const spotList = o.stills || o.spots ? finder.spots(pic) : []; /* (faint sightings only above the horizon: on the ground and the treeline a finer picture shows texture that shimmers) */
            // still things: a small dark spot that stays at one place in the sky while the camera turns is in the world (a mark on
            // the lens turns with the camera, so it does not stay put in the sky); after 4 sightings over 0.75 s, with the
            // camera turned enough to move it across the picture, it is a sighting even though it did not move
            if (o.stills) {
              spotList.forEach((sp) => { const dir = dirFromPic(sp.cx, sp.cy, qNow, across(), o.aspect);
                if (dir[1] <= sky || raw.some((d) => angle(d.dir, dir) < 1 * D)) return; /* (above the horizon only: tree tops, roofs and the grass are fixed in the world too) */
                let st = null, best = 0.6 * D; stills.forEach((c) => { const a = angle(c.dir, dir); if (a < best && c.lastT < ts) { best = a; st = c; } });
                if (!st) { stills.push({ dir, n: 1, firstT: ts, lastT: ts, x1: sp.cx, x2: sp.cx, y1: sp.cy, y2: sp.cy, c: sp.contrast }); return; }
                st.n++; st.lastT = ts; st.x1 = Math.min(st.x1, sp.cx); st.x2 = Math.max(st.x2, sp.cx); st.y1 = Math.min(st.y1, sp.cy); st.y2 = Math.max(st.y2, sp.cy);
                if (st.n >= 4 && ts - st.firstT >= 0.75 && Math.max(st.x2 - st.x1, (st.y2 - st.y1) * o.aspect) >= 6 / 320) raw.push({ s: { cx: sp.cx, cy: sp.cy, w: sp.w, h: sp.h, score: 0.6, moved: false, still: true }, dir, methods: ['still'] }); });
              for (let i = stills.length - 1; i >= 0; i--) if (ts - stills[i].lastT > 1) stills.splice(i, 1);
            }
            // the spot finder (0.4.0): every small sharp dark spot with plain sky round it, above the horizon, moving or not
            if (o.spots) spotList.forEach((sp) => { const dir = dirFromPic(sp.cx, sp.cy, qNow, across(), o.aspect); if (dir[1] > sky) raw.push({ s: { cx: sp.cx, cy: sp.cy, w: sp.w, h: sp.h, score: Math.min(0.8, 0.4 + sp.contrast / 150), moved: false, spot: true }, dir, methods: ['spots'] }); });
            // an outside recogniser's sightings of this picture (0.4.0): { cx, cy, w, h, score, name } in parts of the picture
            (extra || []).forEach((x) => { if (!(x.score >= (o.extraMin || 0.3))) return; raw.push({ s: { cx: x.cx, cy: x.cy, w: x.w || 0.01, h: x.h || 0.01, score: x.score, external: true, name: x.name || '' }, dir: dirFromPic(x.cx, x.cy, qNow, across(), o.aspect), methods: ['external'] }); });
            // several methods seeing the same thing (within half a degree, or within the outside box): one sighting, its place
            // from the most precise (motion, then a still or a spot, then the outside box), surer for the agreement, and named
            const dets = []; lastRaw = raw.map((d) => ({ dir: d.dir, method: d.methods[0], score: d.s.score, name: d.s.name || '' }));
            raw.forEach((d) => { const m = dets.find((e) => angle(e.dir, d.dir) < Math.max(0.5 * D, (d.s.external ? Math.max(d.s.w, d.s.h) * across() * D / 2 : 0))); if (!m) { dets.push(d); return; }
              d.methods.forEach((x) => { if (m.methods.indexOf(x) < 0) m.methods.push(x); }); if (d.s.spot || d.s.still) m.spotPos = [d.s.cx, d.s.cy]; m.s = Object.assign({}, m.s, { score: 1 - (1 - m.s.score) * (1 - d.s.score), name: m.s.name || d.s.name || '', still: m.s.still || d.s.still, faint: m.s.faint && d.s.faint }); });
            lastSeen = dets;
            // each sighting to the nearest target that expects it (nearest pairs first), within its gate
            // matching sightings to targets (0.3.0). Each target has a window: its base (gateDeg), how far it can have gone since
            // it was last seen (its own speed once known, 1.5 times over; any plausible speed, maxRate, while it has fewer than 3
            // sightings and its speed is not yet known), and its own uncertainty. A pair is scored by its distance as a share of
            // that window, so a fast target and a slow one compete fairly. Believed targets choose first among clear sightings;
            // then every target among what is left, faint sightings too.
            const fwd = qrot(qNow, [0, 0, -1]), usedK = new Set(), usedD = new Set();
            const windowOf = (k) => { const dt = Math.max(0.1, ts - k.f.last), rate = k.hits < 3 ? o.maxRate : Math.max(k.speed * 1.5, 2); return o.gateDeg * D + Math.min(30 * D, rate * D * dt) + 3 * k.f.spread(); };
            const match = (trackOk, detOk) => { const pairs = [];
              tracks.forEach((k, ki) => { if (usedK.has(ki) || !trackOk(k)) return; const p = k.f.at(ts); if (!p) return; const g = windowOf(k);
                dets.forEach((d, di) => { if (usedD.has(di) || !detOk(d)) return; const a = angle(p, d.dir); if (a < g) pairs.push([a / g, ki, di]); }); });
              pairs.sort((p, q) => p[0] - q[0]);
              pairs.forEach(([, ki, di]) => { if (usedK.has(ki) || usedD.has(di)) return; usedK.add(ki); usedD.add(di); const k = tracks[ki], d = dets[di]; note(k, d, fwd); k.f.see(ts, d.dir, d.s.score); tally(k, d); k.size = Math.max(d.s.w, d.s.h); const v = k.f.vectors(ts).velocity; k.speed = Math.hypot(v.across, v.up); }); };
            match((k) => ok(k), (d) => !d.s.faint);
            match(() => true, () => true);
            // a sighting no target claims: a target lost in the last 2 s that should be just there takes it back (its name and
            // its history kept); otherwise it starts a new target
            dets.forEach((d, di) => { if (usedD.has(di) || !(d.s.moved || d.s.still || d.s.spot || d.s.external) || tracks.length >= o.maxTargets * 4) return;
              let back = null, bestScore = 1; lost.forEach((k, li) => { if (ts - k.f.last > 2) return; const p = k.f.at(ts); if (!p) return; const sc = angle(p, d.dir) / (windowOf(k) * 1.5); if (sc < bestScore) { bestScore = sc; back = li; } });
              if (back != null) { const k = lost.splice(back, 1)[0]; note(k, d, fwd); k.f.see(ts, d.dir, d.s.score); tally(k, d); tracks.push(k); usedD.add(di); return; }
              const f = Follower(o); f.see(ts, d.dir, d.s.score); const onlySpot = d.methods.length === 1 && d.methods[0] === 'spots', k = { id: nextId++, f, hits: 0, born: ts, size: Math.max(d.s.w, d.s.h), speed: 0, faintBorn: !!d.s.faint, spotBorn: onlySpot, firstDir: d.dir, need: o.confirm + (d.s.faint ? 2 : 0) + (onlySpot ? 1 : 0) - (d.s.still ? o.confirm - 1 : 0), pics: [], methods: {}, names: {} }; note(k, d, fwd); tally(k, d); tracks.push(k); });
            for (let i = lost.length - 1; i >= 0; i--) if (ts - lost[i].f.last > 2) lost.splice(i, 1);
            for (let i = tracks.length - 1; i >= 0; i--) if (ts - tracks[i].f.last > (ok(tracks[i]) ? o.coast : 0.6)) { const k = tracks.splice(i, 1)[0]; if (ok(k)) lost.push(k); }
            return bt.targets(t);
            };
            if (c.first) return rest(0);
            if (mk) return mk(c).then((d) => rest(finder.marked(d)), () => rest(finder.mark(c))); /* (the graphics chip failed: the processor does it) */
            return rest(finder.mark(c));
          },
          targets(t) {
            const ts = t / 1000;
            return tracks.filter((k) => ok(k) && ts - k.f.last <= o.coast).sort((a, b) => b.hits - a.hits).slice(0, o.maxTargets).map((k) => describe(k, ts, o));
          },
          at(id, t) { const k = tracks.find((x) => x.id === id); return k ? k.f.at(t / 1000) : null; }, /* (where target id is judged to be at any moment, now or ahead) */
          toPicture(dir, t) { return picFromDir(dir, heads.at(t), across(), o.aspect); },
          get calibration() { return { across: finder.cal.across, delayMs: finder.cal.delayMs, learnt: finder.cal.learnt }; },
          set calibration(c) { finder.restore(c); },
          get picture() { return lastPic; },
          get turnFix() { return Object.assign({}, finder.fix); }, /* (0.5.0: the last correction of the sensor's turn, in degrees, and how often one was used) */
          get sightings() { return lastSeen.map((d) => ({ dir: d.dir, cx: d.s.cx, cy: d.s.cy, score: d.s.score, moved: d.s.moved })); }, /* (the last picture's raw sightings, for checking) */
          get rawSightings() { return lastRaw.slice(); }, /* (each method's own sightings of the last picture, before they were merged: { dir, method, score, name }) */
          get tracks() { return tracks.map((k) => ({ id: k.id, hits: k.hits, last: k.f.last })); },
          // (0.6.0) everything the background worker sends back after a look: the believed targets with all their filter knows
          snapshot() { return { targets: tracks.filter(ok).map((k) => ({ id: k.id, hits: k.hits, size: k.size, methods: k.methods, names: k.names, f: k.f.state() })), calibration: bt.calibration, turnFix: bt.turnFix, sightings: bt.sightings, rawSightings: bt.rawSightings, tracks: bt.tracks }; },
        };
        return bt;
      }

      // ---------- the heaviest step on the graphics chip (0.7.0) ----------
      // Lining up each pixel of this picture with the last and comparing (MotionFinder's mark) is the same small sum for every
      // pixel, which is what a graphics chip does well. With WebGPU (Safari from iOS 26, Chrome), the background worker does it
      // there; the answer is the same, pixel for pixel. On an RTX 3060: 640 across 3 ms (the processor 10), 1280 across 6 ms
      // (107), 1920 across 12 ms (386). With no WebGPU, or if it fails, the processor does it as before.
      async function GpuWarp(device) {
        const code = `
      struct P { w: i32, h: i32, nb: i32, edge: i32, faint: i32, k: f32, aspect: f32, pad: f32, r0: vec4f, r1: vec4f, r2: vec4f };
      @group(0) @binding(0) var<storage, read> cur: array<u32>;
      @group(0) @binding(1) var<storage, read> prev: array<u32>;
      @group(0) @binding(2) var<storage, read_write> outp: array<u32>;
      @group(0) @binding(3) var<uniform> p: P;
      fn px(a: ptr<storage, array<u32>, read>, i: i32) -> i32 { return i32(((*a)[u32(i) >> 2u] >> ((u32(i) & 3u) * 8u)) & 255u); }
      @compute @workgroup_size(8, 8)
      fn main(@builtin(global_invocation_id) g: vec3u) {
        let y = i32(g.y); let x0 = i32(g.x) * 4;
        if (y >= p.h || x0 >= p.w) { return; }
        var word: u32 = 0u;
        let fw = f32(p.w); let fh = f32(p.h);
        let ry = (0.5 - (f32(y) + 0.5) / fh) * p.k * p.aspect;
        for (var j = 0; j < 4; j++) {
          let x = x0 + j;
          if (x < 1 || x >= p.w - 1 || y < 1 || y >= p.h - 1) { continue; }
          let rx = ((f32(x) + 0.5) / fw - 0.5) * p.k;
          let ax = p.r0.x * rx + p.r0.y * ry - p.r0.z;
          let ay = p.r1.x * rx + p.r1.y * ry - p.r1.z;
          let az = p.r2.x * rx + p.r2.y * ry - p.r2.z;
          if (az > -1e-3) { continue; }
          let ix = i32(floor((ax / -az / p.k + 0.5) * fw - 0.5 + 0.5));
          let iy = i32(floor((0.5 - ay / -az / (p.k * p.aspect)) * fh - 0.5 + 0.5));
          if (ix < p.nb || iy < p.nb || ix >= p.w - p.nb || iy >= p.h - p.nb) { continue; }
          var lo = 255; var hi = 0;
          for (var dy = -p.nb; dy <= p.nb; dy++) { let row = (iy + dy) * p.w; for (var dx = -p.nb; dx <= p.nb; dx++) { let v = px(&prev, row + ix + dx); lo = min(lo, v); hi = max(hi, v); } }
          if (hi - lo > p.edge) { continue; }
          let dd = lo - px(&cur, y * p.w + x);
          if (dd > p.faint) { word = word | (u32(min(dd, 255)) << (u32(j) * 8u)); }
        }
        outp[(u32(y) * u32(p.w) + u32(x0)) >> 2u] = word;
      }`;
        const mod = device.createShaderModule({ code });
        const info = mod.getCompilationInfo ? await mod.getCompilationInfo() : { messages: [] };
        const errs = info.messages.filter((m) => m.type === 'error'); if (errs.length) throw new Error('shader: ' + errs.map((m) => m.message).join('; '));
        const pipe = device.createComputePipeline({ layout: 'auto', compute: { module: mod, entryPoint: 'main' } });
        let size = 0, bufs = null;
        const make = (bytes) => { const B = GPUBufferUsage; bufs = { cur: device.createBuffer({ size: bytes, usage: B.STORAGE | B.COPY_DST }), prev: device.createBuffer({ size: bytes, usage: B.STORAGE | B.COPY_DST }), out: device.createBuffer({ size: bytes, usage: B.STORAGE | B.COPY_SRC }), read: device.createBuffer({ size: bytes, usage: B.MAP_READ | B.COPY_DST }), par: device.createBuffer({ size: 80, usage: B.UNIFORM | B.COPY_DST }) };
          bufs.bind = device.createBindGroup({ layout: pipe.getBindGroupLayout(0), entries: ['cur', 'prev', 'out', 'par'].map((k, i) => ({ binding: i, resource: { buffer: bufs[k] } })) }); size = bytes; };
        return {
          async run(cur, prev, W, H, R, k, aspect, NB, EDGE, FAINT) {
            const bytes = Math.ceil((W * H) / 4) * 4; if (bytes !== size) make(bytes);
            device.queue.writeBuffer(bufs.cur, 0, cur.buffer, cur.byteOffset, bytes);
            device.queue.writeBuffer(bufs.prev, 0, prev.buffer, prev.byteOffset, bytes);
            const par = new ArrayBuffer(80), I = new Int32Array(par), F = new Float32Array(par); I[0] = W; I[1] = H; I[2] = NB; I[3] = EDGE; I[4] = FAINT; F[5] = k; F[6] = aspect;
            F.set([R[0], R[1], R[2], 0], 8); F.set([R[3], R[4], R[5], 0], 12); F.set([R[6], R[7], R[8], 0], 16); device.queue.writeBuffer(bufs.par, 0, par);
            const enc = device.createCommandEncoder(), pass = enc.beginComputePass(); pass.setPipeline(pipe); pass.setBindGroup(0, bufs.bind); pass.dispatchWorkgroups(Math.ceil(W / 4 / 8), Math.ceil(H / 8)); pass.end();
            enc.copyBufferToBuffer(bufs.out, 0, bufs.read, 0, bytes); device.queue.submit([enc.finish()]);
            await bufs.read.mapAsync(GPUMapMode.READ); const diff = new Uint8Array(bufs.read.getMappedRange().slice(0, W * H)); bufs.read.unmap();
            let n = 0; for (let i = 0; i < diff.length; i++) if (diff[i]) n++; return { diff, n };
          },
        };
      }

      // ---------- the same tracker, looking in a background thread (0.6.0) ----------
      // A look takes 20 to 30 ms on a desktop and several times that on a phone. Done on the page's own thread, the view
      // waits for it four times a second, and a VR view stutters. BirdTrack.worker(o) has the same calls as create(o), but
      // each picture is shrunk here (the browser does that natively, quickly) and sent to a copy of the tracker in a
      // background thread (a Web Worker made from this file's own text, so nothing more is fetched). frame() returns at
      // once; the targets are what the last finished look found, worked out for the moment asked (each target's Kalman
      // filter is sent back whole). While a look is still being worked out, a new picture is let go, not queued.
      //   const bt = BirdTrack.worker(o)   as create(o); o.Worker: a stand-in Worker class (for checks in Node)
      //   bt.inWorker (false if no worker could be made: then it is the plain tracker), bt.idle() (a promise: the look in
      //   hand has finished), bt.lookMs (how long the last look took in the worker), bt.skipped (pictures let go), bt.stop()
      function workerMain(scope) {
        let bt = null, gpu = null, gpuInfo = 'processor';
        const mk = (c) => gpu.run(c.cur, c.prev, c.W, c.H, c.R, c.k, c.aspect, c.NB, c.EDGE, c.FAINT).then((r) => r.diff);
        const startGpu = async () => { try { if (!(scope.navigator && scope.navigator.gpu)) { gpuInfo = 'processor (no WebGPU here)'; return; } const ad = await scope.navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }); if (!ad) { gpuInfo = 'processor (no graphics adapter)'; return; }
            const dev = await ad.requestDevice(); dev.lost.then(() => { gpu = null; gpuInfo = 'processor (graphics chip lost)'; }); const i = ad.info || {}; gpu = await GpuWarp(dev); gpuInfo = 'graphics chip' + (i.vendor || i.architecture ? ' (' + [i.vendor, i.architecture].filter(Boolean).join(', ') + ')' : ''); } catch (err) { gpu = null; gpuInfo = 'processor (' + ((err && err.message) || err) + ')'; } };
        scope.onmessage = (e) => { const m = e.data;
          if (m.make) { bt = create(m.make); if (m.make.gpu !== false) startGpu(); else gpuInfo = 'processor (chosen)'; }
          if (!bt) return;
          if (m.cal) bt.calibration = m.cal;
          if (m.heads) for (const h of m.heads) bt.head(h[0], { x: h[1], y: h[2], z: h[3], w: h[4] });
          if (m.pic) { const t0 = Date.now(); Promise.resolve(bt.frame({ lum: new Uint8Array(m.pic.lum), W: m.pic.W, H: m.pic.H }, m.t, null, gpu ? mk : null)).then(() => scope.postMessage({ snap: bt.snapshot(), ms: Date.now() - t0, t: m.t, gpu: gpuInfo })); }
          if (m.bmp) { const t0 = Date.now(); let pic = null; // (a picture already made small by the browser: turned into brightness here, off the page's thread)
            try { const bm = m.bmp, c = new OffscreenCanvas(bm.width, bm.height), cg = c.getContext('2d', { willReadFrequently: true }); cg.drawImage(bm, 0, 0); bm.close(); const px = cg.getImageData(0, 0, c.width, c.height).data, lum = new Uint8Array(c.width * c.height);
              for (let i = 0, j = 0; i < lum.length; i++, j += 4) lum[i] = (px[j] * 77 + px[j + 1] * 150 + px[j + 2] * 29) >> 8; pic = { lum, W: c.width, H: c.height }; } catch (e) { scope.postMessage({ noBitmap: true }); }
            Promise.resolve(pic ? bt.frame(pic, m.t, null, gpu ? mk : null) : null).then(() => scope.postMessage({ snap: bt.snapshot(), ms: Date.now() - t0, t: m.t, gpu: gpuInfo })); } };
      }
      function worker(o) {
        o = Object.assign({}, DEFAULTS, o || {});
        const Make = o.Worker || (typeof Worker !== 'undefined' ? Worker : null), SRC = API.source;
        let w = null;
        if (Make && SRC) try { const text = '(' + SRC + ')().workerMain(self);'; w = o.Worker ? new Make(text) : new Make(URL.createObjectURL(new Blob([text], { type: 'text/javascript' }))); } catch (e) { w = null; }
        if (!w) { const bt = create(o); bt.inWorker = false; bt.gpu = 'processor (no background thread)'; bt.idle = () => Promise.resolve(); bt.stop = () => {}; return bt; }
        const heads = HeadHistory(), shrink = Shrinker(o.width); let pend = [], busy = false, snap = null, ghosts = new Map(), waiters = [];
        let bitmaps = typeof createImageBitmap === 'function' && !o.Worker; // (the browser shrinks the picture itself, off this thread, and hands it to the worker; with no such thing, it is shrunk here)
        const plain = Object.assign({}, o); delete plain.Worker; w.postMessage({ make: plain });
        w.onmessage = (e) => { const m = e.data; if (m.noBitmap) { bitmaps = false; return; } if (!m.snap) return; snap = m.snap; ghosts = new Map(); for (const k of snap.targets) ghosts.set(k.id, Object.assign({}, k, { f: Follower(o).load(k.f) }));
          bt.lookMs = m.ms; if (m.gpu) bt.gpu = m.gpu; busy = false; const ws = waiters; waiters = []; ws.forEach((r) => r()); };
        const bt = {
          inWorker: true, lookMs: 0, skipped: 0, gpu: 'starting', /* (gpu: where the heaviest step is done: 'graphics chip (...)' or 'processor (why)') */
          head(t, q) { heads.push(t, q); pend.push([t, q.x, q.y, q.z, q.w]); },
          frame(src, t) { if (busy) { bt.skipped++; return bt.targets(t); }
            const sw = src.videoWidth || src.width, sh = src.videoHeight || src.height;
            if (bitmaps && sw > 0 && sh > 0 && !(src.data && !src.getContext)) { busy = true; const hs = pend; pend = []; const Hs = Math.max(8, Math.round((o.width * sh) / sw));
              createImageBitmap(src, { resizeWidth: o.width, resizeHeight: Hs, resizeQuality: 'medium' }).then((bm) => w.postMessage({ heads: hs, bmp: bm, t }, [bm]), () => { bitmaps = false; busy = false; pend = hs.concat(pend); });
              return bt.targets(t); }
            const pic = shrink(src); if (!pic) return bt.targets(t);
            const lum = pic.lum.slice(); busy = true; w.postMessage({ heads: pend, pic: { lum: lum.buffer, W: pic.W, H: pic.H }, t }, [lum.buffer]); pend = []; return bt.targets(t); },
          targets(t) { const ts = t / 1000; return [...ghosts.values()].filter((k) => ts - k.f.last <= o.coast).sort((a, b) => b.hits - a.hits).slice(0, o.maxTargets).map((k) => describe(k, ts, o)); },
          at(id, t) { const k = ghosts.get(id); return k ? k.f.at(t / 1000) : null; },
          toPicture(dir, t) { return picFromDir(dir, heads.at(t), snap ? snap.calibration.across : o.across, o.aspect); },
          get calibration() { return snap ? Object.assign({}, snap.calibration) : { across: o.across, delayMs: o.delayMs || 0, learnt: false }; },
          set calibration(c) { w.postMessage({ cal: c }); if (snap && c && c.learnt) snap.calibration = { across: c.across, delayMs: c.delayMs, learnt: true }; },
          get picture() { return null; },
          get turnFix() { return snap ? Object.assign({}, snap.turnFix) : { across: 0, up: 0, used: 0, tried: 0 }; },
          get sightings() { return snap ? snap.sightings : []; },
          get rawSightings() { return snap ? snap.rawSightings : []; },
          get tracks() { return snap ? snap.tracks : []; },
          idle() { return busy ? new Promise((r) => waiters.push(r)) : Promise.resolve(); },
          stop() { try { w.terminate(); } catch (e) {} busy = false; const ws = waiters; waiters = []; ws.forEach((r) => r()); },
        };
        return bt;
      }
      const API = { create, worker, workerMain, GpuWarp, HeadHistory, dirFromPic, picFromDir, Follower, version: '0.7.0' };
      return API;
    });
    VRE.BirdTrack = self.BirdTrack;
  }
  // ---------- sky tracking by BirdTrack (2.97.0): Follow: drones ----------
  // With "Follow: drones", the tracker (part 21) used the speck finder (part 40) for sightings and its own path sums
  // (VRE.lead) for the line ahead. Here BirdTrack (part 42) takes over both, for that choice only: it finds small things
  // moving against the sky after allowing for the head's turn when each picture was taken, also finds small dark spots on
  // plain sky, learns the camera's true width and its delay from the pictures, and follows each thing with a Kalman filter.
  // In the Bird-Tracking simulator, over the same 48 flights, it found the target in 51% of looks against 16% for the speck
  // finder, with 0.1 false sightings per 100 looks against 1.4, and its box was 0.2 degrees off against 3.7.
  // What stays as it was: the drawing (box, line, ring, trail), the close-up window, the follow choices; birds, animals and
  // anything still use the recogniser and VRE.lead. The camera's own zoom is held at 1 while BirdTrack follows (B.sky.on):
  // it learns one lens width, and a zoom changing under it would look like the whole sky moving.
  //   B.sky -> { on, bt, width, ms, report() }   on: BirdTrack is the one following; report(): a line for the home's report
  //   B.sky.source                               a canvas to look at in place of the camera's picture (for checks by script)
  // What it learnt about the camera is kept in vrSkyCal-<landscape|portrait>, so the next opening starts from it.
  if (VRE.BirdTrack && VRE.birds) {
    const D = Math.PI / 180, plainBirds = VRE.birds;
    VRE.birds = function (o) {
      if (!o.speck || o.birdtrack === false) return plainBirds(o);
      const RES = [0, 320, 640, 960, 1280, 1920]; /* (2.99.8: 1920, for a 1080p camera picture) */ // (2.99.6: the picture widths that can be chosen; 0 is Auto: 640, and 320 on a slow phone)
      const res0 = (() => { try { return +VRE.store.get('vrSkyRes', 0) || 0; } catch (e) { return 0; } })(), sky = { res: RES.indexOf(res0) >= 0 ? res0 : 0, remake: false, on: false, bt: null, width: 640, ms: 0, msList: [], slowed: false, shape: '', looks: 0, source: null, prim: null, primHits: 0, primLast: -1e9, savedAt: 0, guess: 0 };
      const q = new THREE.Quaternion(), qz = new THREE.Quaternion(), zAxis = new THREE.Vector3(0, 0, 1), V = { across: 68, turn: 0, zoom: 1 }, past = [];
      const store = (k, d) => { try { return VRE.store.get(k, d); } catch (e) { return d; } }, keep = (k, v) => { try { VRE.store.set(k, v); } catch (e) {} };
      const median = (a) => { if (!a.length) return 0; const s = a.slice().sort((x, y) => x - y); return s[s.length >> 1]; };
      // the speck finder's place in part 21 is taken by this: part 21 asks it to look when a look is due, and spaces looks to six times its ms
      const finder = { look: (video, nowMs) => look(video, nowMs), get ms() { return sky.ms; }, get looks() { return sky.looks; } };
      const B = plainBirds(Object.assign({}, o, { speck: finder }));
      const leadK = B.k;
      // the tracker's path sums, as part 21 asks for them, answered from BirdTrack's target being followed
      const K = { n: 0, speed: 0, turning: 0, nearer: 0, sure: 0, last: -1e9,
        at: (t, out) => { out = out || new THREE.Vector3(); const d = sky.bt && sky.prim != null ? sky.bt.at(sky.prim, t * 1000) : null; return d ? out.set(d[0], d[1], d[2]) : out.set(0, 0, -1); },
        age: (t) => (K.n ? t - sky.primLast : 1e9), past: () => past.slice(), wide: () => K.size || 0, see() {}, clear() {}, size: 0 };
      const across = () => 2 * Math.atan(Math.tan(((V.across || 68) * D) / 2) * (V.zoom > 0 ? V.zoom : 1)) / D; // (the camera's own width: the home enlarges its picture by zoom)
      const make = (video, fresh) => {
        const vw = video.videoWidth || video.width, vh = video.videoHeight || video.height, keepCal = sky.bt && !fresh ? sky.bt.calibration : null; sky.shape = vw >= vh ? 'landscape' : 'portrait'; sky.guess = across();
        if (sky.bt && sky.bt.stop) sky.bt.stop(); /* (2.99.4: the old tracker's background thread goes with it) */
        sky.width = Math.min(sky.res || (sky.slowed ? 320 : 640), vw); /* (never wider than the camera's own picture: no more is there to see) */
        sky.bt = (o.birdtrackPlain ? VRE.BirdTrack.create : VRE.BirdTrack.worker)({ width: sky.width, across: Math.round(across()), aspect: vh / vw, lead: B.lead });
        const saved = keepCal && keepCal.learnt ? keepCal : store('vrSkyCal-' + sky.shape, null); if (saved) sky.bt.calibration = saved;
        sky.prim = null; K.n = 0; past.length = 0;
      };
      function look(video, nowMs) {
        const src = sky.source || video; if (!src || !(src.videoWidth || src.width)) return [];
        const shape = (src.videoWidth || src.width) >= (src.videoHeight || src.height) ? 'landscape' : 'portrait';
        if (!sky.bt || shape !== sky.shape || sky.remake) { sky.remake = false; make(src); sky.msList.length = 0; }
        else if (Math.abs(across() - sky.guess) > 3) make(src, true); /* (the camera's width changed under it, as when the zoom eases back to 1: start afresh, not from a width learnt for the other) */
        const t0 = performance.now(); sky.bt.frame(src, nowMs); const ms = sky.bt.inWorker ? sky.bt.lookMs || 0 : performance.now() - t0; sky.looks++; /* (2.99.4: in a background thread the view does not wait for the look; its own time is what counts for spacing the looks and for the report) */
        sky.msList.push(ms); if (sky.msList.length > 20) sky.msList.shift(); sky.ms = median(sky.msList);
        // a slower phone: at 320 across instead of 640, once, if a look takes over 80 ms (what was learnt is kept)
        if (!sky.res && !sky.slowed && sky.msList.length >= 10 && sky.ms > 80) { sky.slowed = true; make(src); sky.msList.length = 0; } /* (only on Auto: a width chosen by hand is kept) */
        // the one followed: the same as before while it lasts; else the one seen most
        const ts = sky.bt.targets(nowMs); let p = ts.find((x) => x.id === sky.prim) || null;
        if (!p && ts.length) { p = ts[0]; sky.prim = p.id; sky.primHits = 0; past.length = 0; }
        if (!p) { sky.prim = null; K.n = 0; return []; }
        const t = nowMs / 1000; K.n = 1; K.speed = p.speed; K.turning = Math.hypot(p.acceleration.across, p.acceleration.up); K.sure = p.sure; K.size = Math.max(2.5 * D, (p.size || 0) * across() * D);
        if (p.hits > sky.primHits) { // a new sighting of it: counted, and where it is in the picture kept for the close-up window and the trail
          sky.primHits = p.hits; sky.primLast = t - p.age; B.seen++; B.name = 'drone?'; B.score = p.sure;
          const pic = sky.bt.toPicture(p.dir, nowMs), P = B.pic; if (pic) { P.cx = pic.cx; P.cy = pic.cy; P.w = P.h = Math.max(p.size || 0, 0.01); P.t = t; const h = B.picTrailHead; B.picTrail[h * 2] = P.cx; B.picTrail[h * 2 + 1] = P.cy; B.picTrailAt[h] = t; B.picTrailHead = (h + 1) % 16; if (B.picTrailN < 16) B.picTrailN++; }
          past.push(new THREE.Vector3(p.dir[0], p.dir[1], p.dir[2])); if (past.length > 10) past.shift();
        }
        const c = sky.bt.calibration; if (c.learnt && Math.abs(across() - sky.guess) <= 3 && nowMs - sky.savedAt > 5000) { sky.savedAt = nowMs; keep('vrSkyCal-' + sky.shape, c); }
        return [];
      }
      // each picture: the head's turn goes to BirdTrack (turned by the picture's own quarter turn, so its picture's axes match)
      const plainUpdate = B.update;
      B.update = (nowMs, video, view) => {
        if (B.on && B.follow === 'drones') {
          if (view) { V.across = view.across || V.across; V.turn = view.turn || 0; V.zoom = view.zoom > 0 ? view.zoom : 1; }
          if (sky.bt) { o.camera.getWorldQuaternion(q); if (V.turn) q.multiply(qz.setFromAxisAngle(zAxis, V.turn * D)); sky.bt.head(nowMs, q); }
        }
        return plainUpdate(nowMs, video, view);
      };
      const plainFollow = B.setFollow, plainStart = B.start;
      B.setFollow = (what) => { const f = plainFollow(what); B.k = f === 'drones' ? K : leadK; sky.on = f === 'drones'; return f; };
      B.setAny = (on) => B.setFollow(on ? 'any' : 'birds') === 'any';
      B.start = () => { const was = B.on; plainStart(); if (!was && sky.bt) { sky.last = sky.report(); const c = sky.bt.calibration; if (sky.bt.stop) sky.bt.stop(); sky.bt = null; if (c.learnt) keep('vrSkyCal-' + sky.shape, c); } }; // (a fresh start: no old picture to compare with)
      const plainStop = B.stop; B.stop = () => { plainStop(); if (sky.bt) sky.last = sky.report(); if (sky.bt && sky.bt.stop) { const c = sky.bt.calibration; sky.bt.stop(); sky.bt = null; if (c.learnt) keep('vrSkyCal-' + sky.shape, c); } }; // (2.99.4: the tracker closed: its background thread is ended)
      sky.report = () => { if (!sky.bt) return sky.last || 'sky tracker not started'; /* (2.99.10: after the tracker is closed, what it said last) */ const c = sky.bt.calibration; return 'sky tracker BirdTrack ' + VRE.BirdTrack.version + ', ' + sky.looks + ' looks of ' + Math.round(sky.ms) + ' ms at ' + sky.width + ' across' + (sky.bt.gpu ? ' on the ' + String(sky.bt.gpu).replace(/^graphics chip/, 'graphics chip').replace(/^processor/, 'processor') : '') + (sky.res ? ' (chosen)' : sky.slowed ? ' (Auto, slowed down)' : ' (Auto)') + ', camera ' + (c.learnt ? c.across + ' degrees across and ' + c.delayMs + ' ms late, learnt' : 'not yet learnt (turn the head a little)') + (sky.bt.turnFix ? ', motion sensor put right in ' + sky.bt.turnFix.used + ' of ' + sky.bt.turnFix.tried + ' looks' : ''); }; /* (2.99.3: how often the pictures corrected the sensor's turn: often means the phone's sensor is off) */
      // (2.99.6) the width the tracker looks at, chosen by hand: Auto, 320, 640, 960, 1280 small pixels across. Wider sees smaller things
      // and takes longer; in a background thread the view does not wait, but looks come less often. What was learnt is kept.
      sky.setRes = (r) => { sky.res = RES.indexOf(+r) >= 0 ? +r : 0; keep('vrSkyRes', sky.res); sky.slowed = false; sky.remake = true; return sky.res; };
      sky.nextRes = () => sky.setRes(RES[(RES.indexOf(sky.res) + 1) % RES.length]);
      sky.resLabel = () => (sky.res ? String(sky.res) : 'Auto' + (sky.bt ? ' (' + sky.width + ')' : ''));
      B.sky = sky;
      return B;
    };
  }
  // ---------- webcam: sending the phone's camera or its view to a PC (2.98.0) ----------
  // The phone sends a live picture straight to a PC on the same network (WebRTC, peer to peer), where webcam.html shows
  // it; on the PC, OBS's Virtual Camera turns that page into a webcam other programs can choose. To find each other, the
  // two use PeerJS's public introduction service with a six-figure code (kept, so a PC set up once finds the phone again);
  // the picture itself goes between the two directly, not through that service. Nothing is fetched until Start.
  //   const s = VRE.streamer({ camera: () => mediaStream, canvas: () => drawingCanvas, stereo: () => bool, turn: () => degrees })
  //   canvas() may name a different canvas from one moment to the next (2.99.14: a game's own, while it plays inside the
  //   home): within a second, what is sent follows it.
  //   s.start()  s.stop()  s.setShow('camera' | 'view')   view: what the wearer sees (both eyes; the PC shows the left one)
  //   s.newCode() (a fresh code, kept)   s.allow() / s.refuse() (a PC that asks to watch waits until the phone says which)   s.asking ({ id, at } or null)   s.onAsk(asking)
  //   s.state: 'off' | 'loading' | 'waiting' | 'sending' | 'error'   s.code ('123456')   s.show   s.err   s.viewers (how many times a PC joined)
  {
    const LIB = 'https://cdn.jsdelivr.net/npm/peerjs@1.5.4/dist/peerjs.min.js', PREFIX = 'vrportal-cam-', VIEW_FPS = 12, SRI = 'sha384-nlUQ8ZqCbvStErob+biJNzSgltf6urV3VGqhfIfzhmg9RXmpeRm76ELw0pYnKlTR'; /* (the library is checked against this fingerprint: a changed file is refused) */ /* (the view is read back from the drawing each time it is taken: 24 a second cost the home a third of its pictures in the test browser) */
    let loading = null;
    const load = () => loading || (loading = window.Peer ? Promise.resolve() : new Promise((res, rej) => { const sc = document.createElement('script'); sc.src = LIB; sc.integrity = SRI; sc.crossOrigin = 'anonymous'; sc.onload = () => (window.Peer ? res() : rej(new Error('the connection library did not load'))); sc.onerror = () => { loading = null; rej(new Error('the connection library could not be fetched (no internet?)')); }; document.head.appendChild(sc); }));
    const makeCode = () => { let v; do { v = crypto.getRandomValues(new Uint32Array(1))[0]; } while (v >= 4294800000); return String(100000 + v % 900000); }; // (the browser secure random, not a guessable one; the values thrown away keep every code equally likely)
    VRE.streamer = function (o) {
      const get = (k, d) => { try { return VRE.store.get(k, d); } catch (e) { return d; } }, set = (k, v) => { try { VRE.store.set(k, v); } catch (e) {} };
      let code = String(get('vrStreamCode', '') || ''); if (!/^\d{6}$/.test(code)) { code = makeCode(); set('vrStreamCode', code); }
      const s = { state: 'off', code, show: get('vrStreamShow', 'camera') === 'view' ? 'view' : 'camera', err: '', viewers: 0, onChange: null, asking: null, onAsk: null, asks: 0, allows: 0, refuses: 0 }; // (2.99.7: asks, allows, refuses: counted for the report)
      let peer = null, conn = null, pending = null, refused = new Set(), allowed = new Set(), call = null, viewTrack = null, viewFrom = null, retry = 0;
      const changed = () => { if (s.onChange) try { s.onChange(s); } catch (e) {} };
      const closeAsk = () => { if (pending) try { pending.close(); } catch (e) {} pending = null; s.asking = null; refused.clear(); allowed.clear(); };
      const fail = (m) => { s.state = 'error'; s.err = m; changed(); };
      const trackFor = (show) => {
        if (show === 'view') { const cv = o.canvas && o.canvas(); if (!cv || !cv.captureStream) return null; if (!viewTrack || viewTrack.readyState === 'ended' || viewFrom !== cv) { viewTrack = cv.captureStream(VIEW_FPS).getVideoTracks()[0] || null; viewFrom = cv; } return viewTrack; }
        const st = o.camera && o.camera(); return (st && st.getVideoTracks()[0]) || null;
      };
      const info = () => ({ show: s.show, stereo: s.show === 'view' && !!(o.stereo && o.stereo()), turn: (o.turn && +o.turn()) || 0 }); // (2.98.1, turn: how far the camera's picture is turned from the room, in degrees, so the PC can turn it upright)
      let lastInfo = '', watch = 0;
      const send = (pc) => { // a PC has joined: call it with the picture
        const tr = trackFor(s.show); if (!tr) { conn.send({ note: s.show === 'view' ? 'The view cannot be sent from this browser.' : 'The camera is off on the phone.' }); return; }
        if (call) try { call.close(); } catch (e) {}
        call = peer.call(pc, new MediaStream([tr]), { metadata: info() });
        call.on('close', () => { if (s.state === 'sending') { s.state = 'waiting'; changed(); } });
        call.on('error', () => {});
        // keep the picture's full size and let the frame rate give way instead (a webcam that goes blurry is worse than one that is a little slower); up to 4 Mbit/s
        setTimeout(() => { try { const sd = call && call.peerConnection && call.peerConnection.getSenders().find((x) => x.track && x.track.kind === 'video'); if (!sd) return; const p = sd.getParameters(); p.degradationPreference = 'maintain-resolution'; if (p.encodings && p.encodings[0]) { p.encodings[0].maxBitrate = 4e6; p.encodings[0].maxFramerate = 15; } /* (15 a second is plenty for a webcam, and half the work of 30 for the phone) */ sd.setParameters(p).catch(() => {}); } catch (e) {} }, 500);
        s.state = 'sending'; s.viewers++; changed();
        lastInfo = JSON.stringify(info()); clearInterval(watch); watch = setInterval(() => { const i = JSON.stringify(info()); if (i !== lastInfo && conn && conn.open) { lastInfo = i; conn.send(info()); }
          if (s.show === 'view' && call && call.peerConnection) { const cv = o.canvas && o.canvas(); if (cv && cv !== viewFrom) { const old = viewTrack, tr = trackFor('view'), sd = call.peerConnection.getSenders().find((x) => x.track && x.track.kind === 'video'); if (tr && sd) sd.replaceTrack(tr).then(() => { if (old && old !== tr) old.stop(); }, () => {}); } } /* (2.99.14) the canvas changed (a game started or ended): the PC is sent the new one */
        }, 1000); // (the phone turned round: the PC is told)
      };
      const open = () => {
        peer = new window.Peer(PREFIX + code, { debug: 0 });
        peer.on('open', () => { retry = 0; s.state = 'waiting'; s.err = ''; changed(); });
        peer.on('connection', (c) => {
          if (refused.has(c.peer)) { c.on('open', () => { try { c.send({ note: 'The phone refused this PC.', refused: true }); } catch (e) {} setTimeout(() => { try { c.close(); } catch (e) {} }, 500); }); return; } // (a PC the phone refused: shut out until the next start or new code)
          // (2.99.1) a PC already allowed that comes back (its connection dropped and it joined again) is let straight in: it is
          // not asked about again until sending is stopped or the code changed. On the phone a dropped connection had made the
          // same PC ask again and again.
          if (allowed.has(c.peer)) { if (pending && pending.peer === c.peer) { try { pending.close(); } catch (e) {} pending = null; s.asking = null; } c.on('open', () => { const old = conn; conn = c; if (old && old !== c) try { old.close(); } catch (e) {} attach(c); try { c.send(info()); send(c.peer); } catch (e) {} changed(); }); return; }
          const again = !!(pending && pending.peer === c.peer); // (the same PC asking again while still waiting: the question is kept, not asked a second time)
          if (pending) try { pending.close(); } catch (e) {} // (a newer asker replaces an older one)
          pending = c; const mine = c;
          c.on('open', () => { if (pending !== mine) return; try { c.send({ note: 'Waiting for the phone to allow this PC.' }); } catch (e) {} if (again && s.asking) { s.asking.id = c.peer; return; } s.asking = { id: c.peer, at: Date.now() }; s.asks++; changed(); if (s.onAsk) try { s.onAsk(s.asking); } catch (e) {} });
          c.on('close', () => { if (pending === mine) { pending = null; s.asking = null; changed(); } });
        });
        peer.on('disconnected', () => { if (s.state !== 'off') try { peer.reconnect(); } catch (e) {} });
        peer.on('error', (e) => {
          if (e && e.type === 'unavailable-id' && retry < 5) { retry++; try { peer.destroy(); } catch (x) {} setTimeout(() => { if (s.state !== 'off') open(); }, 3000); return; } // (the last start still holds the code for a few seconds)
          if (e && e.type === 'peer-unavailable') return; // (a PC asked for a phone that was not there: not this phone's fault)
          fail('The connection failed: ' + ((e && (e.message || e.type)) || 'unknown'));
        });
      };
      const attach = (c) => c.on('close', () => { if (conn === c) { conn = null; if (call) try { call.close(); } catch (e) {} call = null; if (s.state === 'sending') { s.state = 'waiting'; changed(); } } });
      s.allow = () => { if (!pending) return; s.allows++; const c = pending; pending = null; s.asking = null; allowed.add(c.peer); if (conn) try { conn.close(); } catch (e) {} /* (one PC at a time) */ conn = c; attach(c); try { c.send(info()); send(c.peer); } catch (e) {} changed(); };
      s.refuse = () => { if (!pending) return; s.refuses++; const c = pending; pending = null; s.asking = null; refused.add(c.peer); try { c.send({ note: 'The phone refused this PC.', refused: true }); } catch (e) {} setTimeout(() => { try { c.close(); } catch (e) {} }, 500); changed(); }; /* (told first, so the PC page says so and stops trying) */
      s.newCode = () => { let n; do { n = makeCode(); } while (n === code); code = n; s.code = n; set('vrStreamCode', n); closeAsk(); if (s.state !== 'off' && s.state !== 'error') { s.stop(); s.start(); } else changed(); return n; };
      s.start = () => {
        if (s.state !== 'off' && s.state !== 'error') return Promise.resolve(s.state);
        s.state = 'loading'; s.err = ''; changed();
        return load().then(() => { if (s.state === 'loading') open(); return s.state; }, (e) => { fail(e.message); return s.state; });
      };
      s.stop = () => {
        s.state = 'off'; s.err = ''; clearInterval(watch); closeAsk();
        [call, conn].forEach((x) => { if (x) try { x.close(); } catch (e) {} }); call = conn = null;
        if (peer) try { peer.destroy(); } catch (e) {} peer = null;
        if (viewTrack) { viewTrack.stop(); viewTrack = null; } viewFrom = null; // (the view's own track; the camera's is the home's and is never stopped here)
        changed();
      };
      s.setShow = (v) => {
        s.show = v === 'view' ? 'view' : 'camera'; set('vrStreamShow', s.show);
        if (call && call.peerConnection) { const tr = trackFor(s.show), sd = call.peerConnection.getSenders().find((x) => x.track && x.track.kind === 'video'); if (tr && sd) sd.replaceTrack(tr).catch(() => {}); }
        if (conn && conn.open) conn.send(info());
        if (s.show === 'camera' && viewTrack) { viewTrack.stop(); viewTrack = null; }
        changed(); return s.show;
      };
      s.address = () => { const u = new URL('webcam.html', location.href); u.search = '?code=' + code; return u.href; };
      return s;
    };
  }

  window.VRE = VRE;
})();
