# WS-247 — Create and reserve a work-item in Symdeck

- Status: Done
- Work-item: [WI-247](../work-items/WI-247-reserve-work-item.md)
- Work-track: [WT-36](../work-tracks/WT-36-work-item-reservations.md)
- Canonical docs: [0001](../canonical/0001-ai-qa-agents-and-triage.md), [0002](../canonical/0002-realtime-sync.md), [0003](../canonical/0003-task-management.md), [0004](../canonical/0004-api-conventions.md)

## Approach

Implement decisions 1–3 of WT-36 at the versioned API, task detail and Task history
seams. Use the existing task creation rules and record the ordinary task creation
event when the reservation first provisions its task. The workflow client remains
responsible for checking approvals and dependencies on the repository's main branch.
WI-248 covers progress and branch recovery. WI-249 covers automatic selection and PR
handover.

## Data model changes

- Configure a validated mapping from canonical repository IDs to stable Symdeck project
  UUIDs at installation level. Repository IDs are opaque, case-sensitive identifiers
  configured consistently across clients. This item uses configuration, with administration
  performed by the operator. It introduces no repository administration API.
- Add a Drizzle-managed `work_item_reservations` table. Its primary key is the
  configured repository ID and integer WI number. The unique task FK binds the identity
  to one task. The nullable reservation fields store the current agent account FK, the
  client session ID, the acquisition ID and the expiry timestamp. A database check
  requires these fields to be all present or all absent. The link survives release,
  expiry and task soft deletion. The WI remains linked to its task if it is restored.
- Serialize state changes for one repository and WI in PostgreSQL, including first use.
  Acquire the per-WI transaction lock before task creation and sample the database
  clock after obtaining the lock. Use the existing task creation logic inside that
  transaction. Task creation, reservation and the corresponding history writes commit
  together. The uniqueness constraints backstop the identity. Follow the existing
  project/task lock order in the ordinary task operations.
- Acquisition assigns a new server-generated UUID. The client provides a random session
  UUID and reuses it when retrying the same attempt. An active reservation is recognized
  by its agent account, session and acquisition IDs. At or after the expiry timestamp the
  reservation is inactive. Reacquisition uses a fresh acquisition ID, including from the
  same client session. A release clears the active fields and keeps the task link.

## API contract

All operations are under
`/api/v1/projects/{projectId}/work-items/{repositoryId}/{workItemNumber}/reservation`.
Project IDs use the existing project parameter conventions. Resolve the configured
repository within that project and run permission checks before returning WI state.
Write operations require an authenticated worker agent with `tasks:write` and the
applicable project grant. Inspection follows the task read rules, including `tasks:read`
and the project grant for an agent. Existing Zod schemas define the shared task title and
description constraints. WI numbers are positive PostgreSQL integers.

| Method | Input                                                  | Success | Behaviour                                                                                                                                                                                                                            |
| ------ | ------------------------------------------------------ | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| GET    | Path                                                   | 200     | Returns the linked task ID, with the current holder's account ID, display name and expiry when active. The holder is null after release or expiry.                                                                                   |
| POST   | Session UUID, task title and optional task description | 200     | Creates and reserves the task on first use, or acquires its existing reservation. Returns the same acquisition ID and current expiry if the same session retries while it holds the reservation. Existing task fields are preserved. |
| PATCH  | Session UUID and acquisition UUID                      | 200     | Renews the matching active reservation for 30 minutes from server time and returns its updated expiry.                                                                                                                               |
| DELETE | Session UUID and acquisition UUID in the request body  | 204     | Releases the matching active reservation.                                                                                                                                                                                            |

- Reuse the standard 400, 401 and 403 errors for inputs and permissions. Return 404 for
  an unknown repository/project mapping, absent task on inspection, or a soft-deleted
  linked task. An authorized acquisition in an archived project follows the existing
  project write rule.
- Use `409 work_item_reserved` when a different session attempts to acquire an active
  reservation. Use `409 work_item_reservation_lost` when a renewal or release presents an
  expired, released or superseded acquisition. Never return another session's identifiers
  in an inspection or conflict.
- Expose the active holder on the existing task detail response as an additive nullable
  reservation summary (account ID, display name and expiry). Display the holder in the
  task detail, independently of the assignee. Use the expiry to clear the display when its
  time passes and the existing task invalidation path for acquisition, release and takeover.
- Task history records acquisition, renewal, release and takeover with the authenticated
  actor. Expiry is derived from the timestamp and requires no background job. Renewal
  leaves ordinary task fields and their optimistic concurrency version unchanged.

## Files

| Area                                               | Change                                                             |
| -------------------------------------------------- | ------------------------------------------------------------------ |
| Database schema and migrations                     | Add the reservation table, relationships and constraints.          |
| Runtime configuration                              | Validate repository-to-project mapping.                            |
| Task and reservation services                      | Share transaction-aware task creation and apply reservation rules. |
| Versioned routes, shared Zod contracts and OpenAPI | Add operations, problems and task detail summary.                  |
| Task detail and activity UI                        | Display the agent, expiry state and attributed history.            |
| Canonical docs and changelog                       | Record approved data, API and history decisions when shipped.      |

## Seams

- Versioned route integration tests against real PostgreSQL cover permissions, concurrency,
  atomicity and recovery through API responses and the existing task activity endpoint.
  Use controlled server time for expiry without a wall-clock wait.
- Task detail tests cover the rendered agent, independence from assignment and expiry.
  Git recovery and PR selection belong to the subsequent work-items.

## Test plan (written first, in this order)

| #   | Level              | Test                                                                                                                                                                                         | Covers                              |
| --- | ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| 1   | Integration        | Race two sessions for a missing WI. One returns an acquisition and the other a conflict. The project task list shows one new task.                                                           | Atomic provisioning and exclusivity |
| 2   | Integration        | Retry the winning session after losing its first response. The task and acquisition IDs match, expiry is unchanged and acquisition history appears once.                                     | Retry                               |
| 3   | Integration        | Verify expired and released reservations allow reacquisition of the same task. Renew before expiry and verify the deadline advances by 30 minutes from server time.                          | Renewal, release and expiry         |
| 4   | Integration        | Using the same agent account, attempt stale renewal and release after another session acquires the task. Both operations are refused and the successor retains its reservation.              | Session isolation                   |
| 5   | Integration        | Deny credentials without the required scope or project grant. Verify an invalid repository mapping or failed write cannot leave a task or expose reservation state.                          | Authorization and integrity         |
| 6   | Integration and UI | Verify the detail shows the active agent separately from the assignee and that activity attributes acquisition, renewal, release and takeover. Verify the holder disappears when it expires. | Visibility and history              |

## Risks and open questions

- The owner approved the reservation table, installation mapping and four authenticated
  operations in this work-spec on 2026-12-15.
- The API can enforce the reservation and project boundary. It relies on the workflow
  client to verify the current WI documents on main before acquisition, as in WT-36.
- Release and renewal check the acquisition ID. A client that loses a release response
  can inspect the reservation before deciding whether to retry.
- The expiry display uses the browser clock. The database clock governs permission to
  renew, release or take over. Clock skew can affect when the holder disappears from the UI.

## Deviations

## Implementation record

- **Red:** The concurrent API test failed because the reservation operation was absent.
  Lifecycle tests then failed on missing inspection and renewal and on the incomplete
  activity catalogue. The task detail test failed before it displayed the current holder.
- **Review:** The spec review caught a mismatch in acquisition and release responses.
  The API and integration assertions now follow the approved contract. Both review axes
  caught an older detail response restoring a cleared holder. Reservation updates now
  use the newest response and the regression test covers the delayed answer. The holder
  is hidden on live deletion. The WI changelog entry is confined to Unreleased.
- **Existing tests:** The problem catalogue tests cover both new codes. The project-access
  suite classifies the four new scoped services and checks that denied calls leave the
  reservation table unchanged. The event rollback test uses the existing transaction
  argument directly now that task creation accepts it without a cast.

- **Quality gate:** For implementation commit `dab92ab2`, `pnpm check` passed (typecheck,
  lint and format), `pnpm test` passed all 4,695 tests in 326 files, and `pnpm test:e2e`
  passed all 198 tests. `pnpm db:check` passed. The GitHub CI [Quality gate](https://github.com/Magalvo/Symdeck/actions/runs/49538455800/job/152524240912)
  and upgrade rehearsal also passed for that implementation commit. The first local runs identified catalogue
  and compatibility changes captured in the tests above. A shared dependency junction
  blocked the first production build; a frozen-lockfile install in the worktree fixed it.
- **Retrospective:** Start new worktrees with the repository's existing bootstrap when
  planning an end-to-end run. It already installs dependencies within the worktree.

## Follow-ups
