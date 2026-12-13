# WT-35 — A safe upgrade

- Status: Done (2026-12-13, WI-244 to WI-246; approved by the owner on 2026-12-13)
- Canonical docs: [0006](../canonical/0006-operations.md), [0007](../canonical/0007-releases-and-versioning.md)
- Source: the follow-up triage of 2026-12-12 (operations hardening: B13, `run --rm
--no-deps`, the upgrade guide's missing case, and the health probe of "Activity and
  health"), confirmed on `main` (`0aaeb78`); chosen by the owner on 2026-12-13 as what the
  next release over `1.0.0-rc.1` needs first

## Goal

An operator upgrading an install from `1.0.0-rc.1` to the next release follows the guide to
a running new version, or back to the old one, without a migration they did not run, a case
the guide does not name, or health probes piling up while the database is slow.

## Problem

- Every `run --rm app` command first runs `migrate`, because the app depends on it. A
  scheduled `maintenance` run, or a `recover-admin`, right after a new image is built migrates
  the database while the old version still serves. Today the guide only asks the operator to
  pause them.
- "Going back" covers a failed `migrate` and a new version that has started. When `migrate`
  succeeds and the new version then never starts, the database is migrated, so going back
  needs the restore, and the guide does not say so; the upgrade rehearsal does not try it.
- A health probe stops waiting at its deadline, but its database query goes on. While the
  database is slow, each probe leaves a query behind, and they pile up on the connection pool
  the app needs.
- The runtime role migration relies on PostgreSQL 15 or later not granting `CREATE` on the
  `public` schema to every role (B13). The example install runs PostgreSQL 18; an external
  database before 15 would let the runtime role create objects.

## Solution

The guide's maintenance and recovery commands start the app without `migrate`; the guide and
its rehearsal name the never-started case and its restore; a probe never leaves a query
behind; and a migration revokes `CREATE` on `public` explicitly.

## User stories

1. As an operator, I want scheduled maintenance never to migrate the database, so that an
   upgrade migrates only when I run its migrate step.
2. As an operator, I want the guide to tell me what to do when the new version migrated but
   never starts, so that I restore rather than start the old version on a newer schema.
3. As an operator, I want the health check to stay cheap while the database is slow, so that
   probing does not make an incident worse.
4. As an operator on an external PostgreSQL, I want the runtime role to have no more rights
   than the design says, whatever the server's version.

## Implementation decisions

1. **Maintenance and recovery run with `--no-deps`.** The guide's `maintenance` and
   `recover-admin` commands, and the crontab line it gives, become `run --rm --no-deps`. The
   upgrade steps tell an install with the old crontab line to change it; pausing maintenance
   during an upgrade stays in the guide as a second guard. The commands still need the
   database running, which the guide's install keeps up.
2. **"Going back" names the never-started case.** When `migrate` succeeded and the new
   version does not start, going back is the restore, as when it has started (nothing was
   written since the app stopped, which the guide says). The upgrade rehearsal gains that
   case, marked in the guide like the other rehearsed blocks.
3. **A probe leaves no query behind.** The probe's query carries a database-side statement
   timeout equal to its deadline, so the database ends it, and a probe that starts while
   another is still waiting shares that one's answer instead of sending a second query. The
   response and its codes do not change.
4. **A migration revokes `CREATE` on `public` from every role.** A new migration, `0035`,
   revokes it explicitly (idempotent on PostgreSQL 15 and later, where it is already the
   default). Applied migrations are not edited (hard rule 5).
5. **No API, schema-shape or event change.** WI-246 adds one privilege migration; the others
   change scripts, docs and the health service.

## Testing decisions

- **The upgrade rehearsal is the seam for decisions 1 and 2**: it runs the guide's commands
  (the rehearsed blocks) against a real install, as WI-146's did, in CI's "Upgrade
  rehearsal" job. A scheduled maintenance run during the rehearsal must leave the schema
  unmigrated.
- **The health service's tests for decision 3**: a held query past the deadline is ended by
  the database (integration, real PostgreSQL), and two probes during one held query send one
  query (unit).
- **A migration test for decision 4**: the runtime role cannot create a table in `public`.
- **Each test is seen failing on `main` first.**
- Prior art: WS-146's rehearsal, WS-042's health tests, WS-063's runtime role tests.

## In scope

- The four behaviours above, in the guide and its rehearsal.

## Out of scope

- The other operations follow-ups (D2, D4, N10, B10, B12, the Docker scripts' `--env-file`);
  the release itself (WT-15); a minimum PostgreSQL version in the docs beyond what decision 4
  makes unneeded.

## Work-items

| Item                                                           | Title                                         | Depends on |
| -------------------------------------------------------------- | --------------------------------------------- | ---------- |
| [WI-244](../work-items/WI-244-upgrade-guide-safe-paths.md)     | The upgrade guide migrates only when asked to | None       |
| [WI-245](../work-items/WI-245-health-probe-leaves-no-query.md) | A health probe leaves no query behind         | None       |
| [WI-246](../work-items/WI-246-revoke-create-on-public.md)      | The runtime role cannot create in `public`    | None       |

## Exit criteria

- [x] The upgrade rehearsal passes with a scheduled maintenance run during the upgrade and
      with a new version that never starts, and the health and privilege tests that failed on
      `main` pass.
