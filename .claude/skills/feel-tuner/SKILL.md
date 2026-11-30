---
name: feel-tuner
description: Find and tune the numbers that decide how the home and the games feel (how long to rest before a pick, how far a head must turn to count, how much arm the brush needs, how often the tracker looks), one at a time, with the owner judging on the phone. Use when the owner says something feels too slow, too quick, too twitchy, too jumpy, too tiring or too easy to set off by accident, and before changing any such number by guesswork.
---

# Feel tuner

Feel is the one thing only the owner can judge, and each try costs them a reload. So: change one number, say what
to look for, and write down what they said.

## The numbers

```bash
node .claude/skills/feel-tuner/tunables.cjs                       # each number as it stands now, where it lives, the range worth trying
node .claude/skills/feel-tuner/tunables.cjs set "Rest to pick" 800
```

The list is `tunables.json` beside the tool. When a number that sets the feel is added to the engine, add it to
the list; when the tool says one is NOT FOUND, the source moved: put the list right.

## How to tune

1. **Name the complaint in the owner's words**, and pick the *one* number it points at. "Things open by themselves"
   is *Brought, not swayed* or *Rest to pick*, not both at once.
2. **Say which way and why**, in a line: lower is quicker and more accidental; higher is safer and slower.
3. **Change it by a step that can be felt**: a quarter to a third, not a tenth. A change too small to notice wastes
   a reload.
4. **Keep the old value beside the new where it can be**: a switch in Settings beats a silent change, so the owner
   can go back and forth in one sitting.
5. **Build, check, grade, gate, push** as for any change. The checks that pin the old number will fail: change what
   they expect, and say in the notes why the number moved.
6. **Add it to "Waiting to be tried on the phone"** with what to look for, and record the verdict when it comes.
7. **Two tries that did not settle it** are two strikes (the project-state skill): the complaint may not be this
   number at all. Measure before the third.

## What it will not do

It refuses a value outside the range in the list: a number far outside what has been tried is a different design,
not a tuning, and wants saying aloud. It does not tune two numbers in one push.

## The Tuning window (built, 2.52.0)

Settings > Tuning has a slider for four of these (Rest to pick, Brought not swayed, Hold to carry, Paint reach): the
owner finds the value on the phone, and the report's `Tuning:` line says what they settled on. When they have:
make it the normal value in BOTH places, the constant in its part (`tunables.cjs set`) and its `def` in
`v2/src/parts/22-tuning.js`; a check holds the two together and goes red if only one is changed. To put another
number on a slider, add it to `22-tuning.js` and read it through the part's `tuned()` helper at the moment of use.
