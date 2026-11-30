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
