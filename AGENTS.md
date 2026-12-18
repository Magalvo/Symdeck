# AGENTS.md — Symdeck project constitution

> Status: **Approved** by the owner on 2026-11-12. Changes require owner approval.
> This file is the first thing every contributor (human or AI) reads. Keep it under 300 lines.

## 1. Purpose

Symdeck is an open-source (MIT) project management web app: a modern Jira alternative built
from day one for **human engineering teams and autonomous AI agents working side by side**.

Three pillars:

1. **Task management** — projects, epics, tasks, kanban columns, statuses, assignments to
   teams and people.
2. **Agents as first-class accounts** — an AI agent has its own identity, role, scopes and
   credentials, and every action it takes is attributable to it.
3. **Automated triage** — external AI QA agents test a product's UI and API, submit
   structured bug reports, and Symdeck turns each report into a ticket routed to the
   responsible team (Frontend, API or Backend).

### Scope boundaries (v1)

- Symdeck does **not** run, schedule or host AI agents. Agents are external clients of the
  public API. Symdeck contains no LLM calls.
- Self-hosted, **one organization per install**, many teams and projects.
- Human sign-in is email + password. No OAuth/SSO in v1.
- Boards sync live between members. People can attach files to tickets (WT-26). Project export
  and import include attachments from the first version (WT-24). Notifications are out of v1.

## 2. Tech stack

| Concern                | Choice                                                                     |
| ---------------------- | -------------------------------------------------------------------------- |
| Language               | TypeScript, `strict` mode, no `any`                                        |
| App                    | Next.js (App Router) monolith: UI + API route handlers                     |
| API                    | Versioned REST under `/api/v1`, OpenAPI generated from Zod                 |
| Database               | PostgreSQL                                                                 |
| Human auth             | Better Auth (email + password, sessions in PostgreSQL)                     |
| Password hashing       | Argon2id via @node-rs/argon2                                               |
| Agent auth             | Custom scoped API tokens (canonical doc 0001)                              |
| Live sync              | Server-Sent Events + PostgreSQL LISTEN/NOTIFY (canonical doc 0002)         |
| Agent tools            | MCP server over stdio, a client of `/api/v1` (canonical doc 0005)          |
| Interface motion       | The `motion` package, for Count Up on the home counts (canonical doc 0008) |
| ORM, migrations        | Drizzle ORM + drizzle-kit                                                  |
| Validation             | Zod (single source for runtime validation, types and OpenAPI)              |
| UI                     | React, Tailwind CSS, shadcn/ui                                             |
| Unit/integration tests | Vitest                                                                     |
| End-to-end tests       | Playwright                                                                 |
| Lint, format           | ESLint + Prettier                                                          |
| Package manager        | pnpm                                                                       |
| Local infra            | Docker Compose (PostgreSQL)                                                |
| CI                     | GitHub Actions                                                             |

Exact versions are pinned in `package.json` by the work-spec that adds each dependency, not
here. Adding, removing or swapping a dependency in this table requires a canonical doc
change first.

## 3. Directory conventions

Layout (created by the boilerplate work-track, WT-01):

```
AGENTS.md               This file
CODING_STANDARDS.md     The rules /code-review checks
docs/                   All specs (see section 4)
src/
  app/                  Next.js routes: pages and /api/v1 route handlers
  components/           React components (app-specific)
    ui/                 shadcn/ui components, copied in and owned by this repo
    motion/             Vendored motion components, upstream license kept on the file
  hooks/                Shared React hooks
  styles/               Vendored CSS that globals.css imports
  server/
    db/                 Drizzle schema, migrations, DB client
    services/           Domain logic (the only layer that touches the DB)
    auth/               Sessions, API tokens, permission checks
    http/               Shared route-handler helpers: errors, input parsing, responses
  lib/
    schemas/            Zod schemas shared by API, UI and OpenAPI
tests/
  e2e/                  Playwright specs
mcp/                    MCP server package (doc 0005, WT-11): a client of /api/v1, no DB access
addons/                 Optional add-ons (WT-13), one directory each: clients of /api/v1, no DB
                        access, outside the app's build; the app never depends on them
```

The layering rules (thin route handlers, services own the database, one API for the UI
and agents) and the test conventions are in `CODING_STANDARDS.md`, which `/code-review`
checks.

## 4. Spec-driven workflow (4 layers)

AI contributors have **no persistent memory**. The docs in this repo are the only context
that carries between sessions. If it is not written down here, it was not decided.

| Layer         | Location            | Answers                                   | Naming           |
| ------------- | ------------------- | ----------------------------------------- | ---------------- |
| Canonical doc | `docs/canonical/`   | Why and how the system is built (lasting) | `NNNN-slug.md`   |
| Work-track    | `docs/work-tracks/` | An epic: goal, scope, list of work-items  | `WT-NN-slug.md`  |
| Work-item     | `docs/work-items/`  | One atomic, independently shippable task  | `WI-NNN-slug.md` |
| Work-spec     | `docs/work-specs/`  | Exactly how one work-item is implemented  | `WS-NNN-slug.md` |

A work-spec shares its number with its work-item. Templates are the `_TEMPLATE.md` file in
each directory. A doc's status is the `Status:` line at its top, and only there (an
approval is recorded on that line). `docs/README.md` is the index: links and titles, what
comes next, and follow-ups.

**Flow for a feature** (more than one work-item), each step with its skill:

1. Read `AGENTS.md`, `docs/README.md`, and the canonical docs relevant to the task. Do
   not improvise scope: a change with no work-item gets one proposed first.
2. **Sharpen the idea** with `/grill-with-docs` (terms into `GLOSSARY.md`, decisions into
   canonical docs). Running code answers a question through `/prototype`, primary sources
   through `/research`, someone else through `/to-questionnaire`. An effort too big for
   one session starts with `/wayfinder` and returns here when the way is clear.
3. **Write the spec**: `/to-spec` writes the work-track from its template, seams included.
   Keep steps 2 to 4 in one session.
4. **Split it into tickets**: `/to-tickets` proposes the work-items, each a vertical slice
   (database, API, UI and tests together) that fits one fresh session, with its
   `Depends on:`; the owner adjusts the split. The
   track and its items are reserved on `main` in one index commit.
5. **Stop. The owner approves the work-track and its work-items at once**: the track
   becomes `Approved`, each item `Approved (with WT-NN)`.
6. **Build each item** in a fresh session, `/implement WI-NNN`, from the frontier (items
   whose `Depends on:` items are `Done`). Several sessions may work the frontier at once, one
   item each (hard rule 10). Before checking out the item's branch, the session reserves it
   with `node --run work-item` (`docs/agents/work-item-reservations.md`). `select` takes an
   Approved item with no open pull request and moves on when another session holds one; it
   skips an item whose pull request state it cannot check. An open pull request is continued
   only with `takeover`, and the item is done when that pull request merges. The session
   writes the work-spec, marks it `Approved (within WT-NN)` and builds it test-first at
   the track's seams (section 5). It marks the work-spec `Proposed` and stops for the
   owner if it needs what the track did not decide: a schema change, an API contract
   change, a public endpoint (hard rule 6), scope beyond the item, or a departure from a
   decision of the track.
7. **Review**: `/code-review` against `main`, on `CODING_STANDARDS.md` and on the
   work-spec, work-item and track; findings are fixed in commits on top.
8. **Ship**: the pull request body follows `/pr`; statuses are updated (section 7).
9. **Look back**: `/retro`; what it proposes for the environment (checks, standards,
   pointers) becomes follow-ups.

**Flow for a small change** (one work-item, no track): steps 1 and 2; the work-item and
its work-spec drafted together and marked `Proposed`; **stop: the owner approves the
work-spec**; then steps 6 to 9.

**Incoming work** (audit findings, follow-ups, bug reports) goes through `/triage` into
`Draft` or `Proposed` work-items (`docs/agents/triage-labels.md`); a hard bug through `/diagnosing-bugs`. Upkeep starts
with `/improve-codebase-architecture`, whose findings enter at step 2.

A new doc first gets its number reserved on `main` (below), and its branch starts from
that commit. Canonical docs are updated when behavior or architecture changes.

**Index commits.** Only small docs-only commits change `docs/README.md`; a work-item branch
never edits it, so parallel branches never conflict there. `main` is protected (canonical doc 0007 section 4), so
each index commit reaches it by a pull request holding only that index commit, merged once
`Quality gate` is green. There are three kinds:

- **Reserve a number** (`docs: reserve WI-NNN (slug)`). `git fetch origin`; take one more
  than the highest number on `origin/main` (index and file names); on a branch from
  `origin/main` (`docs/reserve-wi-NNN`) add the doc from its template (title,
  `Status: Draft`) and its index row (with the work-spec link, for a work-item); commit,
  push and open the pull request. If `main` moves before it merges, take `main` in, and if
  the number was taken meanwhile, take the number again. A reserved number is never
  reused or renamed; a dropped item becomes `Superseded`. A track and its work-items may
  be reserved in one commit.
- **Record a follow-up** (`docs: follow-up from WI-NNN`), also written in the work-spec.
- **Move "Where the project stands"** (`docs: next is ...`), when a work-track is approved
  or done, or what comes next changes.

`scripts/docs-index.test.ts` checks the index against the docs.

## 5. TDD and guardrails

For every work-item, in this order:

1. **Red** — write a test that fails for the right reason. Run it and see it fail.
2. **Green** — write the minimum code that makes it pass.
3. **Refactor** — clean up with all tests still green.

Tests sit at the seams the track or work-spec agreed (`/tdd`). The test levels (unit,
integration against a real PostgreSQL, end-to-end) are in `CODING_STANDARDS.md`.

Quality gate (all must pass locally and in CI before a work-item is done):

```
pnpm check        # typecheck, lint and format:check, in parallel
pnpm test         # Vitest unit + integration
pnpm test:e2e     # Playwright
```

`pnpm check` is exactly the other three checks, each of which also runs alone:
`pnpm typecheck` (route types, then `tsc --noEmit`), `pnpm lint` (ESLint, zero warnings)
and `pnpm format:check` (Prettier). `test` and `test:e2e` need the database, which
`node --run bootstrap` starts without recreating it. A new worktree prepares itself: Claude
Code copies the env files into it and its first session installs what is missing (canonical
doc 0009 section 4); elsewhere, run `node --run bootstrap` by hand.

## 6. Hard rules

1. No application code without an `Approved` work-spec.
2. No implementation code before a failing test exists for it.
3. Never weaken a guardrail to get green: no `any`, no `@ts-ignore`/`@ts-expect-error`
   without a linked work-item, no `eslint-disable` without a reason comment, no skipped or
   deleted tests.
4. All external input (request bodies, params, env vars) is validated with Zod at the
   boundary.
5. Every schema change is a Drizzle migration committed with the code. Never edit an
   applied migration.
6. Every API endpoint enforces authentication and an explicit permission check, except
   endpoints that a work-spec explicitly declares public. Public endpoints must not expose
   data or internal detail. Agents get no implicit permissions.
7. Secrets never enter the repo, logs, or API responses. API tokens are stored hashed and
   shown exactly once.
8. Every state-changing action records the acting account (human or agent) in the audit log
   or, for task and comment changes, the task history (canonical doc 0003 section 9).
9. Any change to a `/api/v1` contract updates the Zod schema, so the OpenAPI spec stays
   generated, never hand-written. Breaking changes require a new API version.
10. One work-item per branch/PR. Keep unrelated changes out.
11. When a doc and the code disagree, stop and raise it. Do not silently pick one.
12. When requirements are unclear, ask the owner. Do not assume.
13. Before writing code against a framework or library, read the documentation for the
    **installed version** (for Next.js: `node_modules/next/dist/docs/`). Installed versions
    are newer than what an AI contributor may remember; do not rely on recalled APIs.

## 7. Definition of done

- The work-item's acceptance criteria are met, each covered by a test.
- The full quality gate passes.
- `/code-review` has run, and each finding is fixed or answered in the work-spec.
- The pull request body follows `/pr`.
- `/retro` has run, and its proposals are recorded as follow-ups.
- The work-item and work-spec `Status:` lines say `Done` in the pull request, before it
  merges; an index commit never changes them (and the branch never changes
  `docs/README.md`: see the index commits in section 4).
- Canonical docs reflect any new decision.

## 8. Git conventions

- Conventional Commits (`feat:`, `fix:`, `docs:`, `test:`, `refactor:`, `chore:`),
  referencing the work-item, e.g. `feat(triage): add bug report endpoint (WI-012)`.
- Small commits that follow the Red, Green, Refactor steps are welcome.
- `main` is always green.
- A work-item's pull request adds its line to `CHANGELOG.md`, under "Unreleased"
  (canonical doc 0007 section 5).
- A fix for a release branch (`release/X.Y`) lands on `main` first, then is cherry-picked
  onto it (canonical doc 0007 section 4).
- Before a branch merges, it takes in `main` (rebase or merge), then: if it adds a
  migration and `main` gained one meanwhile, it deletes its own migration and snapshot
  and runs `pnpm db:generate` again; it runs `pnpm openapi:generate` if it changes the
  API; and it runs the full quality gate again on the result.

## Agent skills

### Issue tracker

Work-item docs in `docs/` (section 4), not GitHub Issues. See `docs/agents/issue-tracker.md`.

### Triage labels

Triage roles map to work-item `Status:` lines; skills never set `Approved`. See
`docs/agents/triage-labels.md`.

### Domain docs

Single-context: `GLOSSARY.md` at the root, decisions in `docs/canonical/`. See
`docs/agents/domain.md`.

### Which skill, when

`pnpm skills:sync` publishes the same 22 project skills for Codex, Claude Code and
Grok Build from the list in `scripts/agent-skills.ts`. To change the selection, edit
that list and run the command. For source edits and upstream updates, see
[`docs/agents/skills.md`](docs/agents/skills.md).

| Step (section 4)   | Skills                                                                                  |
| ------------------ | --------------------------------------------------------------------------------------- |
| 2. Sharpen         | `grill-with-docs`, `grilling`, `prototype`, `research`, `to-questionnaire`, `wayfinder` |
| 3-4. Spec, tickets | `to-spec`, `to-tickets`, `codebase-design`, `domain-modeling`                           |
| 6. Build           | `implement`, `implement-spec`, `tdd`, `diagnosing-bugs`                                 |
| 7-9. Review, ship  | `code-review`, `pr`, `retro`                                                            |
| Incoming, upkeep   | `triage`, `improve-codebase-architecture`                                               |
| Sessions, setup    | `handoff`, `setup-matt-pocock-skills`, `writing-for-agents`                             |

A skill never overrides this file: `tdd` follows section 5, `code-review` reviews against
`CODING_STANDARDS.md` and section 6, and `implement-spec` keeps hard rule 10 (one
pull request per item, `docs/agents/issue-tracker.md`). This repository's `code-review`
takes the place of Claude Code's built-in one.
