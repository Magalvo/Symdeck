# WS-240 — Sprints of thousands of tasks

- Status: Approved (approved by the owner on 2026-12-13)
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
| 1   | integration | Starting a sprint of 6 000 tasks succeeds; every task is on the board with its `moved` and sprint entries, in order    | 1                |
| 2   | integration | Completing a sprint of 6 000 unfinished tasks to a planned sprint succeeds; every task moves, with its entries; totals | 2                |
| 3   | integration | The events published by test 1's start are 6 000 `task.moved`, in the tasks' order                                     | 3                |
| 4   | integration | A sprint of 1 100 tasks of 999.9 points completes and its frozen totals read back exactly (1 099 890)                  | 4                |
| 5   | integration | `recordTaskEvents` keeps the order given across many entries of one task (ids follow the order)                        | 1, 2             |
| -   | existing    | The sprint, label and history tests pass unchanged                                                                     | 5                |

Tests 1 to 4 must fail on `main`: 1 to 3 with the driver's parameter error (a rollback), 4 with
PostgreSQL's numeric overflow (22003). Test 5 passes on `main` and guards the new insert.

## Risks and open questions

- **Time**: a test of 6 000 tasks takes seconds; if one runs over Vitest's timeout, raise that
  test's timeout, not the suite's.
- **`pg_notify` payloads**: each notification is under PostgreSQL's 8 000-byte limit as today;
  6 000 in one transaction queue fine (the queue is 8 GB). Not a new risk.
- **The migration rewrites `sprints`**: noted for the release notes; no data changes.
- No open question for the owner.

## Deviations

## Implementation record

## Follow-ups
