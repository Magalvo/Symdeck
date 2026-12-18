# Work-item reservations

How an agent session reserves, pauses and resumes a work-item of this repository in
Symdeck ([WT-36](../work-tracks/WT-36-work-item-reservations.md),
[WS-248](../work-specs/WS-248-resume-work-item.md)). The operator maps the repository to a
project with `WORK_ITEM_REPOSITORIES` (`docs/operations.md`, "Work-item reservations").

## Setup

Run `node --run work-item -- <command>` in the session's worktree. Set:

- `OPANEL_URL` and `OPANEL_TOKEN`, as for the MCP server. The token is a worker agent's,
  with `tasks:read`, `tasks:write` and `comments:write` and access to the project.
- `OPANEL_WORK_ITEM_PROJECT`: the project ID or key.
- `OPANEL_WORK_ITEM_REPOSITORY`: the repository ID in `WORK_ITEM_REPOSITORIES`.

## Commands

| Command                                 | What it does                                                                                                                                                                                                                            |
| --------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `select`                                | Reserves the lowest Approved work-item on `origin/main` whose dependencies are Done and which has no open pull request, then checks out its branch. Skips an item another session holds, or whose pull request state cannot be checked. |
| `start WI-NNN`                          | Acquires that reservation and checks out `wi-NNN-<slug>`, the published branch when there is one. Refuses when an open pull request cannot be ruled out.                                                                                |
| `takeover WI-NNN`                       | The explicit handover. A conflict while another session holds the reservation; after release or expiry, a new reservation on the existing branch and pull request. Completion is the merge to `main`.                                   |
| `heartbeat`                             | Renews every 5 minutes; run it in the background while working.                                                                                                                                                                         |
| `status`                                | Fails unless the reservation is confirmed held. Stop working while it fails.                                                                                                                                                            |
| `renew`                                 | Renews once, to reconfirm.                                                                                                                                                                                                              |
| `publish`                               | Reconfirms, then pushes the branch to `origin`.                                                                                                                                                                                         |
| `pause --progress <text> --next <text>` | Publishes, records a checkpoint on the task, then releases.                                                                                                                                                                             |

Exit code 2 means another session holds the work-item or this one lost it. Exit code 3
means Symdeck did not answer, so the reservation is unconfirmed: stop implementing and
publishing until `renew` succeeds. A `pause` that exits 3 is finished by running it
again.

The acquisition is kept in the worktree's Git directory, never in the repository.
`start` prints the newest checkpoint on the task. With no checkpoint, the published
branch is the record of progress.
