<!-- @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal a38e2b4960e7c43786cd7cb8e8d39da56ca0bea0 -->
# Sky viewer (apps/sky) — v0.2.0

The real sky round your head: 9,096 stars of the Yale Bright Star Catalogue, the 88 constellations with their lines
and names, and the Sun, Moon and eight planets where they are now. Runs on its own page or inside the VR Portal home
(`"inside": true`), on engine v1 (1.7.0 or later), like Skeet VR and Fruit Slicer VR.

## Using it

| Want | In the viewer | On a computer |
|---|---|---|
| Look round | turn your head | drag |
| Constellations on / off | a quick pinch (anywhere the camera sees the hand) | **L** |
| Run time on or back | pinch, move the hand sideways, let go (a quarter of the picture is about 5 hours) | **←** / **→** (Shift: a day) |
| Back to now | the viewer's button twice quickly | **N** |
| Line the sky up with north | the viewer's button once: with the compass if the phone gives one, otherwise the way you face becomes north | **C** (the way you face becomes north) |
| Ground: see-through or solid | look down at a **Ground** button (four round the bottom of the sky, 28 degrees up from straight down; inside a home that still has its look-down way, 40 degrees down) and pinch, or press the viewer's button | **G**, the **Ground** button, or `?ground=solid` / `?ground=clear` in the address |
| Home | look **straight down** at **Home** and pinch, or keep looking there 2.5 s; inside the home, hold the button too, and (while the home keeps its look-down way) looking at your feet goes home, as the sign there says; or Exit. On its own page just looking down does nothing | Exit |

Place: your location if this site was already allowed it (or **Use my location** on the setup page), otherwise
New York City (40.7128 N, 74.0060 W), a neutral public default. Inside the viewer nothing new is asked for.

A slow phone: `?q=low` (no Milky Way picture, no glow round the bright stars). `?ext=0`: no dimming by the air.

For checking against another source: `index.html?t=2026-11-30T03:00:00Z&lat=40.7128&lon=-74.0060` holds the clock at
that moment (UTC) and puts you at that place (degrees, east and north positive). Time can still be run on and back from there.

The ground starts **see-through**: the whole sphere is drawn, what is below the horizon at 70% of its brightness under
a faint green tint, with a clear horizon ring, ticks every 10 degrees and N, E, S, W. **Solid** hides what is below,
as before. The choice is kept on the phone; `?ground=` wins for that visit without changing what is kept.

## How it works

- `sky-math.js`: one 3x3 matrix per picture, J2000 to the room (precession IAU 1976, mean sidereal time IAU 1982;
  room +X east, +Y up, −Z north). In hour-angle terms H = LST − RA: east = −sin L·x + cos L·y,
  up = cos φ (cos L·x + sin L·y) + sin φ·z, north = −sin φ (cos L·x + sin L·y) + cos φ·z, for the of-date unit vector (x, y, z).
- `sky.js`: the stars are one `THREE.Points` draw call; the shader applies the matrix, sizes each star from its
  magnitude and colours it from B−V. Lines are one `LineSegments`, names one mesh from one 1024x1024 sheet (each
  name 3.2 degrees tall, the words about 2.6). Sun, Moon and planets: Astronomy Engine, once a second (ten a second
  while time is being run). By day the stars dim to half, so the sky can be seen at noon too (v0.3.0: the sky's colour is drawn by the sky sphere below).
- Compass: `webkitCompassHeading` (iPhone) or `deviceorientationabsolute` (Android), eased in slowly; inside the home
  the home's window is listened to as well, as the frame is passed only the plain reading.
- The pinch is `VRE.pinch`'s rule (v2/src/spatial.js), copied because this page runs on v1.
- The Moon is drawn with its phase: Astronomy Engine's lit fraction and the way to the Sun across the sky; the shader
  lights the part of the disc a sphere lit from the Sun would show. Star colour from B−V runs on to 2.5
  (`SKY.bvColour` in sky-math.js, the very ramp the shader is made from).
- (v0.3.0) The sky itself is one sphere behind everything, drawn first, the one full-screen pass (it replaces the flat
  background colour): night airglow, twilight from the Sun's true altitude (civil, nautical, astronomical), a haze along
  the horizon, and the Milky Way picture read in J2000 through the same matrix as the stars. Bright stars (under about
  magnitude 2) get a glow round the point; stars below 25 degrees twinkle, more the lower they are, none above; the air
  dims them toward the horizon (k = 0.2 magnitudes an airmass; `?ext=0` turns it off). The Moon is a lit sphere with the
  LROC colour map, lit from where the Sun really is (so its phase and bright limb are the true ones; libration is not
  shown), drawn 2.6 degrees across, 5 times true size, so the seas can be seen in a phone. Planets: size and strength
  from Astronomy Engine's magnitude. All pictures and the planet colours are named in `data/assets.json`.
- The way home: inside the home, if the home offers `VRE_HOST.lookDown` (engine 2.38.0 on, Claude's, as
  Code Lab asked), the Sky calls `lookDown(false)` so a look at your feet no longer goes home; holding the button still does. A home
  without it keeps its look-down way (48 degrees down for 1.5 s goes home): the Sky then says "Looking at your feet /
  goes home" near the bottom, keeps the Home mark, and puts the Ground buttons at 40 degrees down, above that line.
  Found at run time; no engine file is changed. Every way out runs `stop()`, so no listener is left on the home's window.

## Budget (phone)

v0.3.0: data 0.85 MB, over the 150 kB of STANDARD.md, as the brief allowed (1 to 2 MB): `milkyway-eso-2048.jpg` 287 kB,
`moon-lroc-2k.jpg` 447 kB, the rest as before. `?q=low` (a slow phone) fetches no Milky Way picture and draws no glow.
Frames a second at a phone's stereo size (844 x 390) in headless Chromium drawing on the CPU (SwiftShader, not a phone):
v0.2.0 59 (the browser's cap is 60); v0.3.0 48; v0.3.0 `?q=low` 59 (medians of three; the rig varies); v0.3.0 with the Milky Way picture off by hand 57. On the CPU the Milky Way picture costs the most; a phone's graphics chip
was not measured.

Before v0.3.0: data 106 kB (`stars.bin` 91 kB, `constellations.json` 15 kB), Astronomy Engine 116 kB, three.js r128 from the
same CDN copy as the games. Main thread per picture: one matrix (1.6 µs on the test machine); Sun, Moon and planets
0.4 ms once a second. Hand looks at most 30 a second (`VRE.lookGate`). No API keys, no server, no tracking.

## Checks

```
node apps/sky/test/run-tests.cjs     # sums vs Astronomy Engine (< 0.1 deg), the catalogue, Polaris, provenance, pinch numbers
node apps/sky/test/render.cjs        # headless Chromium: renders, no console errors, keys, pinch, two eyes, inside a stand-in home
node apps/sky/test/home.cjs          # inside the real home.html: made-up camera, the repo's stand-in hand finder, pinch, Exit
node apps/sky/tools/provenance.cjs   # after any change: rewrites provenance.json (the first check fails until you do)
```

Not known (never tried): the see-through ground and the Home mark in a Cardboard viewer, the neck in looking straight down, the picture rate with the see-through ground over much of the view, a real phone, a Cardboard viewer, the iPhone's compass heading inside the home's frame,
a real hand's pinch through the home's lent hand finder, the picture rate on the phone.

## Versions

- **v0.4.0** (30 Nov 2026, by Claude at the owner's word, not by Code Lab): two things asked for from the phone. The pale line between the two eyes is gone. And the constellations' lines and names are now drawn only round where the head is aimed (whole within 22 degrees, fading out by 34: the constellation looked at and its neighbours), so the sky is no longer covered in names; the stars, the Milky Way, the compass points, the Sun, Moon and planets and the buttons are as they were. Key S, or `?spot=0`, puts the lines and names back all over the sky; the choice is kept on the phone (`skySpot`). The head is this page's only pointer (the hand only pinches), so it is the head that lights them. Code Lab's own checks still pass unchanged (41 and 43). Not tried on a phone.
- **v0.3.0** (29 Nov 2026, Code Lab): nearer a photograph. The Milky Way from ESO/S. Brunier's eso0932a (CC BY 4.0; reprojected from the galactic frame to J2000, its stars taken out, by `tools/make-milkyway.py`; the owner's choice over NASA SVS's Gaia-based map, which is non-commercial and not shipped); bright stars glow by magnitude; twinkling near the horizon only; the air dims stars low down; the sky's own colour from the Sun's height (green-grey airglow at night, twilight spread by the Perez/Preetham rule and reddened low down); the Moon a sphere with NASA's LROC colour map, lit from the Sun at its true phase (drawn 5 times its true size); planets sized and brightened by magnitude, Mars, Jupiter and Saturn in measured colours; `?q=low`. Pictures named in `data/assets.json`. Not tried on a phone.
- **v0.2.0** (29 Nov 2026, Code Lab): the whole sphere, below the horizon too, through a see-through ground (or a solid one: the Ground button, G, `?ground=`, kept on the phone); the way home is now Home straight down (pinch, or 2.5 s), as looking down is ordinary use, and, inside a home that offers `VRE_HOST.lookDown`, the home's look-down way is turned off for the Sky (the home does from engine 2.38.0; without it the Sky says looking at your feet goes home); the Moon's phase; star colour past B−V 1.8; every exit takes its listeners off the home's window; the star catalogue's terms as VizieR states them. Not tried on a phone.
- **v0.1.2** (29 Nov 2026, Code Lab): the place used when the phone's own is not known is New York City, a public default; rebuilt on main at c3307b4.
- **v0.1.1** (29 Nov 2026, Code Lab): `?t=`, `?lat=`, `?lon=` hold the clock and the place, for checking against other sources (checked against JPL Horizons for 2026-11-30 03:00 UTC over New York City). By day the stars dim to half instead of going.
- **v0.1.0** (29 Nov 2026, Code Lab): first version.
