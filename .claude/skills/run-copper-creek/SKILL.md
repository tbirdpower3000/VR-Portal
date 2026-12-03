---
name: run-copper-creek
description: Run, drive, time and screenshot Copper Creek (the third-person western in apps/frontier/). Plays a scripted walk through the saloon hall, up the stairs to the balcony, back down, out the half-doors and along the street (and with --tour out to the crash site), with a picture at each stop and a JSON report of features, errors, speed, triangles and draw calls. Use after every change to Copper Creek, and when asked to run it, play it, screenshot it or see how heavy a change made it.
---

# Run Copper Creek

```bash
node .claude/skills/run-copper-creek/driver.cjs                        # Low, the short walk, pictures to /tmp/copper-creek-run
node .claude/skills/run-copper-creek/driver.cjs --quality high --out /tmp/cc-high
node .claude/skills/run-copper-creek/driver.cjs --tour                 # also walks out of town to the crash site (about 75, -75)
```

Run it from the VR-Portal root. It serves the repository itself, opens the game in headless Chromium, presses
Play, and walks the cowboy by holding forward (`player.input`) with the camera turned toward the next waypoint.
He is placed only once, in the hall at the start. Every walk after that is real walking, so the stairs, the walls, the
half-doors and the porch step all have to work for him to get through.

Options: `--quality low|medium|high|ultra` (default low), `--out DIR` (default `/tmp/copper-creek-run`), `--tour`.
At Low the short walk takes about four minutes on this machine. Keep it under six.

## What it checks and reports

One JSON report on stdout (progress lines on stderr):

- `version`, `quality`, `features` loaded, `featureErrors` (a feature that failed or is not written yet; the game skips
  it by design), `missingFiles` (404s), `pageErrors` (page errors, console errors, other missing files, and a driver failure).
- `legs`: for each stop (`hall`, `stairs-foot`, `balcony`, `balcony-along`, `back-down`, `half-doors`, `street`,
  and `crash-site` with `--tour`): whether he `arrived` (the leg's `goal`, tested on his position), where he ended up
  (`at`), metres walked, seconds, frames drawn, `fps`, and `triangles` and `drawCalls` for one plain
  `renderer.render` at that stop (without the post effects).
- `pictures`: `00-start.png`, then one per leg (`01-hall.png` ...), the camera behind him and turned a little to one side.
- Exit code 1 if there was any page error or any leg did not arrive. Exit code 3 (with `browserCrashed`) if the browser
  page was killed, which on this shared machine means it ran out of memory (`dmesg | grep oom-kill`). That is the
  machine, not the game: run again when fewer browsers are running. A feature listed in `featureErrors` alone does not
  fail the run. Look at it anyway, and look at the pictures: a clean report can still come with a wrong picture.

Each leg ends as soon as he gets there. Otherwise it stops after its time budget, but only once enough frames have
been drawn as well, because a slow machine draws fewer of them in the same time.

## What its numbers mean

This is a desktop browser with software graphics (SwiftShader) on a busy shared machine. Its frames per second
compare one version with another, or one place with another. They say nothing about a graphics card or a phone.
Never report them as either. Triangles and draw calls are exact and do carry over. Nothing this driver shows was tried
on a phone: only the owner does that.

The page offers `window.__frontier` (`VERSION`, `S`, `player`, `world`, `feats`, `featureErrors`, `featuresReady`,
`setQuality`, `quality`, `renderer`, `scene`, `camera`). For the game's own pass/fail checks use
`node apps/frontier/test/run-tests.cjs`, and for a single picture from a chosen spot use `apps/frontier/test/shot.cjs`.

## After a change to Copper Creek

Run this driver, read the report, and open the pictures. Then follow the house rules in `CLAUDE.md`: bump the version
and its notes, grade the change, pass the gate, and push only what passes.
