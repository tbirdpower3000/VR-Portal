# For any coding agent working in tbirdpower3000's VR-Portal

Read `CLAUDE.md` at the top of this repository before changing anything: it holds the full house rules. This file
repeats the ones that matter most, for agents that do not read `CLAUDE.md` by themselves.

## What this project is

A phone-VR home screen (an iPhone in a Google Cardboard) served by GitHub Pages straight from `main`. The owner is not
a programmer. Every push to `main` reaches the phone within about ten minutes, **whether or not the checks pass**. A
script error in `home.html` leaves the owner locked out of the app. That has happened once already.

## Adding a tile: two files, and only two

- `apps.json` lists the tiles, one entry per tile.
- `home.html` holds what a window-type tile opens, in the `APPS` object. The entry's `app` value is the key in `APPS`.

A tile that opens a web page:

```json
{ "name": "My Game", "icon": "🎲", "kind": "page", "url": "../My-Game/", "color": "#3b4f8a",
  "about": "One short line, about 35 letters." }
```

A tile that opens a window the home provides:

```json
{ "name": "My Tool", "icon": "🧭", "kind": "window", "app": "mytool", "color": "#35507a",
  "about": "One short line, about 35 letters." }
```

Add `"inside": true` to a page tile only if that page loads the shared engine (1.6.0 or later) and starts by itself
inside the home.

## Do not touch

- **Never edit `v2/vr-engine.js` by hand.** It is built from `v1/vr-engine.js` and `v2/src/spatial.js` by
  `node scripts/build-v2.cjs`. A hand edit turns the check on GitHub red.
- **Do not change what anything in `v1/vr-engine.js` does or returns.** Two games and the Planetary Atlas load it live
  from the site. It only grows.
- Leave `older/` alone, and the lines between `<!-- older:start -->` and `<!-- older:end -->` in `home.html`. They are
  the owner's way back when something breaks.
- Do not rewrite or force-push history on `main`.

## The checks count the tiles

`tests/engine-v2.test.cjs` expects an exact number of tiles. Two lines hold it: the check named
`apps.json in the repo: every entry is good` (`pure.real[0] === N`) and the check beginning
`home: the tiles come from apps.json` (`h0.icons === N`). Raise both by one for each tile added, and add a check that
the new tile opens and closes.

A new check must fail without the new code. Take the code out, see it fail, put it back.

## Before every push, in this order

1. Parse the page's script. One stray `//` comment inside a one-line statement has broken the live home before; use
   `/* */` inside single-line code.

   ```bash
   node -e "const s=require('fs').readFileSync('home.html','utf8');for(const x of s.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(x[1]);console.log('home parses')"
   ```
2. `node scripts/build-v2.cjs --check`
3. `node tests/engine.test.cjs`
4. `node tests/engine-v2.test.cjs`

**Push as a separate command, never chained after the checks.** Three times a chained command pushed past a failed
check.

After the push, read the result of the "Engine checks" run on GitHub. A red result means fix or revert at once,
because the site has already gone live.

## How a tile should behave in the headset

- The head aims; the hand gives orders (a pinch). The owner has a sore shoulder: nothing may need a raised or held-up
  arm.
- Smooth comes before sharp. Nothing may drop the frame rate or make the view jump.
- Words in the viewer are large. Keep labels short and plain; no jargon.
- A window must close and give the tiles back. Use the existing windows (`wins.open`) the way Settings, Paint and Room
  measure do.
- Build original things only. Do not recreate a specific existing game or product.

## What goes with the change

- Add a dated entry to `README.md` and to `docs/notes.md` saying what was added and how it was checked.
- Never write that something was tested on a phone. The test rig is a desktop browser with a stand-in hand; only the
  owner tests on the phone.
- More than one agent pushes to this repository. Run `git fetch origin main` and rebase onto it before pushing.
- If a change is not finished or a check is red, put it on a branch, not on `main`, and tell the owner in plain words
  what is missing.
