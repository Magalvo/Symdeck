# WS-245 — A health probe leaves no query behind

- Status: Done (approved within WT-35, the track approved by the owner on 2026-12-13; done on 2026-12-13)
- Work-item: [WI-245](../work-items/WI-245-health-probe-leaves-no-query.md)
- Canonical docs: [0006](../canonical/0006-operations.md) (section 9)

## Approach

Track decision 3, in `checkHealth` (`src/server/services/health.ts`) only. Read on `main`
(`5231ffd`): the probe races `db.execute(select 1)` against a timer and answers "degraded" at
the deadline, but the query goes on; every probe sends its own query.

**The database ends the query at the deadline.** The probe runs in a transaction whose first
statement is `select set_config('statement_timeout', $1, true)`, the deadline in
milliseconds, then `select 1`. `set_config(..., true)` is `SET LOCAL` with a parameter: the
timeout holds for that transaction only, so no other query on the pooled connection gets it,
and the value is never spliced into the SQL. When the server ends the query (`57014`), the
transaction rolls back and the connection goes back to the pool.

The installed driver's docs (`postgres` 4.1.1, "Canceling Queries in Progress") say the same:
once a query is sent, PostgreSQL's `statement_timeout` is the limit, and it is the better one
while the server answers. Drizzle 0.45.4's `transaction` (`pg-core/db.d.ts`) takes no timeout
of its own (`PgTransactionConfig` has isolation, access mode and deferrable only), so the
setting is the transaction's first statement. The driver's client-side limits (`.signal()`,
`query_timeout`) are not what the track decided and Drizzle does not reach them; they are
named under "Risks".

**A probe that starts while another waits shares its answer.** A module-level
`WeakMap<HealthProbeTarget, Promise<outcome>>` holds the pending check per database target
(the route's `getDb()` is one object). A probe finds a pending check and awaits it instead of
starting a transaction; the entry is removed when the check answers (`ok`, or "degraded" at
the deadline or on an error). The next probe after that sends a new query (criterion 3).
Keyed by target, so tests with their own fakes never share.

**The response and the log line do not change.** The outcome carries the safe description
of the failure (`describeError`, WS-042), and each probe logs its own line with its own
`logError`, as today: one line per failed probe, same text. The timer's error class
(`HealthCheckTimeoutError`) and the route are untouched.

`HealthProbeTarget` changes from `execute` to `transaction(run)`, where `run` gets an
`execute`. Drizzle's database satisfies it, so the route does not change.

## Files

| Path                                             | Change                                         |
| ------------------------------------------------ | ---------------------------------------------- |
| `src/server/services/health.ts`                  | modify: statement timeout, single flight       |
| `src/server/services/health.test.ts`             | modify: tests 2 to 4; fakes take `transaction` |
| `src/server/services/health.integration.test.ts` | modify: test 1                                 |
| `CHANGELOG.md`                                   | modify: the item's line                        |

## Data model changes

None.

## API contract

None. `GET /api/v1/health` keeps its body, its `200`/`503` and `no-store`.

## Seams

- **`checkHealth` against the real test PostgreSQL** (track, testing decisions), through a
  target that passes everything to `getDb()` but replaces the probe's `select 1` with a marked
  `pg_sleep(10)` on the same transaction. It catches whether the server ends the held query
  (seen in `pg_stat_activity`); it misses a database that does not answer at all (no
  timeout reaches it then, see "Risks").
- **`checkHealth` over a fake target** (unit), whose every query waits for the test to
  release it and which counts the transactions and bare queries it is sent. It catches how
  many queries concurrent probes send and what each answers; it misses the SQL itself.

## Test plan (written first, in this order)

| #   | Level       | Test                                                                                                                                                             | Covers criterion |
| --- | ----------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 1   | integration | `health.integration.test.ts`: "a query held past the deadline is ended by the database (WS-245)": degraded, logged once, gone from `pg_stat_activity` within 3 s | AC 1             |
| 2   | unit        | `health.test.ts`, "single flight (WS-245)": "two probes during one held query send one query and get the same answer"                                            | AC 2             |
| 3   | unit        | same describe: "a probe after an answer sends a new query"                                                                                                       | AC 3             |
| 4   | unit        | same describe: "two probes sharing a failed check each log the unchanged line"                                                                                   | AC 4             |
| 5   | integration | `health.integration.test.ts`: "leaves no statement timeout on the pooled connection after a probe (WS-245)" (added after review, deviation 1)                    | AC 1             |

Criterion 4 is also held by the existing tests, kept: `route.test.ts` (status codes, body,
`no-store`) and the WS-042 log tests in both health test files.

## Risks and open questions

- **A database that does not answer at all** (a silent network) gets no `statement_timeout`:
  the query waits until TCP gives up, as on `main`. Probes that overlap share one query, but
  each probe that starts after an answer sends a new one, so a silent database still keeps
  one query per answered probe, as on `main`. The driver's `query_timeout` would cover it but
  applies to the whole pool; left out, as the track decided the database-side limit (follow-up
  1).
- **The server's clock starts when the query reaches it**, after the probe's timer, so the
  query can outlive the answer by the time it took to get a connection and send it. A probe
  in that gap starts a second query, each still ended by the server. Accepted: the track sets
  the timeout equal to the deadline.
- Tests 3 and 4 pass on `main` (each probe sends a query and logs today); they guard the
  single flight against sharing too much. Tests 1 and 2 must fail on `main`.

## Deviations

1. **Test 5 added after review**: `health.integration.test.ts`, "leaves no statement timeout on
   the pooled connection after a probe (WS-245)". It covers the approach's claim that the
   timeout holds for the probe's transaction only, which no planned test checked. It runs on a
   one-connection pool so the query after the probe uses the probe's connection. No
   behaviour or scope change.
2. **A joining probe shares the first probe's deadline**: the approach left open what a
   joiner's own `timeoutMs` means. It is ignored while it waits on another probe's check, and
   `checkHealth`'s comment says so. The route always uses the default, so nothing changes for
   it.

## Review

`/code-review` against `origin/main` (`5231ffd`), both axes:

- Standards: no hard violations. `pending` was a vague name: **fixed**, `inFlight`. The
  fakes' top-level `execute` (`heldDatabase` and the integration test's `holding`), which
  the interface no longer calls: **answered**, kept on purpose. They count, or hold, a query
  sent outside a transaction, which is how tests 1 and 2 fail on `main`. Counting
  transactions couples test 2 to the probe's build: **answered**, that is the single-flight
  seam this spec agreed.
- Spec: `db.transaction(...)` was called outside the `try`, so a synchronous throw would have
  broken "never throws": **fixed**, moved inside. The transaction-local timeout had no test:
  **fixed**, test 5 (deviation 1). A joiner ignores its own `timeoutMs`: **answered**,
  deviation 2. `timeoutMs: 0` would set no server limit: **answered**, left as it is. The
  option exists for tests; the route never passes it. The gap between the answer and the
  server's limit: already under "Risks". The statuses: set to `Done` in this pull request.

## Implementation record

- **Reproduced first:** on the old code (`5231ffd`) the held query stays active in
  `pg_stat_activity` after the probe answers (test 1, `expected 1 to be +0` after 3 s), and
  two concurrent probes send two queries (test 2, `expected 2 to be 1`).
- **Red:** `0c331f53`, tests 1 to 4. Tests 1 and 2 failed (2). Tests 3 and 4 passed, as
  planned (guards).
- **Green:** `0c8baa3f`. Review fixes and test 5: `d7f38c54`. Test 5 was shown able to fail
  by making the setting session-wide (`set_config(..., false)`, not committed):
  `expected '1234ms' to be '0'`.
- **Existing tests changed:** the three fakes in `health.test.ts` ("reports degraded when
  the query outlasts the timeout", "reports degraded when the query rejects", "reports ok
  when the query answers") and the WS-042 fake in `health.integration.test.ts` ("logs a
  failed check without the query or the error's message"). Each now offers `transaction`
  instead of `execute`, because `HealthProbeTarget` changed. Their assertions are unchanged.
- **Quality gate:** on `0c8baa3f`: `check` passed. `test` had 8 failures, all 5 s timeouts in
  3 files this item does not touch (`all-tasks`, bug reports, project access). Those files
  passed alone afterwards (214 tests). `test:e2e` had 6 failures, in live-board, sub-tasks
  and task-detail, which do not use the health check. The machine was under load from other
  sessions' gates. On `6304119c`, with the machine idle: `check` passed, `test` 4623 passed,
  `test:e2e` 196 passed. On `0ec69aeb`, with `main` (`adc3860`, WI-246) taken in: `check`
  passed and `test` 4626 passed. `test:e2e` failed twice, 5 and then 7 tests, all waits of
  5 s for a page to load: accessibility, links flow, projects. The failed tests passed when
  run alone. `accessibility.spec.ts` was then run 3 times on `main` (`adc3860`), with 0, 0 and
  1 failure (WS-129), and twice on this branch, with 1 and 3 failures, each time in different
  tests. No page calls the health endpoint, so the change does not reach these tests.
  Reported as flaky on this machine, not fixed here.

## Follow-ups

1. **A client-side limit for a silent database.** `statement_timeout` cannot end a query the
   server never answers. The driver's `query_timeout` or `.signal()` (installed `postgres`
   4.1.1) could, but Drizzle reaches neither per query. Read, not run.

From `/retro`, done by hand (it is user-invoked). Proposals for the coordinator, most useful
first, none run:

1. **Gate runs need the lock (WI-199).** This item's first gate run had 14 unrelated failures
   while other sessions ran their gates. The rerun of the failed files alone passed. Each
   parallel item pays for a second full run.
2. **Undo an experiment with an edit, not `git checkout`.** A check that a test can fail was
   first written to revert with `git checkout <file>`, which would also have dropped the
   uncommitted review fixes. Commit first, then revert the experiment with a second edit.
