import { Router } from "express";
import { healthResponseSchema } from "@krikbuzz/contracts";

export const healthRouter = Router();

healthRouter.get("/", (_req, res) => {
  res.status(200).json(healthResponseSchema.parse({ status: "ok" }));
});
