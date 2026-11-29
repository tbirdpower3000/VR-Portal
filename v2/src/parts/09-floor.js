  // ---------- the floor: lines of equal distance ----------
  // A flat picture has no depth; a floor with lines on it has. The lines here are level sets: each joins the places
  // that are the same distance from something. With a room measured (three or more corners marked at the foot of the
  // walls), that something is the nearest wall: the walls themselves are drawn, and inside them a line every half
  // metre in from the walls, like the contours of a map. With no room measured, it is you: rings every half metre
  // out from where you stand. The lines lie at floor height (your eye height below the eyes), so the two eyes see
  // them running away at their true distances, and what floats in the room is seen to float above a floor.
  // floor.dist(x, z) is the rule itself: inside the marks, how far to the nearest wall; outside them, the same with
  // a minus sign; with no room, how far from you.
  VRE.floor = function (o) {
    const N = o.px || 1024, c = document.createElement('canvas'); c.width = c.height = N;
    const x = c.getContext('2d'), tex = new THREE.CanvasTexture(c); tex.anisotropy = 4;
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false }));
    mesh.rotation.x = -Math.PI / 2; mesh.renderOrder = -5; mesh.frustumCulled = false; mesh.visible = false; o.scene.add(mesh);
    const F = { mesh, canvas: c, h: 1.2, pts: [], ext: 4.2, step: o.step || 0.5, drawn: 0, ms: 0 };
    F.dist = (px, pz) => {
      const P = F.pts; if (P.length < 3) return Math.sqrt(px * px + pz * pz);
      let best = 1e9, inside = false;
      for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
        const a = P[j], b = P[i], ex = b.x - a.x, ez = b.z - a.z, t = Math.max(0, Math.min(1, ((px - a.x) * ex + (pz - a.z) * ez) / (ex * ex + ez * ez || 1)));
        const dx = px - a.x - ex * t, dz = pz - a.z - ez * t, d = dx * dx + dz * dz; if (d < best) best = d;
        if ((a.z > pz) !== (b.z > pz) && px < ((b.x - a.x) * (pz - a.z)) / (b.z - a.z) + a.x) inside = !inside;
      }
      return inside ? Math.sqrt(best) : -Math.sqrt(best);
    };
    F.set = (h, pts) => {
      const t0 = performance.now();
      F.h = h || 1.2; F.pts = (pts || []).map((q) => ({ x: q.x, z: q.z })); const room = F.pts.length >= 3;
      F.ext = room ? Math.min(9, Math.max(1.5, ...F.pts.map((q) => Math.max(Math.abs(q.x), Math.abs(q.z)))) + 0.3) : 4.2;
      const img = x.createImageData(N, N), px = img.data, E = F.ext, S = F.step, SIG = 0.022;
      for (let j = 0; j < N; j++) {
        const wz = ((j + 0.5) / N - 0.5) * 2 * E; // (the top of the picture is straight ahead)
        for (let i = 0; i < N; i++) {
          const wx = ((i + 0.5) / N - 0.5) * 2 * E, d = F.dist(wx, wz), k = (j * N + i) * 4;
          let a = 0, r = 190, g = 222, b = 255;
          if (room) {
            if (d > -0.035) { const m = d - Math.floor(d / S) * S, e = Math.min(m, S - m); a = 0.06 + 0.5 * Math.exp(-(e * e) / (SIG * SIG));
              if (Math.abs(d) < 0.035) { a = 0.9; r = 255; g = 216; b = 138; } } // (the walls themselves, in the gold of the posts)
          } else if (d > 0.45 && d < E - 0.05) { const m = d - Math.floor(d / S) * S, e = Math.min(m, S - m); a = 0.55 * Math.exp(-(e * e) / (SIG * SIG)) * (1 - d / E); } // (rings, fainter further out; none under your feet)
          px[k] = r; px[k + 1] = g; px[k + 2] = b; px[k + 3] = Math.round(a * 255);
        }
      }
      x.putImageData(img, 0, 0); tex.needsUpdate = true;
      mesh.scale.set(2 * E, 2 * E, 1); mesh.position.set(0, -F.h, 0); mesh.updateMatrixWorld(true);
      F.drawn++; F.ms = performance.now() - t0; return F;
    };
    F.show = (on) => { mesh.visible = !!on; };
    return F;
  };

