# WI-211 — Export a complete project

- Status: Done (2026-12-14, with WT-24)
- Work-track: [WT-24](../work-tracks/WT-24-project-portability.md)
- Depends on: [WI-207](../work-items/WI-207-project-team-grants.md), [WI-210](../work-items/WI-210-remove-and-restore-attachments.md)
- Work-spec: [WS-211](../work-specs/WS-211-export-project.md)

## What to build

Let human Admins and Managers with management access download a portable, versioned copy of one
project.

## Acceptance criteria

- [ ] A permitted human can obtain settings, project work, history, internal links, identifiable
      external references and attachments from the export.
- [ ] An account without project management access cannot export it. The export has no
      installation credentials or sessions.
- [ ] A completed export records the acting account and project in the Audit log.

## Notes

Use the project access rules from WT-25 and the attachment behavior from WT-26.

- 2026-12-14: the owner directed this session to build WI-211 while Codex builds WI-210.
  WS-211 exports every attachment row still stored.
