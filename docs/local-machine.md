# Working on Copper Creek from a Windows or Mac computer

For a Claude Code session on the owner's own computer, with a real graphics card. Paste this note in as the first
message. Copper Creek is the three.js western in `apps/frontier/` of the VR-Portal repository
(GitHub: tbirdpower3000/VR-Portal).

Two jobs: (1) run Copper Creek's checks and tour on the graphics card and report frame rates; (2) help turn a
Blender pack into glTF models. The cloud session that wrote this has only software graphics, so it cannot measure
either. Nothing here has been tried on a phone, and a desktop result is never a phone result.

## 1. Get the repository and tools

```
git clone https://github.com/tbirdpower3000/VR-Portal.git vr-portal
cd vr-portal
node --version
npm install playwright
npx playwright install chromium
```

`node --version` should say v22 or newer. If not, install Node 22 LTS from nodejs.org first. Read `CLAUDE.md` and
`STATE.md` in the repository before changing anything.

## 2. The browser must use the graphics card

The three Copper Creek tools all start Chromium with the software renderer, written straight into the code:

- `apps/frontier/test/run-tests.cjs` (one `chromium.launch` line)
- `apps/frontier/test/shot.cjs` (one `chromium.launch` line)
- `.claude/skills/run-copper-creek/driver.cjs` (one `chromium.launch` line)

Each passes `--use-angle=swiftshader --enable-unsafe-swiftshader`. There is no environment variable or flag that
switches this. Run as they are, they stay on the processor and the frame rates mean nothing for a graphics card.

Smallest change, to be made on the owner's computer (the cloud session did not make it): in each of the three
files, replace the `args` list with one chosen by an environment variable `CC_GPU`, for example

```
const GPU = { win: ['--use-angle=d3d11', '--use-gl=angle', '--enable-gpu', '--ignore-gpu-blocklist'],
              mac: ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] }[process.env.CC_GPU];
const args = GPU || ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'];
```

keeping `--autoplay-policy=no-user-gesture-required` in `shot.cjs` and `driver.cjs`, and passing `headless: false`
when `GPU` is set (a visible window is the surest way to get the real card). With no variable set, behaviour stays
as it is today, so the GitHub checks are unchanged. Keep this on a branch (see section 6).

Confirm the card is really used before trusting any number: run once with `headless: false` and open `chrome://gpu` in the same browser. "WebGL2: Hardware
accelerated" and the card's name should show. If it says SwiftShader or "Software only", stop and tell the owner.

Windows (PowerShell): `$env:CC_GPU="win"`. Mac (Terminal): `export CC_GPU=mac`. The commands below then run on the card.

## 3. Run the checks

```
node apps/frontier/test/run-tests.cjs
```

This runs at Low quality and prints `ok` or `FAIL` per check. Paste back the last lines and any `FAIL`.

To load only some feature parts (faster, for one part): open the page with `?only=town,signs`; `?only=none` loads none.
That is a page address option, not a command flag; `shot.cjs` can reach it with `--eval`, or open the page by hand.

## 4. Frame rates to paste back

```
node .claude/skills/run-copper-creek/driver.cjs --quality ultra --out out-ultra --tour > ultra.json
node .claude/skills/run-copper-creek/driver.cjs --quality high --out out-high --tour > high.json
node .claude/skills/run-copper-creek/driver.cjs --quality medium --out out-medium --tour > medium.json
```

(The report is printed as JSON; the redirect keeps it in a file, and progress lines still show on screen.)

Paste back, for each quality:

- the graphics card's name and the computer's make and model line (from `chrome://gpu`; no other personal details),
- per leg: `name`, `fps`, `seconds`, `triangles` and the draw-call figure,
- `featureErrors` and `pageErrors` (should be empty),
- whether the window ever stalled for more than a second.

Say plainly that these are desktop graphics card numbers. They rank costs; they do not say how a phone runs.
One picture for the eye: `node apps/frontier/test/shot.cjs shot.png 0.6 0 1 0 0.15 4 ultra`
(x y z yaw pitch distance quality), then send `shot.png`.

## 5. Blender: turning the pack into glTF

The CC0 "Wild West Buildings" pack by maxorbie (itch.io) is offered only as `.blend`. Download it by hand from
itch.io into a folder outside the repository, for example `~/west-pack/`, and keep the licence page's wording for the credits.
Check Blender is on the path with `blender --version` (on Windows it is often
`"C:\Program Files\Blender Foundation\Blender 4.x\blender.exe"`; on Mac `/Applications/Blender.app/Contents/MacOS/Blender`).

Convert one file:

```
blender -b saloon.blend --python-expr "import bpy; bpy.ops.export_scene.gltf(filepath='saloon.glb', export_format='GLB')"
```

Then:

1. Convert each building to its own `.glb`, one at a time, and read Blender's messages for errors.
2. Report each file's size. Copper Creek is meant to run on a phone, so a model should be small (ask before adding
   anything over about 1 MB, or with more than a few thousand triangles; Blender's Decimate or fewer materials help).
3. Look at each `.glb` in the page with `shot.cjs` before saying it is usable.
4. Put models in `apps/frontier/models/` only on a branch, with the licence and author named in the credits.
   See `.claude/skills/asset-pipeline/SKILL.md` for the house method (size, colour, hit boxes, credits).

## 6. What not to do

- Do not push to `main`. House rules require grading the change (`.claude/skills/grader/SKILL.md`) and then
  `node .claude/skills/ship-gate/prepush.cjs` saying PASS; the push is a separate command from the checks.
  If unsure, work on a branch (`git switch -c local-gpu-work`) and leave the push to the owner.
- Do not edit `v2/vr-engine.js` by hand; it is built from its sources.
- Do not say anything was tested on a phone. The owner does that.
- Do not break a file on purpose to prove a check (paused by the owner).
- Use plain words with the owner: few questions, working results, short reports.
