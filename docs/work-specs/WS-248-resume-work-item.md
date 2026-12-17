# WS-248 — Resume a work-item in another session

- Status: Done
- Work-item: [WI-248](../work-items/WI-248-resume-work-item.md)
- Work-track: [WT-36](../work-tracks/WT-36-work-item-reservations.md)
- Canonical docs: [0001](../canonical/0001-ai-qa-agents-and-triage.md), [0003](../canonical/0003-task-management.md), [0004](../canonical/0004-api-conventions.md), [0005](../canonical/0005-mcp-server.md), [0011](../canonical/0011-product-name.md)

## Approach

Implement WT-36 decision 4 (recovery) as a repository command that an agent session runs
from its own environment: `node --run work-item -- <command>`. It is a client of
`/api/v1` through the contract client, like the MCP adapter, and of the Git remote
`origin` through the `git` executable. It holds no database access and changes no
endpoint. The reservation operations of WS-247 and the existing task comments carry
everything it needs.

The MCP server stays as doc 0005 describes it: stateless and without Git. Renewal every
5 minutes and publication need a process that keeps the acquisition and runs Git, so the
command does both. WI-249 adds selection, PR handover and the instructions that require
the command (WT-36 decision 6).

**Identity of a work-item.** The command reads the WI doc from `origin/main` after a fetch.
The doc file `docs/work-items/WI-NNN-<slug>.md` gives the branch `wi-NNN-<slug>` and its
first heading gives the task title. Every session derives the same branch name, so a
successor finds the published branch without any note (criterion 4).

**State.** The acquisition is kept in the worktree's own Git directory
(`$(git rev-parse --git-dir)/symdeck-work-item.json`), never in the repository: the WI
number, branch, task ID, session ID, acquisition ID, expiry and a status of `held`,
`unconfirmed` or `lost`. One worktree holds one work-item (hard rule 10).

**Configuration** (validated with Zod, hard rule 4). `OPANEL_URL` and `OPANEL_TOKEN`, as
the MCP server reads them (doc 0011 decision 6), `OPANEL_WORK_ITEM_PROJECT` (project ID or
key) and `OPANEL_WORK_ITEM_REPOSITORY` (the repository ID the operator configured in
`WORK_ITEM_REPOSITORIES`). The token needs `tasks:read`, `tasks:write` and
`comments:write`, which a worker agent holds (doc 0001 section 3).

**Commands.**

| Command                                 | Behaviour                                                                                                                                                                                                                                                                                                                                                                                    |
| --------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `start WI-NNN`                          | Fetches `origin`, reads the WI doc and acquires the reservation with a new session UUID. A lost response is retried with the same session UUID (WT-36 decision 3). It then checks out the WI branch: the published one when it exists, fast-forwarding a local copy, otherwise a new branch from `origin/main`. It prints the last checkpoint note and whether the branch has moved past it. |
| `renew`                                 | Renews once and records the outcome. This is also the reconfirmation before any step that publishes.                                                                                                                                                                                                                                                                                         |
| `heartbeat`                             | Renews every 5 minutes until the state file is removed, run in the background. It records `unconfirmed` when Symdeck does not answer and keeps trying. It records `lost` and stops on `work_item_reservation_lost`, or when the last known expiry passes unconfirmed.                                                                                                                        |
| `status`                                | Prints the state and exits non-zero unless it is `held`. The agent pauses implementation while it fails.                                                                                                                                                                                                                                                                                     |
| `publish`                               | Reconfirms, then pushes the WI branch to `origin`. Nothing is pushed unless the renewal succeeds.                                                                                                                                                                                                                                                                                            |
| `pause --progress <text> --next <text>` | Requires a clean worktree. Publishes, comments a checkpoint on the task (progress, next action, branch and pushed commit), releases the reservation and removes the state file, in that order (WT-36 decision 4). A failed step stops the sequence before the release.                                                                                                                       |

Exit codes: `0` success; `1` usage, configuration or Git failure; `2` the reservation is
held by another session or lost; `3` Symdeck did not answer, so the state is unconfirmed.

**Checkpoint note.** A task comment whose first line is `Work-item checkpoint`, followed by
the branch, the pushed commit, the progress and the next action. `start` reads the newest
one. When the published branch has commits after the note's commit, or no note exists,
`start` says so, and the branch is the record (criterion 4).

## Files

| Path                                                          | Change                                                                 |
| ------------------------------------------------------------- | ---------------------------------------------------------------------- |
| `scripts/work-item.ts`                                        | create: the command, its configuration and its API and Git adapters    |
| `scripts/work-item-session.ts`                                | create: the session logic, with the API, Git, clock and state injected |
| `scripts/work-item-session.test.ts`                           | create: unit tests of renewal, refusal and recovery                    |
| `scripts/work-item.integration.test.ts`                       | create: two sessions, real API and PostgreSQL, a bare Git remote       |
| `vitest.config.ts`, `scripts/vitest-config.test.ts`           | modify: integration tests may also live in `scripts/`                  |
| `package.json`                                                | modify: the `work-item` script                                         |
| `docs/agents/work-item-reservations.md`, `docs/operations.md` | create: the command and its variables; modify: a pointer to it         |
| `docs/canonical/0003-task-management.md`                      | modify: the recovery flow in "Work-item reservations"                  |
| `CHANGELOG.md`                                                | modify: the Unreleased line                                            |

## Data model changes

None.

## API contract

None. The command uses the four reservation operations of WS-247 and the existing
comment list and creation operations.

## Seams

- **The command against the real API and Git** (integration): each session is a separate
  clone of one bare remote with its own state file, calling the route handlers through a
  `fetch` that dispatches to them, with PostgreSQL. It catches the order of push, note and
  release, branch reuse and recovery without a note. It misses the network and a real
  second machine, which the two independent clones stand in for.
- **The session logic with a fake API and clock** (unit): it catches the 5-minute
  interval and the refusal to publish while unconfirmed or lost, without waiting.

## Test plan (written first, in this order)

| #   | Level       | Test                                                                                                                                                                                      | Covers criterion |
| --- | ----------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 1   | Unit        | The heartbeat renews every 5 minutes. An unanswered renewal records `unconfirmed` and the next answered one `held`. A `work_item_reservation_lost` records `lost` and stops it.           | 1                |
| 2   | Unit        | `publish` and `pause` push nothing and release nothing when the reconfirmation is unanswered or lost, and `status` exits non-zero.                                                        | 1                |
| 3   | Integration | Session A starts, commits and pauses. The remote branch holds the commit, the task has A's checkpoint with progress, next action and commit, and the reservation has no holder.           | 2                |
| 4   | Integration | Session B, another clone and agent, starts after A's release. It acquires the same task, checks out A's commit on the same branch, prints A's note, and the remote gains no other branch. | 3                |
| 5   | Integration | Session A publishes and stops without a note. B is refused while A's reservation is active. After expiry B acquires and resumes A's commit and reports that no checkpoint was found.      | 4                |
| 6   | Integration | After B takes over an expired reservation, A's `publish` is refused as lost and the remote branch is unchanged.                                                                           | 1                |

## Risks and open questions

- Where the client lives was left open by the track. This spec puts it in `scripts/`,
  not in the MCP server, because doc 0005 keeps the server stateless and without Git.
  The owner may move it at review.
- The heartbeat relies on the agent's environment keeping a background process alive.
  When it dies, `status` reports `unconfirmed` once the last known expiry has passed.
  `publish` and `pause` reconfirm first, so nothing is published on a stale state.
- A `git push` already sent may complete after the reservation is lost (WT-36 decision
  4). `start` always fetches and reads the remote before checking out.

## Deviations

None change behaviour, scope or an existing test. These fill choices the text above left
open:

- An acquisition that stays unanswered after three attempts keeps its session UUID in
  `symdeck-work-item.json.pending`, beside the state file. The next `start` resends it,
  so a lost response never locks the session out (WT-36 decision 3).
- `start` again for the work-item this worktree holds reconfirms that acquisition instead
  of acquiring a new one. It refuses a dirty worktree and a local branch that has diverged
  from the published one. If the branch cannot be checked out, for example because another
  worktree has it, `start` releases a fresh acquisition at once.
- `pause` records the checkpoint's commit in the state file. If its release goes
  unanswered (exit 3), running `pause` again only releases, with no second note or push.
  A release answered `work_item_reservation_lost` after the checkpoint counts as done.
- Every renewal failure other than lost, including a 5xx through a proxy, counts as
  unconfirmed. The heartbeat keeps trying until the last known expiry passes.
- `status` reports a `held` state past its expiry as `unconfirmed`.
- A checkpoint is a comment that starts with the heading and names a branch and a full
  commit. `start` says whether the published branch has commits after it or no longer
  contains it.
- The API adapter repeats the shape of the MCP adapter (`mcp/src/api.ts`) and the token
  pattern of `mcp/src/config.ts`. `mcp/` is a package of its own (doc 0005 section 7),
  so the command does not import from it.

## Implementation record

- **Red:** the unit tests of renewal and refusal failed on the missing module. The
  integration tests then failed on `start`, which was not yet written.
- **Review** (`/code-review` against `origin/main`). The spec axis found four problems.
  Each now has a unit test that failed first:
  - an unanswered acquisition retried with a new session;
  - a lost release response that `pause` could not finish;
  - a heartbeat that died on a 5xx;
  - a failed checkout that kept the reservation.
    The standards axis asked for Zod parsing of the arguments, `@/` imports, the test named
    after its module, and clearer names (`reservationParams`, `keyOf`, `gitOrStop`,
    `label`); all are done. It also flagged duplication with the MCP package, answered in
    Deviations.
- **Existing tests changed:** `scripts/vitest-config.test.ts` gains a case for
  integration tests in `scripts/`.
- **Quality gate:** the first run on the merged branch (`354dad31`) passed `pnpm check`.
  `pnpm test` failed in 4 of 4,730 tests:
  - the guide check refused the command's client variables in `docs/operations.md`. Its
    usage moved to `docs/agents/work-item-reservations.md`, and the guide keeps a pointer;
  - the two integration cases passed the 5 s default under load. They run some 40 git
    processes each and now allow 60 s;
  - `scripts/agent-skills.test.ts` test 3 timed out under the same load.
    `pnpm test:e2e` failed 3 unrelated specs (links, live pages, restricted projects) under
    the same load.
    The second run (`b43ab65c`) passed `pnpm check`. `pnpm test` passed 4,728 of 4,730;
    `scripts/docs-index.test.ts` timed out and one `task-detail.test.tsx` case failed.
    `pnpm test:e2e` failed 6 specs, a different set from the first run. None touches this
    change, and each passed when run alone: both Vitest files, `links-flow`, the whole of
    `projects.spec.ts`, and the other specs in a group run.
    This change's own 12 tests passed in both runs once their timeout allowed for Git. The
    GitHub CI quality gate is the clean run.

## Follow-ups

From `/retro`, proposals for the environment, most severe first. Each needs a work-item
before it is acted on:

1. **The local gate is not repeatable on one Windows machine.** Two full runs failed
   different, unrelated tests: Vitest timeouts in `docs-index`, `agent-skills` and
   `task-detail`, and 3, then 6, end-to-end specs. Each passed when run alone, and no
   other worktree was running tests. The parallel `unit`, `ui` and `integration` projects
   saturate the machine on their own. Proposal: a local gate mode with fewer Vitest
   workers, or a longer `testTimeout` for the file-scanning doc tests (seen, not
   measured).
2. **Network writes in client code need a rule for the unanswered case.** The spec
   review, not the implementation, found that an unanswered acquisition or release
   locked the session out. Proposal: a `CODING_STANDARDS.md` judgement rule for clients
   of `/api/v1` outside the browser. A write that gets no answer is resent with the same
   key, or resumed by running the command again, and a test covers it.
3. **WI-249 should point at the command.** Its instructions should name
   `docs/agents/work-item-reservations.md` and `node --run work-item`, so the next
   session does not rediscover where the client lives (the track left it open).
