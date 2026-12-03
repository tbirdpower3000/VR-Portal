---
name: asset-pipeline
description: Make and replace game art in tbirdpower3000's VR projects the way Zombie Siege's zombies were done - block out a blocky stand-in model first (written as a short list of boxes, turned into a .glb by a tool here), build the game and its hit areas around it, then swap in better models from free asset libraries (Quaternius, Kenney, KayKit, Poly Haven, ambientCG; CC0 first), keeping the blocks as a fallback. Covers characters, props, environment kits, textures, skies and sounds - finding, licences, fetching past blocked hosts, inspecting, fitting (size, colour, animation, hit boxes), checking the speed on a phone, and credits. Use when the owner asks for new or better characters, models, props, textures, skies or sounds in a game, for a stand-in model, or where free assets can come from.
---

# Asset pipeline: block out, then dress

Made 2 Dec 2026 from the Zombie Siege 1.9.0 work (the owner: "turn this work flow into a skill: Claude generates blocky
character models, then an asset library makes better characters; expand it to assets"). Apply with the
**art-director** rules (one look per game, light from above, sizes for the lenses), the **efficiency-bot** (measure
the cost), **art-sheet** style pictures before and after, and the house rules (grade, gate, credits, never claim a phone test).

## The tools (beside this page)

```bash
node .claude/skills/asset-pipeline/blockout.cjs parts.json out.glb   # a blocky model from a list of boxes
node .claude/skills/asset-pipeline/inspect.cjs model.glb ...         # size, triangles, bones, animations, pictures
node .claude/skills/asset-pipeline/pack.cjs model.gltf model.glb     # a .gltf with embedded data -> one .glb
node .claude/skills/asset-pipeline/fbx2glb.cjs in.fbx out.glb        # an FBX (animations kept) -> .glb, in a desktop browser
bash .claude/skills/asset-pipeline/itch-download.sh <itch page> <dir> [filter]   # a free itch.io pack, as a person would
# tailor/: dresses a base character in code (clothes painted by bone, hat and belt fixed to bones), cuts animations
```

`examples/zombie-block.json` is Zombie Siege's block zombie as data. `libraries.md` lists where assets come from,
their licences, and how to fetch past a blocked host.

## 1. Block out first

Before looking for a model, make the stand-in. It decides the game, not the art:
- **Write it as boxes** (`blockout.cjs`): each part a box with a size, a joint (`at`), a colour, whether it hangs from
  its joint (arms, legs), a parent. Each part is a named node, so a game can swing it. Faces are shaded with the light
  from above already in them. Keep to four or five colours from the game's palette.
- **Build the game around it**: speed, how many on screen, where it is hit, how it falls. Hit areas, sizes and the
  checks are settled now, against simple shapes, where nothing can hide a fault.
- **It stays**: the blocks are the fallback when a model cannot load, and an option ("Block zombies") for the owner.
- A game may also build the blocks in code, as Zombie Siege does (`build()`); the .glb is for sharing a stand-in
  between games, the 3D viewer, or Blender.

## 2. Find the better one

- **One library and one artist per game** (art-director rule 7.1): mixed kits look unfinished. Pick the pack whose
  look fits what the owner chose ("blocky figures, real world" took Quaternius's chunky low-poly zombies).
- **CC0 first** (`libraries.md`). Read the pack's own licence page, and keep its licence file.
- **glTF/GLB first**; FBX and Blend need converting (Blender is not on this machine). A pack's preview picture says
  what each model is meant to look like: keep it to compare colours against.
- **Phone budget** (check with `inspect.cjs`): a character under about 8,000 triangles and 50 bones; ten on screen at
  once is about 130,000 triangles for both eyes; one texture of 1024 or less, shared by the pack; under 1 MB a model.
  A prop under 2,000 triangles. Trim unused animations or pick the lighter model if a game needs many.

## 3. Fetch

See `libraries.md`: the **VR projects** environment allows the usual hosts; Google Drive refuses this machine, so use
the owner's Google Drive connector (embeddedfolderview to list, download_file_content to fetch). Put the files in a
scratch folder first, inspect them, then copy only what is used into the game's `models/` with `CREDITS.txt`.

## 4. Fit it into the game (what Zombie Siege needed)

- **Loader**: three.js r128's own `GLTFLoader.js` and, for characters, `SkeletonUtils.js` (to copy a skinned figure),
  vendored into the game's `vendor/` from the same three.js version, with its MIT licence. Load once at the start
  page; until loaded, or if loading fails, use the blocks.
- **Size**: scale so the model's height is the stand-in's (a person 1.78 m), feet on the ground (from its bounding
  box, in the resting pose).
- **Colour**: these games draw without colour correction, so set the model's texture to
  `map.encoding = THREE.LinearEncoding`; left as loaded it comes out darker and warmer (a bone-white ribcage came out
  orange). Compare with the pack's preview picture.
- **Light**: give it the game's own material (`MeshLambertMaterial({ map, skinning: true })`), so it is lit like the
  rest of the scene; one material per pack's texture, shared by every copy.
- **Animation**: one `AnimationMixer` per figure, updated in the frame loop (and while it falls). Walk or Run by its
  speed, each with its own pace and a random start so a crowd is not in step; `HitReact` once over the walk on a hit;
  `Death` once (clamped at its end) when stopped, then sink and give the figure back to a pool. Skinned meshes get
  `frustumCulled = false` (their box is the resting pose, not the moving one).
- **Hit areas**: never test shots against a skinned mesh: a ray meets it in its resting pose, arms straight out, and
  shots into the air beside it hit. Give each figure an unseen box round its **trunk in mid-stride**: play Walk a
  quarter through on a copy, take the hips, abdomen, torso, neck, head, shoulders, upper arms and upper legs bones,
  add about 6 cm beside the shoulders and 14 cm front and back, from the ground to the top of the head; set the figure's
  own meshes' `raycast` to nothing. The loader takes the dot out of bone names (`Shoulder.L` is `ShoulderL`).
- **Flash on a hit**: a second skinned material in white, swapped in and back, as the blocks do.
- **Pools**: a figure stopped goes back to a pool of its own kind (models and blocks apart), never made afresh.
- **A game with its own drawn look** (Sailing's pen on paper): do not use the model's colours. `VRE.ink3d(root)` (v2
  engine, 38-ink.js) draws any model, skinned or not, as a paper body with an ink outline and hand-wobbled hatching on
  its shaded side; call `VRE.ink3d.pixelRatio(renderer.getPixelRatio())` once. Small things hatched densely turn to a
  smudge: the hatching is spaced 9 points and only on the darker side.
- **Things in water**: a model sits lower than its drawing looked; measure where its top is against the water and the
  waves in front of it (Sailing's whale showed 0.6 m of back until raised 2 m). To show a tail, tip the nose down
  before sinking. Things far off may be drawn larger than life, as the drawings were (the old charts' whales).
- **Always count the triangles after converting**: a mesh with several colour areas came out of the exporter many
  times over (`fbx2glb.cjs` merges them first). Measure frame time with and without, as the efficiency bot asks.
- **Checks may need to name a kind**: random kinds make a check that depends on a target's width flaky (Zombie Siege's
  `MODELS.next = 'basic'`).

## 5. Props, environments, textures, skies, sounds

- **Props and environment kits** (no bones): load once, `clone()` for each copy; many of one kind is an
  `InstancedMesh`; a fixed scene can be merged into one mesh per material. Still the blocks first: grey boxes in the
  places the props go, played, then swapped.
- **Textures** (ground, walls): 1024 at most, repeating; colour map only on a phone (no normal or roughness maps
  unless the efficiency bot agrees). Set the encoding as above.
- **Skies**: a Poly Haven sky as a small JPG (2048 by 1024 at most, already tone-mapped), on an inside-out sphere or
  `scene.background`; HDR files are too heavy for a phone.
- **Sounds**: Kenney's CC0 sound packs; short OGG or MP3, loaded once; or the engine's own tones (`VRE.sound`), which
  need no files.
- **Fonts**: Google Fonts (OFL), as the home's Paper look uses Patrick Hand.

## 6. Check, measure, credit

- **The game's driver** in gaze and hand, three times over for anything that waits on time (soak). A new check: the
  models load, each figure is one of them, its height, it is animated, a hit flinches it, the blocks option works.
- **Pictures**: blocks beside models, and each kind beside the pack's preview; show the owner (a desktop picture, say so).
- **Measure** (efficiency bot): frame time with ten blocks against ten models, and the processor cost of the mixers
  alone. The test browser draws without a graphics chip, so it overstates drawing; say what only the phone can show.
- **Credits**: `models/CREDITS.txt` and the author's licence file; the README's version entry and credits line.
- **Waiting to be tried** (project-state): the row says how to turn it on and what to look for.

## Rules

Original work only: a library's characters in a game of ours are fine; a recreation of a specific existing game is
not. Nothing the owner made private goes public. Never mention defence or military agencies. Refer to the project as
tbirdpower3000's.
