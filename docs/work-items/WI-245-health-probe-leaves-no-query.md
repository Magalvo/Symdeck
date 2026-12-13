# WI-245 — A health probe leaves no query behind

- Status: Done (with WT-35, approved by the owner on 2026-12-13; done on 2026-12-13)
- Work-track: [WT-35](../work-tracks/WT-35-safe-upgrade.md)
- Depends on: none
- Work-spec: [WS-245](../work-specs/WS-245-health-probe-leaves-no-query.md)

## What to build

The health check's database query ends at the probe's deadline, ended by the database, and a
probe that arrives while another is still waiting shares that one's answer rather than sending
another query. The health response does not change.

## Acceptance criteria

- [ ] A query held past the deadline is ended by the database, and the probe answers
      "degraded" as today.
- [ ] Two probes during one held query send one query to the database and get the same answer.
- [ ] A probe after an answer sends a new query.
- [ ] The health response, its status codes and its log line are unchanged.

## Notes

- Source: "Activity and health" (the audits of 2026-11-28 and 2026-11-30; its activity part was
  answered by WI-241).
- Confirmed on `main` (`0aaeb78`): `checkHealth` in `src/server/services/health.ts` races
  `select 1` against a timer and returns at the deadline, leaving the query running.
