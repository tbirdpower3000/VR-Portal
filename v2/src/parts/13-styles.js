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
    VRE.styles = {
      // tinted glass: see-through, lit from above, a light rim (the first look, 2.31.0)
      glass: { label: 'Glass',
        tile: { rad: 76, shadow: ['rgba(0,0,0,0.5)', 20, 7, 'rgba(8,13,26,0.35)'], body: () => ['rgba(58,76,112,0.50)', 'rgba(12,18,34,0.62)'], sheen: 0.17, rim: [W(0.78), W(0.28), W(0.16)], rimW: 4, disc: (app) => app.color, discHi: 0.34, discRing: W(0.4), glyph: '#ffffff', text: '#ffffff', textShadow: 'rgba(0,0,0,0.55)', outline: ['#fff3d6', 'rgba(255,216,138,0.9)'] },
        win: { rad: 46, body: ['rgba(44,60,94,0.88)', 'rgba(9,14,27,0.91)'], sheen: 0.12, rim: [W(0.62), W(0.22), W(0.14)], ink: '#e9eef5', rule: 'rgba(233,238,245,0.16)', spot: [W(0.10), 'rgba(233,238,245,0.35)'], hot: ['rgba(255,216,138,0.26)', '#ffd88a'] } },
      // paper: light cards with dark words and a soft shadow; easy to read in a bright room
      paper: { label: 'Paper',
        tile: { rad: 54, shadow: ['rgba(0,0,0,0.45)', 22, 9, 'rgba(0,0,0,0.10)'], body: () => ['rgba(250,247,240,0.96)', 'rgba(232,227,216,0.96)'], sheen: 0, rim: ['rgba(255,255,255,0.95)', 'rgba(210,204,190,0.9)', 'rgba(170,163,148,0.9)'], rimW: 3, disc: (app) => app.color, discHi: 0.22, discRing: 'rgba(0,0,0,0.12)', glyph: '#ffffff', text: '#1c2230', textShadow: 'rgba(255,255,255,0)', outline: ['#1d6fa5', 'rgba(29,111,165,0.85)'] },
        win: { rad: 36, body: ['rgba(52,58,70,0.94)', 'rgba(30,34,43,0.95)'], sheen: 0.05, rim: ['rgba(250,247,240,0.85)', 'rgba(250,247,240,0.35)', 'rgba(250,247,240,0.25)'], ink: '#f4f1ea', rule: 'rgba(250,247,240,0.22)', spot: ['rgba(250,247,240,0.12)', 'rgba(250,247,240,0.45)'], hot: ['rgba(120,190,240,0.30)', '#8fd0ff'] } },
      // neon: near black, each tile edged and lit in its own app's colour
      neon: { label: 'Neon',
        tile: { rad: 40, shadow: ['rgba(0,0,0,0)', 0, 0, 'rgba(0,0,0,0)'], body: () => ['rgba(6,8,14,0.86)', 'rgba(2,3,6,0.90)'], sheen: 0, rim: null, rimApp: 1, rimW: 6, glow: 18, disc: () => 'rgba(0,0,0,0)', discHi: 0, discRing: null, discApp: 5, glyph: '#ffffff', text: '#ffffff', textShadow: 'rgba(0,0,0,0.6)', outline: ['#ffffff', 'rgba(255,255,255,0.95)'] },
        win: { rad: 26, body: ['rgba(8,10,18,0.93)', 'rgba(2,3,6,0.95)'], sheen: 0, rim: ['rgba(90,230,255,0.95)', 'rgba(90,230,255,0.55)', 'rgba(180,110,255,0.75)'], ink: '#eafcff', rule: 'rgba(90,230,255,0.45)', spot: ['rgba(90,230,255,0.07)', 'rgba(90,230,255,0.6)'], hot: ['rgba(255,90,200,0.25)', '#ff7bd5'] } },
      // colour: each tile filled with its own app's colour, bold and flat
      colour: { label: 'Colour',
        tile: { rad: 64, shadow: ['rgba(0,0,0,0.45)', 18, 8, 'rgba(0,0,0,0.20)'], body: (app) => [mix(app.color, [255, 255, 255], 0.16, 0.95), mix(app.color, [0, 0, 0], 0.30, 0.95)], sheen: 0.10, rim: [W(0.55), W(0.2), W(0.1)], rimW: 3, disc: () => W(0.18), discHi: 0, discRing: W(0.55), glyph: '#ffffff', text: '#ffffff', textShadow: 'rgba(0,0,0,0.45)', outline: ['#ffffff', 'rgba(255,255,255,0.9)'] },
        win: { rad: 40, body: ['rgba(38,50,84,0.93)', 'rgba(16,22,42,0.95)'], sheen: 0.08, rim: [W(0.5), W(0.2), W(0.12)], ink: '#f2f5fb', rule: 'rgba(242,245,251,0.2)', spot: ['rgba(120,150,255,0.18)', 'rgba(170,190,255,0.5)'], hot: ['rgba(255,200,90,0.30)', '#ffc85a'] } },
      // plain: flat and solid, square-ish, nothing see-through: the cheapest to draw and the highest contrast
      plain: { label: 'Plain',
        tile: { rad: 18, shadow: ['rgba(0,0,0,0)', 0, 0, 'rgba(0,0,0,0)'], body: () => ['rgba(24,28,36,1)', 'rgba(24,28,36,1)'], sheen: 0, rim: [W(0.9), W(0.9), W(0.9)], rimW: 4, disc: (app) => app.color, discHi: 0, discRing: null, glyph: '#ffffff', text: '#ffffff', textShadow: 'rgba(0,0,0,0)', outline: ['#ffd400', 'rgba(255,212,0,0)'] },
        win: { rad: 14, body: ['rgba(24,28,36,1)', 'rgba(24,28,36,1)'], sheen: 0, rim: [W(0.9), W(0.9), W(0.9)], ink: '#ffffff', rule: W(0.5), spot: ['rgba(255,255,255,0.08)', W(0.75)], hot: ['rgba(255,212,0,0.25)', '#ffd400'] } },
    };
    VRE.styleNames = Object.keys(VRE.styles);
    const kept = store.get('vrStyle', 'glass');
    VRE.styleName = VRE.styles[kept] ? kept : 'glass';
    VRE.style = VRE.styles[VRE.styleName];
    VRE.setStyle = (name) => { if (VRE.styles[name]) { VRE.styleName = name; VRE.style = VRE.styles[name]; store.set('vrStyle', name); } return VRE.styleName; };
    VRE.styleTint = (app, a) => mix(app.color, [255, 255, 255], 0.25, a == null ? 1 : a); // (an app's colour, lightened a little: for an edge or a glow in it)
  }
