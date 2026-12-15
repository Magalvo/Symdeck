# WI-249 — Require a reservation before implementation

- Status: Approved (with WT-36)
- Work-track: [WT-36](../work-tracks/WT-36-work-item-reservations.md)
- Depends on: [WI-248](WI-248-resume-work-item.md)
- Work-spec: WS-249 (during implementation)

## What to build

Require a reservation before implementation. Keep work-items with an open pull request
out of automatic selection and support explicit handover.

## Acceptance criteria

- [ ] The workflow selects Approved work-items on main whose dependencies are Done and
      obtains a reservation before opening the implementation worktree.
- [ ] When another session has the reservation, the agent can move to another eligible WI.
- [ ] Automatic selection skips a WI with an open PR, including when its link was never
      recorded on the task. It also skips the WI when it cannot check the PR state.
- [ ] An explicit takeover acquires the reservation and continues on the existing branch
      and PR across independent sessions. Completion follows the merge to main.
- [ ] Agent implementation instructions document the reservation and recovery flow. The
      constitution records the rule after owner approval for the edit.
