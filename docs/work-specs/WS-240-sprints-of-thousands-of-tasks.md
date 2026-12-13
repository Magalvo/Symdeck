# WS-240 — Sprints of thousands of tasks

- Status: Done (approved by the owner on 2026-12-13; done on 2026-12-13)
- Work-item: WI-240
- Canonical docs: [0002 live sync](../canonical/0002-realtime-sync.md),
  [0003 task management](../canonical/0003-task-management.md)

## Approach

The decisions agreed with the owner on 2026-12-13:

1. **One small change**, not a track: the causes are in three server functions and one
   column.
2. **Bulk writes send one parameter**, as `writePlaces` already does (`jsonb_to_recordset`),
   instead of one per value, and not in batches: there is no limit, it stays one statement,
   and the order is kept.
   - `recordTaskEvents` (`src/server/services/task-events.ts`) writes its rows with
     `insert into task_events (...) select ... from jsonb_to_recordset($1::jsonb) with
ordinality ... order by ordinality`, so the identity `id`s follow the order given, as
     today. Today each entry binds 6 parameters; a sprint start binds 2 entries per task
     (`moved`, then `field_changed` on `sprintId`), so about 5 460 tasks pass the driver's
     65 534 and the whole transaction rolls back.
   - `publishEvents` (`src/server/services/events.ts`) reads its payloads from one JSON
     array parameter (`jsonb_array_elements_text(...) with ordinality`), still in one
     `pg_notify` statement in order.
   - Every caller (5 of `recordTaskEvents`, 9 of `publishEvents`) gains the fix, for example
     deleting a label used by thousands of tasks.
3. **The frozen totals widen**: `sprints.total_points` and `sprints.completed_points` go from
   `numeric(7,1)` (at most 999 999.9) to `numeric(12,1)`. A task has at most 999.9 points
   (`numeric(4,1)`), so this holds about 100 million such tasks. The API already answers them
   as numbers; no contract change.
4. **Families are grouped without copying**: `placeCompletedSprintTasks`
   (`src/server/services/sprint-placement.ts`, the `members` map) appends to each head's list
   instead of copying it on every sub-task.
5. **Tests at the service seam** (below), each seen failing on `main` first.
6. **Not in scope**: an open board receiving thousands of live events at once. Recorded as a
   follow-up for the scale track.

## Files

| Path                                                                                | Change                                              |
| ----------------------------------------------------------------------------------- | --------------------------------------------------- |
| `src/server/services/task-events.ts`                                                | modify: one-parameter insert                        |
| `src/server/services/events.ts`                                                     | modify: one-parameter publish                       |
| `src/server/services/sprint-placement.ts`                                           | modify: family grouping appends                     |
| `src/server/db/schema/sprints.ts`                                                   | modify: `numeric(12,1)` totals                      |
| `src/server/db/migrations/0034_*.sql` and its snapshot                              | create (`pnpm db:generate`)                         |
| `src/server/services/sprint-scale.integration.test.ts`                              | create: the tests below                             |
| `src/server/services/task-events.integration.test.ts` or the existing history tests | modify only if a test of the order needs a new case |
| `CHANGELOG.md`                                                                      | modify: one line under "Fixed"                      |

## Data model changes

`sprints.total_points` and `sprints.completed_points`: `numeric(7,1)` to `numeric(12,1)`, by a
Drizzle migration (`0034`, its name from `pnpm db:generate`). Widening keeps every value; the
table is rewritten, which takes a moment on an install with many sprints. No other change.

## API contract

None. `totalPoints` and `completedPoints` stay `z.number().min(0)`.

## Seams

- **The sprint service** (`startSprint`, `completeSprint` in `src/server/services/sprints.ts`)
  against a real PostgreSQL: catches the parameter limit, the overflow and the order of the
  history; misses what an open browser does with thousands of events (not in scope).
- **`publishEvents`** with a listener on the events channel: catches the order and the count
  of the events; it is how existing live tests already listen.

## Test plan (written first, in this order)

Tasks are created with one SQL insert (`generate_series`) so the tests stay quick.

| #   | Level       | Test                                                                                                                   | Covers criterion |
| --- | ----------- | ---------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 1   | integration | Starting a sprint of 11 000 tasks succeeds; every task is on the board with its `moved` entry, in order (deviation 1)  | 1                |
| 2   | integration | Completing a sprint of 6 000 unfinished tasks to a planned sprint succeeds; every task moves, with its entries; totals | 2                |
| 3   | integration | The events published by test 1's start are 11 000 `task.moved`, in the tasks' order; test 2's completion's too         | 3                |
| 3b  | integration | `publishEvents` of 65 535 events delivers them all, in the order given (deviation 2)                                   | 3                |
| 4   | integration | A sprint of 1 100 tasks of 999.5 points completes and its frozen totals read back exactly (1 099 450) (deviation 3)    | 4                |
| 5   | integration | `recordTaskEvents` keeps the order given across many entries of one task (ids follow the order)                        | 1, 2             |
| -   | existing    | The sprint, label and history tests pass unchanged                                                                     | 5                |

Tests 1 to 4 must fail on `main`: 1 to 3b with the driver's parameter error (a rollback), 4 with
PostgreSQL's numeric overflow (22003). Test 5 passes on `main` and guards the new insert.

## Risks and open questions

- **Time**: a test of 6 000 tasks takes seconds; if one runs over Vitest's timeout, raise that
  test's timeout, not the suite's.
- **`pg_notify` payloads**: each notification is under PostgreSQL's 8 000-byte limit as today;
  6 000 in one transaction queue fine (the queue is 8 GB). Not a new risk.
- **The migration rewrites `sprints`**: noted for the release notes; no data changes.
- No open question for the owner.

## Deviations

The fix is as decided; only the test plan's sizes changed, because two of its facts were wrong.
The test plan above is corrected. **The owner should confirm deviation 1's reading of WI-240
criterion 1**, whose approved wording ("6 000 tasks", "`moved` and sprint history entries") is
left as it was.

1. **A start writes one entry per task, not two** (found by Red). Starting a sprint does not
   change its tasks' sprint, so `placeChangeEvents` gives only `moved`, as for a small sprint
   (WS-142 test 2). Approach 2's "a sprint start binds 2 entries per task" holds for a
   completion, not a start: a start fails from about 10 923 tasks (6 × 10 923 > 65 534), not
   5 460. On `main` a 6 000-task start passed, so test 1 could not fail first. Tests 1 and 3
   start 11 000 tasks instead and expect `moved` only; test 2 (completion) keeps 6 000. A
   start of 6 000 is covered a fortiori.
2. **Test 3b, a direct `publishEvents` test.** No sprint test reaches `publishEvents`'s own
   limit (one parameter per event, plus the channel): its fix had no failing test. 3b sends
   65 535 events at the agreed seam (a listener on the channel). It failed on `main` with the
   driver's error.
3. **999.5 points, not 999.9.** `tasks_story_points_check` allows 0 to 999.5 in half points,
   so 999.9 cannot be stored. Test 4 uses 1 100 tasks of 999.5 (1 099 450, past 999 999.9).
   The capacity in approach 3 becomes about 100 million tasks of 999.5; the conclusion holds.

## Implementation record

- **Reproduced first / Red** (`cf24cf1`, on the unchanged code): tests 1, 2 and 3b failed with
  `MAX_PARAMETERS_EXCEEDED` ("Max number of parameters (65534) exceeded") from the
  `task_events` insert (1, 2) and from `publishEvents` (3b), each rolling back the
  transaction; test 4 failed with `22003` "numeric field overflow" on the completion's frozen
  totals; test 5 passed, as planned. A first run with 6 000 tasks for test 1 passed on `main`
  (deviation 1).
- **Green** (`191815c`): `recordTaskEvents` inserts from `rows from (jsonb_to_recordset($1))
with ordinality ... order by n` (the `rows from` form is needed: a column definition list
  cannot sit beside `with ordinality`); JSON `null` becomes SQL `NULL` as Drizzle's `?? null`
  did. Its executor is now `Pick<Database, "execute">`. `publishEvents` reads
  `jsonb_array_elements_text($1) with ordinality`. Migration `0034_widen_sprint_points`
  widens both totals to `numeric(12,1)`. `placeCompletedSprintTasks` appends to each family.
- **Existing tests changed:** none.
- **Code review** (`/code-review` against `origin/main`). Spec: no missing requirement, no
  scope creep; it asked that deviation 1 go to the owner (above), and flagged the migration's
  random name and an unformatted journal. Standards: no hard code violation; it asked for the
  deviations to be written (above). Fixed in `429e241`: the migration regenerated as
  `0034_widen_sprint_points`; `publishEvents`'s parameter renamed `payloadsJson`; test 5
  filters by task in SQL; an off-by-one comment on the driver's limit. Answered, not changed:
  - A shared "rows as one JSON parameter" helper for `writePlaces`, `recordTaskEvents` and
    `publishEvents`: their three SQL shapes differ (update, insert, notify); a helper would
    only wrap `JSON.stringify` and hide the SQL each reads best whole.
  - Each `task_events` column is named in five places of one statement: that is one
    statement in one function, next to each other; Drizzle's typed insert, which named them
    once, is what bound a parameter per value.
  - Tests 1 and 2 repeat the listener's try/finally: two uses, as the existing sprint tests.
- **Quality gate** (first run, at `191815c`): `pnpm test:e2e` 196/196; `pnpm check` failed
  on lint (two template numbers in the new test) and format (the generated journal and
  snapshot); `pnpm test` 4587/4589: the history-writer guard (`task-events.test.ts`, WS-167
  test 8) did not see the new insert, which named the table through `${taskEvents}`, and
  `project-frame.test.tsx` "removes the open project view…" timed out ("no event source was
  opened"). Fixed in `429e241` (the table named literally). Then `pnpm check` passed, and the
  guard, the project frame, the new tests and the sprint and label suites passed (55/55).
  Final run at `c9169a9` (`main` at `264bb31`, nothing to take in): `pnpm check` passed;
  `pnpm test` 4589/4589; `pnpm test:e2e` 196/196.

## Follow-ups

- **An open board receiving thousands of live events at once** (approach 6): not in scope,
  for the scale track.
- **WI-240 criterion 1's wording** says a start writes "`moved` and sprint history entries"
  for 6 000 tasks: the owner to confirm deviation 1, and the wording to be corrected if so.
- Retro: running the new tests on `main` before the code caught a wrong fact in an approved
  spec (deviation 1). Writing the expected parameter count per test into the test plan
  ("binds N parameters on `main`") would catch it while drafting. Not run.
- Retro: `project-frame.test.tsx`'s "removes the open project view when Live sync ends" timed
  out once under the gate's load and passed alone; worth watching beside the known flakes.
