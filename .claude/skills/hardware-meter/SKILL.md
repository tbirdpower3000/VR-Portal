---
name: hardware-meter
description: Measure how much of the machine a run of helpers and checks uses (processor, memory, browsers open at once, time waiting for the processor) and say plainly which machine it was. Use when the owner asks how much hardware a job used, before and during a big parallel run (to size the browser queue), and when checks die with "Target crashed" or out of memory.
---

# Hardware meter

The point: give the owner a true, plain answer to "how much of my hardware did that use", and size the helper and browser limits from real numbers, not guesses.

## First, say which machine

- **A cloud session** (claude.ai/code, the remote container) uses **none of the owner's computer**. Say so first. The numbers are the cloud machine's.
- **A session on the owner's computer** (or one attached to a folder there through Remote Control) uses theirs. Only then are the numbers "your hardware".
- Never guess which: `hostname` and whether `/root/.ccr` exists (it does in the cloud) settle it.

## Measure

Start the meter in the background at the start of a run. It samples every 5 s, with no extra tools needed:

```bash
node .claude/skills/hardware-meter/meter.cjs start
```

At the end (or any time) get the summary and stop it:

```bash
node .claude/skills/hardware-meter/meter.cjs report
node .claude/skills/hardware-meter/meter.cjs stop
```

The log lives at `/tmp/hardware-meter.csv`. A restart of the machine loses it, so read the report before long breaks.

The report gives, as average and peak:
- the processor in use (all cores), and the share of time work waited for it;
- memory in use, out of the total;
- the number of browsers open at once, and the memory they held;
- the run time.

## Turn it into limits

| What the report shows | What to do |
|---|---|
| Memory peak over 85% of the total, or any "Target crashed" | One fewer browser slot in `/tmp/claude-0/locks/slot.sh`; checks use `?only=` |
| Memory peak under 50% and the processor wait under 20% | One more browser slot is safe |
| The processor waits over 40% of the time | Fewer builders at once: their checks queue anyway |
| One browser over 3 GB | Check that page for leaks (models loaded twice, textures not shared) |

Write the new limits into the token-router DNA (`heavy_check_slots`, `max_parallel_builders`) with a changelog line giving the measured reason.

## Tell the owner

In plain words and a short table: which machine, how long, average and peak use of the processor and memory, the most browsers at once, and what limit was changed because of it. If part of the run happened before the meter was started, or before a restart, say that it was not measured. Do not estimate it.

## Rules

- Never claim a phone or a graphics card was measured. In the cloud, pictures are drawn by the processor (SwiftShader), not a graphics card.
- Report only what was sampled.
