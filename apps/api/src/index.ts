import { createApp } from "./app";
import { getEnv } from "./env";
import { logger } from "./lib/logger";

const env = getEnv();
const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info("api listening", { port: env.PORT });
});

function shutdown(signal: string): void {
  logger.info("api shutting down", { signal });
  server.close(() => {
    process.exit(0);
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
