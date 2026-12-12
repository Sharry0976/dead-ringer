# Step 2 Report — Core Game State Engine & Prompt Deck

**Date:** 2026-11-29  
**Status:** Completed  

## Summary
Implemented the complete pure game state machine and starter interrogation prompt deck according to [GDD.md](../../GDD.md).

## Files Created
- [src/data/prompts.js](../../src/data/prompts.js) — 18 starter interrogation prompts (`DeadRinger.PROMPTS`).
- [src/engine/gameEngine.js](../../src/engine/gameEngine.js) — Immutable state transition functions (`DeadRinger.engine`) covering:
  - Match setup & settings validation (`ROUNDS` or `TARGET_SCORE`, custom role points, optional false-accusation penalty, timer, question limit, `PASS_AND_PLAY` vs `AUDIO_MODERATOR`, `SURVIVE` vs `CROSSFIRE` ambush rule).
  - Random role assignment (`1 Killer`, `1 Detective`, `N - 2 Civilians`) with pass-and-play reveal progression.
  - Blind-kill resolution including the Detective Ambush edge case (`SURVIVE` prevents elimination; `CROSSFIRE` eliminates a random Civilian).
  - Non-repeating prompt deck drawing with automatic reshuffle when exhausted, timer countdown & pause/resume, and automatic Scenario B scoring on timer expiry.
  - Scenario A / B scoring math, optional false-accusation penalty, round history tracking, and mid-game `Manage Players` support with the 4-player minimum floor & >50% leaver early match conclusion.

## Notes & Decisions
- All engine functions return fresh cloned state snapshots so UI rendering and future network synchronization stay deterministic and predictable.
- No existing code files were modified in this step.
