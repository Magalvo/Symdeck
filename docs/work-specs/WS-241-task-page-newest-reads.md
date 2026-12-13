# WS-241 — The task page shows its newest reads

- Status: Done (approved within WT-34 on 2026-12-13; done on 2026-12-13)
- Work-item: [WI-241](../work-items/WI-241-task-page-newest-reads.md)
- Canonical docs: [0002](../canonical/0002-realtime-sync.md),
  [0003](../canonical/0003-task-management.md)

## Approach

### 1. The guard: `useNewestRead` (WT-34 decision 1)

A hook in `src/hooks/use-newest-read.ts`, with two functions and nothing else:

```ts
const reads = useNewestRead();
const isNewest = reads.start(); // before the read: numbers it
const answer = await read();
if (!isNewest()) return; // a newer read, or a write of one's own, began since
apply(answer);

reads.invalidate(); // a write of one's own (or a closed panel): every read begun is stale
```

`start()` returns a check bound to that read, so a read of several steps (several pages)
checks once at the end, and a failure is checked the same way before it is shown. The counter
is a ref, so the check reads the current number after an `await`, not a render's. It
generalizes the generation counters of the live-sync core and the task filter, which keep
theirs (decision 1). WI-242 uses `invalidate()` when the completed-sprints panel closes.

### 2. The activity reads only what changed (decisions 1 and 2)

`ActivitySection` keeps, in a ref, the cursor that read the last page shown (`undefined` for
the first page): the activity is oldest first and its cursor is a position (WS-117), so a read
from that cursor answers the last page and anything newer.

- **After an event** of the task (the five types of WS-119, when every page is shown, as
  today), it reads that one page and merges it into what is shown (`mergePage`, WS-080: each
  id once, the server's order wins) and takes its cursor: more than a page of new activity
  comes with "Load more", as before.
- **After a reconnect** it reads what is shown again from the start, as today, and replaces it.
- **"Load more"** records the cursor it read with as the last page's.
- Both reads go through one guard: only the newest answer is applied.
- **Adding a comment** is a write of one's own: once the API answers, the guard is invalidated
  and the comment appended. A read that was running is dropped, since it began before the
  comment existed, and so is started again (the same kind: the newest page, or what is shown),
  so the change it was reading is not lost.

`usePagedList` gains one function, `merge(page)`: merges a page into what is shown, each id
once, and takes its cursor (what `loadMore` does with its answer, for a page the screen read
itself). A page of the old list still loading is dropped, as `show` does.

### 3. "Comments only" waits to know (decision 3)

The empty sentence ("No comments yet." / "No activity yet.") shows only when nothing is visible
and every page is read (`nextCursor === null`). Otherwise only "Load more" shows.

### 4. The sprint on the task page (decision 4)

On `sprint.changed`, the task page:

- reads the task again for every person (unless the task is deleted), through its own guard,
  and takes only its `sprint` (a rename changes no version: like the labels' rename, WS-108),
  unless the task shown meanwhile has a higher version, which holds its own sprint;
- reads the open sprints again only for someone who edits in a sprint project, through a second
  guard, so only the newest answer becomes the options.

A reconnect already reads the whole page again; this item changes nothing there.

## Files

| Path                                       | Change |
| ------------------------------------------ | ------ |
| `src/hooks/use-newest-read.ts`             | create |
| `src/hooks/use-newest-read.test.tsx`       | create |
| `src/hooks/use-paged-list.ts`              | modify |
| `src/hooks/use-paged-list.test.tsx`        | modify |
| `src/components/task/activity-section.tsx` | modify |
| `src/components/task/task-detail.tsx`      | modify |
| `src/components/task/task-detail.test.tsx` | modify |
| `CHANGELOG.md`                             | modify |

## Data model changes

None.

## API contract

None (decision 8).

## Seams

- **`useNewestRead`** through `renderHook`: catches the numbering and the invalidation; misses
  how a screen uses it.
- **`usePagedList.merge`** through `renderHook`: catches the merge and the cursor.
- **`TaskDetail`** with the fake API (`hold` releasing answers out of order) and the fake event
  source (WT-34 testing decisions): catches the order in which answers are applied and which
  reads are made; misses real network timing.

## Test plan (written first, in this order)

| #   | Level | Test                                                                                                                                 | Covers criterion |
| --- | ----- | ------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| 1   | unit  | `useNewestRead`: a read's check is true until a newer read starts or the guard is invalidated                                        | 1, 5             |
| 2   | unit  | `usePagedList.merge`: merges each id once in the page's order, takes its cursor, drops an old list's loading page                    | 3                |
| 3   | comp. | Two activity reads after two events, answered in reverse order: the newer one stays shown                                            | 1                |
| 4   | comp. | A read begun before one's own comment answers later: the comment stays, and the change the read was for is shown                     | 2                |
| 5   | comp. | With two pages shown, an event reads only the last page (by its cursor), merged with no item twice; a reconnect reads from the start | 3                |
| 6   | comp. | "Comments only" with no comment shown and a page left offers "Load more" and no empty sentence; after the last page, the sentence    | 4                |
| 7   | comp. | Two sprint-option reads answered in reverse order leave the newer options                                                            | 5                |
| 8   | comp. | A Viewer's open task shows a sprint's new name after `sprint.changed`, and reads no sprint list                                      | 6                |

| 9 | comp. | A sprint read begun before a newer task was shown answers later: the newer task's sprint stays | 6 |

Tests 3 to 9 are seen failing on `main` first (test 9 on the first fix, which lacked the
version check).

## Risks and open questions

- A burst of events starts one read each; only the last is applied. The reads are one page each
  now, so the cost is smaller than today's every-page reads.
- Restarting a dropped read after a comment costs one read; without it, a change heard just
  before the comment would wait for the next event.

## Deviations

- Section 4 gained the version check on the task's sprint read, from the review (below): it
  narrows what the read writes, and changes no behaviour the item or track describe.

## Review (`/code-review` against `main`)

Fixed:

- **A sprint read could overwrite a newer task's sprint** (spec axis): a `task.updated` read
  answered first, then the older sprint read wrote its `sprint`. Fixed with the version check
  (section 4), test 9 first.
- **`lastPage` named a page, not a cursor** (standards, judgement): renamed `lastPageCursor`.

Answered, not changed:

- **"Load more" records its cursor before the paged list decides to keep its page** (both
  axes): after a reconnect answered first, a dropped page's cursor can be recorded. It is
  harmless: the activity is append-only (comments cannot be edited or deleted), the reconnect
  read at least as far, so the cursor is at or before the end of what is shown, and a read
  from it merges each id once in the server's order. No outcome differs, so no test can see
  it; tracking it would add a second counter beside the guard.
- **An event during a reconnect drops the reconnect's read** (spec): the event's read starts
  from a cursor at or before what is shown and merges everything after it, so what the
  reconnect would have brought, appended since, still arrives (or comes with "Load more").
- **The two activity reads, and the two sprint reads, repeat one guard shape** (standards,
  judgement): each differs in what it reads and applies; a helper around three lines would
  hide the check the guard's interface is meant to keep visible to WI-242.
- **`running` is a tag, not the restart function** (standards, judgement): the tag says which
  kind of read was dropped; a closure would capture a render's `items`, which the tag avoids.
- **`items.length + 1` from the submitting render** (standards, minor): the `+ 1` is the
  comment just added; a reconnect reading a few items more or fewer only moves "Load more".
- **Approval and CHANGELOG** (both): the branch takes in `main` with the approvals (PR #296);
  the CHANGELOG line is in the pull request.

## Implementation record

- **Reproduced first:** tests 3 to 8 failed on `main` (`b21861f` content, commit `864fc828`):
  the older activity answer shown, the comment removed, page 1 read again after an event, "No
  comments yet." with a page left, the older sprint options, the Viewer's old sprint name.
- **Red:** `864fc828`, 8 failing (tests 1 to 8; tests 1 and 2 as missing functions). Test 9
  failed on `6969018c` before the version check of `cb6edb6f`.
- **Existing tests changed:** none.
- **Quality gate:**
  - `6969018c`: `pnpm check` passed. `pnpm test` had 5 failures in `people-page`,
    `sprint-start-complete` and `sprint-families`, files this item does not touch, while
    another worktree's gate ran against the same PostgreSQL; the three files pass alone.
  - `cb6edb6f` on `main` (`21b0314`): `pnpm check` passed. `pnpm test` 4602 of 4603, and
    `scripts/agent-skills.test.ts` test 3 timed out at 5 s (file reads), and passes alone.
    `pnpm test:e2e` 195 of 196: the WS-092 settings journey failed on `read ECONNRESET` from the test server, and its file passes alone (3 of 3).

## Follow-ups

From `/retro` (read, not run):

- **Two gates share one database.** Two worktrees running `pnpm test` at once against the local
  PostgreSQL fail each other's integration tests (5 here), and each session has to tell them
  apart by hand. A lock taken by the gate scripts (or a database per worktree from
  `bootstrap`) would make it a check, not a memory.
- **`hold` in `src/components/fake-api.ts` is keyed by URL.** Two held reads of the same URL work
  only if the second `hold` is set before its request and the first is released after it; the
  first release deletes the key the second set. A queue of holds per key, or a sentence in
  its comment, would save the next race test that reasoning.
- **The activity's cursor is a position.** That a read from a page's cursor brings that page
  and everything newer is found only in the service's SQL; a sentence on `listActivity` in
  `src/components/task/api.ts` would point at it.
