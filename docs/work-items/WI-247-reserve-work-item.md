# WI-247 — Create and reserve a work-item in Symdeck

- Status: In progress
- Work-track: [WT-36](../work-tracks/WT-36-work-item-reservations.md)
- Depends on: none
- Work-spec: [WS-247](../work-specs/WS-247-reserve-work-item.md)

## What to build

Create the task on first use and let one agent session reserve it. Show the agent on the
task and support renewal, release and expiry.

## Acceptance criteria

- [ ] Concurrent acquisitions for the same repository and WI provision one task and
      grant one active reservation. A competing session gets a conflict.
- [ ] The winning session can recover the same reservation after losing the response.
- [ ] The server permits renewal by the holder and makes the WI available after release
      or 30 minutes without successful renewal.
- [ ] A previous acquisition cannot renew or release a successor's reservation, even
      when both sessions authenticate as the same agent.
- [ ] The API refuses credentials without the required permission or project access.
- [ ] The task displays the active agent and attributes acquisition, release and takeover
      in Task history.
