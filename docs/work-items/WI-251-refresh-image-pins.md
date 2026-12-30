# WI-251 — The pinned images are current

- Status: Done (approved by the owner on 2026-12-30, with WS-251; done on 2026-12-30, PR #328)
- Work-track: none: the weekly `Dependency audit` fails on `main` since 2026-12-21
- Depends on: none
- Work-spec: [WS-251](../work-specs/WS-251-refresh-image-pins.md)

## What to build

The production image is built on the Node.js 22 image its tag names today, the example
install runs the PostgreSQL 18 image its tag names today, and the release workflow runs the
current `registry:3`. The weekly `Dependency audit` passes again.

This is security work before `1.0.0`: Node.js 22.24.0 (2026-12-09) is a security release
with four High advisories in `http2`, `tls` and `crypto`, and the `Dockerfile` pins 22.23.5.
No major version changes.

## Acceptance criteria

- [x] 1. The pins of `node:22-bookworm-slim` (`Dockerfile`), `postgres:18-alpine`
      (`docker/production/services.yaml`) and `registry:3` (`.github/workflows/release.yml`)
      are the multi-platform index digests their tags resolve to on the day of
      implementation.
- [x] 2. The comment above each pin names the version, the date and WS-251.
- [x] 3. `pnpm exec tsx scripts/check-image-pins.ts` reports every pin current (exit 0),
      where before the change it named these three as stale (exit 1).
- [x] 4. The pull request's image and release checks pass on the new images: install and
      migrations, the proxy, a backup restored into a new install, and the upgrade
      rehearsal, which puts the new database image on an existing volume and goes back.
- [x] 5. `CHANGELOG.md` names the Node.js security release under "Unreleased", "Security".
- [x] 6. The quality gate passes.

## Notes

- The procedure is `CONTRIBUTING.md`, "Image pins"; the precedent is
  [WI-127](WI-127-node-image-pin.md).
- Out of scope: Node.js 24, `compose.yaml` (a floating tag on purpose), and publishing a
  release with the new images (WT-15).
