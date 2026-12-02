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
