import { Router } from "express";
import { z } from "zod";
import { asyncRoute, requireAuth, type AuthedRequest } from "@learning/shared";
import { createPage, diffRevisions, getPage, grantPagePermission, listRevisions, restoreRevision, updatePage } from "./service.js";
import { getPageTree } from "./tree.js";
import { searchPages } from "../search/service.js";

const router = Router();

const pageSchema = z.object({
  parentId: z.string().optional(),
  title: z.string().min(1),
  body: z.string().min(1),
  summary: z.string().optional()
});

router.get("/tree", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  res.json({ pages: await getPageTree(req.user!) });
}));

router.get("/search", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  const query = z.string().min(1).parse(req.query.q);
  res.json({ results: await searchPages(req.user!, query) });
}));

router.post("/", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  res.status(201).json({ page: await createPage(req.user!, pageSchema.parse(req.body)) });
}));

router.get("/:pageId", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  res.json({ page: await getPage(req.user!, req.params.pageId) });
}));

router.put("/:pageId", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  res.json({ page: await updatePage(req.user!, req.params.pageId, pageSchema.omit({ parentId: true }).parse(req.body)) });
}));

router.get("/:pageId/revisions", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  res.json({ revisions: await listRevisions(req.user!, req.params.pageId) });
}));

router.get("/:pageId/revisions/diff", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  const from = z.coerce.number().int().positive().parse(req.query.from);
  const to = z.coerce.number().int().positive().parse(req.query.to);
  res.json(await diffRevisions(req.user!, req.params.pageId, from, to));
}));

router.post("/:pageId/revisions/:version/restore", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  const version = z.coerce.number().int().positive().parse(req.params.version);
  res.json({ page: await restoreRevision(req.user!, req.params.pageId, version) });
}));

router.put("/:pageId/permissions", requireAuth, asyncRoute(async (req: AuthedRequest, res) => {
  const input = z.object({ userId: z.string(), role: z.enum(["OWNER", "EDITOR", "VIEWER"]) }).parse(req.body);
  res.json({ permission: await grantPagePermission(req.user!, { pageId: req.params.pageId, ...input }) });
}));

export default router;
