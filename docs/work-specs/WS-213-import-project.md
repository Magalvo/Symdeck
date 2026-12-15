# WS-213 — Import a complete project

- Status: Done
- Work-item: [WI-213](../work-items/WI-213-import-project.md)
- Work-track: [WT-24](../work-tracks/WT-24-project-portability.md)
- Canonical docs: [0003](../canonical/0003-task-management.md), [0004](../canonical/0004-api-conventions.md), [0006](../canonical/0006-operations.md)

## Approach

Extend the project import preview dialog with destination key, account and team mapping,
and a separate confirmation of project access. Reuse the preview's export parser and
attachment checks, and run them again on confirmation. Generate destination IDs for all
project-owned entities, preserve task numbers and timestamps, and remap internal foreign
keys and typed history references. Check the graph before writing, including duplicate
identities, missing references, placements, sub-task depth and attachment ownership.

Write the new project, its data and attachments, explicit grants and `project.imported`
audit event in one PostgreSQL transaction. Use the existing storage for attachment bytes
and the existing project grant rules. A key collision at insertion answers
`409 project_key_taken`. A refusal or failure rolls the transaction back, and the same
destination key remains available for a corrected retry if no other request claimed it.

The confirmation dialog preserves restricted visibility. A restricted project receives
the importing person's access under the existing creator rule, disclosed separately in
the confirmation UI, plus only the destination accounts and teams explicitly selected
and validated by the grant service. Identity mapping is only used for live assignments
and routing. Missing assignments remain empty. Destination users cannot act as the
original authors of imported activity.

## Files

| Area                                                                     | Change                                                                                         |
| ------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| Project import schemas, route contracts and OpenAPI                      | Add the confirmation operation and evidence tying it to the previewed export.                  |
| Project import preview and confirmation services                         | Share validation, verify current destination facts, remap data and import atomically.          |
| Project grant and audit services                                         | Reuse grant validation and record the actor and destination project on success.                |
| Project, task history, comment, report, attachment and task detail reads | Expose imported authorship and external references along the same paths used by local records. |
| Project export service                                                   | Re-export historical identities and external references in the existing export format.         |
| Project import dialog and interface messages                             | Let the importer select mappings, confirm grants and open the created project.                 |
| Drizzle migrations and canonical documentation                           | Record the approved persistence and API decisions.                                             |

## Data model changes

- Add project-scoped historical identities for imported authors. Each has a destination
  UUID and stores the source account UUID, display name and account kind. It is data
  associated with the imported project. It has no login, credentials, permissions,
  project grants or session. Preserve history even when an account at the destination
  has a matching email. A live assignment mapping does not rewrite who took a historical
  action.
- Add historical identity references to portable records that carry authorship,
  including task reporters, comments, task history, bug reports and attachment uploaders.
  Where the existing local account is required, require exactly one local account or
  historical identity. Enforce the producer kind for bug reports. Existing local writes
  keep their existing account rules; neither project permissions nor per-author edit
  rights use a historical identity. Imported attribution is displayed as historical.
- Add project-owned external reference records for links whose other endpoint was
  outside the export. Keep the original other project's and task's IDs, keys and title,
  the link direction and kind, and its timestamp and authorship. Read these as reference
  text on the imported task and include them in later exports using the existing
  `links.external` format. Never resolve a reference by looking up a destination key.
- Preserve the existing export format and version. Re-export project-scoped historical
  identities through its existing account catalogue and author references, with a null
  email for a historical identity. Remap audit and history references to local records
  as appropriate. Imported history is historical data; the new audit event records the
  actual person who imported it. Installation credentials and live work-item reservations
  are outside the export.

## API contract

- Add a SHA-256 fingerprint to the preview response for the validated export contents.
  Calculate it from the canonical representation used by both preview and confirmation,
  including attachments. The browser keeps the preview linked to the selected file and
  invalidates it when the file is replaced. Confirmation compares fingerprints and
  revalidates the current destination. A preview is never a grant or a reservation of a key.
- Add authenticated `POST /api/v1/project-imports`. A human session needs
  `projects:manage`, the existing permission for project creation. The bounded
  `application/json` upload contains the export document and a confirmation object with
  the preview fingerprint, destination key, account and team selections, and a separate
  object for explicit account and team grants. Bound the export with the existing preview
  rule and cap confirmation metadata at 512 KiB. Keep the app and example proxy bounds
  aligned. Validate both parts with Zod and use the same export schema as preview.
- Return `201` with the destination `Project`, after commit. Reuse `400 invalid_request`
  with field errors for invalid data, mismatched preview, invalid mappings or current
  attachment quota, `409 project_key_taken` for a key claimed meanwhile, and the existing
  `401`, `403`, `413` and `415` handling. Give the preview fingerprint and historical
  authorship and reference fields additive schemas. Existing version 1 export files
  remain valid.
- Audit data contains the destination project ID and key, source project key and actor.
  Keep export bytes, identity mappings and grants out of audit data.

## Seams

- Versioned export, preview and confirm operations against real PostgreSQL and attachment
  storage. Compare the imported project via ordinary read operations, Task history and
  attachment download. Re-export the imported project to verify provenance and external
  references survive another move.
- Task and project API access with destination accounts and teams. Verify independently
  which identities map to assignments and which can read the restricted project.
- Import dialog test through the contract client. Verify replacing a file invalidates the
  preview, mappings and grants remain independent, conflicts preserve the choices, and
  a successful confirmation opens the destination project.

## Test plan (written first, in this order)

| #   | Level       | Test                                                                                                                                                                                                                             | Covers                                                              |
| --- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------- |
| 1   | Integration | Confirm a preview and read the fully committed project and audit event through public interfaces.                                                                                                                                | Destination creation and attribution                                |
| 2   | Integration | Export a restricted source with links, comments, history, reports and a trashed ticket with an attachment. Import under another key, download exact bytes, and re-export the result.                                             | Complete round-trip                                                 |
| 3   | Integration | Import with an unmapped author and an explicitly mapped assignee. Use a destination ticket with the same key as an external reference.                                                                                           | Historical attribution, empty assignments and no external relinking |
| 4   | Integration | Confirm a restricted import with explicit account and team grants. Deny a mapped assignee without a grant, a Member and an agent token.                                                                                          | Access and permission boundaries                                    |
| 5   | Integration | Change the file or create a key conflict after preview, exhaust attachment quota, and simulate a failure after project insertion. Verify no partial project or successful audit event appears, then retry with corrected inputs. | Validation, atomicity and recovery                                  |
| 6   | UI          | Confirm the selected archive with distinct identity and grant choices and present validation failures in the import dialog.                                                                                                      | User workflow                                                       |

## Risks and open questions

The owner approved the confirmation request, historical identity model and storage and
display of external references before application code was written.

## Deviations

## Implementation record

`POST /api/v1/project-imports` confirms a previewed export in one transaction: a new
project, historical identities, external references, the chosen grants and
`project.imported`. A mismatch, a taken key, a quota failure or a late audit failure
leaves no project. The example proxy cap for that path is one byte above the confirmation
bound.

- **Red:** The first integration test failed at the missing confirmation route. The
  task data test then failed because the new project contained no tasks. The task detail
  test failed because external references were absent from the UI.
- **Review:** Invalid relational data now returns a validation problem, and concurrent
  imports lock shared teams in a consistent order. The importer validates filenames
  with the common attachment schema and preserves the parent chain of trashed tasks.
  Activity resolves imported identity names within the project, and re-export writes
  matching external references once when a live link has since been added.
- **Browser:** The full Playwright run passed all 199 tests, including a new journey
  that confirms a restricted project import and reads the external reference and
  historical author on the resulting task.
- **Local quality gate:** `pnpm test` passed all 4,717 tests in 330 files. The first run
  timed out in the docs index while other checks were running. It passed in isolation and
  in the full rerun. `pnpm check` passed typecheck, lint and formatting. `pnpm db:check`
  confirmed the migration snapshots.
- **GitHub CI:** The [Quality gate](https://github.com/Magalvo/Symdeck/actions/runs/49587457479/job/152701387555)
  and the upgrade rehearsal passed on `8e349ac3`.
- **Retrospective:** The browser journey and task detail test now cover the gap between
  returning provenance in the API and showing it to the person reading the task.

## Follow-ups
