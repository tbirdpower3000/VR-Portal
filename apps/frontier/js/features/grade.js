// Copper Creek: the colour grade (feature "grade"). Two film looks and Off, switched by the key G and remembered:
//   Technicolor: saturation +20%, clean primaries, deep blue sky, warm golden key and a cool fill.
//   Dusty 70s (Eastman): saturation -10%, warmer, dustier haze, lower contrast.
// One ShaderPass before the OutputPass (so it works in linear light, before the tone mapping): lift / gamma / gain,
// saturation, warm highlights and cool shadows, a gentle vignette and very fine animated film grain. The same preset
// tunes the sun, the fill light, the lamps and the tan horizon haze, and the saloon gets a few faint light shafts from its
// side windows, angled with the sun, with dust motes in them. At Low there is no composer: the pass is skipped (the
// light, the haze and the shafts still follow the preset).
export async function setup(ctx) {
  const { ShaderPass } = await import('three/addons/postprocessing/ShaderPass.js');
  const { THREE, scene, camera, world, store } = ctx;
  const PRESETS = {
    'Technicolor': {
      sat: 1.2, lift: [0.002, 0.002, 0.006], gamma: [1.0, 1.0, 1.0], gain: [1.05, 1.0, 0.95], warm: [1.07, 1.0, 0.9], cool: [0.0, 0.004, 0.012],
      vig: 0.16, grain: 0.012, sun: [0xffcc90, 1.08], fill: [0x9cc0ee, 1.0], lamp: 1.1, fog: [0xd6a674, 0.0044], shaft: 1.0,
    },
    'Dusty 70s': {
      sat: 0.9, lift: [0.006, 0.005, 0.003], gamma: [1.0, 0.99, 0.97], gain: [1.06, 0.99, 0.9], warm: [1.1, 1.0, 0.84], cool: [0.0, 0.003, 0.008],
      vig: 0.2, grain: 0.02, sun: [0xffc486, 0.92], fill: [0xb4bfd0, 0.85], lamp: 1.0, fog: [0xcfa57a, 0.0064], shaft: 1.25,
    },
    'Off': null,
  };
  const NAMES = Object.keys(PRESETS);
  let name = store.get('grade', 'Technicolor'); if (!PRESETS.hasOwnProperty(name)) name = 'Technicolor';

  // ---- what the world had before: Off puts it back ----
  const sun = world.sun, fog = scene.fog, hemi = scene.children.find((o) => o.isHemisphereLight);
  const base = { sunC: sun.color.clone(), sunI: sun.intensity, fogC: fog ? fog.color.clone() : null, fogD: fog ? fog.density : 0, hemiC: hemi ? hemi.color.clone() : null, hemiI: hemi ? hemi.intensity : 0 };
  const lampMul = (m) => world.lights.forEach((l) => { if (l.userData.g0 == null) l.userData.g0 = l.userData.base; l.userData.base = l.userData.g0 * m; });

  // ---- the pass ----
  const U = {
    tDiffuse: { value: null }, sat: { value: 1 }, lift: { value: new THREE.Vector3() }, gamma: { value: new THREE.Vector3(1, 1, 1) }, gain: { value: new THREE.Vector3(1, 1, 1) },
    warm: { value: new THREE.Vector3(1, 1, 1) }, cool: { value: new THREE.Vector3() }, vig: { value: 0 }, grain: { value: 0 }, time: { value: 0 }, aspect: { value: 1.78 },
  };
  const shader = {
    uniforms: U,
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `
      uniform sampler2D tDiffuse; uniform float sat, vig, grain, time, aspect; uniform vec3 lift, gamma, gain, warm, cool; varying vec2 vUv;
      float hash(vec2 p){ vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
      void main(){
        vec4 t = texture2D(tDiffuse, vUv); vec3 c = max(t.rgb, 0.0);
        c = c * gain + lift * (1.0 - min(c, 1.0));                                   /* lift raises the blacks a little, warm; gain sets the whites */
        c = pow(max(c, 0.0), 1.0 / gamma);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = mix(vec3(l), c, sat);                                                   /* saturation about the luma: clean primaries, nothing muddy */
        float sh = 1.0 - smoothstep(0.0, 0.3, l), hi = smoothstep(0.2, 1.4, l);
        c += cool * sh; c *= mix(vec3(1.0), warm, hi);                              /* cool shadows, warm highlights */
        vec2 d = (vUv - 0.5) * vec2(aspect, 1.0) / aspect * 1.6;
        c *= 1.0 - vig * smoothstep(0.35, 1.05, length(d));                         /* gentle vignette */
        float n = hash(gl_FragCoord.xy + fract(time * 7.13) * 413.0) - 0.5;
        c += n * grain * (0.25 + 0.75 * sqrt(max(l, 0.0)));                         /* very fine film grain, animated */
        gl_FragColor = vec4(max(c, 0.0), t.a);
      }`,
  };
  let pass = null;
  const v3 = (v, a) => v.set(a[0], a[1], a[2]);

  // ---- light shafts in the saloon: crossed soft planes from the side windows along the sun's way, plus dust motes ----
  const shaftMat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { col: { value: new THREE.Color(1.0, 0.7, 0.38) }, k: { value: 0.0 }, time: { value: 0 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 col; uniform float k, time; varying vec2 vUv;
      void main(){ float a = smoothstep(0.0, 0.18, vUv.x) * (1.0 - smoothstep(0.35, 1.0, vUv.x)); /* bright at the window, gone by the floor */
        float e = smoothstep(0.0, 0.3, vUv.y) * (1.0 - smoothstep(0.7, 1.0, vUv.y)); a *= e * e * (0.8 + 0.2 * sin(time * 0.6 + vUv.x * 5.0));
        gl_FragColor = vec4(col * a * k, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const shafts = new THREE.Group(); shafts.name = 'shafts'; scene.add(shafts);
  const dirTo = sun.position.clone().sub(sun.target.position).normalize(), travel = dirTo.clone().negate(); /* (the way the light goes) */
  const L = 8.5, motes = [], MN = 36;
  // [window centre z, y, width, height] on the west wall (x = -8), the lower windows and the upper ones over the hall
  [[-4.5, 1.85, 2, 1.7], [1, 1.85, 2, 1.7], [-4, 6.3, 2, 1.8], [2, 6.3, 2, 1.8]].forEach(([z, y, w, h]) => {
    const start = new THREE.Vector3(-7.85, y, z), up = new THREE.Vector3(0, 1, 0), side = new THREE.Vector3(0, 0, 1);
    [[side, w], [up, h]].forEach(([axis, size]) => {
      const m = new THREE.Matrix4().makeBasis(travel.clone().multiplyScalar(L), axis.clone().multiplyScalar(size), new THREE.Vector3().crossVectors(travel, axis).normalize());
      const g = new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0), mesh = new THREE.Mesh(g, shaftMat); /* (u along the beam, v across it) */
      mesh.matrixAutoUpdate = false; m.setPosition(start.clone().addScaledVector(axis, -size / 2)); mesh.matrix.copy(m); mesh.frustumCulled = false; mesh.renderOrder = 5; shafts.add(mesh);
    });
    const pos = new Float32Array(MN * 3), seed = []; for (let i = 0; i < MN; i++) seed.push([Math.random(), Math.random() - 0.5, Math.random() - 0.5, Math.random() * 6.28]);
    const pg = new THREE.BufferGeometry(); pg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(pg, new THREE.PointsMaterial({ color: 0xffd9a0, size: 0.03, transparent: true, opacity: 0.0, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    pts.frustumCulled = false; shafts.add(pts); motes.push({ pts, pos, seed, start, w, h });
  });

  // ---- apply a preset ----
  function apply(n) {
    name = n; const P = PRESETS[n];
    if (!P) { // Off: the world as it was
      sun.color.copy(base.sunC); sun.intensity = base.sunI; if (hemi) { hemi.color.copy(base.hemiC); hemi.intensity = base.hemiI; } if (fog) { fog.color.copy(base.fogC); fog.density = base.fogD; }
      lampMul(1); shaftMat.uniforms.k.value = 0; if (pass) pass.enabled = false; return;
    }
    v3(U.lift.value, P.lift); v3(U.gamma.value, P.gamma); v3(U.gain.value, P.gain); v3(U.warm.value, P.warm); v3(U.cool.value, P.cool);
    U.sat.value = P.sat; U.vig.value = P.vig; U.grain.value = P.grain; if (pass) pass.enabled = true;
    sun.color.set(P.sun[0]); sun.intensity = base.sunI * P.sun[1];
    if (hemi) { hemi.color.set(P.fill[0]); hemi.intensity = base.hemiI * P.fill[1]; }
    if (fog) { fog.color.set(P.fog[0]); fog.density = P.fog[1]; }
    lampMul(P.lamp); shaftMat.uniforms.k.value = 0.085 * P.shaft;
  }
  apply(name);

  // ---- the key G, and a small word on the screen ----
  const note = document.createElement('div');
  note.style.cssText = 'position:fixed;left:50%;bottom:9%;transform:translateX(-50%);padding:6px 16px;border-radius:4px;background:rgba(30,18,8,.72);color:#f3dcae;font:600 15px Georgia,serif;letter-spacing:.06em;pointer-events:none;opacity:0;transition:opacity .4s;z-index:9';
  document.body.appendChild(note); let noteT = 0;
  const onKey = (e) => {
    if (e.code !== 'KeyG' || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    const tg = e.target && e.target.tagName; if (tg === 'INPUT' || tg === 'SELECT' || tg === 'TEXTAREA') return;
    apply(NAMES[(NAMES.indexOf(name) + 1) % NAMES.length]); store.set('grade', name);
    note.textContent = 'Look: ' + name; note.style.opacity = '1'; noteT = 2;
  };
  addEventListener('keydown', onKey);

  const tmp = new THREE.Vector3(); let vis = 0;
  return {
    addPasses(composer, Q, W, H) {
      /* (a material, not the shader: given a shader, ShaderPass copies its uniforms and the presets and the grain would never reach it) */
      pass = new ShaderPass(new THREE.ShaderMaterial({ uniforms: U, vertexShader: shader.vertexShader, fragmentShader: shader.fragmentShader, depthTest: false, depthWrite: false })); U.aspect.value = W / H; pass.enabled = !!PRESETS[name]; composer.addPass(pass);
    },
    update(dt, t) {
      U.time.value = t; shaftMat.uniforms.time.value = t;
      if (noteT > 0 && (noteT -= dt) <= 0) note.style.opacity = '0';
      const c = camera.position, inside = Math.abs(c.x) < 7.9 && c.z > -6.9 && c.z < 6.9 && c.y < 8.6; /* (shafts are for those inside the saloon) */
      vis += ((inside ? 1 : 0.15) - vis) * Math.min(1, dt * 3); shafts.visible = vis > 0.02 && shaftMat.uniforms.k.value > 0;
      shaftMat.uniforms.k.value = (PRESETS[name] ? 0.085 * PRESETS[name].shaft : 0) * vis;
      motes.forEach((m) => { m.pts.material.opacity = 0.85 * vis * (PRESETS[name] ? 1 : 0); const a = m.pos;
        for (let i = 0; i < MN; i++) { const s = m.seed[i], u = (s[0] + t * 0.012 * (1 + s[3] * 0.1)) % 1, drift = Math.sin(t * 0.4 + s[3]) * 0.12;
          tmp.copy(m.start).addScaledVector(travel, u * L * 0.8).addScaledVector(new THREE.Vector3(0, 1, 0), s[2] * m.h - u * 0 + drift).addScaledVector(new THREE.Vector3(0, 0, 1), s[1] * m.w + Math.cos(t * 0.3 + s[3]) * 0.1);
          a[i * 3] = tmp.x; a[i * 3 + 1] = tmp.y; a[i * 3 + 2] = tmp.z; } m.pts.geometry.attributes.position.needsUpdate = true; });
    },
  };
}
