---
name: dispatcher
description: Decide which bots and skills a task needs, call them without being asked, and hand out the work properly. Use at the start of any task in tbirdpower3000's projects that is more than a one-line change (a bug, a feature, a review, "make it better", anything touching VR, hand control, performance, world data or game design), and whenever the user asks which bot should handle something.
---

# Dispatcher

The user should not have to remember which bot does what. Read the request, pick the bots, call them, and report
what each found. Calling the right one unasked is the job; asking "shall I use the QC bot?" is not.

## 1. Sort the request (one line, to yourself)

| The request is about | Call | When |
|---|---|---|
| A bug, or "it's broken / it breaks when..." | **qc-bot** after your fix, before it goes live | Always for a fix the user reported twice, or one you cannot reproduce on a phone |
| Stutter, jitter, lag, memory, loading time, battery, "lighter", "faster" | **efficiency-bot** | Before changing anything: it measures first |
| Hand tracking: accuracy, steadiness, tiring, false inputs, new gestures | **hand-control-research-bot** for ideas; **qc-bot** for the result | Research when the known fixes are used up, not for every tweak |
| A game: fun, clarity, difficulty, practice steps, feedback | **game-design-bot** | Before building a new mechanic, and when the user says something was hard or confusing |
| A new feature, a spec in plain words, tests, tidy code | **builder-dev-bot** | Any feature bigger than a setting |
| Where code should live, shared engine, repeated code, new repo or module | **fractal-symmetry-design-bot** | When the same thing now exists in two places, or a new piece is being added to the engine |
| Maps and planetary data sources, licences | **planetary-maps-bot** | Before adding any data |
| The camera: opening, lending, sharing, stopping; a game asking for it again; black or frozen picture; hand lost after a switch | **camera-handoff-bot** | Before any change that touches a camera, and before adding a game to the home screen |
| What to build next; is it worth it; planning a feature from an idea; what is waiting to be tried; a report back from the phone | **product-engineer-bot** | Before a new feature is started, and every time a report comes back |
| How something looks: tiles, icons, styles, colours, a game's art; "make it look better / more polished / more depth" | **art-director**, with **art-sheet** before and after | Before any change to the look, and to show the owner the result in one picture |
| New or better characters, models, props, textures, skies or sounds in a game; a stand-in model; where free assets come from | **asset-pipeline** (block out, then dress from a library), with **art-director** and **efficiency-bot** | Before adding any model or asset to a game |
| A manual, wiring diagram, parts list or spec sheet for a furnace, air conditioner, water heater, thermostat or household appliance; a model number or a rating plate | **manual-finder** | Whenever one is asked for, and when filling in a site's equipment list |
| Running or screenshotting a game | **run-skeet-game**, **run-vr-fruitslicer** | Every game change, before pushing |
| Where things stand; what is waiting; a fix that failed again | **project-state** | First thing every session; each time something ships behind a button; each failed fix (three strikes) |
| A report pasted from the phone, or "I tried it" | **phone-report**, then **product-engineer-bot** | Before proposing anything from it |
| It feels too slow, quick, twitchy, jumpy or tiring; things set off by accident | **feel-tuner** | Before changing a feel number by guesswork |
| A check that is red on GitHub and green when run again; "is this check reliable"; before a risky change | **soak-tester** | After any such red; before changing the pointer, the shell or the windows |
| About to push | **grader**, then **ship-gate** | Every push |

More than one row usually applies. Typical chains:
- **Bug in VR:** reproduce → fix → qc-bot → tests → ship.
- **"It feels bad":** efficiency-bot (is it frame time?) → hand-control-research-bot or game-design-bot (is it the input or the design?) → fix → qc-bot.
- **Every session:** project-state (read STATE.md) first.
- **A push:** grader → commit → ship-gate → push alone → read GitHub.
- **A new idea:** product-engineer-bot (smallest version, how we will know) → builder-dev-bot → qc-bot → ship behind a button → the phone's report → product-engineer-bot (keep, tune or remove).
- **New shared piece:** builder-dev-bot (spec, tests) → fractal-symmetry-design-bot (where it lives) → qc-bot.

## 2. Hand out the work properly

- **A bot is a method, not a person.** Loading its skill gives you its checklist; you still do the work. Use a
  separate agent only when independence matters (QC must not see your diagnosis) or the work is truly parallel.
- **Brief like a colleague who was not in the room:** the fault or goal in the user's words, the repo and branch,
  what is already ruled out, what to return, and what not to touch. One agent, one question.
- **Reviewers never edit.** Anything a reviewer finds, you fix and you verify.
- **Never run two agents on the same file.** Split by file or by question.
- **Do not delegate what three commands would answer.** Look yourself.
- **Keep the user's rules in every brief:** atlas changes wait on a branch for the user's "merge"; game and engine
  changes may go straight to main; every game change bumps its version and README; no pull requests unless asked.

## 3. Report

Say which bots were used and one line on what each found, in plain words. If a bot that should exist does not (the
QC bot once did not), say so, do the job the plain way, and offer to create it. If a bot's advice was not followed, say why.

## 4. Keep this list true

When a bot is added, renamed or retired, update the table. Bots that live in this repo (`.claude/skills/`):
game-design-bot, qc-bot, efficiency-bot, camera-handoff-bot, product-engineer-bot, grader, dispatcher, project-state, soak-tester,
phone-report, ship-gate, feel-tuner (these five each have a working tool beside their page; made on 30 Nov 2026 after reading how
another pack of skills keeps its state, counts its failed fixes, repeats its runs and guards what it ships). Also art-director and art-sheet (30 Nov 2026, for the look; art-sheet has a working tool), and asset-pipeline (2 Dec 2026: blocky stand-ins, then models from free libraries; three working tools). Bots on the user's account: builder-dev-bot,
fractal-symmetry-design-bot, hand-control-research-bot, planetary-maps-bot.

## Rules

Never mention defence or military agencies. Refer to the project as tbirdpower3000's.


## Before any push: the grader

Every finished change is graded with the `grader` skill before it is pushed. 85% or more and no hard stop: push. Less: branch, and tell the owner what is missing.
