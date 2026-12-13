# WI-244 — The upgrade guide migrates only when asked to

- Status: Done (with WT-35, approved by the owner on 2026-12-13; done on 2026-12-13)
- Work-track: [WT-35](../work-tracks/WT-35-safe-upgrade.md)
- Depends on: none
- Work-spec: [WS-244](../work-specs/WS-244-upgrade-guide-safe-paths.md)

## What to build

The operations guide's `maintenance` and `recover-admin` commands, and its crontab line, run
the app without `migrate`, and the upgrade steps tell an install with the old line to change
it. "Going back" names the case where `migrate` succeeded and the new version never starts,
and the upgrade rehearsal tries it.

## Acceptance criteria

- [x] The guide's `maintenance` and `recover-admin` commands and its crontab line use
      `run --rm --no-deps`, and the upgrade steps say to change an existing crontab line.
- [x] In the upgrade rehearsal, the guide's maintenance command run after the new image is
      built and before the migrate step leaves the database unmigrated.
- [x] "Going back" says that a new version that migrated and never started is undone by the
      restore, and the rehearsal runs that case through the guide's rehearsed blocks.

## Notes

- Source: the follow-ups "A `run --rm app` command migrates first" (WI-146) and "The upgrade
  guide does not name a new version that never starts" (WI-146 review).
- Confirmed on `main` (`0aaeb78`): `docs/operations.md` gives `run --rm app node
dist/maintenance.mjs`, `run --rm app node dist/recover-admin.mjs` and a crontab line with
  `run --rm -T app`, and step 1 of the upgrade says each first runs `migrate`; "Going back"
  covers "If `migrate` failed" and "If the new version has started" only.
