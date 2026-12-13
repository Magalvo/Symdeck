# WS-244 — The upgrade guide migrates only when asked to

- Status: Approved (within WT-35)
- Work-item: [WI-244](../work-items/WI-244-upgrade-guide-safe-paths.md)
- Canonical docs: [0006](../canonical/0006-operations.md)

## Approach

Track decisions 1 and 2, in the guide and its rehearsal (WS-146's seam).

1. **The guide's commands start the app alone.** In `docs/operations.md`, the
   `recover-admin` and `maintenance` commands and the crontab line become
   `run --rm --no-deps app` (`-T` kept on the crontab line). Each becomes a rehearsed block
   (`recover-admin`, `maintenance-run`, `maintenance-cron`), so the rehearsal runs the
   guide's own text rather than a copy; the recovery command takes the placeholder
   `<admin email>`. The rehearsal runs the crontab line without its five schedule fields
   and its `cd`, as cron would from the checkout.
2. **The upgrade's step 1 tells an install with the old line to change it**, before it pauses
   maintenance; the pause stays, as a second guard, and so does step 1 of going back, whose
   reason now names an old line rather than every run.
3. **"Going back" names the never-started case.** Its second case becomes "If `migrate`
   succeeded", with two sentences: a new version that never started lost nothing that the
   restore would remove, since nothing was written after the stop of step 3; one that has
   started did. The steps (back-stop, back-restore, back-swap, then the old version) are
   the same, so no block is added.
4. **The rehearsal** (`scripts/rehearse-upgrade.sh`) gains:
   - `maintenance_due` runs the guide's `maintenance-cron` block, not its own copy.
   - A forgotten pause: `forgotten_maintenance` runs the crontab line even while the
     rehearsal has maintenance paused, to try the first guard alone.
   - **A new version that never starts**, after the failed `migrate` case: a commit on the
     new revision whose image is the new one with a command that exits at once, so its
     `migrate` succeeds (the real migrations) and its app never serves. The rehearsal builds
     it, stops, backs up, names it, runs a forgotten maintenance run (the schema must stay
     old), migrates, starts, sees the check fail, and goes back by the guide's blocks; a
     forgotten maintenance run after the swap, while the env file still names the new
     image, must leave the restored database old. The old version then serves the edit
     made before the stop, and `back-drop` removes the replaced database.
   - The last case, which showed a run migrating once the image is named, now shows the
     reverse: after `upgrade-name`, the guide's maintenance command, its crontab line and
     its recovery command leave the old schema under the running old app.
5. `scripts/smoke-production.sh` runs the same two commands, so they take `--no-deps` there
   too (the intro says CI runs every command the guide gives). Canonical doc 0006 section 6
   says the commands no longer migrate.

## Files

| Path                                                 | Change                          |
| ---------------------------------------------------- | ------------------------------- |
| `docs/operations.md`                                 | modify                          |
| `scripts/rehearse-upgrade.sh`                        | modify                          |
| `scripts/operations-guide.test.ts`                   | modify                          |
| `scripts/smoke-production.sh`                        | modify                          |
| `docs/canonical/0006-operations.md`                  | modify (section 6)              |
| `docs/work-items/WI-244-upgrade-guide-safe-paths.md` | modify (status, work-spec link) |
| `docs/work-specs/WS-244-upgrade-guide-safe-paths.md` | create                          |
| `CHANGELOG.md`                                       | modify                          |

## Data model changes

None.

## API contract

None.

## Seams

- **The upgrade rehearsal** (track testing decisions), in CI's "Upgrade rehearsal" job and
  locally with Docker: runs the guide's blocks on a real install, from the newest release that is not a candidate, else commit `4da0784` (today), to
  `HEAD`. Catches a guide command that migrates, and a way back that does not restore the
  old schema. Misses an operator's own crontab, which only the guide's text reaches.
- **`scripts/operations-guide.test.ts`** (Vitest, no Docker): the guide's text. Catches a
  `run --rm app` without `--no-deps` anywhere in the guide, a step 1 that does not tell
  the operator to change an old line, and a "Going back" that does not name the
  never-started case.

## Test plan (written first, in this order)

| #   | Level             | Test                                                                                                                           | Covers criterion |
| --- | ----------------- | ------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| 1   | unit (guide text) | every `run --rm` of the app in the guide has `--no-deps`, and the three commands are rehearsed blocks                          | 1                |
| 2   | unit (guide text) | step 1 of the upgrade tells an install with the old crontab line to change it, before the pause                                | 1                |
| 3   | unit (guide text) | "Going back" says a version that migrated and never started is undone by the restore                                           | 3                |
| 4   | rehearsal         | a forgotten maintenance run after the new image is named, before `migrate`, leaves the old schema                              | 2                |
| 5   | rehearsal         | a new version that migrated and never started goes back by the guide's blocks; a forgotten run after the swap migrates nothing | 3, 2             |
| 6   | rehearsal         | after `upgrade-name`, the guide's maintenance, crontab and recovery commands leave the old schema under the old app            | 1, 2             |

Red for 4 to 6: the guide with its blocks marked and no `--no-deps` (as on `main`), so the
rehearsal fails at the first forgotten run for the right reason.

## Risks and open questions

- The new version's `recover-admin` and `maintenance` run against the old schema in cases
  4 to 6. They touch sessions, links, rate limits, verifications and the audit log; a
  migration that changes them could make such a run fail. See deviation 1.
- The rehearsal grows by one build (a one-line `FROM`), one backup and one restore: about a
  minute.

## Deviations

1. **The recovery command may refuse on the old schema.** In case 6, the new version's
   `recover-admin` against the old revision's schema (`4da0784`, 26 migrations) refused with
   "The link was not issued: DrizzleQueryError code=42703" (a column the old schema lacks).
   The guide already says not to run it until step 8, and the guarantee of decision 1 is
   that it does not migrate: the rehearsal accepts a link or that refusal, and checks the
   schema either way. `maintenance` succeeded on the old schema. No behaviour, scope or
   existing test changed.
2. **The rehearsal upgrades from `4da0784`, not `v1.0.0-rc.1`.** Its choice of old revision
   (WS-195) skips release candidates; unchanged here.

## Implementation record

- **Reproduced first:** the rehearsal at `ce274ac` (the guide's three commands marked as
  rehearsed blocks, still without `--no-deps`, as on `main`) failed at case 4: "after the
  image is named, before migrate: a maintenance run left 35 migrations, not 26: it
  migrated", and cleaned up after itself.
- **Red:** `ce274ac`; the three new tests of `scripts/operations-guide.test.ts` failed (3 of
  26), and the rehearsal failed as above.
- **Green:** `efc0ff3` (the guide, canonical doc 0006, the smoke script, the changelog);
  `deff175` (deviation 1, after the first green rehearsal failed at case 6 on it).
- **Existing tests changed:** the rehearsal's last case, "without the pause, one maintenance
  run after the image is named migrates under the old app", asserted the old behaviour; it
  now asserts the reverse (case 6). `maintenance_due` runs the guide's crontab line instead
  of its own copy.
- **Quality gate:** `pnpm check` passed at `efc0ff3`.

## Follow-ups
