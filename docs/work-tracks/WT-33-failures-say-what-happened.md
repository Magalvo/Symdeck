# WT-33 — Failures say what happened

- Status: Done (2026-12-13, WI-236 to WI-239; approved by the owner on 2026-12-12)
- Canonical docs: [0002](../canonical/0002-realtime-sync.md), [0003](../canonical/0003-task-management.md), [0004](../canonical/0004-api-conventions.md), [0010](../canonical/0010-interface-language.md)
- Source: the follow-up triage of 2026-12-12 (findings A6, N4, N5, N7 and N9 of the audits
  of 2026-11-28 and 2026-11-30, and WI-204's follow-up), confirmed on `main` (`c941a6b`)

## Goal

When a read or a write fails, every screen says so and offers a way forward, and never shows
data that does not belong to what the person asked for.

## Problem

Some failures are silent or misleading today:

- A board or backlog filter whose read fails keeps the previous results under the new filter,
  or stays loading, with no notice and no Retry.
- A board whose sprints cannot be read shows its columns and "Add task" beside the error,
  although a project with sprints shows no columns without an active sprint.
- The new-sprint dialog proposes "Sprint 1" when the project's sprints cannot be read, with no
  notice, and a name typed before the defaults arrive leaves the dates empty.
- A keyboard drag interrupted by a failed read or a sprint completion keeps the board's live
  events held until the person presses Escape.
- Seven screens show one fixed sentence for any failure, so a refusal such as "forbidden" or
  "rate limited" reads like a generic error.

## Solution

Each of those screens names the failure and offers Retry (or the action that fixes it), shows
only data that matches the request, and leaves nothing held after an interrupted gesture.

## User stories

1. As a Member, I want a filter whose read failed to show an empty list with a notice and
   Retry, so that I never act on tasks that do not match my filter.
2. As a Member, I want results shown only for the filter I chose, so that a late answer to an
   older filter never appears under a newer one.
3. As a Member, I want a board whose sprints cannot be read to show the error and Retry
   without columns, so that I do not add tasks outside the sprint model.
4. As a Manager, I want the new-sprint dialog to tell me when it could not read the project's
   sprints, and offer Retry, so that I do not create a misnamed or undated sprint.
5. As a Manager, I want typing a name before the defaults arrive to keep the default dates,
   so that the dialog is not half-filled.
6. As a Member using the keyboard, I want an interrupted drag to release what it held, so that
   the board keeps updating live without pressing Escape.
7. As any person, I want each failure to be named in my interface language (for example "you
   do not have permission" or "too many attempts, wait N seconds"), so that I know what to do.

## Implementation decisions

1. **A failed filter read empties the list and offers Retry** (owner, 2026-12-12). The board
   and the backlog show no cards under a filter whose read failed: a notice that the filter
   could not be applied and a Retry button. Results are shown only for the filter that
   produced them; an answer for another filter is never applied. A later event or reconnect
   reads again, as today.
2. **A failed sprints read shows no columns.** On a board of a project with sprints, a failed
   read of its sprints shows the existing error and Retry, and no columns, filter bar or "Add
   task", as with no active sprint (WS-144 question 1). The backlog keeps its own behaviour.
3. **The new-sprint dialog says when its defaults failed.** A failed read of the project's
   sprints shows a notice with Retry in the dialog and proposes no name or dates; the person
   may still type them. When the defaults arrive after a name was typed, the name stays and
   the empty dates are filled.
4. **An interrupted keyboard drag releases its hold.** When a keyboard drag ends without a
   drop (a failed read, a sprint completion, the board going away), the board and the backlog
   release the events they held and apply them, as a drop does.
5. **The seven screens use the shared problem sentences.** The accept-invitation form, the
   invite dialog, the profile, the agent detail, the task list, the project frame and the
   sign-in form show a failure through the shared problem-to-sentence mapping (WI-204), with
   their own sentence as the fallback. Codes that have a sentence today keep it; sign-in keeps
   not revealing whether an email exists.
6. **No schema, API or event change.** Each item changes the interface and its tests only,
   and adds catalog sentences in English and Portuguese (doc 0010).

## Testing decisions

- **Component tests are the main seam**, with the fake API and fake event source the page
  tests already use: a held or failed request, then the screen's text and buttons. They catch
  the order of answers and failures; they miss real network timing.
- **One browser journey for the filter** (item A): a filter whose read fails (the request
  intercepted) shows the notice and Retry, and Retry shows the matching tasks.
- **Each test is seen failing on `main` first** for the behaviour it changes.
- Prior art: WI-204's tests for `problemSentence`, WS-120's filter tests, WS-144's no-sprint
  board tests, WS-148's hold tests.

## In scope

- The four behaviours above, in English and Portuguese.

## Out of scope

- The list view's own failure handling beyond item D's sentences; other screens' failures
  not named above; retries without the person asking; offline support.

## Work-items

| Item                                                           | Title                                          | Depends on |
| -------------------------------------------------------------- | ---------------------------------------------- | ---------- |
| [WI-236](../work-items/WI-236-failed-filter-retry.md)          | A failed filter shows nothing, with Retry      | None       |
| [WI-237](../work-items/WI-237-failed-sprints-read.md)          | A failed sprints read says so and adds nothing | None       |
| [WI-238](../work-items/WI-238-interrupted-keyboard-drag.md)    | An interrupted keyboard drag releases its hold | None       |
| [WI-239](../work-items/WI-239-problem-sentences-everywhere.md) | Seven more screens say the problem in words    | None       |

## Exit criteria

- [x] Each failure named in "Problem" shows a notice and a way forward, and no screen shows
      data for a request other than the one the person made.
