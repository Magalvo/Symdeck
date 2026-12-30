# WS-251 — The pinned images are current

- Status: Done (approved by the owner on 2026-12-30, the three images in one pull request; done on 2026-12-30, PR #328)
- Work-item: [WI-251](../work-items/WI-251-refresh-image-pins.md)
- Canonical docs: [0006](../canonical/0006-operations.md) section 3 (every image pinned by
  digest, a weekly check), [0007](../canonical/0007-releases-and-versioning.md)

## Approach

Move three digests as `CONTRIBUTING.md`, "Image pins" says. No script and no test changes:
the check that failed is the check that proves the fix.

Read from the registry on 2026-12-30 (manifests and configuration only):

| Image                   | Pinned                           | Tag today                        | New digest  |
| ----------------------- | -------------------------------- | -------------------------------- | ----------- |
| `node:22-bookworm-slim` | Node.js 22.23.5                  | Node.js 22.24.0                  | `c88745c2…` |
| `postgres:18-alpine`    | PostgreSQL 18.7 on Alpine 3.24.4 | PostgreSQL 18.7 on Alpine 3.25.1 | `8b91ad9f…` |
| `registry:3`            | 3.1.3 on Alpine 3.24.4           | 3.1.5 on Alpine 3.25.1           | `b16f5043…` |
| `caddy:2-alpine`        | current                          | the same digest                  | not changed |

- **Node.js 22.24.0** is a security release (2026-12-09): High advisories CVE-2026-143941,
  CVE-2026-143942, CVE-2026-143943 and CVE-2026-143948, and Medium ones in `http`, `http2`
  and `tls`. Whether Symdeck is exposed to each was not studied; the pin moves either way.
- **PostgreSQL** keeps its version, so there are no release notes to follow and the on-disk
  format is the same (`docs/operations.md`, "Updating PostgreSQL"). Only the base is new.
- **`registry:3`** runs only inside the release workflow; no install pulls it.

The digests are resolved again at implementation, and once more before the merge.

## Files

| Path                                           | Change                                        |
| ---------------------------------------------- | --------------------------------------------- |
| `Dockerfile`                                   | modify: `NODE_IMAGE` and its comment          |
| `docker/production/services.yaml`              | modify: the `db` image and its comment        |
| `.github/workflows/release.yml`                | modify: `REGISTRY_IMAGE` and its comment      |
| `CHANGELOG.md`                                 | modify: a line under "Unreleased", "Security" |
| `docs/work-items/WI-251-refresh-image-pins.md` | modify: status and criteria                   |
| `docs/work-specs/WS-251-refresh-image-pins.md` | modify: status and implementation record      |

## Data model changes

None.

## API contract

None.

## Seams

- `scripts/check-image-pins.ts`, run against the registry: catches a stale pin; says nothing
  of whether the image works.
- The image and release workflows on the pull request: catch an image that does not build,
  install, migrate, restore or upgrade. They run on `linux/amd64` only.

## Test plan (written first, in this order)

| #   | Level  | Test                                                                                                 | Covers criterion |
| --- | ------ | ---------------------------------------------------------------------------------------------------- | ---------------- |
| 1   | script | `check-image-pins.ts` before the change: exit 1, these three pins named (red)                        | 3                |
| 2   | script | `check-image-pins.ts` after the change: exit 0, the four images current (green)                      | 1, 3             |
| 3   | unit   | The existing `check-image-pins.test.ts`: every pin has a digest, majors match `.nvmrc` and the guide | 1                |
| 4   | CI     | The pull request's image workflow and release checks                                                 | 4                |
| 5   | gate   | `pnpm check`, `pnpm test`, `pnpm test:e2e`                                                           | 6                |

Criteria 2 and 5 are checked by review of the diff. The red of test 1 is already on record:
the scheduled audits of 2026-12-21 and 2026-12-28.

## Risks and open questions

Question for the owner (answered on 2026-12-30: yes, one pull request):

1. **One pull request for the three images?** Recommended: yes. They share one check, which
   stays red until all three move. Alternative: Node.js alone first, for the security fix,
   and the other two after, at the cost of a second full run of the image workflow.

Risks:

- The new Alpine base brings new system libraries to the database image. The upgrade
  rehearsal starts from `4da0784`, which pins the present database digest, so it puts the
  new image on an existing volume and goes back. Its data is small.
- Images already published (`1.0.0-rc.1`, `1.0.0-rc.2`) and running installs keep the old
  Node.js until they are rebuilt or upgraded. Merging this does not fix them.
- A tag can move again between resolving and merging: the check runs once more before the
  merge.

## Deviations

None.

## Implementation record

2026-12-30, from `main` at `210f138`:

1. Test 1 (red): `corepack pnpm exec tsx scripts/check-image-pins.ts` exited 1 and named
   the three pins, each with the digest its tag now resolves to: `postgres:18-alpine`
   `sha256:8b91ad9f…`, `node:22-bookworm-slim` `sha256:c88745c2…`, `registry:3`
   `sha256:b16f5043…`, the digests of the table above.
2. The three digests moved, each comment naming the version, 2026-12-30 and WS-251. The
   comment above `REGISTRY_IMAGE` now names its version (3.1.5), which it did not before.
3. Test 2 (green): the same command exited 0, "Pinned images are current:
   postgres:18-alpine, caddy:2-alpine, node:22-bookworm-slim, registry:3".
4. Test 3: `scripts/check-image-pins.test.ts`, 18 passed.
5. `CHANGELOG.md`: one line under "Unreleased", "Security".
6. Test 5, the quality gate, on this machine: `pnpm check` passed. The first `pnpm test`
   run had 2 failures out of 4751, both in `src/components/task/task-detail.test.tsx`
   under load (one a 5000 ms timeout). That file then passed on its own, and a second full
   run passed 4751 of 4751. The first `pnpm test:e2e` run had 8 timeouts out of 200; the
   rerun with `--workers=2` passed 200 of 200. This branch changes no source file.

`docs/README.md` still names `be979e55…` (Node.js 22.23.5) in the answered follow-up of
WI-127: a dated record of that answer, left as it is.

### Review

`/code-review` against `origin/main` (`210f138`), 2026-12-30:

- Standards: no findings.
- Spec: no blocking findings. One nit: the changelog line left out that the registry also
  moves version (3.1.3 to 3.1.5). Fixed: the line now names registry 3.1.5.

### Merge

PR #328 merged on 2026-12-30 (`49f5a9c1`) before the `Done` status lines and criterion 4
were set. The CI of PR #328 passed 12 checks with none failing, among them `Production
image smoke test`, `Upgrade rehearsal`, `Release: image checks`, `Release: upgrade
rehearsal from 4da0784` and `Release: refusals`; `Release: publish` was skipped, as on
every pull request. That meets criterion 4. A docs-only pull request afterwards ticked it
and set both status lines to `Done`.

The pre-merge re-check of the pins hit Docker Hub's anonymous rate limit (HTTP 429). It ran
again after the merge, on `49f5a9c1` (2026-12-30): `scripts/check-image-pins.ts` exited 0,
"Pinned images are current: postgres:18-alpine, caddy:2-alpine, node:22-bookworm-slim,
registry:3".

## Follow-ups

From `/retro`, 2026-12-30, in order of severity:

1. **`scripts/check-image-pins.ts` cannot tell a stale pin from a rate limit** (automated
   checks). A rerun before the merge hit Docker Hub's anonymous pull limit (HTTP 429, about
   four runs in an hour). The script then printed a Node.js stack trace and exited 1, the
   same exit code as a stale pin. It could report "rate limited, retry later or sign in"
   with an exit code of its own. Then neither the weekly `Dependency audit` nor a person
   reads a 429 as a stale pin.
2. **`src/components/task/task-detail.test.tsx` fails under full-suite load** (automated
   checks). In one full `pnpm test` run, two tests failed: "shows a timed work-item
   reservation separately from the human assignee" (text not found) and "enables Save
   only after a change…" (5000 ms timeout). Both passed alone and in a second full run. A
   `/diagnosing-bugs` pass should find whether the reservation test waits on a render
   instead of finding the text at once.
3. **A review sub-agent reran a registry-reading script** (tool economy). The spec review
   reran `check-image-pins.ts`, which spent the rate limit of item 1. `/code-review` could
   tell review agents to use the implementer's recorded output, not rerun checks that call
   external services.
