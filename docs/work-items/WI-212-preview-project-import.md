# WI-212 — Preview a project import

- Status: Done (2026-12-15, with WT-24)
- Work-track: [WT-24](../work-tracks/WT-24-project-portability.md)
- Depends on: [WI-211](../work-items/WI-211-export-project.md)
- Work-spec: [WS-212](../work-specs/WS-212-preview-project-import.md)

## What to build

Let a person allowed to create projects inspect an export and resolve destination choices before
creating anything.

## Acceptance criteria

- [ ] Preview checks the format version, content and storage limits, identifies the invalid part
      and does not create a project.
- [ ] A taken key requires a different destination key. The preview distinguishes internal links
      from external references.
- [ ] The importer can map people and teams to existing identities or leave an assignment empty.
      The preview presents project grants separately from identity mapping.

## Notes

The exported format is owned by WI-211. This slice is useful as a read-only check before the
write operation is available.
