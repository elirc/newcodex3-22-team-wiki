# Team Wiki Upskill Lab

This guide turns the wiki app into a training lab for immutable revisions, page trees, permission boundaries, text diffs, full-text search, and interview-ready explanations of versioned content systems. It is written for a junior engineer working toward mid-level ownership.

## Before You Start: This Repo Is Not Runnable On Its Own

This repo is a standalone copy of `apps/22-team-wiki` from the parent monorepo [elirc/newcodex3](https://github.com/elirc/newcodex3). Three things it depends on live only in that parent repo:

- `@learning/shared` (imported by every server file) is `packages/shared` in newcodex3. It provides `requireAuth`, `asyncRoute`, `errorHandler`, `NotFoundError`, and the `SessionUser` type.
- [server/tsconfig.json](../server/tsconfig.json) extends `../../../tsconfig.base.json`, which only resolves inside the monorepo.
- The `-w` workspace commands need the monorepo root `package.json`.

The server also needs PostgreSQL (`DATABASE_URL`); the tree and search queries are raw Postgres SQL. There are no tests and no migrations. Treat it as code to read: every exercise below is checkable by reading, `grep`, or a one-line `node -e`, with nothing installed.

**Inferred commands (not run; only work from the newcodex3 root):** from [server/package.json](../server/package.json) and [client/package.json](../client/package.json).

| Goal | Command |
| --- | --- |
| Install all workspaces | `npm install` |
| Run API (port 4022 by default) | `npm run dev -w @learning/team-wiki-server` |
| Run UI | `npm run dev -w @learning/team-wiki-client` |
| Seed (needs `DATABASE_URL` and migrations) | `npm run seed -w @learning/team-wiki-server` |
| Typecheck | `npm run typecheck -w @learning/team-wiki-server` |

First files to open:

1. [schema.prisma](../server/prisma/schema.prisma#L10-L75) - page tree, revisions, permissions, and the GIN index that exists only as a comment.
2. [permissions.ts](../server/src/pages/permissions.ts#L8-L20) - page-level access checks.
3. [pages/service.ts](../server/src/pages/service.ts) - create, update, diff, restore, grant.
4. [pages/routes.ts](../server/src/pages/routes.ts#L10-L56) - 8 endpoints, all behind `requireAuth`.
5. [tree.ts](../server/src/pages/tree.ts#L15-L30) - recursive CTE page tree.
6. [search/service.ts](../server/src/search/service.ts#L13-L26) - Postgres full-text ranking.
7. [diff.ts](../server/src/revisions/diff.ts) - line diff via the `diff` package.
8. [index.ts](../server/src/index.ts#L12-L15) - the header-based demo user.
9. [App.tsx](../client/src/App.tsx) - editor and history mock (local state only, no API calls).

Shared helpers referenced below are in the parent repo: [rbac.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/rbac.ts), [http.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/http.ts), [errors.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/errors.ts).

## System Map

```text
client/App.tsx              (mock: hard-coded revisions, no fetch)

server/src/index.ts         helmet, cors, json(2mb), header-based demo user, routes, errorHandler
  -> pages/routes.ts        zod + requireAuth
    -> pages/service.ts     assertPageAccess, then Prisma ($transaction for writes)
      -> permissions.ts     one PagePermission row per (page, user)
      -> revisions/diff.ts  diffLines
    -> pages/tree.ts        $queryRaw recursive CTE
    -> search/service.ts    $queryRaw tsvector/tsquery
```

| Layer | Owns | Anchors | Must not own |
| --- | --- | --- | --- |
| UI | Draft body, selected version, history display | [App.tsx](../client/src/App.tsx#L11-L47) | Permission truth |
| Routes | HTTP shape and zod validation | [pages/routes.ts](../server/src/pages/routes.ts) | Revision invariants |
| Permissions | Page-level access policy | [permissions.ts](../server/src/pages/permissions.ts) | Content mutation |
| Page service | Create/update/restore/diff/grant | [service.ts](../server/src/pages/service.ts) | Search SQL |
| Query helpers | Tree CTE and full-text search | [tree.ts](../server/src/pages/tree.ts), [search/service.ts](../server/src/search/service.ts) | UI state |
| Persistence | Immutable revisions and current pointer | [schema.prisma](../server/prisma/schema.prisma#L25-L71) | Rendering |

## Domain Glossary

| Term | Meaning | Where |
| --- | --- | --- |
| Page | Mutable node: title, slug, parent, `currentRevisionId` | [schema.prisma](../server/prisma/schema.prisma#L25-L41) |
| PageRevision | Append-only snapshot of title/body/summary with `@@unique([pageId, version])` | [schema.prisma](../server/prisma/schema.prisma#L43-L58) |
| PagePermission | `OWNER`, `EDITOR`, or `VIEWER` for one user on one page; not inherited | [schema.prisma](../server/prisma/schema.prisma#L60-L71) |
| Restore | Append a new revision copied from an old one | [service.ts](../server/src/pages/service.ts#L103-L112) |
| Recursive CTE | SQL that walks the page tree | [tree.ts](../server/src/pages/tree.ts#L16-L29) |
| Full-text rank | `ts_rank` over the current revision's title + body | [search/service.ts](../server/src/search/service.ts#L17) |

## Key Flows

### Flow: Create Page With First Revision

| Step | File | What happens | Risk |
| --- | --- | --- | --- |
| Parent access | [service.ts](../server/src/pages/service.ts#L13) | If `parentId` is set, caller needs `edit` on the parent | Checked before the transaction starts |
| Page + owner | [service.ts](../server/src/pages/service.ts#L16-L23) | Creates the page and an `OWNER` row **for the creator only** | The parent's owner gets no access to the child |
| Version 1 | [service.ts](../server/src/pages/service.ts#L25-L34) | Immutable first revision | |
| Pointer | [service.ts](../server/src/pages/service.ts#L36-L40) | Sets `currentRevisionId` in the same transaction | |

Slug uniqueness is `@@unique([parentId, slug])`. In PostgreSQL, `NULL` values are distinct in a unique index, so two **root** pages with the same slug are allowed; a duplicate under one parent fails with a Prisma error, which the shared `errorHandler` answers as 500.

### Flow: Edit Page

| Step | File | What happens | Risk |
| --- | --- | --- | --- |
| Permission | [service.ts](../server/src/pages/service.ts#L45) | Needs `OWNER` or `EDITOR` | Non-members get 404, not 403 |
| Latest version | [service.ts](../server/src/pages/service.ts#L48-L49) | Reads highest version | Two concurrent saves read the same N |
| Append | [service.ts](../server/src/pages/service.ts#L51-L60) | Creates version N+1 | The loser hits `@@unique([pageId, version])` and gets a 500, not a 409 |
| Pointer + slug | [service.ts](../server/src/pages/service.ts#L62-L66) | Moves the pointer and **re-slugs from the new title** | Renaming a page changes its slug (and can collide) |

### Flow: Diff And Restore

| Step | File | What happens | Risk |
| --- | --- | --- | --- |
| Diff | [service.ts](../server/src/pages/service.ts#L89-L101), [diff.ts](../server/src/revisions/diff.ts#L8-L13) | Loads both versions in one query, line-diffs title and body | No size limit; the JSON body limit is 2 MB per save |
| Restore | [service.ts](../server/src/pages/service.ts#L103-L112) | Copies the old revision through `updatePage` with summary `Restored version N` | History is preserved because restore appends |

### Flow: Search Visible Pages

[search/service.ts](../server/src/search/service.ts#L14-L25) joins the current revision to `PagePermission` for the actor, filters with `@@ plainto_tsquery`, ranks with `ts_rank`, and returns up to 25 rows with a `ts_headline` snippet. `$queryRaw` with a tagged template sends `${query}` as a bind parameter, so this is not SQL injection. The GIN index that would make it fast is only a comment at [schema.prisma](../server/prisma/schema.prisma#L73-L75); its expression matches the query's `to_tsvector('english', title || ' ' || body)`, so it would be usable once migrated.

### Flow: Build Page Tree

[tree.ts](../server/src/pages/tree.ts#L17-L28) anchors on root pages the user has a permission row for, then recurses into children that **also** have a permission row for the user. A child the user can see is dropped if any ancestor is invisible, and pages created by an editor under someone else's page are invisible to that page's owner. There is no depth guard; a cycle in `parentId` would recurse until Postgres errors.

## Stack Mastery

**Immutable revisions:** separating mutable `Page` metadata from append-only `PageRevision` rows is the core idea. Junior: "history is stored." Mid-level: "edits append rows and move a pointer." Senior: "restore is append-only, concurrent saves need an expected-version check, search targets only current revisions."

**404 for forbidden:** [permissions.ts](../server/src/pages/permissions.ts#L16-L18) throws `NotFoundError` for both "no row" and "row with too weak a role." That hides whether a page exists, at the cost of confusing a viewer who tries to edit.

**Demo identity:** [index.ts](../server/src/index.ts#L12-L15) sets the user from `x-user-id` (default `wiki-user-1`). `requireAuth` never rejects, and anyone can act as anyone by setting a header.

**React editor state:** [App.tsx](../client/src/App.tsx#L40) replaces `draft` whenever a history entry is clicked, so unsaved edits are silently lost.

## Exercises

Each exercise has a **Check** you can run against the code as it is.

1. **Permission matrix.** Goal: write a table of the 7 service functions against the access level each requires.
   **Check:** `grep -n "assertPageAccess(" server/src/pages/service.ts` prints 7 lines (13, 45, 71, 81, 90, 104, 115): `edit` x3, `view` x3, `own` x1.

2. **Predict slugs.** Goal: predict whether "On-call Runbook!" and "on call  runbook" collide as siblings.
   **Check:** `node -e 'const s=t=>t.toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/(^-|-$)/g,"");console.log(s("On-call Runbook!"),"|",s("on call  runbook"))'` prints `on-call-runbook | on-call-runbook` (regex copied from [service.ts](../server/src/pages/service.ts#L8-L10)). Under the same parent the second create fails; at the root it succeeds (NULL parent).

3. **Concurrent save.** Goal: write the sequence of two `PUT /api/pages/:id` requests that both read version 3, and state the HTTP status the second one gets.
   **Check:** both compute `latest.version + 1` at [service.ts](../server/src/pages/service.ts#L54); the second insert violates `@@unique([pageId, version])` ([schema.prisma](../server/prisma/schema.prisma#L56)), Prisma throws a non-`AppError`, and the parent [http.ts](https://github.com/elirc/newcodex3/blob/main/packages/shared/src/http.ts#L12-L23) answers 500.

4. **Orphaned child.** Goal: Maya owns the root page; Leo is promoted to `EDITOR` and creates a child. Can Maya see it in the tree?
   **Check:** [service.ts](../server/src/pages/service.ts#L21) grants `OWNER` to Leo only, and [tree.ts](../server/src/pages/tree.ts#L26) requires a permission row on every child. Answer: no.

5. **Last owner.** Goal: find how a page can end up with no owner.
   **Check:** [grantPagePermission](../server/src/pages/service.ts#L114-L121) upserts any role for any `userId`, including the caller. An owner can demote themselves to `VIEWER`, and nothing counts remaining owners.

6. **UI wiring.** Goal: list which mock buttons do anything.
   **Check:** `grep -c "onClick" client/src/App.tsx` prints `1` (the history buttons). "Save revision" and the three tree buttons have no handler. Also compare the mock's 3 revisions with [seed.ts](../server/prisma/seed.ts), which creates 2 users, 1 page, and 1 revision.

7. **Missing index.** Goal: confirm the search index is not part of the schema.
   **Check:** `grep -n "GIN" server/prisma/schema.prisma` prints only line 75, inside a `//` comment.

## Code Reading Gym

1. Annotate [service.ts](../server/src/pages/service.ts#L12-L42): what the transaction guarantees and what happens outside it.
2. Annotate [permissions.ts](../server/src/pages/permissions.ts): why `NotFoundError` instead of a 403.
3. Annotate [tree.ts](../server/src/pages/tree.ts#L17-L28): anchor member, recursive member, `path` ordering.
4. Annotate [search/service.ts](../server/src/search/service.ts#L14-L25): permission join, ranking, why the tagged template is safe.
5. Annotate [getPage](../server/src/pages/service.ts#L70-L78): it returns `permissions` with full `user` records to any viewer. Is that over-sharing?

Fake-code contrast:

```ts
// Illustrative fake code: not from this repo.
await prisma.pageRevision.update({ where: { id }, data: { body: req.body.body } });
```

Better shape: append a `PageRevision` and move `currentRevisionId` through [updatePage](../server/src/pages/service.ts#L44-L68).

## Quality Engineering

No tests exist. Proposed starting points:

- `diffMarkdown` is pure and the easiest first test.
- Create page: page, `OWNER` row, version 1, pointer all exist.
- Edit page appends a version and leaves earlier rows untouched.
- Viewer cannot edit (404); non-member cannot view (404).
- Restore creates a new revision with the `Restored version N` summary.
- Search and tree return only pages with a permission row for the actor.

Debug scenarios:

1. Private page in search results: inspect the `PagePermission` join.
2. Save fails intermittently with 500: concurrent version collision or sibling slug collision.
3. Child page missing from tree: the user lacks a row on the child or an ancestor.
4. Diff is noisy: `diffLines` is line-granular; a re-wrapped paragraph shows as fully changed.

Security checklist:

- Replace the header-based demo identity before deployment.
- Every read/write goes through `assertPageAccess` or a SQL permission join (verified for all service functions and both raw queries).
- `ts_headline` returns HTML-ish `<b>` markers around matches; render snippets carefully.
- Sanitize Markdown if it is ever rendered as HTML.

## Contribution Practice

Good first tickets:

1. Unsaved-changes guard in [App.tsx](../client/src/App.tsx#L40).
2. Tests for `diffMarkdown`.
3. Map Prisma unique-violation errors to 409.
4. Add a depth limit to the tree CTE.

Mid-level tickets:

1. Expected-version check on edit (`If-Match` or a `baseVersion` field) returning 409.
2. Keep slugs stable on rename, or add redirects.
3. Prevent removing the last `OWNER`.
4. Inherited permissions from parent pages, with a migration plan.
5. Ship the GIN index as a real migration.

Senior projects:

1. Collaborative editing and conflict resolution.
2. Permission inheritance model with migration strategy.
3. Search indexing for large wikis.
4. Retention and export policy for revision history.

## Interview Prep From This App

- Explain recursive CTEs with [tree.ts](../server/src/pages/tree.ts), including what the anchor and recursive members are.
- Why are `NULL`s distinct in a Postgres unique index, and how does that affect root page slugs?
- What happens when two users save the same page at once, and how would you surface it to the user?
- Design a team wiki. Junior: pages and editor. Mid-level: revisions, permissions, search. Senior: append-only audit, restore semantics, inherited permissions, indexing, concurrency, sanitization.
- Review question: what do you block if a PR mutates `PageRevision.body`?

## Risk Register

| Risk | Evidence | Impact | Confidence | Suggested fix |
| --- | --- | --- | --- | --- |
| Concurrent edits collide as 500 | [service.ts](../server/src/pages/service.ts#L48-L60) | Lost save, confusing error | Confirmed by reading | Expected-version check, map to 409 |
| No permission inheritance | [service.ts](../server/src/pages/service.ts#L21), [tree.ts](../server/src/pages/tree.ts#L26) | Owners lose sight of child pages | Confirmed by reading | Inheritance model |
| Last owner can be removed | [service.ts](../server/src/pages/service.ts#L114-L121) | Unmanageable page | Confirmed by reading | Owner-count guard |
| Search index only a comment | [schema.prisma](../server/prisma/schema.prisma#L73-L75) | Slow search at scale | Confirmed | Migration |
| Rename changes slug | [service.ts](../server/src/pages/service.ts#L64) | Broken links, collisions | Confirmed by reading | Stable slugs or redirects |
| Header impersonation | [index.ts](../server/src/index.ts#L12-L15) | Full access | Confirmed (scaffold) | Real auth |

## Verification Notes

Re-verified against the code on 2026-10-06 by reading every file in this repo plus `packages/shared` in the parent newcodex3 repo. The exercise checks (grep counts and `node -e` runs) were executed. Nothing was installed, built, or run against a database. Tests do not exist, so testing sections are proposed strategy only.
