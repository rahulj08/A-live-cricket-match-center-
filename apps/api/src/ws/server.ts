import type { IncomingMessage, Server as HttpServer } from "node:http";
import { WebSocket, WebSocketServer } from "ws";
import type { BallEvent } from "@krikbuzz/contracts";
import { getEnv } from "../env";
import { verifyAuthToken } from "../lib/auth";
import { logger } from "../lib/logger";
import { prisma } from "../lib/prisma";
import { matchSimulator } from "../services/simulator";
import { predictionsService } from "../services/predictions";
import { chatService, type ChatBroadcastEvent } from "../services/chat";
import { RedisPubSubBus } from "./redisBus";

const MAX_CONNECTIONS = 200;
const MAX_BUFFERED_BYTES = 1024 * 1024;
const HEARTBEAT_INTERVAL_MS = 15000;

interface ClientState {
  socket: WebSocket;
  matchId: string;
  userId: string;
  isAlive: boolean;
  replaying: boolean;
  lastSentSeq: number;
  buffer: BallEvent[];
}

export interface BallMessagePayload {
  type: "ball";
  seq: number;
  ball: BallEvent;
}

export class RealtimeWsServer {
  private wss: WebSocketServer;
  private rooms = new Map<string, Set<ClientState>>();
  private heartbeatTimer: NodeJS.Timeout | null = null;
  private unsubscribeSimulator: (() => void) | null = null;
  private unsubscribeLeaderboard: (() => void) | null = null;
  private unsubscribeChat: (() => void) | null = null;
  private redisBus: RedisPubSubBus;
  private unsubscribeRedis: (() => void) | null = null;

  constructor(httpServer: HttpServer) {
    this.wss = new WebSocketServer({ server: httpServer, path: "/ws" });
    this.wss.on("connection", (socket, req) => {
      void this.handleConnection(socket, req);
    });

    const env = getEnv();
    this.redisBus = new RedisPubSubBus(env.REDIS_URL, env.INSTANCE_ID);
    this.unsubscribeRedis = this.redisBus.onMatchEvent((matchId, event) => {
      this.broadcastBall(matchId, event);
    });

    this.unsubscribeSimulator = matchSimulator.onBall((matchId, event) => {
      this.broadcastBall(matchId, event);
      void this.redisBus.publishBall(matchId, event);
    });

    this.unsubscribeLeaderboard = predictionsService.onLeaderboardUpdate((matchId, leaderboard) => {
      this.broadcastToRoom(matchId, { type: "leaderboard", matchId, leaderboard });
    });

    this.unsubscribeChat = chatService.onChatMessage((matchId, event) => {
      this.broadcastChat(matchId, event);
    });

    this.heartbeatTimer = setInterval(() => {
      this.runHeartbeat();
    }, HEARTBEAT_INTERVAL_MS);
    this.heartbeatTimer.unref();
  }

  private broadcastToRoom(matchId: string, payloadObj: unknown): void {
    const room = this.rooms.get(matchId);
    if (!room || room.size === 0) {
      return;
    }
    const payload = JSON.stringify(payloadObj);
    for (const client of [...room]) {
      if (client.socket.readyState !== WebSocket.OPEN) {
        continue;
      }
      if (client.socket.bufferedAmount > MAX_BUFFERED_BYTES) {
        logger.info("ws slow client disconnected due to backpressure", {
          matchId: client.matchId,
          userId: client.userId,
        });
        this.removeClient(client);
        client.socket.close(1008, "Client too slow");
        continue;
      }
      client.socket.send(payload);
    }
  }

  private broadcastChat(matchId: string, event: ChatBroadcastEvent): void {
    this.broadcastToRoom(matchId, event);
  }

  private getTotalConnections(): number {
    let total = 0;
    for (const room of this.rooms.values()) {
      total += room.size;
    }
    return total;
  }

  private runHeartbeat(): void {
    for (const [matchId, room] of this.rooms.entries()) {
      for (const client of [...room]) {
        if (!client.isAlive || client.socket.readyState !== WebSocket.OPEN) {
          this.removeClient(client);
          client.socket.terminate();
          continue;
        }
        client.isAlive = false;
        try {
          client.socket.ping();
        } catch {
          this.removeClient(client);
          client.socket.terminate();
        }
      }
      if (room.size === 0) {
        this.rooms.delete(matchId);
        void this.redisBus.unsubscribeMatch(matchId);
      }
    }
  }

  private async handleConnection(socket: WebSocket, req: IncomingMessage): Promise<void> {
    if (this.getTotalConnections() >= MAX_CONNECTIONS) {
      socket.close(1013, "Server connection limit reached");
      return;
    }

    const parsedUrl = new URL(req.url ?? "/ws", "http://localhost");
    const matchId = parsedUrl.searchParams.get("matchId")?.trim() ?? "";
    const sinceRaw = parsedUrl.searchParams.get("since") ?? "0";
    const since = Number(sinceRaw);

    if (!matchId) {
      socket.close(1008, "matchId is required");
      return;
    }
    if (!Number.isInteger(since) || since < 0) {
      socket.close(1008, "Invalid since sequence");
      return;
    }

    const authHeader = req.headers.authorization;
    const tokenFromHeader = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
    const tokenFromQuery = parsedUrl.searchParams.get("token")?.trim() ?? null;
    const token = tokenFromHeader || tokenFromQuery;

    if (!token) {
      socket.close(1008, "Authentication token required");
      return;
    }

    let userId: string;
    try {
      const user = verifyAuthToken(token);
      userId = user.id;
    } catch {
      socket.close(1008, "Invalid or expired token");
      return;
    }

    const match = await prisma.match.findUnique({
      where: { id: matchId },
      select: { id: true },
    });
    if (!match) {
      socket.close(1008, "Match not found");
      return;
    }

    const client: ClientState = {
      socket,
      matchId,
      userId,
      isAlive: true,
      replaying: true,
      lastSentSeq: since,
      buffer: [],
    };

    // 1. Register for live delivery BEFORE fetching historical replay
    this.addClient(client);

    socket.on("pong", () => {
      client.isAlive = true;
    });

    socket.on("message", (raw) => {
      this.handleIncomingMessage(client, raw.toString());
    });

    socket.on("close", () => {
      this.removeClient(client);
      logger.info("ws client disconnected", { matchId, userId });
    });

    socket.on("error", () => {
      this.removeClient(client);
    });

    logger.info("ws client connected", { matchId, userId, since });

    // 2. Fetch persisted balls with seq > since
    try {
      const rows = await prisma.ball.findMany({
        where: { matchId, seq: { gt: since } },
        orderBy: { seq: "asc" },
      });

      // 3. Send replayed balls in ascending order
      for (const row of rows) {
        if (client.socket.readyState !== WebSocket.OPEN) {
          break;
        }
        const event: BallEvent = {
          type: "ball",
          seq: row.seq,
          innings: row.innings,
          over: row.overNumber,
          ballInOver: row.ballInOver,
          legal: row.legal,
          extraType: row.extraType,
          runsBat: row.runsBat,
          extras: row.extras,
          totalRuns: row.totalRuns,
          wicket: row.wicket,
          dismissal: row.dismissal,
          striker: row.striker,
          nonStriker: row.nonStriker,
          bowler: row.bowler,
          commentary: row.commentary,
          createdAt: row.createdAt.toISOString(),
        };
        this.sendBallToClient(client, event);
      }

      // 4. Flush buffered live events without gaps or duplicates
      const pending = client.buffer.sort((a, b) => a.seq - b.seq);
      client.buffer = [];
      for (const bufferedEvent of pending) {
        this.sendBallToClient(client, bufferedEvent);
      }

      // 5. Resume normal live broadcasting
      client.replaying = false;
    } catch (error: unknown) {
      logger.error("ws replay failed", {
        matchId,
        userId,
        error: error instanceof Error ? error.message : "unknown",
      });
      this.removeClient(client);
      socket.close(1011, "Replay failed");
    }
  }

  private handleIncomingMessage(client: ClientState, raw: string): void {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (typeof parsed !== "object" || parsed === null) {
        client.socket.send(JSON.stringify({ type: "error", message: "Invalid message format" }));
        return;
      }
      const type = (parsed as { type?: unknown }).type;
      if (type === "ping") {
        client.isAlive = true;
        client.socket.send(JSON.stringify({ type: "pong" }));
      }
    } catch {
      client.socket.send(JSON.stringify({ type: "error", message: "Malformed JSON" }));
    }
  }

  private addClient(client: ClientState): void {
    let room = this.rooms.get(client.matchId);
    if (!room) {
      room = new Set();
      this.rooms.set(client.matchId, room);
      void this.redisBus.subscribeMatch(client.matchId);
    }
    room.add(client);
  }

  private removeClient(client: ClientState): void {
    const room = this.rooms.get(client.matchId);
    if (!room) {
      return;
    }
    room.delete(client);
    if (room.size === 0) {
      this.rooms.delete(client.matchId);
      void this.redisBus.unsubscribeMatch(client.matchId);
    }
  }

  private sendBallToClient(client: ClientState, event: BallEvent): void {
    if (event.seq <= client.lastSentSeq) {
      return;
    }
    if (client.socket.readyState !== WebSocket.OPEN) {
      return;
    }
    if (client.socket.bufferedAmount > MAX_BUFFERED_BYTES) {
      logger.info("ws slow client disconnected due to backpressure", {
        matchId: client.matchId,
        userId: client.userId,
      });
      this.removeClient(client);
      client.socket.close(1008, "Client too slow");
      return;
    }

    const payload: BallMessagePayload = {
      type: "ball",
      seq: event.seq,
      ball: event,
    };
    client.lastSentSeq = event.seq;
    client.socket.send(JSON.stringify(payload));
  }

  broadcastBall(matchId: string, event: BallEvent): void {
    const room = this.rooms.get(matchId);
    if (!room || room.size === 0) {
      return;
    }
    for (const client of [...room]) {
      if (client.replaying) {
        client.buffer.push(event);
      } else {
        this.sendBallToClient(client, event);
      }
    }
  }

  close(): Promise<void> {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.unsubscribeSimulator) {
      this.unsubscribeSimulator();
      this.unsubscribeSimulator = null;
    }
    if (this.unsubscribeLeaderboard) {
      this.unsubscribeLeaderboard();
      this.unsubscribeLeaderboard = null;
    }
    if (this.unsubscribeChat) {
      this.unsubscribeChat();
      this.unsubscribeChat = null;
    }
    if (this.unsubscribeRedis) {
      this.unsubscribeRedis();
      this.unsubscribeRedis = null;
    }
    for (const room of this.rooms.values()) {
      for (const client of room) {
        client.socket.close(1001, "Server shutting down");
      }
    }
    this.rooms.clear();
    return this.redisBus.close().finally(
      () =>
        new Promise<void>((resolve) => {
          this.wss.close(() => resolve());
        }),
    );
  }
}