# 0006 — Operations: deployment, database roles, backup and recovery

- Status: **Approved** (2026-11-18, questions 1 to 6 as proposed)
- Date: 2026-11-18
- Supersedes: none
- Relates to: [0002](0002-realtime-sync.md) (one long-lived Node.js process, SSE),
  [0001](0001-ai-qa-agents-and-triage.md) (the audit log), [0004](0004-api-conventions.md)
  (the health endpoint, the setup token); audit of 2026-11-17, finding A12

## 1. Context

Symdeck is self-hosted, one organization per install (`AGENTS.md` section 1), and its first
usable release is the end of WT-04. Today the repository runs it only for development and
CI: `compose.yaml` holds PostgreSQL with local defaults, the app runs from `pnpm dev` or
`pnpm start`, and the operator is left to guess the rest. The docs already list the gaps
(`docs/README.md`, Follow-ups): no production deployment, no way back in if the only Admin
loses their password, and open questions about the reverse proxy, HTTPS, `CLIENT_IP_HEADER`,
`Strict-Transport-Security`, request size and logs. The audit of 2026-11-17 (A12) adds:
the app connects as the database owner, nothing removes expired sessions or used links,
and no backup, restore or upgrade has ever been rehearsed.

This doc decides how Symdeck is installed, run, upgraded, backed up and recovered. WT-12
implements it.

## 2. Summary of decisions

| Topic              | Decision                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------- |
| Packaging          | One container image, published with each release (WS-195), plus an example Compose file     |
| Process model      | Exactly one app process per install (doc 0002), behind the operator's reverse proxy         |
| HTTPS              | Terminated by the reverse proxy; Symdeck documents the requirements and one example         |
| Migrations         | A one-shot `migrate` command, run before the new version starts; never at app start-up      |
| Database roles     | An owner role for migrations, a least-privilege runtime role for the app                    |
| Admin recovery     | An operator command on the server that issues a reset link for a named Admin, audited       |
| Retention          | Expired sessions and old used or expired links are deleted; the audit log is kept           |
| Backup and restore | `pg_dump`/`pg_restore` procedure, rehearsed automatically in CI                             |
| Upgrades           | Pull or build, stop, back up, name, migrate, start; forward-only; no zero-downtime (WS-195) |
| Health             | `GET /api/v1/health` (`503` without the database) drives the container health check         |

## 3. Packaging and process model

- A `Dockerfile` at the repository root builds a production image: Node.js of `.nvmrc`, the
  pinned pnpm, `next build`, and a non-root user. The same image runs the app (`next start`)
  and the operator commands (`migrate`, Admin recovery, maintenance).
- Each release publishes that image, `ghcr.io/magalvo/symdeck:X.Y.Z` (doc 0007 section 7,
  WS-195). The example install runs the image `OPANEL_IMAGE` names, a release's by tag and
  digest, which Compose pulls and never builds; unset, the image built from the checkout,
  `opanel-app:local`.
- `compose.production.yaml` is an **example**, not the only supported setup: the app, a
  one-shot `migrate` service, and PostgreSQL with a named volume. `compose.yaml` stays the
  development and CI file. The two are separate Compose projects, `opanel-dev` and `opanel`,
  so on one host they never share a volume or a container (WS-152). The operator fills in one env file; each service receives only
  its own variables from it (section 5, amended by WS-079).
- Every image the example install pulls, and the base of the `Dockerfile`, is pinned by
  digest (`repository:tag@sha256:…`; WS-062, WS-067, WS-126), so a revision always installs
  the same images; a weekly check of the audit workflow fails once a pinned tag has moved,
  so a pin does not hold back security updates. `compose.yaml` keeps the database's tag
  without a digest, so development and CI meet a PostgreSQL patch release first.
- One app process (doc 0002: the event hub lives in memory). Scaling out is out of scope
  for v1 and is refused in the docs, not silently allowed.
- Configuration stays the validated environment of `src/server/env.ts`; the image adds no
  default secret, and a production server refuses the example `BETTER_AUTH_SECRET` values
  published in the repository (WS-112). `NODE_ENV=production` makes `SETUP_TOKEN` required
  for the first-run setup (WS-055).

## 4. Reverse proxy and HTTPS

The operator's reverse proxy terminates HTTPS. The operations guide states what it must do,
with one complete example (Caddy) and the equivalent settings for nginx:

- forward to the one app process; set the client IP header Symdeck is told about in
  `CLIENT_IP_HEADER`, and strip any value the client sent;
- not buffer `GET /api/v1/projects/*/events` (doc 0002) and allow long-lived responses;
- accept request bodies of at least 512 KiB for JSON operations, the configured
  attachment upload limit, the project-import preview bound, and the confirmation bound
  (that preview bound plus 512 KiB), and refuse larger ones itself (WI-044, WS-209,
  WS-212, WS-213);
- redirect HTTP to HTTPS.

Symdeck sends `Strict-Transport-Security` when `APP_URL` is `https:` (the follow-up of
WI-041).

## 5. Database roles and threat model

- **Owner role** (`opanel_owner`): owns the schema, runs migrations, used by `migrate` and
  backups only.
- **Runtime role** (`opanel_app`): what `DATABASE_URL` uses. `SELECT`, `INSERT`, `UPDATE`,
  `DELETE` on the application tables; on `audit_log` and `task_events` only `SELECT` and
  `INSERT`; `USAGE` on sequences. No `TRUNCATE`, no DDL, no ownership. Default
  privileges give the runtime role these rights on every table and sequence a migration
  creates; a migration that creates an append-only table revokes `UPDATE` and `DELETE` on
  it; a test checks both (amended by WS-063, 2026-11-18). `opanel_app` is a group role:
  the app connects as any login role that is a member of it. No role gets `CREATE` on
  schema `public` through `PUBLIC`: a migration revokes it, which PostgreSQL before 15
  grants; the owner creates there by ownership (amended by WS-246, 2026-12-13).
- Threat model: the operator and the owner role are trusted; the append-only triggers
  protect the audit log from the application (a bug or a compromised app process), not
  from the database owner. A compromised app process can read and change application data
  through the API's own rules, but cannot rewrite history, drop tables or disable triggers.
- Each service of the example install gets only its own variables. The app's environment
  holds no owner credential (`MIGRATION_DATABASE_URL`, `POSTGRES_PASSWORD`); the database's
  holds no app secret; `migrate` holds only the owner's connection (amended by WS-079,
  2026-11-19).

## 6. Migrations and upgrades

- `migrate` applies pending migrations with the owner role and exits; the app never
  migrates at start-up. Migrations are forward-only (`AGENTS.md` hard rule 5); there are
  no down migrations.
- Upgrade procedure (amended by WS-146, 2026-11-30, and WS-195, 2026-12-07): pause
  scheduled maintenance; while the app runs, get the new image under a name of its own,
  pulled from a release or built from a checkout; stop the app; back up (section 8), so the
  backup holds every accepted write; name the new image in `OPANEL_IMAGE`; run its
  `migrate`; start the new app; check `GET /api/v1/health`; resume maintenance. Until
  `OPANEL_IMAGE` names the new image, everything runs the old one, so an upgrade abandoned
  before then gives back only the checkout. Maintenance and Admin recovery run with
  `run --rm --no-deps app`, so they never run `migrate` (amended by WS-244, 2026-12-13):
  without `--no-deps`, Compose first runs `migrate` from the image the env file names. The
  pause stays, as a second guard, for an install whose crontab line is older.
- All pending migrations run in one transaction, so a failed `migrate` leaves the old schema
  in place and needs no restore: the old image starts on it.
- Going back once `migrate` succeeded, whether or not the new version started (WS-244),
  restores the backup into a second database and swaps the names, with maintenance paused;
  the database it replaces is kept until the operator drops it. What was written after the
  stop is then only there; a version that never started wrote nothing. The old version
  starts by naming its image in `OPANEL_IMAGE` again; a release's image stays in the
  registry.
- PostgreSQL: a patch update within one major version is a new image on the same volume;
  a new major version is a backup restored into a new volume, never a tag change on an
  existing one (WS-126, `docs/operations.md`).
- The app refuses to start when the database has migrations it does not know (a newer
  schema) or lacks ones it needs (an older one), with a message naming both.

## 7. Recovering the last Admin

An operator command, run on the server with the image (never an HTTP endpoint):
`recover-admin --email <email>`. It refuses unless the email is a human Admin account; it
reactivates nothing and changes no role. It issues a reset link exactly as
`issueResetLink` does (one unused link per account, WS-059), prints the link once, and
writes `account.reset_link_created` with no acting account and `data.via = "operator"`.
This closes the follow-up "No way back in if the only Admin loses their password".

## 8. Backup, restore and retention

Ticket attachments (WS-209) are stored with their metadata in PostgreSQL. Database
backups and restores include the bytes. Size the database and backup storage for the
configured project quotas.

- **Backup**: `pg_dump --format=custom` with the owner role, documented with a schedule the
  operator chooses. Restoring: into an empty database, with `pg_restore`, then `migrate`,
  then start the app of the same or a newer version.
- A backup is written to a new file, read in full, and only then named: a failed or truncated
  one never replaces an earlier one (WS-146).
- **Rehearsal**: a CI job builds the image, seeds a database through the API, backs it up,
  restores it into a new database, starts the app on it and checks health and the seeded
  data. Another rehearses an upgrade from an earlier revision and going back, with the
  operations guide's own commands (WS-146). They run weekly and on changes to migrations or
  the operations files, the guide included.
- **Retention**, by a `maintenance` command the operator schedules (daily is enough):
  expired sessions are deleted; used or expired links older than 30 days are deleted;
  expired rate-limit rows are deleted (today also done opportunistically, WS-022). The
  audit log and task history are kept for the life of the install; archiving them is out
  of scope for v1. The command writes no audit entry: it removes nothing a person did.
- Storage growth: the operations guide names the tables that grow (`audit_log`,
  `task_events`, `comments`) and a query to watch their size.

## 9. Health and outages

`GET /api/v1/health` already answers `503` when the database is unreachable and exposes no
detail (WS-005). The image's health check and the example Compose file use it. While the
database is down, every other request fails with `500` and no detail; the process keeps
running and recovers when the database returns (the connection pool reconnects).

## 10. Logs

Symdeck logs to standard output only; collection and retention are the operator's. The
operations guide states what Symdeck's own logs may contain (no secrets, no error messages
of database errors, WS-042) and what Next.js and Better Auth may add, after the check that
WS-042 left open (done in WI-069).

## 11. Out of scope for v1

High availability and more than one app process; zero-downtime upgrades; managed-cloud
templates (Kubernetes, Helm, Terraform); automatic backups run by Symdeck; archiving or
pruning the audit log; email delivery of reset links; monitoring beyond the health
endpoint.

## 12. Questions decided by the owner (2026-11-18, all as recommended)

1. **Packaging** (section 3): a container image plus an example Compose file, rather than
   only written instructions for running `next start`. **Recommend: the image.**
2. **Reverse proxy example** (section 4): Caddy as the full example, nginx as settings
   only. Neither becomes a dependency of Symdeck. **Recommend: as proposed.**
3. **Two database roles** (section 5), with grants written in every future migration.
   **Recommend: as proposed.**
4. **Retention** (section 8): a `maintenance` command the operator schedules, rather than
   a timer inside the app process, and 30 days for used or expired links.
   **Recommend: as proposed.**
5. **Version check at start-up** (section 6): refuse to start on a schema mismatch.
   **Recommend: as proposed.**
6. **When WT-12 runs**: right after WT-04, before WT-05, so the first usable release can
   be installed safely. **Recommend: right after WT-04.**
