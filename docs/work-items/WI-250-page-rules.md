# WI-250 — One set of page rules

- Status: Approved (with WT-16)
- Work-track: [WT-16](../work-tracks/WT-16-ui-polish.md) item F
- Depends on: none
- Work-spec: [WS-250](../work-specs/WS-250-page-rules.md)

## What to build

Every page follows one set of rules. Each kind of page (lists, detail, forms) has one
content width. Empty states use one component (icon, sentence, action), as the Agents page
has today. A destructive action ("Delete team", "Archive project", "Delete task") moves out
of the row of everyday actions into a menu or a danger zone at the foot of its page. The
task page's native selects become the shadcn/ui `Select` the rest of the app uses.

## Acceptance criteria

- [ ] ...

## Notes

Written in full by the implementing session with WS-250 (`AGENTS.md` section 4 step 6).
