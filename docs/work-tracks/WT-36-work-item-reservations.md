# WT-36 — Work-item reservations

- Status: Done (2026-12-18, WI-247 to WI-249; approved by the owner on 2026-12-15)
- Canonical docs: [0001](../canonical/0001-ai-qa-agents-and-triage.md), [0003](../canonical/0003-task-management.md), [0004](../canonical/0004-api-conventions.md), [0005](../canonical/0005-mcp-server.md)

## Goal

Agent sessions on different PCs and in the cloud can implement different work-items from
the same work-track and recover published progress after a session stops.

## Problem

The work-item docs on main define which items are approved and unblocked. Independent
sessions can read the same state and start the same item before either sees the other's
branch or pull request.

## Solution

Each work-item has one Symdeck task and at most one active reservation. A session obtains
the reservation before implementation. Other sessions see the agent who holds it and can
choose another item. A shared remote branch lets a later session resume published work.

## User stories

1. As an agent, I want to create the task on first use so I can start without manual setup.
2. As an agent, I want only one concurrent session to acquire a work-item so I can move
   on when another session takes it.
3. As a project participant, I want to see the agent who holds the reservation and who
   previously worked on the item.
4. As an agent, I want to renew while working and release after publishing a checkpoint.
5. As an agent, I want to resume on another machine after a release or expiry.
6. As an agent, I want to explicitly take over an open pull request and reuse it.

## Implementation decisions

1. **Eligibility and identity.** Sessions read the work-track and work-items on main.
   An item is eligible when it is Approved and every dependency is Done. A configured
   canonical repository identity and WI number identify one task in the shared Symdeck
   installation. Provision the task in the configured project on first use. Task creation
   and reservation acquisition succeed together or roll back together. The server
   identifies the agent from its authenticated account.
2. **Access and visibility.** The versioned API exposes reservation acquisition, inspection,
   renewal and release. A worker agent needs task write access to change the reservation
   and task read access to inspect it, within its project grants. Validate inputs and
   document the operations through the existing Zod and OpenAPI conventions. Show the
   active agent on the task. Record acquisition, release and takeover in Task history.
3. **Concurrency.** The server grants one active reservation per WI. An acquisition is
   bound to the authenticated account and a distinct session identifier. Retrying an
   acquisition after a lost response returns the existing result for that session while
   it holds the reservation. A different session receives a conflict while the reservation
   is active, even when both use the same agent account. Renewal and release require the
   current acquisition. Expiry is measured by server time, 30 minutes from acquisition
   or the last successful renewal. Clients renew every 5 minutes while working.
4. **Recovery.** Before pausing, a session pushes the WI branch, records the progress and
   next action on the task, then releases the reservation. After release or expiry, the
   next session acquires the reservation and reads the task, remote branch and open PR
   before editing. Unpublished local changes may be lost. If a session loses the
   reservation or cannot confirm it, it pauses implementation and publication until it
   reconciles the state. It reconfirms before pushing or opening a PR. Git operations
   already sent may complete after a connection loss, so a successor rereads the remote
   state before acting.
5. **Pull requests.** Selection checks the Git remote for an existing open PR on the WI
   branch, including when its link has yet to reach Symdeck. If the check is unavailable,
   automatic selection skips that WI. A WI with an open PR requires an explicit takeover.
   The same acquisition rules apply: another session receives a conflict while the current
   reservation is active. The holder keeps its reservation and may renew or release it.
   After release or expiry, the successor acquires a new reservation and reuses the branch
   and PR. The previous acquisition cannot renew or release the successor's reservation.
   The merge to main determines completion.
6. **Workflow.** WI-249 adds the requirement to the implementation instructions and
   updates the project constitution after explicit owner approval for that edit. Agents
   access the same Symdeck API and Git remote from their own environments.

## Testing decisions

- Drive reservation operations through the real API with PostgreSQL and independent
  clients. Exercise simultaneous first use, response loss and retry, scope and project
  refusals, controlled server time, takeover, and stale calls from the same account.
- Check the task UI and Task history through existing user-facing seams.
- Run the workflow in two isolated sessions with common API and Git remotes. Interrupt
  the first session after a push and before a PR link is recorded. Exercise resumption,
  discovery of an open PR, and review takeover without creating a duplicate PR.

## In scope

Task provisioning, reservations, recovery from published progress, cross-machine
coordination and integration with the existing WT and WI workflow.

## Out of scope

Agent hosting and scheduling, recovery of unpublished files, and replacing work-item
docs as the source for approval, dependencies and completion.

## Work-items

| Item                                                            | Depends on |
| --------------------------------------------------------------- | ---------- |
| [WI-247](../work-items/WI-247-reserve-work-item.md)             | None       |
| [WI-248](../work-items/WI-248-resume-work-item.md)              | WI-247     |
| [WI-249](../work-items/WI-249-enforce-work-item-reservation.md) | WI-248     |

## Exit criteria

- [x] Two sessions racing for a work-item produce one task and one active reservation.
- [x] A different session can resume published progress after release or expiry.
- [x] An open PR requires explicit takeover and is reused through merge.
- [x] The work-item acceptance tests and project quality gate pass.
