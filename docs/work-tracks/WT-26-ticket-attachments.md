# WT-26 — Attachments on tickets

- Status: Done (2026-12-14, WI-209 and WI-210; approved by the owner on 2026-12-14, including the v1 scope change)
- Priority: High (3 of 9)
- Canonical docs: [0003](../canonical/0003-task-management.md), [0004](../canonical/0004-api-conventions.md), [0006](../canonical/0006-operations.md)
- Product decisions: [PR #243](https://github.com/Magalvo/Symdeck/pull/243), decisions 3, 21 and 30 in the [index](../README.md#follow-ups)

## Goal

People can share screenshots and documents on tickets while keeping storage usage bounded and
respecting project access.

## Problem

Evidence often lives away from a ticket. Readers have to find it elsewhere and operators cannot
budget for shared file storage.

## Solution

The ticket page shows available quota and lets permitted people upload, read and remove
attachments. Restoring a trashed ticket also restores availability of the attachments it
retained.

## User stories

1. As a Member who can edit a ticket, I want to attach a screenshot or document, so that the
   assignee has the evidence.
2. As someone who can read a ticket, I want to download its attachments, so that I can
   understand or verify the reported work.
3. As an operator, I want configurable file and project limits, so that I can budget storage.
4. As a Member, I want to see remaining quota before uploading and free space by removing an
   attachment, so that I can manage that limit.
5. As a Manager, I want restored tickets to keep the files they retained in the trash, so that
   recovery is useful.

## Implementation decisions

- Allow common image and document formats. Default to 10 MiB per file and 1 GiB per project.
  Both limits are configurable and enforced on upload.
- Only people who may edit a ticket can upload or remove attachments. A reader must have access
  to that ticket to retrieve its files. Use project access from WT-25 for every attachment
  operation.
- Trashing a ticket retains its files and counts them against quota. Explicit file removal frees
  quota and is not undone by restoring the ticket. Attribute attachment changes according to the
  existing task audit convention.
- Human ticket attachments are in v1. The work-spec proposes the storage design for owner
  approval. Any new dependency follows the constitution's dependency rules.

## Testing decisions

- Use ticket operations with real storage and PostgreSQL for file validation, quotas and access.
  Exercise quota enforcement under concurrent uploads.
- Reuse the task detail and trash/restore browser journeys to test upload, download, explicit
  removal and the restored ticket. Confirm that a direct download cannot bypass access.

## In scope

- Human uploads through the web UI, downloads, quotas, removal and the attachment lifecycle
  through ticket trash and restore.

## Out of scope

- Agent uploads or physical deletion of tickets. Project export and import are covered by WT-24.

## Work-items

| Item                                                             | Title                                                        | Depends on                                                  |
| ---------------------------------------------------------------- | ------------------------------------------------------------ | ----------------------------------------------------------- |
| [WI-209](../work-items/WI-209-upload-ticket-attachments.md)      | Upload and download ticket attachments                       | [WI-206](../work-items/WI-206-restricted-project-access.md) |
| [WI-210](../work-items/WI-210-remove-and-restore-attachments.md) | Remove attachments and preserve files through ticket restore | [WI-209](../work-items/WI-209-upload-ticket-attachments.md) |

## Exit criteria

- [x] An authorized reader can get the exact file and an unauthorized reader cannot retrieve it
      by reference.
- [x] Quota remains correct after failed uploads, explicit removal, trash and restore.
