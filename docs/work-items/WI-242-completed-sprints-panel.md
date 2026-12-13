# WI-242 — The completed-sprints panel follows the person

- Status: Done (with WT-34, approved by the owner on 2026-12-13; done on 2026-12-13)
- Work-track: [WT-34](../work-tracks/WT-34-newer-reads-win.md)
- Depends on: WI-241 (the shared guard for one-off reads)
- Work-spec: [WS-242](../work-specs/WS-242-completed-sprints-panel.md)

## What to build

The completed-sprints panel stays closed when the person closes it, whatever answers arrive
later, and while it is open shows a sprint completed meanwhile.

## Acceptance criteria

- [x] Closing the panel before its read answers leaves it closed when the answer arrives.
- [x] Two reads answered in reverse order leave the newer list shown.
- [x] While the panel is open, a sprint completed by anyone appears in it without reopening.
- [x] A closed panel reads nothing on a sprint completion.

## Notes

- Source: finding A1 (audits of 2026-11-28 and 2026-11-30).
- Confirmed on `main` (`b21861f`): the panel sets itself ready when its read answers, whatever
  its state then, and listens to no event.
