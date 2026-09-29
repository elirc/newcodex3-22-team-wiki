import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  await prisma.pagePermission.deleteMany();
  await prisma.pageRevision.deleteMany();
  await prisma.page.deleteMany();
  await prisma.user.deleteMany();

  const maya = await prisma.user.create({ data: { id: "wiki-user-1", email: "maya@example.com", name: "Maya" } });
  const leo = await prisma.user.create({ data: { id: "wiki-user-2", email: "leo@example.com", name: "Leo" } });

  const root = await prisma.page.create({
    data: {
      title: "Engineering Handbook",
      slug: "engineering-handbook",
      permissions: { create: [{ userId: maya.id, role: "OWNER" }, { userId: leo.id, role: "VIEWER" }] }
    }
  });

  const rev = await prisma.pageRevision.create({
    data: {
      pageId: root.id,
      version: 1,
      title: root.title,
      body: "# Engineering Handbook\n\nStart here for team practices, RFCs, and operational guides.",
      summary: "Initial handbook",
      authorId: maya.id
    }
  });

  await prisma.page.update({ where: { id: root.id }, data: { currentRevisionId: rev.id } });
}

main().finally(async () => prisma.$disconnect());
