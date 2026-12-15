# WS-212 — Preview a project import

- Status: Done (2026-12-15, within WT-24)
- Work-item: [WI-212](../work-items/WI-212-preview-project-import.md)
- Canonical docs: [0003](../canonical/0003-task-management.md), [0004](../canonical/0004-api-conventions.md), [0006](../canonical/0006-operations.md)

## Approach

`POST /api/v1/project-imports/preview` reads one `symdeck.project-export` file, the format
WI-211 owns, and reports what an import would have to resolve. It creates nothing: no
project, no grant, no audit row. WI-213 confirms the import.

The file is the export document, including attachment bytes. A JSON body is limited to
512 KiB (canonical doc 0004, WS-044), which cannot hold those bytes, so this operation is
a file upload of media type `application/json` with its own bound. Each attachment is
base64 on its own, and a one-byte file takes four characters, so the bound is four
characters per byte of the project quota, plus the same quota again for the rest of the
document. The route counts bytes as they arrive and answers `413` past that bound. The
service then parses the bytes and checks them with `projectExportSchema`.

A human with `projects:manage` may preview. That is who may create a project (decision 19).
An API token is refused, as project creation stays human (decision 13). A member is `403`.

Checks, first failure wins:

1. The bytes are JSON and match the export schema. `errors` names each invalid field,
   including `format` and `version`.
2. Each attachment's `bytesBase64` decodes to exactly `sizeBytes`. A file over
   `ATTACHMENT_MAX_FILE_BYTES` names that attachment. The sum over
   `ATTACHMENT_MAX_PROJECT_BYTES` names `attachments`.
3. The destination key is the query `destinationKey`, or the exported key when the query
   omits it. `destinationKey.taken` is true when that key already exists. The preview does
   not invent a replacement.
4. `links.internal` and `links.external` stay the two lists from the file. An external
   reference keeps the other project's key and the other task's key and title. It is not
   matched to a task at the destination, including one with the same key.
5. Each exported account is matched to an existing account by email, and each team by
   name ignoring case. No match leaves `destinationAccountId` or `destinationTeamId`
   null, which is the empty assignment. `grants` is a separate object: whether the source
   is restricted, and the source grants with the same kind of match. A match never means
   the grant is confirmed.

## Files

| Path                                                     | Change |
| -------------------------------------------------------- | ------ |
| `src/lib/schemas/project-import.ts`                      | create |
| `src/lib/schemas/project-import.test.ts`                 | create |
| `src/lib/openapi/contracts.ts`                           | modify |
| `src/server/services/project-import.ts`                  | create |
| `src/server/services/project-import.integration.test.ts` | create |
| `src/server/services/project-access.integration.test.ts` | modify |
| `src/app/api/v1/project-imports/preview/route.ts`        | create |
| `src/components/projects/preview-import-dialog.tsx`      | create |
| `src/components/projects/preview-import-dialog.test.tsx` | create |
| `src/components/projects/projects-page.tsx`              | modify |
| `src/lib/i18n/messages/projects.ts`                      | modify |
| `docs/api/openapi.json`                                  | modify |
| `docs/canonical/0004-api-conventions.md`                 | modify |
| `docs/canonical/0006-operations.md`                      | modify |
| `docs/operations.md`                                     | modify |
| `docker/production/Caddyfile`                            | modify |
| `docker/production/services.yaml`                        | modify |
| `.env.production.example`                                | modify |
| `CHANGELOG.md`                                           | modify |

## Data model changes

None. The preview only reads `projects`, `accounts` and `teams`.

## API contract

`POST /api/v1/project-imports/preview`

- Access: `projects:manage`, session only.
- Query: optional `destinationKey`, a project key.
- Body: the export file, `application/json`, bounded as the Approach says.
- `200`: `ProjectImportPreview`. `destinationKey.taken` may be true. Nothing is created.
- `400`: the file's format, content or storage is not valid. `errors` names the part.
  Also a destination key the query schema refuses.
- `403`: the caller lacks `projects:manage`, is not a human, or called with an API token.
- `413`: the file exceeds the export bound.
- `415`: the media type is not `application/json`.

No new problem code. Storage failures use `invalid_request` so the part is named.
`attachment_quota_exceeded` stays the code for a file that does not fit an existing project.

## Seams

The public preview operation against PostgreSQL (WT-24 testing decisions). It catches an
incompatible version, a file that fails content or storage checks, a taken key, the split
between internal links and external references, identity matches and empty assignments, and
grants kept apart from that mapping. It also catches that no project row appears. It misses
the browser's file picker gesture, which the dialog test covers, and the commit that creates
the project, which is WI-213. A corrupt import that fails halfway is WI-213 as well.

## Test plan (written first, in this order)

| #   | Level       | Test                                                                                                                     | Covers criterion                     |
| --- | ----------- | ------------------------------------------------------------------------------------------------------------------------ | ------------------------------------ |
| 1   | integration | A wrong version names `version` and leaves the project count unchanged; so do an oversized file and a project over quota | format, content, storage, no project |
| 2   | integration | A taken key asks for another; a free destination key does not; internal and external links stay apart                    | destination key and links            |
| 3   | integration | Emails and team names match existing identities, unknowns stay empty, and grants are a separate object                   | mapping and grants                   |
| 4   | integration | A member and an agent are refused, and still no project is created                                                       | only someone who may create projects |
| 5   | integration | The route accepts the export file and answers the preview                                                                | the public operation                 |
| 6   | unit        | The dialog sends the file and shows the key, the two link lists, the mapping and the grants                              | a person can inspect the choices     |
| 7   | unit        | The export bound is four base64 characters per byte of quota, plus the quota again                                       | the file can carry attachment bytes  |

## Risks and open questions

The bound is five times the project attachment quota: four base64 characters per byte,
plus the quota again for the rest of the document. A one-byte attachment is the expensive
case, because each file is encoded on its own (WS-211). The example proxy's cap for this
path sits one byte above the bound so the app can answer `413`.

Choosing a different account than the email match, or confirming grants, is the import
body. This preview only reports the suggestion and the empty option.

## Deviations

- There is no separate red commit. The integration tests passed on the first run that could
  load the module. The dialog tests failed first because a fixture id was not a UUID the
  schema accepts, so the client rejected the mocked response before any assertion about the
  preview ran.
- `relates_to` is stored from the lower task id (WT-09 decision 6). The preview reports the
  file's ends. The integration test compares those ends with the export, not with the
  direction of the request that created the link.
- OpenAPI's derived `413` for every binary upload says the file exceeds the configured
  per-file limit. A contract cannot list `413` (WS-158). A preview past the document bound
  uses that shared sentence. A single attachment over the file limit is `400`, and `errors`
  names that attachment.
- A grant id the file does not contain is `invalid_request`, naming
  `grants.directAccountIds` or `grants.teamIds`. The export schema does not check that
  reference.
- The dialog names each source person or team and says whether that identity matches or
  stays empty. It does not look up the destination's current name. The destination id is
  on the response for WI-213.
- `fieldErrors` and the two identity lookups stay in this service. `route.ts` keeps its
  own field-error walk.

## Implementation record

- **Reproduced first:** the dialog test showed the fallback sentence "Could not preview the
  import." The mocked body failed `ProjectImportPreview` because `toTaskId` was not a UUID.
  The integration file passed once `previewProjectImport` existed.
- **Red:** no separate commit. The full suite then failed one assertion: an internal
  `relates_to` link was stored from the lower id, and the test expected the request's
  direction. The assertion now follows the export file.
- **Existing tests changed:** `src/server/services/project-access.integration.test.ts`
  classifies `project-import.previewProjectImport` as not project-scoped.
- **Quality gate:** typecheck passed. `eslint .` passed with a larger heap after the default
  heap ran out of memory. `prettier --check` passed. Vitest passed: 328 files, 4677 tests.
  End-to-end passed: 198 tests. Review then widened the body bound to four base64 characters
  per byte, and the dialog lists both link kinds, the external title and the file's storage.
  On that result, typecheck, `eslint .` with the larger heap and Prettier passed again.
  Vitest passed again: 328 files, 4677 tests. End-to-end passed again: 198 tests.

## Follow-ups

- `pnpm check` runs ESLint in Node's default heap, which runs out of memory on this tree.
  WS-211 hit the same limit. Raising the heap for that script belongs in its own item. The
  index note is a separate commit on `main`.
