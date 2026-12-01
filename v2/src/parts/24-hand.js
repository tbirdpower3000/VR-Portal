  // ---------- a drawn hand: your own hand, as the hand finder sees it ----------
  // (2.58.0; the owner: "add a simulated hand when in the main menu".) The hand finder gives 21 points for each hand it
  // sees (the wrist, and four along each finger). Here they are joined up into a hand of plain blocks, drawn where the
  // real hand is in the camera's picture, half a metre in front of the eyes, moving as the real one moves. It is drawn
  // the way the Planetary Atlas draws its hand: thin pale-blue lines joint to joint with a dot at each joint, the whole
  // of it gold while thumb and finger are counted as together, and at half the real hand's size (shrunk about the
  // middle knuckle, so it stays where the hand is) so that it does not cover what you are looking at. The lines are
  // thin blocks, not one-dot lines, which a phone in a viewer shows too faintly. It shows what the finder has hold of. It gives no orders and is never aimed with: the head still aims.
  //   const hm = VRE.handModel({ camera });         { tints: [0xbfeccf, 0xcfe6ff] } gives the two hands a colour each
  //   hm.update(hands, view, aspect, now, worlds)   each picture (worlds: the same hands' points in metres, if had).
  //                                         hands: a list of hands, each 21 points { x, y, z } across and
  //                                         down the whole camera picture (0..1), or null for none; view: the camera
  //                                         picture's place in the view ({ across, turn, zoom }, the passthrough's);
  //                                         aspect: the picture's height over its width
  //   hm.shown                              how many hands are drawn now (0, 1 or 2)
  //   hm.hands[i].tip(k)                    where point k of hand i is, in the head's own frame (for checks)
  // Nothing is made while it runs: two hands' worth of blocks are made once and moved.
  VRE.handModel = function (o) {
    const BONES = [[0, 1], [1, 2], [2, 3], [3, 4], [0, 5], [5, 6], [6, 7], [7, 8], [5, 9], [9, 10], [10, 11], [11, 12], [9, 13], [13, 14], [14, 15], [15, 16], [13, 17], [0, 17], [17, 18], [18, 19], [19, 20]];
    const DIST = 0.5, THICK = 0.005, DOT = 0.0105, LIVE = 300, DRAWN = o.drawn > 0 ? o.drawn : 0.5; /* (how far off it is drawn, in metres; how thick a line is and how wide a joint's dot; how long a hand not seen stays drawn, in ms; its size as a share of the real hand's) */
    const D2 = Math.PI / 180, box = new THREE.BoxGeometry(1, 1, 1);
    const paint = { skin: new THREE.MeshBasicMaterial({ color: 0xcfe6ff, transparent: true, opacity: 0.85, depthTest: false, depthWrite: false }), gold: new THREE.MeshBasicMaterial({ color: 0xffd88a, transparent: true, opacity: 0.95, depthTest: false, depthWrite: false }) }; /* (the atlas's two colours) */
    const group = new THREE.Group(); group.renderOrder = 60; o.camera.add(group);
    const tints = o.tints || [0xcfe6ff, 0xcfe6ff]; /* (the first hand's colour and the second's: a page that knows which is the left and which the right can give each its own) */
    const AHEAD = new THREE.Vector3(0, 0, 1), way = new THREE.Vector3(), q = new THREE.Quaternion();
    const mk = (n) => { const g = new THREE.Group(), pts = [], bones = [], dots = [], skin = paint.skin.clone(); skin.color.setHex(tints[n]);
      for (let i = 0; i < 21; i++) pts.push(new THREE.Vector3());
      BONES.forEach(() => { const m = new THREE.Mesh(box, skin); m.renderOrder = 60; g.add(m); bones.push(m); });
      for (let i = 0; i < 21; i++) { const m = new THREE.Mesh(box, skin); m.renderOrder = 61; m.scale.setScalar(DOT); g.add(m); dots.push(m); }
      g.visible = false; group.add(g);
      return { g, pts, bones, dots, skin, t: -1e9, fresh: true, pinch: false, tip(k) { return pts[k]; } }; };
    const H = { group, hands: [mk(0), mk(1)], shown: 0, looks: 0 };
    let last = 0;
    const d3 = (p, r) => Math.hypot(p.x - r.x, p.y - r.y, (p.z || 0) - (r.z || 0));
    H.update = (hands, view, aspect, now, worlds) => {
      const dt = Math.min(0.1, Math.max(0.001, (now - last) / 1000)); last = now;
      const k = 2 * Math.tan((((view && view.across) || 68) * D2) / 2) * ((view && view.zoom > 0) ? view.zoom : 1), a = ((view && view.turn) || 0) * D2, c = Math.cos(a), s = Math.sin(a), ease = 1 - Math.exp(-dt * 26);
      H.shown = 0;
      for (let i = 0; i < 2; i++) {
        const hd = H.hands[i], lm = hands && hands[i] && hands[i].length >= 21 ? hands[i] : null;
        if (lm) {
          const mx = lm[9].x, my = lm[9].y;
          for (let j = 0; j < 21; j++) { const p = lm[j]; let dx = (mx + (p.x - mx) * DRAWN - 0.5) * k, dy = (0.5 - (my + (p.y - my) * DRAWN)) * k * (aspect || 0.75); if (a) { const ox = dx; dx = ox * c - dy * s; dy = ox * s + dy * c; }
            way.set(dx, dy, -1).multiplyScalar(DIST * (1 + Math.max(-0.3, Math.min(0.3, (p.z || 0) * 0.6 * DRAWN)))); /* (z: a point nearer the camera than the wrist is drawn a little nearer) */
            if (hd.fresh) hd.pts[j].copy(way); else hd.pts[j].lerp(way, ease); }
          hd.fresh = false; hd.t = now;
          const w = worlds && worlds[i] && worlds[i].length >= 21 ? worlds[i] : lm, learn = !!(VRE.pinchLearnOn && VRE.pinchLearnOn()), gap = learn ? VRE.pinchRatio(w, true) : d3(w[4], w[8]) / Math.max(1e-6, d3(w[0], w[9])); /* (measured in the hand's own space when the finder gives it, as the home's pinch is) */
          const lv = learn ? VRE.pinchSense.levels('main') : { on: 0.3, off: 0.48 }; /* (the home's own two levels, so the gold comes and goes when a pinch does: learnt ones when Pinch learns my hand is on, 2.79.0) */
          hd.pinch = hd.pinch ? gap < lv.off : gap < lv.on;
        }
        const on = now - hd.t < LIVE;
        hd.g.visible = on; if (!on) { hd.fresh = true; hd.pinch = false; continue; }
        H.shown++;
        for (let b = 0; b < BONES.length; b++) { const m = hd.bones[b], p0 = hd.pts[BONES[b][0]], p1 = hd.pts[BONES[b][1]], len = way.copy(p1).sub(p0).length();
          m.position.copy(p0).add(p1).multiplyScalar(0.5); if (len > 1e-6) { q.setFromUnitVectors(AHEAD, way.multiplyScalar(1 / len)); m.quaternion.copy(q); } m.scale.set(THICK, THICK, len); m.material = hd.pinch ? paint.gold : hd.skin; }
        for (let j = 0; j < 21; j++) { const m = hd.dots[j]; m.position.copy(hd.pts[j]); m.material = hd.pinch ? paint.gold : hd.skin; }
      }
      if (H.shown) H.looks++;
      return H.shown;
    };
    H.hide = () => { H.hands.forEach((hd) => { hd.g.visible = false; hd.t = -1e9; hd.fresh = true; }); H.shown = 0; };
    return H;
  };
