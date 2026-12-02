---
name: art-director
description: The house rules for how tbirdpower3000's VR Portal and its games look - the layered badge icons, one family of signs, the six styles, colour, light, depth, sizes in degrees for the lenses, and what makes a game's art read as indie or AAA quality on a phone in a Cardboard viewer. Use before any change to how something looks (tiles, icons, windows, styles, scenes, a game's models, colours, effects, lettering), when the owner asks for it to look better, more polished, more depth, more like a real game, and with the art-sheet skill to judge the result.
---

# Art director

The owner sees all of this through two lenses on one phone, at a metre and a half. What looks rich on a desk monitor
can turn to mush there. These rules are what a change to the look is judged against. They are applied with the
**art-sheet** skill: take a sheet before, make the change, take one after, and look at both before saying it is better.

## 1. Light comes from above, everywhere

One light, high and slightly in front, for the tiles, the windows, the badges and the games' own models. So:
- top edges are lighter, bottom edges darker; a gloss sits on the upper half, never the lower;
- shadows fall down and a little forward, soft, never sideways;
- a thing that is meant to stand off what is behind it casts a shadow on it.

Two lights in one view (a badge lit from below on a tile lit from above) is the fastest way to look cheap.

## 2. Depth is built in layers, from the back

A sign or a button is not printed on its ground; it stands off it. The badge (`v2/src/parts/26-badge.js`) is the model:

| Layer | What it does | Leave it out when |
|---|---|---|
| shadow on the ground | says it is held off the tile | the style is flat (Plain) |
| edge (its thickness) | says it is a solid thing with a side | the style is flat |
| face, lighter at the top | the light from above | never |
| bevel: bright upper rim, shaded lower | catches the light at the edge | the face is dark (Neon) |
| gloss on the upper half | a surface, not a print | flat or dark styles |
| the sign, with a halo behind and a shadow on the face | the sign floats above the plate | never |

Each layer is drawn once, into the tile's picture, when the tile is made or restyled. Depth that costs work every
frame (a second pass, a blur over the camera picture, a mesh per layer) needs the efficiency bot first.

True stereo depth (a layer moved towards you in metres) barely shows at 1.5 m on a phone's screen: a few centimetres
is under a pixel of difference between the eyes. Use painted depth for the look, and real depth only where it is
large (the tile aimed at, lifted by `setLift`).

## 3. One family of signs

All signs are the line drawings in `v2/src/parts/14-icons.js`: one line weight, round ends, round joins, drawn in a box
100 across. An emoji is only the fallback for a tile with no drawing yet; a new tile gets a new drawing, added there
and named in `BY_APP` or `BY_NAME`. A drawing must read as its meaning at 60 pixels across: two or three strokes, no
fine detail, nothing thinner than the line weight.

## 4. Colour

- Each app keeps its own hue; the style sets strength and lightness (`VRE.tone(colour, saturation, lightness)`), so a
  row of different apps still sits together. Never paint a plate in an app's raw colour.
- Gold (`#ffd88a`) means one thing: this is the one you are aiming at.
- Words on a tile have at least 4.5:1 contrast with what is behind them, in every style.
- A see-through ground stays dark enough that white words read over a bright room.

## 5. Sizes, in degrees, for the lenses

| Thing | At least |
|---|---|
| a word | 2.3 degrees tall |
| a thing to pick | 3 degrees across |
| a sign on a tile | about 4 degrees across |
| a line in a drawing | about 0.15 degrees (thinner shimmers as the head moves) |

A tile is 15 by 10.5 degrees and its picture 600 by 420, so 40 pixels of the picture are one degree.

## 6. The styles keep their character

| Style | Badge |
|---|---|
| Glass | coloured plate, deep edge, strong gloss, sign shadowed |
| Paper | drawn by hand: watercolour wash, wobbly ink outline, hatching; its words hand-printed (Patrick Hand) |
| Neon | dark plate, rim and sign lit in the app's colour, glow instead of shadow |
| Colour | frosted white plate on the coloured tile |
| Plain | flat plate, no shadow, no gloss: the cheapest and the highest contrast |
| Studio | no plate; the large sign with a tinted halo and its own shadow |
| Notebook | the owner's own way of drawing (from their notebook, 1 Dec 2026): ruled page, red margin, punched holes; each line gone over twice, wobbling and running on past its end; closed shapes overlap where they meet; shade by loose uneven diagonal hatching, never a flat fill; ink in one coloured pen per sign, no plates. Draw through `VRE.pen` |
| Water | a sealed glass vial; live water in the app's colour (28-water.js), sloshing with the head |

A new style says what its badge is in `VRE.styles[..].tile.badge`, and which ground layers it takes in
`VRE.styles[..].tile.layers` (27-tile.js: contact, grain, glow, wash, vignette, lip, spec). A see-through style must
stay see-through: the middle of a Glass tile is checked at no more than 215 of 255.

Colour runs through, not side by side: the app's hue pools at the foot of its tile and glows behind its badge, and a
plate's gradient turns its hue a little (warmer at the top, cooler at the foot: `VRE.tone(c, s, l, a, shift)`).

Something that moves (Water) is a small shader square over a still picture, made only while its style is on.

## 6b. Drawing water in pen (from Sailing, 1 Dec 2026)

Seen from a seat in a small boat, eyes a metre above the water:
- A line lying flat on the water thins on the screen with the square of its distance: size it so, or it breaks into dots.
- Near (to about 14 m) you look down onto the water: draw on it (crest lines, fine strokes down their faces).
- Further off, waves stand up: draw them side-on, crest, hatched face, a curl and spray, well below eye height,
  or every crest lines up along the horizon. Give them paper behind the line and the depth test (cut out), so a near
  wave is never wiped by a far one drawn after it.
- Towards the horizon: a few loose dashes laid out by angle, never fine lines.

## 7. What makes a game look indie or AAA on this phone

What sells quality here is not polygons. In order of what it buys for what it costs:

1. **One art direction, held everywhere.** A chosen look (low-poly flat-shaded, toon with outlines, early-console
   pixel, clay) applied to every model, the sky, the lettering and the effects. Mixed looks read as unfinished.
2. **A palette of five or six colours per game**, with one accent for what matters (the target, the enemy, the thing
   to pick up). Everything else is quieter.
3. **Light and atmosphere:** a sky gradient, fog that fades far things into the sky's colour, one sun direction, a
   baked ambient-occlusion darkening where things meet the ground, a cheap blob shadow under anything that moves.
4. **Feedback, juice:** a hit flashes white for two frames, scales up and settles; particles burst along the hit;
   a short shake of the thing hit (never of the view); a sound for every action; numbers that pop and fade.
5. **Animation with weight:** ease in and out, squash and stretch on impact, anticipation before a big move; nothing
   starts or stops in a single frame.
6. **Lettering and menus that belong to the game:** one display face, the game's palette, the same badge-and-plate
   depth as the home.
7. **Calm comfort:** no motion of the view the head did not make, no flicker, no bright full-screen flashes.

Models, props, textures, skies and sounds from free libraries, and blocky stand-ins before them: the
**asset-pipeline** skill.

Keep the frame rate first: every one of these is cheap (vertex colours, one material, instancing, sprites for
particles, fog built into three.js). Ask the efficiency bot before anything that adds a pass, a real-time shadow map
or a texture over 1024 pixels.

## 8. Original only

Choose a look by its qualities (flat-shaded, toon, pixel), never by naming or copying a specific game's characters,
art, levels or look.
