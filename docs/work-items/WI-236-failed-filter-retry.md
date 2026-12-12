# WI-236 — A failed filter shows nothing, with Retry

- Status: Done (with WT-33, approved by the owner on 2026-12-12; done on 2026-12-12)
- Work-track: [WT-33](../work-tracks/WT-33-failures-say-what-happened.md)
- Depends on: none
- Work-spec: [WS-236](../work-specs/WS-236-failed-filter-retry.md)

## What to build

On a board or a backlog, a filter whose read of matching tasks fails shows no cards, a notice
that the filter could not be applied, and Retry. Results appear only for the filter that
produced them.

## Acceptance criteria

- [x] A first filter whose read fails shows no cards, the notice and Retry, on the board and
      on the backlog; Retry reads again and shows the matching tasks.
- [x] A filter changed after a successful one, whose read fails, shows no cards (not the
      previous filter's), the notice and Retry.
- [x] An answer for an older filter is never shown under a newer one.
- [x] A later task event or reconnect reads again as today, and a success clears the notice.
- [x] The notice and Retry are in English and Portuguese.

## Notes

- Source: finding A6 (audit of 2026-11-30, "Give board and backlog filters an error state").
- Confirmed on `main`: the filter hook ignores a failed read and returns the last answer
  without checking that it belongs to the current filter (`src/components/filters/use-task-filter.ts`).
- WT-33 decision 1 (owner, 2026-12-12): empty with Retry, not the old results with a notice.
