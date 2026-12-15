# 0004 — API conventions

- Status: **Approved** (2026-11-12)
- Date: 2026-11-12
- Supersedes: none
- Amended by: [WT-08](../work-tracks/WT-08-search-filters-list-timeline.md) proposal P1
  (section 5: the rules of filters; applied 2026-11-26 by WI-131);
  [WS-158](../work-specs/WS-158-route-input.md) (sections 3 and 7: `route()` validates the
  request from the contract; 2026-12-03)
- Relates to: [0001](0001-ai-qa-agents-and-triage.md) (authentication, bug report contract),
  [0002](0002-realtime-sync.md) (events, version conflicts)

## 1. Context

`/api/v1` is the only interface to Symdeck: the web UI and external AI agents call the same
endpoints (`AGENTS.md` section 3). So far it has two public endpoints (health, OpenAPI
document) and no shared rules. WT-02 adds the first authenticated endpoints, and every
later work-track adds more. This doc fixes the rules they all follow, so that an agent
author learns them once and work-specs only describe what is specific to an endpoint.

Agreed with the owner in WS-005: this doc is written at the start of WT-02.

## 2. Summary of decisions

| Topic            | Decision                                                                |
| ---------------- | ----------------------------------------------------------------------- |
| Format           | JSON, UTF-8, `camelCase` field names                                    |
| Errors           | RFC 9457 problem details, with a stable machine-readable `code`         |
| Invalid input    | `400` with a per-field list; unknown fields are rejected                |
| Identifiers      | UUID strings, opaque to clients                                         |
| Dates            | ISO 8601 UTC timestamps; calendar dates as `YYYY-MM-DD`                 |
| Lists            | Cursor pagination: `{ "items": [...], "nextCursor": "..." \| null }`    |
| Partial update   | `PATCH`: a missing field is unchanged, `null` clears it                 |
| Concurrency      | `version` in the body, `409` on mismatch (doc 0002)                     |
| Authentication   | Session cookie (humans) or `Authorization: Bearer` (agents), never both |
| Cookie safety    | State-changing cookie requests must come from the app's own origin      |
| Caching          | `Cache-Control: no-store` on every API response                         |
| Tracing          | `X-Request-Id` on every response, repeated in error bodies              |
| Breaking changes | Only in a new version (`/api/v2`); additions are not breaking           |

## 3. Requests and responses

- JSON operations accept `application/json` and reject bodies larger than 512 KiB (WS-044).
  Attachment uploads accept the media types in their contract and have a configurable
  limit (WS-209). The project-import preview accepts the export file as `application/json`
  bytes with its own bound, because the file carries attachment bytes (WS-212).
  Confirmation, `POST /api/v1/project-imports`, accepts that file again plus a confirmation
  object of at most 512 KiB (WS-213). For all of these, an unsupported media type returns
  `415`, and the server counts bytes as they arrive to enforce the `413` limit.
- Field names are `camelCase`. Enum values are lower `snake_case` strings (`in_progress`).
- A successful response for one resource is the resource object itself, not wrapped in an
  envelope. This matches the bug report responses already defined in doc 0001.
- Request bodies and query strings are validated with strict Zod schemas: an unknown field
  or query parameter is an error, not ignored. A typo in a field name therefore fails
  loudly instead of silently doing nothing. An operation that takes no query parameter
  refuses any, in `route()`, after its access checks (WS-083).
- **The request is validated once, from the endpoint contract (WS-158).** The contract's
  `request` names the schemas of the path parameters, the query and the body; `route()`
  validates them after its access checks and hands the handler the parsed result. The
  first failure answers, in this order: an undeclared query (`400`), the path (`400`), the
  declared query (`400`), then the body (`415`, `413`, then `400`). Handlers never
  validate the request themselves.
- The OpenAPI document derives the responses that follow from the request's shape, as it
  derives `401`, `403` and `429` (section 7): a `400` on every operation, described from
  its parts, and `413` and `415` on every operation with a body. A contract lists a `400`
  only when a service also answers one for its own reasons, and then its description
  wins; it never lists `413` or `415`.
- Responses may gain new fields in v1 at any time. Clients must ignore fields they do not
  know.
- Every response carries `Cache-Control: no-store`.

### Identifiers and time

- Every entity id is a UUID, serialised as a lowercase string. Clients treat ids as opaque.
- Tasks additionally have a human-readable key (`OPA-123`, doc 0003). Endpoints that take
  a task accept either its id or its key.
- Timestamps are ISO 8601 in UTC with a `Z` suffix (`2026-11-12T10:00:00.000Z`). Fields
  that are calendar dates with no time of day (due date) are `YYYY-MM-DD`.

### Status codes

| Code  | Meaning in this API                                                               |
| ----- | --------------------------------------------------------------------------------- |
| `200` | Success with a body                                                               |
| `201` | A resource was created; the body is the resource                                  |
| `204` | Success with no body (delete, sign-out)                                           |
| `400` | The request is malformed or fails validation                                      |
| `401` | No valid credentials                                                              |
| `403` | Valid credentials, but the actor lacks the permission or scope                    |
| `404` | The resource does not exist                                                       |
| `409` | The request conflicts with current state (stale `version`, duplicate, ...)        |
| `413` | The request exceeds its body limit (512 KiB for JSON; a file upload uses its own) |
| `415` | Unsupported request content type                                                  |
| `429` | Rate limited; `Retry-After` gives the wait in seconds                             |
| `500` | Unexpected server error; no internal detail is returned                           |
| `503` | Health endpoint only: the database is down (keeps its WS-005 body, unchanged)     |

Validation failures use `400`, not `422`, as already written in doc 0001.

The attachment operations (WS-209) accept a raw binary upload with an allowlisted
media type and a validated filename. The download sends the original bytes with
an attachment disposition. The upload uses the configured per-file limit.

## 4. Errors

Every error response, except the health endpoint's `503`, has
`Content-Type: application/problem+json` and this body (RFC 9457):

```jsonc
{
  "type": "about:blank",
  "title": "Bad Request", // the HTTP status phrase
  "status": 400,
  "code": "invalid_request", // stable; this is what clients branch on
  "detail": "The request body is not valid.", // for people; wording may change
  "requestId": "0f8b6c1e-...", // same value as the X-Request-Id header
  "errors": [
    // only on validation failures
    { "path": "title", "message": "Required" },
    { "path": "evidence.http.status", "message": "Must be a whole number" },
  ],
}
```

Base codes:

| Status | `code`                   | Meaning                                                |
| ------ | ------------------------ | ------------------------------------------------------ |
| `400`  | `invalid_request`        | The request body or parameters are not valid.          |
| `401`  | `unauthenticated`        | Valid credentials are required.                        |
| `403`  | `forbidden`              | The caller is not allowed to do this.                  |
| `404`  | `not_found`              | The resource does not exist.                           |
| `409`  | `conflict`               | A generic conflict when no more specific code applies. |
| `413`  | `payload_too_large`      | The request body is larger than the budget.            |
| `415`  | `unsupported_media_type` | The request body has an unsupported media type.        |
| `429`  | `rate_limited`           | Too many requests; retry after the stated seconds.     |
| `500`  | `internal_error`         | An unexpected server error.                            |

Rules:

- Clients branch on `code` and `status`, never on `title` or `detail`.
- A work-spec may introduce a more specific code for a status, and extra fields that
  belong to it (doc 0002 returns the current entity with a version conflict, as
  `current`). Codes are never renamed or reused. Base and specific codes are one
  **Problem catalogue**, `PROBLEM_CATALOGUE` in `src/lib/schemas/problem.ts` (WT-19); a
  test keeps both tables equal to it, each code once with its status and its documentation
  sentence as the meaning (WS-083, WS-166). The specific codes so far:

  | Status | `code`                       | Meaning                                                                                  | Work-spec      |
  | ------ | ---------------------------- | ---------------------------------------------------------------------------------------- | -------------- |
  | `403`  | `invalid_setup_token`        | The first-run setup's token is missing or wrong.                                         | WS-050         |
  | `403`  | `setup_token_not_configured` | A production server has no setup token configured.                                       | WS-055         |
  | `404`  | `invalid_link`               | A one-time link that cannot be used.                                                     | WS-019         |
  | `409`  | `last_admin`                 | The change would leave no active Admin.                                                  | WS-018         |
  | `409`  | `team_name_taken`            | Another team has that name.                                                              | WS-026         |
  | `409`  | `account_inactive`           | The person to assign or add is deactivated.                                              | WS-026         |
  | `409`  | `version_conflict`           | The entity changed since the `version` sent; `current` holds it as its `GET` returns it. | WS-027         |
  | `409`  | `project_key_taken`          | Another project has that key.                                                            | WS-028         |
  | `409`  | `attachment_quota_exceeded`  | The file exceeds the remaining attachment quota of the project.                          | WS-209         |
  | `409`  | `project_archived`           | The project is archived, so read-only.                                                   | WS-028         |
  | `409`  | `work_item_reserved`         | Another session holds this work-item reservation.                                        | WS-247         |
  | `409`  | `work_item_reservation_lost` | The acquisition has expired, been released, or belongs to another session.               | WS-247         |
  | `409`  | `last_done_column`           | The change would leave the project without a Done column.                                | WS-029         |
  | `409`  | `team_in_use`                | A task is assigned to the team.                                                          | WS-030         |
  | `409`  | `column_not_empty`           | The column still holds tasks.                                                            | WS-030         |
  | `409`  | `agent_name_taken`           | Another agent has that name.                                                             | WS-075         |
  | `409`  | `too_many_tokens`            | The agent already holds 10 usable tokens.                                                | WS-075         |
  | `409`  | `label_name_taken`           | Another label of the project has that name, ignoring case.                               | WS-107         |
  | `409`  | `too_many_labels`            | The project already has 200 labels.                                                      | WS-107         |
  | `409`  | `link_exists`                | The two tasks already have that link.                                                    | WS-134         |
  | `409`  | `too_many_links`             | A task of the link already has 100 links.                                                | WS-134         |
  | `409`  | `has_subtasks`               | The task has live sub-tasks, so it cannot be deleted.                                    | WS-133         |
  | `409`  | `too_many_subtasks`          | The parent already has 100 live sub-tasks.                                               | WS-133         |
  | `409`  | `sprints_disabled`           | The project does not use sprints.                                                        | WS-140         |
  | `409`  | `sprint_active`              | A sprint is active: sprints cannot be turned off, nor another start.                     | WS-140, WS-142 |
  | `409`  | `sprint_not_planned`         | Only a planned sprint can be deleted or started.                                         | WS-140, WS-142 |
  | `409`  | `sprint_completed`           | The sprint is completed, so it cannot change.                                            | WS-140         |
  | `409`  | `sprint_not_active`          | Only the active sprint can be completed.                                                 | WS-142         |
  | `409`  | `no_active_sprint`           | A column is asked in a project with sprints, and none is active.                         | WS-141         |
  | `409`  | `subtask_follows_parent`     | A sub-task's place disagrees with its parent's sprint.                                   | WS-141         |
  | `409`  | `agent_disabled`             | The agent is disabled.                                                                   | WS-075         |
  | `429`  | `too_many_streams`           | The account holds 10 event streams on this app process.                                  | WS-047         |
  | `429`  | `server_busy`                | A password hash is needed while the hashing queue is full.                               | WS-056         |

- Every `429` carries `Retry-After`, in whole seconds. Every operation an API token may call
  documents the token's `429 rate_limited`, and a versioned write documents each other
  `409` it can answer next to `version_conflict` (WS-083).
- An operation's contract declares every code the operation answers (WS-232), and the
  OpenAPI document lists exactly those: a listed response its codes; a version conflict
  `version_conflict` and its other codes; a response in prose the one code it names, or,
  naming none, its status's base code above; the responses the document adds itself (`401`
  and `403` on a non-public operation, `403` on a public one that changes state, `400`, `413`
  and `415` from the request's shape, the token's `429 rate_limited`); and `internal_error`
  on every operation. `route()` checks each problem it sends: outside production an
  undeclared code is answered `internal_error` and logged with the operation, status and
  code, so the test that provoked it fails; in production it is answered as it is, with a
  warning naming the same three and nothing of the request. Only the catch-all of unknown
  paths, which has no contract, is not checked.
- Error bodies never contain stack traces, SQL, file paths, secrets or the rejected value
  of a secret field (`AGENTS.md` hard rule 7). The unexpected error itself is logged
  server-side with the request id, its class name and, when present, the database or
  system error code and the constraint name, and never with its message, query,
  parameters, detail or stack, which can hold the request's data (WS-042).
- `401` does not say why credentials were rejected (unknown, expired and revoked tokens
  look the same). Sign-in failures do not reveal whether the email exists.
- A path under `/api/` that matches no endpoint returns the `404` problem body, not an
  HTML page.

## 5. Lists and pagination

Every endpoint that returns a collection is paginated the same way:

```
GET /api/v1/projects?limit=50&cursor=eyJ...
```

```jsonc
{
  "items": [/* resources */],
  "nextCursor": "eyJ...", // null when there are no more
}
```

- `limit`: default 50, maximum 100. Out of range is a `400`. Built in WS-018
  (`paginationQuerySchema`, `pageSchema`, `encodeCursor`, `decodeCursor`).
  A list whose items can be large (the bug reports of a task: 10 by default, 25 at most)
  may set a lower default and maximum; its work-spec and its contract say so (WS-090).
- `cursor` is an opaque string taken from a previous `nextCursor`. Cursors are keyset
  based, so a list stays correct while rows are inserted, which matters on boards that
  agents write to continuously. There are no page numbers and no total count.
- A cursor carries the last row's sort key and its id. By default the sort key is the
  creation time **with microsecond precision, as text**; a `Date` would truncate to
  milliseconds and repeat a row. Lists ordered by name (people, teams, projects and agents
  by name, epics by title; WS-026) carry the name and order by `lower(name)` under the
  `"C"` collation, so the order is the same on
  every install whatever its database collation. A tampered cursor, or one from a list
  with another sort key, is a `400` with the field error `cursor`.
- Each endpoint has one documented default order. Where sorting is offered it is
  `sort=field` (ascending) or `sort=-field` (descending), limited to documented fields.
- Filters are plain query parameters named after the field (`assigneeTeamId=...`). A
  repeated parameter means any of its values; different parameters must all hold; `none`
  matches an empty nullable field and `me` the calling account; ranges are `<field>From`
  and `<field>To`, inclusive; `q` is text search. The filters themselves live in the
  contract.

Small, naturally bounded collections that the UI needs whole (the columns of a project)
may be returned as a full `items` array with `nextCursor: null`; the work-spec says so.

## 6. Writes

- A `POST` that creates returns `201` with the resource. A `POST` that acts on an existing
  resource (archive, unarchive, move, restore, adding a team member) returns `200` with it
  (WS-083). `PATCH` partially updates and returns `200` with the resource. `DELETE`
  returns `204`. `PUT` is not used in v1. A reservation acquisition is a `POST` action
  that returns `200` with the acquisition, including when it provisions the linked task.
  [WS-208](../work-specs/WS-208-recover-project-grants.md) returns `204` for project grant
  recovery. The operation gives the selected Manager a direct grant and returns no
  project representation to the Admin.
- `PATCH` bodies: a field that is absent is left unchanged; a nullable field sent as
  `null` is cleared.
- Entities with optimistic concurrency (doc 0002) expose an integer `version`. An update
  sends the `version` it was based on; a mismatch is a `409` with code `version_conflict`.
  Versions start at 1. The body's `current` is the entity as its `GET` returns it, and the
  contract declares it with `versionConflictResponse(entitySchema)`, which names the
  problem schema `<Entity>VersionConflict` in the OpenAPI document (WS-027). Services
  check and bump in one statement: `update ... set version = version + 1 where id = $id
and version = $expected`; no row means `404` if the entity is gone, otherwise the conflict.
- There is no general idempotency-key mechanism in v1. Bug report submission deduplicates
  by fingerprint. A work-item acquisition retried while the same account and session hold
  it returns the same task, acquisition ID and expiry.

## 7. Authentication and permissions

- A request is authenticated by exactly one of: the session cookie (humans) or
  `Authorization: Bearer <token>` (agents), as defined in doc 0001. If an `Authorization`
  header is present, only the token is considered and cookies are ignored.
- Both resolve to an `Actor`. Every endpoint that is not declared public authenticates,
  then checks one named permission before calling a service (`AGENTS.md` hard rule 6).
  The only exception is a short list of **authentication-only** operations that act on the
  caller's own session or account and so need no permission from the catalogue:
  `GET /api/v1/me`, `POST /api/v1/auth/sign-out` (WS-015), `PATCH /api/v1/me` and
  `POST /api/v1/me/password` (WS-021). The list is enforced by a test (WS-023); adding to
  it is a work-spec decision. Of these, only `GET /api/v1/me` accepts an API token; the
  other three act on a person's own session, profile or password and answer `403` to a
  token (access `session`, WS-072).
- **Where this is declared (WS-025).** Each operation's contract states its `access`:
  `public`, `authenticated` or `permission` with one permission name. The `route()`
  wrapper enforces it before the handler runs (origin, then authentication, then
  permission), then validates the request from the same contract (section 3, WS-158), and
  hands the handler the parsed input and the authenticated caller; handlers never make
  these checks themselves. The OpenAPI document shows the permission as `x-opanel-permission`.
  A test checks that every handler is built from the contract of its own operation, and
  that the public and authentication-only operations are exactly the approved lists.
- **Cross-site request protection.** For cookie-authenticated requests with a method
  other than `GET` or `HEAD`, the `Origin` header must equal the app's own origin;
  otherwise the request is rejected with `403`. Token-authenticated requests are exempt:
  a browser never attaches a bearer token on its own.
- The API sends no CORS headers in v1. Browsers on other origins cannot call it; agents
  and other server-side clients are unaffected.
- Every non-public operation documents `401` and `403` in the OpenAPI document
  automatically; work-specs do not repeat them.
- **Pages** have three layers (WS-017). The proxy (`src/proxy.ts`) redirects a page request
  with no session cookie to the sign-in page; it reads the cookie's presence only and is not
  a security boundary. The `(app)` layout verifies the session with the database
  (`requireAccount()`). Data is protected where it is read: it reaches the browser through
  `/api/v1`, which authenticates every request. A server component that reads data itself
  must call `requireAccount()` and a permission check, because a layout is not re-rendered
  on every navigation.
- An authenticated API route returns the `Set-Cookie` headers that `authenticate` produced
  (it extends a session that is being used), so that using the app keeps the session alive.
  The event stream's heartbeats check the session without extending it (WS-124).

## 8. Versioning

- The version is the path prefix. `/api/v1` is the only version.
- Not breaking, allowed within v1: new endpoints, new optional request fields, new
  response fields, new error codes for new situations, new event types.
- Breaking, requires `/api/v2`: removing or renaming a field or endpoint, changing a type,
  making an optional request field required, changing the meaning of a value or code.
- WI-206 adds optional visibility and initial grants to `POST /api/v1/projects`. Omitting
  visibility creates an organization-visible project. The Project response shape stays the
  same, including for clients that validate it with a strict schema.
- WI-207 adds team grants as a separate resource at
  `/api/v1/projects/{projectId}/access/teams`. The Project and direct-access response
  schemas stay the same.
- The OpenAPI document generated from the Zod schemas is the contract of record. It is
  never edited by hand (`AGENTS.md` hard rule 9).

From Symdeck `1.0.0` on, `/api/v1` changes only as this section allows, and a breaking change
is a new major version of Symdeck as well as `/api/v2`. Canonical doc
[0007](0007-releases-and-versioning.md), section 8, is the whole promise (WS-153). Before
`1.0.0`, v1 is still being built and may change between commits.

## 9. Out of scope (v1)

- GraphQL, batch endpoints, field selection (`?fields=`), response compression rules.
- Webhooks (notifications are out of v1, doc 0001).
- CORS for third-party browser apps.
- A general idempotency-key header.

## 10. Resolved questions

Decided with the owner on 2026-11-12:

1. **Identifier format:** plain UUIDs. The examples in doc 0002, which showed prefixed and
   numeric ids, were illustrations and have been aligned with this doc.
2. **Strict requests:** unknown fields and query parameters are rejected.
