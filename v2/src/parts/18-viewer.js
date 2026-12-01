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
