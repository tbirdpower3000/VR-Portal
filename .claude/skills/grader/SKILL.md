---
name: grader
description: Grade a finished change against the owner's requirements before it is pushed. A change that scores 85% or more, and trips no hard stop, may be pushed without asking; a lower score stays on a branch with a plain note of what is missing. Use before every push in tbirdpower3000's projects (the engine, the home screen, the games, the atlas), and when asked "does this meet my requirements" or "grade this".
---

# The grader

The owner's rule (28 Nov 2026): **anything that meets 85% of my requirements and needs can be pushed.**
This turns that into a score that can be checked, so the owner does not have to be asked each time.

## Hard stops (any one of these: do not push, whatever the score)

1. A check is red, or was not run. (Home and v2: the quick set, `node tests/quick.test.cjs`, before the push; the full set runs on GitHub after it and a red result there is fixed or reverted at once: the owner's change of 30 Nov 2026. v1: its test file and each game's driver in gaze and hand modes. Atlas: its test bot.)
2. A new check was not seen to fail with the fix taken out. **Paused on 1 Dec 2026 by the owner ("lets stop deliberate breaks for now"): this is not a hard stop until they say otherwise; no file is broken on purpose. Say in the note that the check was not proven by a break.**
3. An existing part of `v1/` changes what it does or returns.
4. It copies a specific existing game or product (name, characters, art, levels, look).
5. It puts the owner's name, email or other private details anywhere public.
6. It claims a phone test that did not happen.

## The score (100 points)

Give each line full marks, half, or nothing, with one line of evidence. A line that truly does not apply to the
change is left out, and the score is taken over the lines that remain.

| # | Requirement | Points | Full marks means |
|---|---|---|---|
| 1 | Does what was asked | 20 | The thing the owner asked for is there and works in the test rig, not a near miss or a part of it. |
| 2 | Breaks nothing that worked | 20 | Everything that ran before still runs; older games still start; settings and saved data survive. |
| 3 | Smooth before sharp | 15 | No added stutter: pictures a second and the time of a look are no worse (measured), nothing heavy added to the picture loop. |
| 4 | Easy on the body | 10 | No more arm, shoulder or neck effort than before; less where possible. Nothing that forces a raised arm or a fast swipe. |
| 5 | Easy on the owner | 10 | No new steps, questions, permissions or settings to learn; stays in the viewer; the camera is not asked for again. |
| 6 | Clear | 10 | Words at least 2.3 degrees tall, things to pick at least 3 degrees across, plain words, and it is plain what happened after an action. |
| 7 | The control rules | 5 | The head aims; the hand gives orders and never holds the view; a false or doubtful sighting does nothing. |
| 8 | Housekeeping | 10 | Version bumped, the README's version list (in VR-Portal: CHANGELOG.md and the README's Recent versions) and docs/notes.md updated, shared code in the engine rather than copied, original work. |

**85 or more, no hard stop: push** (engine first, then games; read GitHub's result after).
**Below 85: do not push to main.** Leave it on a branch and tell the owner, in two or three lines, the score and
what is missing.

## How to grade honestly

- Grade the change as it is, not as intended. Half marks are for "works, with a known gap".
- What could only be judged on the phone (feel, comfort, readability in the lenses) gets at most half marks until
  the owner has tried it, unless it changes nothing there. Say so in the note.
- Put the grade in the commit message's last line of text and in docs/notes.md: `Grade: 90% (asked 20, safe 20, smooth 15, body 5, owner 10, clear 10, rules 5, house 5)`.
- When the owner reports back from the phone, re-grade; a change that falls under 85 on the phone is fixed or reverted.
- The owner can change the weights or the pass mark at any time; record the change here with its date.
