# Copper Creek

An open-world western in the browser, in third person, for a computer or a phone. Part of VR Portal, at
`apps/frontier/`. An original game in the western genre: its town, people and story are its own.

**Status:** version 0.1.0, an early block-out of the start area: the Brass Lantern saloon and the street outside it,
built from plain shapes but lit and surfaced as the finished game will be, with a playable cowboy. Checked in a desktop
browser; not yet tried on a phone or a graphics card.

## Play

- Computer: W A S D to move, Shift to run, the mouse to look (click the view to hold it), the wheel to come closer;
  Esc for the start card.
- Phone: the left half of the screen is a stick; drag on the right half to look.
- Graphics: Auto (the default) starts at High and steps down if pictures come slowly, or up if there is room; Ultra,
  High, Medium and Low by hand. High and Ultra draw at least 1920 pixels across.

## The start area

The Brass Lantern: a tall hall open to the roof beams; the bar with its back bar, mirror and bottles; card tables, a
piano, a stove; a chandelier and lanterns; stairs up to a balcony and a gallery over the bar, with the rooms' doors.
Swinging half-doors open onto a boardwalk porch under the saloon's false front and sign, and the dusty street, with
buildings across it, hitching rails, a trough, a wagon, cacti, and mesas in the haze. Late afternoon: a low sun throws
long shadows across the street and in through the side windows.

## How it is drawn

Current three.js (`vendor/`, MIT), physically based materials, film-like tone mapping, soft shadows (up to 4096),
multisampled edges, ground contact shading (GTAO) and a glow round the flames (bloom). Surfaces are made in code
(`js/textures.js`): wood planks, wallpaper, weathered paint, dusty ground, each with colour, bump and roughness, in a
painterly rather than photographic hand. The static scene is merged into one mesh per material, so it costs few draw
calls. Modules: `js/main.js` (renderer, effects, quality), `js/world.js` (the place, as data), `js/player.js` (the
cowboy, controls, camera, collision), `js/textures.js`.

## Next

Characters and detail from free libraries (CC0 first), following the asset-pipeline skill: an animated base character
with walk, run and idle, then the town's buildings and props.

## Versions

- **0.1.0** (3 Dec 2026): the start area as a block-out, lit and surfaced; a playable block-out cowboy in third person.

## Checks

```bash
node apps/frontier/test/run-tests.cjs                 # add --shots <folder> for pictures
```

Run in a desktop browser with software graphics: they rank costs; they say nothing of a phone or a graphics card.

## Credits

three.js and its add-ons (MIT, `vendor/LICENSE-three.txt`). Everything else in this version is made in code.
