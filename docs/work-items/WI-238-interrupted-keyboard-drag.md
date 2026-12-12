# WI-238 — An interrupted keyboard drag releases its hold

- Status: Done (approved with WT-33 on 2026-12-12; done on 2026-12-12)
- Work-track: [WT-33](../work-tracks/WT-33-failures-say-what-happened.md)
- Depends on: none
- Work-spec: [WS-238](../work-specs/WS-238-interrupted-keyboard-drag.md)

## What to build

A keyboard drag on the board or the backlog that ends without a drop, because a read failed,
a sprint was completed or the board went away, releases the live events it held and applies
them, so the screen keeps updating without the person pressing Escape.

## Acceptance criteria

- [x] A keyboard drag interrupted by a failed read releases the hold; an event that arrived
      during it is applied.
- [x] The same after a sprint completion that ends the drag, and after the drag's board or
      backlog unmounts (WS-148 "Follow-ups": `useBoard` and `useBacklog` keep their hold).
- [x] A drag that ends with a drop or Escape behaves as today.

## Notes

- Source: finding N4 (audit of 2026-11-28) and WS-148's follow-up "A board or backlog may keep
  its events held after a drag it never ends".
- The implementer reproduces each interruption in a component test before changing code; if
  one does not reproduce on `main`, it is recorded in WS-238 and left out.
