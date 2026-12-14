# WS-211 — Export a complete project

- Status: Done (2026-12-14, within WT-24)
- Work-item: [WI-211](../work-items/WI-211-export-project.md)
- Canonical docs: [0003](../canonical/0003-task-management.md), [0004](../canonical/0004-api-conventions.md), [0006](../canonical/0006-operations.md)

## Approach

`POST /api/v1/projects/{projectId}/export` returns one versioned JSON document,
`symdeck.project-export` version 1, which WI-212 and WI-213 will read. The path accepts
the project's id or key, like the other project routes.

The document holds the project's settings (including visibility, the next task number and
triage), columns, epics, labels and which tasks carry them, sprints, every task including
those in the trash, comments, task history, routing rules, bug reports, and direct and
team grants. Internal links stay as stored. A link with one end in another project is an
external reference: the other task's id, key, title and project key, and not that
project's description, comments or history. Attachments are the stored rows, metadata plus
the original bytes in base64. People and teams that the document names are listed by id,
name and, for a person, email and kind, so a later import can recognize them.

The document does not read credentials, sessions, API tokens, hidden-column preferences or
the task search vector.

A human with `projects:manage` who can reach the project may export it, including when it
is archived. Someone who can reach it without that permission gets `403`. A project they
cannot reach is `404`, the same answer as a missing project (WT-25). The operation is
session-only, so an API token cannot call it. A completed export writes `project.exported`
for the acting account and the project, with the key and no file bytes.

The owner directed this session to build WI-211 while Codex builds WI-210. There is no
removal column yet (WI-209). The export includes every attachment row still stored, which
is every file a download can still return, including files on a trashed ticket. When
WI-210 deletes a row, that file leaves the export. A later soft-delete column would need
its own filter.

## Files

| Path                                                     | Change |
| -------------------------------------------------------- | ------ |
| `src/lib/schemas/project-export.ts`                      | create |
| `src/lib/schemas/audit.ts`                               | modify |
| `src/lib/openapi/contracts.ts`                           | modify |
| `src/server/services/project-export.ts`                  | create |
| `src/server/services/project-export.integration.test.ts` | create |
| `src/server/services/project-access.integration.test.ts` | modify |
| `src/app/api/v1/projects/[projectId]/export/route.ts`    | create |
| `src/components/projects/export-project-button.tsx`      | create |
| `src/components/projects/export-project-button.test.tsx` | create |
| `src/components/projects/details-section.tsx`            | modify |
| `src/lib/i18n/messages/projects.ts`                      | modify |
| `docs/api/openapi.json`                                  | modify |
| `CHANGELOG.md`                                           | modify |

## Data model changes

None. The export reads tables that already exist.

## API contract

`POST /api/v1/projects/{projectId}/export`

- Access: `projects:manage`, session only.
- `200`: the `ProjectExport` document, `Content-Disposition` naming
  `{key}.symdeck-project.json`.
- `403`: the caller lacks `projects:manage`, or called with an API token.
- `404`: no project at that path the caller can reach.

No new problem code.

## Seams

The public export operation against PostgreSQL and the stored attachment bytes (WT-24
testing decisions). It catches a missing permission, an unreachable project, the contents
of one project (settings, work, history, an internal absence of the other project's body,
an external reference, and the exact attachment bytes), and the absence of a password hash
and a session token. It misses the browser download gesture, which the button test covers,
and a full import round-trip, which is WI-213.

## Test plan (written first, in this order)

| #   | Level       | Test                                                                                                                                          | Covers criterion           |
| --- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------- |
| 1   | integration | A manager's export contains settings, work, history, the external reference and the attachment bytes, and not the other project's description | obtain the copy            |
| 2   | integration | A member who can read the project gets 403; a manager who cannot reach a restricted project gets 404                                          | no management access       |
| 3   | integration | The document does not contain a password hash or a session token                                                                              | no credentials or sessions |
| 4   | integration | `project.exported` names the actor and the project                                                                                            | audit log                  |
| 5   | unit        | The settings button requests the export and saves the file                                                                                    | the person can download it |

## Risks and open questions

WI-210 may still be open when this merges. Export and removal touch different writes: this
item only reads attachment rows. A soft-delete added by WI-210 is the follow-up named
above.

A project at the quota ceiling produces a large JSON document because the bytes live in
PostgreSQL and are already loaded for a single download. No new compression dependency.

## Deviations

- The red commit failed because `./project-export` did not exist, so no assertion ran. The
  agreed seam is the public export integration tests. The button test arrived with the
  implementation.
- The operation is POST with no body. A completed export writes `project.exported`, so it
  is a state change, and `route()` checks the request origin only for POST, PUT, PATCH and
  DELETE (canonical doc 0004).

## Implementation record

- **Reproduced first:** `src/server/services/project-export.integration.test.ts` failed to load
  because `./project-export` did not exist. No test ran.
- **Red:** `b4dd69e0`. The integration file failed before its tests.
- **Existing tests changed:** `src/lib/schemas/audit.test.ts` counts 54 actions and lists
  `project.exported`. `src/server/services/project-access.integration.test.ts` classifies
  `project-export.exportProject` as project-scoped.
- **Quality gate:** typecheck passed. `eslint .` passed with a larger heap after the default
  heap ran out of memory. `prettier --check` passed. Vitest passed: 325 files, 4660 tests.
  End-to-end on the first implementation passed: 197 tests. The review then changed the
  operation to POST, the calendar-date schemas, the history identities and the task
  select. On that result, typecheck, `eslint .` with the larger heap, Prettier and Vitest
  passed again (325 files, 4660 tests) and end-to-end passed again: 197 tests.

## Follow-ups

- If WI-210 marks an attachment removed without deleting its row, this export still includes
  that file. The filter belongs with that removal, and the index note is a separate commit
  on `main`.
