# WI-237 — A failed sprints read says so and adds nothing

- Status: Done (with WT-33)
- Work-track: [WT-33](../work-tracks/WT-33-failures-say-what-happened.md)
- Depends on: none
- Work-spec: [WS-237](../work-specs/WS-237-failed-sprints-read.md)

## What to build

A board whose project's sprints cannot be read shows the error and Retry without columns or
"Add task". The new-sprint dialog says when it could not read the project's sprints, offers
Retry, proposes nothing it does not know, and keeps the default dates when a name was typed
first.

## Acceptance criteria

- [x] On a board of a project with sprints, a failed sprints read shows the error and Retry,
      and no columns, filter bar or "Add task"; Retry that succeeds shows the board as today.
- [x] In the new-sprint dialog, a failed read of the project's sprints shows a notice and
      Retry and proposes no name or dates; the person can still type them and create the
      sprint.
- [x] When the defaults arrive after a name was typed, the typed name stays and the empty
      dates take their defaults.
- [x] The new sentences are in English and Portuguese.

## Notes

- Source: findings N9 (with WS-144 question 1), N5 and N7 (audits of 2026-11-28 and
  2026-11-30). N4's part for a later sprints read was answered by WI-148.
- Confirmed on `main`: the board hides its columns only when the sprints read succeeded with
  no active sprint (`src/components/board/board.tsx`); the dialog turns a failed read into an
  empty list and applies defaults only to an empty name (`src/components/sprints/sprint-dialog.tsx`).
