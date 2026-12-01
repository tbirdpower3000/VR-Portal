---
name: phone-report
description: Read a report the owner copied from the phone (the home's Copy report, or a game's Copy results), compare it with an earlier one, and say plainly what got better, what got worse and what could not be judged. Use every time the owner pastes a report or says they tried something on the phone, before proposing any fix or new feature from it.
---

# Phone report

The phone is the only real test, and the report is the only thing it sends back. Read it properly before acting.

## 1. Under what conditions was it made?

Ask if the report does not say (one question, not five): in the viewer or in the hand; lights on or off; Low Power
Mode; which switches were on. A run in the dark says nothing about hand tracking. A run in the hand says nothing
about comfort.

## 2. Keep it, outside the repository

Save the pasted text as a file in the scratch folder (it is the owner's, and may name their camera). Then:

```bash
node .claude/skills/phone-report/report-diff.cjs read <report.txt>              # what was used, what was not
node .claude/skills/phone-report/report-diff.cjs <earlier.txt> <this.txt>       # line by line: BETTER, WORSE, CHANGED, NEW, GONE
```

A line that says "not used" cannot be judged from this run: say so, do not guess.

## 3. Give each waiting thing a verdict

For every row under "Waiting to be tried on the phone" in `STATE.md` (see the project-state skill): was it used at
all, and what did the owner say? Then keep, tune, unclear or remove, in a short table for the owner, and record it
with `state.cjs wait judge`.

## 4. Fix the report before the feature

If the report could not answer the question, add the line that would, as part of the work. A measure that misleads
is worse than none.

## 5. A real hand, for the checks

The checks use a stand-in hand that is more forgiving than a real one. When hand control is the complaint, ask the
owner for a recording (the games' "Record my hand while I play", which keeps the hand's points and no picture) and
run it through `tests/hand-report.cjs`. A fix judged only against the stand-in is not judged.

## Rules

Never claim a thing helped that the owner has not tried. Never put a report, or anything from it that names a
device or a person, into the repository.

## The Try-out line (2.75.0)

A report from the home may carry a line beginning `Try-out: answered N of M :: keep: ... | tune: ... | remove: ...`: the owner's own verdicts, given in the viewer (Settings > Try-out). Record them before anything else, word for word after the `::`:

```bash
node .claude/skills/project-state/state.cjs answers "keep: a; b | tune: c | remove: d"
```

That sets each thing's verdict in STATE.md and writes `tryout.json` afresh, so answered things leave the owner's list. Commit both. Then act: a `tune` wants one plain question about what was wrong; a `remove` means the button and the code come out.
