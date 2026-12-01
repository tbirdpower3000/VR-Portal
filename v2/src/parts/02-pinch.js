  // ---------- the pinch ----------
  // Thumb tip to index tip, measured against the hand's own size so it reads the same near and far. It closes below
  // `on` and opens above `off` (two levels, so it cannot flutter at one), and a change must be seen twice running, so a
  // single odd sighting neither pinches nor lets go. The hand can be anywhere the camera sees it, low by the waist too.
  // coast: a pinch that is being held rides through a short loss of the hand (a missed look or two, a blurred
  // picture) for this many thousandths of a second before it is let go. Without it one missed look ended a drag
  // and cancelled a pick. The big hand-tracking kits do the same; the cost is that a hand really taken away
  // counts as letting go a fifth of a second late. An open hand that is lost is not held: only a pinch is.
  // (2.79.0) The rule itself now lives in the shared engine, VRE.pinchSense, which also measures each hand's pinches and,
  // when Pinch learns my hand is on, learns them. Given no `side`, it is the plain fixed rule it always was.
  VRE.pinch = function (opts) {
    return VRE.pinchSense(Object.assign({ twice: 2, coast: 200 }, opts || {}));
  };
