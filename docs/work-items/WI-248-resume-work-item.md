# WI-248 — Resume a work-item in another session

- Status: Done
- Work-track: [WT-36](../work-tracks/WT-36-work-item-reservations.md)
- Depends on: [WI-247](WI-247-reserve-work-item.md)
- Work-spec: [WS-248](../work-specs/WS-248-resume-work-item.md)

## What to build

Publish progress on the existing remote branch and let a new session recover it after
release or expiry.

## Acceptance criteria

- [x] A session renews every 5 minutes while working. If it loses or cannot confirm the
      reservation, it pauses implementation and publication until it reconciles the state.
- [x] In a planned pause, a session publishes its branch and records progress and the
      next action on the task before releasing the reservation.
- [x] A standalone session using the same API and Git remote can acquire the reservation
      after release or expiry and resume the published branch without creating another.
- [x] A resumed session recovers the published branch even when an interruption prevented
      the previous session from saving its progress note.
