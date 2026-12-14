# WI-209 — Upload and download ticket attachments

- Status: Approved (with WT-26)
- Work-track: [WT-26](../work-tracks/WT-26-ticket-attachments.md)
- Depends on: [WI-206](../work-items/WI-206-restricted-project-access.md)
- Work-spec: WS-209 (during implementation)

## What to build

Let a person attach screenshots or documents on an editable ticket and let authorized readers
download them.

## Acceptance criteria

- [ ] The ticket shows remaining project quota before upload. Common accepted image and document
      formats upload and can be downloaded intact.
- [ ] Defaults are 10 MiB per file and 1 GiB per project and can be configured. Unsupported
      files or exceeded limits are refused without consuming quota.
- [ ] Read and edit permissions are enforced on direct file operations. A trashed ticket does
      not expose files through ordinary ticket reads and its retained files still count toward
      quota.

## Notes

Own the attachment operations and quota checks reused by WI-210.
