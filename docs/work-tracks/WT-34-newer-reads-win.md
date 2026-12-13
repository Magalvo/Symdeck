# WT-34 — Newer reads win

- Status: Done (2026-12-13, WI-241 to WI-243; approved by the owner on 2026-12-13)
- Canonical docs: [0002](../canonical/0002-realtime-sync.md), [0003](../canonical/0003-task-management.md)
- Source: the follow-up triage of 2026-12-12 (findings A1, N8 and A10 of the audits of
  2026-11-28 and 2026-11-30, the activity's follow-up, and the follow-ups of WS-163 and
  WS-235), confirmed on `main` (`b21861f`); chosen by the owner as the most urgent of the
  triaged items on 2026-12-13

## Goal

A screen that reads again shows the newest answer: a late answer to an older read never
replaces a newer one, undoes what the person just did, or reopens what they closed.

## Problem

Some screens apply whatever answer arrives last, whatever read it belongs to:

- A task's activity is read again on each event of the task and on each reconnect. With two
  events close together, the older read can arrive last and replace the newer one, and a read
  that began before the person added a comment can remove that comment from the screen.
- Each such event reads again every page of activity already shown, and "Comments only" shows
  its empty sentence before the older pages that hold comments are read.
- An open task's sprint options are read again on a sprint change with no guard against an
  older answer. A Viewer's open task, which reads no sprint options, keeps a sprint's old name
  after it is renamed.
- The completed-sprints panel opens again by itself when a read that began before the person
  closed it answers late, and does not show a sprint completed while it is open.
- A project's settings form, after its own save, reads the project again without comparing
  that answer with what the project frame holds, so a third change during that read can leave
  an older project shown (WS-235's follow-up).
- A board's or backlog's live-sync core, after the view is gone, still starts a new load when
  a placement read fails or stale columns are flushed (WS-163's follow-up).

## Solution

Every read these screens make is numbered, and an answer is applied only if no newer read,
and no write of the person's own, began after it. Reads after an event read only what the
event changed. A closed panel stays closed, and a gone view starts nothing.

## User stories

1. As a Member, I want the comment I just added to stay on the task page, so that I do not
   think it was lost and add it twice.
2. As any person, I want a task's activity to show its newest state after several changes
   close together, so that what I read is what happened.
3. As any person, I want "Comments only" to say there are no comments only once it knows, so
   that I am not told something false while older pages load.
4. As a Member, I want an open task's sprint options to match the project's sprints after
   any change, so that I never pick a sprint that is gone or renamed.
5. As a Viewer, I want an open task to show a sprint's new name after a rename, so that the
   page matches the board.
6. As any person, I want the completed-sprints panel to stay closed when I close it, and to
   show a sprint completed while it is open, so that the panel does what I asked.
7. As a project Admin, I want the settings form to show the project's newest state after I
   save, so that I do not edit over a newer change.

## Implementation decisions

1. **One guard for one-off reads.** A small shared hook numbers each read a screen starts and
   applies an answer only if it belongs to the newest read; a write of the person's own (an
   added comment) counts as newer than any read that began before it. It generalizes the
   generation counter the live-sync core and the task filter already use; those keep theirs.
   WI-241 adds it; WI-242 uses it.
2. **The activity reads only what changed.** After an event, the task page reads the newest
   activity page and merges it into what is shown, rather than every loaded page; a reconnect
   still reads what is shown again. An item already shown is not added twice (WS-080).
3. **"Comments only" waits to know.** Its empty sentence shows only when every page is read,
   or after the shown pages hold no comment and no older page is left; otherwise it offers
   "Load more".
4. **A Viewer's task page follows sprint renames.** On a sprint change, the task page reads
   the task's own sprint again for every person, and the sprint options only for someone who
   edits.
5. **A closed panel ignores late answers.** Closing the completed-sprints panel makes any read
   it started stale; while open, a sprint completion reads it again.
6. **The project frame decides which project is newer.** A settings form shows a project it
   read again through the frame's newer-version rule (WS-123 section 2), not on its own.
7. **A gone view starts nothing.** The live-sync core checks that the view is still attached
   before it reloads after a failed placement or a flush of stale columns.
8. **No schema, API or event change.** Each item changes the interface and its tests only.

## Testing decisions

- **Component tests are the main seam**, with the fake API (held answers released out of
  order) and the fake event source the page tests already use; the live-sync core's unit tests
  for decision 7. They catch the order of answers; they miss real network timing.
- **Each race has a test seen failing on `main` first**: two reads answered in reverse order,
  a read that began before a comment was added, a panel closed before its answer.
- **No new browser journey**: the races need answers held and released in order, which the
  component seam controls and a browser cannot.
- Prior art: WS-120's filter generation tests, WS-123's frame version tests, WS-148's hold
  tests, WS-049 and WS-080's activity tests.

## In scope

- The six behaviours in "Problem", in English and Portuguese where a sentence changes.

## Out of scope

- A health probe that outlives its deadline (operations); a board or backlog that keeps its
  events held after a drag it never ends; other screens' reads not named above; offline
  support.

## Work-items

| Item                                                          | Title                                                  | Depends on |
| ------------------------------------------------------------- | ------------------------------------------------------ | ---------- |
| [WI-241](../work-items/WI-241-task-page-newest-reads.md)      | The task page shows its newest reads                   | None       |
| [WI-242](../work-items/WI-242-completed-sprints-panel.md)     | The completed-sprints panel follows the person         | WI-241     |
| [WI-243](../work-items/WI-243-project-and-live-sync-reads.md) | Project settings and live sync apply only newer states | None       |

## Exit criteria

- [x] Each race named in "Problem" has a test that failed on `main` and passes, and no screen
      named there applies an answer older than what it shows. (WS-243 deviation 1, accepted by
      the owner: the settings-form race did not exist; its two tests passed on `main` and
      were seen failing with the frame's version rule removed.)
