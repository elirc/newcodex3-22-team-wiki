# Team Wiki Upskill Lab

This guide turns the wiki app into a training lab for immutable revisions, page trees, permission boundaries, text diffs, full-text search, and interview-ready explanations of versioned content systems.

## Fast Track

**Inferred commands:** from [server/package.json](../server/package.json) and [client/package.json](../client/package.json).

| Goal | Command | Status |
| --- | --- | --- |
| Install | `npm install` from repo root | Inferred, not run |
| Run API | `npm run dev -w @learning/team-wiki-server` | Inferred, not run |
| Run UI | `npm run dev -w @learning/team-wiki-client` | Inferred, not run |
| Seed | `npm run seed -w @learning/team-wiki-server` | Inferred, not run |
| Typecheck | `npm run typecheck -w @learning/team-wiki-server` | Inferred, not run |

First files to open:

1. [schema.prisma](../server/prisma/schema.prisma) - page tree, revisions, permissions.
2. [permissions.ts](../server/src/pages/permissions.ts) - page-level access checks.
3. [service.ts](../server/src/pages/service.ts) - create, update, diff, restore, grant.
4. [tree.ts](../server/src/pages/tree.ts) - recursive CTE page tree.
5. [search/service.ts](../server/src/search/service.ts) - Postgres full-text ranking.
6. [diff.ts](../server/src/revisions/diff.ts) - markdown line diff.
7. [App.tsx](../client/src/App.tsx) - editor and version history UI.

Fast win: add a "restore selected version" button to the UI mock. Teach-back: explain why restore should create a new revision instead of mutating old history.

## System Map

```text
React editor + history
  -> page routes
    -> permission guard
      -> page service
        -> immutable PageRevision rows
          -> diff/search/tree query helpers
```

| Layer | Owns | Anchors | Must not own |
| --- | --- | --- | --- |
| UI | Draft body, selected version, history display | [App.tsx](../client/src/App.tsx) | Permission truth |
| Routes | HTTP shape and validation | [pages/routes.ts](../server/src/pages/routes.ts) | Revision invariants |
| Permissions | Page-level access policy | [permissions.ts](../server/src/pages/permissions.ts) | Content mutation |
| Page service | Create/update/restore/diff business rules | [service.ts](../server/src/pages/service.ts) | Search ranking SQL details |
| Query helpers | Tree CTE and full-text search | [tree.ts](../server/src/pages/tree.ts), [search/service.ts](../server/src/search/service.ts) | UI state |
| Persistence | Immutable revisions and current pointer | [schema.prisma](../server/prisma/schema.prisma) | Render/editor behavior |

## Domain Glossary

| Term | Meaning | Where |
| --- | --- | --- |
| Page | Mutable wiki node with title, slug, parent, current revision pointer | [schema.prisma](../server/prisma/schema.prisma) |
| PageRevision | Immutable snapshot of title/body/summary/version | [schema.prisma](../server/prisma/schema.prisma), [service.ts](../server/src/pages/service.ts) |
| Current revision | Pointer from page to latest active revision | [schema.prisma](../server/prisma/schema.prisma) |
| Restore | Creating a new revision from an old one | [service.ts](../server/src/pages/service.ts) |
| Recursive CTE | SQL query that walks nested page trees | [tree.ts](../server/src/pages/tree.ts) |
| Full-text rank | Postgres score for search relevance | [search/service.ts](../server/src/search/service.ts) |

## Key Flows

### Flow: Create Page With First Revision

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Parent access | Service | [service.ts](../server/src/pages/service.ts) | Requires edit access on parent | Orphan pages or unauthorized nesting |
| Page create | Transaction | [service.ts](../server/src/pages/service.ts) | Creates page metadata and owner permission | Slug collision under same parent |
| Revision create | Transaction | [service.ts](../server/src/pages/service.ts) | Creates version 1 immutable revision | Missing current pointer |
| Current pointer | Transaction | [service.ts](../server/src/pages/service.ts) | Updates page current revision | Page without content if transaction split |

### Flow: Edit Page

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Permission | Service | [permissions.ts](../server/src/pages/permissions.ts) | Requires owner/editor | IDOR if removed |
| Latest version | Service | [service.ts](../server/src/pages/service.ts) | Finds highest version | Race if two editors save together |
| Append revision | Service | [service.ts](../server/src/pages/service.ts) | Creates version + 1 | Unique constraint can catch collision |
| Move pointer | Service | [service.ts](../server/src/pages/service.ts) | Updates current revision id | Current pointer must match metadata |

### Flow: Diff And Restore

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Diff | Service/helper | [service.ts](../server/src/pages/service.ts), [diff.ts](../server/src/revisions/diff.ts) | Loads two versions and line-diffs body/title | Huge pages may need streaming/limits |
| Restore | Service | [service.ts](../server/src/pages/service.ts) | Loads old revision and calls update path | Must preserve old revisions |
| History | Schema | [schema.prisma](../server/prisma/schema.prisma) | All revisions remain immutable | Direct updates to revision body would break audit |

### Flow: Search Visible Pages

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Permission join | SQL | [search/service.ts](../server/src/search/service.ts) | Searches only pages visible to actor | Search result leak |
| Ranking | SQL | [search/service.ts](../server/src/search/service.ts) | Uses `ts_rank` over current revision | Missing GIN index can be slow |
| Snippet | SQL | [search/service.ts](../server/src/search/service.ts) | Uses `ts_headline` | HTML escaping in renderer |

### Flow: Build Page Tree

| Step | Owner | File | What happens | Risk |
| --- | --- | --- | --- | --- |
| Anchor | SQL | [tree.ts](../server/src/pages/tree.ts) | Starts from visible roots | Roots hidden from user disappear |
| Recursion | SQL | [tree.ts](../server/src/pages/tree.ts) | Walks visible children | Deep trees need depth guard |
| Order | SQL | [tree.ts](../server/src/pages/tree.ts) | Sorts by path | Slug changes affect order |

## Stack Mastery

**Immutable revisions:** The strongest architecture idea is separating mutable [Page](../server/prisma/schema.prisma) metadata from immutable revisions. Junior answer: "history is stored." Mid-level answer: "edits append rows and move a current pointer." Senior answer: "restore is append-only, concurrency needs version checks, search should target current revisions."

**Recursive CTEs:** [tree.ts](../server/src/pages/tree.ts) teaches hierarchical reads without fetching every page and building a tree in memory.

**Postgres full-text search:** [search/service.ts](../server/src/search/service.ts) demonstrates ranking and snippets. Senior answer includes GIN indexes, permissions, and stale current revision pointers.

**React editor state:** [App.tsx](../client/src/App.tsx) keeps draft body separate from selected revision. Pitfall: changing history selection can overwrite unsaved edits.

## Pattern Cards

### Pattern: Immutable Revision Log

**Problem:** Preserve full content history.
**Real example:** [schema.prisma](../server/prisma/schema.prisma), [service.ts](../server/src/pages/service.ts).
**Failure modes:** editing old revisions, deleting history during restore.
**Drill:** Explain how to restore version 2 without losing version 3.

### Pattern: Current Pointer

**Problem:** Read current content quickly while keeping history.
**Real example:** `currentRevisionId` in [schema.prisma](../server/prisma/schema.prisma).
**Failure modes:** pointer not updated with new revision, search indexing wrong revision.

### Pattern: Permission Filter In Query

**Problem:** Avoid leaking private pages through search/tree APIs.
**Real example:** [search/service.ts](../server/src/search/service.ts), [tree.ts](../server/src/pages/tree.ts).
**Failure modes:** filtering after query or only in UI.

### Pattern: Restore Via Normal Update Path

**Problem:** Reuse validation/history logic.
**Real example:** [service.ts](../server/src/pages/service.ts) restore calls update.
**Failure modes:** direct pointer reset hides later revisions from history semantics.

## Code Reading Gym

Annotation drills:

1. Annotate [service.ts](../server/src/pages/service.ts): create transaction and current pointer invariant.
2. Annotate [permissions.ts](../server/src/pages/permissions.ts): why it throws `NotFoundError` instead of `Forbidden`.
3. Annotate [tree.ts](../server/src/pages/tree.ts): recursive CTE anchor and recursive member.
4. Annotate [search/service.ts](../server/src/search/service.ts): permission join and ranking expression.
5. Annotate [App.tsx](../client/src/App.tsx): unsaved draft risk.

Fake-code contrast:

```ts
// Illustrative fake code: not from this repo.
await prisma.page.update({ where: { id }, data: { body: req.body.body } });
```

Better shape: append a `PageRevision` and move `currentRevisionId` through [service.ts](../server/src/pages/service.ts).

Review kata: a PR implements search by querying all revisions and filtering visible pages in JavaScript. Blocking finding: permission leaks and poor performance; compare [search/service.ts](../server/src/search/service.ts).

## Quality Engineering

Testing recipes:

- Create page creates page, owner permission, version 1 revision, and current pointer.
- Edit page appends version and does not mutate prior revision.
- Viewer cannot edit; editor can edit; non-member receives not found.
- Diff returns added/removed/unchanged parts from [diff.ts](../server/src/revisions/diff.ts).
- Restore creates a new revision with summary.
- Search only returns pages visible to actor.
- Tree query excludes pages without permission.

Debug scenarios:

1. Search leaks private page: inspect permission join in [search/service.ts](../server/src/search/service.ts).
2. Restore loses newer history: inspect restore path in [service.ts](../server/src/pages/service.ts).
3. Two editors create same version: inspect latest-version read and unique constraint.
4. Page tree misses child: inspect child permission requirement in [tree.ts](../server/src/pages/tree.ts).
5. Diff view is noisy: inspect line-diff granularity in [diff.ts](../server/src/revisions/diff.ts).

Security checklist:

- Every page read/write must call permission guard or join permissions in SQL.
- Search must filter by user before returning snippets.
- Page restore requires edit permission.
- Permission grants require owner role.
- Markdown rendering should sanitize HTML if added later.
- Avoid revealing whether a page exists to unauthorized users.

## Contribution Practice

Good first tickets:

1. Add unsaved changes warning in UI. Anchor: [App.tsx](../client/src/App.tsx).
2. Add revision compare selector. Anchor: [App.tsx](../client/src/App.tsx), [pages/routes.ts](../server/src/pages/routes.ts).
3. Add tests for `diffMarkdown`. Anchor: [diff.ts](../server/src/revisions/diff.ts).
4. Add depth guard to page tree query. Anchor: [tree.ts](../server/src/pages/tree.ts).
5. Add empty search state. Anchor: [search/service.ts](../server/src/search/service.ts).

Mid-level tickets:

1. Add optimistic concurrency with expected version on edit.
2. Add inherited permissions from parent pages.
3. Add search index migration and explain rollout.
4. Add markdown renderer with sanitization and tests.

Senior projects:

1. Design collaborative editing conflict resolution.
2. Design a permission inheritance model with migration strategy.
3. Design search indexing for large wiki installations.
4. Design retention/export policy for revision history.

## Interview Prep From This App

Language/runtime:

- Why should diff generation be bounded for large pages?
- What is the risk of two concurrent saves reading the same latest version?

Database:

- Explain recursive CTEs using [tree.ts](../server/src/pages/tree.ts).
- Explain Postgres full-text ranking using [search/service.ts](../server/src/search/service.ts).

System design:

- Design a team wiki. Junior: pages and editor. Mid-level: revisions, permissions, search. Senior: immutable audit, restore semantics, inherited permissions, search indexing, concurrency, sanitization.

Code review:

- What would you block if a PR mutates `PageRevision.body`?

Behavioral:

- "Tell me about protecting user data." Use permission joins in search/tree as the example.

## Risk Register

| Risk | Evidence | Impact | Confidence | Suggested fix |
| --- | --- | --- | --- | --- |
| Concurrent edits can collide | latest version read in [service.ts](../server/src/pages/service.ts) | Failed save or conflict | Medium | Expected-version check |
| Search index is documented but not migrated | [schema.prisma](../server/prisma/schema.prisma) comment | Slow search | High | Add migration |
| No inherited permissions | [permissions.ts](../server/src/pages/permissions.ts) | Manual permission overhead | Medium | Design inheritance explicitly |
| Markdown sanitization absent | UI edits markdown in [App.tsx](../client/src/App.tsx) | XSS if rendered as HTML | Medium | Sanitized renderer |

## Verification Notes

Created and inspected on 2026-07-04. Commands were limited to filesystem writes/reads; no migrations, search index, build, or tests were run.
