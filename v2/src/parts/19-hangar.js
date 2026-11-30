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
