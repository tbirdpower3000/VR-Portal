  // ---------- see-through ----------
  // The rear camera's picture behind everything, the same flat picture in both eyes: it shows the room, it does not
  // give it depth. One dial blends three things: the camera as it is (0), the camera dimmed so windows stand out (0.5),
  // and a whole surrounding scene in place of the room (1).
  // The picture is the very video that the hand finder already reads, sent to the graphics chip once a picture; it is
  // never opened or decoded a second time. It is laid out by angle (the camera's view across, in degrees), so a thing
  // straight ahead in the room is straight ahead in the viewer. The widest camera sees more than the eye does through
  // the lenses, so only the middle of its picture ends up in view.
  // const pass = VRE.passthrough({ camera, scene, vid, across: 100 });   pass.set(0..1)   pass.update()  each picture
  VRE.passthrough = function (o) {
    const FAR = 90, camera = o.camera;
    // The camera gives 60 pictures a second; the room behind everything does not need them all. Each one sent to the
    // graphics chip costs time the drawing needs (the phone's report of 28 Nov: 41 pictures a second at home, 97% of
    // them late). So the picture is sent 30 times a second at most, and not at all while the sky covers it.
    const tex = new THREE.Texture(o.vid);
    tex.minFilter = tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = false; tex.format = THREE.RGBFormat;
    let sentAt = 0;
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, depthTest: false, depthWrite: false }));
    plane.renderOrder = -20; plane.position.z = -FAR; plane.frustumCulled = false;
    camera.add(plane);
    const sky = new THREE.Mesh(new THREE.SphereGeometry(60, 48, 24), new THREE.MeshBasicMaterial({ map: o.sky || VRE.skyTexture(), side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false }));
    sky.renderOrder = -10; sky.frustumCulled = false; sky.scale.x = -1; // seen from inside, so flipped to read the right way round
    o.scene.add(sky);
    const P = { value: 0, across: o.across || 100, base: o.across || 100, w: 0, h: 0, turn: 0, live: false };
    const api = {
      plane, sky, state: P,
      get value() { return P.value; },
      // 0 the room as the camera sees it, 0.5 the room dimmed, 1 the scene in its place
      set(v) {
        P.value = v = Math.max(0, Math.min(1, v));
        const b = v <= 0.5 ? 1 - v * 1.3 : 0.35 * (1 - (v - 0.5) * 2);
        plane.material.color.setScalar(Math.max(0, b));
        sky.material.opacity = v <= 0.5 ? 0 : (v - 0.5) * 2;
        sky.visible = v > 0.5;
        plane.visible = P.live && v < 1;
        if (!P.live) { sky.visible = true; sky.material.opacity = 1; } // no camera: the scene is all there is
        if (P.dark) { sky.visible = false; plane.visible = false; }    // black: neither the room nor the scene, nothing but what floats in it
      },
      // dark(true): a completely black surrounding, for watching a video with nothing else in sight; dark(false): back to the dial's setting
      dark(on) { P.dark = !!on; this.set(P.value); return P.dark; },
      get isDark() { return !!P.dark; },
      get view() { return { across: P.across, w: P.w, h: P.h, turn: P.turn, live: P.live, zoom: P.zoom || 1 }; }, /* (what the camera's picture covers: for placing what is recognised in it) */
      // the camera's view across, in degrees (the widest lens is about 100, the ordinary one about 68), and whether the
      // picture is turned a quarter with the phone (rotation lock)
      update(turnDeg) {
        const vw = o.vid.videoWidth, vh = o.vid.videoHeight, live = !!(vw && vh && o.vid.readyState >= 2);
        if (live !== P.live) { P.live = live; api.set(P.value); }
        const t = performance.now();
        if (live && plane.visible && t - sentAt >= 1000 / (o.perSecond || 30) - 2) { sentAt = t; tex.needsUpdate = true; P.sent = (P.sent || 0) + 1; }
        if (!live || (vw === P.w && vh === P.h && (turnDeg || 0) === P.turn)) return;
        P.w = vw; P.h = vh; P.turn = turnDeg || 0;
        size();
      },
      // across(degrees): a new view across for the camera's picture, laid out again at once. (Why: when the camera
      // zooms in by f, its picture covers 1/f of the angle it did; the picture is then laid over that smaller angle,
      // so the room keeps its size in the viewer instead of swelling. The hand finder and the bird tracker read
      // view.across each picture, so they follow it with no change of their own.)
      across(deg) {
        if (!(deg > 0)) return P.across;
        if (Math.abs(deg - P.across) < 1e-6) return P.across; /* (unchanged: nothing to do) */
        P.across = deg;
        if (P.w && P.h) size(); /* (no picture yet: update() sizes it when the first one comes) */
        return P.across;
      },
      dispose() { camera.remove(plane); o.scene.remove(sky); tex.dispose(); },
    };
    // the picture's size and turn in the view, from the camera's view across (shared by update() and across())
    function size() {
      const vw = P.w, vh = P.h;
      // True size first: the picture as wide as the camera's own view. But the eye sees about 42 degrees up and down
      // through the lens, more than a sideways camera picture is tall, and bands of black above and below spoil it
      // more than a little enlargement does. So it is enlarged just enough to cover the view (P.zoom says by how much;
      // 1 is true size). Turned a quarter with the phone, width and height swap roles.
      // The enlargement is worked out from the angle given at the start (P.base), not from P.across: when across() narrows
      // the angle for a zoomed camera, the picture shrinks with it and the room stays its size (black shows round the
      // smaller picture), rather than being blown up again to cover the view, which would make the room swell.
      const trueW = 2 * FAR * Math.tan((P.across * D) / 2), baseW = 2 * FAR * Math.tan((P.base * D) / 2), cover = 2 * FAR * Math.tan(42 * D), turned = Math.abs(P.turn) === 90;
      const tall = (trueW * vh) / vw, baseTall = (baseW * vh) / vw, need = Math.max(cover / (turned ? baseW : baseTall), cover / (turned ? baseTall : baseW), 1);
      P.zoom = need;
      plane.scale.set(trueW * need, tall * need, 1);
      plane.rotation.z = P.turn * D;
    }
    api.set(o.value != null ? o.value : 0);
    return api;
  };

