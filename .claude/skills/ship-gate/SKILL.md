---
name: ship-gate
description: The gate before every push in tbirdpower3000's VR-Portal. One command that parses the page and the engines, checks v2 is what its sources make, that the version is the same everywhere, that the changelog and the notes have the change with its grade, that nothing private or secret is about to be published, that nothing is left uncommitted, that main has not moved on GitHub, and runs the quick set; it answers PASS or REFUSED. Use before every push, after the grader, and never in the same command as the push.
---

# Ship gate

The site deploys whether or not the checks pass, so the gate has to be before the push. Until now it was a habit;
this makes it one command with one answer.

```bash
node .claude/skills/ship-gate/prepush.cjs
```

**PASS:** push, as a command of its own. Then read the result of the checks on GitHub, every time.
**REFUSED:** it names each thing. Put them right and run it again. Do not push round it.

## What it will not let through

| It refuses when | Because |
|---|---|
| `home.html` or an engine does not parse | a script error locks the owner out of the home |
| `v2/vr-engine.js` is not what its sources make | it was edited by hand, or the build was not run |
| the version differs between the engine, the home, `cell.json`, the README or the changelog | a phone can pair a new page with an old engine |
| the last entry in `docs/notes.md` has no grade | the 85% rule was skipped |
| a published file holds an e-mail address, a key or an upload path | the owner's details must never be made public |
| work is left uncommitted | what was checked is not what would be pushed |
| main has moved on GitHub | other agents push here too: fetch and rebase first |
| the quick set fails | the home may not start |

## Order of things

1. Grade the change (the grader skill). Under 85%, it waits on a branch: stop here.
2. Commit.
3. `node .claude/skills/ship-gate/prepush.cjs` and read the answer.
4. Push, alone.
5. Read GitHub's result. Red means fix or revert at once.
6. If the red was a check that passes when run again, it is flaky: the soak-tester skill.

`--no-browser` skips the quick set, for a change to words only. Say so in the commit if it was used.

## Not yet done

The site should deploy only when the checks are green (GitHub Pages built by a workflow that runs them first). That
changes how the site is published and wants the owner's word before it is switched over.
