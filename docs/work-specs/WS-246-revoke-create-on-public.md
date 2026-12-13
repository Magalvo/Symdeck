# WS-246 — The runtime role cannot create in `public`

- Status: Done (approved within WT-35, the track approved by the owner on 2026-12-13; done
  on 2026-12-13)
- Work-item: [WI-246](../work-items/WI-246-revoke-create-on-public.md)
- Canonical docs: [0006](../canonical/0006-operations.md) (section 5: roles and threat
  model); [WS-063](WS-063-database-roles.md) (the runtime role); `AGENTS.md` hard rule 5

## Approach

Track decision 4, as written. Read on `main` (`5231ffd`):

- `0014_runtime_role.sql` creates `opanel_app` and grants it `USAGE` on schema `public`,
  table and sequence rights and default privileges. It revokes nothing on the schema, so
  `CREATE` on `public` reaches the runtime role whenever `PUBLIC` holds it: the default
  before PostgreSQL 15. On 15 and later, `public` belongs to `pg_database_owner` and
  `PUBLIC` holds only `USAGE`.
- The migrating role owns the schema (doc 0006 section 5); in the example install and in
  the tests it is the database owner, so on PostgreSQL 18 it owns `public` through
  `pg_database_owner`.

A new custom migration, `0035_revoke_create_on_public.sql`, generated with
`pnpm db:generate --custom --name=revoke_create_on_public` (drizzle-kit 0.31.11's
`--custom`: "Prepare empty migration file for custom SQL", read in the installed
`bin.cjs`), holds one statement:

```sql
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
```

Why this is enough:

- **The runtime role.** `opanel_app` and its login members get `CREATE` only through
  `PUBLIC`; 0014 grants none. Once `PUBLIC` loses it, they have none.
- **The migrating role.** The schema owner's rights come from ownership, not from `PUBLIC`,
  so it keeps creating and altering, and every later migration runs.
- **Idempotent.** Revoking a privilege that is not granted changes nothing and raises no
  error; on PostgreSQL 15 and later the statement is a no-op.

No other statement: `USAGE` stays with `PUBLIC` (the default, and the runtime role has its
own grant from 0014). Applied migrations are not edited.

## Files

| Path                                                        | Change                                      |
| ----------------------------------------------------------- | ------------------------------------------- |
| `src/server/db/migrations/0035_revoke_create_on_public.sql` | create (custom migration)                   |
| `src/server/db/migrations/meta/_journal.json`               | modify (drizzle-kit)                        |
| `src/server/db/migrations/meta/0035_snapshot.json`          | create (drizzle-kit)                        |
| `src/server/db/public-schema.integration.test.ts`           | create                                      |
| `docs/canonical/0006-operations.md`                         | modify (section 5: no `CREATE` on `public`) |
| `CHANGELOG.md`                                              | modify                                      |

## Data model changes

Migration `0035_revoke_create_on_public`: a privilege change only, no table, column or
index. The schema snapshot holds the same schema as 0034's (drizzle-kit gives it new ids and
orders some keys differently).

## API contract

None.

## Seams

**The migrations, run against a scratch database of the real PostgreSQL**, as `migrate`
runs them (`runMigrations`), then checked through two connections: the migrating role and
the runtime test role (`opanel_app_test`, a login member of `opanel_app`, WS-063).

- The scratch database is created per test file from the worker's URL
  (`<worker>_public_test`), dropped before and after. Before migrating, the test grants
  `CREATE` on `public` to `PUBLIC`, as PostgreSQL before 15 does.
- Catches: a runtime role that can create in `public` after migrating, a migration that
  takes the owner's rights, a migration that fails on a re-run or changes the schema's
  rights where `CREATE` was not granted.
- Misses: a real PostgreSQL before 15 (CI and the example install run 18; the grant stands
  in for the old default), and a migrating role that does not own the schema (Risks).

## Test plan (written first, in this order)

| #   | Level       | Test                                                                                                                         | Covers criterion |
| --- | ----------- | ---------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 1   | integration | With `CREATE` on `public` granted to `PUBLIC` before migrating, the runtime role's `create table` answers `42501` afterwards | 1                |
| 2   | integration | After that migration, the migrating role creates and alters a table in `public`                                              | 2                |
| 3   | integration | Running the migration's SQL again, on a database where `CREATE` is not granted, leaves the schema's ACL unchanged            | 3                |

Test 1 is seen failing on `main` (the runtime role creates the table); test 2 passes on
`main` and guards the change; test 3 reads the migration's file, so it fails on `main`
until the file exists.

## Risks and open questions

- **A migrating role that does not own `public`.** Before PostgreSQL 15, `public` belongs
  to the bootstrap superuser, even in a database another role owns. A migrating role that
  is neither that owner nor a superuser, and that creates only through `PUBLIC`, cannot
  revoke (PostgreSQL warns and
  changes nothing), so 0035 then neither breaks later migrations nor closes B13. Doc 0006
  section 5 says the migrating role owns the schema; such an install is outside it. No
  question for the owner: the track decided the statement, and the setup is the
  documented one.
- `TEMP` on the database stays with `PUBLIC` (PostgreSQL's default): the runtime role may
  create temporary tables in its own session. Outside B13 and the track.

## Deviations

- The test plan first said test 3 passes on `main`; it reads the migration's file, so it
  failed there for the missing file. The text above is corrected; the test is unchanged.

## Implementation record

- **Reproduced first:** on `main` (`5231ffd`), in a scratch database with `CREATE` on
  `public` granted to `PUBLIC` before migrating, `opanel_app_test` created a table.
- **Red:** `6f9d79a`, 2 of 3 failed: test 1 (the runtime role's `create table` succeeded)
  and test 3 (no migration file); test 2 passed.
- **Existing tests changed:** none.
- **Quality gate:**
  - `b54b57d`: `pnpm check` passed; `pnpm test` passed (322 files, 4621 tests);
    `pnpm test:e2e` 192 passed, 4 failed in specs this item does not touch (`backlog`,
    `board`, `bugs`, `links-flow`: an `ECONNRESET` and 5-second waits, with other sessions'
    gates running on the machine). Those four specs rerun with 4 workers: 3 other live-sync
    and ordering waits failed; rerun with one worker: 20 passed. On PostgreSQL 18 the
    migration changes nothing (test 3), so it cannot reach these specs.
  - `89a341d`, with the review fixes (only a test file and docs changed since `b54b57d`;
    `main` unchanged at `5231ffd`): `pnpm check` passed; `pnpm test` 4620 passed, 1 failed
    (`project-frame.test.tsx`, "removes the open project view when Live sync ends and
    access is denied": no event source opened in time, under load); that file then passed
    3 runs out of 3 alone. The branch changes no UI code. This line is the only change
    after that run.
- **Review (`/code-review`):** no hard finding on either axis. Fixed: the test now uses
  `ensureTestDatabase` and `dropTestDatabase` from `testing.ts` instead of its own database
  lifecycle; test 2 asserts each statement; test 3 checks its precondition before acting;
  doc 0006's sentence says what the migration does (no role gets `CREATE` through `PUBLIC`)
  rather than "no role but the owner"; the snapshot sentence above. Answered: `codeOf` is
  copied from `runtime-role.integration.test.ts` (eight lines, two copies), left as it is;
  criterion 2's "every later migration runs" is covered by test 2 (the migrating role
  creates and alters after 0035), as no migration follows 0035 yet; a migrating role that
  does not own `public` before PostgreSQL 15 is in Risks, and in Follow-ups below.

## Follow-ups

- The operations guide could say that on PostgreSQL before 15 the migrating role must own
  schema `public` (or be a superuser), else 0035 only warns and the runtime role keeps
  `CREATE` there (Risks). Only read, not run: CI and the example install run 18.

From `/retro`, followed by hand (it is user-invoked); proposals for the coordinator, none
run:

1. **A scratch database helper.** This test and `auth/testing.integration.test.ts` each
   build a second `_test` database from the worker's URL; a `scratchDatabaseUrl(suffix)` in
   `db/testing.ts` would keep the naming in one place, with `codeOf` beside it.
2. **The end-to-end gate under parallel sessions.** Four, then three, different live-sync
   specs timed out while other sessions ran their gates, and all passed with one worker.
   The machine lock (WS-097) covers Vitest only; Playwright could take the same lock.
