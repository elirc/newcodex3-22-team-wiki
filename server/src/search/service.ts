import { PrismaClient } from "@prisma/client";
import type { SessionUser } from "@learning/shared";

const prisma = new PrismaClient();

export type SearchResult = {
  pageId: string;
  title: string;
  snippet: string;
  rank: number;
};

export async function searchPages(actor: SessionUser, query: string): Promise<SearchResult[]> {
  return prisma.$queryRaw<SearchResult[]>`
    SELECT pr."pageId", pr.title,
      ts_headline('english', pr.body, plainto_tsquery('english', ${query})) AS snippet,
      ts_rank(to_tsvector('english', pr.title || ' ' || pr.body), plainto_tsquery('english', ${query})) AS rank
    FROM "PageRevision" pr
    JOIN "Page" p ON p."currentRevisionId" = pr.id
    JOIN "PagePermission" pp ON pp."pageId" = p.id
    WHERE pp."userId" = ${actor.id}
      AND to_tsvector('english', pr.title || ' ' || pr.body) @@ plainto_tsquery('english', ${query})
    ORDER BY rank DESC
    LIMIT 25
  `;
}
