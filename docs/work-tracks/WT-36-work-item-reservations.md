# WT-36 — Work-item reservations

- Status: Draft
- Canonical docs: [0001](../canonical/0001-ai-qa-agents-and-triage.md), [0003](../canonical/0003-task-management.md), [0004](../canonical/0004-api-conventions.md)

## Goal

Agent sessions on different machines can work on the same work-track in parallel and
recover published progress after a session stops. Each work-item has one active reservation.

## Work-items

| Item                                                            | Depends on |
| --------------------------------------------------------------- | ---------- |
| [WI-247](../work-items/WI-247-reserve-work-item.md)             | None       |
| [WI-248](../work-items/WI-248-resume-work-item.md)              | WI-247     |
| [WI-249](../work-items/WI-249-enforce-work-item-reservation.md) | WI-248     |
