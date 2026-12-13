# WI-246 — The runtime role cannot create in `public`

- Status: Done (with WT-35, approved by the owner on 2026-12-13; done on 2026-12-13)
- Work-track: [WT-35](../work-tracks/WT-35-safe-upgrade.md)
- Depends on: none
- Work-spec: [WS-246](../work-specs/WS-246-revoke-create-on-public.md)

## What to build

A new migration revokes `CREATE` on the `public` schema from every role, so the runtime role
has no right to create objects there whatever the PostgreSQL version.

## Acceptance criteria

- [ ] After migrating, the runtime role cannot create a table in `public`, including when
      `CREATE` was granted to every role before the migration (as PostgreSQL before 15 does).
- [ ] The migrating role still creates and alters the schema, and every later migration runs.
- [ ] The migration is idempotent: it changes nothing on an install where `CREATE` was
      already not granted.

## Notes

- Source: B13 (the audits of 2026-11-28 and 2026-11-30).
- Confirmed on `main` (`0aaeb78`): `0014_runtime_role.sql` grants the runtime role its rights
  and revokes none on the schema; the example install runs PostgreSQL 18, where `CREATE` on
  `public` is not granted to every role by default. The latest migration is `0034`.
