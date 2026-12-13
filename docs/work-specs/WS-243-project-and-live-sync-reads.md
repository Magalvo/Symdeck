# WS-243 — Project settings and live sync apply only newer states

- Status: Done (approved within WT-34, the track approved by the owner on 2026-12-13; done on 2026-12-13)
- Work-item: [WI-243](../work-items/WI-243-project-and-live-sync-reads.md)
- Canonical docs: [0002](../canonical/0002-realtime-sync.md),
  [0003](../canonical/0003-task-management.md)

## Approach

Two halves, one per decision of the track.

**Decision 6: the project frame decides which project is newer.** Read on `main` (`83e0fa8`)
before any test: every settings form that shows a project it read again already hands it to
the frame's `setProject`, which keeps the newer version (WS-123 section 2):

- `details-section.tsx`: the read after the form's own save (`changedTo(heard, true)`) calls
  `setProject` with the answer; its fields follow the frame's project on render only when
  that project is newer than the version they hold.
- `triage-section.tsx`: the read after a triage save calls `setProject` with the answer.
- `sprints-section.tsx`: reads no project again; it sets the save's answer, or the current
  project of a version conflict, through `setProject`.
- `project-events.tsx` (the frame's own reads on `project.changed`, an open and a
  disconnect): `setProject` too.

WS-235's follow-up was written against the form's `setProject` call without the frame's rule
in view. This item confirms it with a test per path that reads the project again (details and
triage), each with two reads answered in reverse order. If both pass on `main`, nothing in the
forms changes: the tests stay as the guard of decision 6, and the item says so (see
"Implementation record"). No fix is invented.

**Decision 7: a gone view starts nothing.** Two catches start a load without checking that
the view is still attached (WS-163 follow-up 1):

- the live-sync core's `apply` for a task-page change: `place(...).catch(() => reload())`;
- the board's `flushStale`: `readColumn(...).catch(() => live.reload())`.

Each catch reloads only if `isAttached()`. The backlog's placement never rejects (WS-163), so
it adds no case. `load` already drops an answer once detached; the check keeps the load from
being asked for at all, so no request leaves a gone view.

## Files

| Path                                                | Change                         |
| --------------------------------------------------- | ------------------------------ |
| `src/components/live-sync/live-sync.ts`             | modify: `apply`'s catch checks |
| `src/components/board/board-sync.ts`                | modify: `flushStale`'s catch   |
| `src/components/board/board-sync.test.ts`           | modify: tests 3 and 4          |
| `src/components/projects/project-settings.test.tsx` | modify: tests 1 and 2          |
| `CHANGELOG.md`                                      | modify: the item's line        |

## Data model changes

None.

## API contract

None.

## Seams

- **The settings page in its frame** (`ProjectFrame` around `ProjectSettings`), with the fake
  API (held reads released in the test's order) and the fake event source, as WS-235's tests
  do. It catches the order in which the frame applies two project reads; it misses real
  network timing.
- **The board's live-sync module** (`createBoardSync`) over its fake port, as WS-162 and
  WS-163's tests do: each answer is released by the test. The core has no test file of its
  own; the board's module is how its unit tests reach it. It catches whether a load is asked
  for after `detach`; it misses the hook's unmount, which calls `detach`.

## Test plan (written first, in this order)

| #   | Level | Test                                                                                                                                            | Covers criterion |
| --- | ----- | ----------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 1   | unit  | `project-settings.test.tsx`, WS-243: "details: the read after the save answers last with an older version (test 1)": the frame's v6 stays shown | AC 1             |
| 2   | unit  | `project-settings.test.tsx`, WS-243: "triage: the read after the save answers last with an older version (test 2)": the frame's v6 stays shown  | AC 1             |
| 3   | unit  | `board-sync.test.ts`, "boardSync: a gone view starts nothing (WS-243)": "starts no load when a placement read fails after the view is detached" | AC 2             |
| 4   | unit  | `board-sync.test.ts`, same describe: "starts no load when a flushed stale column read fails after the view is detached"                         | AC 3             |

## Risks and open questions

- If tests 1 and 2 pass on `main`, criterion 1 is already met and the item changes no settings
  code: the report says so rather than inventing a fix.
- No new browser journey (track, testing decisions).

## Deviations

1. **Tests 1 and 2 were not seen failing on `main`** (track, testing decisions: "Each race
   has a test seen failing on `main` first"; the item's notes expected a bypass). No settings
   path bypasses the frame's rule, so there was no race to reproduce; the brief for this item
   said to record that rather than invent a fix. The tests were shown able to fail by
   weakening the frame's rule (implementation record). No behaviour, scope or existing test
   changes; reported to the coordinator for the owner.

## Review

`/code-review` against `origin/main`, both axes:

- Standards: the CHANGELOG line named the settings half under "Fixed", though nothing changed
  there for a user: **fixed**, only the board line stays. `flushStale` read `core.isAttached()`
  beside `live.reload()`: **fixed**, `live.isAttached()`. The same two-line catch in the core
  and the board (a `reloadIfAttached` on the core was suggested): **answered**, left as two
  guards beside the reads they belong to, like the core's existing `if (isAttached()) await
reload()`; a third would be the time to extract it. Test helper names and the repeated test
  tail: left, as minor.
- Spec: the approval chain: WT-34 and WI-243 were approved on `main` by PR #296 before this
  branch merged it in. Tests 1 and 2 passing on `main`: deviation 1. Whether an event reaching
  a detached core could reload through `columnChanged`: **answered**, read not run: the hook
  removes its event listener on unmount (`project-events.tsx`, the `subscribe` cleanup), so no
  event reaches a detached core.

## Implementation record

- **Reproduced first:** tests 3 and 4 fail on `main` (`83e0fa8`), each with a second
  `columns` read (a load) after `detach`. Tests 1 and 2 **pass on `main`**: no settings form
  path shows a project read again without the frame's newer-version rule. To check that they
  can fail, the frame's `setProject` was made to apply any answer (not committed): both then
  failed, showing "Their name" (version 5) over "Newest name" (version 6). WS-235's follow-up
  is closed by the frame's rule of WS-123; nothing in the forms changes. Raised in the report
  to the coordinator, as the template asks for a case that passes.
- **Red:** `3ee565d9`, tests 1 to 4; tests 3 and 4 failed (2), tests 1 and 2 passed.
- **Existing tests changed:** none.
- **Quality gate:** on `0ec6d07f`, `check` failed on Prettier (this work-spec only;
  typecheck and lint passed), so the tests did not run; formatted in `f67a4888`. On
  `1b97dea3`, with `main` (`21b0314`) taken in: `check` passed, `test` 319 files and 4593
  tests passed, `test:e2e` 196 passed. This line is the only change after that run.

## Follow-ups

None in the code: the review's questions are answered in "Review".

From `/retro`, followed by hand (it is user-invoked); proposals for the coordinator, most
useful first, none run:

1. **A follow-up marked "read, not run" names the test that would confirm it.** WS-235's
   follow-up named a race that WS-123's frame rule already closed; a track was split around
   it before a test ran. Triage could run that one test before a work-item is reserved.
2. **Prettier before the long checks.** The first gate run spent four minutes on lint to fail
   on the work-spec's formatting. A line in the `implement` skill: run
   `pnpm exec prettier --check` on the changed docs before `pnpm check`.
