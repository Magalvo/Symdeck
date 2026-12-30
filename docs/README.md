# Symdeck docs index

The spec system is described in `AGENTS.md` section 4. This file is the index: every doc is
listed here with its link and title. A doc's status is the `Status:` line at its top, the
only record of it: `Draft` → `Proposed` → `Approved` → `In progress` → `Done` (or
`Superseded`). To list the docs in a status:
`grep -l "^- Status: In progress" docs/*/*.md`.

Only index commits on `main` change this file (`AGENTS.md` section 4): reserving a
number, recording a follow-up, and moving "Where the project stands". A work-item branch
never edits it. `scripts/docs-index.test.ts` checks it against the docs.

## Where the project stands

What a new session needs to start: what comes next, and what waits for the owner. Moved by
an index commit when a work-track is approved or done, or when what comes next changes.

- **Next:** WT-15 (releases): `1.0.0-rc.1` (2026-12-08) and `1.0.0-rc.2` (2026-12-13, tag
  `v1.0.0-rc.2` on `b934600`) are published as pre-releases by the release workflow. The
  package `symdeck` is public, and only the deploy key bypasses "who creates release tags"
  (both checked on 2026-12-30). Left for the owner: install the newest candidate with the
  guide (`docs/releasing.md` step 8), and choose between another candidate and `1.0.0`:
  `main` has gained since `rc.2` the Node.js security release (WI-251), attachments (WT-26),
  project export and import (WT-24) and work-item reservations (WT-36). Then `1.0.0`: a
  release pull request (`prepare 1.0.0`), the workflow, an upgrade from the last candidate
  with the guide; then WT-15's closing pull request ticks its exit criteria.
- **Also next:** WT-21 (one-command development environment, approved on 2026-12-05,
  pull request #184): WI-174 (the bootstrap command) and WI-177 (the shared preview
  configuration) and WI-175 (a new worktree is ready on its own, pull request #196) are
  done; WI-176 (a cloud session is ready on its own, pull request #199) is merged and
  waits for the owner: the cloud environment's network and setup script (doc 0009
  section 5), then one full gate in a cloud session, recorded in WS-176.
- **Also next:** [WT-16](work-tracks/WT-16-ui-polish.md) (UI polish, approved on 2026-12-03):
  items A, B, D and F are done. Left are C (colour in the list view) and E (People page
  emphasis), with no dependency; each gets its number when it starts.
- **Also for the owner to choose:** the other candidates of the architecture review of
  2026-12-03 (`/improve-codebase-architecture`): test the OpenAPI generator rather than
  each feature through it, and a task-change module with a typed list of history fields
  (now WT-20). (Candidate 5 was WT-18, done; candidate 4 is WT-19.) Also the remaining
  findings of the audits of 2026-11-28 and 2026-11-30, under [Follow-ups](#follow-ups),
  and WT-14 (app tour, approved on 2026-12-01), which follows the audit work that changes
  the screens shown in the tour.
- **Also for the owner to choose:** the follow-ups triaged on 2026-12-12 (`/triage`, all of
  [Follow-ups](#follow-ups)), proposed as work-items in this order (the first, failures
  that show nothing, became WT-33, the second, sprints of thousands of tasks, became
  WI-240, and older reads that replace newer ones (A1, N8, A10, the activity, WS-163,
  WS-235), taken next by the owner, became WT-34; all three are done): dialogs'
  focus, reduced motion and "Set parent"'s target size; the known flaky tests (`live-board`'s 2 s
  polls, `search-flow`'s sort, `settle()`, the epics loading test, bug reports in one
  millisecond, `write-tools`' order, the cleanup's deadlock); operations hardening (B10, B12,
  the Docker scripts' `--env-file`; B13, `run --rm --no-deps`, the upgrade guide's missing
  case and the health probe became WT-35, done, which the owner took first for the release
  after `1.0.0-rc.1`); then a scale track. Owner decisions listed there: B08, `/retro`'s
  invocation, the remaining `opanel` identifiers, and the older ones.
- **Also for the owner to choose:** small cleanup left by the architecture review of
  2026-12-10, not items: the cascades `syncSubtaskSprints` and `unscheduleSprintTasks`
  could use `applyPlaces`; the `label` of `TASK_FIELDS` is no longer read outside its test.
- **Done:** WI-251 (the pinned images are current: Node.js 22.24.0, PostgreSQL 18.7 on its
  new Alpine base, registry 3.1.5, 2026-12-30). WI-250 (one set of page rules, WT-16 item F, 2026-12-21).
  [WT-36](work-tracks/WT-36-work-item-reservations.md) (work-item reservations,
  WI-247 to WI-249, 2026-12-18; sessions reserve, resume and take over a work-item with
  `node --run work-item`, guide in `docs/agents/work-item-reservations.md`). WT-24
  (project export and import, WI-211 to WI-213, 2026-12-15; the first
  export and import include attachments). WT-26 (ticket attachments, WI-209 and WI-210,
  2026-12-14). WT-35 (a safe upgrade, WI-244 to WI-246, 2026-12-13, from the operations
  follow-ups of the 2026-12-12 triage: B13, `run --rm --no-deps`, the upgrade guide's
  missing case and the health probe; the owner chose it as what the next release over
  `1.0.0-rc.1` needs first). WT-34 (newer reads win, WI-241 to WI-243, 2026-12-13, from the follow-up
  triage of 2026-12-12: A1, N8, A10, the activity, WS-163 and WS-235; the owner accepted
  that WS-235's settings-form race was already closed by the frame's version rule, so its
  tests passed on `main`). WI-240 (sprints of thousands of tasks, 2026-12-13, from the follow-up triage of
  2026-12-12; the owner accepted that a start writes one history entry per task, so its
  test starts 11 000 tasks). WT-33 (failures say what happened, WI-236 to WI-239, 2026-12-13, from the
  follow-up triage of 2026-12-12: A6, N4, N5, N7, N9 and WI-204's pages; the owner chose
  that a failed filter empties the list and offers Retry). WI-235 (a save is not announced as someone else's change, from WI-227's
  follow-ups, 2026-12-12; the owner accepted that a change heard during a successful save
  is shown, not announced). WT-30 (personal board column visibility, WI-227, 2026-12-12; the owner
  accepted that a Viewer may hide columns for themselves). WI-234 (a failed MCP start-up
  names its cause, from WT-27's exit decision,
  2026-12-11). WT-27 (agent onboarding through REST and MCP, WI-214 and WI-215, 2026-12-11;
  the owner decided no setup wizard). WT-25 (project visibility and access, WI-206 to
  WI-208, 2026-12-11); WI-209 no longer waits on WI-206. The architecture review of 2026-12-10 (`/improve-codebase-architecture`, tasks
  SYMDK-209 to SYMDK-214 in the Symdeck project SYMDK): WI-232 (an operation answers only
  the problem codes it declares) and WI-233 (each catalog area registered once), both
  2026-12-11; SYMDK-211 superseded by WT-20 and SYMDK-214 by WT-20 and WT-22. WI-204 and
  WI-205 (2026-12-10). WI-197 (the release workflow's first publish, 2026-12-08).
  WT-22 (interface language, WI-179 to WI-190, 2026-12-07). WI-196 (releasing a release, WT-15 item E, 2026-12-07). WI-189
  (2026-12-07). WI-195 (the release workflow and the published image, WT-15 item D,
  2026-12-07). WI-187 (2026-12-07). WT-23 (the product is named Symdeck, WI-191 to WI-193, 2026-12-07). WI-194
  (`main` and the release tags protected, WT-15 item B, 2026-12-07). WI-185 and WI-188 (2026-12-07). WI-184 and WI-186 (2026-12-06). WI-183 and WI-192 (2026-12-06). WI-191 (2026-12-06). WI-180, WI-181 and WI-182 (2026-12-06). WI-175 and WI-179 (2026-12-06). WI-178 (shared project skills for Codex, Claude Code and Grok Build,
  2026-12-05). WI-170 (the home counts count up, 2026-12-05). WT-19 (problem catalogue,
  WI-164 to WI-166, 2026-12-05). WI-173 (the home page as a personal dashboard, WT-16 item
  A, 2026-12-05).
  WI-172 (sprint placement without the task-change module's copies, WS-169
  follow-up 1, 2026-12-05). WT-20 (task changes decided in one place, WI-167 to WI-169,
  2026-12-05).
  WT-18 (live sync in one module: the board and the backlog on one shared core,
  WI-162 and WI-163, 2026-12-04). WT-17 (one contract client for the web UI and the MCP
  server, WI-159 to WI-161, 2026-12-04), after WI-158 (operations take their input from
  the endpoint contract). WI-152 (development runs as the Compose project `opanel-dev`;
  WT-15 item A). WI-151 (help next to the fields people fill in). WT-10 (sprints and story
  points, WI-139 to WI-150), with WI-150 (the exit check), WI-149 (sprint confirmations),
  WI-148 (live sprints), WI-147 (restoring sub-tasks), WI-146 (safe upgrades), WI-145
  (sprint families), items A to F of WT-10 (WI-139 to WI-144), and WT-09 (sub-tasks and
  links, WI-133 to WI-138).
- **Done, from the independent audit of 2026-11-24:** C01 to C06 and the still-present
  B06, B07 and B09 (WI-121 to WI-127). Board scaling is left to its follow-ups below.
- **Done, from the project audit of 2026-11-23:** WI-112 (production refuses the example
  session secret), WI-113 (a reorder within one column reaches an open board live) and
  WI-114 (epic dates in the year `0000` are a `400`). WI-111 (board moves without
  dragging) is done too.
- **Development flow:** WI-103 and WI-097, from the development-flow review of 2026-11-20,
  are done. The lower findings D08 to D12 are listed under [Follow-ups](#follow-ups).
- **Planning gaps awaiting an owner decision** are listed first under
  [Follow-ups](#follow-ups).

## Canonical docs (`canonical/`)

| Doc                                               | Title                                                       |
| ------------------------------------------------- | ----------------------------------------------------------- |
| [0001](canonical/0001-ai-qa-agents-and-triage.md) | AI QA agents: identity, authentication and automated triage |
| [0002](canonical/0002-realtime-sync.md)           | Real-time board sync                                        |
| [0003](canonical/0003-task-management.md)         | Task management: roles, tickets, boards and planning        |
| [0004](canonical/0004-api-conventions.md)         | API conventions                                             |
| [0005](canonical/0005-mcp-server.md)              | MCP server: Symdeck as tools for AI assistants              |
| [0006](canonical/0006-operations.md)              | Operations: deployment, database roles, backup and recovery |
| [0007](canonical/0007-releases-and-versioning.md) | Releases and versioning                                     |
| [0008](canonical/0008-interface-motion.md)        | Interface motion                                            |
| [0009](canonical/0009-development-environment.md) | Development environment                                     |
| [0010](canonical/0010-interface-language.md)      | Interface language                                          |
| [0011](canonical/0011-product-name.md)            | The product name                                            |

## Work-tracks (`work-tracks/`)

| Track                                                           | Title                                                   |
| --------------------------------------------------------------- | ------------------------------------------------------- |
| [WT-01](work-tracks/WT-01-project-boilerplate.md)               | Project boilerplate                                     |
| [WT-02](work-tracks/WT-02-accounts-and-permissions.md)          | Accounts, human sign-in, roles and the permission layer |
| [WT-03](work-tracks/WT-03-board-core.md)                        | Board core: projects, teams, columns, epics, tasks      |
| [WT-04](work-tracks/WT-04-realtime-board-sync.md)               | Real-time board sync                                    |
| [WT-11](work-tracks/WT-11-mcp-server.md)                        | MCP server (outline)                                    |
| [WT-12](work-tracks/WT-12-operations.md)                        | Production deployment and operations                    |
| [WT-05](work-tracks/WT-05-agent-accounts-and-tokens.md)         | Agent accounts and API tokens                           |
| [WT-06](work-tracks/WT-06-bug-reports-and-triage.md)            | Bug reports and automated triage                        |
| [WT-13](work-tracks/WT-13-integrations.md)                      | Integrations (optional add-ons)                         |
| [WT-07](work-tracks/WT-07-backlog-priority-due-dates-labels.md) | Backlog, priority, due dates, labels                    |
| [WT-08](work-tracks/WT-08-search-filters-list-timeline.md)      | Search, filters, list view, activity timeline           |
| [WT-09](work-tracks/WT-09-subtasks-and-links.md)                | Sub-tasks and task links                                |
| [WT-10](work-tracks/WT-10-sprints-and-story-points.md)          | Sprints and story points                                |
| [WT-14](work-tracks/WT-14-app-tour.md)                          | App tour                                                |
| [WT-15](work-tracks/WT-15-releases.md)                          | Releases                                                |
| [WT-16](work-tracks/WT-16-ui-polish.md)                         | UI polish: home, task page, colour and consistency      |
| [WT-17](work-tracks/WT-17-contract-client.md)                   | One contract client for the web UI and the MCP server   |
| [WT-18](work-tracks/WT-18-live-sync.md)                         | Live sync in one module, the board first                |
| [WT-19](work-tracks/WT-19-problem-catalogue.md)                 | Problem catalogue                                       |
| [WT-20](work-tracks/WT-20-task-changes.md)                      | Task changes decided in one place                       |
| [WT-21](work-tracks/WT-21-dev-environment.md)                   | One-command development environment                     |
| [WT-22](work-tracks/WT-22-interface-language.md)                | Interface language                                      |
| [WT-23](work-tracks/WT-23-product-name.md)                      | The product is named Symdeck                            |
| [WT-24](work-tracks/WT-24-project-portability.md)               | Project export and import                               |
| [WT-25](work-tracks/WT-25-project-visibility.md)                | Project visibility and access                           |
| [WT-26](work-tracks/WT-26-ticket-attachments.md)                | Attachments on tickets                                  |
| [WT-27](work-tracks/WT-27-agent-onboarding.md)                  | Agent onboarding through REST and MCP                   |
| [WT-28](work-tracks/WT-28-personal-assistants.md)               | Personal assistants for assigned work                   |
| [WT-29](work-tracks/WT-29-manager-agents.md)                    | Manager Agents and MCP management                       |
| [WT-30](work-tracks/WT-30-hidden-board-columns.md)              | Personal board column visibility                        |
| [WT-31](work-tracks/WT-31-sign-in-home-ux.md)                   | Redesign sign-in and Home                               |
| [WT-32](work-tracks/WT-32-board-presence.md)                    | Presence on boards                                      |
| [WT-33](work-tracks/WT-33-failures-say-what-happened.md)        | Failures say what happened                              |
| [WT-34](work-tracks/WT-34-newer-reads-win.md)                   | Newer reads win                                         |
| [WT-35](work-tracks/WT-35-safe-upgrade.md)                      | A safe upgrade                                          |
| [WT-36](work-tracks/WT-36-work-item-reservations.md)            | Work-item reservations                                  |

WT-07 to WT-10 come from canonical doc 0003; WT-07 to WT-10 are listed above, and WT-07
to WT-09 are done. WT-11, the MCP server (doc 0005), and WT-12, production deployment and
operations (doc 0006), are done.

## Work-items (`work-items/`) and work-specs (`work-specs/`)

| Item                                                            | Title                                                             | Spec                                                            |
| --------------------------------------------------------------- | ----------------------------------------------------------------- | --------------------------------------------------------------- |
| [WI-001](work-items/WI-001-app-skeleton.md)                     | App skeleton: Next.js, strict TypeScript, Vitest                  | [WS-001](work-specs/WS-001-app-skeleton.md)                     |
| [WI-002](work-items/WI-002-lint-and-format.md)                  | ESLint and Prettier                                               | [WS-002](work-specs/WS-002-lint-and-format.md)                  |
| [WI-003](work-items/WI-003-validated-env.md)                    | Validated environment variables                                   | [WS-003](work-specs/WS-003-validated-env.md)                    |
| [WI-004](work-items/WI-004-database.md)                         | PostgreSQL, Drizzle and the integration test harness              | [WS-004](work-specs/WS-004-database.md)                         |
| [WI-005](work-items/WI-005-health-endpoint.md)                  | Health endpoint: the first vertical slice                         | [WS-005](work-specs/WS-005-health-endpoint.md)                  |
| [WI-006](work-items/WI-006-openapi.md)                          | OpenAPI document generated from Zod                               | [WS-006](work-specs/WS-006-openapi.md)                          |
| [WI-007](work-items/WI-007-e2e.md)                              | Playwright end-to-end tests                                       | [WS-007](work-specs/WS-007-e2e.md)                              |
| [WI-008](work-items/WI-008-ui-foundation.md)                    | UI foundation: Tailwind, shadcn/ui and the app shell              | [WS-008](work-specs/WS-008-ui-foundation.md)                    |
| [WI-009](work-items/WI-009-ci.md)                               | Continuous integration                                            | [WS-009](work-specs/WS-009-ci.md)                               |
| [WI-010](work-items/WI-010-contributor-docs.md)                 | Contributor docs: README and CONTRIBUTING                         | [WS-010](work-specs/WS-010-contributor-docs.md)                 |
| [WI-011](work-items/WI-011-api-foundations.md)                  | API foundations: errors, validation helpers, request id           | [WS-011](work-specs/WS-011-api-foundations.md)                  |
| [WI-012](work-items/WI-012-permissions-and-actor.md)            | Permission catalogue, human roles and the `Actor` type            | [WS-012](work-specs/WS-012-permissions-and-actor.md)            |
| [WI-013](work-items/WI-013-accounts-and-better-auth.md)         | Accounts, sessions schema and Better Auth                         | [WS-013](work-specs/WS-013-accounts-and-better-auth.md)         |
| [WI-014](work-items/WI-014-audit-log.md)                        | Audit log table and writer                                        | [WS-014](work-specs/WS-014-audit-log.md)                        |
| [WI-015](work-items/WI-015-sign-in-and-authentication.md)       | Sign-in, sign-out, me, authentication, limiter                    | [WS-015](work-specs/WS-015-sign-in-and-authentication.md)       |
| [WI-016](work-items/WI-016-first-run-setup.md)                  | First-run setup: create the first Admin                           | [WS-016](work-specs/WS-016-first-run-setup.md)                  |
| [WI-017](work-items/WI-017-sign-in-page-and-protected-shell.md) | Sign-in page, protected shell, account menu                       | [WS-017](work-specs/WS-017-sign-in-page-and-protected-shell.md) |
| [WI-018](work-items/WI-018-account-management-api.md)           | Account management API                                            | [WS-018](work-specs/WS-018-account-management-api.md)           |
| [WI-019](work-items/WI-019-accept-invitation-or-reset-link.md)  | Accept an invitation or reset link                                | [WS-019](work-specs/WS-019-accept-invitation-or-reset-link.md)  |
| [WI-020](work-items/WI-020-people-page.md)                      | Admin People page                                                 | [WS-020](work-specs/WS-020-people-page.md)                      |
| [WI-021](work-items/WI-021-own-profile.md)                      | Own profile: change name and password                             | [WS-021](work-specs/WS-021-own-profile.md)                      |
| [WI-022](work-items/WI-022-sign-in-hardening.md)                | Sign-in hardening: bounded audit and limiter growth               | [WS-022](work-specs/WS-022-sign-in-hardening.md)                |
| [WI-023](work-items/WI-023-api-guard-rails.md)                  | API guard rails: declared authentication, enforced checks         | [WS-023](work-specs/WS-023-api-guard-rails.md)                  |
| [WI-024](work-items/WI-024-revoke-invitation.md)                | Revoke an invitation that was never accepted                      | [WS-024](work-specs/WS-024-revoke-invitation.md)                |
| [WI-025](work-items/WI-025-route-declares-access.md)            | `route()` declares authentication and permission                  | [WS-025](work-specs/WS-025-route-declares-access.md)            |
| [WI-026](work-items/WI-026-teams-and-people.md)                 | Teams, membership and the people directory                        | [WS-026](work-specs/WS-026-teams-and-people.md)                 |
| [WI-027](work-items/WI-027-positions-and-version-conflict.md)   | Fractional positions and the `version_conflict` response          | [WS-027](work-specs/WS-027-positions-and-version-conflict.md)   |
| [WI-028](work-items/WI-028-projects-and-default-columns.md)     | Projects with default columns                                     | [WS-028](work-specs/WS-028-projects-and-default-columns.md)     |
| [WI-029](work-items/WI-029-columns-api.md)                      | Columns API                                                       | [WS-029](work-specs/WS-029-columns-api.md)                      |
| [WI-030](work-items/WI-030-tasks-core.md)                       | Tasks core                                                        | [WS-030](work-specs/WS-030-tasks-core.md)                       |
| [WI-031](work-items/WI-031-move-task.md)                        | Move a task between and within columns                            | [WS-031](work-specs/WS-031-move-task.md)                        |
| [WI-032](work-items/WI-032-delete-and-restore-task.md)          | Delete and restore a task                                         | [WS-032](work-specs/WS-032-delete-and-restore-task.md)          |
| [WI-033](work-items/WI-033-epics.md)                            | Epics                                                             | [WS-033](work-specs/WS-033-epics.md)                            |
| [WI-034](work-items/WI-034-comments.md)                         | Comments                                                          | [WS-034](work-specs/WS-034-comments.md)                         |
| [WI-035](work-items/WI-035-teams-page.md)                       | Teams page                                                        | [WS-035](work-specs/WS-035-teams-page.md)                       |
| [WI-036](work-items/WI-036-projects-pages.md)                   | Projects list, navigation and project settings                    | [WS-036](work-specs/WS-036-projects-pages.md)                   |
| [WI-037](work-items/WI-037-board-page.md)                       | Board page: columns, cards, create a task, drag and drop          | [WS-037](work-specs/WS-037-board-page.md)                       |
| [WI-038](work-items/WI-038-task-detail.md)                      | Task detail: fields, Markdown, assignment, comments, delete       | [WS-038](work-specs/WS-038-task-detail.md)                      |
| [WI-039](work-items/WI-039-epics-page.md)                       | Epics page: list, create, edit, close, progress                   | [WS-039](work-specs/WS-039-epics-page.md)                       |
| [WI-040](work-items/WI-040-account-link-hardening.md)           | Account link hardening                                            | [WS-040](work-specs/WS-040-account-link-hardening.md)           |
| [WI-041](work-items/WI-041-security-headers.md)                 | Security headers and Content Security Policy                      | [WS-041](work-specs/WS-041-security-headers.md)                 |
| [WI-042](work-items/WI-042-safe-error-logging.md)               | Safe error logging                                                | [WS-042](work-specs/WS-042-safe-error-logging.md)               |
| [WI-043](work-items/WI-043-setup-refuses-before-hashing.md)     | First-run setup refuses before hashing                            | [WS-043](work-specs/WS-043-setup-refuses-before-hashing.md)     |
| [WI-044](work-items/WI-044-request-body-limit.md)               | Request body size limit                                           | [WS-044](work-specs/WS-044-request-body-limit.md)               |
| [WI-045](work-items/WI-045-event-contract-and-publishing.md)    | Event contract and publishing                                     | [WS-045](work-specs/WS-045-event-contract-and-publishing.md)    |
| [WI-046](work-items/WI-046-event-hub.md)                        | Event hub                                                         | [WS-046](work-specs/WS-046-event-hub.md)                        |
| [WI-047](work-items/WI-047-events-endpoint.md)                  | Events endpoint                                                   | [WS-047](work-specs/WS-047-events-endpoint.md)                  |
| [WI-048](work-items/WI-048-live-board.md)                       | Live board                                                        | [WS-048](work-specs/WS-048-live-board.md)                       |
| [WI-049](work-items/WI-049-live-detail-epics-settings.md)       | Live task detail, epics page and project settings                 | [WS-049](work-specs/WS-049-live-detail-epics-settings.md)       |
| [WI-050](work-items/WI-050-setup-token.md)                      | Optional setup token for the first-run setup                      | [WS-050](work-specs/WS-050-setup-token.md)                      |
| [WI-051](work-items/WI-051-cursor-date-validation.md)           | Creation-time cursors are checked as dates                        | [WS-051](work-specs/WS-051-cursor-date-validation.md)           |
| [WI-052](work-items/WI-052-e2e-admin-isolation.md)              | End-to-end tests do not deactivate each other's Admins            | [WS-052](work-specs/WS-052-e2e-admin-isolation.md)              |
| [WI-053](work-items/WI-053-esbuild-advisory.md)                 | No vulnerable esbuild in the dependency tree                      | [WS-053](work-specs/WS-053-esbuild-advisory.md)                 |
| [WI-054](work-items/WI-054-e2e-parallel-stability.md)           | A keyboard move lands where announced; stable parallel E2E        | [WS-054](work-specs/WS-054-e2e-parallel-stability.md)           |
| [WI-055](work-items/WI-055-setup-fail-closed.md)                | Production setup requires a setup token                           | [WS-055](work-specs/WS-055-setup-fail-closed.md)                |
| [WI-056](work-items/WI-056-hashing-concurrency.md)              | Password hashing cannot starve the server                         | [WS-056](work-specs/WS-056-hashing-concurrency.md)              |
| [WI-057](work-items/WI-057-committed-password-recovery.md)      | A set password is never reported as a failure                     | [WS-057](work-specs/WS-057-committed-password-recovery.md)      |
| [WI-058](work-items/WI-058-session-audit-atomicity.md)          | A session change and its audit entry stand or fall together       | [WS-058](work-specs/WS-058-session-audit-atomicity.md)          |
| [WI-059](work-items/WI-059-link-lifecycle-locks.md)             | One unused link per account, under one lock order                 | [WS-059](work-specs/WS-059-link-lifecycle-locks.md)             |
| [WI-060](work-items/WI-060-portable-formatting.md)              | The formatting gate passes on every checkout                      | [WS-060](work-specs/WS-060-portable-formatting.md)              |
| [WI-061](work-items/WI-061-picomatch-advisory.md)               | Triage of the picomatch advisory, with no fix published           | [WS-061](work-specs/WS-061-picomatch-advisory.md)               |
| [WI-062](work-items/WI-062-production-image.md)                 | Production image, example Compose file and `migrate`              | [WS-062](work-specs/WS-062-production-image.md)                 |
| [WI-063](work-items/WI-063-database-roles.md)                   | An owner role for migrations, a least-privilege role for the app  | [WS-063](work-specs/WS-063-database-roles.md)                   |
| [WI-064](work-items/WI-064-schema-check.md)                     | The app refuses to start on a schema it does not match            | [WS-064](work-specs/WS-064-schema-check.md)                     |
| [WI-065](work-items/WI-065-recover-admin.md)                    | `recover-admin`: an operator command to get back in               | [WS-065](work-specs/WS-065-recover-admin.md)                    |
| [WI-066](work-items/WI-066-maintenance.md)                      | `maintenance`: remove what has expired                            | [WS-066](work-specs/WS-066-maintenance.md)                      |
| [WI-067](work-items/WI-067-https-and-proxy.md)                  | HSTS on `https:` installs, and the reverse proxy, tested          | [WS-067](work-specs/WS-067-https-and-proxy.md)                  |
| [WI-068](work-items/WI-068-backup-rehearsal.md)                 | Backup and restore, rehearsed in CI                               | [WS-068](work-specs/WS-068-backup-rehearsal.md)                 |
| [WI-069](work-items/WI-069-safe-logs.md)                        | No request data in the logs when a query fails                    | [WS-069](work-specs/WS-069-safe-logs.md)                        |
| [WI-070](work-items/WI-070-operations-guide.md)                 | The operations guide, `docs/operations.md`                        | [WS-070](work-specs/WS-070-operations-guide.md)                 |
| [WI-071](work-items/WI-071-agent-data-model.md)                 | Agent accounts in the data model, and the agent `Actor`           | [WS-071](work-specs/WS-071-agent-data-model.md)                 |
| [WI-072](work-items/WI-072-api-tokens.md)                       | API tokens, and `authenticate()` accepting them                   | [WS-072](work-specs/WS-072-api-tokens.md)                       |
| [WI-073](work-items/WI-073-project-restrictions.md)             | Project restrictions enforced in every service                    | [WS-073](work-specs/WS-073-project-restrictions.md)             |
| [WI-074](work-items/WI-074-agent-badge.md)                      | Agents where humans see them: the "Agent" badge                   | [WS-074](work-specs/WS-074-agent-badge.md)                      |
| [WI-075](work-items/WI-075-agents-admin-api.md)                 | The Admin API for agents and their tokens                         | [WS-075](work-specs/WS-075-agents-admin-api.md)                 |
| [WI-076](work-items/WI-076-me-for-agents.md)                    | `GET /me` for agents                                              | [WS-076](work-specs/WS-076-me-for-agents.md)                    |
| [WI-077](work-items/WI-077-agents-page.md)                      | The Agents page                                                   | [WS-077](work-specs/WS-077-agents-page.md)                      |
| [WI-078](work-items/WI-078-agent-flow-and-guide.md)             | The agent flow end to end, and the agents guide                   | [WS-078](work-specs/WS-078-agent-flow-and-guide.md)             |
| [WI-079](work-items/WI-079-production-secrets-split.md)         | Each production service gets only the secrets it needs            | [WS-079](work-specs/WS-079-production-secrets-split.md)         |
| [WI-080](work-items/WI-080-lists-without-duplicates.md)         | Paged lists never show a row twice                                | [WS-080](work-specs/WS-080-lists-without-duplicates.md)         |
| [WI-081](work-items/WI-081-name-cursor-length.md)               | Name cursors fit the longest name they carry                      | [WS-081](work-specs/WS-081-name-cursor-length.md)               |
| [WI-082](work-items/WI-082-board-reload-ordering.md)            | The board applies only the latest load, never during a move       | [WS-082](work-specs/WS-082-board-reload-ordering.md)            |
| [WI-083](work-items/WI-083-documented-responses.md)             | Every response the API sends is documented                        | [WS-083](work-specs/WS-083-documented-responses.md)             |
| [WI-084](work-items/WI-084-agents-link-assertion-scope.md)      | The Manager's Agents-link check looks only at the sidebar         | [WS-084](work-specs/WS-084-agents-link-assertion-scope.md)      |
| [WI-085](work-items/WI-085-nav-link-assertion-scope.md)         | Absent-link assertions are scoped to their navigation             | [WS-085](work-specs/WS-085-nav-link-assertion-scope.md)         |
| [WI-086](work-items/WI-086-triage-data-model.md)                | The data model of bug reports and triage                          | [WS-086](work-specs/WS-086-triage-data-model.md)                |
| [WI-087](work-items/WI-087-triage-settings-api.md)              | The triage settings API                                           | [WS-087](work-specs/WS-087-triage-settings-api.md)              |
| [WI-088](work-items/WI-088-task-severity.md)                    | Severity on tasks                                                 | [WS-088](work-specs/WS-088-task-severity.md)                    |
| [WI-089](work-items/WI-089-bug-report-pipeline.md)              | The bug report endpoint and the triage pipeline                   | [WS-089](work-specs/WS-089-bug-report-pipeline.md)              |
| [WI-090](work-items/WI-090-reading-bug-reports.md)              | Reading the reports behind a task, and its regression links       | [WS-090](work-specs/WS-090-reading-bug-reports.md)              |
| [WI-091](work-items/WI-091-bugs-in-the-ui.md)                   | Bugs in the UI                                                    | [WS-091](work-specs/WS-091-bugs-in-the-ui.md)                   |
| [WI-092](work-items/WI-092-triage-section.md)                   | The project's "Triage" settings section                           | [WS-092](work-specs/WS-092-triage-section.md)                   |
| [WI-093](work-items/WI-093-posthog-addon.md)                    | Optional PostHog add-on: error-tracking issues become bug reports | [WS-093](work-specs/WS-093-posthog-addon.md)                    |
| [WI-094](work-items/WI-094-triage-flow-and-guide.md)            | The triage flow end to end, the agents' guide, WT-06's amendments | [WS-094](work-specs/WS-094-triage-flow-and-guide.md)            |
| [WI-095](work-items/WI-095-worktree-test-isolation.md)          | Parallel worktrees can run the quality gate at the same time      | [WS-095](work-specs/WS-095-worktree-test-isolation.md)          |
| [WI-096](work-items/WI-096-parallel-merge-flow.md)              | Parallel work-items merge without renumbering or index conflicts  | [WS-096](work-specs/WS-096-parallel-merge-flow.md)              |
| [WI-097](work-items/WI-097-faster-vitest-suite.md)              | A faster unit and integration suite                               | [WS-097](work-specs/WS-097-faster-vitest-suite.md)              |
| [WI-098](work-items/WI-098-keyboard-move-subpixel.md)           | A keyboard move works while the board is still animating          | [WS-098](work-specs/WS-098-keyboard-move-subpixel.md)           |
| [WI-099](work-items/WI-099-mcp-server-skeleton.md)              | The MCP server starts over stdio and answers opanel_whoami        | [WS-099](work-specs/WS-099-mcp-server-skeleton.md)              |
| [WI-100](work-items/WI-100-mcp-read-tools.md)                   | The MCP read tools: projects, board, teams, people and a task     | [WS-100](work-specs/WS-100-mcp-read-tools.md)                   |
| [WI-101](work-items/WI-101-backlog-api.md)                      | The backlog in the data model and API                             | [WS-101](work-specs/WS-101-backlog-api.md)                      |
| [WI-102](work-items/WI-102-priority-due-date.md)                | Priority and due date on tasks                                    | [WS-102](work-specs/WS-102-priority-due-date.md)                |
| [WI-103](work-items/WI-103-faster-checks-and-ci.md)             | Faster static checks, end-to-end build and CI                     | [WS-103](work-specs/WS-103-faster-checks-and-ci.md)             |
| [WI-104](work-items/WI-104-mcp-write-tools.md)                  | The MCP write tools: comment, create, update and move a task      | [WS-104](work-specs/WS-104-mcp-write-tools.md)                  |
| [WI-105](work-items/WI-105-mcp-bug-report-tool.md)              | The MCP tool to submit a bug report                               | [WS-105](work-specs/WS-105-mcp-bug-report-tool.md)              |
| [WI-106](work-items/WI-106-mcp-operator-guide.md)               | The MCP operator guide                                            | [WS-106](work-specs/WS-106-mcp-operator-guide.md)               |
| [WI-107](work-items/WI-107-labels-api.md)                       | Labels in the data model and API                                  | [WS-107](work-specs/WS-107-labels-api.md)                       |
| [WI-108](work-items/WI-108-labels-ui.md)                        | Labels in the UI                                                  | [WS-108](work-specs/WS-108-labels-ui.md)                        |
| [WI-109](work-items/WI-109-backlog-page.md)                     | The Backlog page                                                  | [WS-109](work-specs/WS-109-backlog-page.md)                     |
| [WI-110](work-items/WI-110-priority-due-date-ui.md)             | Priority and due date in the UI                                   | [WS-110](work-specs/WS-110-priority-due-date-ui.md)             |
| [WI-111](work-items/WI-111-board-drag-accessibility.md)         | Board moves without dragging, and drags respect reduced motion    | [WS-111](work-specs/WS-111-board-drag-accessibility.md)         |
| [WI-112](work-items/WI-112-example-secret-refused.md)           | Production refuses the example session secret                     | [WS-112](work-specs/WS-112-example-secret-refused.md)           |
| [WI-113](work-items/WI-113-board-live-reorder.md)               | A reorder within one column reaches an open board live            | [WS-113](work-specs/WS-113-board-live-reorder.md)               |
| [WI-114](work-items/WI-114-epic-date-year-zero.md)              | Epic dates in the year 0000 are refused with 400                  | [WS-114](work-specs/WS-114-epic-date-year-zero.md)              |
| [WI-115](work-items/WI-115-planning-exit-check.md)              | WT-07 end-to-end flow, agents guide and exit check                | [WS-115](work-specs/WS-115-planning-exit-check.md)              |
| [WI-116](work-items/WI-116-task-filters-search.md)              | Task filters and text search on the project lists                 | [WS-116](work-specs/WS-116-task-filters-search.md)              |
| [WI-117](work-items/WI-117-task-activity.md)                    | Task activity: history and comments in one list                   | [WS-117](work-specs/WS-117-task-activity.md)                    |
| [WI-118](work-items/WI-118-task-list-across-projects.md)        | The list of tasks across projects, with sort                      | [WS-118](work-specs/WS-118-task-list-across-projects.md)        |
| [WI-119](work-items/WI-119-task-timeline.md)                    | The timeline on the task page                                     | [WS-119](work-specs/WS-119-task-timeline.md)                    |
| [WI-120](work-items/WI-120-task-filter-bar.md)                  | The filter bar on the board and the backlog                       | [WS-120](work-specs/WS-120-task-filter-bar.md)                  |
| [WI-121](work-items/WI-121-task-list-cursor-dates.md)           | Task list cursors refuse impossible dates                         | [WS-121](work-specs/WS-121-task-list-cursor-dates.md)           |
| [WI-122](work-items/WI-122-task-list-summary-select.md)         | Task lists stop reading descriptions                              | [WS-122](work-specs/WS-122-task-list-summary-select.md)         |
| [WI-123](work-items/WI-123-live-board-consistency.md)           | The live board keeps the newest state                             | [WS-123](work-specs/WS-123-live-board-consistency.md)           |
| [WI-124](work-items/WI-124-stream-heartbeat.md)                 | Stream heartbeats keep the queue cap and renew no session         | [WS-124](work-specs/WS-124-stream-heartbeat.md)                 |
| [WI-125](work-items/WI-125-failed-token-limit.md)               | Failed API token attempts are limited per address                 | [WS-125](work-specs/WS-125-failed-token-limit.md)               |
| [WI-126](work-items/WI-126-pin-postgres-image.md)               | The production database image is pinned by digest                 | [WS-126](work-specs/WS-126-pin-postgres-image.md)               |
| [WI-127](work-items/WI-127-node-image-pin.md)                   | The Node.js base image pin is current                             | [WS-127](work-specs/WS-127-node-image-pin.md)                   |
| [WI-128](work-items/WI-128-live-e2e-readiness.md)               | The live end-to-end tests wait for what they measure              | [WS-128](work-specs/WS-128-live-e2e-readiness.md)               |
| [WI-129](work-items/WI-129-a11y-contrast-focus-motion.md)       | Destructive contrast, settings dialog focus, still skeletons      | [WS-129](work-specs/WS-129-a11y-contrast-focus-motion.md)       |
| [WI-130](work-items/WI-130-task-list-view.md)                   | The list view of tasks, with sortable headers                     | [WS-130](work-specs/WS-130-task-list-view.md)                   |
| [WI-131](work-items/WI-131-search-exit-check.md)                | Search and filters end to end, the agents guide, the exit check   | [WS-131](work-specs/WS-131-search-exit-check.md)                |
| [WI-132](work-items/WI-132-mcp-planning-search-tools.md)        | MCP tools for the backlog, labels, epics, search and activity     | [WS-132](work-specs/WS-132-mcp-planning-search-tools.md)        |
| [WI-133](work-items/WI-133-subtasks-api.md)                     | Sub-tasks in the API                                              | [WS-133](work-specs/WS-133-subtasks-api.md)                     |
| [WI-134](work-items/WI-134-links-api.md)                        | Links in the API                                                  | [WS-134](work-specs/WS-134-links-api.md)                        |
| [WI-135](work-items/WI-135-subtasks-ui.md)                      | Sub-tasks in the UI                                               | [WS-135](work-specs/WS-135-subtasks-ui.md)                      |
| [WI-136](work-items/WI-136-links-ui.md)                         | Links in the UI                                                   | [WS-136](work-specs/WS-136-links-ui.md)                         |
| [WI-137](work-items/WI-137-mcp-link-tools.md)                   | MCP tools for links, sub-tasks on the task tools                  | [WS-137](work-specs/WS-137-mcp-link-tools.md)                   |
| [WI-138](work-items/WI-138-links-exit-check.md)                 | Sub-tasks and links end to end, the agents guide, the exit check  | [WS-138](work-specs/WS-138-links-exit-check.md)                 |
| [WI-139](work-items/WI-139-story-points.md)                     | Story points                                                      | [WS-139](work-specs/WS-139-story-points.md)                     |
| [WI-140](work-items/WI-140-sprints-api.md)                      | Sprints in the API                                                | [WS-140](work-specs/WS-140-sprints-api.md)                      |
| [WI-141](work-items/WI-141-tasks-in-sprints.md)                 | Tasks in sprints                                                  | [WS-141](work-specs/WS-141-tasks-in-sprints.md)                 |
| [WI-142](work-items/WI-142-sprint-start-complete.md)            | Starting and completing sprints                                   | [WS-142](work-specs/WS-142-sprint-start-complete.md)            |
| [WI-143](work-items/WI-143-sprint-fields-filter-mcp.md)         | The task's sprint in the UI, the sprint filter, the MCP tool      | [WS-143](work-specs/WS-143-sprint-fields-filter-mcp.md)         |
| [WI-144](work-items/WI-144-sprints-ui.md)                       | Sprints in the UI                                                 | [WS-144](work-specs/WS-144-sprints-ui.md)                       |
| [WI-145](work-items/WI-145-sprint-families.md)                  | Task families stay in one sprint                                  | [WS-145](work-specs/WS-145-sprint-families.md)                  |
| [WI-146](work-items/WI-146-safe-upgrade.md)                     | Upgrades and going back lose no accepted write                    | [WS-146](work-specs/WS-146-safe-upgrade.md)                     |
| [WI-147](work-items/WI-147-restore-rules.md)                    | A restored sub-task follows the sub-task rules                    | [WS-147](work-specs/WS-147-restore-rules.md)                    |
| [WI-148](work-items/WI-148-sprints-live.md)                     | The open sprints follow every change                              | [WS-148](work-specs/WS-148-sprints-live.md)                     |
| [WI-149](work-items/WI-149-sprint-confirmations.md)             | A sprint confirmation does what it said                           | [WS-149](work-specs/WS-149-sprint-confirmations.md)             |
| [WI-150](work-items/WI-150-sprints-exit-check.md)               | WT-10 end-to-end flow, agents guide and exit check                | [WS-150](work-specs/WS-150-sprints-exit-check.md)               |
| [WI-151](work-items/WI-151-field-help.md)                       | Help next to the fields people fill in                            | [WS-151](work-specs/WS-151-field-help.md)                       |
| [WI-152](work-items/WI-152-compose-projects.md)                 | Separate development and production Compose projects              | [WS-152](work-specs/WS-152-compose-projects.md)                 |
| [WI-153](work-items/WI-153-one-version.md)                      | One version, and the release notes                                | [WS-153](work-specs/WS-153-one-version.md)                      |
| [WI-154](work-items/WI-154-claude-setup.md)                     | One Claude Code setup on every device                             | [WS-154](work-specs/WS-154-claude-setup.md)                     |
| [WI-155](work-items/WI-155-facelift.md)                         | A calmer, more colourful facelift                                 | [WS-155](work-specs/WS-155-facelift.md)                         |
| [WI-156](work-items/WI-156-task-page-layout.md)                 | The task page in two columns                                      | [WS-156](work-specs/WS-156-task-page-layout.md)                 |
| [WI-157](work-items/WI-157-skills-workflow.md)                  | The work method of the agent skills                               | [WS-157](work-specs/WS-157-skills-workflow.md)                  |
| [WI-158](work-items/WI-158-route-input.md)                      | Operations take their input from the endpoint contract            | [WS-158](work-specs/WS-158-route-input.md)                      |
| [WI-159](work-items/WI-159-contract-client-core.md)             | The contract client, proved on the board                          | [WS-159](work-specs/WS-159-contract-client-core.md)             |
| [WI-160](work-items/WI-160-ui-contract-client.md)               | The rest of the web UI on the contract client                     | [WS-160](work-specs/WS-160-ui-contract-client.md)               |
| [WI-161](work-items/WI-161-mcp-contract-client.md)              | The MCP server on the contract client                             | [WS-161](work-specs/WS-161-mcp-contract-client.md)              |
| [WI-162](work-items/WI-162-board-sync.md)                       | The board on its own live-sync module                             | [WS-162](work-specs/WS-162-board-sync.md)                       |
| [WI-163](work-items/WI-163-backlog-sync.md)                     | The backlog on the shared live-sync core                          | [WS-163](work-specs/WS-163-backlog-sync.md)                     |
| [WI-164](work-items/WI-164-problem-catalogue-core.md)           | Problem catalogue, derived codes and factories                    | [WS-164](work-specs/WS-164-problem-catalogue-core.md)           |
| [WI-165](work-items/WI-165-problem-catalogue-contracts.md)      | Contracts and OpenAPI list catalogue codes                        | [WS-165](work-specs/WS-165-problem-catalogue-contracts.md)      |
| [WI-166](work-items/WI-166-problem-catalogue-docs.md)           | Doc 0004 and agents guide track the catalogue                     | [WS-166](work-specs/WS-166-problem-catalogue-docs.md)           |
| [WI-167](work-items/WI-167-task-field-catalogue.md)             | One catalogue of task fields, and one task history writer         | [WS-167](work-specs/WS-167-task-field-catalogue.md)             |
| [WI-168](work-items/WI-168-task-change-update.md)               | Task updates decided by the task-change module                    | [WS-168](work-specs/WS-168-task-change-update.md)               |
| [WI-169](work-items/WI-169-task-change-create.md)               | Task creation decided by the task-change module                   | [WS-169](work-specs/WS-169-task-change-create.md)               |
| [WI-170](work-items/WI-170-home-count-up.md)                    | The home counts count up to their number                          | [WS-170](work-specs/WS-170-home-count-up.md)                    |
| [WI-171](work-items/WI-171-avatars.md)                          | Avatars: initials on a colour of their own                        | [WS-171](work-specs/WS-171-avatars.md)                          |
| [WI-172](work-items/WI-172-placement-without-follow.md)         | Sprint placement without the task-change module's copies          | [WS-172](work-specs/WS-172-placement-without-follow.md)         |
| [WI-173](work-items/WI-173-home-dashboard.md)                   | Home page as a personal dashboard                                 | [WS-173](work-specs/WS-173-home-dashboard.md)                   |
| [WI-174](work-items/WI-174-bootstrap.md)                        | One command prepares a checkout                                   | [WS-174](work-specs/WS-174-bootstrap.md)                        |
| [WI-175](work-items/WI-175-worktree-ready.md)                   | A new worktree is ready on its own                                | [WS-175](work-specs/WS-175-worktree-ready.md)                   |
| [WI-176](work-items/WI-176-cloud-session-ready.md)              | A cloud session is ready on its own                               | [WS-176](work-specs/WS-176-cloud-session-ready.md)              |
| [WI-177](work-items/WI-177-shared-launch-config.md)             | A shared preview server configuration                             | [WS-177](work-specs/WS-177-shared-launch-config.md)             |
| [WI-178](work-items/WI-178-shared-agent-skills.md)              | Shared project skills for Codex, Claude Code and Grok Build       | [WS-178](work-specs/WS-178-shared-agent-skills.md)              |
| [WI-179](work-items/WI-179-profile-interface-language.md)       | The profile speaks the interface language                         | [WS-179](work-specs/WS-179-profile-interface-language.md)       |
| [WI-180](work-items/WI-180-signed-out-interface-language.md)    | Sign-in, setup, and the invitation follow the browser             | [WS-180](work-specs/WS-180-signed-out-interface-language.md)    |
| [WI-181](work-items/WI-181-shell-and-home-language.md)          | The shell and the home follow the interface language              | [WS-181](work-specs/WS-181-shell-and-home-language.md)          |
| [WI-182](work-items/WI-182-board-and-backlog-language.md)       | The board and the backlog follow the interface language           | [WS-182](work-specs/WS-182-board-and-backlog-language.md)       |
| [WI-183](work-items/WI-183-task-list-and-filters-language.md)   | The task list and the filters follow the interface language       | [WS-183](work-specs/WS-183-task-list-and-filters-language.md)   |
| [WI-184](work-items/WI-184-task-page-language.md)               | The task page follows the interface language                      | [WS-184](work-specs/WS-184-task-page-language.md)               |
| [WI-185](work-items/WI-185-activity-language.md)                | Activity follows the reader's interface language                  | [WS-185](work-specs/WS-185-activity-language.md)                |
| [WI-186](work-items/WI-186-projects-language.md)                | Projects follow the interface language                            | [WS-186](work-specs/WS-186-projects-language.md)                |
| [WI-187](work-items/WI-187-epics-language.md)                   | Epics follow the interface language                               | [WS-187](work-specs/WS-187-epics-language.md)                   |
| [WI-188](work-items/WI-188-sprints-language.md)                 | Sprints follow the interface language                             | [WS-188](work-specs/WS-188-sprints-language.md)                 |
| [WI-189](work-items/WI-189-people-teams-agents-language.md)     | People, teams, and agents follow the interface language           | [WS-189](work-specs/WS-189-people-teams-agents-language.md)     |
| [WI-190](work-items/WI-190-interface-language-exit.md)          | The interface-language catalog is complete                        | [WS-190](work-specs/WS-190-interface-language-exit.md)          |
| [WI-191](work-items/WI-191-person-sees-symdeck.md)              | A person sees Symdeck                                             | [WS-191](work-specs/WS-191-person-sees-symdeck.md)              |
| [WI-192](work-items/WI-192-agent-tools-and-packages.md)         | An agent sees Symdeck tools, and the packages take the name       | [WS-192](work-specs/WS-192-agent-tools-and-packages.md)         |
| [WI-193](work-items/WI-193-living-record.md)                    | The living record names Symdeck                                   | [WS-193](work-specs/WS-193-living-record.md)                    |
| [WI-194](work-items/WI-194-protect-main-and-tags.md)            | Protect `main` and the release tags                               | [WS-194](work-specs/WS-194-protect-main-and-tags.md)            |
| [WI-195](work-items/WI-195-release-workflow.md)                 | The release workflow and the published image                      | [WS-195](work-specs/WS-195-release-workflow.md)                 |
| [WI-196](work-items/WI-196-releasing.md)                        | Releasing a release                                               | [WS-196](work-specs/WS-196-releasing.md)                        |
| [WI-197](work-items/WI-197-release-first-publish.md)            | The release workflow's first publish                              | [WS-197](work-specs/WS-197-release-first-publish.md)            |
| [WI-198](work-items/WI-198-board-card-overflow.md)              | Board cards stay inside their column                              | [WS-198](work-specs/WS-198-board-card-overflow.md)              |
| [WI-199](work-items/WI-199-project-settings-one-save.md)        | Project settings save with one button                             | [WS-199](work-specs/WS-199-project-settings-one-save.md)        |
| [WI-200](work-items/WI-200-board-done-recent.md)                | A Done column shows its recent tasks                              | [WS-200](work-specs/WS-200-board-done-recent.md)                |
| [WI-201](work-items/WI-201-project-list-tab.md)                 | The project's list stays inside the project                       | [WS-201](work-specs/WS-201-project-list-tab.md)                 |
| [WI-202](work-items/WI-202-interface-language-gaps.md)          | The last English left in a Portuguese interface                   | [WS-202](work-specs/WS-202-interface-language-gaps.md)          |
| [WI-203](work-items/WI-203-one-gate-run-per-machine.md)         | One test run at a time per machine                                | [WS-203](work-specs/WS-203-one-gate-run-per-machine.md)         |
| [WI-204](work-items/WI-204-problem-sentence.md)                 | A problem reads the same on every page                            | [WS-204](work-specs/WS-204-problem-sentence.md)                 |
| [WI-205](work-items/WI-205-sprints-live-sync.md)                | The open sprints follow the board's Live sync                     | [WS-205](work-specs/WS-205-sprints-live-sync.md)                |
| [WI-206](work-items/WI-206-restricted-project-access.md)        | Create and protect restricted projects                            | [WS-206](work-specs/WS-206-restricted-project-access.md)        |
| [WI-207](work-items/WI-207-project-team-grants.md)              | Grant restricted project access through teams                     | [WS-207](work-specs/WS-207-project-team-grants.md)              |
| [WI-208](work-items/WI-208-recover-project-grants.md)           | Recover management of project grants                              | [WS-208](work-specs/WS-208-recover-project-grants.md)           |
| [WI-209](work-items/WI-209-upload-ticket-attachments.md)        | Upload and download ticket attachments                            | [WS-209](work-specs/WS-209-upload-ticket-attachments.md)        |
| [WI-210](work-items/WI-210-remove-and-restore-attachments.md)   | Remove attachments and preserve files through ticket restore      | [WS-210](work-specs/WS-210-remove-and-restore-attachments.md)   |
| [WI-211](work-items/WI-211-export-project.md)                   | Export a complete project                                         | [WS-211](work-specs/WS-211-export-project.md)                   |
| [WI-212](work-items/WI-212-preview-project-import.md)           | Preview a project import                                          | [WS-212](work-specs/WS-212-preview-project-import.md)           |
| [WI-213](work-items/WI-213-import-project.md)                   | Import a complete project                                         | [WS-213](work-specs/WS-213-import-project.md)                   |
| [WI-214](work-items/WI-214-rest-agent-onboarding.md)            | Verify and document REST agent setup                              | [WS-214](work-specs/WS-214-rest-agent-onboarding.md)            |
| [WI-215](work-items/WI-215-mcp-agent-onboarding.md)             | Verify and document Claude Code MCP setup                         | [WS-215](work-specs/WS-215-mcp-agent-onboarding.md)             |
| [WI-216](work-items/WI-216-connect-personal-assistant.md)       | Connect a personal assistant and read assigned tasks              | [WS-216](work-specs/WS-216-connect-personal-assistant.md)       |
| [WI-217](work-items/WI-217-assistant-planning-context.md)       | Read planning context for assigned work                           | [WS-217](work-specs/WS-217-assistant-planning-context.md)       |
| [WI-218](work-items/WI-218-assistant-linked-ticket-summary.md)  | Read summaries of directly linked tickets                         | [WS-218](work-specs/WS-218-assistant-linked-ticket-summary.md)  |
| [WI-219](work-items/WI-219-assistant-update-assigned-tasks.md)  | Update directly assigned tasks as an assistant                    | [WS-219](work-specs/WS-219-assistant-update-assigned-tasks.md)  |
| [WI-220](work-items/WI-220-configure-manager-agent.md)          | Configure a Manager Agent and delegate project settings           | [WS-220](work-specs/WS-220-configure-manager-agent.md)          |
| [WI-221](work-items/WI-221-manager-agent-columns.md)            | Configure project columns through MCP                             | [WS-221](work-specs/WS-221-manager-agent-columns.md)            |
| [WI-222](work-items/WI-222-manager-agent-epics-labels.md)       | Manage epics and labels through MCP                               | [WS-222](work-specs/WS-222-manager-agent-epics-labels.md)       |
| [WI-223](work-items/WI-223-manager-agent-sprints.md)            | Manage sprints through MCP                                        | [WS-223](work-specs/WS-223-manager-agent-sprints.md)            |
| [WI-224](work-items/WI-224-manager-agent-triage.md)             | Manage project triage through MCP                                 | [WS-224](work-specs/WS-224-manager-agent-triage.md)             |
| [WI-225](work-items/WI-225-manager-agent-project-lifecycle.md)  | Archive and reactivate projects through MCP                       | [WS-225](work-specs/WS-225-manager-agent-project-lifecycle.md)  |
| [WI-226](work-items/WI-226-manager-agent-ticket-trash.md)       | Trash and restore tickets through MCP                             | [WS-226](work-specs/WS-226-manager-agent-ticket-trash.md)       |
| [WI-227](work-items/WI-227-hide-board-columns.md)               | Hide and show board columns                                       | [WS-227](work-specs/WS-227-hide-board-columns.md)               |
| [WI-228](work-items/WI-228-redesign-sign-in.md)                 | Improve the sign-in experience                                    | [WS-228](work-specs/WS-228-redesign-sign-in.md)                 |
| [WI-229](work-items/WI-229-redesign-home-dashboard.md)          | Prioritize assigned work on Home                                  | [WS-229](work-specs/WS-229-redesign-home-dashboard.md)          |
| [WI-230](work-items/WI-230-show-board-presence.md)              | Show who is viewing the board                                     | [WS-230](work-specs/WS-230-show-board-presence.md)              |
| [WI-231](work-items/WI-231-e2e-paged-lists.md)                  | Journeys load every page of a paged list                          | [WS-231](work-specs/WS-231-e2e-paged-lists.md)                  |
| [WI-232](work-items/WI-232-declared-problem-codes.md)           | An operation answers only the problem codes its contract declares | [WS-232](work-specs/WS-232-declared-problem-codes.md)           |
| [WI-233](work-items/WI-233-catalog-areas-once.md)               | Each interface-language catalog area is registered once           | [WS-233](work-specs/WS-233-catalog-areas-once.md)               |
| [WI-234](work-items/WI-234-mcp-startup-cause.md)                | A failed MCP start-up names its cause                             | [WS-234](work-specs/WS-234-mcp-startup-cause.md)                |
| [WI-235](work-items/WI-235-own-save-not-a-change.md)            | A save is not announced as someone else's change                  | [WS-235](work-specs/WS-235-own-save-not-a-change.md)            |
| [WI-236](work-items/WI-236-failed-filter-retry.md)              | A failed filter shows nothing, with Retry                         | [WS-236](work-specs/WS-236-failed-filter-retry.md)              |
| [WI-237](work-items/WI-237-failed-sprints-read.md)              | A failed sprints read says so and adds nothing                    | [WS-237](work-specs/WS-237-failed-sprints-read.md)              |
| [WI-238](work-items/WI-238-interrupted-keyboard-drag.md)        | An interrupted keyboard drag releases its hold                    | [WS-238](work-specs/WS-238-interrupted-keyboard-drag.md)        |
| [WI-239](work-items/WI-239-problem-sentences-everywhere.md)     | Seven more screens say the problem in words                       | [WS-239](work-specs/WS-239-problem-sentences-everywhere.md)     |
| [WI-240](work-items/WI-240-sprints-of-thousands-of-tasks.md)    | Sprints of thousands of tasks                                     | [WS-240](work-specs/WS-240-sprints-of-thousands-of-tasks.md)    |
| [WI-241](work-items/WI-241-task-page-newest-reads.md)           | The task page shows its newest reads                              | [WS-241](work-specs/WS-241-task-page-newest-reads.md)           |
| [WI-242](work-items/WI-242-completed-sprints-panel.md)          | The completed-sprints panel follows the person                    | [WS-242](work-specs/WS-242-completed-sprints-panel.md)          |
| [WI-243](work-items/WI-243-project-and-live-sync-reads.md)      | Project settings and live sync apply only newer states            | [WS-243](work-specs/WS-243-project-and-live-sync-reads.md)      |
| [WI-244](work-items/WI-244-upgrade-guide-safe-paths.md)         | The upgrade guide migrates only when asked to                     | [WS-244](work-specs/WS-244-upgrade-guide-safe-paths.md)         |
| [WI-245](work-items/WI-245-health-probe-leaves-no-query.md)     | A health probe leaves no query behind                             | [WS-245](work-specs/WS-245-health-probe-leaves-no-query.md)     |
| [WI-246](work-items/WI-246-revoke-create-on-public.md)          | The runtime role cannot create in `public`                        | [WS-246](work-specs/WS-246-revoke-create-on-public.md)          |
| [WI-247](work-items/WI-247-reserve-work-item.md)                | Create and reserve a work-item in Symdeck                         | [WS-247](work-specs/WS-247-reserve-work-item.md)                |
| [WI-248](work-items/WI-248-resume-work-item.md)                 | Resume a work-item in another session                             | [WS-248](work-specs/WS-248-resume-work-item.md)                 |
| [WI-249](work-items/WI-249-enforce-work-item-reservation.md)    | Require a reservation before implementation                       | [WS-249](work-specs/WS-249-enforce-work-item-reservation.md)    |
| [WI-250](work-items/WI-250-page-rules.md)                       | One set of page rules: widths, empty states, danger               | [WS-250](work-specs/WS-250-page-rules.md)                       |
| [WI-251](work-items/WI-251-refresh-image-pins.md)               | The pinned images are current                                     | [WS-251](work-specs/WS-251-refresh-image-pins.md)               |

## Follow-ups

Deferred decisions that need a work-item before they are acted on.

Product proposals from the owner (2026-12-09), in suggested urgency order:

1. **High — Export and import a complete project.** Give operators a portable copy of
   a project that they can restore for recovery or import into another Symdeck install.
   Preserve project settings, content, history and relationships, and define how imports
   handle version compatibility and map members and teams. This is the highest priority
   because it reduces the risk of losing project data or being unable to move it. See
   [operations and recovery](canonical/0006-operations.md) for whole-install backups.
   Done as WT-24 (WI-211 to WI-213, 2026-12-15).
2. **High — Configure project visibility.** Let each project be visible to all organization
   members or limited to an authorized audience. Define which people or teams can be granted
   access and enforce that visibility across project lists, search, direct links, the API
   and MCP. This is a prerequisite for delegating broad project access to agents. See
   [project permissions](canonical/0003-task-management.md).
3. **High — Attach screenshots and documents to tickets.** Keep visual evidence and
   supporting documentation with the ticket so the assignee can act on it. Define file
   size limits, storage quotas and what happens to files when they are removed. This
   improves everyday triage and needs a scope update before implementation because
   attachments are outside v1. Answered by WT-26 (WI-209 and WI-210, done 2026-12-14).
4. **High — Review first-time agent setup and documentation.** Follow the setup from a
   fresh environment for both the API and MCP paths, from prerequisites and agent creation
   through role, scope and project selection, token setup and a first successful connection
   check. Fix gaps in the [agent guide](agents.md) and [MCP guide](mcp.md), including how
   to recover from common setup failures. Consider a setup wizard if the review shows
   that guided steps would remove recurring blockers. Prioritize this before expanding
   agent capabilities because it affects anyone connecting an agent for the first time.
5. **Medium — Connect a personal agent as a member's assistant.** Let members connect
   their own external agent to see tasks assigned to them and manage tasks on their
   behalf. Scope and revoke its access per member and record the agent as the actor for
   changes it makes. This supports a core Symdeck workflow and needs a clear delegation
   model before members can use it. See [agent identity](canonical/0001-ai-qa-agents-and-triage.md)
   and the [MCP server](canonical/0005-mcp-server.md).
6. **Medium — Add a Manager Agent role and expand the MCP tools.** Let human Managers and
   Admins set up a Manager Agent and delegate most of the management actions available to
   their own role, within the agent's granted permissions and project access. Add MCP tools
   for the permitted operations, such as managing projects, boards and planning. Exclude
   changes to agent settings and credentials and all user administration. Define the allowed
   operations explicitly and audit changes under the agent's identity. See
   [agent permissions](canonical/0001-ai-qa-agents-and-triage.md) and the
   [MCP server](canonical/0005-mcp-server.md).
7. **Medium — Hide and show board columns.** Let people hide selected columns to focus
   on their work and provide a clear way to show them again. Treat this as a display
   preference that keeps the board structure and task statuses intact.
8. **Medium — Redesign the sign-in page and Home dashboard.** Review the experience from
   signing in to finding the next action on Home. Improve the sign-in form's layout,
   accessibility and error feedback. Build on the existing
   [personal dashboard](work-items/WI-173-home-dashboard.md) to make assigned work and
   common actions easier to find. Review both screens on mobile and desktop.
9. **Low — Show who has a board open.** Display the avatars of members who currently
   have that board open, with one avatar per member across tabs and stale presence cleared
   after disconnects. This helps people coordinate while keeping core board work usable
   on its own. See [real-time board sync](canonical/0002-realtime-sync.md).

Product design decisions confirmed by the owner (2026-12-10, from PR #235):

1. **Project import.** Every import creates a new project for recovery or migration.
   If the key already exists at the destination, ask for a different key and preserve
   the relationships between imported tickets. Recovering a whole installation follows
   the existing [operations procedure](canonical/0006-operations.md#8-backup-restore-and-retention).
2. **Project visibility.** Projects can be visible across the organization or restricted.
   Keep existing projects organization-visible. A restricted project requires an access
   grant, and the account's role still determines which operations it may perform.
   Assigning a ticket does not grant access to its project. This revisits the rule in
   [canonical doc 0003](canonical/0003-task-management.md#3-roles-and-permissions).
3. **Attachments.** Start with screenshots and documents uploaded through the web UI by
   people who can edit the ticket. Validate storage limits and who can read the files.
   Agent uploads are a separate decision. This revisits the v1 scope in [AGENTS.md](../AGENTS.md).
4. **Agent onboarding.** Rehearse the API and MCP paths on a fresh install until the person
   can verify the agent's identity and read an authorized project. Fix documentation gaps
   and use the observed blockers to decide whether to build a setup wizard.
5. **Hidden board columns.** Save the preference per person and board. The person can show
   the column again. The shared board structure, ticket statuses and other views are unaffected.
6. **Sign-in and Home redesign.** Start with the journey from opening Symdeck to finding
   the next piece of work. Check whether people can sign in or recover from an error and
   find and open an assigned task on Home.
7. **Board presence.** Show one avatar per person while they have a visible tab or window
   with that board open and connected. Allow a short grace period for reconnection.
8. **Personal assistant ownership.** Members, Managers and Admins can connect and disconnect
   their own external agent and manage its credential. The assistant has a separate account
   tied to the person who configured it. Its account is the actor in task history and the
   audit log.
9. **Personal assistant task scope.** The assistant can read and manage tasks assigned
   directly to its owner in projects that person can access. A team-only assignment does
   not qualify, and access to a task ends when it is reassigned away from the owner.
10. **Manager Agent authority.** A Manager or Admin can set up a Manager Agent tied to
    their account. The agent can act only in explicitly granted projects the owner can
    still access, within its granted permissions and the owner's current role. Losing
    project access or being demoted removes the corresponding authority immediately,
    including for an existing token.
11. **Manager Agent boundary.** MCP management operations cover work and configuration
    in authorized projects. User administration, agent settings and credentials,
    organization settings, and grants of project access remain human operations.
    This includes changes to project visibility and team membership changes that would
    grant project access.
12. **Manager Agent MCP operations.** Keep the existing tools for reading and working on
    tickets. With explicit permissions in granted projects, add operations to edit
    operational project settings, configure columns, manage epics and labels, create,
    start and complete sprints, and update project triage rules. A triage rule may use
    an existing team. Team membership and project visibility remain human operations.
13. **Project lifecycle.** Keep project creation human-only. An agent may archive or
    reactivate an already granted project with a separate permission for those operations.
14. **Ticket removal and restoration.** With a separate permission, the Manager Agent may
    move tickets to the trash and restore them, with both operations recorded in task
    history. Permanent deletion is outside MCP.
15. **Personal assistant planning context.** In addition to assigned tickets and their
    comments and history, the assistant may read the names and states of columns, epics,
    sprints and labels in those projects. This does not grant access to the full board
    or backlog ticket lists.
16. **Personal assistant linked-ticket context.** For a ticket directly linked to an
    assigned ticket, the assistant may read its key, title and status if the owner can
    access the linked ticket's project. The read stops at that link. Descriptions,
    comments, history and further links are outside this context.
17. **Project export content.** Include project data, settings, history and attachments
    when available. Exclude installation credentials and sessions. Preserve internal
    links on import. Identify links to projects outside the export without automatically
    redirecting them to tickets that happen to have the same key at the destination.
18. **Import identity mapping.** Preview how people and teams map to existing accounts
    and teams at the destination. The importer can select a match or leave an unresolved
    task assignment empty. Preserve identifiable historical attribution and create no
    accounts automatically.
19. **Import and export permissions.** Admins and Managers with management access to a
    project can export it. People authorized to create projects can import. Record both
    operations in the audit log.
20. **Restricted project grants.** Human Admins and Managers authorized to manage a
    project can grant access to people and teams. Leaving an authorized team removes
    access through that team while any direct grant remains in effect. Creating a
    project requires an explicit choice between organization-wide and restricted visibility.
21. **Attachment limits and access.** Start with common image and document formats.
    Default to 10 MiB per file and 1 GiB per project, with both limits configurable.
    Show the available quota before upload. People who can read the ticket can download
    its attachments. People who can edit it can remove attachments and free quota.
22. **Onboarding verification paths.** Test the full setup with a REST client and with
    Claude Code as the reference MCP client. Verify a successful first read and recovery
    from an invalid token, insufficient permissions and incorrect configuration.
23. **Personal assistant writes.** Allow comments, edits to working fields such as
    description, priority and due date, and moves between columns or to the backlog
    for directly assigned tasks. People retain task creation, reassignment and removal.
24. **Hidden column controls.** Provide an always-available control to find hidden
    columns and show them again in their shared board order. Keep at least one column visible.
25. **Home dashboard priorities.** Put assigned work and deadlines first. Keep recent
    projects and agent-reported bugs secondary. Judge the redesign by how easily people
    find and open the next ticket they need to work on after signing in.
26. **Board presence audience.** Show avatars only to people viewing the same board who
    have access to its project. Let people hide their own presence. Clear their avatar
    after the agreed grace period when they leave. Keep no visit history.
27. **Import validation and failure.** Validate the file version, contents and storage
    limits before asking for confirmation. Make the project available only after the
    entire import succeeds. Report failures so the person can fix them and retry
    without leaving an incomplete project.
28. **Imported project visibility and grants.** A project restricted at the source
    starts restricted at the destination. The importer explicitly confirms who gets
    access. Mapping an account or team for assignment or history never grants access.
29. **Admin recovery for restricted projects.** An Admin can recover management of
    access grants when a project loses its last authorized Manager. An Admin needs
    an explicit, audited grant to read the project's tickets, attachments or other content.
30. **Attachments on trashed tickets.** Trashing a ticket preserves its attachments
    and their storage usage counts toward the project quota. Restoring the ticket
    makes those attachments available again. Explicit attachment removal frees quota,
    and restoring the ticket does not recover the removed attachment.
31. **Agent suspension after owner deactivation.** Deactivating a person immediately
    suspends their personal assistants and Manager Agents, including calls with
    existing tokens. Reactivating the person requires an explicit reactivation of
    each agent so its projects and permissions can be reviewed first.

Planning gaps found in the review of 2026-11-12. Each needs an owner decision:

- **Answered by WI-065 (2026-11-18): no way back in if the only Admin lost their
  password.** An operator on the server runs `recover-admin --email <admin email>`, which
  prints a one-time link for that Admin (`docs/operations.md`, "Recovering the last Admin").
- **An email can be neither corrected nor freed** once its invitation was accepted. An
  invitation that was never accepted can now be revoked, which frees its email (WI-024).
  Changing the email of an account that has signed in remains undecided.
- **Answered by WT-12 (2026-11-19): no work-track covered production deployment.** The
  image, the example install and `docs/operations.md` (WI-062 to WI-070) answer it: the
  reverse proxy, HTTPS and `Strict-Transport-Security`, `CLIENT_IP_HEADER`, the 512 KiB
  request body, and log contents, access and retention are each a section of the guide.

Other follow-ups:

- **Answered by WI-151 (2026-12-03): help next to the fields people fill in** (asked by the
  owner, 2026-12-02). The fields of WS-151 section 3 have a question-mark button that opens
  a popover saying what the field is for and its rule, built from the validation's own
  constants.
- **The New project dialog's key rule is still written as text** (found in WI-151,
  2026-12-03; WS-151 "Follow-ups"; read, not run). The line under the key ("2 to 10 letters
  and digits, starting with a letter. It never changes.") and the key's error message do not
  use `PROJECT_KEY_MIN_LENGTH` and `PROJECT_KEY_MAX_LENGTH`, so a changed rule would leave
  them wrong. Needs a small work-item.

- **The board can load too slowly after a reload on a cold test server** (WI-098, WS-098
  section 4). Locally, with 4 workers on a freshly started `next start`, `board.spec.ts`'s
  keyboard test failed 4 of 20 at `expect.poll` after `page.reload()`: the board was still
  loading after 5 s (`/api/v1/me` took 2.4 to 3 s). CI never showed it. Needs a work-item
  if it recurs: a warm-up before the suite, or a longer wait after a reload.

- **Answered by WI-113 (2026-11-23): a reorder within one column may not reach an open
  board live** (WI-109, WS-109 "Observation for the owner"). Confirmed: `placeTask`
  (`src/components/board/use-board.ts`) replaced a refreshed card in place when its task
  was still in the same column, so another person's `task.moved` within one column left
  the old order until a reload. A `task.moved` now reads the column again, as WS-048
  section 4 says.

- **Answered by WI-114 (2026-11-23): an epic dated in the year `0000` answered `500`**
  (WI-102, WS-102 question 1). `z.iso.date()` accepts `0000-01-01` and PostgreSQL
  refuses it. `src/lib/schemas/epics.ts` now uses the shared `calendarDateSchema`, so
  that date is a `400`.

- **The Epics page's loading test can miss the loading state** (WI-097, WS-097
  follow-up 1). `src/components/epics/epics-page.test.tsx`, "says it is loading, then shows
  a table...", waits for "Loading epics…", which can be gone before it looks: seen once
  under `--sequence.shuffle`, and with the same seed it passed once and failed once. Needs
  a small work-item if it recurs in CI.

- **Answered by WI-132 (2026-11-26): MCP tools for WT-07's backlog and labels** (WT-07
  question 7). `opanel_get_backlog` and `opanel_list_labels` read them; the existing tools
  already took priority, due date and the backlog move.

- **Answered by WI-132 (2026-11-26): MCP tools for WT-08's search and activity** (WT-08
  question 8). `opanel_search_tasks` wraps `GET /tasks` and `opanel_get_task_activity`
  `GET /tasks/{taskId}/activity`.

- **Answered by WI-128 (2026-11-25): `planning-flow.spec.ts` failed now and then** (found
  in WI-119). The test clicked "Move to board" before the open backlog showed the change
  saved in the other tab, so the move sent a stale version and was refused with `409`, as
  WS-109 designs it. It now waits for the backlog row to show that change, and checks
  that the move answers `200`.

- **Answered by WI-128 (2026-11-25): `live-board.spec.ts:144` failed now and then** (found
  in WI-123). No event was missed: the test started its 2 s on the other board at the
  click, while under load the `DELETE` itself took up to more than 2 s. It now waits for
  the `DELETE` to answer first.

- **An open board needs two reads to show a created, restored or moved task** (found in
  WI-128, 2026-11-25). A thin task event makes the board read the task, then its column,
  one after the other; under load the card shows up to about 2 s after the change
  answered. `live-board.spec.ts` failed on it once in 15 at the configured 4 workers
  ("a task created through the API…") and 1 to 3 in 15 at 6 workers (the restore step).
  Candidate: a task event that names its column, so one read is enough (doc 0002, an event
  contract change). WS-128 has the measurements.

- **Task lists are slow on large installs when no index serves their order** (WI-116 and
  WI-118, accepted by the owner on 2026-11-24). With 50 000 tasks:
  - `GET /projects/{projectId}/tasks` takes about 155 ms for a first page with no filter,
    and up to 209 ms with a filter that keeps most of the board: the board order (the
    column's position, then the task's) comes from two tables (WS-116 "Measurements");
  - `GET /tasks` sorted by `key`, `title`, `priority`, `dueDate` or `created` takes
    180 to 350 ms with no filter (WS-118 "Measurements"); the default `-updated` takes
    17 ms, served by `tasks_updated_idx`.

  In both, every matching task is sorted before the first page. The backlog, selective
  filters and text search stay under 60 ms. Needs a work-item: for example the column's
  position stored on the task for the board, and an index per sort the list view uses
  most, each measured with `scripts/measure-task-search.ts`.

- **Grouping the board by epic** (WT-08 question 6, approved 2026-11-24): WT-08 filters
  the board by epic; grouping it into epic swimlanes, with their own drag and drop and
  keyboard rules, needs its own work-item. Doc 0003 section 4 says so since WI-131
  applied proposal P3. WT-09 leaves grouping by parent out too, for the same reason.

- **Answered by WI-132 (2026-11-26): no MCP tool listed a project's epics** (WI-104,
  WS-104 question 2). `opanel_list_epics` wraps `GET /projects/{projectId}/epics`.

- **Agents cannot apply labels in v1** (WT-07 question 5): no agent scope holds
  `labels:write`. If a worker agent needs it, amend doc 0001 section 3 first.

- **Answered by WI-141 (2026-11-27): agent-filed bugs go to the top of the backlog in
  sprint projects** (doc 0003 section 13, question 1; WT-06 decision 7). `placeNewBug`
  answers the top of the backlog, unscheduled, in a project with sprints, and the first
  column otherwise (WS-141 deviation 3).

- Send one real PostHog error-tracking alert, with a body from `addons/posthog/bodies/`, to
  a local Opanel through a tunnel, and record the answer in WS-093 (the manual check of
  WS-093 section 4, deferred by the owner on 2026-11-20: no PostHog project yet).

- **Answered by WI-084 (2026-11-19):** `tests/e2e/agents.spec.ts`, "a Manager has neither
  the Agents link nor the page", counted every link whose name contains "Agents" (found in
  WI-081). It now looks at the sidebar only.

- `bug_reports` grows with every report, repeats included (WT-06 question 6, WS-089). Add
  it to the tables that grow in `docs/operations.md`, and let `maintenance` thin old
  repeats if installs need it.

- **Answered by WI-095 (2026-11-21): let end-to-end runs choose their port and database**
  (found in WI-072). `E2E_PORT` and `E2E_DATABASE_URL` are set per worktree, and
  `playwright.config.ts` refuses a port already in use.

- Lower findings of the development-flow review of 2026-11-20, each needing a work-item:
  - D08: most service SQL is raw `sql` strings (185 calls against 64 query-builder
    calls) with hand-written row types, so a renamed column passes `tsc` and fails only
    in integration tests. Prefer the Drizzle builder, or `${table.column}`, in new code.
  - D09: `AGENTS.md` section 3 says only services import the DB client, but
    `src/server/auth/auth.ts`, `src/server/auth/authenticate.ts` and the health route do.
    Write the exception down or move the code (hard rule 11).
  - D10: shared helpers copied across files: `ISO_MS` in 9 services; `failure`,
    `withCookie` and `cookieFor` in 8 to 18 integration test files.
  - D11: deleting a column moves its tasks with two queries per task
    (`columns.ts:338-350`); a token request makes five sequential queries, repeated on
    every SSE heartbeat (`authenticate.ts:99-130`).
  - D12: `pnpm lint` takes about 120 s locally (measure the type-aware rules with
    `TIMING=1`, try `--cache`), and each end-to-end run does a full `next build`.

- **Answered in part by WI-146 (2026-11-30): rehearse a real upgrade** (WS-068 question 4,
  WS-070). The image workflow's "Upgrade rehearsal" job upgrades an install of an earlier
  revision with `docs/operations.md`'s commands and goes back (`scripts/rehearse-upgrade.sh`).
  An upgrade from one tagged release to the next is WT-15's `1.0.0-rc.1` to `1.0.0` step.

- Give WS-009, WS-010 and WS-012 the "Implementation record" and "Deviations" sections that
  every other finished work-spec has (audit of 2026-11-13). Format only.

- **Answered by WI-103 (2026-11-22): make `pnpm typecheck` independent of a stale
  `.next` directory.** `pnpm typecheck` runs `next typegen` before `tsc --noEmit`.
- The activity timeline (WT-08) returns each event's actor as `AccountRef` and renders it
  with `AccountName`, so agents carry the "Agent" badge there too (WS-074 section 6). The
  reporter of a bug report (WT-06) is the task's `reporter`, already an `AccountRef`.
- Add a browsable API documentation page once there are real endpoints (see WS-006).
- **Answered by WI-129 (2026-11-25): the shared `destructive` style lacked contrast** (found
  by axe in WI-035). Its text uses the new `--destructive-strong` token, so buttons, menu
  items and badges pass 4.5:1 in both themes, at rest and on hover. "Disable agent",
  "Delete team" and "Archive project" use `destructive` again.
- **Answered by WI-083 (2026-11-19): document every `409` of the operations that check
  `version`** (WS-036, question 4). The six versioned writes document `anyOf` their
  version conflict and `Problem`, and name each other code they answer.
- **Answered by WI-129 (2026-11-25): the project settings dialogs dropped the focus on
  close** (seen while checking WI-037). Every settings dialog returns it to the button that
  opened it, or to "Add column" or "Add label" when that button is gone. The same gap
  outside the settings is its own follow-up below.
- **Done (2026-12-12): the seven superseded remote branches are deleted**
  (`claude/wi-038-task-detail`, `claude/wi-038-task-detail-spec`,
  `claude/wi-041-security-headers`, `claude/wi-042-safe-error-logging`,
  `claude/wi-043-setup-refuses-before-hashing` and its `-v2`, and
  `claude/wi-044-request-body-limit`; owner's decisions in WS-038, WS-042 to WS-044).
- Upgrade drizzle-kit to 1.0 once it is stable (it drops the deprecated `@esbuild-kit`
  packages), then delete the esbuild override in `pnpm-workspace.yaml` (WS-053,
  question 2).
- `pnpm audit` without `--prod` reports GHSA-g3hv-75wg-m249 (`minimatch`, a denial of
  service, under `eslint`), a development dependency (found in WI-053). Decide whether
  development advisories are audited too.
- Create the first Admin through a command run on the server instead of the public setup
  page, a candidate for the production deployment track (WS-055, question 3). It belongs
  with the last-Admin recovery command above.
- Upgrade Node.js from 22 to 24 LTS (`engines`, `.nvmrc`, `@types/node`, CI).
- **Answered by WI-127 (2026-11-25): the Node.js base image pin of the `Dockerfile` was
  stale** (found in WI-126). The `Dockerfile` now pins
  `node:22-bookworm-slim@sha256:be979e55…` (Node.js 22.23.5), rehearsed by the
  `Production image` workflow, so `scripts/check-image-pins.ts` finds every pin current; a
  test fails if the image's Node.js major version differs from `.nvmrc`.
- Upgrade pnpm from 10 to 12 (`packageManager`, CI).
- Upgrade Playwright from 1.63.0 to the latest release (see WS-007).
- Add Firefox and WebKit to the end-to-end tests once there is real UI to protect.
- Return from TypeScript 6.0 to 7 once `typescript-eslint` supports it (see WS-002).
- **Answered by WI-080 (2026-11-19): the People page could show an account twice.** An
  invitation finished while the first page loaded was appended by a handler that still saw
  no cursor, and "Load more" returned it again (audit finding B02). Every paged list now
  shows each item once (`usePagedList`), and `people.spec.ts` reproduces the race.

Lower findings of the audit of 2026-11-19, each to become a work-item when the owner
chooses. B01 to B05 are WI-079 to WI-083.

- B06: answered by WI-124 (2026-11-25): the event stream's heartbeat checks the session
  without extending it (`disableRefresh`); requests a person makes still extend it, and
  revocation, expiry and loss of permission still end the stream.
- B07: answered by WI-125 (2026-11-25): with `CLIENT_IP_HEADER` set, each client address
  (an IPv6 one per `/64`) may fail API token authentication 30 times a minute; past that
  its token requests answer `429` with `Retry-After` before any token lookup. Without the
  header there is no such limit, and the start-up warning says so. The example Caddyfile
  is unchanged (its standard build has no rate limiter).
- B08 (owner decision): an Admin can issue a reset link for another, active Admin and sign
  in as them. It is audited (`account.reset_link_created` with the issuer as actor).
  Decide whether the API should refuse Admin targets, leaving `recover-admin` as the way.
- B09: answered by WI-126 (2026-11-25): the example install's database is
  `postgres:18-alpine` pinned by digest (PostgreSQL 18.7), and a test fails on any pulled
  image without one; `compose.yaml` keeps the tag floating on purpose. `docs/operations.md`
  says how to update it ("Updating PostgreSQL"), and a weekly check of the audit workflow
  fails once a pinned tag moves.
- B10: `engines.node` is `>=22` but CI, `.nvmrc` and the image use 22, and Node 25 no
  longer bundles corepack, which the `Dockerfile` uses. Narrow it to `^22` until the
  Node 24 upgrade above.
- B11: fixed waits in tests: `settle()` in `tests/e2e/board.spec.ts` waits 200 ms, and
  `scripts/smoke-production.sh` uses `sleep 1` with second-precision `logs --since`. Wait
  on a condition instead. CI also retries end-to-end tests once without reporting flaky
  ones (`playwright.config.ts`).
- B12: `eslint.config.mjs` does not ignore `playwright-report/`, `test-results/` and
  `blob-report/`.
- B13: answered by WI-246 (2026-12-13): migration `0035` revokes `CREATE` on `public` from
  `PUBLIC`. Migration `0014_runtime_role.sql` relied on PostgreSQL 15 or later not granting it.
- B14: answered by WI-083 (2026-11-19): `docs/agents.md` lists `409 account_inactive` and
  `429 too_many_streams`, and doc 0004 sections 4 to 6 are corrected.
- B15: the version check is answered by WI-123 (2026-11-25): the frame keeps the newest
  project version, whichever answer arrives last. Still open: the board shows no "paused"
  banner while the browser retries the stream on its own (`use-project-events.ts`).
- Answered by WI-123 (2026-11-25): a card refresh already in flight when a drag starts
  could change the board under the drag (WS-082, question 3). Results that return during a
  drag or a move are now fetched again once it ends.
- B16: a local run of `pnpm test` fails when another PostgreSQL holds port 5432: the
  Compose file honours `OPANEL_DB_PORT` but `.env.test` always names 5432. Belongs with the
  `E2E_PORT` follow-up above.

Optimisations found by the same audit, none urgent:

- Board: nothing is memoised and the React Compiler is off, so every cross-column
  `onDragOver` re-renders every card; the first load is a waterfall (project, then the
  stream, then columns and task pages in turn); `react-markdown` loads eagerly.
- Database: `listTasks` orders across a join and cannot use an index; no index on
  `tasks.deleted_by` (`tasks.reporter_account_id` has one since WI-116), `task_events.actor_account_id`,
  `comments.author_account_id`, `credentials.account_id`, `sessions.expires_at`; each task
  write runs the six-join task select two or three times.
- Position keys grow by a character about every six moves into the same gap and are never
  renumbered. A board cursor carries two positions and must fit the `cursor` parameter
  (2048 characters since WI-081), so after several thousand such moves "Load more" on that
  column fails with `400` (WS-081, question 3).
- CI: Playwright browsers and `.next/cache` are not cached; the image build has no
  BuildKit cache. (The serial job is answered by WI-103: static checks, Vitest and
  end-to-end run as parallel jobs.)
- **Dialogs outside the project settings drop the focus on close** (found in WI-129,
  2026-11-25; WS-129, question 2). Opened without a `DialogTrigger` and with no
  `onCloseAutoFocus`: the People page's confirmations and its link dialog
  (`people-page.tsx`, `link-dialog.tsx`, opened from a row's menu), a team's "Delete team"
  confirmation (`team-page.tsx`) and an agent's confirmations (`agent-detail.tsx`). Needs a
  work-item, which also decides where the focus goes after a menu item opened the dialog.
- **Dialog animations ignore reduced motion** (found in WI-129, 2026-11-25; WS-129, question
  5). `tw-animate-css` 1.4.0 has no `prefers-reduced-motion` rule, so every dialog's fade
  and zoom (100 ms) runs when the person asks for reduced motion.
- **`mcp/e2e/write-tools.spec.ts` fails now and then** (found in WI-129, 2026-11-25). Once in
  a full run the task history came back as `field_changed`, `created` instead of `created`,
  `field_changed`; alone, 10 of 10 passed. The check orders by `created_at, id`
  (`mcp/e2e/agent.ts`), and `id` is an increasing identity, so the `field_changed` event was
  stored with an earlier `created_at` than the `created` one, although the update was sent
  after the create answered. Both take `now()`, the start of their transaction. Needs a
  work-item: find how that happens, rather than changing the order of the check.
- **`tests/e2e/search-flow.spec.ts` can read the sort too early** (found in WI-135,
  2026-11-26; WS-135 implementation record). It failed once in a full run and passed on two
  runs alone. It reads the URL's `sort` right after its two "Sort by Priority" clicks, and
  the rows it waits for were already in that order under the default sort, so the read can
  come before the second click lands. Needs a small work-item: wait with
  `expect(page).toHaveURL(/sort=-priority/)` before reading.
- **The "Set parent" dialog's results likely fail axe's `target-size` rule** (found in
  WI-136, 2026-11-27; WS-136 deviation 4). Its result buttons are `h-auto` with no padding,
  as the "Add link" dialog's were before WS-136's accessibility check made them `min-h-8
py-1.5`. WS-135's check never opened that dialog. Needs a small work-item: the same
  classes in `parent-field.tsx` and an accessibility check with the dialog open.

- **Answered by WI-147 (2026-12-01): restoring a sub-task rechecked none of WT-09's rules**
  (found in WI-145, 2026-11-30). A restored sub-task comes back under its parent, with the
  parent's epic, only where those rules hold, and otherwise as a normal task, in every
  project. Data that already broke them is not repaired (WS-147 question 3).

- **Tests that failed while WI-145's gate ran** (2026-11-30; WS-145's implementation record
  has the runs). None runs code that WI-145 changed, and each needs a small work-item:
  - `live-board.spec.ts:96` took about 0.1 s more than its 2 s, with a slow server; why it
    was slow is not known. Under load it failed 5 times in 25, on the branch and on `main`
    alike. See also "An open board needs two reads";
  - `live-board.spec.ts:169` got `ECONNRESET` on a connection idle for 6 s, likely closed by
    the server's keep-alive at that moment;
  - `bug-reports.integration.test.ts:249` orders two tasks by `updated_at`, and the
    PostgreSQL container's clock was measured stepping back about 0.18 s every 30 s; likely
    the cause, not caught in that run;
  - `scripts/docs-index.test.ts` timed out at its 5 s on a busy machine (WI-146).

- **Answered by WI-244 (2026-12-13): a `run --rm app` command migrates first** (found in WI-146, 2026-11-30, by running it).
  `maintenance` and `recover-admin` depend on `migrate`, so after a new image is built one
  scheduled `maintenance` run migrates the database, with the old app still running. WI-146
  has the operator pause them during an upgrade. Candidate: `--no-deps` in both commands of
  `docs/operations.md`, and what installs with the old crontab line should do.

- **Answered by WI-244 (2026-12-13): the upgrade guide does not name a new version that never starts** (found reviewing
  WI-146, 2026-11-30; read, not run). "Going back" in `docs/operations.md` covers a failed
  `migrate` and a new version that "has started". When `migrate` succeeded and the app then
  does not start, the database is migrated, so going back is the second case, the restore.
  Needs a sentence in the guide and a step in `scripts/rehearse-upgrade.sh`.

- **A board or backlog may keep its events held after a drag it never ends** (found in
  WI-148, 2026-12-01; WS-148 "Follow-ups"; read, not run). `useBoard` and `useBacklog` keep
  their own `hold` on when the drag's `DndContext` unmounts during it, for example when
  someone archives the project. The sprints' hold is released since WI-148.

The rest of the independent audits of 2026-11-28 and 2026-11-30 (reports kept by the
owner, not in the repo), as checked on 2026-12-01 against `448c2c5`. A2, A3 and N3 were
answered by WI-148, and N1, N2 and N6 are WI-149. Each needs a work-item, after WT-10 item
G unless marked:

- **Failures that show nothing, or the wrong thing** (A6, N4, N5, N7, N9). A failed filter
  read keeps the previous results under the new filter, with no notice and no Retry
  (reproduced). A keyboard drag interrupted by a failed read or a completion keeps events
  held until Escape. Typing a sprint's name before its defaults arrive leaves the dates
  empty, and a failed read proposes "Sprint 1" with no notice. With no active sprint and a
  failed sprints read, the board shows columns and "Add task" (WS-144 question 1 wants the
  opposite). WI-148 answered the part of N4 for a later sprints read. Owner decision: a
  failed filter empties the list with Retry (recommended), or keeps the old one with a
  notice.
- **Sprints of thousands of tasks** (triaged as WI-240, 2026-12-13; done 2026-12-13). A start or a completion that moves about 5 600 tasks
  exceeds the driver's 65 534 bound parameters in one history insert and rolls back
  (reproduced). Frozen point totals are `numeric(7,1)` and overflow at 1 000 000 points
  (reproduced, error 22003). Completion copies family arrays as it appends, under the
  project lock (read). Owner decision: before item G if sprints of thousands of tasks are
  expected; widening the column is a migration.
- **Operations** (D2, D4, N10). D1 is answered by WI-152 (2026-12-03): development is the
  Compose project `opanel-dev`, the example install keeps `opanel`, and `CONTRIBUTING.md`
  says how to move or drop a development volume from before. The smoke and rehearsal scripts share project names, ports and the
  `opanel-app:local` tag, so two runs at once collide. `pg_isready` checks the socket, which
  PostgreSQL's first-volume initialisation server also answers, before `migrate` connects
  over TCP. "Updating PostgreSQL" in `docs/operations.md` backs up while the app runs and,
  on failure, restores that backup, losing the writes accepted meanwhile.
- **CI** (D6 to D9; D5 was closed by WI-194 on 2026-12-07, which protects `main`).
  CI accepts an edit to an applied migration's SQL when the journal and snapshot do not
  change. A flaky pass uploads no report. The PostHog add-on job installs a browser it does
  not use. The image workflow's paths omit `postcss.config.mjs`, and the audit workflow's omit itself, its script and the MCP manifest.
- **Answered by WT-34 (2026-12-13): small, read-only screens** (A1, N8, A10, and the 2026-11-28 audit's viewer name). The
  completed-sprints panel reopens after being closed when a late answer arrives, and does
  not follow a new completion. An open task's sprint options have no guard against an older
  answer and are not read again on reconnect. A Viewer's open task keeps the old sprint name
  after a rename.
- **Activity and health.** An older activity read can replace a newer one or a comment
  just added, every event reads all loaded pages, and the comments-only empty state shows
  before older pages are read (answered by WI-241, 2026-12-13). A health probe's database
  query outlives its deadline, so probes pile up during a slow database (answered by WI-245,
  2026-12-13).
- **Answered by WI-150 (2026-12-02): the MCP and agents' texts.** `opanel_submit_bug_report`,
  `opanel_create_task` and `docs/agents.md` say where a new task or bug goes with sprints
  and without.
- **Accepted for now:** completed sprints read whole (A4, WS-144 question 3), the backlog's
  menus computed for every row (A5, 7 ms for 1 000 tasks in Node), boards and backlogs read
  whole (A7, WT-03 decision 11), and writes between the stop and the check after `up -d`
  (A8, WS-146 section 4). The ESLint part of A9 is B12; its Prettier part was wrong.

From the review of the board UI of 2026-11-23 (WI-111, WS-111 section 4), none urgent:

- The board's horizontal scrollbar sits below its longest column, often off screen.
  Columns could scroll on their own inside a board sized to the window.
- Nothing shows that dragging is paused while a move is saved: cards keep the grab cursor.
- At phone width the board does not snap to whole columns (`snap-x` on the board,
  `snap-start` on columns).
- A column's category badge often repeats its name and pushes the task count onto a
  second line.
- Answered by WI-129 (2026-11-25): the loading skeleton pulsed under reduced motion. It
  uses `motion-safe:animate-pulse`.

Findings of the independent audit of 2026-11-24 (of `9424427`, now on `main`; C01 to C06
are its A01 to A06), each needing a work-item. It also found B06, B07, B09 and B15 above still present, and D11's
per-task column cleanup.

- C01: answered by WI-121 (2026-11-24): a `GET /tasks` cursor whose `created`,
  `updated` or `dueDate` value is no real instant or calendar date is a `400` naming
  `cursor`, not a `500`; the sort keys use the shared rules of WI-051 and WI-114.
- C02 to C04: answered by WI-123 (2026-11-25). The frame reads the project again on
  reconnect and keeps its newest version; a column read that a newer change overtook is
  read again; loads show one card per task.
- C05: answered by WI-122 (2026-11-25): the three task lists read no description; a
  100-task page of 50 000-character descriptions reads about 80 000 characters instead of
  about 5.1 million (WS-122 "Implementation record").
- C06: answered by WI-124 (2026-11-25): a heartbeat counts against the 64 KiB a reader may
  leave unread, as events do (no chunk is queued past it), and one heartbeat check runs at
  a time.

From WI-158 (route input from the endpoint contract, 2026-12-03; WS-158 "Follow-ups"):

- Type a handler's response against its contract's declared responses (WS-158 decision 11).
- The six operations that list their own `400` and declare no query do not say that a
  query parameter is refused; their descriptions, or the generator, could add it.
- Retro: `/code-review main` used a stale local `main`; the `code-review` skill could fetch
  and use `origin/<ref>` when the remote is ahead.
- Retro: e2e run alongside review agents failed `live-board.spec.ts` from load; the build
  flow could run e2e only after review agents finish.

From WI-159 (the contract client, proved on the board, 2026-12-04; WS-159 "Follow-ups"):

- Retro: a track decision that claims something of every existing contract (WT-17
  decision 3, "one `2xx` per contract") was false for one operation and stopped the item
  for the owner; `to-spec` could have such a claim checked by a one-off script over the
  contracts, its result quoted in the track.
- Retro: `/code-review` against `main` again reviewed a stale local `main` (34 commits
  behind), as in WI-158; the `code-review` skill could fetch and use `origin/<branch>`.
- WI-161: the path guard cannot see the MCP tools' relative paths (`/projects/…`) until
  WI-161 removes the MCP client's `get`, `send` and `remove`; until then an unknown code
  through them is `unexpected_response`, not `unknown_problem`. WI-161 also names the
  contract client in doc 0005's package boundary.
- WI-160: once every web UI call goes through the contract client, the old client helpers
  go and `ApiFailure`'s six positional parameters can become one object.
- `live-board.spec.ts` (the known load failure) and `search-flow.spec.ts` (new: the list's
  sort in the URL) each failed once in a full end-to-end run and passed alone.

From WI-160 (the rest of the web UI on the contract client, 2026-12-04; WS-160
"Follow-ups"):

- Retro: a guard against hand-written conflict parsers: six existed where the track
  counted four; a check in the style of the hand-written-path guard could fail on
  `failure.body` read outside the API client, keeping `conflictCurrent` the one way.
- Retro: under a full `pnpm test`, one to three tests time out at 5 s each run and pass
  alone; the `ui` and integration projects could get a longer `testTimeout`, or fewer
  workers.
- Retro: `pnpm lint:fix` on a fresh worktree removes needed `as Route` casts because the
  route types are not generated yet; it could generate them first, as `typecheck` does.
- The forms share their failure handling by copy: `waitMessage(retryAfter)` three times
  and one status cascade in the four auth forms; one helper beside `ApiFailure` could hold
  both. It predates WI-160.

From WI-161 (the MCP server on the contract client, 2026-12-04; WS-161 "Follow-ups"):

- The board keeps its own cursor loop beside `everyPage` for its `MAX_BOARD_PAGES` guard;
  an every-page helper with a page limit would remove it.
- Retro: duplicate imports from one module passed lint; `no-duplicate-imports` (or
  `import/no-duplicates`) would make them a lint error.
- Answered by WI-203 (2026-12-09): with several sessions running their gates at once,
  `pnpm test` and `pnpm test:e2e` failed in different places each run and passed alone.
  Both now take one lock per machine (`scripts/machine-lock.ts`) and queue.
- Retro: a fresh worktree has no `node_modules`, and `npx prettier` then used a global
  Prettier; CONTRIBUTING's "Several worktrees at once" could say to run
  `corepack pnpm install` first.

From WI-162 (the board on its own live-sync module, 2026-12-04; WS-162 "Follow-ups"):

- Retro: a 0 ms timer created inside a fake-timer tick lands 1 ms ahead, which the page
  tests' `pass(0)` steps do not expect; a note beside `pass`, or a shared helper that
  advances by 1 ms, would spare the next store-backed hook the diagnosis.
- Retro: test names in a work-spec's test plan drifted from the tests (six found in
  review); a check that each test the table names exists in the file it names would
  catch it.
- Retro: the whole e2e suite still loses a test to load (`links.spec.ts` here), as WI-160
  recorded for `pnpm test`.

From WI-163 (the backlog on the shared live-sync core, 2026-12-04; WS-163 "Follow-ups"):

- A failed column read or task-page placement after the view is detached still starts a
  load: the core's `place(...).catch(() => reload())` and the board's `flushStale` do not
  check `isAttached()` (review; read, not run). A one-line check in both.
- Retro: a check that a `Done` work-spec has a filled "Implementation record";
  `scripts/docs-index.test.ts` already reads every work-spec's status.
- Retro: test-plan names drifted again (WI-162's follow-up); the check proposed there
  would catch both cases.
- Retro: scripts that rewrite files on Windows write CRLF; the local test-environment
  notes could say to write with `newline=''` or use the editor tools.

From WI-169 (task creation decided by the task-change module, 2026-12-05; WS-169
"Follow-ups"). Follow-up 1 is done by WI-172.

- Retro: name the test database URL in a session's brief; `vitest.integration.global.ts`
  could also name `DATABASE_URL` when authentication fails (`28P01`).
- Retro: while writing a spec that removes a name, read the previous item's tests for it,
  so a test it pins is raised with the owner then.

From WI-172 (sprint placement without the task-change module's copies, 2026-12-05; WS-172
"Follow-ups"):

- Retro: a bare `docker compose up -d` recreated the shared database container on 5432,
  where a native PostgreSQL may already listen, and took it down for every worktree. A
  `pnpm db:up` that reads the port from a gitignored machine setting, used by `AGENTS.md`
  and `CONTRIBUTING.md` in place of the bare command.
- Retro: `CONTRIBUTING.md`'s worktree section could say to run
  `corepack pnpm install --frozen-lockfile` first in a fresh worktree.
- Retro: one integration file whose path has `[taskId]` cannot be run by path (Vitest
  reads the brackets as a pattern); `pnpm vitest run --project integration <substring> -t
<name>` works. One line in `CONTRIBUTING.md`'s test section.
- Retro: a work-spec named callers from memory, not a search (WS-172 Deviations).
  `/to-spec` or `/implement` could ask that each caller be named from a search.

From WI-174 (the bootstrap command, 2026-12-05; found by the coordinator re-running
`pnpm test` on the merged branch, Windows, port 5433):

- A local `pnpm test` on Windows fails intermittently in the integration project: two runs
  on the same commit failed 52 and then 10 tests, in different files each time
  (`sprint-start-complete`, `task-move`, `tasks/[taskId]` route, `audit`,
  `route-failed-token`, `event-stream`). The causes are 5 s test timeouts, PostgreSQL
  deadlocks (`40P01`) in the per-test cleanup's `delete from "projects"` and
  `delete from "columns"`, and one `CONNECTION_ENDED`. CI on Ubuntu passes. A run took
  about 12 minutes (286 files, one worker started per file). Needs a work-item: make the
  cleanup deadlock-free (one statement, or a fixed lock order) and decide the local
  timeout and worker count, or measure the cost of `isolate: false`.

From the retro of the coordinator session of 2026-12-05 (WI-165 to WI-172, run by the
owner), most severe first:

- Automated check: merged items kept `Approved` or `In progress` (WI-154, WI-157,
  WI-174, WI-177, WI-178, fixed in `e6cce11`). A rule in `scripts/docs-index.test.ts`:
  every `WI-NNN` with a line in `CHANGELOG.md` has its work-item and work-spec `Done` or
  `Superseded`. It would have caught WI-174, WI-177 and WI-178; WI-154 and WI-157 have no
  changelog line.
- Owner decision: `/retro` has `disable-model-invocation: true`, so a session cannot run
  it, yet `AGENTS.md` section 7 requires it (WI-157 and WI-165 left it pending). Either
  let `/implement` invoke it, or say in section 7 that the owner runs it.
- Navigation: `.claude/skills/implement/SKILL.md` ends at `code-review`. Its ship steps
  are missing (changelog line, statuses `Done`, the gate after taking `main` in,
  `/retro`, the `/pr` body, stop unmerged), so every brief repeated them by hand, and
  items built without such a brief left their statuses behind.
- Process, in the same skill: a gate record reached `main` after the merge three times
  (WI-165, WI-166, WI-170, each by a cherry-pick), and a rebase of an open PR needed a
  force-push, which was refused. The pull request opens last, with the record complete;
  once it is open, `main` comes in by merge (section 8 allows it); a record written
  after the merge goes to `main` as one docs-only commit.
- Infrastructure: test databases are already per worktree (WI-095,
  `worktreeDatabaseUrl`). When several sessions run full `pnpm test` suites at once on one
  machine and one PostgreSQL, the integration tests' 5 s timeouts trip, even on `main`
  (most recent gate records show them). Answered by WI-203 (2026-12-09): the shared lock,
  taken by `pnpm test`'s integration project and by `pnpm test:e2e`.

From WI-175 (a new worktree is ready on its own, 2026-12-06; WS-175 "Follow-ups"):

- Confirm the session-start hook in a real new desktop worktree once WI-175 is on `main`:
  the first worktree session should start with `.env`, `.env.test.local` and the hook's
  summary in its context. Record it in doc 0009 section 4.
- Owner decision: the shared settings still allow `Bash(docker compose up -d)` (WS-154),
  the command that recreated the shared container on 2026-12-05. Replace it with
  `Bash(node --run bootstrap)` and `Bash(node --run bootstrap *)`?
- The main checkout's `.env` predates WI-174 and has no `OPANEL_DB_PORT`, so every
  worktree that copies it warns. Add `OPANEL_DB_PORT=5433` by hand; reading the port from
  `DATABASE_URL` is WS-174's first follow-up.
- Retro: a script's entry guard `import.meta.url === pathToFileURL(process.argv[1]).href`
  is false on Windows for a lowercase drive, an 8.3 name or a junction, and the script
  silently does nothing. A `scripts/*.test.ts` check: every script a hook or
  `package.json` runs is a `.mjs` shim or calls `main` unconditionally.
- Retro: a session could not list processes to see whether another worktree's e2e run is
  active; the listening ports (3100, 3200, 20000 to 21999) answered. A
  `node --run e2e:busy` script, or a CONTRIBUTING line naming the ports.
- Retro: edits that contain backslashes belong in the Edit or Write tools, not a shell
  heredoc (six calls repaired a `\r?\n`). One line in `docs/agents/`.

From WI-179 (the profile speaks the interface language, 2026-12-06; WS-179
"Follow-ups"):

- Two load-timing flakes, each failed once under load and passed alone:
  `rate-limit.integration.test.ts` "allows up to max, then refuses…" can see a
  `retryAfterSeconds` of 901 for a 900 s window, and `docs-index.test.ts` "lists every doc
  once…" runs near its 5 s timeout.
- The language list sits in `INTERFACE_LANGUAGES`, the check constraint and the
  migration; a third language (a canonical doc change first) changes all three.
- The interface follows a language change on `visibilitychange`, not `focus` (WT-22
  decision 4): two visible windows side by side do not follow until one is hidden and
  shown.
- Retro: a schema test that fails when a column named in a `check(... in (...))` is
  nullable and the check does not say `is not null` (WS-179 deviation 1 cost a red run).
- Retro: CONTRIBUTING "Database roles and migrations" could say that regenerating a
  migration the worktree's test database already applied needs `pnpm test:db:drop`.
- Retro: `pnpm db:generate` in a worktree needs `DATABASE_URL`, `BETTER_AUTH_SECRET` and
  `APP_URL` in the shell, since it validates the whole environment. Say so in
  CONTRIBUTING, or let `drizzle.config.ts` read only `DATABASE_URL`.

From WI-180, WI-181 and WI-182 (WT-22, 2026-12-06; the "Follow-ups" of WS-180 to
WS-182):

- Answered by WT-22 (2026-12-07): the field help boxes read the catalog
  (`fieldHelpText(language, field)`, `src/lib/i18n/messages/field-help.ts`).
- Signed-out pages no item owns (Next's default not-found, for example) get `<html lang>`
  from the cookie or `Accept-Language` while their copy is English, against doc 0010
  decision 10.
- Answered by WT-22 (2026-12-07): the sidebar's toggle is named from the catalog
  (`shell.sidebar.toggle`), with no English hidden text left.
- Answered by WT-22 (2026-12-07): `TYPE_LABELS`, `PRIORITY_LABELS`, `SEVERITY_LABELS` and
  `CATEGORY_LABELS` are deleted; the `*_KEYS` maps remain.
- A status message already shown stays in the language it was written in until the next
  one replaces it.
- Retro (all three items): parallel worktrees share one CPU and one test database
  (`opanel_test`, written by bootstrap into every `.env.test.local`). Full `pnpm test`
  runs failed from 28 to 83 tests on timeouts and deadlocks in code the item never
  touched, and gates took several runs. Answered by WI-203 (2026-12-09): `pnpm test` and
  `pnpm test:e2e` take one lock per machine and wait with a message.
- Answered by WI-233 (2026-12-11): `messages/index.ts` registers each catalog area once.
- Retro: a component several parallel items touch (`DueDateText`, the priority, type,
  severity and category words) had no owner until two sessions settled it by message.
  `/to-tickets` could name, in the work-items' Notes, which item owns each shared
  component.
- Retro: one way for a translated sentence to carry markup. WI-180's `SignedOutPage`
  takes `codes`; WS-179 "What later items reuse" should name it if links or emphasis need
  the same.
- Retro: `pnpm lint` took 6 to 15 minutes under load to report what `eslint --fix` on the
  changed files fixes in seconds. A CONTRIBUTING line, or a lint-staged pre-commit hook.
- Retro: Python on Windows writes CRLF in text mode; "write with `newline=''`" in
  CONTRIBUTING, or an `.editorconfig` check.

From WI-183 and WI-192 (2026-12-06; WS-183 and WS-192 "Follow-ups"):

- `relativeTime` (`activity-text.tsx`) and `formatDueDate` still have callers outside
  WI-183 (activity, sprints' dates); WI-185 and WI-188 move them.
- WI-193: `docs/mcp.md`, `mcp/README.md` and `docs/agents.md` name `symdeck_` tools and
  `symdeck-mcp` beside prose that still says Opanel; their example hostname is
  `opanel.your-company.com` while the server's message says `symdeck.your-company.com`;
  the prose comments in `mcp/src` still say Opanel.
- Retro (both items): with a test database of its own, a full `pnpm test` still failed 30
  to 98 tests on 5 s timeouts while other worktrees ran, and each passed alone. Proposals:
  a script that reruns the failed files once, alone, and reports both runs; or fewer
  workers or a longer integration timeout when several worktrees are active.
- Retro: a deadlock (`40P01`) in the shared test cleanup `delete from "projects"`
  (`src/server/db/testing.ts`), worth a look with `/diagnosing-bugs`.
- Retro: one Portuguese word per task field across screens. "Reporter" got two words in
  two parallel items before review settled "Relator"; a Portuguese column in
  `GLOSSARY.md`, or one shared area for task field names, gives parallel items one source.
- Retro: WS-179 "What later items reuse" could say that the bound `t` (`T`) does not carry
  the language, so a function that also formats a date takes the language too.
- Retro: a script that lints and formats the files changed since `origin/main` (for
  example `pnpm check:changed`); `eslint --fix` on "the files you changed" missed the Red
  commit's files.
- Retro: don't edit files while a background `pnpm test` runs, and keep its whole output
  in a file rather than its tail.

From WI-184 and WI-186 (2026-12-06; WS-184 and WS-186 "Follow-ups"):

- WI-189, when it translates the agents' expiry labels (`EXPIRY_OPTIONS`), gives the
  Portuguese `fieldHelp.tokenExpiry.text` the same `{expiries}` value as the English.
- Answered in part by WT-22 (2026-12-07): `formatPoints(language, points)` uses
  `Intl.NumberFormat` on the board and the task list; the activity's points are not checked.
- The description's limit has no named constant (`taskDescriptionSchema` writes `50_000`);
  with one, `taskPage.fieldError.descriptionTooLong` could take it as a value.
- "Set parent" and "Add link" hold the same task search dialog twice; one component would
  do.
- The project settings' sprints section still shows two English sentences from
  `src/components/sprints/messages.ts`: WI-188's.
- Retro: a stopped `pnpm test` run leaves its databases held, and the next run fails on
  `drop database` (`55006`). The test setup could drop `WITH (FORCE)`.
- Retro: after a 5 s timeout under load, the cleanup (`delete from "columns"`,
  `"projects"`) deadlocks (`40P01`) with the timed-out test's queries. The lock across
  worktrees is answered by WI-203 (2026-12-09); the cleanup's deadlock is not.
- Retro: the gate could print the commit it ran on and refuse a dirty tree.
- Retro: a short pt-PT term list beside doc 0010 (subtarefa, etiqueta, equipa,
  Definições, Tentar novamente, "Concluído"), checked by `/code-review`, before WI-190's
  pass; and a track that splits screens across parallel items names the owner of each
  shared component from the start.
- Retro: a check for unused exports in `src/` would find the `*_LABELS` maps for WI-190.

From WI-176 (a cloud session is ready on its own, merged 2026-12-06; WS-176
"Follow-ups"):

- Prove the cloud session (WS-176 test 9): the owner configures the environment as doc
  0009 section 5 says, runs the full gate in a cloud session with no manual step, and
  records it in WS-176 with where the setup script started, whether the hook ran as root
  and the cloud's Node.js version. WI-176 is `Done` only then.
- The hook's report puts the command's stderr after its summary.
- The migrations step reported `done` when drizzle found nothing to apply, so its count
  disagreed with the journal on the shared database; worth a look in WS-174's check.
- Retro: shell heredocs that carry backslashes or exact text lost calls again (WS-175 too).
  One line in `docs/agents/`: such edits go through the Edit or Write tools.
- Retro: `docs-index.test.ts` times out under a parallel run and passes alone; a longer
  timeout for that test, or reading the docs once per file.

From WI-185 and WI-188 (WT-22, 2026-12-07; WS-185 and WS-188 "Follow-ups"):

- `historyFieldLabel` and `TASK_HISTORY_LABELS` (`src/lib/schemas/task-fields.ts`) and
  `formatDueDate` (`task/due-date.ts`) have no production caller left (WI-190).
- One number formatter in `src/lib/i18n` for story points everywhere; `formatPoints`
  (`task-meta.tsx`) is localized since WT-22 but lives beside the task components.
- English sentences for a deleted team, epic or sprint read "the team a deleted team"; the
  catalogue has a sentence of their own now, so English can be fixed without code.
- The sprint name and goal limits could be named constants, so their field errors take
  `{max}`; likewise one exported English fallback translator in `@/lib/i18n` would replace
  each module's `translatorFor("en")`.
- The language journeys (`board-language`, `task-page-language`, `activity-language`) each
  seed an account, sign in and set the language; one fixture would do.
- `sprint-board.test.tsx`'s "is not left on by a drag whose board went away" should end its
  drag, so tests after it are not swallowed.
- Retro: the session-start hook ran `bootstrap` (an install) during an e2e run in the same
  worktree, and every page stuck on "Loading…". A lock that bootstrap respects, or the
  hook skipping while a gate runs.
- Retro: `test:e2e`'s prepare step could name a stopped Docker daemon, not only an
  unreachable database.
- Retro: a test that leaves a drag open breaks the tests after it silently; a shared
  `afterEach` that ends any drag in the drag tests' helpers.
- Retro: WI-185's local `sayer` puts elements (a person, a link, a `<time>`) in a
  sentence's places; if a second screen needs it, it moves to `src/lib/i18n` and WS-179's
  "What later items reuse" names it. A short index of generic keys (retry, cancel, "the
  project is archived", task counts) in `messages/index.ts` would make reuse quicker.
- Retro: briefs that say "write the gate output to a file" name the scratchpad folder.

From WI-191 (a person sees Symdeck, 2026-12-06; WS-191 "From `/retro`", written by the
coordinator on 2026-12-07):

- A `docs-index` check that a work-spec marked `Done` has a review record and a retro.
- `docs/agents/skills.md` names Cursor (how it finds the skills and a database), or says
  items go to the listed tools only.
- A unit test that no catalogue file in `src/lib/i18n/messages/` contains the literal
  product name.
- A track approved while another is in progress names the shared files and which track
  adapts.
- Decided by the owner on 2026-12-07: a pull request sets its item's status lines to
  `Done` before it merges; an index commit never changes them (AGENTS.md section 7).
  WI-191 and WI-192 were closed on `main` before this decision.

From WI-193 and WI-194 (2026-12-07; WS-193 and WS-194 "Follow-ups"):

- Owner decision: code identifiers outside doc 0011 decision 6 that still spell `opanel`:
  the interface-language cookie `opanel-interface-language` (a stored value: renaming it
  resets each person's choice), the DOM events `opanel:task-changed` and
  `opanel:task-deleted`, the probe origin `opanel.invalid`, the global keys
  `opanelTokenRateLimiter`, `__opanelEventHub` and `opanel.safeConsole`, and the listen
  connection's `application_name` `opanel-events`. Either doc 0011 adds them to decision 6,
  or a work-item renames those that store nothing.
- Owner decision: the file names `opanel-dockerd.log` (cloud setup script) and
  `opanel-<time>.dump` (operations guide, `scripts/rehearse-backup.sh`).
- The owner pastes the updated setup script of doc 0009 section 5 into the Claude Code
  cloud environment, so its message says Symdeck (with WI-176's cloud proof).
- A test that no catalogue file in `src/lib/i18n/messages/` contains the old name (within
  doc 0011 decision 1; decision 14 allows the new name literally), added after WI-187 and
  WI-189 merge.
- Owner decision: `/retro` is user-invoked only (`disable-model-invocation`), so a session
  started by the coordinator cannot run it, while AGENTS.md section 7 and `/implement` ask
  for it. WI-176 and WI-193 followed its steps by hand; WI-191 and WI-194 have none. Either
  the owner types `/retro` in each item's session before merging, or the skill allows model
  invocation, or `docs/agents/skills.md` says such a session follows its categories by hand.
- Retro (WI-193): before a rename track is approved, a `git grep -i` of the old name,
  grouped by kind (prose, stored value, machine identifier, fixture), goes into the
  canonical doc, so every occurrence has a decision.
- Retro (WI-193): one unit test failed under load and passed alone again; the proposals of
  WS-192 and WS-184 on parallel test load stand.

From WI-187 and WI-195 (2026-12-07; WS-187 and WS-195 "Follow-ups"):

- To `/triage` (WS-195, accepted by the owner): the Docker scripts (`smoke-production`,
  `smoke-proxy`, `rehearse-backup`, `rehearse-upgrade`) read the worktree's `.env` through
  Compose interpolation, so in a worktree the app gets the developer's database; pass
  `--env-file "$ENV_FILE"` in each `compose()`, and give every `curl` there `--max-time`.
  Look at the end-to-end server's "Health check failed: database unreachable" at start
  with it.
- To `/triage` (WS-195): a CI job for shellcheck and actionlint over `scripts/*.sh` and
  `.github/workflows/*.yml`; the tech-stack table changes first.
- To `/triage` (WS-195): `scripts/release-workflow.test.ts`'s text checks (bash shell, no
  `--creds`, actions pinned by commit, no input in a script) over every workflow;
  `ci.yml` runs bash without `pipefail`. With it (WS-196 retro item 7): docs that name a
  check (`Quality gate` in `CONTRIBUTING.md` and WS-194) read the name from the workflow,
  as WI-196's tests do.
- WS-195: a comment beside `services.yaml`'s `image:` line naming
  `scripts/living-record.ts`, which matches that line.
- Retro (WI-187): on Windows, `corepack.cmd` passes arguments through cmd.exe, so a path
  with parentheses (`src/app/(app)/…`) breaks a one-file run; doc 0009 could say to run
  `node ./node_modules/vitest/vitest.mjs` with the path in PowerShell single quotes.
- Retro (WI-187): a test that finds a loading sentence and then asserts it races the
  fetch; hold the request (`hold` in `src/components/fake-api.ts`). A sentence beside
  WT-22's testing seams.
- Answered by WI-203 (2026-12-09): one quality gate at a time on the machine (WI-187 and
  WI-195 retro).

From WI-189 and WI-196 (2026-12-07; WS-189 and WS-196 "Follow-ups"):

- The first release branch is untested until one is needed: the cherry-pick, the ruleset
  on `refs/heads/release/*` (the owner adds it when the first is cut), and a run from
  `release/X.Y`. `docs/releasing.md` "Patch an older release" is the procedure.
- WT-15's closing pull request after `1.0.0`: tick the exit criteria with their evidence,
  set WT-15 to `Done`, and update doc 0007 section 4 and `CONTRIBUTING.md` once the owner
  has removed the admin bypass on "who creates release tags".
- Retro (WI-189): the gate reads leftovers. `pnpm typecheck` compiles gitignored
  `out/**/*.ts` (`tsconfig.json` includes `**/*.ts` and does not exclude `out`), and
  `pnpm format:check` checks untracked files.
- Retro (WI-189): people, teams and agents list oldest first, fifty at a time, so a row an
  end-to-end test just created is not on the first page; a line beside WT-22's browser
  seam would say to press "Carregar mais" until it is.
- To `/triage` (WS-196 retro item 3, accepted by the owner on 2026-12-08): `pnpm
lint:changed`, ESLint with `--max-warnings 0` on the `.ts` files changed against
  `origin/main`, pointed at from `CONTRIBUTING.md` "One full gate at a time", so it runs
  after each refactor and the full gate stays last.
- To `/triage` (WS-196 retro item 5): the changelog exemption stated once, in doc 0007
  section 5: a change that no operator or user sees adds no line (docs, contributor
  tooling, CI, tests, index commits); `CONTRIBUTING.md` points at it.
- To `/triage` (WS-196 retro item 6): a one-line comment at `info.version` (in
  `src/lib/openapi/document.ts` or `scripts/generate-openapi.ts`) naming
  `RELEASE_PR_FILES`, so the next generated file that carries the version joins that list.
- To `/triage` (WS-196 retro item 8): a judgement rule in `CODING_STANDARDS.md`: a
  work-spec that outlines a doc names its sections by title, not by number.

From WI-197 (2026-12-08; WS-197 "Follow-ups", from `/retro`, most severe first):

- To `/triage`: a dry run never runs the publish job, so what only publishing does (the
  attestation's credentials here, the tag push, `gh release` rights, the `X.Y` copy) is
  proven only by a real release. A work-item that runs, in a dry run, each check of a
  publish step that publishes nothing, and lists in `docs/releasing.md` step 5 what only a
  real release proves.
- To `/triage`: a judgement rule in `CODING_STANDARDS.md`'s Spec review: where a spec gives
  an outside system's rule as its reason, it quotes that system's error or doc word for
  word, and the coded condition matches it (WS-197 question 4); applied to a proposed spec
  too.
- To `/triage`: `scripts/action-source.ts <owner/repo@sha> <pattern>`, which fetches a pinned
  action's `action.yml`, follows nested `uses:` and greps `dist/`, so hard rule 13 is cheap
  for actions; its pointer in `docs/agents/`.
- To `/triage`: a refusal test asserts its error (Zod's issue on the field), never only that
  it throws (`CODING_STANDARDS.md` "Tests"); a red test of `cleanup` passed before the code
  existed.
- To `/diagnosing-bugs`: `scripts/living-record.test.ts` ("Names Symdeck, never the old
  product") timed out once at 10.3 s in a full `vitest run scripts/`, then passed alone;
  time it in the full run, then give it an explicit timeout with a reason or make it read
  less.

From WI-231 (journeys load every page of a paged list, 2026-12-10; WS-231 "Follow-ups"):

- To `/diagnosing-bugs`: the board's first load took more than 5 seconds in 3 of 60 runs
  of the avatars journey repeated on two workers (still "Loading the board…"), and 2 more
  hit the 30-second test timeout; the same command's green run did not see it. Likely the
  load behind the known `live-board.spec.ts:96` failures; trace it if it returns.
- To `/triage`: the Portuguese `reveal` copies in `interface-language-exit.spec.ts` and
  `people-teams-agents-language.spec.ts` move into `tests/e2e/paged-lists.ts` as one
  `reveal(page, target, label)` (kept apart by WS-231 question 1; see also the WI-189 retro
  above).
- To `/triage` (WS-231 retro): a check in `scripts/` that fails when a file in `tests/e2e/`
  other than `paged-lists.ts` clicks "Load more" or "Carregar mais", with an allow-list for
  the journeys that test the button itself (`people.spec.ts`, WS-080), so a new private
  copy is caught before review.

From WI-204 and WI-205 (2026-12-10; WS-204 and WS-205 "Follow-ups"):

- To `/triage` (WI-204): pages outside WS-204's file list still show only their own
  sentence for any failure (`accept-form.tsx`, `people/invite-dialog.tsx`,
  `profile/profile-page.tsx`, `agents/agent-detail.tsx`, `task-list/task-list.tsx`,
  `projects/project-frame.tsx`, `sign-in-form.tsx`); moving them to `problemSentence` would
  show codes such as `forbidden` or `rate_limited` in words. Read, not run.
- To `/triage` (WI-204 retro): a work-spec that changes which sentence a page shows lists,
  before approval, the existing tests whose sentence changes (a dry run of the defaults
  against the page tests); in WI-204, 8 surfaced only at the gate and one needed an owner
  decision mid-build. Proposed for the work-spec template's "Risks" section.
- To `/diagnosing-bugs` (WI-204 retro): `live-board.spec.ts` "a card moved in one
  browser…" waits 2 s for the other browser's event and missed once in a full gate run,
  then passed 3/3 alone; see the `live-board.spec.ts:96` entry above. A longer poll or
  WI-203's gate lock (done 2026-12-09) would make it reliable.
- To `/diagnosing-bugs` (WI-205): `src/server/services/bug-reports.integration.test.ts`
  "reads the reports behind a task newest first, each as sent" failed once in a full
  `pnpm test` while another Vitest run overlapped it, and passed 3/3 alone: two reports
  created in the same millisecond may tie on the newest-first order, which needs a tie
  break. Not touched by WI-205.

From WI-232 (an operation answers only the problem codes it declares, 2026-12-11; WS-232
"Follow-ups"):

- To `/triage`: a non-public contract's own `401` or `403` that lists codes without the
  base one (`unauthenticated`, `forbidden`) replaces the derived response, so `route()`'s
  own refusal would become undeclared. No contract does so today; a guard in
  `operationResponses` (`src/lib/openapi/declared-problems.ts`) would refuse one. Read, not
  run.
- To `/triage` (WS-232 retro): most route tests silence `logError`, so a test that provokes
  an undeclared code fails only as a `500`, without the operation or the code; a Vitest
  setup that records each fail-mode line and prints it with the failing test would show it.
- To `/diagnosing-bugs` (WS-232 retro): in the full gate, `scripts/docs-index.test.ts`
  timed out at 5 s, and `live-pages.spec.ts:150` and `search-flow.spec.ts:50` failed; all
  passed alone. A timeout for the docs-index test sized to the whole tree, and WI-199's gate
  lock for the e2e pair.
- To `/triage` (WS-232 retro): a work-spec decision about a log line names the function
  that writes it, checked against WS-042 (decision 3 had a line logged through a path that
  never logs a message; deviation 3). Proposed for the `to-spec` guidance.

From WI-233 (each catalog area registered once, 2026-12-11; WS-233 "Follow-ups"):

- To `/triage` (WS-233 retro): a mutation check undone with `git checkout -- <file>`
  restores `HEAD` and drops uncommitted work. The `tdd` skill could say to commit before a
  mutation check and undo it from that commit.
- WS-233 retro, evidence only: a commit with a lint error reached the branch (the
  lint-staged pre-commit hook above), and six end-to-end tests timed out in the full gate
  with no other run on the machine and passed alone, `search-flow.spec.ts:50` again (the
  WS-232 item above; WI-203's gate lock was already in place).

From WI-215 (Claude Code MCP setup rehearsed, 2026-12-11; WS-215 "Follow-ups"):

- To `/triage`: a disabled agent's token is reported as "rejected" by the MCP server, with
  advice to create a new token; enabling the agent is the fix. Its "disabled" message
  (`403 agent_disabled`) is never reached, because the API answers `401` for a disabled
  agent's token. Run, in both rehearsals.
- To `/triage`: `OPANEL_TOKEN` with a stray space or line break is refused as malformed
  rather than trimmed. Run, in both rehearsals.
- WS-215 retro: the guide check verifies tool names and start-up messages but not a tool's
  quoted answer (review found the `symdeck_whoami` answer quoted short). Proposal: render
  `symdeck_whoami` and `symdeck_list_projects` with the test fixtures and expect the guide's
  quote. Read, not run.
- WS-215 retro: rehearsing the MCP route needs a Claude Code nobody else uses (no `claude`
  on `PATH` with the desktop app; the owner's settings must stay untouched). WS-215 ran the
  app's bundled binary with a throwaway `CLAUDE_CONFIG_DIR`. Proposal: a short note on
  rehearsing the guide, near `docs/mcp.md` or in `docs/operations.md`. Run.

From WI-234 (a failed MCP start-up names its cause, 2026-12-11; WS-234 "Follow-ups"). It
settles the first two WI-215 items above:

- To `/triage`: two start-up sentences name the cause but not its fix in the server's own
  words, an address ending in `/api/v1` and `does not look like a Symdeck server`; in the
  failed state the assistant reads only the shared pointer to the guide. Run.
- WS-234 retro: Docker Desktop would not start on a stale `docker-secrets-engine\engine.sock`,
  and `bootstrap` said only "Docker is not running". Proposal: name the last `backend crashed`
  line of Docker's log in that warning. Run.
- WS-234 retro: the MCP rehearsal again needed a throwaway helper (the SDK client over stdio,
  the scratch folder marked trusted); with WI-215's item above, a committed helper under
  `mcp/` would make it one command. Run.
- WS-234 retro: six MCP test files each define the same `textOf(result)`;
  `mcp/src/testing.ts` could hold one. Read, not run.

From WI-227 (hide and show board columns, 2026-12-12; WS-227 "Follow-ups"). `/retro` was
not run; these are the build session's own findings:

- Fixed by WI-235 (2026-12-12): `tests/e2e/projects.spec.ts:38` failed in CI now and then:
  after Save the project settings form said "Someone else changed this project" because
  `src/components/projects/details-section.tsx` reads its own `project.changed` event as
  someone else's (runs 48974307347 and 48824082469). Run in CI.
- `tests/e2e/live-board.spec.ts` "a card moved in one browser moves in the other" polls
  for only 2 s and timed out once under a full local run. Run.
- `apiRequest` in `src/server/auth/testing.ts` lists its HTTP methods by hand; typing it
  from `HttpMethod` would end such edits. Read, not run.
- Nothing checks that a new e2e spec was seen failing before it passed (process). Read,
  not run.

From WI-235 (a save is not announced as someone else's change, 2026-12-12; WS-235
"Follow-ups"):

- After a details save, the form's read of the project again is not ordered against the
  frame's own reads: with a third change during that read it can set an older project. A
  frame-level "set only if newer" would close it. Read, not run.
- The task page and both project settings forms now hold the same `live` ref and own-write
  wrapper: a candidate for a shared hook through `/improve-codebase-architecture`. Read.
- If `tests/e2e/projects.spec.ts:38` still fails in CI after WI-235, that is a new
  follow-up with a second cause. Watch CI.

From WT-33 (failures say what happened, WI-236 to WI-239, 2026-12-13; the "Follow-ups" of
WS-236 to WS-239):

- WS-236: under a failed filter each empty board column, and the empty backlog, still says
  "No matching tasks", which reads oddly while the matches are not known
  (`board-column.tsx`, the backlog's empty sentence). Read, not run.
- WS-236: Retry on the failed-filter notice (`filter-failed.tsx`) gives no sign that it is
  reading; a pending state on the button would say so. Read, not run.
- WS-237: while a board's first sprints read is still loading, the board shows its columns
  for a moment; WT-33 does not name it. Read, not run.
- WS-238: when completing a sprint from the board answers "no longer active", the board's
  read again still waits for the drag's end, like a completion by another person (WS-148
  section 6). Read in the code, not run.
- WS-239: screens outside WI-239's seven that show only their own sentence for any failure
  were not surveyed. Read, not run.
- WS-239 retro: the dry run before approval (which existing tests change sentence) caught
  the one affected test before any code; WS-204 proposed keeping it in the work-spec
  template's Risks section. Not run.
- Flaky under parallel local gates: `live-board.spec.ts`'s 2 s polls failed again (WS-239,
  "a task created through the API…"; 26/26 alone), `backlog.spec.ts:107` "fills and ranks
  the backlog" failed at its second keyboard pick-up in WI-238's full runs (17/17 alone,
  green in CI), and `scripts/docs-index.test.ts` hit its 5 s timeout under load (WS-237,
  WS-238; 13/13 alone). Run.

From WI-240 (sprints of thousands of tasks, 2026-12-13; the "Follow-ups" of WS-240):

- An open board that receives thousands of live events at once (a start or completion of a
  sprint of thousands of tasks) was left out of WI-240 by the owner's decision: for the
  scale track. Read, not run.
- WS-240 retro: running the new tests on `main` before the code caught a wrong fact in the
  approved spec (a start writes one history entry per task, not two). Writing each test's
  expected parameter count into the test plan ("binds N parameters on `main`") would catch
  it while drafting. Not run.
- Flaky under load: `project-frame.test.tsx` "removes the open project view…" hit its
  timeout once during WI-240's full local gate (green alone and in CI). Run.

From WT-34 (newer reads win, WI-241 to WI-243, 2026-12-13; the "Follow-ups" of WS-241 to
WS-243):

- Two worktrees running `pnpm test` at once against the local PostgreSQL fail each other's
  integration tests (WS-241, WS-243). A lock taken by the gate scripts, or a database per
  worktree from `bootstrap`, would make it a check. Seen, not fixed.
- The fake API's `hold` (`src/components/fake-api.ts`) is keyed by URL: two held reads of
  one URL work only in one order. A queue of holds per key, or a sentence in its comment
  (WS-241, confirmed by WS-242). Read, not run.
- `listActivity` (`src/components/task/api.ts`) could say that a read from a page's cursor
  brings that page and everything newer; only the service's SQL says so today (WS-241).
  Read.
- `useProjectEventListener`'s comment says "the latest ones are called", but handlers see
  the last committed render: state a close must stop belongs in a ref (WS-242 deviation 2).
  Read.
- Retro (WS-243): a follow-up marked "read, not run" should name the test that would
  confirm it, and triage could run it before a work-item is reserved; WS-235's race was
  already closed. Not run.
- Retro (WS-243): run Prettier on the changed docs before `pnpm check`, in the `implement`
  skill; a gate spent four minutes to fail on a work-spec's formatting. Not run.
- Flaky in this track's gates, each green alone: `project-frame.test.tsx` "removes the open
  project view when Live sync ends and access is denied" failed in #297's CI ("no event
  source was opened", green on rerun; also timed out in WI-240's gate),
  `scripts/agent-skills.test.ts` timed out, `activity.integration.test.ts`'s ordering test
  and `accessibility.spec.ts`'s dark-mode links journey failed once each. Run.

From WT-35 (a safe upgrade, WI-244 to WI-246, 2026-12-13; the "Follow-ups" of WS-244 to
WS-246):

- **For the next release:** the image workflow's upgrade rehearsal starts from `4da0784`,
  not `v1.0.0-rc.1`, because its choice of the old revision skips release candidates
  (WS-195); only the release workflow's matrix (`OPANEL_UPGRADE_FROM`) rehearses an upgrade
  from the candidate. Let the choice take the newest tag, candidates included, or add
  `v1.0.0-rc.1` to its run (WS-244). Run.
- Two upgrade rehearsals on one host can start together and recreate each other's
  containers, leaving `opanel-app:local` on another image (seen, repaired by hand). A lock
  before anything is created (WS-244). Run.
- The machine lock of the gate (WS-097, WI-199) covers Vitest only: end-to-end specs time out
  when several sessions run their gates at once, and pass with one worker. Playwright could
  take the same lock (WS-245, WS-246). Run.
- A database that never answers still holds the probe's query until the connection gives up:
  `statement_timeout` cannot end it, and Drizzle reaches neither the driver's `query_timeout`
  nor `.signal()` per query (WS-245). Read, not run.
- On PostgreSQL before 15 the migrating role must own schema `public` (or be a superuser),
  else `0035` only warns and the runtime role keeps `CREATE` there; the operations guide
  could say so (WS-246 Risks). Read, not run.
- A `scratchDatabaseUrl(suffix)` in `src/server/db/testing.ts` for the tests that build a
  second database (WS-246, `auth/testing.integration.test.ts`). Read.
- Retro (WS-245): revert an experiment with an edit after committing, not `git checkout`,
  which would drop uncommitted work. Not run.
- Flaky under parallel gates, each green alone: `scripts/docs-index.test.ts` "lists every
  doc once" (6.8 s against 5 s), the e2e "a card moved in one browser moves in the other",
  live-sync specs, `accessibility.spec.ts` (also once in three runs on `main`), and
  `project-frame.test.tsx` again (WS-244 to WS-246). Run.

From WI-210 (remove attachments, 2026-12-14; the "Follow-ups" of WS-210):

- A new changelog line was inserted under every "### Added", including the released
  candidates. `scripts/changelog.ts` checks section shape and does not check that a
  work-item's new line appears only under Unreleased. A check for that would have caught
  it. Read, not run.

From WI-248 and WI-249 (work-item reservations, WT-36 done 2026-12-18; WS-248 and WS-249
"Follow-ups"):

- WS-248 retro: the local gate is not repeatable on one Windows machine. Two full runs failed
  different, unrelated tests (Vitest timeouts in `docs-index`, `agent-skills` and
  `task-detail`; 3, then 6, end-to-end specs), each passing alone, with no other worktree
  testing. Proposal: a local gate mode with fewer Vitest workers, or a longer `testTimeout`
  for the file-scanning doc tests. Seen, not measured.
- WS-249 retro: `pnpm check` runs ESLint out of memory at the default heap (about 2 GB), as
  also seen on WI-211 and WI-212; a re-run with `--max-old-space-size=8192` passes.
  Proposal: the check script raises ESLint's heap. Run.
- WS-248 retro: the spec review, not the implementation, found that an unanswered
  acquisition or release locked the session out. Proposal: a `CODING_STANDARDS.md`
  judgement rule for clients of `/api/v1` outside the browser: a write that gets no answer
  is resent with the same key, or resumed by running the command again, and a test covers
  it. Read, not run.
- WS-248 decision for the owner: the work-item command lives in `scripts/`, not the MCP
  server, because doc 0005 keeps that server stateless and without Git (a risk recorded in
  WS-248). Read, not run.

From WI-250 (one set of page rules, WT-16 item F, 2026-12-21; WS-250 "Follow-ups"):

- The primary button under the pointer fails the contrast of WCAG AA in light mode (white on
  `bg-primary/80`), on every page that has one. It predates WI-250; axe saw it on the empty
  epics page, which is now checked at rest. Run.
- Native selects remain outside the task page: new task, epics' "Show", a column's category,
  project visibility, import, triage, team grants, access recovery, completing a sprint. Read,
  not run.
- WS-250 retro: a controlled `AlertDialog` or `Dialog` with no trigger loses the focus unless
  it handles `onCloseAutoFocus`; the review found it twice. Proposal: a lint rule, or the
  `ui/` wrapper handles it. Read, not run.
- WS-250 retro: `task-detail.test.tsx`, "shows a timed work-item reservation", expects a
  reservation of one second to outlive the first render, so it fails on a busy machine. Run.

From WI-251 (the pinned images are current, 2026-12-30; WS-251 "Follow-ups"):

- WS-251 retro: `scripts/check-image-pins.ts` cannot tell a stale pin from Docker Hub's rate
  limit (HTTP 429): both exit 1, the second with a stack trace. Proposal: a message and an
  exit code of its own. Run.
- WS-251 retro: two tests of `task-detail.test.tsx` failed in one full `pnpm test` run and
  passed alone and in a second full run: "shows a timed work-item reservation", also under
  WI-250 above, and "enables Save only after a change" (a 5000 ms timeout). Proposal: a
  `/diagnosing-bugs` pass on the file. Run.
- WS-251 retro: a review sub-agent ran the registry check again and spent the rate limit.
  Proposal: `/code-review` tells its agents to read the recorded output of checks that call
  outside services. Run.
