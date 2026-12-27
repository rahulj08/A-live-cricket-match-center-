import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { describe, expect, it } from "vitest";
import WebSocket from "ws";
import { createApp } from "../../src/app";
import { signAuthToken } from "../../src/lib/auth";
import { prisma } from "../../src/lib/prisma";
import { matchSimulator } from "../../src/services/simulator";
import { RealtimeWsServer } from "../../src/ws/server";

describe.skipIf(process.env.RUN_DB_TESTS !== "1")(
  "WebSocket 50-client broadcast and reconnect replay",
  () => {
    it(
      "delivers live ball to 50 clients within 1s and replays missed balls accurately on reconnect",
      async () => {
        const app = createApp();
        const httpServer = createServer(app);
        const wsServer = new RealtimeWsServer(httpServer);

        await new Promise<void>((resolve) => httpServer.listen(0, resolve));
        const { port } = httpServer.address() as AddressInfo;

        const token = signAuthToken({
          id: "test-fan-ws",
          email: "fan-ws@krikbuzz.live",
          name: "WS Test Fan",
          role: "FAN",
        });

        const latestBefore = await prisma.ball.findFirst({
          where: { matchId: "demo" },
          orderBy: { seq: "desc" },
          select: { seq: true },
        });
        const startSeq = latestBefore?.seq ?? 0;

        const sockets: WebSocket[] = [];
        const receivedByClient = new Map<number, number[]>();

        try {
          // Connect 50 clients starting from current latest sequence
          await Promise.all(
            Array.from({ length: 50 }, (_, index) => {
              return new Promise<void>((resolve, reject) => {
                const ws = new WebSocket(
                  `ws://127.0.0.1:${port}/ws?matchId=demo&since=${startSeq}&token=${encodeURIComponent(token)}`
                );
                sockets.push(ws);
                receivedByClient.set(index, []);
                ws.on("open", () => resolve());
                ws.on("message", (data) => {
                  const msg = JSON.parse(data.toString()) as { type: string; seq: number };
                  if (msg.type === "ball") {
                    receivedByClient.get(index)?.push(msg.seq);
                  }
                });
                ws.on("error", reject);
              });
            })
          );

          const startedAt = Date.now();
          const generated = await matchSimulator.generateNextBall("demo");

          // Wait until all 50 clients receive the new ball
          await new Promise<void>((resolve, reject) => {
            const timeout = setTimeout(
              () => reject(new Error("Timed out waiting for 50 clients")),
              1000
            );
            const check = setInterval(() => {
              let allGotIt = true;
              for (const seqs of receivedByClient.values()) {
                if (!seqs.includes(generated.seq)) {
                  allGotIt = false;
                  break;
                }
              }
              if (allGotIt) {
                clearTimeout(timeout);
                clearInterval(check);
                resolve();
              }
            }, 10);
          });

          const deliveryMs = Date.now() - startedAt;
          expect(deliveryMs).toBeLessThanOrEqual(1000);

          // Simulate disconnect and reconnect from an older sequence
          sockets[0]?.close();
          const replayFrom = Math.max(0, generated.seq - 5);
          const replayedSeqs: number[] = [];

          await new Promise<void>((resolve, reject) => {
            const ws = new WebSocket(
              `ws://127.0.0.1:${port}/ws?matchId=demo&since=${replayFrom}&token=${encodeURIComponent(token)}`
            );
            const timeout = setTimeout(() => {
              ws.close();
              resolve();
            }, 400);

            ws.on("message", (data) => {
              const msg = JSON.parse(data.toString()) as { type: string; seq: number };
              if (msg.type === "ball") {
                replayedSeqs.push(msg.seq);
                if (msg.seq === generated.seq) {
                  clearTimeout(timeout);
                  ws.close();
                  resolve();
                }
              }
            });
            ws.on("error", (err) => {
              clearTimeout(timeout);
              reject(err);
            });
          });

          const expectedSeqs: number[] = [];
          for (let s = replayFrom + 1; s <= generated.seq; s += 1) {
            expectedSeqs.push(s);
          }
          expect(replayedSeqs).toEqual(expectedSeqs);
        } finally {
          for (const ws of sockets) {
            if (ws.readyState === WebSocket.OPEN) {
              ws.close();
            }
          }
          await wsServer.close();
          await new Promise<void>((resolve) => httpServer.close(() => resolve()));
        }
      },
      10000
    );
  }
);