# WS-242 — The completed-sprints panel follows the person

- Status: Done (approved within WT-34 on 2026-12-13; done on 2026-12-13)
- Work-item: [WI-242](../work-items/WI-242-completed-sprints-panel.md)
- Canonical docs: [0002](../canonical/0002-realtime-sync.md),
  [0003](../canonical/0003-task-management.md)

## Approach

`CompletedSprints` (`src/components/sprints/completed-sprints.tsx`, WS-144 section 4) keeps
its disclosure and its four states (`closed`, `loading`, `error`, `ready`). Three changes:

### 1. Every read through the guard (WT-34 decisions 1 and 5)

The panel takes WI-241's `useNewestRead`. Each read of the completed sprints calls `start()`
before its `await` and applies its answer, or its failure, only while it is still the newest.
Closing the panel calls `invalidate()`: every read begun so far is stale, so a late answer
leaves the panel closed. Opening it again starts a new read, and only that one is shown.

### 2. While open, a sprint change reads the panel again (decision 5)

The panel listens to the page's events with `useProjectEventListener` (WS-049 section 2), the
stream it already sits under in the backlog. `sprint.changed` does not say what changed (doc
0002), and a completion is one of them, so while the panel is open every `sprint.changed`
reads it again. A reconnect reads it again too, since events may have been missed (doc 0002
section 4). A closed panel reads nothing.

A read after an event or a reconnect is quiet: the list shown stays until its answer replaces
it, with no loading sentence, and a failure of it leaves the list (or the sentence) shown, as
the task page does with the reads it makes after an event (WS-241). Only the read that opens
the panel, and Retry, show the loading sentence and, on failure, the error.

### 3. Nothing else

No schema, API or event change (decision 8). No new sentence: the panel's English and
Portuguese messages stay as they are.

## Files

| Path                                                | Change |
| --------------------------------------------------- | ------ |
| `src/components/sprints/completed-sprints.tsx`      | modify |
| `src/components/sprints/completed-sprints.test.tsx` | create |
| `CHANGELOG.md`                                      | modify |

## Data model changes

None.

## API contract

None.

## Seams

- **The panel as a component**, rendered under `ProjectEventsProvider`, with the fake API
  (answers held and released out of order, `hold` twice on one key) and the fake event source
  (`sprint.changed`, a reconnect). It catches the order of answers and what an event reads; it
  misses real network timing (WT-34 testing decisions).
- The backlog's existing test that opens the panel (`sprint-backlog.test.tsx`) stays as it is.

## Test plan (written first, in this order)

| #   | Level     | Test                                                                               | Covers criterion |
| --- | --------- | ---------------------------------------------------------------------------------- | ---------------- |
| 1   | component | Closed before its read answers, the panel stays closed when the answer arrives     | 1                |
| 2   | component | Closed and opened again, the older read answering last leaves the newer list shown | 2                |
| 3   | component | A `sprint.changed` while a read runs: the older answer arriving last does not win  | 2                |
| 3b  | component | The same, the newer read failing: the error shows (deviation 1)                    | 2                |
| 4   | component | Open, a `sprint.changed` reads it again and shows the sprint completed meanwhile   | 3                |
| 5   | component | Open, a reconnect reads it again                                                   | 3                |
| 6   | component | Open, a failed read after an event keeps the list shown, with no alert             | 3                |
| 6b  | component | Open on the error, a read after an event that succeeds shows the list (review)     | 3                |
| 7   | component | Closed (never opened, or opened then closed), a `sprint.changed` reads nothing     | 4                |
| 7b  | component | A `sprint.changed` in the same batch as the close reads nothing (review)           | 4                |

Tests 1 to 5 fail on `main`. Tests 6 and 7 pass on `main`, which reads nothing on an event;
they guard the code of section 2 against reading when closed, or loudly. Tests 6b and 7b came
from the review: 7b failed on the first green commit (`1c1b4882`), 6b passed there.

## Risks and open questions

None for the owner: the track decided the behaviour (decision 5); the quiet re-read and the
reconnect follow WS-241 and doc 0002 section 4.

## Deviations

1. **A quiet read that fails before any list was shown says so.** Section 2 left one case
   open: the panel opens (a loud read), a `sprint.changed` starts a quiet read, and the quiet
   one, now the newest, fails. Keeping what is shown would leave the loading sentence there
   for good, since the loud read is stale. The panel shows the error with Retry instead, as if
   the opening read had failed. Test 3b, seen failing on `main`.
2. **The handlers read whether the panel is open from a ref** (review). The event listener
   calls the handlers of the last committed render, so an event in the same batch as a close
   saw the panel still open and started a read (its answer was already stale, but the request
   broke "a closed panel reads nothing"). Opening and closing set a ref the handlers read.
   Test 7b.

## Implementation record

- **Reproduced first:** tests 1 to 5 failed on `main` (`c508c02`): test 1 found the panel
  open again, tests 2 and 3 found the older list, tests 4 and 5 found no new sprint. Test 3b,
  added with deviation 1, failed on `main` too (no alert; the older list shown).
- **Red:** `44164892`, 5 failed and 3 passed (tests 6 and 7, as planned).
- **Existing tests changed:** none.
- **Review (`/code-review` against `origin/main`):** Standards found no hard violation. Its
  judgement calls: the flag argument `load(loud)` became `readLoudly()` and `readQuietly()`
  over one `read(failed)`, and the reconnect became a test helper. Kept as they are: the local
  `settle()` helper (one line, as other test files have), and test 3b landing in the green
  commit (it was seen failing on `main`, above). Spec found no missing criterion. Its edges:
  the stale `open` in the handlers (deviation 2, test 7b), and error, event, list with no test
  (test 6b). Answered: every `sprint.changed` reads again with no version check, since the
  panel keeps no version of its own and the event does not say a sprint completed (doc 0002
  section 4 compares versions for what a screen holds; section 2 above).
- **Quality gate:**
  - `1c1b4882` on `main` (`c508c02`): `pnpm check` passed; `pnpm test` 4616 of 4616.
  - `88c15174` on `main` (`c508c02`): `pnpm check` passed. `pnpm test` 4617 of 4618: the
    WS-117 activity test "reads the backlog, deletion, restore, a repeated report and a
    deleted label" found `created` where it expected `reported_again` (two events of one
    instant in another order); its file passes alone (10 of 10). `pnpm test:e2e` 195 of 196:
    the WS-136 dark-mode journey of a page with links failed a visibility wait; its file
    passes alone (47 of 47). Neither touches the panel.

## Follow-ups

From `/retro` (read, not run):

- **"The latest handlers" means the last committed render's.** `useProjectEventListener`
  (`src/components/projects/project-events.tsx`) says "the latest ones are called", but it
  takes them in an effect, so a handler that checks state misses a change made in the same
  batch as the event (deviation 2). The review found it, not the implementation. A sentence on
  that comment ("read state a close must stop from a ref") would save the next live panel the
  race.
- **WS-241's follow-up on `hold` held.** Two holds of one URL, the second set before its
  request and the first released after it, gave every out-of-order test here; the queue it
  proposes would still make the reasoning unnecessary.
