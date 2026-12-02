  // ---------- styles: how tiles and windows look ----------
  // One place for the look of the home's tiles and windows, so a look can be changed, added or taken away without
  // touching the code that lays them out. A style says, for a tile and for a window: the ground (its two colours, top
  // and bottom), the sheen, the rim, the corners, the shadow, the words' colour, and the outline of the tile aimed at.
  // Windows keep a dark ground and light words in every style: what apps draw inside them is drawn in light colours.
  //   VRE.styles            the looks, by name          VRE.style            the one in use
  //   VRE.setStyle(name)    change it, and keep it on this phone; then ask home.restyle() and windows.restyle()
  {
    const W = (a) => 'rgba(255,255,255,' + a + ')';
    const hex = (c) => { const m = /^#?([0-9a-f]{6})$/i.exec(c || ''); const n = m ? parseInt(m[1], 16) : 0x35507a; return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; };
    const mix = (c, to, k, a) => { const p = hex(c); return 'rgba(' + p.map((v, i) => Math.round(v + (to[i] - v) * k)).join(',') + ',' + a + ')'; };
    // an app's colour brought to a set strength and lightness, so that a row of them sits together: the hue is the
    // app's own, the rest is the style's (Itten: a palette is made by holding two of the three constant)
    const tone = (c, sat, light, a, shift) => { /* (shift, 2.65.0: turn the hue this many degrees; a gradient that turns its hue a little reads richer than one that only darkens) */
      const p = hex(c).map((v) => v / 255), mx = Math.max(p[0], p[1], p[2]), mn = Math.min(p[0], p[1], p[2]), d = mx - mn;
      let h = 0; if (d > 1e-6) h = mx === p[0] ? ((p[1] - p[2]) / d) % 6 : mx === p[1] ? (p[2] - p[0]) / d + 2 : (p[0] - p[1]) / d + 4; h = (h * 60 + 360 + (shift || 0)) % 360;
      return 'hsla(' + Math.round(h) + ',' + Math.round((d < 0.06 ? 0.08 : sat) * 100) + '%,' + Math.round(light * 100) + '%,' + (a == null ? 1 : a) + ')';
    };
    const SHORT = { 'Planetary Atlas': 'Atlas', 'Room measure': 'Measure', 'HVAC calculator': 'Calculator' }; /* (2.88.0) */
    VRE.styles = {
      // tinted glass: see-through, lit from above, a light rim (the first look, 2.31.0)
      glass: { label: 'Glass',
        tile: { layers: { wash: 0.24, contact: 0.55, grain: 0.035, glow: 0.22, vignette: 0.28, lip: 0.35, spec: 0.55 }, badge: { plate: 'app', size: 156, depth: 9, ground: 0.5, bevel: 0.5, gloss: 0.34, halo: 0.16, glyphShadow: 0.45 }, rad: 76, shadow: ['rgba(0,0,0,0.5)', 20, 7, 'rgba(8,13,26,0.35)'], body: () => ['rgba(58,76,112,0.50)', 'rgba(12,18,34,0.62)'], sheen: 0.17, rim: [W(0.78), W(0.28), W(0.16)], rimW: 4, disc: (app) => app.color, discHi: 0.34, discRing: W(0.4), glyph: '#ffffff', text: '#ffffff', textShadow: 'rgba(0,0,0,0.55)', outline: ['#fff3d6', 'rgba(255,216,138,0.9)'] },
        win: { rad: 46, body: ['rgba(44,60,94,0.88)', 'rgba(9,14,27,0.91)'], sheen: 0.12, rim: [W(0.62), W(0.22), W(0.14)], ink: '#e9eef5', rule: 'rgba(233,238,245,0.16)', spot: [W(0.10), 'rgba(233,238,245,0.35)'], hot: ['rgba(255,216,138,0.26)', '#ffd88a'] } },
      // paper: light cards with dark words and a soft shadow; easy to read in a bright room
      paper: { label: 'Paper', hand: true, /* (2.68.0: its words hand-printed) */
        tile: { layers: { wash: 0.14, contact: 0.30, grain: 0.07, glow: 0.16, vignette: 0.10, lip: 0.12 }, badge: { sketch: true, size: 156, glyphW: 8 }, /* (2.63.0: drawn by hand: 26-badge.js) */ rad: 54, shadow: ['rgba(0,0,0,0.45)', 22, 9, 'rgba(0,0,0,0.10)'], body: () => ['rgba(250,247,240,0.96)', 'rgba(232,227,216,0.96)'], sheen: 0, rim: ['rgba(255,255,255,0.95)', 'rgba(210,204,190,0.9)', 'rgba(170,163,148,0.9)'], rimW: 3, disc: (app) => app.color, discHi: 0.22, discRing: 'rgba(0,0,0,0.12)', glyph: '#ffffff', text: '#1c2230', textShadow: 'rgba(255,255,255,0)', outline: ['#1d6fa5', 'rgba(29,111,165,0.85)'] },
        win: { rad: 36, body: ['rgba(52,58,70,0.94)', 'rgba(30,34,43,0.95)'], sheen: 0.05, rim: ['rgba(250,247,240,0.85)', 'rgba(250,247,240,0.35)', 'rgba(250,247,240,0.25)'], ink: '#f4f1ea', rule: 'rgba(250,247,240,0.22)', spot: ['rgba(250,247,240,0.12)', 'rgba(250,247,240,0.45)'], hot: ['rgba(120,190,240,0.30)', '#8fd0ff'] } },
      // neon: near black, each tile edged and lit in its own app's colour
      neon: { label: 'Neon',
        tile: { layers: { glow: 0.22, vignette: 0.35, spec: 0.18 }, badge: { plate: 'dark', size: 150, rimApp: 4, glow: 16, glyph: (app) => VRE.styleTint(app), glyphGlow: 14, halo: 0.10 }, rad: 40, shadow: ['rgba(0,0,0,0)', 0, 0, 'rgba(0,0,0,0)'], body: () => ['rgba(6,8,14,0.86)', 'rgba(2,3,6,0.90)'], sheen: 0, rim: null, rimApp: 1, rimW: 6, glow: 18, disc: () => 'rgba(0,0,0,0)', discHi: 0, discRing: null, discApp: 5, glyph: '#ffffff', text: '#ffffff', textShadow: 'rgba(0,0,0,0.6)', outline: ['#ffffff', 'rgba(255,255,255,0.95)'] },
        win: { rad: 26, body: ['rgba(8,10,18,0.93)', 'rgba(2,3,6,0.95)'], sheen: 0, rim: ['rgba(90,230,255,0.95)', 'rgba(90,230,255,0.55)', 'rgba(180,110,255,0.75)'], ink: '#eafcff', rule: 'rgba(90,230,255,0.45)', spot: ['rgba(90,230,255,0.07)', 'rgba(90,230,255,0.6)'], hot: ['rgba(255,90,200,0.25)', '#ff7bd5'] } },
      // colour: each tile filled with its own app's colour, bold and flat
      colour: { label: 'Colour',
        tile: { layers: { contact: 0.45, grain: 0.04, glow: 0.22, vignette: 0.30, lip: 0.30, spec: 0.45 }, badge: { plate: 'frost', size: 156, depth: 7, ground: 0.35, bevel: 0.45, gloss: 0.26, halo: 0.14, glyphShadow: 0.4 }, rad: 64, shadow: ['rgba(0,0,0,0.45)', 18, 8, 'rgba(0,0,0,0.20)'], body: (app) => [mix(app.color, [255, 255, 255], 0.16, 0.95), mix(app.color, [0, 0, 0], 0.30, 0.95)], sheen: 0.10, rim: [W(0.55), W(0.2), W(0.1)], rimW: 3, disc: () => W(0.18), discHi: 0, discRing: W(0.55), glyph: '#ffffff', text: '#ffffff', textShadow: 'rgba(0,0,0,0.45)', outline: ['#ffffff', 'rgba(255,255,255,0.9)'] },
        win: { rad: 40, body: ['rgba(38,50,84,0.93)', 'rgba(16,22,42,0.95)'], sheen: 0.08, rim: [W(0.5), W(0.2), W(0.12)], ink: '#f2f5fb', rule: 'rgba(242,245,251,0.2)', spot: ['rgba(120,150,255,0.18)', 'rgba(170,190,255,0.5)'], hot: ['rgba(255,200,90,0.30)', '#ffc85a'] } },
      // plain: flat and solid, square-ish, nothing see-through: the cheapest to draw and the highest contrast
      plain: { label: 'Plain',
        tile: { badge: { plate: 'flat', size: 150, round: 0.16 }, rad: 18, shadow: ['rgba(0,0,0,0)', 0, 0, 'rgba(0,0,0,0)'], body: () => ['rgba(24,28,36,1)', 'rgba(24,28,36,1)'], sheen: 0, rim: [W(0.9), W(0.9), W(0.9)], rimW: 4, disc: (app) => app.color, discHi: 0, discRing: null, glyph: '#ffffff', text: '#ffffff', textShadow: 'rgba(0,0,0,0)', outline: ['#ffd400', 'rgba(255,212,0,0)'] },
        win: { rad: 14, body: ['rgba(24,28,36,1)', 'rgba(24,28,36,1)'], sheen: 0, rim: [W(0.9), W(0.9), W(0.9)], ink: '#ffffff', rule: W(0.5), spot: ['rgba(255,255,255,0.08)', W(0.75)], hot: ['rgba(255,212,0,0.25)', '#ffd400'] } },
      // studio (2.42.0): the design pass by the book. One family of line icons, drawn large, leads; the name follows in
      // one size and one weight for every tile and is never shrunk (long names are shortened instead); every app's
      // colour is brought to one strength and lightness; a quiet neutral ground with more air round it; and gold means
      // one thing only: this is the one you are aiming at.
      studio: { label: 'Studio',
        tile: { layers: { wash: 0.16, contact: 0.40, grain: 0.03, glow: 0.14, vignette: 0.22, lip: 0.25, spec: 0.22 }, badge: { k: 1.55, glyphW: 7, glyph: (app) => tone(app.color, 0.62, 0.72), haloColour: (app) => tone(app.color, 0.62, 0.55), halo: 0.22, glyphShadow: 0.5 }, layout: 'big', inset: 30, rad: 58, shadow: ['rgba(0,0,0,0.42)', 18, 6, 'rgba(0,0,0,0.18)'], body: () => ['rgba(34,37,46,0.80)', 'rgba(20,22,29,0.86)'], sheen: 0.05, rim: [W(0.30), W(0.12), W(0.08)], rimW: 2,
          icon: (app) => tone(app.color, 0.62, 0.72), iconW: 7, iconSize: 1.55, nameSize: 62, nameWeight: 600, short: (name) => SHORT[name] || name.replace(/ VR$/, ''), text: '#eef0f4', textShadow: 'rgba(0,0,0,0.35)', glyph: '#ffffff', outline: ['#ffd88a', 'rgba(255,216,138,0.85)'] },
        win: { rad: 40, body: ['rgba(34,37,46,0.93)', 'rgba(18,20,26,0.95)'], sheen: 0.04, rim: [W(0.32), W(0.14), W(0.10)], ink: '#eef0f4', rule: W(0.14), spot: [W(0.07), W(0.26)], hot: ['rgba(255,216,138,0.22)', '#ffd88a'] } },
      // water (2.66.0): each sign sealed in a small glass vial of water in the app's colour, which sloshes as the head
      // turns and ripples when aimed at (28-water.js); the tiles are dark glass so the water is what catches the eye
      water: { label: 'Water',
        tile: { layers: { contact: 0.5, grain: 0.03, glow: 0.24, vignette: 0.3, lip: 0.3, spec: 0.6, wash: 0.22 }, badge: { vial: true, size: 156 }, rad: 70, shadow: ['rgba(0,0,0,0.5)', 20, 7, 'rgba(8,13,26,0.35)'], body: () => ['rgba(30,52,82,0.55)', 'rgba(6,14,28,0.66)'], sheen: 0.14, rim: ['rgba(200,230,255,0.75)', 'rgba(200,230,255,0.25)', 'rgba(200,230,255,0.14)'], rimW: 4, disc: (app) => app.color, discHi: 0.3, discRing: W(0.4), glyph: '#ffffff', text: '#ffffff', textShadow: 'rgba(0,0,0,0.55)', outline: ['#fff3d6', 'rgba(255,216,138,0.9)'] },
        win: { rad: 46, body: ['rgba(30,52,82,0.88)', 'rgba(6,14,28,0.92)'], sheen: 0.12, rim: ['rgba(200,230,255,0.62)', 'rgba(200,230,255,0.22)', 'rgba(200,230,255,0.14)'], ink: '#e9f3ff', rule: 'rgba(233,243,255,0.16)', spot: [W(0.10), 'rgba(233,243,255,0.35)'], hot: ['rgba(255,216,138,0.26)', '#ffd88a'] } },
      // notebook (2.70.0): from the owner's own drawings in a ruled spiral notebook: the page ruled in pale blue with a red
      // margin and punched holes; each sign drawn in a ballpoint ink of its app's hue, gone over twice, wobbling and
      // running on past its ends, shaded by loose hatching (29-notebook.js); the words hand-printed
      notebook: { label: 'Notebook', hand: true,
        tile: { layers: { contact: 0.3, grain: 0.05, vignette: 0.06, ruled: 1, holes: 1 }, badge: { notebook: true, size: 150, glyphW: 7 }, nameShift: 34, rad: 12, shadow: ['rgba(0,0,0,0.42)', 18, 7, 'rgba(0,0,0,0.10)'], body: () => ['rgba(247,243,232,0.97)', 'rgba(236,231,217,0.97)'], sheen: 0, rim: ['rgba(255,255,255,0.7)', 'rgba(200,192,175,0.6)', 'rgba(170,160,140,0.7)'], rimW: 2, disc: (app) => app.color, discHi: 0, discRing: null, glyph: '#2a2a35', text: '#23232e', textShadow: 'rgba(255,255,255,0)', outline: ['#c98a12', 'rgba(201,138,18,0.8)'] },
        win: { rad: 20, body: ['rgba(40,44,56,0.95)', 'rgba(24,27,36,0.96)'], sheen: 0.04, rim: ['rgba(247,243,232,0.8)', 'rgba(247,243,232,0.35)', 'rgba(247,243,232,0.25)'], ink: '#f4f0e6', rule: 'rgba(150,180,215,0.35)', spot: ['rgba(247,243,232,0.10)', 'rgba(247,243,232,0.42)'], hot: ['rgba(255,216,138,0.26)', '#ffd88a'] } },
    };
    VRE.styleNames = Object.keys(VRE.styles);
    const kept = store.get('vrStyle', 'glass');
    VRE.styleName = VRE.styles[kept] ? kept : 'glass';
    VRE.style = VRE.styles[VRE.styleName];
    VRE.setStyle = (name) => { if (VRE.styles[name]) { VRE.styleName = name; VRE.style = VRE.styles[name]; store.set('vrStyle', name); if (VRE.type && VRE.type.useHand) VRE.type.useHand(!!VRE.style.hand); } return VRE.styleName; }; /* (2.68.0: a style may ask for the hand-printed lettering) */
    VRE.tone = tone; /* (2.62.0: for the badges, 26-badge.js) */
    VRE.styleTint = (app, a) => mix(app.color, [255, 255, 255], 0.25, a == null ? 1 : a); // (an app's colour, lightened a little: for an edge or a glow in it)
  }
