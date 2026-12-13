# WI-241 — The task page shows its newest reads

- Status: Done (with WT-34, approved by the owner on 2026-12-13; done on 2026-12-13)
- Work-track: [WT-34](../work-tracks/WT-34-newer-reads-win.md)
- Depends on: none
- Work-spec: [WS-241](../work-specs/WS-241-task-page-newest-reads.md)

## What to build

The shared guard for one-off reads (WT-34 decision 1), used by the task page: its activity
keeps the newest answer and the comment just added, reads only what an event changed, and
"Comments only" says there are none only once it knows. Its sprint options take only the
newest answer, and a Viewer's open task follows a sprint rename.

## Acceptance criteria

- [x] Two activity reads answered in reverse order leave the newer one shown.
- [x] A comment the person added stays shown when a read that began before it answers later.
- [x] After an event, the task page reads the newest activity page only, merged into what is
      shown, with no item twice; a reconnect reads what is shown again, as today.
- [x] "Comments only" shows its empty sentence only when no older page is left to read.
- [x] Two sprint-option reads answered in reverse order leave the newer options.
- [x] A Viewer's open task shows a sprint's new name after it is renamed.

## Notes

- Source: the activity's follow-up ("Activity and health", 2026-12-12 triage), findings N8
  and A10 (audits of 2026-11-28 and 2026-11-30).
- Confirmed on `main` (`b21861f`): the activity section reads again on each own event and on
  reconnect and applies every answer, reading every shown page; the task page's sprint change
  reads the open sprints with no guard, and returns early for a person who does not edit, so a
  Viewer's task keeps its sprint's name.
- Read on `main`: a reconnect already reads the sprint options again with the whole page, so
  N8's reconnect part needs only a test.
