# WS-238 — An interrupted keyboard drag releases its hold

- Status: Done (approved within WT-33 on 2026-12-12; done on 2026-12-12)
- Work-item: WI-238
- Canonical docs: [0002 live sync](../canonical/0002-realtime-sync.md),
  [0003 task management](../canonical/0003-task-management.md)

## Approach

WT-33 decision 4. `@dnd-kit` ends a drag only by a drop or a cancel. When the `DndContext`
itself unmounts during a drag, neither `onDragEnd` nor `onDragCancel` runs, so the page's
`hold(true)` from `onDragStart` is never undone and, on the board, the drag's `preview` stays
drawn. A keyboard drag is the one that lasts while the person uses the mouse elsewhere on the
page, so it is the one these interruptions reach.

1. **One way for every interruption.** A small component, `DragAreaGone`, is rendered inside
   the board's and the backlog's `DndContext`; its effect cleanup calls the page's
   `endInterrupted`, which ends the drag as `onDragCancel` does: the board drops its
   `preview` and its active card, the backlog its active row, and both call `hold(false)`,
   which applies what was held (as a drop or Escape do). It covers every way the drag area
   goes away: the page failing to load (`phase` turns `error`), the board losing its active
   sprint, and the list turning read-only (archived) or, on the backlog, empty under a filter.
   The board's own effect that released the hold when `writable` changed (WS-148) is replaced
   by it, and `onDragCancel` ends a drag through `endInterrupted` too, then gives the focus
   back. A page that unmounts takes its live sync with it (`useLiveSync` detaches it), so
   nothing is left held there; WS-148's follow-up is the drag's `DndContext` unmounting while
   the page stays (archiving), which tests 4 and 5 cover.
2. **A completion made here ends the drag.** Completing the sprint from the board's dialog
   reads the board again, but those reads wait for the drag's hold, so the drag area would
   never go away by itself. `onCompleted` mounts the `DndContext` anew (its `key`), which ends
   the drag through the same `endInterrupted`. A completion by another person still waits for
   the drag's end (WS-148 section 6 and its test "a completion read during a keyboard drag
   waits for its end"): it does not end the drag, so WI-238 does not apply to it.
3. **A drop and Escape are unchanged.** Their handlers are untouched; tests guard them.

The sprint backlog already releases its hold when its list goes away (WS-148); it is not
changed.

## Files

| Path                                                       | Change |
| ---------------------------------------------------------- | ------ |
| `src/components/board/drag-area-gone.tsx`                  | create |
| `src/components/board/board.tsx`                           | modify |
| `src/components/backlog/backlog.tsx`                       | modify |
| `src/components/board/board-interrupted-drag.test.tsx`     | create |
| `src/components/backlog/backlog-interrupted-drag.test.tsx` | create |

## Data model changes

None (decision 6).

## API contract

None (decision 6).

## Seams

The page component tests (WT-33 testing decisions): `Board` and `Backlog` inside the project
frame, with the fake API and the fake event source. A keyboard drag is started on a card's
handle with Space; the interruption is then made through the page (a menu move or "Move to
board" whose save and read fail, the completion dialog, a `project.changed` event, a filter
answer); another person's change is sent as an event, and the test reads whether the page
shows it. They catch a hold left on and a stale preview; they miss real `@dnd-kit` pointer
timing and the browser's focus handling.

## Test plan (written first, in this order)

| #   | Level | Test                                                                                                   | Covers criterion |
| --- | ----- | ------------------------------------------------------------------------------------------------------ | ---------------- |
| 1   | unit  | board: a failed read (a menu move and the board's read fail) during a drag; Retry shows what arrived   | 1                |
| 2   | unit  | backlog: the same with "Move to board"                                                                 | 1                |
| 3   | unit  | board: completing the sprint during a drag shows "No sprint is active", then a sprint started later    | 2                |
| 4   | unit  | board: archiving during a drag; another person's later change is shown                                 | 2                |
| 5   | unit  | backlog: archiving during a drag; another person's later change is shown                               | 2                |
| 6   | unit  | backlog: the filtered list empties during a drag; another person's later change is shown               | 2                |
| 7   | unit  | board and backlog: a change during a drag waits for Escape, and for the drop, then is shown (controls) | 3                |

## Risks and open questions

- **No announcement.** A drag ended this way is not announced as cancelled: the page has
  changed under it (an error, a completion message, "archived"), and that is what the status
  region already says. `@dnd-kit` announces nothing when its context unmounts.
- **Focus.** The dragged card's handle may be gone; the focus is not moved, as today when a
  card goes away.
- **A completion remounts the columns.** Mounting the `DndContext` anew after a completion
  made here mounts its columns and cards anew, also with no drag on, so a card's open menu
  closes. The completed sprint's cards leave the board at once anyway.

## Deviations

None.

## Implementation record

- **Reproduced first** on `c951d58` (`main`), with the tests of the test plan before any code
  change: tests 1 to 6 failed, each at the change that never appears (or, for 3, at "No
  sprint is active", since the completion's own reads were held). The controls (7) passed.
  Test 4 reproduces too, though the board already released its hold when it turned read-only
  (WS-148): the hold is released, but the drag's `preview` stays drawn, so nothing changes
  on screen until the next drag. Every interruption the work-item names reproduced; none is
  left out.
- **Red:** the commit with tests 1 to 7: 6 of 10 failed.
- **Existing tests changed:** none.
- **Quality gate:** on `7c6c3ae` (green), `pnpm check` passed (after Prettier on a test
  file); `pnpm test` had 1 failure of 4 556 and `pnpm test:e2e` 2 of 195. Three other
  worktrees ran Vitest and Playwright at the same time: the failures were a 5 s timeout in
  `scripts/agent-skills.test.ts`, an `ECONNRESET` in the bug-report journey, and the backlog
  journey's keyboard pick-up after a drop. That journey then passed 3 of 3 alone
  (`--repeat-each 3`). On the review fixes (the commit after `7c6c3ae`), run once no other
  worktree ran tests: `pnpm check` passed, `pnpm test:e2e` passed 195 of 195, and
  `pnpm test` had one failure, a 5 s timeout in `scripts/docs-index.test.ts` (it took 23 s).
  With the statuses set to Done, the tests of `scripts/` ran alone and passed 386 of 386,
  docs-index included. `main` did not move after `c951d58`, so there was nothing to take
  in.
- **Review** (`/code-review` against `origin/main`). Standards: no hard breaches. The
  judgement calls are answered: `onDragCancel` now ends a drag through `endInterrupted`,
  which removes the copy; the counter is named `dragAreaKey`; `endInterrupted` sets the
  preview's ref and state itself because it must keep its identity (said in a comment). The
  test files' `send` and `pickUp` follow the helpers other page tests keep in their own
  files. Spec: no defects. The approach no longer claims the page unmounting as a case
  (section 1 says why), and the completion's remount is listed under risks.

## Follow-ups

- **The completion dialog's "no longer active" answer** also reads the board again under a
  drag's hold, like a completion by another person: it is left to wait for the drag's end
  (WS-148 section 6). Read in the code, not run.
