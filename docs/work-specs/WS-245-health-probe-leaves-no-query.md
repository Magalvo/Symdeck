# WS-245 — A health probe leaves no query behind

- Status: Approved (within WT-35, the track approved by the owner on 2026-12-13)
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

Criterion 4 is also held by the existing tests, kept: `route.test.ts` (status codes, body,
`no-store`) and the WS-042 log tests in both health test files.

## Risks and open questions

- **A database that does not answer at all** (a silent network) gets no `statement_timeout`:
  the query waits until TCP gives up, as on `main`. Single flight still bounds it to one
  probe's transaction at a time, plus one per deadline once each pending check has answered.
  The driver's `query_timeout` would cover it but applies to the whole pool; left out, as the
  track decided the database-side limit (a follow-up, not proposed here).
- **The server's clock starts when the query reaches it**, after the probe's timer, so the
  query can outlive the answer by the time it took to get a connection and send it. A probe
  in that gap starts a second query, each still ended by the server. Accepted: the track sets
  the timeout equal to the deadline.
- Tests 3 and 4 pass on `main` (each probe sends a query and logs today); they guard the
  single flight against sharing too much. Tests 1 and 2 must fail on `main`.

## Deviations

## Implementation record

## Follow-ups
