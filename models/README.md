# Models for the 3D viewer

The home's *3D viewer* tile shows the model built into the engine, then every model listed here in `index.json`.
*Model ◀ ▶* in its window steps through them. Adding one needs no code.

## To add a model

1. Make a folder here, say `models/my-thing/`, and put a `model.json` in it (and any print files it uses).
2. Add one line to `index.json`: `{ "id": "my-thing", "title": "My thing", "url": "my-thing/model.json" }`.
3. Run the checks (`node tests/engine-v2.test.cjs` counts the models listed: raise that number by one) and push.

The `url` may also point at another project on the same site, for example `"../../Other-Project/model.json"`, so a
project can keep its model beside its own code. A file on a different site must allow being fetched from this one.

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
