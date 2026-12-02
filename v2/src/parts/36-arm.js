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
  VRE.armDraw = function (o) {
    const g = new THREE.Group(); g.visible = false; o.scene.add(g);
    const tint = [0xa9e8b0, 0x9fd0ff];
    const sides = tint.map((c) => {
      const mat = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.28, depthWrite: false }), edge = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.55, depthWrite: false, wireframe: true });
      const cyl = () => { const geo = new THREE.CylinderGeometry(1, 1, 1, 12, 1, true); geo.rotateX(Math.PI / 2); const m = new THREE.Mesh(geo, mat); m.renderOrder = 28; g.add(m); return m; };
      const ball = (r, wire) => { const m = new THREE.Mesh(new THREE.SphereGeometry(r, 14, 10), wire ? edge : mat); m.renderOrder = 28; g.add(m); return m; };
      const hinge = (() => { const geo = new THREE.CylinderGeometry(0.03, 0.03, 0.1, 14, 1, false); geo.rotateZ(Math.PI / 2); const m = new THREE.Mesh(geo, edge); m.renderOrder = 28; g.add(m); return m; })(); /* (a drum along local x: the hinge's axis) */
      return { mat, edge, tint: c, upper: cyl(), fore: cyl(), hand: ball(0.065, true), elbow: hinge, wrist: ball(0.028), shoulder: ball(0.045) };
    });
    const q = new THREE.Quaternion(), AHEAD = new THREE.Vector3(0, 0, 1), d = new THREE.Vector3();
    const bone = (m, a, b, r) => { d.copy(b).sub(a); const len = d.length(); m.position.copy(a).add(b).multiplyScalar(0.5); if (len > 1e-6) { q.setFromUnitVectors(AHEAD, d.multiplyScalar(1 / len)); m.quaternion.copy(q); } m.scale.set(r, r, Math.max(1e-4, len)); };
    const D = { shown: 0, sides }; /* (sides: each arm's pieces, for the checks) */
    D.update = (arms, camera) => {
      D.shown = 0; if (camera) g.position.copy(camera.position);
      for (let i = 0; i < 2; i++) { const A = arms && arms[i], S = sides[i], on = !!(A && A.ok);
        ['upper', 'fore', 'hand', 'elbow', 'wrist', 'shoulder'].forEach((k) => { S[k].visible = on; }); if (!on) continue; D.shown++;
        const f = A.word === 'poor' ? 0.45 : A.word === 'fair' ? 0.7 : 1; S.mat.opacity = 0.28 * f; S.edge.opacity = 0.55 * Math.max(f, 0.7); S.edge.color.setHex(A.word === 'poor' ? 0xffb347 : S.tint);
        bone(S.upper, A.shoulder, A.elbow, 0.045); bone(S.fore, A.elbow, A.wrist, 0.035); S.hand.position.copy(A.hand); S.elbow.position.copy(A.elbow); if (A.joints) S.elbow.quaternion.copy(A.joints.elbow.q); S.wrist.position.copy(A.wrist); S.shoulder.position.copy(A.shoulder); }
      g.visible = D.shown > 0; return D.shown;
    };
    D.hide = () => { g.visible = false; D.shown = 0; };
    return D;
  };
