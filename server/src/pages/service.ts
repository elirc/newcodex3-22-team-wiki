import { PrismaClient } from "@prisma/client";
import { NotFoundError, type SessionUser } from "@learning/shared";
import { assertPageAccess } from "./permissions.js";
import { diffMarkdown } from "../revisions/diff.js";

const prisma = new PrismaClient();

function slugify(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
}

export async function createPage(actor: SessionUser, input: { parentId?: string; title: string; body: string; summary?: string }) {
  if (input.parentId) await assertPageAccess(input.parentId, actor, "edit");

  return prisma.$transaction(async (tx) => {
    const page = await tx.page.create({
      data: {
        parentId: input.parentId,
        slug: slugify(input.title),
        title: input.title,
        permissions: { create: { userId: actor.id, role: "OWNER" } }
      }
    });

    const revision = await tx.pageRevision.create({
      data: {
        pageId: page.id,
        version: 1,
        title: input.title,
        body: input.body,
        summary: input.summary ?? "Initial version",
        authorId: actor.id
      }
    });

    return tx.page.update({
      where: { id: page.id },
      data: { currentRevisionId: revision.id },
      include: { currentRevision: true, permissions: true }
    });
  });
}

export async function updatePage(actor: SessionUser, pageId: string, input: { title: string; body: string; summary?: string }) {
  await assertPageAccess(pageId, actor, "edit");

  return prisma.$transaction(async (tx) => {
    const latest = await tx.pageRevision.findFirst({ where: { pageId }, orderBy: { version: "desc" } });
    if (!latest) throw new NotFoundError("Page revision");

    const revision = await tx.pageRevision.create({
      data: {
        pageId,
        version: latest.version + 1,
        title: input.title,
        body: input.body,
        summary: input.summary,
        authorId: actor.id
      }
    });

    return tx.page.update({
      where: { id: pageId },
      data: { title: input.title, slug: slugify(input.title), currentRevisionId: revision.id },
      include: { currentRevision: true }
    });
  });
}

export async function getPage(actor: SessionUser, pageId: string) {
  await assertPageAccess(pageId, actor, "view");
  const page = await prisma.page.findUnique({
    where: { id: pageId },
    include: { currentRevision: true, children: true, permissions: { include: { user: true } } }
  });
  if (!page) throw new NotFoundError("Page");
  return page;
}

export async function listRevisions(actor: SessionUser, pageId: string) {
  await assertPageAccess(pageId, actor, "view");
  return prisma.pageRevision.findMany({
    where: { pageId },
    orderBy: { version: "desc" },
    include: { author: { select: { id: true, name: true } } }
  });
}

export async function diffRevisions(actor: SessionUser, pageId: string, fromVersion: number, toVersion: number) {
  await assertPageAccess(pageId, actor, "view");
  const revisions = await prisma.pageRevision.findMany({ where: { pageId, version: { in: [fromVersion, toVersion] } } });
  const from = revisions.find((revision) => revision.version === fromVersion);
  const to = revisions.find((revision) => revision.version === toVersion);
  if (!from || !to) throw new NotFoundError("Revision");
  return {
    from,
    to,
    titleDiff: diffMarkdown(from.title, to.title),
    bodyDiff: diffMarkdown(from.body, to.body)
  };
}

export async function restoreRevision(actor: SessionUser, pageId: string, version: number) {
  await assertPageAccess(pageId, actor, "edit");
  const revision = await prisma.pageRevision.findUnique({ where: { pageId_version: { pageId, version } } });
  if (!revision) throw new NotFoundError("Revision");
  return updatePage(actor, pageId, {
    title: revision.title,
    body: revision.body,
    summary: `Restored version ${version}`
  });
}

export async function grantPagePermission(actor: SessionUser, input: { pageId: string; userId: string; role: "OWNER" | "EDITOR" | "VIEWER" }) {
  await assertPageAccess(input.pageId, actor, "own");
  return prisma.pagePermission.upsert({
    where: { pageId_userId: { pageId: input.pageId, userId: input.userId } },
    create: input,
    update: { role: input.role }
  });
}
