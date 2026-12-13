# WI-243 — Project settings and live sync apply only newer states

- Status: Done (with WT-34, approved by the owner on 2026-12-13; done on 2026-12-13)
- Work-track: [WT-34](../work-tracks/WT-34-newer-reads-win.md)
- Depends on: none
- Work-spec: [WS-243](../work-specs/WS-243-project-and-live-sync-reads.md)

## What to build

A project's settings forms show a project they read again only through the project frame's
newer-version rule, and a board's or backlog's live-sync core starts no load once its view is
gone.

## Acceptance criteria

- [x] After a settings save, a read of the project that answers with an older version than the
      frame holds leaves the newer project shown.
- [x] A failed placement read after the view is detached starts no load.
- [x] A flush of stale columns after the view is detached starts no load.

## Notes

- Source: the follow-ups of WS-235 ("set only if newer" at the frame) and WS-163 (a load
  started after the view is detached).
- Read on `main` (`b21861f`), not run: the frame keeps the newer version of the project it is
  given (WS-123 section 2); the live-sync core reloads after a failed placement, and the board
  flushes stale columns, without checking that the view is attached. The work-spec confirms
  which settings form path bypasses the frame's rule, with a failing test.
