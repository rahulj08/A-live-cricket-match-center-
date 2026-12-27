import { createApp } from "./app";
import { getEnv } from "./env";
import { logger } from "./lib/logger";
import { matchSimulator } from "./services/simulator";
import { RealtimeWsServer } from "./ws/server";

const env = getEnv();
const app = createApp();

const server = app.listen(env.PORT, () => {
  logger.info("api listening", { port: env.PORT });
  void matchSimulator.startDemoLoop().catch((error: unknown) => {
    logger.error("failed to start demo simulator", {
      error: error instanceof Error ? error.message : "unknown",
    });
  });
});

const wsServer = new RealtimeWsServer(server);

function shutdown(signal: string): void {
  logger.info("api shutting down", { signal });
  matchSimulator.stopAll();
  void wsServer.close().finally(() => {
    server.close(() => {
      process.exit(0);
    });
  });
}

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));