# VR Portal

A spatial home screen, a set of games and tools, and the shared engine behind them, for a phone in a Google
Cardboard viewer. Everything runs in the phone's browser: there is nothing to install and no account to create.

**[Open VR Portal](https://tbirdpower3000.github.io/VR-Portal/)** · [Home screen](https://tbirdpower3000.github.io/VR-Portal/home.html) · [Privacy](PRIVACY.md) · [Safety and disclaimer](DISCLAIMER.md) · [Changelog](CHANGELOG.md)

> **Status:** in active development (home and v2 engine 2.98.0, v1 engine 1.27.0). It is built and tried on one
> phone model in the 2015 Cardboard viewer. Other phones and viewers may behave differently.

## What it is

- **A home screen you stand inside.** Tiles float around you, your own room shows through the rear camera, and
  windows open in the space in front of you. You aim with your head and choose with a pinch, the viewer's button, or
  by resting your aim on a tile.
- **Games and worlds.** Skeet VR, Fruit Slicer VR, Zombie Siege VR, Sailing, Blocks, the Planetary Modeling Atlas and a Sky viewer open from the home
  without leaving the viewer and without asking for the camera again.
- **Tools.** A video screen, a paint sheet, a room measure, an object finder, a bird tracker and a 3D model viewer that shows any
  project's parts, pulled apart and labelled.
- **A shared engine.** One script gives every app the two-eyed picture, lens correction, head tracking, the camera,
  the hand finder and sound, so a fix made once reaches all of them.

## Getting started

You need a phone with motion sensors and a rear camera, a current browser, and a Cardboard-style viewer that
leaves the rear camera uncovered.

1. Open <https://tbirdpower3000.github.io/VR-Portal/home.html> on the phone.
2. Press **Start** and allow motion and the camera when the phone asks.
3. Turn the phone sideways and put it in the viewer.
4. Look at a tile and pinch thumb to index finger with your hand held out in front of the viewer. The viewer's
   button, or resting your aim on a tile for a second, works too.

On an iPhone, switch Low Power Mode off first: with it on, the picture runs at half speed.

## What is on the home screen

| Group | Tile | What it does |
|---|---|---|
| Games | Skeet VR | Clay targets, aimed with a finger or by looking. |
| | Fruit Slicer VR | Slice thrown fruit with one hand, both hands, or your gaze. |
| | Zombie Siege | Hold off waves of zombies coming from in front. Aim by looking. |
| | Sailing | An open sea drawn in pen: sail by looking, find bottles with notes, chart islands. |
| | Planetary Atlas | The Solar System and its worlds as globes and maps. |
| | Sky | The real night sky, with constellations where you look. |
| | Blocks | Free building on a table: look where a block should go and pinch. |
| Tools | Video | A screen in the room for a video or a playlist. |
| | Paint | A sheet to draw on with your head or your hands. |
| | Room measure | Measures the room from where the walls meet the floor. |
| | Objects | Names the things the camera recognises, where they are. |
| | 3D viewer | A model in the round: turn it, pull it apart, step through its parts, read its measurements, see it life size or square-on. A print file of loose pieces is split into its pieces and shown one at a time. Models are plain files; see [models/README.md](models/README.md). |
| | Bird tracker | Finds a bird (or another animal) in the camera's view, boxes it, and draws a line to where it should be next. |
| Home | Surroundings | Your room, your room dimmed, or a scene: Sky, Waves or Hangar. |
| | Recenter | Brings everything back in front of you. |
| | Second screen | A wide panel beside the tiles to put windows on, side by side. |
| | Settings | Hand control, layout, visual style, tuning and features still being tried. |

Copper Creek, an open-world western for a computer with a keyboard and mouse, has its own repository and site:
[Western-Game](https://github.com/tbirdpower3000/Western-Game), played at https://tbirdpower3000.github.io/Western-Game/.

## Privacy

The camera picture is processed on the phone and is never sent, recorded or saved. There are no accounts, no
analytics and no advertising. Settings are kept in the browser on your phone. The full statement, including the
third-party services the pages load from, is in [PRIVACY.md](PRIVACY.md).

## Safety

You cannot see your surroundings well in a viewer. Clear the space around you, stay seated or standing in one
place, and stop if you feel dizzy, unwell or tired. See [DISCLAIMER.md](DISCLAIMER.md).

## Recent versions

- **2.98.0** (4 Dec 2026): a Webcam tile: your phone's camera, or what you see in the viewer, as a webcam on your computer (with OBS Studio).
- **2.97.0** (4 Dec 2026): the Bird tracker follows drones with BirdTrack: it allows for your head's turn, learns the camera by itself, and in testing found the target three times as often with far fewer false sightings.
- **2.96.0** (4 Dec 2026): the Bird tracker's drone finder keeps hold of what you follow with your head, finds smaller specks, and works against a deep blue sky.
- **2.95.0** (4 Dec 2026): a self-test in Settings: the app runs its scenes and simulations by itself and measures how smoothly the phone draws each.
- **2.94.0** (4 Dec 2026): drone tracking in the Bird tracker: a small speck moving on the sky is followed, shown close up, with the camera zooming in as it gets further away.

The full history, with what was confirmed on a phone and what was not, is in [CHANGELOG.md](CHANGELOG.md).

## For developers

### The engine

`v1/vr-engine.js` is one plain script with no build step, loaded by the games. `v2/vr-engine.js` is v1 plus the
spatial home (look and pinch, floating windows, tiles, scenes, the 3D viewer); it is built from `v1/vr-engine.js` and
one file per part in `v2/src/parts/` by `node scripts/build-v2.cjs`, and is never edited by hand.

| Part | What it does |
|---|---|
| `VRE.mirror`, `VRE.subdivide` | The two rules of repetition: the two eyes are one thing mirrored; the picture is split into parts, each half the size of the one above |
| `VRE.store` | Saved settings and rounds, in this browser only |
| `VRE.qr()` | The QR code on a setup page |
| `VRE.screen()` | The drawing surface, with its resolution lowered while frames run slow |
| `VRE.lens()` | Fitting each eye's picture to the Cardboard's lenses, from Google's viewer profile |
| `VRE.textPlane`, `VRE.drawText` | Signs made of text, in the scene |
| `VRE.OneEuro`, `VRE.med3`, `VRE.Motion` | The filters that steady a hand, and the atlas's tracker for a moving one |
| `VRE.camera()`, `VRE.lensChoice()` | The rear camera: the player's choice of lens (Auto, Fisheye, Regular), 60 pictures a second, recovery when it gives no picture |
| `VRE.hands()` | The hand finder: graphics chip first, processor if not; looks at a part of the picture that follows the hand |
| `VRE.steady`, `VRE.glide`, `VRE.handGuard` | Steady, continuous hand control: cleaned sightings, movement that glides and never overshoots, false input refused |
| `VRE.lookGate()` | When to look for the hand: never a repeated time, at most 60 times a second, 30 when the view is slow |
| `VRE.fileStore()` | Large data files kept in the phone's own store after the first download |
| `VRE.recorder()` | Keeps what the hand finder saw during play (points, no picture), for tuning against a real hand |
| `VRE.head()`, `VRE.eyes()` | Which way the head is turned (with the rotation-lock handling and recenter), and drawing the two eyes |
| `VRE.host`, `VRE.homeStart()`, `VRE.exitTo()` | Running inside the VR Portal home screen: lent camera, sound, hand finder; starting at once; Exit going back |
| `VRE.sound()` | Tones and noise, placed left or right |


```html
<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>
<script src="https://tbirdpower3000.github.io/VR-Portal/v1/vr-engine.js"></script>
```

**Versions are folders.** A game loads one fixed version (`v1`), which only grows: nothing in it changes what it
does or returns. A change that could alter how a game behaves goes into a new folder, so a mistake cannot break
every game at once.

### Adding to it

- **A tile:** one entry in `apps.json`, and for a window one entry in `home.html`. See [AGENTS.md](AGENTS.md).
- **A model for the 3D viewer:** a description file in `models/`. No code. See [models/README.md](models/README.md).
- **An app in its own folder:** see [STANDARD.md](STANDARD.md) and `apps/sky/` for an example.

### Repository layout

- `index.html` — the start page. `home.html` — the home screen. `xr.html` — a probe for XR browsers.
- `v1/`, `v2/` — the engines; `v2/src/` holds v2's sources. `fonts/` — the typefaces the home uses.
- `apps.json` — the tiles. `apps/` — apps that live in this repository. `models/` — models for the 3D viewer.
- `older/` — three earlier versions of the home, kept whole as a way back.
- `examples/` — small live pages for the engine. `tests/`, `scripts/` — checks and the build.
- `docs/notes.md` — the engineering notebook. `CHANGELOG.md` — every version.
- `CLAUDE.md`, `AGENTS.md`, `STANDARD.md` — the working rules for contributors and coding agents.

### Checks

```bash
node tests/quick.test.cjs        # the most important checks, under a minute; run before every push
node tests/engine.test.cjs       # the v1 engine
node tests/engine-v2.test.cjs    # the full set for the home and v2, about seven minutes
```

GitHub runs all of them on every push, then fetches Skeet VR, Fruit Slicer VR and Zombie Siege VR and plays each against this copy
of the engine. The checks run in a desktop browser with a stand-in camera and hand; they cannot stand in for a
phone, and nothing is described as tried on a phone unless the owner has done so.

## Credits and licence

Built with Claude by tbirdpower3000 and contributors; the Sky viewer by Code Lab. Hand tracking, gesture and object
recognition by Google MediaPipe Tasks (Apache-2.0). 3D by three.js (MIT). Typefaces: Inter and Patrick Hand (SIL Open Font Licence).
Lens figures from Google's Cardboard viewer profile. This project is not affiliated with or endorsed by Google or
any other company whose software or hardware it uses.

Code released under the Apache-2.0 licence (see [LICENSE](LICENSE)).
