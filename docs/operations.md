# Operating Symdeck

This guide is for the operator of a Symdeck install: someone who knows Docker and
PostgreSQL, but not Symdeck. It covers installing, upgrading, backing up and restoring,
getting back in, routine maintenance, storage and logs. The design behind it is canonical
doc [0006](canonical/0006-operations.md).

Every command given for the example install is one that CI runs on every change to the
image, through the scripts of the image workflow (`scripts/smoke-production.sh`,
`scripts/smoke-proxy.sh`, `scripts/rehearse-backup.sh`, `scripts/rehearse-upgrade.sh`). The
two procedures CI does not rehearse say so where they appear. The last script reads its
commands from this page: the blocks after a `<!-- rehearsed: … -->` line.

## Before you start

- **A Linux host with Docker and Docker Compose.** The commands below run in a checkout of
  this repository, where `compose.production.yaml` is.
- **A public name and HTTPS.** Symdeck serves plain HTTP on the host's loopback interface;
  a reverse proxy in front of it terminates HTTPS (see "Reverse proxy and HTTPS"). The
  repository includes an example one.
- **Exactly one app process.** Open boards keep a Server-Sent Events stream, and the event
  hub that feeds it lives in the process's memory (canonical doc
  [0002](canonical/0002-realtime-sync.md)). Do not run two app containers against the same
  database, and do not deploy Symdeck to serverless or edge hosting: it must be a
  long-lived Node.js server.
- **A host where Symdeck was developed?** Before WI-152, a development checkout's
  `docker compose up -d` kept its data in the volume `opanel_db-data`, the volume of the
  example install, which would then start on that development data. Run `docker volume ls`
  first; if `opanel_db-data` is listed and is not an install's, move or drop it as
  `CONTRIBUTING.md` says ("Development data from before WI-152"). Development now uses the
  project `opanel-dev`, so a development checkout and an install can share a host.

The example install, [`compose.production.yaml`](../compose.production.yaml), is an
example, not the only supported setup. It runs:

- `db`: PostgreSQL 18 (the `postgres:18-alpine` image), its data in the `db-data` volume,
  which Docker names `opanel_db-data`: the example's Compose project is `opanel`;
- `migrate`: applies pending migrations once, then exits;
- `app`: Symdeck, started only after `migrate` succeeded, published on `127.0.0.1:3000`;
- `proxy`: the example HTTPS proxy (Caddy), only with `--profile proxy`.

Every image the example pulls, and the base of Symdeck's image, is pinned by digest
(`repository:tag@sha256:…` in [`docker/production/services.yaml`](../docker/production/services.yaml)
and the `Dockerfile`), so a revision of this repository always installs the same images.
The repository moves the pins when an image has a patch or security release; an install
picks them up when it upgrades to that revision. To update the database's image yourself
in between, see "Updating PostgreSQL" under "Upgrade".

The database has two roles. `opanel` owns the schema; `migrate` and backups use it.
`opanel_app` is what the app connects as: it can read and write the application's data,
but cannot drop or alter tables, `TRUNCATE`, or change the audit log or the task history
(WS-063).

## Install

1. Copy the env file and fill it in. It holds every secret of the install and is ignored
   by git. Compose hands each service only its own variables (WS-079): the app gets no
   owner credential, `migrate` only `MIGRATION_DATABASE_URL`, and the database none of the
   app's secrets. The list is in
   [`docker/production/services.yaml`](../docker/production/services.yaml):

   ```bash
   cp .env.production.example .env.production
   ```

   - `POSTGRES_PASSWORD` and `OPANEL_APP_DB_PASSWORD`: one `openssl rand -hex 32` each.
     Put them in `MIGRATION_DATABASE_URL` and `DATABASE_URL` as the file shows.
   - `BETTER_AUTH_SECRET`: `openssl rand -base64 32`. Changing it later signs everyone out.
     The server refuses to start in production with a value published in the repository
     (`.env.example`, `.env.test`).
   - `APP_URL`: the public `https://` address, with no path.
   - `SETUP_TOKEN`: `openssl rand -hex 32`. On a production server the first-run setup
     refuses to create the first Admin without it.
   - `CLIENT_IP_HEADER`: see "Reverse proxy and HTTPS".

2. Choose the image, and start. `OPANEL_IMAGE` in `.env.production` names it.

   **From a release**, the way to install. Each
   [release](https://github.com/Magalvo/Symdeck/releases) names its image by tag and
   digest in its notes, for `linux/amd64`. Check out the release's tag, for the Compose
   files that go with that image:

   ```bash
   git fetch --tags
   git checkout v<version>
   ```

   Put the image from the release's notes in `.env.production`, with its digest:

   ```text
   OPANEL_IMAGE=ghcr.io/magalvo/symdeck:<version>@sha256:<digest>
   ```

   Then start. Compose pulls the image; it never builds one whose name has a digest, so a
   wrong reference fails instead of building from the checkout:

   ```bash
   docker compose -f compose.production.yaml up -d
   ```

   The image carries GitHub's build provenance attestation; with the GitHub CLI,
   `gh attestation verify oci://<the image> --repo Magalvo/Symdeck` checks it was built by
   the release workflow from this repository.

   **From a checkout**, to run a revision that is not a release: leave `OPANEL_IMAGE` unset,
   and build the image, `opanel-app:local`, from the checkout as you start:

   ```bash
   docker compose -f compose.production.yaml up -d --build
   ```

   `migrate` creates the schema and exits; the app starts after it and is healthy within
   a minute (`docker compose -f compose.production.yaml ps`).

3. Open `APP_URL` in a browser. The setup page asks for the first Admin's name, email and
   password, and for the setup token. Once the first Admin exists the setup page refuses
   every request; you may then remove `SETUP_TOKEN` from the env file.

Keep `.env.production` with your backups: a restored database is no use without the
passwords and `BETTER_AUTH_SECRET`.

### Work-item reservations

Set the optional app variable `WORK_ITEM_REPOSITORIES` when worker agents share
work-item reservations. Give it a JSON object mapping stable repository IDs to project
UUIDs, for example `'{"symdeck":"550e8400-e29b-41d4-a716-446655440000"}'`. Use the same
case-sensitive repository ID in each client. IDs use letters, digits, dots, underscores or
hyphens, and start with a letter or digit. The project is the one where the first
acquisition creates the task. Restart the app after changing its configuration.

Worker agents need `tasks:write` and access to that project to acquire, renew or release.
A task reader can inspect the reservation with their task read access. The API uses the
same project grants as task access. Keep the mapping stable once a repository has linked
tasks.

An agent session in a clone of the repository uses `node --run work-item -- <command>`
(WS-248). Set `OPANEL_URL` and `OPANEL_TOKEN` as for the MCP server, with
`OPANEL_WORK_ITEM_PROJECT` (the project ID or key) and `OPANEL_WORK_ITEM_REPOSITORY` (the
repository ID above). The token also needs `comments:write`, for the checkpoint notes.

| Command                                 | What it does                                                                                     |
| --------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `start WI-NNN`                          | Acquires the reservation and checks out `wi-NNN-<slug>`, the published branch when there is one. |
| `heartbeat`                             | Renews every 5 minutes; run it in the background while working.                                  |
| `status`                                | Fails unless the reservation is confirmed held. Stop working while it fails.                     |
| `renew`                                 | Renews once, to reconfirm.                                                                       |
| `publish`                               | Reconfirms, then pushes the branch to `origin`.                                                  |
| `pause --progress <text> --next <text>` | Publishes, records a checkpoint on the task, then releases.                                      |

The acquisition is kept in the worktree's Git directory, never in the repository. Exit
code 2 means another session holds the work-item or this one lost it; 3 means Symdeck did
not answer, so the reservation is unconfirmed.

## Reverse proxy and HTTPS

Whatever proxy you use, it must:

1. **Forward to the one app process**, and put the client's address in a header that
   overwrites anything the client sent. Set `CLIENT_IP_HEADER` to that header's name (for
   example `x-forwarded-for`): the sign-in limiter then counts attempts per client
   address as well as per email, and failed API token attempts are limited per client
   address. Without it the app warns at start-up that sign-in attempts are limited per
   email only and failed token attempts not at all. Never set it when no proxy overwrites the header: clients
   could then choose their own address.
2. **Not buffer the events stream**, `GET /api/v1/projects/{projectId}/events`, and let
   its responses stay open far longer than the 25-second heartbeat. Symdeck sends
   `X-Accel-Buffering: no`, which nginx honours.
3. **Set limits by operation.** For JSON requests, a proxy cap of 1 MB lets Symdeck enforce
   its 512 KiB limit with a `413` response. For `POST /api/v1/tasks/{taskId}/attachments`,
   use at least 11 MiB with the default 10 MiB file limit. If you raise the file limit,
   raise the upload proxy cap above it. For `POST /api/v1/project-imports/preview`, the
   file is an export with attachment bytes: the default bound is 5 368 709 120 bytes, and
   the proxy cap must sit above it. `POST /api/v1/project-imports` sends that file again
   plus the confirmation, at most 512 KiB more, so its default cap is 5 369 233 409 bytes.
   If you raise `ATTACHMENT_MAX_PROJECT_BYTES`, raise both caps above four base64
   characters per byte of that quota, plus the quota again, and the confirmation cap
   another 512 KiB above that.
4. **Redirect HTTP to HTTPS.**

When `APP_URL` starts with `https://`, Symdeck sends `Strict-Transport-Security` itself;
the proxy need not add it.

### The example proxy: Caddy

[`docker/production/Caddyfile`](../docker/production/Caddyfile) does all four, and obtains
and renews the certificate. Set `OPANEL_SITE` to your public name (for example
`symdeck.example.com`) in the shell, in a `.env` file next to `compose.production.yaml`, or
in `.env.production` (the proxy faces the internet and receives only `OPANEL_SITE` and
`OPANEL_CADDY_TLS`, none of the app's secrets), set `APP_URL=https://symdeck.example.com` and `CLIENT_IP_HEADER=x-forwarded-for`
in `.env.production`, and start with the profile (with `--build` when the install builds its
image from the checkout):

```bash
docker compose -f compose.production.yaml --profile proxy up -d
```

Ports 80 and 443 of the host must reach it, and the name must resolve to the host, for
the certificate to be issued.

### nginx

Not rehearsed by CI; the Caddy example is the tested one. The same four requirements, in
the `server` blocks of your site:

```nginx
server {
    listen 80;
    server_name symdeck.example.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl;
    server_name symdeck.example.com;
    # ssl_certificate and ssl_certificate_key: your certificate.

    client_max_body_size 1m;

    location / {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto https;
    }

    location ~ ^/api/v1/tasks/[^/]+/attachments$ {
        client_max_body_size 11m;
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto https;
    }

    location = /api/v1/project-imports/preview {
        client_max_body_size 5368709121;
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto https;
    }

    location = /api/v1/project-imports {
        client_max_body_size 5369233409;
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto https;
    }

    location /api/v1/projects/ {
        proxy_pass http://127.0.0.1:3000;
        proxy_set_header Host $host;
        proxy_set_header X-Forwarded-For $remote_addr;
        proxy_set_header X-Forwarded-Proto https;
        proxy_buffering off;
        proxy_read_timeout 1h;
    }
}
```

`$remote_addr`, not `$proxy_add_x_forwarded_for`: the header must hold only the address
nginx saw. Then `CLIENT_IP_HEADER=x-forwarded-for`.

## Upgrade

CI rehearses this section, on every change to it and every week, from an earlier revision to
this one and back (`scripts/rehearse-upgrade.sh`). Symdeck has no zero-downtime upgrade:
boards go offline for the length of a backup and of the migration. The backup is taken after
the app has stopped, so nothing that was accepted is missing from it.

In every block, stop at the first command that fails. Read "Going back" before you start, and
have disk space for the database twice over, and for its backup.

The install runs the image that `OPANEL_IMAGE` names in `.env.production`, or
`opanel-app:local`, built from the checkout, when it names none (WS-195). An upgrade gets the
new version's image under a name of its own and names it in `.env.production` only after the
backup: until then everything runs the old image, and going back is naming it again.

An install whose crontab line has `run --rm -T app`, the guide's line before WI-244, changes
it first to the line in [Maintenance](#maintenance), which adds `--no-deps`. Without it,
Compose runs `migrate` before the app, from the image `.env.production` names: from step 5
on, that is the new version's, and a scheduled run would migrate the database outside step 6,
where a failure is reported. The guide's maintenance and recovery commands never migrate.

1. **Pause scheduled maintenance** (comment its line out of the crontab), and do not run
   `recover-admin` either until step 8: a second guard, should a line or a command elsewhere
   still lack `--no-deps`. Then check that none is in progress: wait until this lists no
   `-app-run-` as `running`.

   <!-- rehearsed: upgrade-runs -->

   ```bash
   docker compose -f compose.production.yaml ps -a --format '{{.Name}} {{.State}}'
   ```

2. Note what runs, before the checkout: the old revision (`git rev-parse --short HEAD`),
   `<old revision>` below, and the old image, `<old image>` below: the value of
   `OPANEL_IMAGE` in `.env.production`, or `opanel-app:local` if it has none. Then get the
   new version's image while the app runs, one of two ways.

   **From a release** `<version>` (its tag, `vX.Y.Z`): `<new image>` is the reference in its
   notes, `ghcr.io/magalvo/symdeck:X.Y.Z@sha256:…`.

   <!-- rehearsed: upgrade-pull -->

   ```bash
   git fetch --tags
   git checkout <version>
   docker pull <new image>
   ```

   **From a checkout** of `<version>`: the image is built and named after its revision, so
   `<new image>` is `opanel-app:` followed by what `git rev-parse --short HEAD` prints after
   the checkout.

   <!-- rehearsed: upgrade-build -->

   ```bash
   git fetch --tags
   git checkout <version>
   OPANEL_IMAGE="opanel-app:$(git rev-parse --short HEAD)" docker compose -f compose.production.yaml build
   ```

   Nothing that runs has changed: `.env.production` still names the old image. If the pull
   or the build fails, or you change your mind, [abandon the upgrade](#abandoning-an-upgrade).

3. Stop the app. No write is accepted from here on.

   <!-- rehearsed: upgrade-stop -->

   ```bash
   docker compose -f compose.production.yaml stop app
   ```

4. [Back up](#backing-up), and note the name it prints. An earlier or scheduled backup will not
   do: it lacks what was written since. If it fails,
   [abandon the upgrade](#abandoning-an-upgrade).

5. Name the new image in `.env.production`, in place of any `OPANEL_IMAGE` it has:

   <!-- rehearsed: upgrade-name -->

   ```bash
   sed -i '/^OPANEL_IMAGE=/d' .env.production
   echo 'OPANEL_IMAGE=<new image>' >>.env.production
   ```

6. Apply the new migrations. If this fails, see "Going back":

   <!-- rehearsed: upgrade-migrate -->

   ```bash
   docker compose -f compose.production.yaml run --rm migrate
   ```

7. Start the new version, only if `migrate` succeeded:

   <!-- rehearsed: upgrade-start -->

   ```bash
   docker compose -f compose.production.yaml up -d
   ```

8. Check that it is healthy (it takes up to a minute), sign in and read a board:

   <!-- rehearsed: upgrade-check -->

   ```bash
   curl -fsS http://127.0.0.1:3000/api/v1/health
   ```

   Then resume scheduled maintenance. Keep the backup, and the old image (`<old image>`),
   until you are sure you will not go back. A release's image also stays in the registry.

Upgrading from a version before WI-195, whose image was always `opanel-app:local`: its env
file has no `OPANEL_IMAGE`, so `<old image>` is `opanel-app:local`, and the steps are the
same. Images an earlier upgrade kept as `opanel-app:<revision>` can be removed once you will
not go back to them.

Upgrading from a version before WS-079, where every service read the whole env file: the
env file stays as it is. Step 7's `up -d` recreates `db`, `migrate` and `app` with only
their own variables, and keeps the data volume. If you edited `compose.production.yaml`,
the services now live in `docker/production/services.yaml`: carry your changes over to it,
and add any variable a service needs to that service's `environment:`.

A failed `migrate` prints the error class and code, never the connection string. Migrations
only go forward.

If the app and the database do not match, the app stops at start-up and its log names both
sides, for example "The database schema is behind this version of Symdeck: its last
migration is …, this version needs …. Run migrate first." A database newer than the app
means the app is the older version: start the version that migrated it, or restore.

### Abandoning an upgrade

Before step 5, whether the pull, the build or the backup failed or you changed your mind:
the database is as it was, and `.env.production` still names the old image. Check the old
revision out, so the Compose files go with that image again, and start the app:

<!-- rehearsed: upgrade-abandon -->

```bash
git checkout <old revision>
docker compose -f compose.production.yaml start app
```

Then resume scheduled maintenance.

### Going back

**If `migrate` failed**, the database is as it was: all pending migrations run in one
transaction. No restore is needed. Start the old version on it: its checkout, and its image
named again in `.env.production`. Then resume scheduled maintenance:

<!-- rehearsed: old-version -->

```bash
git checkout <old revision>
sed -i '/^OPANEL_IMAGE=/d' .env.production
echo 'OPANEL_IMAGE=<old image>' >>.env.production
docker compose -f compose.production.yaml up -d
```

**If `migrate` succeeded**, the database has the new schema, and the old version refuses to
start on it: going back is the restore, whether or not the new version has started. If it
never started (step 7 failed, or step 8's health check never answered), nothing was written after the app stopped in step 3, so
the restore loses nothing. If it has started, everything written since will be missing from
the database that serves, so decide early; when the fault is not in the data, try starting
the new version again first. To go back, restore the backup of step 4 into a second database
beside the first, and swap their names:

1. Pause scheduled maintenance, and check that no run is in progress, as in step 1 of the
   upgrade. Until step 5 the env file names the new image: a crontab line without
   `--no-deps` would migrate the restored database.
2. Stop the app:

   <!-- rehearsed: back-stop -->

   ```bash
   docker compose -f compose.production.yaml stop app
   ```

3. Restore into a second database, `opanel_restored`. Nothing here touches `opanel`:

   <!-- rehearsed: back-restore -->

   ```bash
   backup=<backup>
   docker compose -f compose.production.yaml exec -T db psql -U opanel -d postgres -v ON_ERROR_STOP=1 -c "create database opanel_restored owner opanel"
   docker compose -f compose.production.yaml exec -T db pg_restore -U opanel -d opanel_restored --exit-on-error <"$backup"
   ```

   If it fails, drop what it left and try again, with another copy of the backup if need be:

   <!-- rehearsed: back-clear -->

   ```bash
   docker compose -f compose.production.yaml exec -T db psql -U opanel -d postgres -v ON_ERROR_STOP=1 -c "drop database opanel_restored"
   ```

   To give up instead, start the new version again on the database it had, and resume
   maintenance:

   <!-- rehearsed: back-abandon -->

   ```bash
   docker compose -f compose.production.yaml start app
   ```

4. Only once the restore has succeeded, swap the names, both or neither:

   <!-- rehearsed: back-swap -->

   ```bash
   docker compose -f compose.production.yaml exec -T db psql -U opanel -d postgres -v ON_ERROR_STOP=1 --single-transaction -c "alter database opanel rename to opanel_replaced" -c "alter database opanel_restored rename to opanel"
   ```

   If PostgreSQL answers that the database is being accessed by other users, nothing was
   renamed: close that session (a `psql`, a run of the app) and try again. If
   `opanel_replaced` already exists, from an earlier return, drop it first (step 6).

5. Start the old version, with the same commands as above when `migrate` failed. Check
   it as in step 8 of the upgrade, then resume scheduled maintenance.
6. `opanel_replaced` holds what was written after the upgrade, and nothing uses it. Keep it
   until you have read what you need from it (`psql -U opanel -d opanel_replaced`), then drop
   it:

   <!-- rehearsed: back-drop -->

   ```bash
   docker compose -f compose.production.yaml exec -T db psql -U opanel -d postgres -v ON_ERROR_STOP=1 -c "drop database opanel_replaced"
   ```

### Updating PostgreSQL

The `db` image is pinned by digest, so it never changes by itself: security and bug fixes
of PostgreSQL and of its Alpine base arrive when the pin moves. Symdeck's repository moves
it (an upgrade to a newer revision brings it); to move it sooner, do as below. Watch the
[PostgreSQL release announcements](https://www.postgresql.org/support/versioning/): patch
releases come out at least once a quarter.

A **patch update within 18** (18.7 to 18.8, or a rebuild of the same version) keeps the
on-disk format: the new image runs on the existing volume.

1. Read the release notes of every version you skip: some ask for a step after updating,
   such as a `REINDEX`.
2. Resolve the digest the tag now points to (this reads the manifest from the registry,
   it pulls no image), and put it in place of the old one in
   `docker/production/services.yaml`, with the comment above it:

   ```bash
   docker buildx imagetools inspect postgres:18-alpine
   ```

   The first `Digest:` printed is the one to pin: it covers every platform.

3. Rehearse it on any machine with Docker (and Node.js for the second script), before
   touching the install. These are the scripts CI runs on every change to a pin: install
   and migrations, then a backup restored into a new install:

   ```bash
   bash scripts/smoke-production.sh
   bash scripts/rehearse-backup.sh
   ```

4. [Back up](#backing-up), then recreate only the database on the new image;
   the volume stays. Check it, then the app:

   ```bash
   docker compose -f compose.production.yaml up -d db
   docker compose -f compose.production.yaml exec -T db pg_isready -h 127.0.0.1 -U opanel -d opanel
   docker compose -f compose.production.yaml exec -T db postgres --version
   curl -fsS http://127.0.0.1:3000/api/v1/health
   ```

5. To go back, put the old digest back and run `up -d db` again: within one major version
   the data directory works both ways. If the database is not healthy, restore the backup
   into a new install.

Steps 4 and 5 are not rehearsed by CI: it installs each pinned image new and never swaps
the image under an existing volume.

A **new major version** (19) is not an image swap. Never change `18` in the tag of an
existing install: the 18 image keeps its data in `/var/lib/postgresql/18/docker` of the
volume, and a 19 image finds no cluster of its own there, so it creates a new, empty one
beside it, and Symdeck starts on an empty database. A major upgrade is a backup with the old
image restored into a new volume with the new one ("Restoring into a new install"), and
only once a version of Symdeck moves to that major: its development, CI and example install
move first. `pg_upgrade` is neither rehearsed nor described here.

## Backup and restore

### Backing up

PostgreSQL backups include ticket attachments. Set `ATTACHMENT_MAX_FILE_BYTES`
(default 10 MiB) and `ATTACHMENT_MAX_PROJECT_BYTES` (default 1 GiB)
for the app. With the example Caddy proxy, set `OPANEL_ATTACHMENT_PROXY_BYTES`
above the app's per-file limit when you change it, and set
`OPANEL_PROJECT_IMPORT_PROXY_BYTES` above the preview bound, and
`OPANEL_PROJECT_IMPORT_CONFIRM_PROXY_BYTES` 512 KiB above that, when you raise the project
quota. Tickets in the trash still use
project quota. Lowering a quota does not remove existing files.

Back up with the database server's own `pg_dump`, as the owner. The block writes a new file,
reads all of it back, and only then gives it its name, which it prints. A file that still ends
in `.part` is not a backup: delete it.

<!-- rehearsed: back-up -->

```bash
(
  set -euo pipefail -C
  umask 077
  backup="opanel-$(date -u +%Y%m%dT%H%M%SZ).dump"
  docker compose -f compose.production.yaml exec -T db pg_dump -U opanel -d opanel --format=custom >"$backup.part" &&
    docker compose -f compose.production.yaml exec -T db pg_restore -f /dev/null <"$backup.part" &&
    mv -n "$backup.part" "$backup" &&
    test ! -e "$backup.part" &&
    echo "Backup: $backup"
)
```

A scheduled backup runs while the app runs: `pg_dump` takes a consistent snapshot. It is for
disasters. An upgrade takes its own, after the app has stopped (see "Upgrade").

Schedule it as often as you can afford to lose work (daily at least), keep several, store
them off the host, and keep `.env.production` with them. Symdeck does not run backups
itself.

### Restoring into a new install

CI does exactly this every week (`scripts/rehearse-backup.sh`): it seeds an install,
backs it up, destroys it with its volume, restores into a new one and checks every row,
the sign-in and the runtime role's rights.

This is for a lost host or a lost volume. On an install whose database still exists, do not
delete it to restore: use "Going back", which keeps it.

1. Start the database of the new install, on its new, empty volume:

   ```bash
   docker compose -f compose.production.yaml up -d db
   ```

2. Wait until PostgreSQL accepts connections over TCP. On a new volume, it first runs its
   init scripts (which create `opanel_app`) on a socket-only server:

   ```bash
   docker compose -f compose.production.yaml exec -T db pg_isready -h 127.0.0.1 -U opanel -d opanel
   ```

3. Restore, then start everything; `migrate` brings an older backup up to this version:

   ```bash
   backup=<backup>
   docker compose -f compose.production.yaml exec -T db pg_restore -U opanel -d opanel --exit-on-error <"$backup"
   docker compose -f compose.production.yaml up -d
   ```

Restore with the same or a newer version of Symdeck than the one that made the backup,
never an older one.

### With your own PostgreSQL

Outside the example install, create the two roles yourself before the first `migrate` and
before any restore; the grants the backup carries need `opanel_app` to exist:

```sql
CREATE ROLE opanel LOGIN PASSWORD '…';
CREATE DATABASE opanel OWNER opanel;
CREATE ROLE opanel_app LOGIN PASSWORD '…';
```

This is what [`docker/production/init/01-runtime-role.sh`](../docker/production/init/01-runtime-role.sh)
does for `opanel_app` in the example. `opanel_app` may also be a group role that your own
login roles are members of. Point `MIGRATION_DATABASE_URL` at `opanel` and `DATABASE_URL`
at `opanel_app`; migrations grant the runtime role its rights.

## Recovering the last Admin

If the only Admin loses their password, an operator on the server issues them a one-time
link:

<!-- rehearsed: recover-admin -->

```bash
docker compose -f compose.production.yaml run --rm --no-deps app node dist/recover-admin.mjs --email <admin email>
```

`<admin email>` is the Admin's. `--no-deps` starts the app's container alone, on the running
database: without it, Compose would first run `migrate` (see [Upgrade](#upgrade)).

It refuses any email that is not a human Admin's account, and changes no role. The link is
printed once, on standard output: send it to the Admin and do not keep it. Issuing it
replaces any unused link the account had, and is recorded in the audit log with
`via: "operator"` (WS-065).

## Maintenance

Schedule the maintenance command daily:

<!-- rehearsed: maintenance-run -->

```bash
docker compose -f compose.production.yaml run --rm --no-deps app node dist/maintenance.mjs
```

It deletes expired sessions, links used or expired more than 30 days ago, and ended
rate-limit counters, prints how many of each, and never touches the audit log or the task
history (WS-066). Like `recover-admin`, it never runs `migrate` (`--no-deps`), even
during an upgrade. For example, as a cron line (use the checkout's absolute path):

<!-- rehearsed: maintenance-cron -->

```bash
15 3 * * * cd /srv/opanel && docker compose -f compose.production.yaml run --rm -T --no-deps app node dist/maintenance.mjs
```

## Health and outages

`GET /api/v1/health` answers `200` when the app can reach the database and `503` when it
cannot, with no detail either way. The image's own health check calls it, so
`docker compose -f compose.production.yaml ps` shows `healthy` or `unhealthy`. Point your
monitoring at it through the proxy: `https://symdeck.example.com/api/v1/health`.

While the database is down, every other request answers `500` with no detail. The app
keeps running and recovers by itself when the database returns.

Requests made with an agent's API token are limited to 600 a minute per token, counted in
the app process; above that they answer `429` with `Retry-After` (WS-072). With
`CLIENT_IP_HEADER` set, each client address may also fail token authentication 30 times a
minute (an IPv6 client counts per `/64`); its further token requests that minute answer
`429` with `Retry-After` before the token is looked up, and the app logs one line naming the
address, never the token (WS-125). Without `CLIENT_IP_HEADER` failed attempts are not
limited; a limit in your proxy is optional defence in depth (the example Caddy has none:
its standard build has no rate limiter). Restarting the app resets the counts.

## Storage

Three tables grow with use and are kept for the life of the install: `audit_log` (every
administrative action), `task_events` (every change to a task) and `comments`. Symdeck never
prunes them. To see the size of every table, largest first:

```bash
docker compose -f compose.production.yaml exec -T db psql -U opanel -d opanel -c "select relname as table, pg_size_pretty(pg_total_relation_size(relid)) as size from pg_catalog.pg_statio_user_tables order by pg_total_relation_size(relid) desc"
```

`docker system df -v` shows the size of the `db-data` volume as a whole.

## Logs

Symdeck writes its logs to standard output only; collecting, keeping and reading them is
yours:

```bash
docker compose -f compose.production.yaml logs app
```

What they contain:

- start-up lines, and warnings such as a missing `CLIENT_IP_HEADER`;
- one line per failed request, `Request <id> failed: <class> code=<code>`, where the id is
  the `requestId` of the error the client received;
- lines of the same shape from `migrate`, `maintenance`, the events stream and sign-in.

What they never contain: passwords, tokens, session cookies, the secrets of the env file,
or the message of a database error (which holds the query's values). In production every
error written to the console, by Symdeck, Next.js or Better Auth, is reduced to its class,
code and constraint name (WS-042, WS-069). Request bodies and query strings are not logged.

Access: whoever can run Docker on the host can read the logs; treat that as
administrative access to the install. Retention: the example install keeps at most five
files of 10 MB per service (Docker's `json-file` driver, set in
`compose.production.yaml`); change `max-size` and `max-file` there, or ship the logs to
your own system and keep them as long as your policy says.
