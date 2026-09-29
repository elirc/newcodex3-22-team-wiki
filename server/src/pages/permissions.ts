import { PrismaClient } from "@prisma/client";
import { NotFoundError, type SessionUser } from "@learning/shared";

const prisma = new PrismaClient();

export type PageAccess = "view" | "edit" | "own";

const allowedRoles: Record<PageAccess, Array<"OWNER" | "EDITOR" | "VIEWER">> = {
  view: ["OWNER", "EDITOR", "VIEWER"],
  edit: ["OWNER", "EDITOR"],
  own: ["OWNER"]
};

export async function assertPageAccess(pageId: string, user: SessionUser, access: PageAccess) {
  const permission = await prisma.pagePermission.findUnique({ where: { pageId_userId: { pageId, userId: user.id } } });
  if (!permission || !allowedRoles[access].includes(permission.role)) {
    throw new NotFoundError("Page");
  }
  return permission;
}
