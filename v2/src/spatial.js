// VRE v2 version: 2.99.13
// The heading of what only v2 has. Each part is a file of its own in v2/src/parts/ (sizes, pinch, pointer, windows, apps,
// home, sky, passthrough, floor, shell, paint, video, styles, icons, type, backdrop, wall, viewer, hangar, blocks, tracker, tuning, screen, hand, wheel, badge, tile, water, notebook, inkworld). `node scripts/build-v2.cjs` joins them to v1/vr-engine.js to make
// v2/vr-engine.js. Change a part in its own file, shared parts in v1/vr-engine.js; never edit v2/vr-engine.js by hand.
  // =====================================================================================================================
  // v2: the spatial home. Look and pinch, floating windows, a home screen of icons, a see-through mode.
  // What a phone in a browser cannot do, and so what this does not try: it cannot see your eyes, so the middle of
  // your view stands in for where you are looking (a small ring marks it); and it cannot tell where you are standing,
  // only which way you are turned, so things stay put as your head turns but cannot hold their place as you walk.
  // =====================================================================================================================

