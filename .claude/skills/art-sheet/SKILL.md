---
name: art-sheet
description: Take a picture of every tile of the VR Portal home in every style, and of the view as the headset shows it, and set the before and the after side by side. Use before and after any change to how the home looks (tiles, icons, badges, styles, lettering, colours), to judge it against the art-director skill, and to show the owner the change in one picture instead of asking them to put on the headset.
---

# Art sheet

One picture says more than a description of a look, and it can be judged before the owner puts the headset on.

```bash
node .claude/skills/art-sheet/sheet.cjs --before origin/main --out <a folder the owner can open>
```

It starts the home in a desktop browser, as the quick set does, and writes:

| File | What it is |
|---|---|
| `now-sheet.png` | every tile, in every style, as drawn now |
| `now-view.png` | the two-eyed view, at the phone's size, in the style in use |
| `before-sheet.png`, `before-view.png` | the same for `--before <git ref>` |
| `compare.png` | the two sheets side by side, Before on the left |

Without `--before` it makes only the `now` pictures. Without `--out` it writes to a folder in the system's temporary
files and prints where.

## How to use it

1. Take a sheet before the change (or use `--before origin/main` after it).
2. Make the change, following the **art-director** rules.
3. Look at `compare.png` yourself (open the image), row by row and style by style: is every name still whole and
   centred, is every sign the right one, does each style keep its character, is anything cut off at a tile's edge?
4. Show the owner `compare.png` with the change. It is a desktop picture: say so, and never call it a phone test.

A sheet shows the tile pictures at half size and flat; how they read through the lenses, at a distance, can only be
judged on the phone. Put that in the "Waiting to be tried" table (project-state).
