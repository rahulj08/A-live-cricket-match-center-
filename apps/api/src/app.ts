import cors from "cors";
import express from "express";
import { getEnv } from "./env";
import { errorHandler, notFoundHandler } from "./middleware/errors";
import { healthRouter } from "./routes/health";

export function createApp() {
  const env = getEnv();
  const app = express();
  app.disable("x-powered-by");
  app.use(cors({ origin: env.CORS_ORIGIN }));
  app.use(express.json({ limit: "32kb" }));
  app.use("/api/health", healthRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}
