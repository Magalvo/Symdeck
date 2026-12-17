# WS-248 — Resume a work-item in another session

- Status: Approved (within WT-36)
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

| Path                                                | Change                                                                 |
| --------------------------------------------------- | ---------------------------------------------------------------------- |
| `scripts/work-item.ts`                              | create: the command, its configuration and its API and Git adapters    |
| `scripts/work-item-session.ts`                      | create: the session logic, with the API, Git, clock and state injected |
| `scripts/work-item.test.ts`                         | create: unit tests of renewal and refusal                              |
| `scripts/work-item.integration.test.ts`             | create: two sessions, real API and PostgreSQL, a bare Git remote       |
| `vitest.config.ts`, `scripts/vitest-config.test.ts` | modify: integration tests may also live in `scripts/`                  |
| `package.json`                                      | modify: the `work-item` script                                         |
| `docs/operations.md`                                | modify: the command and its variables under "Work-item reservations"   |
| `docs/canonical/0003-task-management.md`            | modify: the recovery flow in "Work-item reservations"                  |
| `CHANGELOG.md`                                      | modify: the Unreleased line                                            |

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
  When it dies, `status` still shows `held` until a command contacts Symdeck. `publish`
  and `pause` reconfirm first, so nothing is published on a stale state.
- A `git push` already sent may complete after the reservation is lost (WT-36 decision
  4). `start` always fetches and reads the remote before checking out.

## Deviations

## Implementation record

## Follow-ups
