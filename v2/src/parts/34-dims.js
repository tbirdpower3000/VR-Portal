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
