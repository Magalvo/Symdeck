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

- [ ] 1. Every list page (home, tasks, projects, access recovery, teams, people, agents, and
      a project's list, backlog and epics) has the same content width; so has every detail
      page (a team, an agent, a task on its own page), and every form page (project
      settings, profile). The board keeps the whole width.
- [ ] 2. An empty list shows one component: an icon, a sentence and, for someone who may do
      it, the action that fills the list (or clears the filters). The page then has that
      action once.
- [ ] 3. "Delete team", "Archive project" and "Disable agent" are in a region named "Danger
      zone" at the foot of their page, not beside the everyday actions.
- [ ] 4. "Delete task" is in a menu in the task's header, on its page and in the dialog.
- [ ] 5. Each of these still asks first, keeps the same permissions, and gives the focus back
      when the question is cancelled.
- [ ] 6. Every select of the task page (type, severity, column, team, epic, sprint, priority,
      and the link type in "Add link") is the shadcn/ui `Select`, with the same options in
      the same order, the same requests, names, descriptions and disabled states.
- [ ] 7. The new texts are in English and Portuguese.
- [ ] 8. axe (WCAG 2.2 AA) reports no violation on an empty list, a danger zone, the task's
      open menu and an open select, in light and dark mode.

## Notes

- Before and after screenshots of the changed pages are in the pull request (WT-16, exit
  criteria).
