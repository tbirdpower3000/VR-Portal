  // ---------- icons: one family of line drawings ----------
  // The tiles' signs were emoji: pictures from several families (some flat, some glossy, some plain marks) that the
  // phone draws as it pleases. A style may ask for these instead: one family, drawn here, all in the same line, the
  // same weight and the same roundness, in whatever colour the style gives. Each is drawn in a box 100 across,
  // centred on nought, and scaled where it is put.
  //   VRE.icons.keyOf(app)                        which drawing suits an app (by what it opens, else by its name)
  //   VRE.icons.draw(x, key, cx, cy, k, colour, w) -> true if there is such a drawing (else draw the app's own sign)
  {
    const TAU = Math.PI * 2;
    const L = (x, pts, close) => { x.beginPath(); pts.forEach((p, i) => (i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]))); if (close) x.closePath(); x.stroke(); };
    const C = (x, cx, cy, r, fill) => { x.beginPath(); x.arc(cx, cy, r, 0, TAU); if (fill) x.fill(); else x.stroke(); };
    const DRAW = {
      target(x) { C(x, 0, 0, 40); C(x, 0, 0, 23); C(x, 0, 0, 6, true); },
      fruit(x) { C(x, -2, 6, 33); L(x, [[-2, -27], [-2, -40]]); x.beginPath(); x.moveTo(-2, -36); x.quadraticCurveTo(14, -48, 24, -36); x.quadraticCurveTo(10, -28, -2, -36); x.stroke(); L(x, [[-42, 34], [40, -22]]); },
      planet(x) { C(x, 0, 0, 24); x.save(); x.rotate(-0.38); x.beginPath(); x.ellipse(0, 0, 46, 13, 0, 0.62, TAU - 3.76); x.stroke(); x.restore(); },
      star(x) { const s = (cx, cy, r) => { x.beginPath(); x.moveTo(cx, cy - r); x.quadraticCurveTo(cx, cy, cx + r, cy); x.quadraticCurveTo(cx, cy, cx, cy + r); x.quadraticCurveTo(cx, cy, cx - r, cy); x.quadraticCurveTo(cx, cy, cx, cy - r); x.closePath(); x.stroke(); }; s(-6, 4, 38); s(30, -28, 14); },
      play(x) { x.beginPath(); const a = -44, b = -30, w = 88, h = 60, r = 14; x.moveTo(a + r, b); x.arcTo(a + w, b, a + w, b + h, r); x.arcTo(a + w, b + h, a, b + h, r); x.arcTo(a, b + h, a, b, r); x.arcTo(a, b, a + w, b, r); x.closePath(); x.stroke(); x.beginPath(); x.moveTo(-10, -14); x.lineTo(16, 0); x.lineTo(-10, 14); x.closePath(); x.fill(); x.stroke(); },
      brush(x) { L(x, [[38, -40], [-2, 0]]); x.beginPath(); x.moveTo(-2, 0); x.quadraticCurveTo(-30, 2, -28, 26); x.quadraticCurveTo(-26, 40, -42, 40); x.quadraticCurveTo(-8, 46, 6, 22); x.quadraticCurveTo(12, 10, -2, 0); x.closePath(); x.fill(); x.stroke(); },
      half(x) { C(x, 0, 0, 38); x.beginPath(); x.arc(0, 0, 38, -Math.PI / 2, Math.PI / 2); x.closePath(); x.fill(); },
      cross(x) { C(x, 0, 0, 26); C(x, 0, 0, 5, true); L(x, [[0, -44], [0, -30]]); L(x, [[0, 30], [0, 44]]); L(x, [[-44, 0], [-30, 0]]); L(x, [[30, 0], [44, 0]]); },
      ruler(x) { L(x, [[-38, 36], [40, 36], [-38, -38]], true); L(x, [[-38, 14], [-26, 14]]); L(x, [[-38, -8], [-26, -8]]); L(x, [[-14, 36], [-14, 24]]); L(x, [[10, 36], [10, 24]]); },
      magnifier(x) { C(x, -9, -9, 27); L(x, [[11, 11], [40, 40]]); },
      bricks(x) { [[-40, 4, 38, 30], [2, 4, 38, 30], [-19, -30, 38, 30]].forEach((r) => L(x, [[r[0], r[1]], [r[0] + r[2], r[1]], [r[0] + r[2], r[1] + r[3]], [r[0], r[1] + r[3]]], true)); },
      bird(x) { L(x, [[-42, -4], [-18, -24], [0, -2], [18, -24], [42, -4]]); L(x, [[0, -2], [0, 14]]); C(x, 26, 26, 8); L(x, [[4, 16], [20, 24]]); },
      cube(x) { L(x, [[0, -42], [36, -22], [36, 20], [0, 42], [-36, 20], [-36, -22]], true); L(x, [[-36, -22], [0, -2], [36, -22]]); L(x, [[0, -2], [0, 42]]); },
      /* (a figure with its arms held out in front) */
      walker(x) { C(x, 0, -26, 13); L(x, [[-12, -8], [-12, 40], [12, 40], [12, -8]], true); L(x, [[-12, -2], [-40, -12]]); L(x, [[12, -2], [40, -12]]); },
      gear(x) { C(x, 0, 0, 13); C(x, 0, 0, 29); for (let i = 0; i < 8; i++) { const a = (i * TAU) / 8, c = Math.cos(a), s = Math.sin(a); L(x, [[c * 31, s * 31], [c * 43, s * 43]]); } },
      screens(x) { const box = (a, b, w, h) => L(x, [[a, b], [a + w, b], [a + w, b + h], [a, b + h]], true); box(-44, -26, 50, 36); box(-2, -14, 46, 34); L(x, [[18, 20], [18, 32]]); L(x, [[4, 34], [32, 34]]); }, /* (2.56.0: two screens, one before the other: the Second screen) */
      boat(x) { L(x, [[-44, 20], [44, 20], [32, 40], [-32, 40]], true); L(x, [[-6, 20], [-6, -44]]); x.beginPath(); x.moveTo(-2, -40); x.quadraticCurveTo(22, -8, 34, 12); x.lineTo(-2, 12); x.closePath(); x.stroke(); }, /* (2.73.0: a sailing boat, hull, mast and filled sail: the Sailing game) */
      gauge(x) { C(x, 0, -6, 36); L(x, [[0, -6], [22, -26]]); C(x, 0, -6, 5, true); L(x, [[-10, 30], [-10, 44], [10, 44], [10, 30]]); }, /* (2.88.0: a refrigerant gauge, the HVAC calculator) */
      home(x) { L(x, [[-40, 0], [0, -38], [40, 0]]); L(x, [[-28, -8], [-28, 38], [28, 38], [28, -8]]); L(x, [[-9, 38], [-9, 12], [9, 12], [9, 38]]); },
    };
    const BY_APP = { wall: 'play', video: 'play', paint: 'brush', surroundings: 'half', recenter: 'cross', room: 'ruler', things: 'magnifier', models: 'cube', blocks: 'bricks', birds: 'bird', webcam: 'screens', settings: 'gear', home: 'home', screen: 'screens' };
    const BY_NAME = [[/sail|boat/i, 'boat'], [/skeet|clay|shoot/i, 'target'], [/fruit|slice/i, 'fruit'], [/atlas|planet|solar/i, 'planet'], [/sky|star/i, 'star'], [/zombie|siege/i, 'walker'], [/video|film|watch/i, 'play'], [/paint|draw/i, 'brush'], [/setting/i, 'gear'], [/measure|room/i, 'ruler'], [/hvac|calculator/i, 'gauge']];
    VRE.icons = {
      names: Object.keys(DRAW),
      keyOf(app) { if (!app) return ''; if (app.app && BY_APP[app.app]) return BY_APP[app.app]; const hit = BY_NAME.find((r) => r[0].test(app.name || '')); return hit ? hit[1] : ''; },
      draw(x, key, cx, cy, k, colour, w) {
        const f = DRAW[key]; if (!f) return false;
        x.save(); x.translate(cx, cy); x.scale(k, k); x.strokeStyle = colour; x.fillStyle = colour; x.lineWidth = w || 7; x.lineCap = 'round'; x.lineJoin = 'round'; f(x); x.restore();
        return true;
      },
    };
  }
