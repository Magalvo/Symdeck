# WS-244 — The upgrade guide migrates only when asked to

- Status: Done (approved within WT-35 on 2026-12-13; done on 2026-12-13)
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
- **Quality gate:** `pnpm check` passed at `efc0ff3`. `pnpm test` at `deff175`: 4620 of
  4621; the one failure, `scripts/docs-index.test.ts` "lists every doc once", took 6.8 s
  against a 5 s limit while the machine was loaded, and passed alone in 1.2 s.
  With `main` taken in (`f66e2a2`, WI-246's migration 0035 included): `pnpm check` passed
  once WS-244 itself was formatted; `pnpm test` 4624 of 4624; `pnpm test:e2e` 195 of 196,
  the failure "a Member fills and ranks the backlog, moves a task to the board and back" (backlog), which
  passed alone (5 of 5). An earlier full e2e run, at `deff175`, had one other failure, "a card
  moved in one browser moves in the other", which passed alone (10 of 10). Neither spec
  touches what this change does.
- **Upgrade rehearsal:** red at `ce274ac` (above). Green at `deff175`: passed, clean. One
  run in between failed at the install because two runs collided on the same Compose
  project (a run started detached that the shell had not ended); the host's
  `opanel-app:local` was given back by hand to the image it had. At `394d844` the never-started case
  failed on a race of its own (the app's state read twice, `running` then `restarting`);
  fixed in `ead097b` by reading it once in a loop, which then passed. With `main` taken in
  (`f66e2a2`): passed, clean, upgrading through 0035.

### Code review

`/code-review` against `origin/main` at `4745fb6`. Fixed in `394d844`:

- The guide's "The guide's commands never migrate" was false for `migrate` and `up -d`: now
  "its maintenance and recovery commands".
- "Never started (step 7 or 8 failed)": step 8 can fail after the app served a sign-in;
  now "step 7 failed, or step 8's health check never answered".
- "So it is safe during an upgrade" overclaimed (deviation 1): now "it never runs
  `migrate`, even during an upgrade".
- The never-started case accepted any failure of `upgrade-start`: it now requires the
  block to succeed and the app to be restarting or exited before the check fails.
- `maintenance_due` overwrote `${WORK}/out` between a block and its reader: it now puts
  the earlier output back.
- The test's `run --rm` pattern missed flags such as `-e KEY=val`: it now takes any flag.
- `never` renamed `never_starts`.

Answered:

- _Duplicated code between the failed-migrate, never-started and going-back cases._ Each
  case reads as the guide's steps in order, as WS-146's do; a helper would hide which
  blocks a case runs. Left as is.
- _`forgotten_maintenance` requires "Deleted " while `recover-admin` may refuse._ The
  crontab line is the one that runs unattended during an upgrade: if a release's
  maintenance cannot run on the schema before it, the rehearsal should say so, and the
  guide's pause covers it. `recover-admin` is run by hand, after step 8.
- _PAUSED is not restored when `forgotten_maintenance` fails._ `fail` exits the script.

## Follow-ups

From the retro, each read or run here:

- **The image workflow's rehearsal upgrades from `4da0784`, not `v1.0.0-rc.1`** (run:
  "a clone at 4da0784"). WS-195 skips release candidates, so the install the next release
  upgrades (WT-35's goal) is rehearsed only by the release workflow's matrix
  (`OPANEL_UPGRADE_FROM`). Proposal: let the image workflow's choice take the newest tag,
  candidates included, or add `v1.0.0-rc.1` to its run.
- **Two rehearsals on one host can start together** (run, 2026-12-13): the leftovers check
  at the start passed for both, the second's `up` recreated the first's containers, and
  the host's `opanel-app:local` was left on another image until it was given back by hand.
  Proposal: a lock (for example a Docker volume created first, whose creation fails when it
  exists) before anything is created.
- **`scripts/docs-index.test.ts` "lists every doc once" times out under load** (run: 6.8 s
  against 5 s in the full gate, 1.2 s alone), like the e2e "a card moved in one browser
  moves in the other" (failed in the full run, 10 of 10 alone), with the rehearsal and
  review agents running beside them. Read only: no change proposed beyond running the gate
  alone.
