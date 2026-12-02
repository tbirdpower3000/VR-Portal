<!-- @author Claude | @tag CLAUDE-SAIL | @created 2026-12-01 | @baseline VR-Portal 7088390fd30360dec727c7c2c8d3b94202c8a544 -->
# Sailing

A small boat on an open sea drawn in pen on a ruled page, for a phone in a Google Cardboard viewer. Part of VR Portal:
it opens from the home's Sailing tile, or on its own at `apps/sail/`.

## How to sail

- **Look where you want to go** and the boat turns to follow. Look round behind you and it holds its course.
- **The wind** comes from one quarter and swings slowly. The red flag at the masthead streams away from it. Straight
  into the wind the sail flaps and the boat stops; across it is fastest.
- **The viewer's button** lowers and raises the sail.
- **Bottles:** a gull circling low over the water marks one. Sail up to it to read the note inside.
- **Islands:** sail near one to put it on your chart.
- **Creatures:** dolphins come to ride the bow of a boat under way; a whale blows, shows its back and lifts its
  flukes, or leaps clear far off; flying fish glide away from the bow; a turtle comes up for a breath; jellyfish drift
  near a boat at rest; and, seldom, a sea serpent's coils, after the sea monsters of the old charts. Look at one to
  count the sighting.

The sea is the same every time, and the boat is where you left it. Nothing is sent anywhere: the voyage is kept in
this browser only.

## Comfort

The view turns only when your head does; the boat follows your look, gently, at no more than 20 degrees a second,
and goes no faster than about six knots, gathering and losing way smoothly. The horizon stays level, the boat's bow
and mast stay before you, and it comes to rest before an island's shore, never with a jolt.

## Checks

```bash
node apps/sail/test/run-tests.cjs
```

Run in a desktop browser with a stand-in head; not a phone test.

## Versions

- **0.3.0** (2 Dec 2026): the dolphins and the whale are drawn models, in the same pen and ink, swimming by their own
  animations: the dolphins leap at the bow; the whale blows, shows its back, lifts its flukes as it dives, or leaps far
  off. Seen from any side they keep their shape. **Flat drawings** on the setup page brings back the drawings.
- **0.2.0** (1 Dec 2026): six creatures in pen, with sightings counted; notes held up above the horizon.
- **0.1.0** (1 Dec 2026): the first sailing: steering by looking, wind and sail, bottles with notes, islands to chart,
  the voyage kept.

## Credits

The dolphin and whale models are from the Animated Fish Pack by Quaternius (quaternius.com), CC0 1.0
(`models/CREDITS.txt`), drawn in the game in pen and ink. three.js's glTF loader and skeleton utilities (MIT) are in `vendor/`.
