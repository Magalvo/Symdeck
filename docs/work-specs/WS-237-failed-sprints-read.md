# WS-237 — A failed sprints read says so and adds nothing

- Status: Approved (within WT-33)
- Work-item: [WI-237](../work-items/WI-237-failed-sprints-read.md)
- Canonical docs: [0003](../canonical/0003-task-management.md), [0010](../canonical/0010-interface-language.md)

## Approach

Two screens change, each within its own component; no hook, schema, API or event changes
(WT-33 decision 6).

1. **The board** (WT-33 decision 2). `src/components/board/board.tsx` today hides the filter
   bar, the columns menu and the columns only for `noSprint` (sprints read, none active). A
   project with sprints whose first sprints read failed (`sprints.phase === "error"`) gets the
   same treatment: the board computes `noColumns = noSprint || sprintsFailed` and draws the
   filter bar and the columns only without it. The existing "Could not load the sprint."
   error and its Retry stay as they are; Retry calls `sprints.reload()`, and once that read
   succeeds the board shows as today (the header and the columns, or "No sprint is active.").
   A later read that fails after one succeeded is WS-148's "could not be refreshed" notice,
   which keeps the board: it is unchanged (`phase` stays `ready` with `stale`). The board's
   own loading and error states are unchanged. The backlog is unchanged.
2. **The new-sprint dialog** (WT-33 decision 3). `src/components/sprints/sprint-dialog.tsx`
   today turns a failed read of every sprint into `[]`, so it proposes "Sprint 1" and today's
   dates. The read becomes a small state: `loading`, `ready` or `failed`, with a retry count
   that runs the read again.
   - On `failed`, the dialog shows a notice ("Could not read this project's sprints, so no
     name or dates are proposed.") with a Retry button, proposes nothing, and enables
     Create sprint, so the person can type a name and dates and create the sprint.
   - Retry clears the notice, reads again, and applies defaults on success as below.
   - Defaults fill only the fields still empty when they arrive (name, start date, end date),
     so a name typed first stays and the empty dates take their defaults. A field the person
     filled is never overwritten. This replaces today's rule "apply all three only when the
     name is empty".
   - Create sprint stays disabled while the read is in flight, as today.

## Files

| Path                                             | Change                                                  |
| ------------------------------------------------ | ------------------------------------------------------- |
| `src/components/board/board.tsx`                 | modify: no filter bar or columns on a failed first read |
| `src/components/sprints/sprint-dialog.tsx`       | modify: read state, notice and Retry, per-field merge   |
| `src/lib/i18n/messages/sprints.ts`               | modify: the notice in English and Portuguese            |
| `src/components/sprints/sprint-board.test.tsx`   | modify: test 1                                          |
| `src/components/sprints/sprint-backlog.test.tsx` | modify: tests 2 to 4                                    |

## Data model changes

None.

## API contract

None.

## Seams

- **The board page** (`ProjectFrame` + `Board`) with the fake API and fake event source, as
  in WS-144's no-sprint tests: catches what is drawn after the open sprints read fails and
  after Retry. Misses real network timing.
- **The backlog page** opening the new-sprint dialog, with the read of every sprint failed
  or held: catches the notice, Retry, what is proposed and the body sent on create. Misses
  real network timing.

## Test plan (written first, in this order)

| #   | Level     | Test                                                                                                                                                     | Covers criterion |
| --- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 1   | component | Board with sprints, open sprints read fails: the error and Retry, no columns, filter bar or "Add task"; Retry that succeeds shows the header and columns | 1                |
| 2   | component | New-sprint dialog, read of every sprint fails: notice and Retry, empty name and dates; typing them creates the sprint with what was typed                | 2                |
| 3   | component | New-sprint dialog, failed read then Retry that succeeds: the notice goes and the defaults fill the fields                                                | 2                |
| 4   | component | New-sprint dialog, read held, a name typed, then the read answers: the name stays, the dates take their defaults                                         | 3                |
| 5   | component | Test 2's notice in Portuguese                                                                                                                            | 4                |

Each is run on `main`'s code first and seen failing.

## Risks and open questions

- None for the owner. The per-field merge is read from decision 3 ("the name stays and the
  empty dates are filled"): a field the person typed is kept, an empty one is filled.
- Not covered: the board while the sprints read is still loading (it shows the columns, as
  today; not named by WT-33).

## Deviations

## Implementation record

## Follow-ups
