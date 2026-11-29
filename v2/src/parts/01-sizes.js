  // ---------- sizes by angle ----------
  // In a viewer what matters is how much of your view a thing covers, not how many pixels: a target must cover at least
  // 3 degrees to be picked comfortably with the head. A thing w wide at distance d covers 2 atan(w / 2d).
  VRE.angle = (w, d) => (2 * Math.atan(w / (2 * d))) / D;   // degrees covered by a width w seen from d away
  VRE.sizeAt = (deg, d) => 2 * d * Math.tan((deg * D) / 2); // the width that covers deg degrees from d away
  VRE.MIN_TARGET_DEG = 3;
  // Words follow the same rule, and the sums matter. Through a 2015 Cardboard an iPhone's screen is 237 points to the
  // unit of tangent, so at the middle of the view one degree is about 4 pixels drawn at 1 pixel a point, 8 at 2, and
  // 12 at the screen's full 3. Words need about 20 pixels of height to read with ease, and the lens fitting softens
  // them a little more. Tried on the phone, 28 Nov: 1.4 degrees was hard to read, then 1.75 degrees was "still
  // unreadable", both drawn at 2 or under. So words are 2.3 degrees tall or more, and the home screen is drawn at 3.
  VRE.TEXT_DEG = 2.3;
  // keeps a picture of words sharp when it is seen at a slant or made smaller
  VRE.sharp = (tex) => { tex.anisotropy = VRE.aniso || 1; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; return tex; };

