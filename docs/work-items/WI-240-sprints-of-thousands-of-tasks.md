# WI-240 — Sprints of thousands of tasks

- Status: Done (with WS-240, approved by the owner on 2026-12-13; done on 2026-12-13)
- Work-track: none (a small change, from the follow-up triage of 2026-12-12)
- Depends on: none
- Work-spec: [WS-240](../work-specs/WS-240-sprints-of-thousands-of-tasks.md)

## What to build

Starting a sprint of about 11 000 tasks or more, or completing one of about 5 500 or more,
fails and changes nothing, and a
sprint whose frozen points reach 1 000 000 cannot be completed. After this item, a sprint of
thousands of tasks starts and completes like a small one.

## Acceptance criteria

- [ ] Starting a sprint of 11 000 tasks succeeds: every task is on the board, each with its
      `moved` history entry, in the order of a small sprint's.
- [ ] Completing a sprint of 6 000 unfinished tasks succeeds: every task leaves for the target,
      each with its history entries, and the sprint's frozen totals count them all.
- [ ] Every change of those starts and completions is published as a live event, in order, as
      for a small sprint.
- [ ] A sprint whose story points total 1 000 000 or more completes, and its frozen totals
      read back exactly.
- [ ] A small sprint starts and completes exactly as before (the existing tests pass
      unchanged).

## Notes

- Source: "Sprints of thousands of tasks" under the index's follow-ups (audits of 2026-11-28
  and 2026-11-30; `/triage`, 2026-12-12; the owner chose to build it next on 2026-12-13).
- Decisions agreed with the owner on 2026-12-13 are in WS-240.
- Not in scope: an open board receiving thousands of live events at once (a follow-up for
  the scale track).
