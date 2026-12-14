# WS-209 — Upload and download ticket attachments

- Status: Done (2026-12-14, approved by the owner on 2026-12-14)
- Work-item: [WI-209](../work-items/WI-209-upload-ticket-attachments.md)
- Work-track: [WT-26](../work-tracks/WT-26-ticket-attachments.md)
- Canonical docs: [0003](../canonical/0003-task-management.md),
  [0004](../canonical/0004-api-conventions.md), [0006](../canonical/0006-operations.md)

## Approach

Add an Attachments section to the task page and task dialog. A person who can read the
task sees file names, sizes and downloads. An editor sees the remaining project quota
and an upload control. Attempted uploads refresh the section when the server reports a
quota conflict, since another editor may have uploaded a file.

Keep attachment metadata and bytes in PostgreSQL. The existing database backup and restore
procedure then covers them. The service validates each upload before taking database locks.
On upload it takes the project lock, confirms current access and quota, then locks the task,
rechecks its state and writes the file and task history in one transaction. Follow the
project service's lock order. Serialize quota-changing writes per project so simultaneous
uploads cannot spend the same remaining quota. Count files on trashed tasks towards quota.
WI-210 will reuse the quota transaction when removing files.

Default to 10 MiB per file and 1 GiB per project. Read positive integer byte limits using
the environment Zod schema. Bound the binary request while reading, including when there
is no Content-Length. Align the example reverse proxy and its documentation with the
configured upload limit. Existing JSON requests keep the 512 KiB application limit.

## Files

| Area             | Change                                                                        |
| ---------------- | ----------------------------------------------------------------------------- |
| Database         | Add a Drizzle attachment table and migration.                                 |
| Services         | Implement metadata listing, quota, upload, download and task history.         |
| HTTP and OpenAPI | Add attachment contracts and bounded binary upload handling.                  |
| Web UI           | Add attachment controls to the shared task detail, in English and Portuguese. |
| Operations       | Document file limits, reverse proxy configuration and database backup impact. |

## Data model changes

Add `task_attachments` with a generated UUID, task ID, project ID, original file name,
validated media type, size in bytes, bytes (`bytea`), uploader account ID and creation time.
Use a composite foreign key to ensure the task and project match, indexes for task listing
and project quota, and a check tying the size to the stored bytes. Keep files below the
configured per-file limit at the service boundary. Select metadata columns explicitly for
lists so their queries never fetch file contents.

Add `attachment_added` to task history through its existing writer. The event records the
actor and the attachment name and ID, with text in both interface languages. Keep explicit
removal and its event for WI-210. Backups and project export must preserve file contents.
Keep irreversible storage changes out of the migration.

## API contract

All three operations require a human session and the indicated permission. The service
applies project visibility and the task's existing read or edit rules. Direct reads of
attachments on trashed tasks return `404`. Expose all three in generated OpenAPI.

| Operation                                       | Permission    | Successful response                        |
| ----------------------------------------------- | ------------- | ------------------------------------------ |
| GET /api/v1/tasks/{taskId}/attachments          | `tasks:read`  | `200` with a metadata page and quota       |
| POST /api/v1/tasks/{taskId}/attachments         | `tasks:write` | `201` with the created attachment metadata |
| GET /api/v1/tasks/{taskId}/attachments/{fileId} | `tasks:read`  | `200` with the file as a download          |

Use a strictly validated `filename` query parameter and raw binary upload with an allowlisted
request Content-Type. First formats are PNG, JPEG, GIF, WebP, PDF, plain text and CSV.
Verify binary format signatures and validate UTF-8 for text. Use bounded names suitable
for safe Content-Disposition, and serve downloads with an attachment disposition and
`X-Content-Type-Options: nosniff`. Describe metadata, quota and problems with Zod contracts.
Return the catalogue's existing auth, visibility and archive errors. Use `413` for the
file limit, `415` for unsupported or mismatched content, and propose `409`
`attachment_quota_exceeded` for insufficient remaining project quota.

## Seams

- Attachment API with real PostgreSQL. Checks exact byte round-trips, quota transactions,
  authorization and history through routes. Browser rendering is checked separately.
- Task detail in Playwright. Checks editor and reader controls, quota display and a real
  download. Concurrent storage behavior belongs to the API tests.

## Test plan (written first, in this order)

| #   | Level       | Test                                                                        |
| --- | ----------- | --------------------------------------------------------------------------- |
| 1   | Integration | An editor uploads a PNG and an authorized reader downloads the exact bytes. |
| 2   | Integration | A reader cannot upload, and an unrelated account cannot read a direct URL.  |
| 3   | Integration | Trashed tasks hide their files and the retained bytes count towards quota.  |
| 4   | Integration | Unsupported files and byte-limit failures leave quota available.            |
| 5   | Integration | Concurrent uploads near quota cannot both succeed.                          |
| 6   | Integration | Upload attributes the actor and file in task history.                       |
| 7   | E2E         | Editor sees quota, uploads, downloads and sees updated remaining quota.     |

## Risks and open questions

- **Storage decision.** Approve PostgreSQL storage for v1. This keeps uploads, quota and
  history transactional and uses the existing backup procedure. A separate file volume
  keeps database backups smaller but needs its own backup and recovery guarantees.
- **Contract and format decision.** Approve the bounded binary upload and initial format
  list above. A multipart contract would instead carry the file name as form metadata
  and require a bounded multipart parser. Office formats can be proposed separately.
- **Operational cost.** Attachment bytes grow database backups and can increase download
  memory use. Keep the default per-file limit low, page metadata, and check realistic
  uploads and download bytes before approval of the implementation.

## Deviations

- Quota is read while the project lock is held, before the task lock. The rejection is
  returned after confirming the task is still live so a concurrent trash appears as
  a missing task.
- The upper configurable file limit follows the size of the Node string used by the
  PostgreSQL driver to encode bytes as hexadecimal. The approved 10 MiB default applies.
- The contract client now reads a declared binary response. The existing contract guard
  continues to reject unknown success formats.

## Implementation record

- **Red:** the API round-trip test failed because the attachment route was absent
  (test commit `b9948bbb`). The browser test failed because the Attachments section
  and quota were absent.
- **Migration:** the generated foreign key initially preceded its supporting unique
  index. Reordered the statements in the unreleased migration and reran it against
  PostgreSQL. The round-trip returned the exact bytes.
- **Review:** documented the list order and binary API exceptions, made JSON and binary
  request variants exclusive, reused media-type parsing, and checked signatures against
  the original bytes. Enforced file limits in the service, preserved file names, and added
  browser coverage for the reader.
- **Existing tests updated:** the strict environment assertion now checks the two default
  limits. The task detail fixture supplies an attachment list. The service coverage
  test classifies all three attachment operations and checks that denied calls leave
  the new table unchanged. The problem catalogue tests assert the new quota code and
  its factory. The contract coverage test recognizes binary successes.
- **Quality gate:** the first full local run found the task title hierarchy, environment
  fixture, service classification and a timeout in the docs index under concurrency.
  Fixed the feature regressions without relaxing the assertions or timeouts. On
  `2e0398a9` plus the nginx documentation adjustment, `pnpm check` passed,
  `pnpm test --maxWorkers 4` passed 4649 tests in 323 files, and `pnpm test:e2e`
  passed 197. GitHub CI's Quality gate, production image smoke test and upgrade
  rehearsal passed on `2e0398a9`. The pinned Caddy image validated the proxy
  configuration locally.
- **Retro:** the first browser attempt exposed the Next.js workspace boundary with linked
  dependencies. Installing the pinned dependencies inside the worktree let the existing
  Playwright build validate the change. The migration test already detects the DDL ordering
  failure. Neither needs an additional guardrail.

## Follow-ups
