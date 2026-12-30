# Changelog

What changes in each version of Symdeck, newest first. The rules, and what each part of a
version number promises, are in canonical doc
[0007](docs/canonical/0007-releases-and-versioning.md). A work-item's pull request adds its
line to "Unreleased"; a release moves that section under its version.

## Unreleased

### Before you upgrade

- An agent sees Symdeck: the MCP tools are named `symdeck_<verb>_<thing>` and no longer
  `opanel_`, the packages are `symdeck` and `@symdeck/mcp` with the command `symdeck-mcp`,
  and the OpenAPI document is titled Symdeck API. Rename any tool name an assistant's
  configuration allows or mentions; `OPANEL_URL` and `OPANEL_TOKEN` stay (WI-192).
- Change the maintenance line of your crontab to the one in `docs/operations.md`,
  "Maintenance", before you upgrade: it now runs `run --rm -T --no-deps app`, so a scheduled
  run never migrates the database, and the recovery command takes `--no-deps` too. "Going
  back" now covers a new version that migrated and never started: restore the backup
  (WI-244).
- If your own reverse proxy stands in front of Symdeck, give it the new body limits of
  `docs/operations.md`, "Reverse proxy and HTTPS": the 1 MB it suggested before refuses
  ticket attachments and project imports. The example install's proxy already has them
  (WI-209, WI-212, WI-213).

### Added

- An agent session selects its next work-item with `node --run work-item -- select`, which
  reserves an approved item before checking out its branch and skips one that has an open
  pull request. `takeover` continues that branch and pull request after the reservation is
  free (WI-249).

- An agent session can pause a reserved work-item and another session can resume it with
  `node --run work-item`. The command renews the reservation, publishes the work-item's
  branch, records a checkpoint on the task and resumes the published branch (WI-248).

- A Manager or Admin can confirm a project import with its attachments, history and
  explicit access grants. Imported authors are identified in the task detail, and
  external references keep their original keys and titles (WI-213).

- A person who can create projects can preview a project export before importing it.
  The preview reports a taken destination key, keeps internal links apart from external
  references, and suggests matches for people and teams. Project access is shown
  separately. Nothing is created (WI-212).

- Worker agents can reserve a work-item for one session at a time. Symdeck creates the
  task on first use and shows the active agent on it (WI-247).

- A manager who can manage a project can download a versioned copy of it, including its
  work, history, links and attachments, from the project settings. The copy has no
  installation credentials or sessions (WI-211).
- Ticket editors can remove an attachment to release project quota. Restoring a trashed
  ticket brings back access to the files it retained. Each removal appears in task history
  with the person who made it (WI-210).
- Upload and download ticket attachments with project storage quotas. Files remain in
  database backups and count towards quota while their ticket is in the trash (WI-209).

- A person can hide board columns for themself from a "Columns" menu above the board, and
  show them again in their place; the choice is kept per board and follows them to any
  browser, and nobody else's board changes. At least one column stays shown. The API has
  `GET` and `PUT /api/v1/projects/{projectId}/hidden-columns` for a person's own session
  (WI-227).
- Admins and Managers with project access can grant restricted project access to whole
  teams. Current members use their own role permissions. Live sync ends when someone
  loses their last source of project access (WI-207).
- Admins can restore grant management for a restricted project that has lost its last
  authorized Manager. Recovery and the resulting grant are audited. Admins still need an
  explicit grant to open the project's content (WI-208).
- Managers and Admins can create restricted projects with an explicit audience and manage
  direct access grants. API and MCP operations respect project visibility, and revocation
  closes active Live sync connections. Existing projects and legacy creation requests
  remain organization-visible (WI-206).
- A Done column on the board loads only its last 50 tasks, says "50+ tasks" while earlier
  ones are left, and shows them on request with "Show earlier tasks"; live updates and drag
  and drop work as before. `GET /api/v1/projects/{projectId}/tasks` takes `order=reverse`
  to read the board order from its end (WI-200).
- The interface-language catalog is complete: every English sentence has European
  Portuguese, one journey shows the language across sign-in, the profile, project columns
  and people, and the leftover English label maps are gone (WI-190).
- The people, teams and agents pages follow your interface language: their lists, dialogs,
  empty states and timestamps; a person's name, a team's name and an agent's name stay as
  written (WI-189).
- Releases: a release workflow checks a version and its commit, builds the image once, checks
  it, and publishes it as `ghcr.io/magalvo/symdeck` with a provenance attestation, the tag and
  the release notes; the example install names its image in `OPANEL_IMAGE`, and the guide
  installs a release by tag and digest and upgrades by naming the new image (WI-195).
- The epics page follows your interface language: its list, dialogs, empty states, progress
  and dates; an epic's title and description stay as written (WI-187).
- Sprints follow your interface language: the active sprint's header, the sprint backlog,
  the sprint dialogs, the completed sprints, their dates and counts, and the refusals and
  field errors; a sprint's name and goal and the column names stay as written (WI-188).
- A task's activity follows your interface language: each change reads as one sentence, with
  its relative and full time, while titles, column names and comments stay as written
  (WI-185).
- The task page and the task dialog follow your interface language: fields, buttons, empty
  states, sub-tasks, links, bug reports, times, and the sentences for refusals and field
  errors; the title, description and every stored name stay as written (WI-184).
- The projects list, a project's header and tabs, and its settings follow your interface
  language; a project's name, its column names and its label names stay as written
  (WI-186).
- The task list and the filters of the board, the backlog and the list follow your interface
  language, its dates too; a category filter reads the category's words, a column filter
  the column's stored name (WI-183).
- The navigation, the account menu, the theme menu and the home page follow your interface
  language, and so does a task's due date wherever it is shown; stored names stay as
  written (WI-181).
- Sign-in, first-time setup and the invitation page open in your browser's language when it
  is English or European Portuguese, and in English otherwise; a switch there keeps your
  choice for the next visit without changing your account (WI-180).
- A Claude Code cloud session prepares itself: the environment's setup script, written in
  doc 0009 and the contributing guide, installs everything but the database, and the
  session-start hook starts Docker if needed, starts the database and migrates it in every
  session. `node --run bootstrap` installs a missing corepack with npm (WI-176).
- Your profile sets your interface language, English or Português; the open page follows at
  once, and so does your other tab when you come back to it. `GET` and `PATCH /api/v1/me`
  carry `interfaceLanguage` for a person only (WI-179).
- A new worktree prepares itself: Claude Code copies the env files into it, its first
  session installs the dependencies and starts the database if it is down, and
  `node --run bootstrap` copies the env files from the main checkout (WI-175).
- The home page's three counts rise to their number once, in 0.4 seconds; with reduced
  motion they show the number at once (WI-170).
- The Claude desktop app's preview pane runs the app of the session's checkout on port 3000,
  from a committed `.claude/launch.json` (WI-177).
- `node --run bootstrap` prepares a checkout in one command, and records a database port
  other than 5432 where Compose, the app and the tests read it (WI-174).
- Codex, Claude Code and Grok Build get the same 22 project skills from one sync command (WI-178).
- The home page lists your open tasks, what is overdue, bugs no one has picked up, and
  recent projects (WI-173).
- People and agents show their initials on a colour of their own, in the account menu, on
  board cards, in the list, on the People page and in a team (WI-171).
- The Next.js app, PostgreSQL, the quality gate and CI (WT-01).
- Accounts, email and password sign-in, invitations, roles and the permission layer (WT-02).
- Projects, teams, kanban columns, epics and tasks, assigned to teams and people (WT-03).
- Boards that follow every change live, through Server-Sent Events (WT-04).
- Agent accounts with scoped API tokens, shown once and stored hashed (WT-05).
- Bug reports from QA agents, triaged to the team that owns the layer at fault, with
  fingerprints, repeats and regressions (WT-06).
- The backlog, priority, due dates and labels (WT-07).
- Search, filters, the list view and each task's activity timeline (WT-08).
- Sub-tasks and links between tasks (WT-09).
- Sprints and story points (WT-10).
- The MCP server, which gives AI assistants the API as tools (WT-11).
- The production image, the example install, and the operations guide: install, upgrade,
  going back, backup and restore, Admin recovery, maintenance (WT-12).
- Optional add-ons outside the app, starting with PostHog error-tracking alerts (WT-13).
- Help next to the fields people fill in (WI-151).
- Opanel's version in the account menu and the image's label, this changelog and
  `SECURITY.md` (WI-153).

### Changed

- Every page follows one set of rules: lists, detail pages and forms each have one width; an
  empty list says so in the same box, with the button that fills it; "Delete team", "Archive
  project" and "Disable agent" are in a "Danger zone" at the foot of their page, and "Delete
  task" is in a menu in the task's header; and the task page's lists of choices look like the
  rest of the app (WI-250).
- Sign-in, setting a password from a link, inviting a person, the profile, an agent's page,
  the task list and a project's pages name a refusal in words, in English or Portuguese, such
  as "You are not allowed to do this." or "Too many requests. Wait a moment and try again.",
  instead of one fixed sentence; the sentences they already had for a specific failure stay,
  and sign-in still never says whether an email exists (WI-239).
- An MCP server that cannot start (its address, its token or its agent) still connects, but
  offers only `symdeck_whoami`, whose answer names the cause and its fix, so the assistant
  shows it without starting the server by hand. A rejected token's message names a disabled
  agent too, and spaces or line breaks around `OPANEL_TOKEN` are ignored (WI-234).
- Each area of the interface's sentences is registered once, and a test refuses a key
  repeated across areas or a Portuguese sentence with no English one in its area. What you
  read does not change (WI-233).
- The OpenAPI document gives every operation its `500 internal_error`, and each operation
  answers only the problem codes its document lists: outside production an undeclared code
  fails the test that provokes it, and in production it is answered as before and logged as
  a warning. What any operation answers does not change (WI-232).
- The open sprints on the board and the backlog follow the view's own live sync: one stream
  listener, one first load and one hold per view, and a sprint started or completed elsewhere
  reloads the view by itself. What you see does not change; a sprint's progress that lands
  while your own move is being saved now waits for it, as the tasks do (WI-205).
- A refusal of the API reads the same sentence on every page, in the interface language:
  an archived project, a name already taken or a sprint rule no longer has a wording per
  page, and a refusal a page did not expect (such as "You are not allowed to do this.")
  is said in words instead of a generic "Could not save" (WI-204).
- A project's List tab opens the project's own list, `/projects/KEY/list`, under its name
  and tabs: the same filters and order as the list across projects without the Project
  menu, and a task opens as a dialog over it; `/tasks` stays for every project (WI-201).
- A project's settings page has one Save, with Discard changes, in a bar at the bottom:
  it saves the details and the triage teams that changed, in turn, and says what was
  saved or why not; columns, sprints and labels keep their own dialogs (WI-199).
- The guides, the canonical docs and the license name Symdeck, and so do their example
  hostnames; commands keep the `opanel` database, roles, Compose projects and the
  `OPANEL_` variables, so an existing install is unchanged (WI-193).
- A person sees the product as Symdeck: the brand, the document title, the version line,
  the system speaker, and the sentences that name the product (WI-191).
- The board and the backlog follow your interface language: their buttons, empty states,
  counts, menus, announcements and the "Add task" dialog, and on each card the type,
  priority, severity, story points and due date. Column names, titles and the order stay as
  stored (WI-182).
- Every **Problem code** lives in one **Problem catalogue**; error factories take status
  and default detail from it (WI-164).
- Every API error response that can answer several **Problem codes** lists them, and the
  OpenAPI document describes each from the **Problem catalogue** (WI-165).
- Canonical doc 0004's error code tables give each code the catalogue's status and meaning,
  and tests keep them and the agents guide in step with the catalogue (WI-166).
- Development runs as the Compose project `opanel-dev`, so it never shares data with the
  example install (WI-152).
- A calmer, more colourful look: greys tinted toward the blue accent, success, warning and
  info colours, board columns marked by category, tinted task type icons, and the current
  page highlighted in the sidebar (WI-155).
- The task page and dialog show the content in a main column and the properties in a
  panel beside it (WI-156).
- The API reference describes each operation's `400` from the parts of its request, and
  derives its `413` and `415`; responses are unchanged (WI-158).
- The web UI and the MCP server share one client for the API, built from its endpoint
  contracts; the board is its first user and behaves as before (WI-159).
- Every screen of the web UI calls the API through that client, and behaves as before
  (WI-160).
- Every MCP tool calls the API through that client; a problem code from a newer Opanel is
  reported as that code, where it was an unexpected answer (WI-161).
- The board's live sync is one module of its own; a change saved on the task page now waits
  while a card is dragged or moved or the board loads, and a task moved there to another
  column appears at its place in that column, not at its end (WI-162).
- The backlog follows the board's live-sync rules from a core both share: a change read or
  saved on the task page during a drag, a move or a load waits until it ends, and a slow read
  no longer puts an older version of a row back (WI-163).
- A task's editable fields are declared in one catalogue, and every task history entry is
  written one way: when a change moves a task's column and its sprint together, "moved"
  now comes before "sprint changed" on every path, and a timeline line it cannot read
  names the field ("changed the team"). The API describes each history field (WI-167).
- The rules of updating a task are decided in one module with no database access, each
  tested on its own; every update is accepted or refused as before (WI-168).
- Creating a task is decided by the same module as updating it, so each rule of the two is
  written once; every creation is accepted or refused as before (WI-169).
- The sprint rules of a task write (sprints off, a sub-task's sprint, a completed sprint)
  are checked in one place; every task write is accepted or refused as before (WI-172).
- The development and test tooling: dependency triage, parallel test databases and
  worktrees, the formatting gate and the docs index check, and steadier end-to-end tests
  (WI-052, WI-054, WI-060, WI-061, WI-084, WI-085, WI-095 to WI-098, WI-103, WI-128).

### Fixed

- A health check no longer leaves its database query running after it answers "degraded":
  the database ends the query at the check's deadline, and checks that arrive while one is
  waiting share its answer, so probing a slow database does not fill the connection pool.
  The health response, its status codes and its log line are unchanged (WI-245).
- A task page shows its newest activity: a late answer to an older read no longer replaces a
  newer one or removes the comment just added, a change reads only the last page of activity,
  and "Comments only" says there are no comments only once every page is read. Its sprint
  options keep the newest answer, and a Viewer's task shows a sprint's new name after a
  rename (WI-241).
- A board left while a live update was being placed no longer reloads in the background
  when that update fails to read (WI-243).
- The completed-sprints panel stays closed when closed before its list arrives, shows only
  its newest list, and shows a sprint completed while it is open (WI-242).
- Starting or completing a sprint of thousands of tasks no longer fails and changes nothing,
  and a sprint whose story points reach 1 000 000 can be completed. The upgrade widens the
  sprints' frozen point totals, rewriting the `sprints` table once (WI-240).
- A keyboard drag on the board or the backlog that ends without a drop, because the page
  failed to load, the sprint was completed, the project was archived or a filter left no
  task, no longer keeps live updates waiting until Escape: the page shows them at once
  (WI-238).
- A board or backlog filter whose tasks could not be read shows no cards, says the filter
  could not be applied, and offers Retry; it no longer keeps the previous filter's cards or
  stays loading. Cards are shown only for the filter that found them (WI-236).
- A board whose sprints cannot be read shows the error and Retry, with no columns, filter
  bar or "Add task". The new-sprint dialog says when it could not read the project's
  sprints, offers Retry and proposes no name or dates; a name or start date typed before
  the defaults arrive stays, and the empty dates are filled (WI-237).
- Saving a project's details or triage settings says "Saved." and no longer, now and then,
  that someone else changed the project; a change someone else makes during the save is
  shown once it answers (WI-235).
- A Portuguese interface has no English left: the sidebar toggle, the close button of every
  dialog and sheet, half a story point ("0,5") on the board and the task list, and new
  not-found and error pages, which follow your interface language (WI-202).
- A task whose title holds a long word without spaces no longer widens its board column
  over the next one: the word wraps inside its card, on the board and in the backlog
  (WI-198).
- Cursors refuse impossible dates, and name cursors fit the longest name (WI-051, WI-081,
  WI-121).
- A set password is never reported as a failure, and an account has one unused link at a
  time (WI-057, WI-059).
- Paged lists never show a row twice, and every response the API sends is documented
  (WI-080, WI-083).
- The live board applies only the latest load and keeps the newest state, and a reorder
  within one column reaches it (WI-082, WI-113, WI-123).
- An epic dated in the year `0000` is refused, and task lists stop reading descriptions
  (WI-114, WI-122).
- A parent's sub-task progress that changes during a drag on the board is no longer lost
  (WI-162).
- Board moves without dragging, contrast, dialog focus and reduced motion (WI-111,
  WI-129).

### Security

- Production setup requires a setup token, and production refuses the example session
  secret (WI-055, WI-112).
- Password hashing cannot starve the server, and a session change and its audit entry
  stand or fall together (WI-056, WI-058).
- Each production service gets only the secrets it needs (WI-079).
- No vulnerable esbuild in the dependency tree (WI-053).
- Failed API token attempts are limited per address, and stream heartbeats renew no
  session (WI-124, WI-125).
- Every image the example install pulls, and the image's base, is pinned by digest
  (WI-126, WI-127).
- The app's database role cannot create objects in the `public` schema on any PostgreSQL
  version: a migration revokes `CREATE` there from every role, which PostgreSQL before 15
  grants; the migrating role keeps its rights (WI-246).
- The image runs on Node.js 22.24.0, the security release of 2026-12-09 (High advisories in
  `http2`, `tls` and `crypto`), the example install's database runs on its current Alpine
  base, and the release workflow runs registry 3.1.5 (WI-251).

## 1.0.0-rc.3

### Before you upgrade

- An agent sees Symdeck: the MCP tools are named `symdeck_<verb>_<thing>` and no longer
  `opanel_`, the packages are `symdeck` and `@symdeck/mcp` with the command `symdeck-mcp`,
  and the OpenAPI document is titled Symdeck API. Rename any tool name an assistant's
  configuration allows or mentions; `OPANEL_URL` and `OPANEL_TOKEN` stay (WI-192).
- Change the maintenance line of your crontab to the one in `docs/operations.md`,
  "Maintenance", before you upgrade: it now runs `run --rm -T --no-deps app`, so a scheduled
  run never migrates the database, and the recovery command takes `--no-deps` too. "Going
  back" now covers a new version that migrated and never started: restore the backup
  (WI-244).
- If your own reverse proxy stands in front of Symdeck, give it the new body limits of
  `docs/operations.md`, "Reverse proxy and HTTPS": the 1 MB it suggested before refuses
  ticket attachments and project imports. The example install's proxy already has them
  (WI-209, WI-212, WI-213).

### Added

- An agent session selects its next work-item with `node --run work-item -- select`, which
  reserves an approved item before checking out its branch and skips one that has an open
  pull request. `takeover` continues that branch and pull request after the reservation is
  free (WI-249).

- An agent session can pause a reserved work-item and another session can resume it with
  `node --run work-item`. The command renews the reservation, publishes the work-item's
  branch, records a checkpoint on the task and resumes the published branch (WI-248).

- A Manager or Admin can confirm a project import with its attachments, history and
  explicit access grants. Imported authors are identified in the task detail, and
  external references keep their original keys and titles (WI-213).

- A person who can create projects can preview a project export before importing it.
  The preview reports a taken destination key, keeps internal links apart from external
  references, and suggests matches for people and teams. Project access is shown
  separately. Nothing is created (WI-212).

- Worker agents can reserve a work-item for one session at a time. Symdeck creates the
  task on first use and shows the active agent on it (WI-247).

- A manager who can manage a project can download a versioned copy of it, including its
  work, history, links and attachments, from the project settings. The copy has no
  installation credentials or sessions (WI-211).
- Ticket editors can remove an attachment to release project quota. Restoring a trashed
  ticket brings back access to the files it retained. Each removal appears in task history
  with the person who made it (WI-210).
- Upload and download ticket attachments with project storage quotas. Files remain in
  database backups and count towards quota while their ticket is in the trash (WI-209).

- A person can hide board columns for themself from a "Columns" menu above the board, and
  show them again in their place; the choice is kept per board and follows them to any
  browser, and nobody else's board changes. At least one column stays shown. The API has
  `GET` and `PUT /api/v1/projects/{projectId}/hidden-columns` for a person's own session
  (WI-227).
- Admins and Managers with project access can grant restricted project access to whole
  teams. Current members use their own role permissions. Live sync ends when someone
  loses their last source of project access (WI-207).
- Admins can restore grant management for a restricted project that has lost its last
  authorized Manager. Recovery and the resulting grant are audited. Admins still need an
  explicit grant to open the project's content (WI-208).
- Managers and Admins can create restricted projects with an explicit audience and manage
  direct access grants. API and MCP operations respect project visibility, and revocation
  closes active Live sync connections. Existing projects and legacy creation requests
  remain organization-visible (WI-206).
- A Done column on the board loads only its last 50 tasks, says "50+ tasks" while earlier
  ones are left, and shows them on request with "Show earlier tasks"; live updates and drag
  and drop work as before. `GET /api/v1/projects/{projectId}/tasks` takes `order=reverse`
  to read the board order from its end (WI-200).
- The interface-language catalog is complete: every English sentence has European
  Portuguese, one journey shows the language across sign-in, the profile, project columns
  and people, and the leftover English label maps are gone (WI-190).
- The people, teams and agents pages follow your interface language: their lists, dialogs,
  empty states and timestamps; a person's name, a team's name and an agent's name stay as
  written (WI-189).
- Releases: a release workflow checks a version and its commit, builds the image once, checks
  it, and publishes it as `ghcr.io/magalvo/symdeck` with a provenance attestation, the tag and
  the release notes; the example install names its image in `OPANEL_IMAGE`, and the guide
  installs a release by tag and digest and upgrades by naming the new image (WI-195).
- The epics page follows your interface language: its list, dialogs, empty states, progress
  and dates; an epic's title and description stay as written (WI-187).
- Sprints follow your interface language: the active sprint's header, the sprint backlog,
  the sprint dialogs, the completed sprints, their dates and counts, and the refusals and
  field errors; a sprint's name and goal and the column names stay as written (WI-188).
- A task's activity follows your interface language: each change reads as one sentence, with
  its relative and full time, while titles, column names and comments stay as written
  (WI-185).
- The task page and the task dialog follow your interface language: fields, buttons, empty
  states, sub-tasks, links, bug reports, times, and the sentences for refusals and field
  errors; the title, description and every stored name stay as written (WI-184).
- The projects list, a project's header and tabs, and its settings follow your interface
  language; a project's name, its column names and its label names stay as written
  (WI-186).
- The task list and the filters of the board, the backlog and the list follow your interface
  language, its dates too; a category filter reads the category's words, a column filter
  the column's stored name (WI-183).
- The navigation, the account menu, the theme menu and the home page follow your interface
  language, and so does a task's due date wherever it is shown; stored names stay as
  written (WI-181).
- Sign-in, first-time setup and the invitation page open in your browser's language when it
  is English or European Portuguese, and in English otherwise; a switch there keeps your
  choice for the next visit without changing your account (WI-180).
- A Claude Code cloud session prepares itself: the environment's setup script, written in
  doc 0009 and the contributing guide, installs everything but the database, and the
  session-start hook starts Docker if needed, starts the database and migrates it in every
  session. `node --run bootstrap` installs a missing corepack with npm (WI-176).
- Your profile sets your interface language, English or Português; the open page follows at
  once, and so does your other tab when you come back to it. `GET` and `PATCH /api/v1/me`
  carry `interfaceLanguage` for a person only (WI-179).
- A new worktree prepares itself: Claude Code copies the env files into it, its first
  session installs the dependencies and starts the database if it is down, and
  `node --run bootstrap` copies the env files from the main checkout (WI-175).
- The home page's three counts rise to their number once, in 0.4 seconds; with reduced
  motion they show the number at once (WI-170).
- The Claude desktop app's preview pane runs the app of the session's checkout on port 3000,
  from a committed `.claude/launch.json` (WI-177).
- `node --run bootstrap` prepares a checkout in one command, and records a database port
  other than 5432 where Compose, the app and the tests read it (WI-174).
- Codex, Claude Code and Grok Build get the same 22 project skills from one sync command (WI-178).
- The home page lists your open tasks, what is overdue, bugs no one has picked up, and
  recent projects (WI-173).
- People and agents show their initials on a colour of their own, in the account menu, on
  board cards, in the list, on the People page and in a team (WI-171).
- The Next.js app, PostgreSQL, the quality gate and CI (WT-01).
- Accounts, email and password sign-in, invitations, roles and the permission layer (WT-02).
- Projects, teams, kanban columns, epics and tasks, assigned to teams and people (WT-03).
- Boards that follow every change live, through Server-Sent Events (WT-04).
- Agent accounts with scoped API tokens, shown once and stored hashed (WT-05).
- Bug reports from QA agents, triaged to the team that owns the layer at fault, with
  fingerprints, repeats and regressions (WT-06).
- The backlog, priority, due dates and labels (WT-07).
- Search, filters, the list view and each task's activity timeline (WT-08).
- Sub-tasks and links between tasks (WT-09).
- Sprints and story points (WT-10).
- The MCP server, which gives AI assistants the API as tools (WT-11).
- The production image, the example install, and the operations guide: install, upgrade,
  going back, backup and restore, Admin recovery, maintenance (WT-12).
- Optional add-ons outside the app, starting with PostHog error-tracking alerts (WT-13).
- Help next to the fields people fill in (WI-151).
- Opanel's version in the account menu and the image's label, this changelog and
  `SECURITY.md` (WI-153).

### Changed

- Every page follows one set of rules: lists, detail pages and forms each have one width; an
  empty list says so in the same box, with the button that fills it; "Delete team", "Archive
  project" and "Disable agent" are in a "Danger zone" at the foot of their page, and "Delete
  task" is in a menu in the task's header; and the task page's lists of choices look like the
  rest of the app (WI-250).
- Sign-in, setting a password from a link, inviting a person, the profile, an agent's page,
  the task list and a project's pages name a refusal in words, in English or Portuguese, such
  as "You are not allowed to do this." or "Too many requests. Wait a moment and try again.",
  instead of one fixed sentence; the sentences they already had for a specific failure stay,
  and sign-in still never says whether an email exists (WI-239).
- An MCP server that cannot start (its address, its token or its agent) still connects, but
  offers only `symdeck_whoami`, whose answer names the cause and its fix, so the assistant
  shows it without starting the server by hand. A rejected token's message names a disabled
  agent too, and spaces or line breaks around `OPANEL_TOKEN` are ignored (WI-234).
- Each area of the interface's sentences is registered once, and a test refuses a key
  repeated across areas or a Portuguese sentence with no English one in its area. What you
  read does not change (WI-233).
- The OpenAPI document gives every operation its `500 internal_error`, and each operation
  answers only the problem codes its document lists: outside production an undeclared code
  fails the test that provokes it, and in production it is answered as before and logged as
  a warning. What any operation answers does not change (WI-232).
- The open sprints on the board and the backlog follow the view's own live sync: one stream
  listener, one first load and one hold per view, and a sprint started or completed elsewhere
  reloads the view by itself. What you see does not change; a sprint's progress that lands
  while your own move is being saved now waits for it, as the tasks do (WI-205).
- A refusal of the API reads the same sentence on every page, in the interface language:
  an archived project, a name already taken or a sprint rule no longer has a wording per
  page, and a refusal a page did not expect (such as "You are not allowed to do this.")
  is said in words instead of a generic "Could not save" (WI-204).
- A project's List tab opens the project's own list, `/projects/KEY/list`, under its name
  and tabs: the same filters and order as the list across projects without the Project
  menu, and a task opens as a dialog over it; `/tasks` stays for every project (WI-201).
- A project's settings page has one Save, with Discard changes, in a bar at the bottom:
  it saves the details and the triage teams that changed, in turn, and says what was
  saved or why not; columns, sprints and labels keep their own dialogs (WI-199).
- The guides, the canonical docs and the license name Symdeck, and so do their example
  hostnames; commands keep the `opanel` database, roles, Compose projects and the
  `OPANEL_` variables, so an existing install is unchanged (WI-193).
- A person sees the product as Symdeck: the brand, the document title, the version line,
  the system speaker, and the sentences that name the product (WI-191).
- The board and the backlog follow your interface language: their buttons, empty states,
  counts, menus, announcements and the "Add task" dialog, and on each card the type,
  priority, severity, story points and due date. Column names, titles and the order stay as
  stored (WI-182).
- Every **Problem code** lives in one **Problem catalogue**; error factories take status
  and default detail from it (WI-164).
- Every API error response that can answer several **Problem codes** lists them, and the
  OpenAPI document describes each from the **Problem catalogue** (WI-165).
- Canonical doc 0004's error code tables give each code the catalogue's status and meaning,
  and tests keep them and the agents guide in step with the catalogue (WI-166).
- Development runs as the Compose project `opanel-dev`, so it never shares data with the
  example install (WI-152).
- A calmer, more colourful look: greys tinted toward the blue accent, success, warning and
  info colours, board columns marked by category, tinted task type icons, and the current
  page highlighted in the sidebar (WI-155).
- The task page and dialog show the content in a main column and the properties in a
  panel beside it (WI-156).
- The API reference describes each operation's `400` from the parts of its request, and
  derives its `413` and `415`; responses are unchanged (WI-158).
- The web UI and the MCP server share one client for the API, built from its endpoint
  contracts; the board is its first user and behaves as before (WI-159).
- Every screen of the web UI calls the API through that client, and behaves as before
  (WI-160).
- Every MCP tool calls the API through that client; a problem code from a newer Opanel is
  reported as that code, where it was an unexpected answer (WI-161).
- The board's live sync is one module of its own; a change saved on the task page now waits
  while a card is dragged or moved or the board loads, and a task moved there to another
  column appears at its place in that column, not at its end (WI-162).
- The backlog follows the board's live-sync rules from a core both share: a change read or
  saved on the task page during a drag, a move or a load waits until it ends, and a slow read
  no longer puts an older version of a row back (WI-163).
- A task's editable fields are declared in one catalogue, and every task history entry is
  written one way: when a change moves a task's column and its sprint together, "moved"
  now comes before "sprint changed" on every path, and a timeline line it cannot read
  names the field ("changed the team"). The API describes each history field (WI-167).
- The rules of updating a task are decided in one module with no database access, each
  tested on its own; every update is accepted or refused as before (WI-168).
- Creating a task is decided by the same module as updating it, so each rule of the two is
  written once; every creation is accepted or refused as before (WI-169).
- The sprint rules of a task write (sprints off, a sub-task's sprint, a completed sprint)
  are checked in one place; every task write is accepted or refused as before (WI-172).
- The development and test tooling: dependency triage, parallel test databases and
  worktrees, the formatting gate and the docs index check, and steadier end-to-end tests
  (WI-052, WI-054, WI-060, WI-061, WI-084, WI-085, WI-095 to WI-098, WI-103, WI-128).

### Fixed

- A health check no longer leaves its database query running after it answers "degraded":
  the database ends the query at the check's deadline, and checks that arrive while one is
  waiting share its answer, so probing a slow database does not fill the connection pool.
  The health response, its status codes and its log line are unchanged (WI-245).
- A task page shows its newest activity: a late answer to an older read no longer replaces a
  newer one or removes the comment just added, a change reads only the last page of activity,
  and "Comments only" says there are no comments only once every page is read. Its sprint
  options keep the newest answer, and a Viewer's task shows a sprint's new name after a
  rename (WI-241).
- A board left while a live update was being placed no longer reloads in the background
  when that update fails to read (WI-243).
- The completed-sprints panel stays closed when closed before its list arrives, shows only
  its newest list, and shows a sprint completed while it is open (WI-242).
- Starting or completing a sprint of thousands of tasks no longer fails and changes nothing,
  and a sprint whose story points reach 1 000 000 can be completed. The upgrade widens the
  sprints' frozen point totals, rewriting the `sprints` table once (WI-240).
- A keyboard drag on the board or the backlog that ends without a drop, because the page
  failed to load, the sprint was completed, the project was archived or a filter left no
  task, no longer keeps live updates waiting until Escape: the page shows them at once
  (WI-238).
- A board or backlog filter whose tasks could not be read shows no cards, says the filter
  could not be applied, and offers Retry; it no longer keeps the previous filter's cards or
  stays loading. Cards are shown only for the filter that found them (WI-236).
- A board whose sprints cannot be read shows the error and Retry, with no columns, filter
  bar or "Add task". The new-sprint dialog says when it could not read the project's
  sprints, offers Retry and proposes no name or dates; a name or start date typed before
  the defaults arrive stays, and the empty dates are filled (WI-237).
- Saving a project's details or triage settings says "Saved." and no longer, now and then,
  that someone else changed the project; a change someone else makes during the save is
  shown once it answers (WI-235).
- A Portuguese interface has no English left: the sidebar toggle, the close button of every
  dialog and sheet, half a story point ("0,5") on the board and the task list, and new
  not-found and error pages, which follow your interface language (WI-202).
- A task whose title holds a long word without spaces no longer widens its board column
  over the next one: the word wraps inside its card, on the board and in the backlog
  (WI-198).
- Cursors refuse impossible dates, and name cursors fit the longest name (WI-051, WI-081,
  WI-121).
- A set password is never reported as a failure, and an account has one unused link at a
  time (WI-057, WI-059).
- Paged lists never show a row twice, and every response the API sends is documented
  (WI-080, WI-083).
- The live board applies only the latest load and keeps the newest state, and a reorder
  within one column reaches it (WI-082, WI-113, WI-123).
- An epic dated in the year `0000` is refused, and task lists stop reading descriptions
  (WI-114, WI-122).
- A parent's sub-task progress that changes during a drag on the board is no longer lost
  (WI-162).
- Board moves without dragging, contrast, dialog focus and reduced motion (WI-111,
  WI-129).

### Security

- Production setup requires a setup token, and production refuses the example session
  secret (WI-055, WI-112).
- Password hashing cannot starve the server, and a session change and its audit entry
  stand or fall together (WI-056, WI-058).
- Each production service gets only the secrets it needs (WI-079).
- No vulnerable esbuild in the dependency tree (WI-053).
- Failed API token attempts are limited per address, and stream heartbeats renew no
  session (WI-124, WI-125).
- Every image the example install pulls, and the image's base, is pinned by digest
  (WI-126, WI-127).
- The app's database role cannot create objects in the `public` schema on any PostgreSQL
  version: a migration revokes `CREATE` there from every role, which PostgreSQL before 15
  grants; the migrating role keeps its rights (WI-246).
- The image runs on Node.js 22.24.0, the security release of 2026-12-09 (High advisories in
  `http2`, `tls` and `crypto`), the example install's database runs on its current Alpine
  base, and the release workflow runs registry 3.1.5 (WI-251).

## 1.0.0-rc.2

### Before you upgrade

- An agent sees Symdeck: the MCP tools are named `symdeck_<verb>_<thing>` and no longer
  `opanel_`, the packages are `symdeck` and `@symdeck/mcp` with the command `symdeck-mcp`,
  and the OpenAPI document is titled Symdeck API. Rename any tool name an assistant's
  configuration allows or mentions; `OPANEL_URL` and `OPANEL_TOKEN` stay (WI-192).
- Change the maintenance line of your crontab to the one in `docs/operations.md`,
  "Maintenance", before you upgrade: it now runs `run --rm -T --no-deps app`, so a scheduled
  run never migrates the database, and the recovery command takes `--no-deps` too. "Going
  back" now covers a new version that migrated and never started: restore the backup
  (WI-244).

### Added

- A person can hide board columns for themself from a "Columns" menu above the board, and
  show them again in their place; the choice is kept per board and follows them to any
  browser, and nobody else's board changes. At least one column stays shown. The API has
  `GET` and `PUT /api/v1/projects/{projectId}/hidden-columns` for a person's own session
  (WI-227).
- Admins and Managers with project access can grant restricted project access to whole
  teams. Current members use their own role permissions. Live sync ends when someone
  loses their last source of project access (WI-207).
- Admins can restore grant management for a restricted project that has lost its last
  authorized Manager. Recovery and the resulting grant are audited. Admins still need an
  explicit grant to open the project's content (WI-208).
- Managers and Admins can create restricted projects with an explicit audience and manage
  direct access grants. API and MCP operations respect project visibility, and revocation
  closes active Live sync connections. Existing projects and legacy creation requests
  remain organization-visible (WI-206).
- A Done column on the board loads only its last 50 tasks, says "50+ tasks" while earlier
  ones are left, and shows them on request with "Show earlier tasks"; live updates and drag
  and drop work as before. `GET /api/v1/projects/{projectId}/tasks` takes `order=reverse`
  to read the board order from its end (WI-200).
- The interface-language catalog is complete: every English sentence has European
  Portuguese, one journey shows the language across sign-in, the profile, project columns
  and people, and the leftover English label maps are gone (WI-190).
- The people, teams and agents pages follow your interface language: their lists, dialogs,
  empty states and timestamps; a person's name, a team's name and an agent's name stay as
  written (WI-189).
- Releases: a release workflow checks a version and its commit, builds the image once, checks
  it, and publishes it as `ghcr.io/magalvo/symdeck` with a provenance attestation, the tag and
  the release notes; the example install names its image in `OPANEL_IMAGE`, and the guide
  installs a release by tag and digest and upgrades by naming the new image (WI-195).
- The epics page follows your interface language: its list, dialogs, empty states, progress
  and dates; an epic's title and description stay as written (WI-187).
- Sprints follow your interface language: the active sprint's header, the sprint backlog,
  the sprint dialogs, the completed sprints, their dates and counts, and the refusals and
  field errors; a sprint's name and goal and the column names stay as written (WI-188).
- A task's activity follows your interface language: each change reads as one sentence, with
  its relative and full time, while titles, column names and comments stay as written
  (WI-185).
- The task page and the task dialog follow your interface language: fields, buttons, empty
  states, sub-tasks, links, bug reports, times, and the sentences for refusals and field
  errors; the title, description and every stored name stay as written (WI-184).
- The projects list, a project's header and tabs, and its settings follow your interface
  language; a project's name, its column names and its label names stay as written
  (WI-186).
- The task list and the filters of the board, the backlog and the list follow your interface
  language, its dates too; a category filter reads the category's words, a column filter
  the column's stored name (WI-183).
- The navigation, the account menu, the theme menu and the home page follow your interface
  language, and so does a task's due date wherever it is shown; stored names stay as
  written (WI-181).
- Sign-in, first-time setup and the invitation page open in your browser's language when it
  is English or European Portuguese, and in English otherwise; a switch there keeps your
  choice for the next visit without changing your account (WI-180).
- A Claude Code cloud session prepares itself: the environment's setup script, written in
  doc 0009 and the contributing guide, installs everything but the database, and the
  session-start hook starts Docker if needed, starts the database and migrates it in every
  session. `node --run bootstrap` installs a missing corepack with npm (WI-176).
- Your profile sets your interface language, English or Português; the open page follows at
  once, and so does your other tab when you come back to it. `GET` and `PATCH /api/v1/me`
  carry `interfaceLanguage` for a person only (WI-179).
- A new worktree prepares itself: Claude Code copies the env files into it, its first
  session installs the dependencies and starts the database if it is down, and
  `node --run bootstrap` copies the env files from the main checkout (WI-175).
- The home page's three counts rise to their number once, in 0.4 seconds; with reduced
  motion they show the number at once (WI-170).
- The Claude desktop app's preview pane runs the app of the session's checkout on port 3000,
  from a committed `.claude/launch.json` (WI-177).
- `node --run bootstrap` prepares a checkout in one command, and records a database port
  other than 5432 where Compose, the app and the tests read it (WI-174).
- Codex, Claude Code and Grok Build get the same 22 project skills from one sync command (WI-178).
- The home page lists your open tasks, what is overdue, bugs no one has picked up, and
  recent projects (WI-173).
- People and agents show their initials on a colour of their own, in the account menu, on
  board cards, in the list, on the People page and in a team (WI-171).
- The Next.js app, PostgreSQL, the quality gate and CI (WT-01).
- Accounts, email and password sign-in, invitations, roles and the permission layer (WT-02).
- Projects, teams, kanban columns, epics and tasks, assigned to teams and people (WT-03).
- Boards that follow every change live, through Server-Sent Events (WT-04).
- Agent accounts with scoped API tokens, shown once and stored hashed (WT-05).
- Bug reports from QA agents, triaged to the team that owns the layer at fault, with
  fingerprints, repeats and regressions (WT-06).
- The backlog, priority, due dates and labels (WT-07).
- Search, filters, the list view and each task's activity timeline (WT-08).
- Sub-tasks and links between tasks (WT-09).
- Sprints and story points (WT-10).
- The MCP server, which gives AI assistants the API as tools (WT-11).
- The production image, the example install, and the operations guide: install, upgrade,
  going back, backup and restore, Admin recovery, maintenance (WT-12).
- Optional add-ons outside the app, starting with PostHog error-tracking alerts (WT-13).
- Help next to the fields people fill in (WI-151).
- Opanel's version in the account menu and the image's label, this changelog and
  `SECURITY.md` (WI-153).

### Changed

- Sign-in, setting a password from a link, inviting a person, the profile, an agent's page,
  the task list and a project's pages name a refusal in words, in English or Portuguese, such
  as "You are not allowed to do this." or "Too many requests. Wait a moment and try again.",
  instead of one fixed sentence; the sentences they already had for a specific failure stay,
  and sign-in still never says whether an email exists (WI-239).
- An MCP server that cannot start (its address, its token or its agent) still connects, but
  offers only `symdeck_whoami`, whose answer names the cause and its fix, so the assistant
  shows it without starting the server by hand. A rejected token's message names a disabled
  agent too, and spaces or line breaks around `OPANEL_TOKEN` are ignored (WI-234).
- Each area of the interface's sentences is registered once, and a test refuses a key
  repeated across areas or a Portuguese sentence with no English one in its area. What you
  read does not change (WI-233).
- The OpenAPI document gives every operation its `500 internal_error`, and each operation
  answers only the problem codes its document lists: outside production an undeclared code
  fails the test that provokes it, and in production it is answered as before and logged as
  a warning. What any operation answers does not change (WI-232).
- The open sprints on the board and the backlog follow the view's own live sync: one stream
  listener, one first load and one hold per view, and a sprint started or completed elsewhere
  reloads the view by itself. What you see does not change; a sprint's progress that lands
  while your own move is being saved now waits for it, as the tasks do (WI-205).
- A refusal of the API reads the same sentence on every page, in the interface language:
  an archived project, a name already taken or a sprint rule no longer has a wording per
  page, and a refusal a page did not expect (such as "You are not allowed to do this.")
  is said in words instead of a generic "Could not save" (WI-204).
- A project's List tab opens the project's own list, `/projects/KEY/list`, under its name
  and tabs: the same filters and order as the list across projects without the Project
  menu, and a task opens as a dialog over it; `/tasks` stays for every project (WI-201).
- A project's settings page has one Save, with Discard changes, in a bar at the bottom:
  it saves the details and the triage teams that changed, in turn, and says what was
  saved or why not; columns, sprints and labels keep their own dialogs (WI-199).
- The guides, the canonical docs and the license name Symdeck, and so do their example
  hostnames; commands keep the `opanel` database, roles, Compose projects and the
  `OPANEL_` variables, so an existing install is unchanged (WI-193).
- A person sees the product as Symdeck: the brand, the document title, the version line,
  the system speaker, and the sentences that name the product (WI-191).
- The board and the backlog follow your interface language: their buttons, empty states,
  counts, menus, announcements and the "Add task" dialog, and on each card the type,
  priority, severity, story points and due date. Column names, titles and the order stay as
  stored (WI-182).
- Every **Problem code** lives in one **Problem catalogue**; error factories take status
  and default detail from it (WI-164).
- Every API error response that can answer several **Problem codes** lists them, and the
  OpenAPI document describes each from the **Problem catalogue** (WI-165).
- Canonical doc 0004's error code tables give each code the catalogue's status and meaning,
  and tests keep them and the agents guide in step with the catalogue (WI-166).
- Development runs as the Compose project `opanel-dev`, so it never shares data with the
  example install (WI-152).
- A calmer, more colourful look: greys tinted toward the blue accent, success, warning and
  info colours, board columns marked by category, tinted task type icons, and the current
  page highlighted in the sidebar (WI-155).
- The task page and dialog show the content in a main column and the properties in a
  panel beside it (WI-156).
- The API reference describes each operation's `400` from the parts of its request, and
  derives its `413` and `415`; responses are unchanged (WI-158).
- The web UI and the MCP server share one client for the API, built from its endpoint
  contracts; the board is its first user and behaves as before (WI-159).
- Every screen of the web UI calls the API through that client, and behaves as before
  (WI-160).
- Every MCP tool calls the API through that client; a problem code from a newer Opanel is
  reported as that code, where it was an unexpected answer (WI-161).
- The board's live sync is one module of its own; a change saved on the task page now waits
  while a card is dragged or moved or the board loads, and a task moved there to another
  column appears at its place in that column, not at its end (WI-162).
- The backlog follows the board's live-sync rules from a core both share: a change read or
  saved on the task page during a drag, a move or a load waits until it ends, and a slow read
  no longer puts an older version of a row back (WI-163).
- A task's editable fields are declared in one catalogue, and every task history entry is
  written one way: when a change moves a task's column and its sprint together, "moved"
  now comes before "sprint changed" on every path, and a timeline line it cannot read
  names the field ("changed the team"). The API describes each history field (WI-167).
- The rules of updating a task are decided in one module with no database access, each
  tested on its own; every update is accepted or refused as before (WI-168).
- Creating a task is decided by the same module as updating it, so each rule of the two is
  written once; every creation is accepted or refused as before (WI-169).
- The sprint rules of a task write (sprints off, a sub-task's sprint, a completed sprint)
  are checked in one place; every task write is accepted or refused as before (WI-172).
- The development and test tooling: dependency triage, parallel test databases and
  worktrees, the formatting gate and the docs index check, and steadier end-to-end tests
  (WI-052, WI-054, WI-060, WI-061, WI-084, WI-085, WI-095 to WI-098, WI-103, WI-128).

### Fixed

- A health check no longer leaves its database query running after it answers "degraded":
  the database ends the query at the check's deadline, and checks that arrive while one is
  waiting share its answer, so probing a slow database does not fill the connection pool.
  The health response, its status codes and its log line are unchanged (WI-245).
- A task page shows its newest activity: a late answer to an older read no longer replaces a
  newer one or removes the comment just added, a change reads only the last page of activity,
  and "Comments only" says there are no comments only once every page is read. Its sprint
  options keep the newest answer, and a Viewer's task shows a sprint's new name after a
  rename (WI-241).
- A board left while a live update was being placed no longer reloads in the background
  when that update fails to read (WI-243).
- The completed-sprints panel stays closed when closed before its list arrives, shows only
  its newest list, and shows a sprint completed while it is open (WI-242).
- Starting or completing a sprint of thousands of tasks no longer fails and changes nothing,
  and a sprint whose story points reach 1 000 000 can be completed. The upgrade widens the
  sprints' frozen point totals, rewriting the `sprints` table once (WI-240).
- A keyboard drag on the board or the backlog that ends without a drop, because the page
  failed to load, the sprint was completed, the project was archived or a filter left no
  task, no longer keeps live updates waiting until Escape: the page shows them at once
  (WI-238).
- A board or backlog filter whose tasks could not be read shows no cards, says the filter
  could not be applied, and offers Retry; it no longer keeps the previous filter's cards or
  stays loading. Cards are shown only for the filter that found them (WI-236).
- A board whose sprints cannot be read shows the error and Retry, with no columns, filter
  bar or "Add task". The new-sprint dialog says when it could not read the project's
  sprints, offers Retry and proposes no name or dates; a name or start date typed before
  the defaults arrive stays, and the empty dates are filled (WI-237).
- Saving a project's details or triage settings says "Saved." and no longer, now and then,
  that someone else changed the project; a change someone else makes during the save is
  shown once it answers (WI-235).
- A Portuguese interface has no English left: the sidebar toggle, the close button of every
  dialog and sheet, half a story point ("0,5") on the board and the task list, and new
  not-found and error pages, which follow your interface language (WI-202).
- A task whose title holds a long word without spaces no longer widens its board column
  over the next one: the word wraps inside its card, on the board and in the backlog
  (WI-198).
- Cursors refuse impossible dates, and name cursors fit the longest name (WI-051, WI-081,
  WI-121).
- A set password is never reported as a failure, and an account has one unused link at a
  time (WI-057, WI-059).
- Paged lists never show a row twice, and every response the API sends is documented
  (WI-080, WI-083).
- The live board applies only the latest load and keeps the newest state, and a reorder
  within one column reaches it (WI-082, WI-113, WI-123).
- An epic dated in the year `0000` is refused, and task lists stop reading descriptions
  (WI-114, WI-122).
- A parent's sub-task progress that changes during a drag on the board is no longer lost
  (WI-162).
- Board moves without dragging, contrast, dialog focus and reduced motion (WI-111,
  WI-129).

### Security

- Production setup requires a setup token, and production refuses the example session
  secret (WI-055, WI-112).
- Password hashing cannot starve the server, and a session change and its audit entry
  stand or fall together (WI-056, WI-058).
- Each production service gets only the secrets it needs (WI-079).
- No vulnerable esbuild in the dependency tree (WI-053).
- Failed API token attempts are limited per address, and stream heartbeats renew no
  session (WI-124, WI-125).
- Every image the example install pulls, and the image's base, is pinned by digest
  (WI-126, WI-127).
- The app's database role cannot create objects in the `public` schema on any PostgreSQL
  version: a migration revokes `CREATE` there from every role, which PostgreSQL before 15
  grants; the migrating role keeps its rights (WI-246).

## 1.0.0-rc.1

### Before you upgrade

- An agent sees Symdeck: the MCP tools are named `symdeck_<verb>_<thing>` and no longer
  `opanel_`, the packages are `symdeck` and `@symdeck/mcp` with the command `symdeck-mcp`,
  and the OpenAPI document is titled Symdeck API. Rename any tool name an assistant's
  configuration allows or mentions; `OPANEL_URL` and `OPANEL_TOKEN` stay (WI-192).

### Added

- The interface-language catalog is complete: every English sentence has European
  Portuguese, one journey shows the language across sign-in, the profile, project columns
  and people, and the leftover English label maps are gone (WI-190).
- The people, teams and agents pages follow your interface language: their lists, dialogs,
  empty states and timestamps; a person's name, a team's name and an agent's name stay as
  written (WI-189).
- Releases: a release workflow checks a version and its commit, builds the image once, checks
  it, and publishes it as `ghcr.io/magalvo/symdeck` with a provenance attestation, the tag and
  the release notes; the example install names its image in `OPANEL_IMAGE`, and the guide
  installs a release by tag and digest and upgrades by naming the new image (WI-195).
- The epics page follows your interface language: its list, dialogs, empty states, progress
  and dates; an epic's title and description stay as written (WI-187).
- Sprints follow your interface language: the active sprint's header, the sprint backlog,
  the sprint dialogs, the completed sprints, their dates and counts, and the refusals and
  field errors; a sprint's name and goal and the column names stay as written (WI-188).
- A task's activity follows your interface language: each change reads as one sentence, with
  its relative and full time, while titles, column names and comments stay as written
  (WI-185).
- The task page and the task dialog follow your interface language: fields, buttons, empty
  states, sub-tasks, links, bug reports, times, and the sentences for refusals and field
  errors; the title, description and every stored name stay as written (WI-184).
- The projects list, a project's header and tabs, and its settings follow your interface
  language; a project's name, its column names and its label names stay as written
  (WI-186).
- The task list and the filters of the board, the backlog and the list follow your interface
  language, its dates too; a category filter reads the category's words, a column filter
  the column's stored name (WI-183).
- The navigation, the account menu, the theme menu and the home page follow your interface
  language, and so does a task's due date wherever it is shown; stored names stay as
  written (WI-181).
- Sign-in, first-time setup and the invitation page open in your browser's language when it
  is English or European Portuguese, and in English otherwise; a switch there keeps your
  choice for the next visit without changing your account (WI-180).
- A Claude Code cloud session prepares itself: the environment's setup script, written in
  doc 0009 and the contributing guide, installs everything but the database, and the
  session-start hook starts Docker if needed, starts the database and migrates it in every
  session. `node --run bootstrap` installs a missing corepack with npm (WI-176).
- Your profile sets your interface language, English or Português; the open page follows at
  once, and so does your other tab when you come back to it. `GET` and `PATCH /api/v1/me`
  carry `interfaceLanguage` for a person only (WI-179).
- A new worktree prepares itself: Claude Code copies the env files into it, its first
  session installs the dependencies and starts the database if it is down, and
  `node --run bootstrap` copies the env files from the main checkout (WI-175).
- The home page's three counts rise to their number once, in 0.4 seconds; with reduced
  motion they show the number at once (WI-170).
- The Claude desktop app's preview pane runs the app of the session's checkout on port 3000,
  from a committed `.claude/launch.json` (WI-177).
- `node --run bootstrap` prepares a checkout in one command, and records a database port
  other than 5432 where Compose, the app and the tests read it (WI-174).
- Codex, Claude Code and Grok Build get the same 22 project skills from one sync command (WI-178).
- The home page lists your open tasks, what is overdue, bugs no one has picked up, and
  recent projects (WI-173).
- People and agents show their initials on a colour of their own, in the account menu, on
  board cards, in the list, on the People page and in a team (WI-171).
- The Next.js app, PostgreSQL, the quality gate and CI (WT-01).
- Accounts, email and password sign-in, invitations, roles and the permission layer (WT-02).
- Projects, teams, kanban columns, epics and tasks, assigned to teams and people (WT-03).
- Boards that follow every change live, through Server-Sent Events (WT-04).
- Agent accounts with scoped API tokens, shown once and stored hashed (WT-05).
- Bug reports from QA agents, triaged to the team that owns the layer at fault, with
  fingerprints, repeats and regressions (WT-06).
- The backlog, priority, due dates and labels (WT-07).
- Search, filters, the list view and each task's activity timeline (WT-08).
- Sub-tasks and links between tasks (WT-09).
- Sprints and story points (WT-10).
- The MCP server, which gives AI assistants the API as tools (WT-11).
- The production image, the example install, and the operations guide: install, upgrade,
  going back, backup and restore, Admin recovery, maintenance (WT-12).
- Optional add-ons outside the app, starting with PostHog error-tracking alerts (WT-13).
- Help next to the fields people fill in (WI-151).
- Opanel's version in the account menu and the image's label, this changelog and
  `SECURITY.md` (WI-153).

### Changed

- The guides, the canonical docs and the license name Symdeck, and so do their example
  hostnames; commands keep the `opanel` database, roles, Compose projects and the
  `OPANEL_` variables, so an existing install is unchanged (WI-193).
- A person sees the product as Symdeck: the brand, the document title, the version line,
  the system speaker, and the sentences that name the product (WI-191).
- The board and the backlog follow your interface language: their buttons, empty states,
  counts, menus, announcements and the "Add task" dialog, and on each card the type,
  priority, severity, story points and due date. Column names, titles and the order stay as
  stored (WI-182).
- Every **Problem code** lives in one **Problem catalogue**; error factories take status
  and default detail from it (WI-164).
- Every API error response that can answer several **Problem codes** lists them, and the
  OpenAPI document describes each from the **Problem catalogue** (WI-165).
- Canonical doc 0004's error code tables give each code the catalogue's status and meaning,
  and tests keep them and the agents guide in step with the catalogue (WI-166).
- Development runs as the Compose project `opanel-dev`, so it never shares data with the
  example install (WI-152).
- A calmer, more colourful look: greys tinted toward the blue accent, success, warning and
  info colours, board columns marked by category, tinted task type icons, and the current
  page highlighted in the sidebar (WI-155).
- The task page and dialog show the content in a main column and the properties in a
  panel beside it (WI-156).
- The API reference describes each operation's `400` from the parts of its request, and
  derives its `413` and `415`; responses are unchanged (WI-158).
- The web UI and the MCP server share one client for the API, built from its endpoint
  contracts; the board is its first user and behaves as before (WI-159).
- Every screen of the web UI calls the API through that client, and behaves as before
  (WI-160).
- Every MCP tool calls the API through that client; a problem code from a newer Opanel is
  reported as that code, where it was an unexpected answer (WI-161).
- The board's live sync is one module of its own; a change saved on the task page now waits
  while a card is dragged or moved or the board loads, and a task moved there to another
  column appears at its place in that column, not at its end (WI-162).
- The backlog follows the board's live-sync rules from a core both share: a change read or
  saved on the task page during a drag, a move or a load waits until it ends, and a slow read
  no longer puts an older version of a row back (WI-163).
- A task's editable fields are declared in one catalogue, and every task history entry is
  written one way: when a change moves a task's column and its sprint together, "moved"
  now comes before "sprint changed" on every path, and a timeline line it cannot read
  names the field ("changed the team"). The API describes each history field (WI-167).
- The rules of updating a task are decided in one module with no database access, each
  tested on its own; every update is accepted or refused as before (WI-168).
- Creating a task is decided by the same module as updating it, so each rule of the two is
  written once; every creation is accepted or refused as before (WI-169).
- The sprint rules of a task write (sprints off, a sub-task's sprint, a completed sprint)
  are checked in one place; every task write is accepted or refused as before (WI-172).
- The development and test tooling: dependency triage, parallel test databases and
  worktrees, the formatting gate and the docs index check, and steadier end-to-end tests
  (WI-052, WI-054, WI-060, WI-061, WI-084, WI-085, WI-095 to WI-098, WI-103, WI-128).

### Fixed

- Cursors refuse impossible dates, and name cursors fit the longest name (WI-051, WI-081,
  WI-121).
- A set password is never reported as a failure, and an account has one unused link at a
  time (WI-057, WI-059).
- Paged lists never show a row twice, and every response the API sends is documented
  (WI-080, WI-083).
- The live board applies only the latest load and keeps the newest state, and a reorder
  within one column reaches it (WI-082, WI-113, WI-123).
- An epic dated in the year `0000` is refused, and task lists stop reading descriptions
  (WI-114, WI-122).
- A parent's sub-task progress that changes during a drag on the board is no longer lost
  (WI-162).
- Board moves without dragging, contrast, dialog focus and reduced motion (WI-111,
  WI-129).

### Security

- Production setup requires a setup token, and production refuses the example session
  secret (WI-055, WI-112).
- Password hashing cannot starve the server, and a session change and its audit entry
  stand or fall together (WI-056, WI-058).
- Each production service gets only the secrets it needs (WI-079).
- No vulnerable esbuild in the dependency tree (WI-053).
- Failed API token attempts are limited per address, and stream heartbeats renew no
  session (WI-124, WI-125).
- Every image the example install pulls, and the image's base, is pinned by digest
  (WI-126, WI-127).
