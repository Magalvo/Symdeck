# WS-236 — A failed filter shows nothing, with Retry

- Status: Done (approved within WT-33 on 2026-12-12; done on 2026-12-12)
- Work-item: WI-236
- Canonical docs: [0002 live sync](../canonical/0002-realtime-sync.md),
  [0003 task management](../canonical/0003-task-management.md),
  [0010 interface language](../canonical/0010-interface-language.md)

## Approach

The board and the backlog keep the tasks the filtered list returns, through `useTaskFilter`
(WS-120 section 4). Two faults, confirmed on `main` (`c951d58`) in
`src/components/filters/use-task-filter.ts`:

- A failed read is ignored (`() => undefined`): a first filter stays "loading" for ever, and a
  later one keeps the previous filter's results, with no notice and no Retry.
- The last answer is returned without checking that it belongs to the current filter, so while
  a new filter is read the previous filter's cards stay under it.

The fix follows WT-33 decision 1:

1. **The hook keeps the answer with what it answered.** Its answer is either the ids or a
   failure, together with the project, the place and the filter it was read for. An answer
   for anything else than the current project, place and filter is not used: the hook says
   `"loading"` until the current one arrives. The generation counter stays, so a late answer
   for an older read is still never stored.
2. **A failed read is an answer.** The hook returns `"failed"` when the latest read of the
   current filter failed, whether it was the first read of that filter or a later one after an
   event or a reconnect. A later read that succeeds clears it. The hook also returns `retry`,
   which reads again at once.
3. **The board and the backlog show the failure.** Under `"failed"` they keep no cards (as
   with `"loading"`), and show, below the filter bar, a shared `FilterFailed` notice
   (`role="alert"`, "The filter could not be applied.") with Retry (the existing
   `board.retry` sentence). The filter bar's "N of M tasks match" status is left out while
   the filter failed, since no count is known.
4. **The sentence is new in English and Portuguese** (doc 0010): `filters.failed`, in the
   filters catalog: "The filter could not be applied." / "Não foi possível aplicar o filtro."

The hook's return type changes from `Matching` to `{ matching, retry }`; its only callers are
the board and the backlog. No schema, API or event change (decision 6).

## Files

| Path                                              | Change |
| ------------------------------------------------- | ------ |
| `src/components/filters/use-task-filter.ts`       | modify |
| `src/components/filters/use-task-filter.test.tsx` | modify |
| `src/components/filters/task-filter-bar.tsx`      | modify |
| `src/components/filters/filter-failed.tsx`        | create |
| `src/components/board/board.tsx`                  | modify |
| `src/components/board/board.test.tsx`             | modify |
| `src/components/backlog/backlog.tsx`              | modify |
| `src/components/backlog/backlog.test.tsx`         | modify |
| `src/lib/i18n/messages/filters.ts`                | modify |
| `tests/e2e/filters.spec.ts`                       | modify |
| `CHANGELOG.md`                                    | modify |

## Data model changes

None.

## API contract

None.

## Seams

- **`useTaskFilter` through a probe component** (the existing hook tests, with the fake API
  and fake event source): the order of answers, failures and events. Misses the pages.
- **The board and the backlog pages** (the existing page tests, fake API): what a person
  sees and can press, in both languages. Misses real network timing.
- **One Playwright journey**: a board whose filter request is intercepted to fail shows the
  notice and Retry, and Retry shows the matching tasks, through the real app.

## Test plan (written first, in this order)

| #   | Level       | Test                                                                                                 | Covers criterion |
| --- | ----------- | ---------------------------------------------------------------------------------------------------- | ---------------- |
| 1   | unit (page) | Board: a first filter whose read fails shows no cards, the notice and Retry; Retry shows the matches | 1                |
| 2   | unit (page) | Backlog: the same                                                                                    | 1                |
| 3   | unit (hook) | A filter changed after a successful one, whose read fails, is `failed`, not the previous ids         | 2                |
| 4   | unit (hook) | While a changed filter is read, the previous filter's ids are not returned (`loading`)               | 3                |
| 5   | unit (hook) | After a failure, an event reads again and a success clears it; a reconnect reads again too           | 4                |
| 6   | unit (page) | Board in Portuguese: the notice and Retry                                                            | 5                |
| 7   | e2e         | A board filter whose request fails shows the notice and Retry; Retry shows the matching tasks        | 1                |

## Risks and open questions

- A read after an event that fails now empties a board that showed results for the same
  filter. Decision 1 says a filter whose read failed shows no cards, so this is applied to
  every failed read of the current filter, not only the first.
- A changed filter now shows no cards while it is read (it showed the previous filter's
  cards). Decision 1 and criterion 3 require it; the read is usually short.
- Columns of a failed filter still say "No matching tasks" in each empty column; the notice
  above them says why. Left as is to keep the change small.

## Deviations

- `task-filter-bar.tsx` was not in the Files table: its `status` prop is now
  `string | undefined`, so the pages can leave the count out while the filter failed
  (approach item 3; the project uses `exactOptionalPropertyTypes`). No behaviour change.
- The hook module also exports `Place` and `keptIds` (the "a filter being read or failed
  keeps no task" rule both pages use), after the code review.

## Implementation record

- **Reproduced first:** on `main`, a first filter whose read fails shows no cards and stays
  "loading" with no notice, and a filter changed after a successful one shows the previous
  filter's ids while it is read; both are tests 1 to 5 below, failing before the fix.
- **Red:** `fe67ebf` adds tests 1 to 6; on the code before the fix 6 failed for the right
  reason (no `alert` on the board, the board in Portuguese and the backlog; the hook never
  `failed`, and the previous filter's ids returned while a changed filter is read). Test 7
  (e2e) was written with the fix.
- **Built** (`995b2bf`, review fixes in `f5559f3`): the hook stores each answer with the
  project, place and filter it was read for, stores a failure as an answer, and returns
  `{ matching, retry }`; `FilterFailed` shows the notice and Retry on both pages.
- **Existing tests changed:** `use-task-filter.test.tsx`'s probe reads `matching` from the
  new return shape and prints any string state as it is. No assertion changed.
- **Code review** (both axes): fixed the missing `CHANGELOG.md` line, the repeated
  "keep nothing" rule (now `keptIds`), the `"board" | "backlog"` repeated (now `Place`), the
  names `ids` (now `result`, as it may hold a failure) and `now` (now `readNow`), the read
  effect's dependencies (now the read key alone), a comment reference, and added the backlog
  in Portuguese (test 6). Answered, not changed: going A to B and back to A before B answers
  shows A's last answer at once while A is read again, which is A's own answer (criterion 3
  holds); while Retry's read runs, the notice stays (see Follow-ups).
- **Quality gate** on `995b2bf`: `pnpm check` passed; `pnpm test` 4552 passed of 4552;
  `pnpm test:e2e` 195 passed and 1 failed, `activity-language.spec.ts` (the task page's
  activity heading not found in 5 s, a page this change does not touch); WS-236 test 7
  passed. On `599792a` (`main` unchanged since `c951d58`): `pnpm check` passed; `pnpm test`
  4553 passed of 4553; `pnpm test:e2e` 196 passed, so the earlier failure did not come back.

## Follow-ups

- **Columns say "No matching tasks" under a failed filter** (`board-column.tsx`, and the
  backlog's empty sentence): with the notice above them it reads oddly, as the matches are
  not known. Read only, not changed.
- **Retry gives no sign that it is reading** (`filter-failed.tsx`): the notice stays until
  the answer. A pending state on the button would say so. Read only.
