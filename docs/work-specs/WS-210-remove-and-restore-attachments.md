# WS-210 — Remove attachments and preserve files through ticket restore

- Status: Done (2026-12-14, approved by the owner on 2026-12-14)
- Work-item: [WI-210](../work-items/WI-210-remove-and-restore-attachments.md)
- Work-track: [WT-26](../work-tracks/WT-26-ticket-attachments.md)
- Canonical docs: [0003](../canonical/0003-task-management.md),
  [0004](../canonical/0004-api-conventions.md), [0006](../canonical/0006-operations.md)

## Approach

Add a remove action to the attachment list in the task page and dialog. An editor confirms
which file to remove. Refresh the list, quota and local activity after success. Readers keep
the download control. Use the existing problem sentences and translations.

A removal uses WI-209's lock order. Take the exclusive project lock, check access and archive
state, then lock and recheck the live task. Delete only the attachment associated with that
task and record its metadata and acting account in one transaction. Upload and removal share
the project lock, so quota cannot be spent twice. Trashing and restoring a ticket continue
to change ticket state while keeping any remaining attachment rows. Quota sums the surviving
rows, including rows on trashed tickets.

## Files

| Area             | Change                                                                   |
| ---------------- | ------------------------------------------------------------------------ |
| Database         | Extend the task history type constraint in a Drizzle migration.          |
| Services         | Remove a file and write activity through the existing task event writer. |
| HTTP and OpenAPI | Add the authenticated DELETE operation on the existing attachment path.  |
| Web UI           | Add confirmation and update attachments, quota and activity on success.  |

## Data model changes

Allow `attachment_removed` in the `task_events` type constraint. Use a Drizzle migration
that preserves the existing event types and rows. The event stores the attachment UUID and
original filename in `oldValue`. Use the acting account from the existing event writer
and add activity copy in both interface languages. The migration leaves the attachment table
unchanged.

## API contract

`DELETE /api/v1/tasks/{taskId}/attachments/{fileId}` requires a human session and
`tasks:write`. It returns `204` on success. Follow the existing path parameter and same-origin
rules. An unknown, trashed or inaccessible task, an unrelated file ID, and a repeat removal
return the ordinary `404`. An accessible archived project returns `409 project_archived`.
The generated OpenAPI describes the new operation. The existing trash, restore, list and
download contracts keep their current shape.

## Seams

- Attachment API and existing task trash and restore APIs against PostgreSQL. Verify
  authorization, file contents, quota and activity via routes.
- Playwright task detail and project trash. Verify the editor's confirmation and the reader's
  available files after restore through the running app.

## Test plan (written first, in this order)

| #   | Level       | Test                                                                          |
| --- | ----------- | ----------------------------------------------------------------------------- |
| 1   | Integration | Remove one file, observe released quota, and refuse its former download URL.  |
| 2   | Integration | Refuse a reader, an unrelated file ID and a repeat removal.                   |
| 3   | Integration | Trash and restore a ticket with two original files, one explicitly removed.   |
| 4   | Integration | Verify the acting account and filename in task history.                       |
| 5   | E2E         | Editor confirms removal, then restores the ticket with the other file intact. |

## Risks and open questions

- Approve the authenticated DELETE contract and the new task history event and migration.
  The project track requires removal and attribution. These details specify their wire and
  storage behavior.

## Deviations

## Implementation record

- **Red:** `4249e69c` is the quota-release integration test, written before the implementation.
  The reader, unrelated-file, repeat-removal, trash and restore, history, and browser tests
  were committed with the implementation in `68a85fb0`. That history stays as committed.
- **Green:** `DELETE` removes one file under the same exclusive project lock as upload,
  writes `attachment_removed` with the acting account, and leaves every other file in place
  through trash and restore.
- **Finish:** the interrupted pass had not published the operation in `docs/api/openapi.json`,
  had not formatted the new migration snapshot, and had copied the changelog line into the
  `1.0.0-rc.1` and `1.0.0-rc.2` sections. Upload and removal now share one lock helper.
  The changelog line stays under Unreleased.
- **Quality gate:** `pnpm check` passed. `pnpm db:generate` reported no schema changes.
  `pnpm openapi:generate` matches the committed document. `pnpm test` passed 4656 tests in
  323 files. `pnpm test:e2e` passed 198.
- **Review:** each attachment event has its own activity sentence. The browser journey
  checks a reader's remaining file after restore, and both browser tests share one
  sign-in and project setup. Rechecked with the activity sentence tests and
  `tests/e2e/attachments.spec.ts`.

## Follow-ups

- Retro: the changelog line was first inserted under every "### Added", including the
  released candidates. `scripts/changelog.ts` checks section shape and does not check that
  a work-item's new line appears only under Unreleased. A check for that would have caught
  it.
