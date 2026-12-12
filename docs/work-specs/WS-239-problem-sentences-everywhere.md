# WS-239 — Seven more screens say the problem in words

- Status: Approved (within WT-33)
- Work-item: WI-239
- Canonical docs: [0010 interface language](../canonical/0010-interface-language.md)
  (decision 11), [0004 API conventions](../canonical/0004-api-conventions.md) (section 4,
  problem codes)

## Approach

WT-33 decision 5: the seven screens show a failure through the **Problem sentence**
(`problemSentence` / `problemSentenceKey`, WS-204), with their own sentence as the fallback.
The module already holds a sentence for every Problem code in English and Portuguese, and
gives the fallback for no code, a non-API failure, `internal_error` and `invalid_request`
(WS-204 Deviations). So this item adds no catalog sentence (decision 6 is met by the existing
`problems.*` area).

One rule for every screen: **each branch that names a specific sentence today stays as it
is, and only the branch that shows the screen's one generic sentence goes through the
module, with that sentence as the fallback.** Branches today choose by status (`404`, `409`,
`429`, `400` with fields, `>= 500`); they keep doing so, so a code reaching them reads what it
reads today (criterion 2).

| Screen                       | Failure point       | Kept as today                              | Through the module (fallback)                          |
| ---------------------------- | ------------------- | ------------------------------------------ | ------------------------------------------------------ |
| `accept-form.tsx`            | set the password    | no response, `404`, `429`, `400`, `>= 500` | any other (`signedOut.failed`)                         |
| `people/invite-dialog.tsx`   | invite              | `409`, `400`                               | any other (`people.invite.failed`), kept as a key      |
| `profile/profile-page.tsx`   | save name           | `400`                                      | any other (`profile.failed`)                           |
|                              | change password     | `429`, `400`                               | any other, and no response (`profile.failed`)          |
|                              | save language       |                                            | any (`profile.language.failed`), kept as a key         |
| `agents/agent-detail.tsx`    | read the agent      |                                            | any (`agents.detail.loadFailed`), kept as a key        |
|                              | read the tokens     |                                            | any (`agents.detail.tokensFailed`)                     |
|                              | disable / re-enable |                                            | any (`agents.detail.disableFailed` / `reenableFailed`) |
|                              | revoke a token      | `404`                                      | any other (`agents.tokens.revokeFailed`)               |
| `task-list/task-list.tsx`    | read the list       | `400` with fields                          | any other (`taskList.failed`), kept as a key           |
|                              | load more           |                                            | any (`taskList.moreFailed`), kept as a key             |
| `projects/project-frame.tsx` | read the project    | `404` (the "missing" phase)                | any other (`projects.frame.loadFailed`), kept as a key |
| `sign-in-form.tsx`           | sign in             | `401`, `429`                               | any other (`signedOut.failed`)                         |

"Kept as a key": the screen already keeps the failure in state across renders, so it keeps
the catalog key (`problemSentenceKey`) and the sentence follows a switch of language, as the
WS-204 dialogs do. Screens that set a sentence once at the moment of failure keep doing so.

**Sign-in never reveals whether an email exists** (criterion 3). The sign-in contract answers
a wrong password, an unknown email and a deactivated account with the same `401`
(`unauthenticated`), which keeps its own branch. What reaches the module is `403 forbidden`
(the request is not from the app's origin), `400 invalid_request` (fallback), `413`/`415`
and `500 internal_error` (fallback): none depends on the email. `429` keeps its wait sentence.

## Files

| Path                                                                     | Change                             |
| ------------------------------------------------------------------------ | ---------------------------------- |
| `src/components/accept-form.tsx`, `accept-form.test.tsx`                 | modify                             |
| `src/components/people/invite-dialog.tsx`, `people/people-page.test.tsx` | modify                             |
| `src/components/profile/profile-page.tsx`, `profile-page.test.tsx`       | modify                             |
| `src/components/agents/agent-detail.tsx`, `agents/agents.test.tsx`       | modify                             |
| `src/components/task-list/task-list.tsx`, `task-list.test.tsx`           | modify                             |
| `src/components/projects/project-frame.tsx`, `project-frame.test.tsx`    | modify                             |
| `src/components/sign-in-form.tsx`, `sign-in-form.test.tsx`               | modify                             |
| `CHANGELOG.md`                                                           | modify (one line under Unreleased) |

## Data model changes

None.

## API contract

None.

## Seams

- **Each screen's component test** (Testing Library, the fake API of the screen's tests): a
  failure answered with a Problem code, then the visible sentence. Catches a screen that does
  not use the module, or that lets the module override a kept branch. Misses the real server's
  choice of code, which the contracts document.
- **`problemSentence`'s own table test** (WS-204) already covers every code in both languages.

## Test plan (written first, in this order)

| #   | Level | Test                                                                                                                                   | Covers criterion |
| --- | ----- | -------------------------------------------------------------------------------------------------------------------------------------- | ---------------- |
| 1   | unit  | `accept-form.test.tsx`: a `403 forbidden` says "You are not allowed to do this."                                                       | 1                |
| 2   | unit  | `people-page.test.tsx`: an invitation refused `403 forbidden` says the shared sentence in the dialog                                   | 1                |
| 3   | unit  | `profile-page.test.tsx`: name and password `403 forbidden`, and a language save `429 rate_limited` in Portuguese after the switch back | 1                |
| 4   | unit  | `agents.test.tsx`: reading the agent, reading its tokens, disabling and revoking refused `403 forbidden`                               | 1                |
| 5   | unit  | `task-list.test.tsx`: a list read `429 rate_limited` and a load-more `403 forbidden`                                                   | 1                |
| 6   | unit  | `project-frame.test.tsx`: a project read `403 forbidden` says the shared sentence, with Retry                                          | 1                |
| 7   | unit  | `sign-in-form.test.tsx`: a `403 forbidden` says the shared sentence; a `401` still says "Invalid email or password." whatever its body | 1, 3             |
| 8   | unit  | the existing tests of the kept branches (`404`, `409`, `429`, `400`, `>= 500`, no response) stay green unchanged                       | 2                |
| 9   | gate  | `pnpm check`, `pnpm test`, `pnpm test:e2e`                                                                                             | all              |

Each new test is seen failing on `main` before its screen changes, one screen at a time.

## Risks and open questions

- **Existing tests whose sentence changes (dry run, WS-204 retro).** Read on `c951d58`: every
  failure the seven screens' tests fake, matched against the rule above.
  - `src/components/sign-in-form.test.tsx` "shows a generic message for anything else": its
    `problem()` helper sends `code: "unauthenticated"` for every status, so its `500` would
    read `problems.unauthenticated` ("Your session has ended. Sign in again."). The server
    never sends that code with a `500`: the helper is changed to send the contract's code for
    each status (`401 unauthenticated`, `429 rate_limited`, `500 internal_error`), and the
    asserted sentence stays "Something went wrong. Please try again.".
  - No other test changes: the other faked failures reach a kept branch (`404`, `409`, `429`,
    `400`) or carry `internal_error` / `invalid_request` / an unknown code, which read the
    fallback (`accept-form`, `profile-page`, `task-list`, `project-frame`, `people-page`,
    `agents` tests). No e2e spec asserts these screens' generic sentences.
- **A read's sentence loses what failed.** A project read refused `forbidden` says "You are
  not allowed to do this." rather than "Could not load the project."; Retry stays beside it.
  This is decision 5's intent; `not_found` on the agent detail reads "This no longer exists.
  It may have been deleted." (the frame's `404` keeps its own "missing" sentence).

## Deviations

## Implementation record

## Follow-ups
