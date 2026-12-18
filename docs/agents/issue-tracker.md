# Issue tracker: work-item docs

Symdeck tracks its work as markdown docs in this repository, following the spec-driven
workflow in `AGENTS.md` section 4. It does not use GitHub Issues: do not run
`gh issue create`, and do not open a parallel backlog anywhere else.

## What the skills' words mean here

| Skill term       | In Symdeck                                                       |
| ---------------- | ---------------------------------------------------------------- |
| Spec (a feature) | A work-track, `docs/work-tracks/WT-NN-slug.md`                   |
| Ticket / issue   | A work-item, `docs/work-items/WI-NNN-slug.md`                    |
| Implementation   | The work-item's work-spec, `docs/work-specs/WS-NNN-slug.md`      |
| Blocked by       | The work-item's `Depends on:` line                               |
| Triage state     | The doc's `Status:` line (see `triage-labels.md`)                |
| Comments         | Dated entries under the doc's `## Notes` heading                 |
| Lasting decision | A canonical doc, `docs/canonical/NNNN-slug.md` (see `domain.md`) |

Each new doc starts from the `_TEMPLATE.md` in its directory.

## When a skill says "publish to the issue tracker"

1. Reserve the number first, exactly as `AGENTS.md` section 4 describes ("Reserve a
   number"): a docs-only commit that adds the doc from its template and its row in
   `docs/README.md`, in a pull request of its own that the owner merges.
2. Fill in the doc on a branch that starts from that commit. A work-item branch never
   edits `docs/README.md`.
3. `/to-spec` writes one work-track from `docs/work-tracks/_TEMPLATE.md`. `/to-tickets`
   writes its work-items from theirs, `Proposed`, each naming the track on its
   `Work-track:` line, published blockers first so `Depends on:` names real numbers. The
   track and its items may be reserved in one index commit.
4. Nothing is built until the owner approves the track and its items at once (`AGENTS.md`
   section 4 step 5): the track becomes `Approved`, each item `Approved (with WT-NN)`.

## The frontier

The work-items ready to build: `Approved` items whose `Depends on:` items are all `Done`.
A session takes one with `node --run work-item -- select`
([work-item reservations](work-item-reservations.md)), which reserves it before checking
out its branch and moves on when another session holds it. An item with an open pull
request, or whose pull request state cannot be checked, is not selected; `takeover WI-NNN`
continues that branch and pull request. The session sets the item `In progress`, writes
its work-spec and builds it (`/implement WI-NNN`). An item is closed when its pull request
merges: its work-item and work-spec become `Done`.

## `/implement-spec` here

`/implement-spec` builds a whole track, but hard rule 10 holds: one work-item per branch
and pull request. So here `main` is the integration branch:

- one implementer session per frontier item, each in its own worktree and branch from
  `main`, each opening its own pull request;
- an item whose `Depends on:` items are not yet merged waits; the frontier grows as pull
  requests merge;
- `/code-review` runs on each item's branch before its pull request, not once at the end.

## When a skill says "fetch the relevant ticket"

Read `docs/work-items/WI-NNN-*.md`, then its work-spec if one exists, its work-track, and
the canonical docs they cite. The owner normally passes the number (`WI-NNN`).

## Wayfinding operations

Used by `/wayfinder`. Decision tickets are questions, not shippable work, so they are not
work-items. The map and its tickets are working notes under `.scratch/<effort>/`:

- **Map**: `.scratch/<effort>/map.md` (the Notes / Decisions-so-far / Fog body).
- **Child ticket**: `.scratch/<effort>/issues/NN-<slug>.md`, numbered from `01`, with a
  `Type:` line (`research`/`prototype`/`grilling`/`task`) and a `Status:` line
  (`claimed`/`resolved`).
- **Blocking**: a `Blocked by: NN, NN` line near the top. A ticket is unblocked when every
  file it lists is `resolved`.
- **Frontier**: the open, unblocked, unclaimed files in `.scratch/<effort>/issues/`; first
  by number wins.
- **Claim**: set `Status: claimed` and save before any work.
- **Resolve**: append the answer under `## Answer`, set `Status: resolved`, and add a gist
  and link to the map's Decisions-so-far.

When the way is clear, the outcome lands in the real docs: lasting decisions as canonical
docs, the work as a work-track and its work-items, each through the steps above.
