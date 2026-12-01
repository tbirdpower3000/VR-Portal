# Models for the 3D viewer

The home's *3D viewer* tile shows the model built into the engine, then every model listed here in `index.json`.
*Model ◀ ▶* in its window steps through them. Adding one needs no code.

## To add a model

1. Make a folder here, say `models/my-thing/`, and put a `model.json` in it (and any print files it uses).
2. Add one line to `index.json`: `{ "id": "my-thing", "title": "My thing", "url": "my-thing/model.json" }`.
3. Run the checks and push. `tests/engine-v2.test.cjs` knows the list exactly, in one check: raise both its counts
   (`gm.list.n === …` and `… models listed, showing Modular headset`) by one and add the title, in order, to its list
   of titles.

The `url` may also point at another project on the same site, for example `"../../Other-Project/model.json"`, so a
project can keep its model beside its own code. A file on a different site must allow being fetched from this one.

## A print file with several pieces in it

A file exported as a whole plate of loose pieces is split into its pieces by a tool:

```bash
node scripts/split-stl.cjs my-plate.stl models/my-kit "My kit"
```

It writes one print file a piece into the folder, sets the pieces out as a tidy tray, and writes `model.json` with a
first guess at each piece's name (edit the names, `about` and `spec` afterwards; add `--up y` if the file's up is y,
`--unit cm` and so on if it is not in millimetres). The model is marked `"kit": true`: the viewer then shows a picked
piece by itself, large, with its own measurements. Add the line to `index.json` as for any model.

## What a model.json says

```json
{
  "title": "Phone stand",
  "size": 0.36,
  "parts": [
    { "id": "base", "name": "Base", "colour": "#8fa3b8", "move": [0, -30, 0],
      "about": "One or two short lines about the part.", "spec": "PETG, 20% fill",
      "shapes": [ { "plate": [90, 110, 10, 6], "turn": [90, 0, 0], "at": [0, 3, 0] } ] }
  ]
}
```

- **Units** are the model's own: millimetres unless the file says `"unit": "cm"`, `"m"` or `"in"`. The viewer
  shows the measurements in that unit and uses it for Life size. `size` is how big it is shown, in metres across its largest
  measure (0.1 to 0.6; 0.42 if left out). The model is centred by itself.
- **A part** is one thing that comes away when the model is pulled apart. `move` is how far it goes, in the model's
  units; left out, the part goes straight out from the middle. `colour` left out is taken from a set of eight.
  At most 40 parts.
- **Shapes**, each with an optional `at` (its middle), `turn` (degrees about x, y, z), `colour` and `opacity`:
  - `"box": [width, height, depth]`
  - `"cylinder": [radius, height]` (upright; turn it to lay it down)
  - `"sphere": [radius]`
  - `"plate": [width, height, corner radius, thickness]`, with optional `"holes": [[width, height, corner, x, y], ...]`
  - `"ring": [outer radius, inner radius, thickness]`
  - `"stl": "file.stl"`: a print file lying beside the description (either kind of STL; up to 15 MB, but keep it
    small: a phone draws every triangle twice, once for each eye. Under 20 000 triangles its edges are drawn too).

`stand/` is written as shapes; `bracket/` is read from a print file.

## Buildings' systems (2.77.0)

A model can be a building's heating and cooling as well as a thing to print. Three more things may be written in its description:

- on a part, `"layer": "supply"` (any short word): the viewer's **Layer** button shows one layer by itself;
- on a part, `"docs": [{ "title": "Installation", "confidence": "exact" }]`: what documents there are for a piece of equipment (see the manual-finder skill for the four confidences);
- on the model, `"air": [{ "kind": "supply", "path": [[x, y, z], ...] }]`: where air, water or refrigerant goes, for the **Air and water** button to show moving. Kinds: `supply`, `return`, `hot`, `cool`, `refrigerant`.

`hvac-detailed/` holds the same four systems modelled in more detail (louvred cabinets, an outdoor unit with fins and
a fan grille, dampers, slatted registers, a pleated filter, a drain trap). `make_hvac.py` there builds each as a
Blender scene, and `scripts/blender_to_model.py` turns any Blender scene, or a GLB, FBX, OBJ, STL or USD file, into a
model folder: each top-level object a part, one print file per material so a part keeps its colours, material alpha
for see-through shapes, and `layer`, `move`, `about`, `spec` and `docs` taken from the object's custom properties; a
curve with an `air` property becomes a path. How to run both is at the top of `make_hvac.py`.

`example-hvac/` holds four example systems in one example house (central air, ductless splits, heat pump with emergency heat, boiler and heating coil), written by `node models/example-hvac/build.cjs`. They are made up: not a real house and not real equipment.
