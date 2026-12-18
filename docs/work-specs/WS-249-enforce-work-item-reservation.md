# WS-249 — Require a reservation before implementation

- Status: Done
- Work-item: [WI-249](../work-items/WI-249-enforce-work-item-reservation.md)
- Work-track: [WT-36](../work-tracks/WT-36-work-item-reservations.md)
- Canonical docs: [0003](../canonical/0003-task-management.md), [0005](../canonical/0005-mcp-server.md)

## Approach

Implement WT-36 decisions 5 and 6 on the command from WS-248, `node --run work-item`. It
stays a client of `/api/v1` and of `origin`. No endpoint, schema or migration changes.
The session is already in its worktree; "opening the implementation worktree" is checking
out the work-item branch, and that happens only after the reservation is held.

**Eligibility.** `select` reads every `docs/work-items/WI-NNN-*.md` on `origin/main`. An
item is eligible when its `Status:` line starts with `Approved` and every work-item named
by `Depends on:` has a `Status:` line that starts with `Done`. A line whose text starts
with `none` names no dependency, whatever follows in parentheses. Otherwise each `WI-NNN`
counts, and `WI-N to WI-M` counts every number in the range. A missing dependency doc is
not Done. The lowest number is tried first.

**Pull requests.** The command asks `gh pr list` for an open pull request whose head is
the work-item branch. Symdeck's task is not consulted, so a pull request that was never
linked still counts. `open` means one exists, `none` means the list was empty, `unknown`
means `gh` failed, was missing, or answered something that is not that list. `select`
skips `open` and `unknown`. `start WI-NNN` refuses both and names `takeover`. `takeover`
proceeds either way: it is the explicit handover.

**Takeover.** While another session holds the reservation, `takeover` is a conflict and
checks nothing out. The holder can still renew and release. After release or expiry it
acquires a new reservation and checks out the published branch when one exists, the same
checkout `start` uses, so the branch and its pull request are reused. The previous
acquisition cannot renew or release the new one: that is the reservation API. The command
does not mark the work-item done. It says completion is the merge of that pull request to
`main`.

**Moving on.** When `select` is refused because another session holds the item, it prints
that and tries the next eligible item. It does not check out a branch it did not acquire.
An acquisition Symdeck does not answer stops the command, so a lost response is retried
with the same session rather than taken as a reason to move on.

## Files

| Path                                                      | Change                                                                  |
| --------------------------------------------------------- | ----------------------------------------------------------------------- |
| `scripts/work-item-session.ts`                            | modify: `select`, `takeover`, eligibility and the pull-request decision |
| `scripts/work-item.ts`                                    | modify: `gh pr list`, classified as open, none or unknown               |
| `scripts/work-item-session.test.ts`                       | modify: selection, a held item, and a pull request that blocks `start`  |
| `scripts/work-item.integration.test.ts`                   | modify: two sessions, takeover, and reuse of the published branch       |
| `docs/agents/work-item-reservations.md`                   | modify: the commands, and the name the next session should look for     |
| `docs/agents/issue-tracker.md`                            | modify: the frontier is taken with `select`                             |
| `docs/canonical/0003-task-management.md`                  | modify: selection and takeover in "Work-item reservations"              |
| `AGENTS.md`                                               | modify: the constitution's rule, the edit this item requires            |
| `CHANGELOG.md`                                            | modify: the Unreleased line                                             |
| `docs/work-items/WI-249-enforce-work-item-reservation.md` | modify: status and criteria                                             |

## Data model changes

None.

## API contract

None. Selection and takeover use the reservation operations of WS-247.

## Seams

- **The command against the real API and Git** (integration): two clones of one bare
  remote, PostgreSQL, and an injected pull-request answer standing in for `gh`. It catches
  a conflict while the holder renews, and a takeover that reuses the published branch
  after release. It misses a real GitHub pull request and a second machine.
- **The session logic with a fake API and Git** (unit): it catches which item is eligible,
  that a held item is left for the next, and that an open or unchecked pull request is not
  checked out. It misses the database.
- **`gh` output** (unit): a failed command, an empty list, a list with a number, and text
  that is not a list. It misses authentication and the network.

## Test plan (written first, in this order)

| #   | Level       | Test                                                                                                                                                         | Covers criterion |
| --- | ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| 1   | Unit        | `select` acquires the lowest Approved item whose dependencies are Done, and checks that branch out only after the acquisition.                               | 1                |
| 2   | Unit        | When that acquisition conflicts, `select` acquires the next eligible item and does not check out the first branch.                                           | 2                |
| 3   | Unit        | `select` skips an open pull request and a pull request it cannot check, and `start` refuses both. `takeover` still acquires the open one.                    | 3, 4             |
| 4   | Integration | While one session holds the item, `takeover` from another conflicts and checks nothing out. The holder renews.                                               | 4                |
| 5   | Integration | After release, `takeover` acquires a new reservation, checks out the same commit on the same branch, and the previous session can neither renew nor release. | 5                |

## Risks and open questions

- The constitution edit is the paragraph added to `AGENTS.md` section 4 step 6. WT-36
  decision 6 requires the owner's approval of that edit. It is in this pull request; merging
  approves it. Until then the paragraph is the proposed rule, not a change made ahead of it.
- `gh` is the pull-request check because Git itself does not record pull requests. A
  session without `gh`, or whose `gh` cannot see the repository, has every item skipped by
  `select` and refused by `start`. `takeover` remains available.
- `Depends on:` lines that name a dependency in prose without `WI-NNN`, other than a line
  that starts with `none`, are read as no dependency. The work-items on `main` name each
  one as `WI-NNN` or a range.

## Deviations

None change behaviour the track decided. These fill choices the text above left open:

- A work-item file with no title heading is skipped and named, so one bad file does not
  stop selection.
- When `select` has acquired an item and then cannot check its branch out, it releases
  that reservation and tries the next eligible item. `start` still stops, as WS-248 does.

## Implementation record

- **Red:** the selection tests and the implementation landed in the same working tree, so
  there is no separate red commit. The tests the spec review required afterwards — a
  dependency range, a missing dependency doc, an unanswered acquisition during `select`,
  and takeover after `pause` — passed against that implementation.
- **Review** (`/code-review` of the uncommitted diff). The spec axis found four gaps, each
  now covered by a test named above. The standards axis found no hard-rule violation.
  Judgement left as written: `select` and `start` each state the open-pull-request rule,
  because one skips and the other refuses; the parser stays in the session module; the
  unit and integration fixtures both write the markdown, because only the integration
  publishes files.
- **Quality gate:** the first local run failed `format:check` on
  `scripts/work-item-session.ts`. After Prettier, `pnpm check` passed, `pnpm test` passed
  4,740 tests and `pnpm test:e2e` passed 199. ESLint needs a larger heap on this machine
  (`NODE_OPTIONS=--max-old-space-size=8192`). The GitHub CI quality gate is the clean run.

## Follow-ups

From `/retro`. This needs a work-item before it is acted on:

1. **`pnpm check` runs ESLint out of memory at the default heap.** The three checks run
   together and ESLint dies around a 2 GB heap. The same failure is recorded on WI-211
   and WI-212, and it happened again in this cloud session. A re-run with
   `--max-old-space-size=8192` passes with no violations. Proposal: the check script
   raises ESLint's heap, so a session does not have to discover the flag.
