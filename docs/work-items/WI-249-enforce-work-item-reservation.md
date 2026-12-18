# WI-249 — Require a reservation before implementation

- Status: Done
- Work-track: [WT-36](../work-tracks/WT-36-work-item-reservations.md)
- Depends on: [WI-248](WI-248-resume-work-item.md)
- Work-spec: [WS-249](../work-specs/WS-249-enforce-work-item-reservation.md)

## What to build

Require a reservation before implementation. Keep work-items with an open pull request
out of automatic selection and support explicit handover.

## Acceptance criteria

- [x] The workflow selects Approved work-items on main whose dependencies are Done and
      obtains a reservation before opening the implementation worktree.
- [x] When another session has the reservation, the agent can move to another eligible WI.
- [x] Automatic selection skips a WI with an open PR, including when its link was never
      recorded on the task. It also skips the WI when it cannot check the PR state.
- [x] Explicit takeover returns a conflict while another session holds the active
      reservation. The holder can still renew or release it.
- [x] After release or expiry, explicit takeover acquires a new reservation and continues
      on the existing branch and PR across independent sessions. The previous acquisition
      cannot renew or release the new reservation. Completion follows the merge to main.
- [x] Agent implementation instructions document the reservation and recovery flow. The
      constitution records the rule after owner approval for the edit.
