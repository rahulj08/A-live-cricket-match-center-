import cors from "cors";
import express from "express";
import { getEnv } from "./env";
import { errorHandler, notFoundHandler } from "./middleware/errors";
import { askRouter } from "./routes/ask";
import { authRouter } from "./routes/auth";
import { chatRouter } from "./routes/chat";
import { healthRouter } from "./routes/health";
import { matchesRouter } from "./routes/matches";
import { predictionsRouter } from "./routes/predictions";

export function createApp() {
  const env = getEnv();
  const app = express();
  app.disable("x-powered-by");
  app.use(cors({ origin: env.CORS_ORIGIN }));
  app.use(express.json({ limit: "32kb" }));
  app.use("/api/health", healthRouter);
  app.use("/api/auth", authRouter);
  app.use("/api/matches", askRouter);
  app.use("/api/matches", chatRouter);
  app.use("/api/matches", matchesRouter);
  app.use("/api/matches", predictionsRouter);
  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}