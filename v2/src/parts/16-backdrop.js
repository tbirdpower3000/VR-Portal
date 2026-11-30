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
