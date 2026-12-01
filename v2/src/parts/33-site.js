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
