# WS-250 — One set of page rules

- Status: Done (approved within WT-16)
- Work-item: [WI-250](../work-items/WI-250-page-rules.md)
- Canonical docs: [0003 task management](../canonical/0003-task-management.md),
  [0010 interface language](../canonical/0010-interface-language.md)

## Approach

Interface only: no new data, endpoint or permission. Four small shared components hold the
rules, and `CODING_STANDARDS.md` gets a "Pages" section, so the next page follows them.

### 1. Widths (`page.tsx`)

`<Page kind="list" | "detail" | "form">` is the one place a page's width is written:

| Kind   | Width                | Pages                                                                                              |
| ------ | -------------------- | -------------------------------------------------------------------------------------------------- |
| list   | `max-w-6xl` (72 rem) | home, tasks, projects, access recovery, teams, people, agents; a project's list, backlog and epics |
| detail | `max-w-5xl` (64 rem) | a team, an agent, a task on its own page (the width its dialog already has)                        |
| form   | `max-w-3xl` (48 rem) | project settings, profile                                                                          |

The list width is the widest because the task list has the most columns. The board is a work
surface, not one of the three kinds, and keeps the whole width. The backlog's sections drop
their own `max-w-3xl` and fill the page.

### 2. Empty states (`empty-state.tsx`)

`<EmptyState icon action?>sentence</EmptyState>`, with the Agents page's dashed box. Used
where a list or a page section has nothing: agents, an agent's tokens, teams, a team's
members, projects, access recovery, epics, tasks, the home sections, and the labels and
deleted tasks of the settings.

- The action is the one that fills the list, for someone who may do it. It is then not in
  the header too, as on the Agents page: teams, projects, epics. A filtered task list offers
  "Clear filters".
- Closed epics and archived projects have no such action (creating one does not fill that
  list), so the header keeps its button.
- Tokens, members and labels keep their button in the heading right above. Moving it would
  unmount its dialog when the first item arrives, and the token dialog still shows the
  secret then.
- Epics change live, so the new epic dialog stays mounted by the page, and only the button
  that opens it moves.
- One-line messages inside a drop area, a card section or a dialog (board columns, backlog
  sections, comments, search results) stay lines: they are not an empty page or section.

### 3. Destructive actions (`danger-zone.tsx`, the task's menu)

`<DangerZone description>button</DangerZone>` is the last section of the page: a team's
"Delete team", an agent's "Disable agent" (or "Re-enable agent", in the same place, so the
focus stays), a project's "Archive project" (or "Unarchive project"). The settings' details
section keeps the archive logic and takes the other sections as children, so the zone comes
after them and nothing about saving or live updates changes.

A task's foot is its activity, which grows, and the task is also a dialog, so "Delete task"
goes in a menu in the header ("Actions for OPA-1", the board card's name for its menu).

Buttons in the rows of a table (a column, a label, a token) act on one row, not on the page,
and are unchanged; people and sprints already use a menu.

### 4. The task page's selects (`field-select.tsx`)

`<FieldSelect>` wraps `ui/select.tsx` and takes `value: string | null`: Radix refuses an
item with an empty value, so "No team", "Backlog" and the like need a stand-in, which stays
inside this component. Selects outside the task page stay as they are (the track names only
the task page's).

## Files

| Path                                                                    | Change |
| ----------------------------------------------------------------------- | ------ |
| `src/components/{page,empty-state,danger-zone,field-select}.tsx`        | create |
| `src/components/select-testing.ts` (test helper), `tests/e2e/select.ts` | create |
| `src/lib/i18n/messages/page.ts`, `index.ts`, `projects.ts`              | modify |
| `src/components/task/{task-detail,details-section,links-section}.tsx`   | modify |
| `src/components/{agents,teams,projects,epics,home,people,profile}/`     | modify |
| `src/components/{task-list,backlog,sprints}/`                           | modify |
| `src/app/(app)/projects/[projectKey]/tasks/[taskKey]/page.tsx`          | modify |
| their tests, `tests/e2e/`, `CODING_STANDARDS.md`, `CHANGELOG.md`        | modify |

## Data model changes

None.

## API contract

None.

## Seams

- **The rendered page** (Testing Library, roles and names, the API faked): where an action
  is, what an empty list offers, what a select sends. Misses real layout and contrast.
- **The running app** (Playwright): widths as measured, the selects in a real browser, axe.
  Misses nothing named above, but is slow, so it checks one page per rule beyond widths.

## Test plan (written first, in this order)

| #   | Level | Test                                                                                                                             | Covers criterion |
| --- | ----- | -------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 1   | ui    | `task-detail.test.tsx`: the existing select tests, choosing from the shadcn/ui `Select`                                          | 6                |
| 2   | ui    | Same file: "Delete task" is only in the header's menu; Escape on the question gives the focus back to the menu                   | 4, 5             |
| 3   | ui    | `team-page`, `agents`, `project-settings` tests: the action is in the "Danger zone" region, after every other section            | 3, 5, 7          |
| 4   | ui    | `teams-page`, `projects-page`, `epics-page` tests: an empty list has its action once, and none for someone who may not           | 2                |
| 5   | ui    | `epics-page.test.tsx`: a live change that fills the list keeps the open new epic dialog; creating the first gives the focus back | 2                |
| 6   | e2e   | `page-rules.spec.ts`: at 1600 px, the pages of each kind have one width, and the board is wider                                  | 1                |
| 7   | e2e   | `accessibility.spec.ts`: an empty list, a danger zone, the task's open menu and an open select                                   | 8                |

**Existing tests that change** (the track foresaw it): those that choose an option in, or
read the value of, a task page select, and those that press "Delete task" as a button.

## Risks and open questions

None for the owner: the track decided the four rules, and the widths, the menu for a task
and the zone for the others are the choices it left to this spec.

- A `Select` opens a list of its own, so a phone no longer shows its system picker on the
  task page, as on the People page already.

## Deviations

1. The filter bar's own "Clear filters" is hidden while the task list is empty, since the empty
   state offers it: criterion 2 asks for the action once. The board and the backlog keep it.
2. The active sprint's box no longer limits its own width; the board, the only page that needs
   the limit, passes it.
3. A restricted project with nobody added keeps its one line: it sits under its picker, like
   the pickers and card sections of section 2.

## Implementation record

- **Red**: commit `5b80ec9b`, 49 of 405 tests failing in the eight files changed: the missing
  region, menu and components, and the selects' options read before opening them.
- **Green**: `49079448`. The end-to-end tests are in `b39dcce6`.
- **Test cost**: Radix renders a closed select's options, so typing in the task page's title is
  about twice as slow in jsdom (about 1 s to 2 s for the longest test, with a 5 s limit).

### Quality gate

- `pnpm check`: typecheck and formatting green; lint found one import order, fixed.
- `pnpm test`: 4744 of 4751 passed. Four failures were real: the task page's integration test
  read the props now inside `<Page>`, and follows. The other three were time limits under the
  machine's load. All seven passed when run again on their own.
- `pnpm test:e2e`: with four workers 189 of 200 passed. One failure was the unit of the new
  width test (the app's rem is 14 px) and one the primary button's contrast (see Follow-ups); the rest were
  time limits. With two workers all 200 passed.

### Review (`/code-review` against `main`)

Fixed, in the commit after the review:

- Cancelling "Delete team", "Disable agent" or "Revoke" lost the focus (criterion 5), as it did
  before this work-item: each dialog now gives it back to the button that opened it, with tests.
- "Clear filters" was twice on a filtered, empty task list (deviation 1).
- The width of the sprint's box (deviation 2), the name of the test helper, access recovery and
  the board's width in `page-rules.spec.ts`, and the zone's position in the agent test.
- "Pages" in `CODING_STANDARDS.md` promised more than the code does: narrowed.

Answered, not changed:

- `DetailsSection` renders the other sections: chosen in section 3, so the archive logic and
  its focus stay in one component.
- "In the header or with the sentence" is worked out in three pages: the conditions differ
  (archived projects, closed epics, a live list), so a shared helper would only pass them on.
- The draft keeps `""` for no team and no epic: how the form compares and sends is unchanged.

## Follow-ups

- Native selects remain outside the task page: new task, epics' "Show", a column's category,
  project visibility, import, triage, team grants, access recovery, completing a sprint.
- The primary button under the pointer fails the contrast of WCAG AA in light mode (white on
  `bg-primary/80`), on every page that has one. It predates this work-item; axe saw it on the
  empty epics page, which is now checked at rest.
- From `/retro`: a controlled `AlertDialog` or `Dialog` with no trigger loses the focus unless it
  handles `onCloseAutoFocus`. The review found it, twice; a lint rule or the `ui/` wrapper could.
- From `/retro`: `task-detail.test.tsx`, "shows a timed work-item reservation", expects a
  reservation of one second to outlive the first render, so it fails on a busy machine.
