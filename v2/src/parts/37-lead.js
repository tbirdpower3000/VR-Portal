  // ---------- leading the search: the finder looks where the hand is going (2.90.0) ----------
  // (The owner: "can we improve the hand finder's accuracy", after the arm model.) The finder looks at a part of the
  // camera's picture half as wide as the whole, where a hand at arm's length is large enough to find, and that part
  // used to move only when the hand came near its edge; a quick move, or a turn of the head, could carry the hand out
  // of it, and then the part went round a fixed round of places. This leads it instead: an arm model (VRE.armModel)
  // follows the hand in the room, so it knows which way the hand is going, and it knows that the head's turn moves
  // the hand across the picture while the hand stays where it is. Before each look, the part is centred on where the
  // hand should be now: the hand stays in the middle of what is looked at, where the finder sees it best, and moves
  // little within it from one look to the next, which is what the finder's own following expects. When the hand is
  // missed, the next looks are where it was going, for as long as the arm model still holds it (0.4 s), and only then
  // the usual round. One hand only: while two are looked for, or the whole picture is, it leaves the part alone.
  //   const lead = VRE.handLead({ hands })   hands: what VRE.hands gives (its roi is the part that is moved)
  //   lead.before(now, view, q)    before a look: view, what the camera's picture covers (pass.view); q, the head's turn
  //   lead.after(lm, worlds, now, view, q)    after hands.roiAfter, with the hand followed (or null) and its metres
  //   lead.leads, lead.missLeads, lead.refound, lead.resets (head jumps), lead.arm, lead.at (the place led to, for the dev view)
  VRE.handLead = function (o) {
    const roi = o.hands.roi, arm = VRE.armModel({ side: 'R' }), dir = new THREE.Vector3(), qi = new THREE.Quaternion();
    const L = { arm, leads: 0, missLeads: 0, refound: 0, resets: 0, at: null, missed: false }, qWas = new THREE.Quaternion(); let qSet = false;
    // a sudden jump in the head's turn that no head makes in one look (Straight ahead set, or the sensor caught up):
    // where the hand was in the room no longer says where it is in the picture, so the arm starts again (QC, 2.90.0)
    const jumped = (q) => { const j = qSet && qWas.angleTo(q) > 0.35; qWas.copy(q); qSet = true; if (j) { arm.reset(); L.resets++; } return j; };
    const fv = { across: 0, aspect: 0.75, turn: 0, zoom: 1, q: null, worlds: null };
    // a way in the room, back to a place in the camera's picture: the arm model's own reckoning, the other way round
    const toPicture = (v, view, q) => {
      dir.copy(v).applyQuaternion(qi.copy(q).invert()); if (dir.z > -0.05) return null;
      const k = 2 * Math.tan(((view.across || 68) * Math.PI) / 360) * (view.zoom > 0 ? view.zoom : 1), aspect = view.w && view.h ? view.h / view.w : 0.75, an = ((view.turn || 0) * Math.PI) / 180;
      let dx = dir.x / -dir.z, dy = dir.y / -dir.z; if (an) { const c = Math.cos(an), s = Math.sin(an), ox = dx; dx = ox * c + dy * s; dy = -ox * s + dy * c; }
      return { x: dx / k + 0.5, y: 0.5 - dy / (k * aspect) };
    };
    L.before = (now, view, q) => {
      L.at = null; if (!view || !q) return; jumped(q); if (roi.two || roi.s >= 1 || !arm.ok) return;
      const s = Math.min(0.4, Math.max(0, (now - arm.seenAt) / 1000)), p = arm.ahead(s, dir) && toPicture(dir, view, q);
      if (!p || p.x < -0.1 || p.x > 1.1 || p.y < -0.1 || p.y > 1.1) return;
      roi.cx = Math.max(0, Math.min(1, p.x)); roi.cy = Math.max(0, Math.min(1, p.y)); roi.lost = Math.min(roi.lost, 1); /* (while led, the round of places waits) */
      L.at = { x: roi.cx, y: roi.cy }; L.leads++; if (L.missed) L.missLeads++;
    };
    L.after = (lm, worlds, now, view, q) => {
      if (!view || !q) return;
      if (lm && L.missed) L.refound++;
      L.missed = !lm && arm.ok;
      fv.across = view.across; fv.aspect = view.w && view.h ? view.h / view.w : 0.75; fv.turn = view.turn; fv.zoom = view.zoom; fv.q = q; fv.worlds = worlds || null; /* (one object, kept: nothing new each look) */
      arm.feed(lm || null, now, fv);
    };
    return L;
  };
