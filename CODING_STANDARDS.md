# Coding standards

What `/code-review` checks a diff against, on its Standards axis (WS-157). Every agent
reads `AGENTS.md`; this file is read at review.

## Hard rules

`AGENTS.md` section 6 holds them, and the review checks every one there.

## Layering

- Route handlers and server components are thin: call a service, shape the response. A
  route handler takes its parsed input and its caller from `route()`, which authenticates,
  checks access and validates the request from the endpoint contract (WS-158); a handler
  never validates the request itself. No business logic, no direct DB access.
- Services own business rules and are the only code that imports the DB client.
- The web UI consumes the same `/api/v1` endpoints agents use. No private side-channel API.
- The web UI and the MCP server call `/api/v1` only through the contract client (WT-17): an
  operation is called by its endpoint contract (`callApi` and `everyPage` in the browser,
  the MCP adapter's `call` and `everyPage`), never by a path, method or response schema
  written by hand. `pathOf` names a path only where `fetch` cannot be used (an
  `EventSource`). A client function stays only when it adds behaviour of its own.
- `mcp/` and `addons/` are clients of `/api/v1`, with no DB access (`AGENTS.md` section 3).

## API

The conventions of canonical doc [0004](docs/canonical/0004-api-conventions.md): paths,
pagination, problem-details errors with stable codes, versioning.

## Pages

The rules every page follows (WI-250). Each has one component in `src/components/`.

- **Width**: a page's content is in `<Page kind>`: `list`, `detail` or `form`. A page never
  writes a `max-w-*` of its own. The board alone takes the whole width.
- **Nothing to show**: a page's list with nothing in it is an `<EmptyState>`: an icon, a
  sentence and, for someone who may do it, the action that fills it, which is then not in the
  header too. If the list changes live, the page keeps the action's dialog mounted. A section
  of a page keeps its action in its own heading. One line inside a card, a drop area, a dialog
  or under a picker stays a line.
- **Destructive actions** on what the page shows are not among the everyday ones: a
  `<DangerZone>` as the last section, or a menu where the page has no fixed foot (a task).
- **Selects** in new form code are the shadcn/ui `Select` (`<FieldSelect>`). The native ones
  outside the task page are a follow-up of WS-250.

## Tests

- **Unit** (Vitest): pure logic, Zod schemas, permission checks.
- **Integration** (Vitest): services and route handlers against a **real PostgreSQL**
  database. The database is never mocked.
- **E2E** (Playwright): critical user and agent flows through the running app.
- A journey that looks for a row of a paged list, or checks that a row is absent, first
  loads every page with `tests/e2e/paged-lists.ts`: the end-to-end database is never emptied.
  The Portuguese journeys page with their own `reveal` until the row shows (WS-231).
- Unit and integration tests are colocated as `*.test.ts(x)` next to the code under test.
- Tests sit at the seams the work-track or work-spec agreed, and check behaviour through
  the public interface, not internals (`/tdd`).

## Elsewhere

`CONTRIBUTING.md`: "Test-driven development", "Database roles and migrations", "Content
Security Policy" and "Commits and pull requests".
