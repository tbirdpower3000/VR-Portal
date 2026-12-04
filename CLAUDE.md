# Working in tbirdpower3000's VR projects

**Read `STATE.md` first, every session**: it is the short memory (what is live, what waits to be tried on the phone, what is
known to be wrong, strikes, dead ends). Keep it true with the `project-state` skill.

At the start of any task that is more than a one-line change, load the `dispatcher` skill
(`.claude/skills/dispatcher/SKILL.md`) and follow it: it says which bots to call without being asked (QC, efficiency,
game design, hand-control research, builder, fractal-symmetry, product engineer) and how to hand out work.

Standing rules:
- The user is not a programmer and wants little effort on their side: plain words, few questions, working results.
- Changes go to main once they pass the 85% rule below (until 28 Nov 2026 the atlas waited for the word "merge"; the owner replaced that with the grade). No pull requests unless asked.
- Every game or atlas change bumps its version and its README's version list. In VR-Portal the full entry goes in `CHANGELOG.md` and one line in the README's "Recent versions" (the newest five); the README itself is the public front page and is kept short and professional (30 Nov 2026, the owner: "have the front facing text be professional").
- Text the public sees (READMEs, the start pages, privacy and safety pages) is plain, accurate and professional: no working notes, no names of tools used to build it beyond the credits, no claims of testing that did not happen.
- Smooth comes before sharp; the head comes before the hand; the hand gives orders, it does not hold the view.
- **The 85% rule (28 Nov 2026).** Before every push, grade the change with the `grader` skill (`.claude/skills/grader/SKILL.md`). 85% or more with no hard stop: push without asking, the atlas included. Less: it waits on a branch and the owner is told what is missing.
- **Build in modules (29 Nov 2026, the owner: "so it can be simple to fix").** A new part of v2 is a new file in `v2/src/parts/` with the next number, not more lines in an existing one; a part that has grown two jobs is split. A new part of v1 is its own headed section with its own checks. The build names the file that does not read as whole statements.
- Never claim something was tested on a phone: the test rig is a desktop browser with a stand-in hand.
- **Three strikes (30 Nov 2026).** A fix that did not fix it is a strike against that problem, recorded in `STATE.md`. At the third, stop guessing: fresh eyes (the QC bot), a measurement, or one plain question to the owner.
- **The gate (30 Nov 2026).** After the grade and the commit, `node .claude/skills/ship-gate/prepush.cjs` must say PASS before a push. It runs the quick set and the checks below that can be made by a machine.

## Not breaking what works

The games and the home screen load the engine straight from the site, so a push to `v1/` or `v2/` reaches every
player on their next load. Before pushing:

0. **v2/vr-engine.js is built, not written.** The parts both engines share live in `v1/vr-engine.js` only; the parts only v2 has live one to a file in `v2/src/parts/` (`01-sizes.js` … `41-selftest.js`; `v2/src/spatial.js` is their heading, and its first line carries v2's version). After changing any, run `node scripts/build-v2.cjs` and commit the result with the sources. Never edit `v2/vr-engine.js` by hand: the check `node scripts/build-v2.cjs --check` fails the run on GitHub if it is not what its sources make. Where v2 must differ inside a shared part, v1's text asks `VRE.v2`.
1. **v1 only grows.** Add to it; never change what an existing part does or returns. A change that would is a new folder.
   Approved exceptions (the owner, 30 Nov 2026: "I approve the changes"): 1.16.0, the host's hands part gives the two-hand finder when a page asks for two hands; 1.16.2, setGestures remembers a request made while busy and does it after, instead of dropping it. Both stay as they are; this approval covers those two only.
2. **Run the quick set; GitHub runs the rest (30 Nov 2026, the owner: "reduce the number of checks to the most important").**
   Before a push: `node tests/quick.test.cjs` (about thirty checks in under a minute: the files parse, v2 is what its
   sources make, the home starts, tiles open and close by hand and by resting, nothing opens by itself, every window
   tile, look, scene, layout and model). The full set (`node tests/engine-v2.test.cjs`, seven minutes) runs on GitHub
   after every push: read its result there, and fix or revert at once if it is red. Run the full set here only when
   its own checks were changed, or the pointer, the shell or the windows were. When `v1/` changes, still run
   `node tests/engine.test.cjs` and each game's driver in gaze and hand modes (they use this checkout's engine when
   it sits beside the game as `../vr-portal`). A fault the quick set missed earns one new check in it.
   **Hands (1 Dec 2026):** `node tests/hands.test.cjs` (two minutes; GitHub runs it after every push) follows hands as the
   phone finds them, on a page of its own, lent by the home, and in each game. Run it here whenever the hand finder,
   the lending of it, or a game's use of hands changes. A check of hands uses the stand-in's real mode (`__fake.real`:
   a hand has a place and is found only in the part of the picture being looked at); the old mode finds a hand
   wherever the finder points, and three faults passed it. A page that wants two hands uses `lookApart`.
3. **Engine first, games second.** Push the engine, wait for its checks and its deploy, then push a game that needs
   the new part. Games refuse to start, with a plain message, if the engine they got is older than they need.
4. **A check must fail without the fix.** Take the fix out, see the check fail, put it back.
   **Paused (1 Dec 2026, the owner: "lets stop deliberate breaks for now").** Until the owner says otherwise, do not take a fix out or break a file on purpose to prove a check: write the check, run it, and say plainly that it was not proven by a break. (A proof was cut short by a restart that day and left a game's page broken on disk, uncommitted; it was restored, but the risk is real.)
5. **Checks that pass here can fail on a faster machine.** Read the result on GitHub after every push, not only the deploy.
6. **Tag what the owner has confirmed on the phone** (`phone-ok-YYYY-MM-DD`, the same tag in each repo), so there is
   always a named state to go back to: `git revert` back to it, or reset a branch to the tag and push that.
8. **Older versions are kept on the site** (`older/<engine version>/`, three of them, linked from the start page by plain links that work even when the page's script does not). When the owner confirms something on the phone, or before a change that could stop the home starting, keep the current good state: `node scripts/keep-version.cjs <git ref> "<what was known good>"` (the fourth drops the oldest), and commit `older/` and `home.html` together.
9. **The push is never in the same command as the checks**, and the page's script is parsed (`node --check` for the engine; the home's `<script>` through `new Function`) before the checks are run. Three times in two days a chained command pushed past a failed check, once breaking the home on the site.
7. **The site deploys whether or not the checks pass.** Until that is changed (Pages set to deploy from a workflow that
   runs the checks first), a red check after a push means: fix or revert at once.
