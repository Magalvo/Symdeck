# WI-213 — Import a complete project

- Status: In progress
- Work-track: [WT-24](../work-tracks/WT-24-project-portability.md)
- Depends on: [WI-212](../work-items/WI-212-preview-project-import.md)
- Work-spec: [WS-213](../work-specs/WS-213-import-project.md)

## What to build

Confirm a valid preview and create one fully usable project with the chosen key, mapping and
access grants.

## Acceptance criteria

- [ ] The imported project retains project data, settings, links, history, recognizable
      historical authorship and attachment contents. An external reference cannot redirect to an
      unrelated ticket with the same key.
- [ ] A restricted source remains restricted. The importer confirms destination grants
      explicitly. Mapping does not grant access or create accounts.
- [ ] An invalid file, changed key or quota conflict or mid-import failure leaves no visible
      partial project. A corrected retry succeeds.
- [ ] Only an account permitted to create projects can import. The successful import records the
      actor and project in the Audit log.

## Notes

Verify the confirmation against the current destination and the selected file.
