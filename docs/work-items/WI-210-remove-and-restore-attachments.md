# WI-210 — Remove attachments and preserve files through ticket restore

- Status: Approved (with WT-26)
- Work-track: [WT-26](../work-tracks/WT-26-ticket-attachments.md)
- Depends on: [WI-209](../work-items/WI-209-upload-ticket-attachments.md)
- Work-spec: WS-210 (during implementation)

## What to build

Let editors remove a file to free quota while retaining the other files when the ticket goes to
the trash.

## Acceptance criteria

- [ ] An editor can remove an attachment, freeing its quota and preventing further download. A
      reader without editing rights cannot remove it.
- [ ] Trashing a ticket retains remaining files and their quota. Restoring the ticket makes
      those files readable again to authorized people.
- [ ] Explicitly removed files do not reappear after restore. The acting account is recorded for
      attachment changes.
