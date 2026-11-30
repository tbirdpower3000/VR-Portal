---
name: project-state
description: Keep and read the project's memory between sessions (STATE.md): what is live, what is waiting to be tried on the phone, what is known to be wrong, what has been tried and failed, and the three-strike rule that stops guessing. Use at the start of every session in tbirdpower3000's projects, whenever something is shipped behind a button, when a report comes back from the phone, and each time a fix for a problem fails.
---

# Project state

A session forgets. `docs/notes.md` is the full notebook and is long; `STATE.md`, at the top of the repository, is
the one page to read first. It says where things stand, in the owner's words where possible.

## Every session, before anything else

1. Read `STATE.md` whole. It is short on purpose.
2. Read the part of `docs/notes.md` it points at only if the task touches it.
3. If five or more things are waiting to be tried on the phone, say so before starting a new idea, and offer the
   list instead (the product engineer bot's rule).

## Keeping it true

The tool edits the file so the tables stay tables:

```bash
node .claude/skills/project-state/state.cjs show                 # all of it; or: show waiting
node .claude/skills/project-state/state.cjs wait add "Hangar scene" "Surroundings > Scene" "bright enough? far lines calm?"
node .claude/skills/project-state/state.cjs wait judge "Hangar scene" keep "the owner: looks good"
node .claude/skills/project-state/state.cjs log "2.52.0: what was done, in one line"
```

- **Shipped something the owner must judge:** `wait add`. Its row says how to turn it on and what to look for.
- **The owner reported back:** `wait judge` with keep, tune, unclear or remove, and what they said. *Remove* means
  the button and the code come out; do not leave dead switches.
- **End of a session:** `log` one line. Update "Now" and "Known and open" by hand if they changed.
- Nothing private goes in it: no names, no addresses, no device identifiers. The file is public.

## Three strikes

A fix that did not fix it is a strike against that problem:

```bash
node .claude/skills/project-state/state.cjs strike "second hand drops out" "raised the crop margin; still drops"
```

- **Strike 1:** carry on, but write down what was tried.
- **Strike 2:** before the next try, say what is *different* about it. The same idea again is not a new try.
- **Strike 3:** the tool exits with STOP. No more guessing. Do one of: have the QC bot look with fresh eyes (give it
  the fault, not your theory); measure instead of reasoning (a recording, a report, a deliberate break); or ask the
  owner one plain question. Record which.
- When it is truly fixed and the owner has confirmed it: `strike --clear "<problem>"`, and put the lesson under
  "Dead ends and lessons" so nobody walks the same road.

Strikes are kept in the file so a new session does not start the count again at nothing.

## Rules

Never mention defence or military agencies. Refer to the project as tbirdpower3000's. Never write that something
was tried on a phone unless the owner said so.
