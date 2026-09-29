import { PrismaClient } from "@prisma/client";
import type { SessionUser } from "@learning/shared";

const prisma = new PrismaClient();

export type PageTreeRow = {
  id: string;
  parentId: string | null;
  title: string;
  slug: string;
  depth: number;
  path: string;
};

export async function getPageTree(user: SessionUser): Promise<PageTreeRow[]> {
  return prisma.$queryRaw<PageTreeRow[]>`
    WITH RECURSIVE visible_pages AS (
      SELECT p.id, p."parentId", p.title, p.slug, 0 AS depth, p.slug::text AS path
      FROM "Page" p
      JOIN "PagePermission" pp ON pp."pageId" = p.id
      WHERE p."parentId" IS NULL AND pp."userId" = ${user.id}
      UNION ALL
      SELECT child.id, child."parentId", child.title, child.slug, visible_pages.depth + 1, visible_pages.path || '/' || child.slug
      FROM "Page" child
      JOIN visible_pages ON visible_pages.id = child."parentId"
      JOIN "PagePermission" pp ON pp."pageId" = child.id AND pp."userId" = ${user.id}
    )
    SELECT * FROM visible_pages ORDER BY path ASC
  `;
}
