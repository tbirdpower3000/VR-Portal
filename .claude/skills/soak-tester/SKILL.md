---
name: soak-tester
description: Run the checks several times over to find the flaky ones (checks that pass on some runs and fail on others, which is what turns GitHub red by timing alone), and compare two sets of runs to say what was fixed, what still fails and what is new. Use after writing or changing a check that waits on time, after a red result on GitHub that passes when run again, before a change to the pointer, the shell or the windows, and when asked "is this check reliable" or "did that break anything".
---

# Soak tester

A check that passes here can fail on a faster or slower machine. Three times in one day a push went red on GitHub
for a check that waited a fixed time for something that takes a variable time. One run cannot show that. Several can.

## Run it

```bash
node .claude/skills/soak-tester/soak.cjs --runs 3                 # the quick set, three times (about two minutes)
node .claude/skills/soak-tester/soak.cjs --full --runs 3 --save before   # the full set (about seven minutes a run)
node .claude/skills/soak-tester/soak.cjs compare <before.json> <after.json>
```

Each run gets a verdict: **PASS**, **FAIL** (a check failed), **CRASH** (it stopped before any check), **HANG** (it
never finished). Each check is then **steady**, **broken** (fails every run) or **flaky** (fails some).

## What to do with a flaky check

1. Read what it waits for. A fixed wait (`waitForTimeout(300)`) before reading something that is drawn picture by
   picture, or that a held-up picture can delay, is the usual cause.
2. Make it wait for the *thing*, not the clock: `waitForFunction(...)` with a generous limit, then read.
3. Never loosen what the check demands to make it pass. Change how long it is willing to wait, not what it expects.
4. Soak again. A check is steady when it passes every run of three.
5. A flaky check that cannot be made steady is said so in `STATE.md` under "Known and open", by name.

## Before and after a risky change

Soak with `--save before`, make the change, soak with `--save after`, then `compare`. "New" failures are the
change's doing; "Fixed" are its credit; "Still failing" were there already and are not to be blamed on it.

## Rules

The results are kept in the system's temporary folder, never in the repository. A soak is not a phone test.
