# WT-24 — Project export and import

- Status: Done (2026-12-15, WI-211 to WI-213; approved by the owner on 2026-12-14, with attachments in the first export version)
- Priority: High (1 of 9)
- Canonical docs: [0003](../canonical/0003-task-management.md), [0004](../canonical/0004-api-conventions.md), [0006](../canonical/0006-operations.md)
- Product decisions: [PR #243](https://github.com/Magalvo/Symdeck/pull/243), decisions 1, 17–19, 27 and 28 in the [index](../README.md#follow-ups)

## Goal

An authorized person can recover or move a complete project by exporting it and importing it as
a new project.

## Problem

Installation backups restore the whole installation. A person who needs to recover or move one
project has no portable copy of its work, history and attachments.

## Solution

A versioned project export can be inspected before import. The importer chooses the destination
key, resolves people and teams and confirms access grants before a complete new project becomes
available.

## User stories

1. As a Manager or Admin with management access, I want to export a project, so that I can
   recover or move it independently.
2. As a person allowed to create projects, I want to preview an import, so that I can resolve
   version, data, quota and key conflicts before committing.
3. As an importer, I want to map existing accounts and teams or leave an assignment empty, so
   that I can finish the move even when the installations differ.
4. As a Member, I want ticket relationships, files and identifiable historical authorship to
   survive the move, so that I can resume work in context.
5. As a Manager, I want a restricted project to stay restricted and its grants confirmed
   separately, so that migrating work cannot widen access.
6. As an importer, I want a failed import to leave no incomplete project, so that I can fix the
   problem and retry.
7. As an Admin, I want exports and imports recorded in the Audit log, so that I can trace
   project portability operations.

## Implementation decisions

- Use one versioned export format for preview and confirmation. Include project data, settings,
  Task history, relationships and attachments. Exclude installation credentials and sessions.
- Import into a new project. If the key is taken, ask for a different key and remap internal
  links. Keep external references identifiable without resolving them by key alone.
- Map to accounts and teams already at the destination. Preserve recognizable historical
  attribution and allow unresolved assignments to remain empty. Mapping is independent of access
  grants.
- Keep a restricted source restricted at the destination. Confirm the destination's grants
  explicitly. Apply established project and attachment permissions and record both completed
  operations in the Audit log.
- Validate the selected file and quotas before confirmation and enforce the same constraints at
  commit if the destination changes. Publish the project only after all data and files are
  ready.

## Testing decisions

- Use the public export, preview and import operations against PostgreSQL and actual attachment
  storage. Round-trip a project into a separate destination and compare the observable content,
  history, file contents and restrictions.
- Exercise collision, unresolved identity, corrupt file, incompatible version, exhausted storage
  and a failed import followed by retry. Reuse the operations backup rehearsal's approach of
  restoring seeded content and checking it through the running app.

## In scope

- Versioned export, import preview, destination mapping and complete project recovery or
  migration.

## Out of scope

- Merging with existing projects, restoring an entire installation through this flow and
  importing accounts or credentials.

## Work-items

| Item                                                     | Title                     | Depends on                                                                                                              |
| -------------------------------------------------------- | ------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| [WI-211](../work-items/WI-211-export-project.md)         | Export a complete project | [WI-207](../work-items/WI-207-project-team-grants.md), [WI-210](../work-items/WI-210-remove-and-restore-attachments.md) |
| [WI-212](../work-items/WI-212-preview-project-import.md) | Preview a project import  | [WI-211](../work-items/WI-211-export-project.md)                                                                        |
| [WI-213](../work-items/WI-213-import-project.md)         | Import a complete project | [WI-212](../work-items/WI-212-preview-project-import.md)                                                                |

## Exit criteria

- [x] An authorized user can round-trip a restricted project with attachments and verify its
      data, grants, audit entries and history.
- [x] A failed import can be retried without exposing an incomplete project.
