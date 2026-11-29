  // ---------- the pinch ----------
  // Thumb tip to index tip, measured against the hand's own size so it reads the same near and far. It closes below
  // `on` and opens above `off` (two levels, so it cannot flutter at one), and a change must be seen twice running, so a
  // single odd sighting neither pinches nor lets go. The hand can be anywhere the camera sees it, low by the waist too.
  VRE.pinch = function (opts) {
    // coast: a pinch that is being held rides through a short loss of the hand (a missed look or two, a blurred
    // picture) for this many thousandths of a second before it is let go. Without it one missed look ended a drag
    // and cancelled a pick. The big hand-tracking kits do the same; the cost is that a hand really taken away
    // counts as letting go a fifth of a second late. An open hand that is lost is not held: only a pinch is.
    const o = Object.assign({ on: 0.3, off: 0.48, twice: 2, coast: 200 }, opts || {});
    let pinch = false, n = 0, ratio = 1, lostAt = 0;
    const d3 = (a, b) => Math.hypot(a.x - b.x, a.y - b.y, (a.z || 0) - (b.z || 0));
    return {
      get pinching() { return pinch; },
      get ratio() { return ratio; },
      // pts: the hand's 21 points (the 3D ones where there are any), or null when no hand is seen
      feed(pts) {
        if (!pts) {
          const now = performance.now();
          if (pinch && o.coast > 0) { lostAt = lostAt || now; if (now - lostAt <= o.coast) return true; }
          pinch = false; n = 0; lostAt = 0; return false;
        }
        lostAt = 0;
        ratio = d3(pts[4], pts[8]) / Math.max(1e-6, d3(pts[0], pts[9]));
        const says = pinch ? !(ratio > o.off) : ratio < o.on;
        if (says === pinch) n = 0;
        else if (++n >= o.twice) { pinch = says; n = 0; }
        return pinch;
      },
      reset() { pinch = false; n = 0; lostAt = 0; },
    };
  };

