import cors from "cors";
import express from "express";
import helmet from "helmet";
import { errorHandler } from "@learning/shared";
import pageRoutes from "./pages/routes.js";

const app = express();

app.use(helmet());
app.use(cors({ origin: process.env.WEB_ORIGIN ?? "http://localhost:5173", credentials: true }));
app.use(express.json({ limit: "2mb" }));
app.use((req, _res, next) => {
  req.user = { id: req.header("x-user-id") ?? "wiki-user-1", email: req.header("x-user-email") ?? "maya@example.com", roles: ["member"] };
  next();
});

app.get("/health", (_req, res) => res.json({ ok: true, service: "team-wiki" }));
app.use("/api/pages", pageRoutes);
app.use(errorHandler);

app.listen(process.env.PORT ?? 4022, () => {
  console.log("Team wiki API listening");
});
