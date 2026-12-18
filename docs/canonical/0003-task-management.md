# 0003 — Task management: roles, tickets, boards and planning

- Status: **Approved** (2026-11-12)
- Date: 2026-11-12
- Amends: [0001](0001-ai-qa-agents-and-triage.md) (human roles, task links, see section 12)
- Amended by: [WT-06](../work-tracks/WT-06-bug-reports-and-triage.md) decision 9 (section 7: the `task_links` table and its first type; applied 2026-11-20 by WI-094);
  [WT-08](../work-tracks/WT-08-search-filters-list-timeline.md) proposals P2 and P3 (sections 8 and 4: search, the list view, the epic filter; applied 2026-11-26 by WI-131);
  [WT-09](../work-tracks/WT-09-subtasks-and-links.md) proposals P1 to P3 (sections 7 and 3: a sub-task's epic and deleting a parent, who links and how links are stored, the link permission; applied 2026-11-27 by WI-138);
  [WT-10](../work-tracks/WT-10-sprints-and-story-points.md) proposals P1 and P2 (story points and sprint placement; WI-150)

## 1. Context

Symdeck is first of all a project management tool for people. Project managers, product
owners and engineers create, plan, assign and work tickets as they would in Jira; AI
agents are one more source of tickets on the same boards. This doc defines the human side.

Decisions taken with the owner:

| Topic         | Decision                                                                 |
| ------------- | ------------------------------------------------------------------------ |
| Human roles   | Admin, Manager (the PM/PO role), Member, Viewer                          |
| Member rights | Full ticket work; only structural configuration is reserved for Managers |
| Ticket types  | Fixed set: Task, Bug, Story. Epic is the grouping level above them       |
| Planning      | Priority, due date, labels, backlog, sprints                             |
| Sprints       | Optional per project; one board implementation either way                |
| Estimates     | Optional story points with sprint and epic totals; no charts             |
| Ticket extras | Sub-tasks, task links, search and filters, activity history              |
| Delivery      | All in v1, built in phases, with agent triage right after the board core |

## 2. Domain model

```
Organization (one per install)
 ├─ Teams ── members (accounts)
 └─ Projects (key, e.g. "OPA")
     ├─ Columns (ordered, per project)
     ├─ Labels
     ├─ Sprints (only if the project has sprints enabled)
     ├─ Epics
     └─ Tasks (type: task | bug | story), key "OPA-123"
         ├─ Sub-tasks (one level)
         ├─ Links to other tasks
         ├─ Comments
         └─ Activity history
```

Every task has a human-readable key: the project key plus a per-project sequence number.
Keys never change and are never reused.

## 3. Roles and permissions

Each human account has one organization-wide role. The role determines the operations the
account may perform in projects it can access.

A new project can be organization-visible or restricted. Existing projects are
organization-visible. A restricted project requires an explicit grant for content access,
including for Admins and agents. Managers and Admins with access can manage direct and team grants.
Restricted creation grants access to the creator and the selected accounts in the creation
transaction. A whole team can be granted access after creation. Its current members gain
access through that team, with their own role permissions. Joining or leaving the team
changes that source of access. Direct grants and grants through other teams still apply.
Deleting a team removes its project grants. Human holders of `teams:manage` can change its
membership. The Audit log attributes grants, revocations and membership changes to their
author. Assigning a ticket leaves project access unchanged.

A human Admin can find a restricted project for recovery when no active human Manager
who can sign in has access. Recovery discovery shows the project ID, key and name. The
Admin restores management by granting direct access to an active Manager who can sign in.
The Audit log attributes the recovery and its grant to the acting Admin. The Admin's
content access still requires a separate explicit grant.

Project discovery, search, direct operations and Live sync apply the same access rule.
Related tickets in another project appear only if the caller can reach that project.
The API treats a restricted project without a grant as missing.

| Capability                                                         | Viewer | Member | Manager | Admin |
| ------------------------------------------------------------------ | :----: | :----: | :-----: | :---: |
| Read projects, boards, tasks, comments, history                    |   ✓    |   ✓    |    ✓    |   ✓   |
| Create, edit, move and delete tasks and sub-tasks; link tasks      |        |   ✓    |    ✓    |   ✓   |
| Assign tasks to any team or person; set priority, due date, points |        |   ✓    |    ✓    |   ✓   |
| Comment; apply labels; create new labels                           |        |   ✓    |    ✓    |   ✓   |
| Put tasks into, or take them out of, a sprint or the backlog       |        |   ✓    |    ✓    |   ✓   |
| Create, edit, archive projects; configure columns                  |        |        |    ✓    |   ✓   |
| Create, edit, close epics                                          |        |        |    ✓    |   ✓   |
| Create, start, complete sprints; enable sprints on a project       |        |        |    ✓    |   ✓   |
| Rename and delete labels                                           |        |        |    ✓    |   ✓   |
| Manage teams and team membership; edit triage routing rules        |        |        |    ✓    |   ✓   |
| Invite, deactivate and change the role of human accounts           |        |        |         |   ✓   |
| Create and manage agent accounts and API tokens                    |        |        |         |   ✓   |
| Organization settings                                              |        |        |         |   ✓   |

Internally each row is a permission (the catalogue is `src/lib/schemas/permissions.ts`;
some rows are split in two, e.g. delete own and any task, labels write and manage)
checked by the service layer, the same mechanism as
agent scopes in doc 0001. A human role is a fixed bundle of permissions. Agents are not
affected by this table: they keep their own scopes.

Deleting a task is a soft delete (it disappears from views and can be restored by a
Manager). Members may delete only tasks they reported; Managers may delete any.

## 4. Tickets

| Field        | Notes                                                           |
| ------------ | --------------------------------------------------------------- |
| Key          | `OPA-123`, assigned on creation                                 |
| Type         | `task`, `bug` or `story`. Agent-filed tickets are always `bug`  |
| Title        | Required                                                        |
| Description  | Markdown, rendered safely (no raw HTML)                         |
| Status       | The column the task is in, or "in backlog" when it has none     |
| Priority     | `none`, `low`, `medium`, `high`, `urgent`. Default `none`       |
| Severity     | Bugs only: `low` to `critical`. Set by the reporter (see below) |
| Due date     | Optional date, no time of day                                   |
| Story points | Optional, 0 to 999.5 in steps of 0.5                            |
| Labels       | Zero or more, per project, each with a name and colour          |
| Assignee     | A team, a person, or both                                       |
| Reporter     | The human or agent account that created it                      |
| Epic         | Optional, same project                                          |
| Parent       | Set on sub-tasks only                                           |
| Sprint       | Optional, only in projects with sprints enabled                 |

**Severity is not priority.** Severity is the reporter's assessment of impact and is what
an AI agent sends with a bug report. Priority is the team's decision about ordering.
Priority is set by people and by agents holding `tasks:write`; the triage pipeline never
sets it. An agent-filed bug arrives with a severity and priority `none`.

**Story points.** Totals include sub-tasks. A task without an estimate contributes zero
points to the total and is shown as unestimated.

**Epics** have a title, description, status (`open` or `closed`), optional start and
target dates, and show progress as done tasks and done story points over their totals.
Epics are not cards on the board; the board can be filtered by epic.

## 5. Board, columns and backlog

- Each project has its own ordered columns. Every column belongs to one of three
  categories: `todo`, `in_progress` or `done`. The category drives everything that needs
  to know whether work is finished (epic progress, sprint completion, bug dedupe in doc
  0001), so columns can be renamed and reordered freely. This generalises the single
  "done" flag sketched in doc 0001.
- A new project starts with "To do", "In progress" and "Done".
- A column can be deleted only when empty, and at least one `done` column must remain.
- There are no workflow rules: any task can move to any column.
- A person can hide columns of a board for themself (WT-30, WS-227). The choice is kept on
  the server per person and board, changes nothing shared and is not live-synced; at least
  one column stays shown, a new column shows, and deleting a column forgets it. Agents have
  no board view, so no hidden columns.
- The **backlog** is the list of tasks that are not on the board. It is ordered by drag
  and drop, and that order is the team's ranking.
- A task in the backlog has no column. With sprints off, a new task goes to the first column
  unless it is created in the backlog. With sprints on, new tasks follow section 6.
  Agent-filed bugs follow section 13.
- Live updates and concurrent-edit rules for all of this follow doc 0002.

## 6. Sprints

Sprints are a per-project setting, off by default.

- **Off:** the board shows every task that has a column. The backlog holds the rest.
- **On:** the board shows only tasks in the active sprint. The backlog view lists planned
  sprints in order, followed by unscheduled tasks.

Rules:

- A sprint has a name, optional goal, start and end dates, and a state: `planned`,
  `active` or `completed`.
- At most one sprint is active per project.
- **Task placement.** In a sprint project, a live task has a column only while its sprint
  is active or completed. Moving a task onto the board adds it to the active sprint.
  Moving it to the unscheduled backlog removes it from the sprint. A new task without
  a column or an explicit sprint starts in the unscheduled backlog. Sub-tasks follow
  their parent's sprint.
- **Turning sprints on** with tasks on the board creates an active "Sprint 1" for the
  tasks that join it, with their parents and sub-tasks. Existing families wholly in a
  completed sprint keep their record.
- **Starting** a sprint puts its tasks that have no column into the first column.
- **Completing** a sprint leaves tasks in `done` columns attached to it as its record.
  For unfinished tasks the Manager chooses: move to the next planned sprint, or return to
  the backlog. Completion freezes the sprint's points and progress.
- **Deleting** a planned sprint returns its tasks to the unscheduled backlog.
- Tasks can be added to or removed from an active sprint; the change is recorded in the
  task's activity history.
- A sprint shows its total and completed story points. No burndown or velocity charts.
- Turning sprints off is allowed only when no sprint is active.

## 7. Sub-tasks and links

**Sub-tasks**

- A sub-task is a task with a parent. One level only: a sub-task cannot have sub-tasks.
- It belongs to its parent's project and epic, and has its own assignee, status and card
  on the board, marked with its parent's key.
- The parent shows a progress count. Nothing is automatic: finishing all sub-tasks does
  not move the parent, and moving the parent does not move them. A sub-task's epic is its
  parent's. A parent with sub-tasks cannot be deleted until they are deleted or detached;
  a sub-task restored under its parent takes its epic. It becomes a normal task when its
  parent was deleted, became a sub-task, already has 100 sub-tasks, or is in a completed
  sprint without it.

**Links**

| Type          | Reverse reading  |
| ------------- | ---------------- |
| blocks        | is blocked by    |
| duplicates    | is duplicated by |
| regression of | has regression   |
| relates to    | relates to       |

Links may cross projects. They are informational: a blocked task can still be moved.
`regression of` is the link the triage pipeline creates when a bug reappears after its
ticket was closed (doc 0001, section 6).

Links are stored in `task_links`. People and agents holding `tasks:write` on both tasks add
and remove links of every type; the triage pipeline also adds `regression of`. `relates to`
is stored once. Every link added or removed is in the history of both tasks. A task's
answer (`links`) lists its links in both directions and leaves out links to deleted tasks
(WS-090).

## 8. Search and filters

- Text search over key, title and description, using PostgreSQL full-text search. No
  separate search service.
- Filters: project, type, status or column category, assignee (person or team), reporter
  (including "filed by an agent"), label, epic, sprint, priority, severity, due date range.
- Filters apply to the board and to a list view with sortable columns.
- The current filter lives in the URL, so a filtered view can be shared as a link.
- Search uses the `simple` configuration, so it treats every language alike; a key finds
  its task. The list view lists tasks across projects; the sprint filter comes with WT-10.

## 9. Activity history

Every change to a task is recorded as an event: who (human or agent), when, which field,
old value, new value. The task page shows events and comments on one timeline.

- Events are written in the same transaction as the change, from the first version of the
  task service, so history is complete even before the timeline UI exists.
- The same write produces the live-sync notification of doc 0002.
- History is append-only and cannot be edited or deleted through the API.
- Every entry is written by one writer (`recordTaskEvents`, WS-167); no other module
  inserts history.
- A `field_changed` entry's field is one of the task field catalogue's recorded names
  (`src/lib/schemas/task-fields.ts`), or `labels`. The catalogue declares each editable
  field once: its API name, column, whether history records it, how its values compare,
  and its timeline label. The API documents these names; on the wire the field stays a
  string, so a client keeps working when one is added.
- When one change moves a task's column and its sprint together, "moved" is recorded
  before "sprint changed", on every path.

This is separate from the audit log of doc 0001, which records security and administrative
actions (sign-ins, token creation, role changes).

People can attach files to tickets under [WT-26](../work-tracks/WT-26-ticket-attachments.md).
Explicit file removal releases project quota and records the actor in task history.
Trashing a ticket retains its remaining files and their quota. Restoring the ticket
makes the retained files readable again to authorized people.
Project export and import include those files from the first version under
[WT-24](../work-tracks/WT-24-project-portability.md). An import creates a new project.
People and teams already at the destination are mapped only onto live assignments and
routing. A historical action keeps a project-scoped identity: the source name and kind,
with no login and no access, even when a destination account has the same email. A link
whose other end was outside the export stays an external reference, the original key and
title, and is never resolved by looking up a destination key. The import is one
transaction. The audit log records the person who imported it and the destination project,
not the export itself.

### Work-item reservations

[WT-36](../work-tracks/WT-36-work-item-reservations.md) binds a repository and WI number
to one task. An authorized worker agent can provision the task and acquire its reservation
in one transaction. One session holds a reservation at a time. The server expires it
after 30 minutes from acquisition or renewal. An active reservation does not affect the
task's individual or team assignee. Task detail shows the active agent and expiry.
Acquisition, renewal, release and takeover are attributed to the acting agent in task
history. Task trash retains the work-item link for restoration.

A session works the reservation with the repository command `node --run work-item`
([WS-248](../work-specs/WS-248-resume-work-item.md),
[WS-249](../work-specs/WS-249-enforce-work-item-reservation.md)). It renews every 5 minutes
and stops publishing when it cannot confirm the reservation. To pause, it pushes the branch
`wi-NNN-<slug>`, comments a checkpoint with progress and the next action on the task, then
releases. The next session derives the same branch from the work-item doc on `main`, so it
resumes published work even when no checkpoint was recorded. `select` reserves an Approved
item whose dependencies are Done before it checks that branch out, and moves on when
another session holds it. It skips an item with an open pull request, including one never
recorded on the task, and an item whose pull request state it cannot check. `takeover`
is the explicit handover: a conflict while the reservation is held, and after release or
expiry a new reservation on the same branch and pull request. The item is done when that
pull request merges.

## 10. Delivery phases

This replaces the work-track order in `docs/README.md`.

| Track | Content                                                                  |
| ----- | ------------------------------------------------------------------------ |
| WT-01 | Project boilerplate (in progress)                                        |
| WT-02 | Accounts, human sign-in, the four roles and the permission layer         |
| WT-03 | Board core: projects, teams, columns, epics, tasks, comments, assignment |
| WT-04 | Real-time board sync                                                     |
| WT-05 | Agent accounts and API tokens                                            |
| WT-06 | Bug reports and automated triage                                         |
| WT-07 | Backlog, priority, due dates, labels                                     |
| WT-08 | Search, filters, list view, activity timeline                            |
| WT-09 | Sub-tasks and task links                                                 |
| WT-10 | Sprints and story points                                                 |

The first usable release for a human-only team is the end of WT-04; the product's
distinguishing feature lands at WT-06.

## 11. Out of scope (v1)

- Custom fields, custom ticket types, workflow rules or transition restrictions.
- Per-project roles.
- Burndown, velocity and other reports or dashboards.
- Saved filters, time tracking, watchers, @mentions.
- Import from Jira or other tools.
- Notifications (excluded in doc 0001).

## 12. Amendments to doc 0001

Applied to doc 0001 on 2026-11-12.

- Human roles are `admin`, `manager`, `member`, `viewer` (was `admin`, `member`).
- Routing rules and teams are managed by Managers and Admins (agent accounts and tokens
  stay Admin-only).
- "Done" for dedupe purposes means a column in the `done` category.
- The regression reference between tasks is a `regression of` link, not a dedicated
  column.
- A new agent-filed bug is placed in the first board column only when the project does
  not use sprints; with sprints it goes to the top of the backlog (section 13).

## 13. Resolved questions

Decided with the owner on 2026-11-12:

1. **Agent-filed bugs in sprint projects** go to the top of the backlog, so a person
   decides whether they enter the running sprint. In projects without sprints they go to
   the first board column, as in doc 0001.
2. **Roles are organization-wide.** One role per person applies within every project they
   can access. WT-25 introduces restricted project visibility in section 3.
3. **Deleting tasks:** Members may delete only tasks they reported, Managers and Admins
   any. Deletion is always a restorable soft delete.
