# WI-239 — Seven more screens say the problem in words

- Status: Done (with WT-33; done on 2026-12-12)
- Work-track: [WT-33](../work-tracks/WT-33-failures-say-what-happened.md)
- Depends on: none
- Work-spec: [WS-239](../work-specs/WS-239-problem-sentences-everywhere.md)

## What to build

The accept-invitation form, the invite dialog, the profile, the agent detail, the task list,
the project frame and the sign-in form show a failure through the shared problem sentences
of WI-204, so a code such as `forbidden` or `rate_limited` is named in words, in the person's
interface language, with each screen's own sentence as the fallback.

## Acceptance criteria

- [ ] Each of the seven screens shows the shared sentence for a problem code that has one,
      and its own sentence otherwise.
- [ ] Sentences each screen already shows for specific codes stay as they are.
- [ ] Sign-in still never reveals whether an email exists.
- [ ] Before changing a screen, WS-239 lists the existing tests whose sentence changes
      (WI-204 retro), and each change is in the tests.

## Notes

- Source: WI-204's follow-up (WS-204 "Follow-ups"), confirmed on `main`: none of
  `accept-form.tsx`, `people/invite-dialog.tsx`, `profile/profile-page.tsx`,
  `agents/agent-detail.tsx`, `task-list/task-list.tsx`, `projects/project-frame.tsx` and
  `sign-in-form.tsx` uses `problemSentence`.
