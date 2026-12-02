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
