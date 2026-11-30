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

Add `"group"` to say which set of tiles it sits with on the home: `"games"`, `"tools"` or `"home"`. Left out, a page
goes with the games and a window with the tools.

Add `"inside": true` to a page tile only if that page loads the shared engine (1.6.0 or later) and starts by itself
inside the home.

## Adding a model to the 3D viewer: no code

The *3D viewer* tile shows every model listed in `models/index.json`. To add one, put a description file (and any STL
print files it names) in a folder under `models/` and add one line to the list. `models/README.md` has the format and
two examples. Do not add models to the engine's `18-viewer.js`.

## Do not touch

- **Never edit `v2/vr-engine.js` by hand.** It is built from `v1/vr-engine.js` and the files in `v2/src/parts/` (one part of v2 each) by
  `node scripts/build-v2.cjs`. A hand edit turns the check on GitHub red.
- **Do not change what anything in `v1/vr-engine.js` does or returns.** Two games and the Planetary Atlas load it live
  from the site. It only grows.
- Leave `older/` alone, and the lines between `<!-- older:start -->` and `<!-- older:end -->` in `home.html`. They are
  the owner's way back when something breaks.
- Do not rewrite or force-push history on `main`.

## Build in modules

The owner asked for this so that a fault is simple to find and fix. A new part of the v2 engine is a new file in
`v2/src/parts/` with the next number; do not add a second job to an existing file. Change a part in its own file, then
run `node scripts/build-v2.cjs`: it names the file that does not read as whole statements.

## The checks count the tiles

`tests/engine-v2.test.cjs` expects an exact number of tiles. Two lines hold it: the check named
`apps.json in the repo: every entry is good` (`pure.real[0] === N`) and the check beginning
`home: the tiles come from apps.json` (`h0.icons === N`). Raise both by one for each tile added, and add a check that
the new tile opens and closes.

A new check must fail without the new code. Take the code out, see it fail, put it back.

## Before every push, in this order

The short way: `node .claude/skills/ship-gate/prepush.cjs` does steps 1 and 2 and more (versions agree, nothing private,
nothing uncommitted, main has not moved) and answers PASS or REFUSED. Read `STATE.md` first for where things stand.

1. Parse the page's script. One stray `//` comment inside a one-line statement has broken the live home before; use
   `/* */` inside single-line code.

   ```bash
   node -e "const s=require('fs').readFileSync('home.html','utf8');for(const x of s.matchAll(/<script>([\s\S]*?)<\/script>/g))new Function(x[1]);console.log('home parses')"
   ```
2. `node tests/quick.test.cjs` (the most important checks, under a minute; it runs the build check too)
3. `node tests/engine.test.cjs` if `v1/` changed
4. `node tests/engine-v2.test.cjs` (the full set, seven minutes) only if you changed its checks, or the pointer, the
   shell or the windows. Otherwise GitHub runs it after the push.

**Push as a separate command, never chained after the checks.** Three times a chained command pushed past a failed
check.

After the push, read the result of the "Engine checks" run on GitHub. A red result means fix or revert at once,
because the site has already gone live.

## How a tile should behave in the headset

- In the home, the head aims and the hand gives orders (a pinch); that stays the default there. Apps where the hands
  do the pointing (two blades, two brushes) may offer that as a choice: on 29 Nov 2026 the owner said not to hold
  back on account of the shoulder. Keep the low-effort way available beside it.
- Smooth comes before sharp. Nothing may drop the frame rate or make the view jump.
- Words in the viewer are large. Keep labels short and plain; no jargon.
- A window must close and give the tiles back. Use the existing windows (`wins.open`) the way Settings, Paint and Room
  measure do.
- Build original things only. Do not recreate a specific existing game or product.

## What goes with the change

- Add a dated entry to `CHANGELOG.md` and to `docs/notes.md` saying what was added and how it was checked, and one
  line to "Recent versions" in `README.md` (keep the newest five). The README is the public front page: keep it
  short and professional. If a change alters what is stored or which services are contacted, update `PRIVACY.md`.
- Never write that something was tested on a phone. The test rig is a desktop browser with a stand-in hand; only the
  owner tests on the phone.
- More than one agent pushes to this repository. Run `git fetch origin main` and rebase onto it before pushing.
- If a change is not finished or a check is red, put it on a branch, not on `main`, and tell the owner in plain words
  what is missing.

<!-- @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal 3cd777f674990025999b5defb5fb458263e575eb -->
<!-- CODELAB-SKY: everything below this line is added by Code Lab (Grok Bot); Claude's text above is unchanged. -->
## Who wrote what (added by Code Lab)

Detail: [STANDARD.md](STANDARD.md).

1. **Header** on every file you create: `// @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created YYYY-MM-DD | @baseline VR-Portal <sha>`
   (Claude: `@author Claude | @tag CLAUDE-<APP>`). HTML and Markdown use `<!-- … -->`.
2. **Inline tags** `CODELAB-<APP>: …` / `CLAUDE-<APP>: …` on non-trivial sections and on **every edit to a shared
   file** (inside single-line code, as `/* … */`).
3. **Never edit another author's tagged section** without adding your own tag and a note saying what and why.
4. **`apps/<id>/provenance.json`**: author, tag, baseline sha, every file with sha256, test command, deps with licences, QC status.
5. **An app in its own folder**: `apps/<id>/{index.html, *.js, data/, test/, vendor/}`; tile
   `{ name, icon, kind: "page", url: "apps/<id>/", color, about, inside: true }`; start with `VRE.homeStart`, say
   `VRE.host.ready()`, exit with `VRE.exitTo`; never stop a lent camera.
6. **No API keys** or secrets anywhere. Vendored dependencies pinned, licence beside them.
7. Besides the four checks above, run the app's own tests (e.g. `node apps/sky/test/run-tests.cjs`) and show the output.

## Grading

Source: [`.claude/skills/grader/SKILL.md`](.claude/skills/grader/SKILL.md) (the owner's rule of 28 Nov 2026, also in
CLAUDE.md, "The 85% rule"). Before a push, a change is scored out of 100; **85 or more with no hard stop may go to
`main`; under 85 it stays on a branch** and the owner is told the score and what is missing.

- **Hard stops:** a check red or not run; a new check not seen to fail without the fix; an existing part of `v1/`
  changes what it does; copying an existing game or product; the owner's name, email or private details made public;
  claiming a phone test that did not happen.
- **Points:** does what was asked 20 · breaks nothing 20 · smooth before sharp 15 · easy on the body 10 · easy on the
  owner 10 · clear (words ≥ 2.3°, picks ≥ 3°) 10 · the control rules 5 · housekeeping (version, README version
  list, `docs/notes.md`, shared code in the engine) 10. Full, half or nothing; lines that do not apply are left out.
  Phone-only judgements get at most half until the owner has tried it.
- **Record** the grade as the last line of the commit message and in `docs/notes.md`.
