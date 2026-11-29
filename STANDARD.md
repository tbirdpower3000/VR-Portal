<!-- @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal c3307b4fa40d461c72e2c87a5254cca0dbba0cbf -->
# The VR Portal standard: who wrote what, and how an app plugs in

For every person, bot or coding agent that adds to this repo. Short on purpose. The example that follows it is
[`apps/sky/`](apps/sky/).

## 1. File header

The first lines of every file you create:

```
// @author Code Lab (Grok Bot) | @tag CODELAB-SKY | @created 2026-11-29 | @baseline VR-Portal <40-char sha of main you built on>
```

| File | Form |
|---|---|
| `.js` `.cjs` `.mjs` | `// @author … \| @tag … \| @created … \| @baseline VR-Portal <sha>` |
| `.html` `.md` | `<!-- @author … \| @tag … \| @created … \| @baseline VR-Portal <sha> -->` (in HTML, just after `<!doctype html>`) |
| `.gitignore` `.yml` `.sh` | `# @author …` |
| `.json` (no comments allowed) | no header; the folder's `provenance.json` speaks for it |
| vendored or data files | no header; listed in `provenance.json` with source and licence |

Authors and tags: `@author Code Lab (Grok Bot) | @tag CODELAB-<APP>`; `@author Claude | @tag CLAUDE-<APP>`. `<APP>`
is the app's id in capitals (`SKY`, `ATLAS`); `CORE` for engine or home work.

## 2. Inline tags

- On each non-trivial section of your own files: `// CODELAB-SKY: what this part does and why`.
- On **every** edit you make to a file someone else wrote (the engine, `home.html`, `apps.json`, tests): put your
  tag on the changed lines, `// CLAUDE-ATLAS: …` or `// CODELAB-SKY: …`, saying what changed and why. In JSON,
  which has no comments, say it in the commit message and in your app's `provenance.json` instead.

## 3. `apps/<id>/provenance.json`

```json
{
  "schema": "vr-portal-provenance/1",
  "app": "sky", "version": "v0.1.0",
  "author": "Code Lab (Grok Bot)", "tag": "CODELAB-SKY", "created": "2026-11-29",
  "baseline": { "repo": "tbirdpower3000/VR-Portal", "sha": "<40 hex>", "engine": "v1 1.11.0 / v2 2.30.0" },
  "files": [{ "path": "index.html", "sha256": "<64 hex>" }],
  "tests": { "command": "node apps/<id>/test/run-tests.cjs", "needs": "node 18+" },
  "deps": [{ "name": "…", "version": "pinned", "how": "vendored | CDN with SRI", "license": "…" }],
  "qc": { "status": "NOT RUN | PASS <sha> <date> | FAIL …", "phone": "UNKNOWN | confirmed <date>" }
}
```

`files` lists every file in the folder except `provenance.json` itself and ignored output, with its real sha256.
Rewrite it after every change (`apps/sky/tools/provenance.cjs` is one way); an app's tests check it.

## 4. The app module contract

- **Folder:** `apps/<id>/` holding `index.html`, its `*.js`, `data/` (small; source and licence in `data/SOURCES.md`),
  `test/`, `vendor/<name>-<version>/` (with its `LICENSE`), `README.md` (use, version list, unknowns), `provenance.json`.
- **Tile** in `apps.json`: `{ "name", "icon", "kind": "page", "url": "apps/<id>/", "color": "#rrggbb", "about": "≤35 letters", "inside": true }`.
- **Engine:** load three.js r128 then `../../v1/vr-engine.js` (same site). Refuse to start, in plain words, if a
  part you need is missing. Use the engine's parts rather than copies: `VRE.screen`, `VRE.lens` (the page needs
  `#lensOn`, `#lensSize`, `#lensSizeO`), `VRE.head`, `VRE.eyes`, `VRE.camera`, `VRE.hands`, `VRE.lookGate`.
- **Inside the home** (`VRE.host`): call `VRE.homeStart(start)` (hides `#setup`, starts at once); take the camera
  picture from `VRE.host.video` and the hand finder from `VRE.hands()` (which returns the lent one); never stop a lent
  camera; call `VRE.host.ready()` once the first picture is drawn; Exit is `VRE.exitTo(stop, S)`. The home's own way
  out (look down, or hold the button, for 1.5 s) must keep working, so do not take the button's long press.
- **Input:** the head aims; the hand gives orders and never holds the view; a single doubtful sighting does nothing
  (two levels and two sightings, as `VRE.pinch`); nothing needs a raised arm. Keyboard and mouse stand-ins for a desktop.
- **No API keys** or secrets in any file. No server. Nothing new asked for (camera, place, motion) inside the viewer.
- **Dependencies** pinned: vendored with version in the folder name and licence beside it, or a CDN copy with SRI.
- **Phone budget:** data under 150 kB per app unless agreed; one draw call per kind of thing where possible; heavy
  per-item work in shaders; main-thread work per picture well under 1 ms; hand looks at most 30 a second.
- **Words** at least 2.3 degrees tall; things to pick at least 3 degrees across.
- **Tests:** headless, `node`, plus a Chromium render check with zero console errors. A new check must be seen to fail
  with the fix taken out. Never claim a phone test that did not happen: write UNKNOWN.

## 5. The rule between authors

Never change another author's tagged section without adding your own tag and a note on the changed lines saying what
and why: `// CODELAB-SKY: count 9 -> 10, the Sky tile (was CLAUDE's check)`. If you would rather not touch it, ask its
author (or the owner) instead.
