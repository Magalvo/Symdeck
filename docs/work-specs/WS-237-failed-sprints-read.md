# WS-237 — A failed sprints read says so and adds nothing

- Status: Done (within WT-33)
- Work-item: [WI-237](../work-items/WI-237-failed-sprints-read.md)
- Canonical docs: [0003](../canonical/0003-task-management.md), [0010](../canonical/0010-interface-language.md)

## Approach

Two screens change, each within its own component; no hook, schema, API or event changes
(WT-33 decision 6).

1. **The board** (WT-33 decision 2). `src/components/board/board.tsx` today hides the filter
   bar, the columns menu and the columns only for `noSprint` (sprints read, none active). A
   project with sprints whose first sprints read failed (`sprintsFailed`, that is
   `sprints.phase === "error"`) gets the same treatment: the board computes
   `noTaskBoard = noSprint || sprintsFailed` and draws the filter bar and the columns only
   without it. The existing "Could not load the sprint." error and its Retry stay as they
   are; Retry calls `sprints.reload()`, and once that read succeeds the board shows as today
   (the header and the columns, or "No sprint is active."). While Retry reads, the error
   stays and no columns show. A later read that fails after one succeeded is WS-148's
   "could not be refreshed" notice, which keeps the board: it is unchanged (`phase` stays
   `ready` with `stale`). The board's own loading and error states are unchanged. The
   backlog is unchanged.
2. **The new-sprint dialog** (WT-33 decision 3). `src/components/sprints/sprint-dialog.tsx`
   today turns a failed read of every sprint into `[]`, so it proposes "Sprint 1" and today's
   dates. The read becomes a small state: `loading`, `ready` or `failed`, with an attempt
   count that runs the read again.
   - On `failed`, the dialog shows a notice ("Could not read the project's sprints, so no
     name or dates are proposed.") with a Retry button (`board.retry`, reused as the other
     sprint screens do), proposes nothing, and enables Create sprint, so the person can type
     a name and dates and create the sprint.
   - Retry reads again; the notice and its button stay until a read answers, so the focus
     stays on Retry. A read that succeeds removes the notice, applies the defaults as below,
     and moves the focus from Retry to the name.
   - Defaults fill only the fields still empty when they arrive (`withDefaults`): a name
     typed first stays and the empty dates take their defaults. A start date typed first
     stays, and an empty end date becomes 14 days after it (`defaultEndDate` in
     `dates.ts`), not after the proposed start. A field the person filled is never
     overwritten. This replaces today's rule "apply all three only when the name is empty".
   - Create sprint stays disabled while the first read is in flight, as today.

## Files

| Path                                             | Change                                                       |
| ------------------------------------------------ | ------------------------------------------------------------ |
| `src/components/board/board.tsx`                 | modify: no filter bar or columns on a failed first read      |
| `src/components/sprints/sprint-dialog.tsx`       | modify: read state, notice and Retry, per-field merge, focus |
| `src/components/sprints/dates.ts`                | modify: `defaultEndDate`, the end of a sprint from its start |
| `src/lib/i18n/messages/sprints.ts`               | modify: the notice in English and Portuguese                 |
| `src/components/sprints/sprint-board.test.tsx`   | modify: test 1                                               |
| `src/components/sprints/sprint-backlog.test.tsx` | modify: tests 2 to 7                                         |
| `CHANGELOG.md`                                   | modify: the "Fixed" line                                     |

## Data model changes

None.

## API contract

None.

## Seams

- **The board page** (`ProjectFrame` + `Board`) with the fake API and fake event source, as
  in WS-144's no-sprint tests: catches what is drawn after the open sprints read fails and
  after Retry. Misses real network timing.
- **The backlog page** opening the new-sprint dialog, with the read of every sprint failed
  or held: catches the notice, Retry, what is proposed, the focus and the body sent on
  create. Misses real network timing.

## Test plan (written first, in this order)

| #   | Level     | Test                                                                                                                                                     | Covers criterion |
| --- | --------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 1   | component | Board with sprints, open sprints read fails: the error and Retry, no columns, filter bar or "Add task"; Retry that succeeds shows the header and columns | 1                |
| 2   | component | New-sprint dialog, read of every sprint fails: notice and Retry, empty name and dates; typing them creates the sprint with what was typed                | 2                |
| 3   | component | New-sprint dialog, failed read then Retry that succeeds: the notice goes and the defaults fill the fields                                                | 2                |
| 4   | component | New-sprint dialog, read held, a name typed, then the read answers: the name stays, the dates take their defaults                                         | 3                |
| 5   | component | Test 2's notice in Portuguese                                                                                                                            | 4                |
| 6   | component | New-sprint dialog, Retry's read held: the notice and the focus stay on Retry; when it answers the focus moves to the name                                | 2                |
| 7   | component | New-sprint dialog, read held, a start date typed, then the read answers: the start stays, the end is 14 days after it                                    | 3                |

Each is run on `main`'s code first and seen failing (tests 6 and 7 on the first green
commit, which they change).

## Risks and open questions

- None for the owner. The per-field merge is read from decision 3 ("the name stays and the
  empty dates are filled"): a field the person typed is kept, an empty one is filled.
- Not covered: the board while the sprints read is still loading (it shows the columns, as
  today; not named by WT-33).

## Deviations

- **Tests 6 and 7 and their behaviour came from `/code-review`** (spec axis). The first
  green commit hid the notice while Retry read, so the focused Retry button went away and
  the focus fell to the page; and an end date for a typed start date came from the proposed
  start, so it could land before the typed one. Neither changes the track's decisions: the
  notice still goes once a read succeeds, and only empty fields are filled. `dates.ts`, not
  in the first file list, gained `defaultEndDate` for the second.
- The notice says "the project's sprints", where this spec's first draft said "this
  project's sprints"; the text above is corrected (review, standards and spec axes).

## Implementation record

- **Reproduced first:** on `main`'s code (`c951d58`), the board drew its columns beside
  "Could not load the sprint.", and the dialog showed no notice and proposed nothing after a
  name was typed (test 4's dates stayed empty).
- **Red:** `7a6b5b9d`, tests 1 to 5, 5 failed (1 in `sprint-board.test.tsx`, 4 in
  `sprint-backlog.test.tsx`), each for the missing behaviour. `04db403c`, tests 6 and 7, 2
  failed on `5dcd7008`.
- **Green:** `5dcd7008`, then `22358f5f` (review fixes). The sprint, board, backlog and i18n
  component tests: 560 passed.
- **Existing tests changed:** `sprint-board.test.tsx` `renderBoard` gained an `openRead`
  option (the answer to the open sprints read, `open` by default); no assertion changed.
- **Quality gate:** a first run on `5dcd7008` was stopped during `pnpm check`, before any
  result, to take in the review fixes. On `3c410b21` (`main` at `c951d58`, nothing to take
  in): `pnpm check` passed; `pnpm test` 4552 of 4553 passed, the one failure a 5 s timeout
  of `scripts/docs-index.test.ts` "lists every doc once" under load, which passed alone
  (13 of 13) right after; `pnpm test:e2e` 195 passed.

## Follow-ups

- None found. Read, not run: the board while its first sprints read is still loading shows
  the columns for a moment (see Risks); WT-33 does not name it.
