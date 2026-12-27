import crypto from "node:crypto";
import Redis from "ioredis";
import type { BallEvent } from "@krikbuzz/contracts";
import { logger } from "../lib/logger";

export interface RedisMatchEnvelope {
  originId: string;
  matchId: string;
  event: BallEvent;
}

type MatchEventHandler = (matchId: string, event: BallEvent) => void;

const CHANNEL_PREFIX = "krikbuzz:match:";
const CHANNEL_SUFFIX = ":events";

export function getMatchChannel(matchId: string): string {
  return `${CHANNEL_PREFIX}${matchId}${CHANNEL_SUFFIX}`;
}

export class RedisPubSubBus {
  readonly instanceId: string;
  private pub: Redis | null = null;
  private sub: Redis | null = null;
  private enabled = false;
  private subscribedMatches = new Set<string>();
  private handlers = new Set<MatchEventHandler>();

  constructor(redisUrl?: string, instanceId?: string) {
    this.instanceId = instanceId?.trim() || `api-${crypto.randomUUID().slice(0, 8)}`;
    const url = redisUrl?.trim();
    if (!url) {
      logger.info("redis pub/sub disabled (REDIS_URL not set)", { instanceId: this.instanceId });
      return;
    }

    this.enabled = true;
    const opts = {
      lazyConnect: true,
      maxRetriesPerRequest: 2,
      retryStrategy: (times: number) => Math.min(times * 250, 3000),
    };

    this.pub = new Redis(url, opts);
    this.sub = new Redis(url, opts);

    this.pub.on("error", (err) => {
      logger.error("redis pub error", { instanceId: this.instanceId, error: err.message });
    });
    this.sub.on("error", (err) => {
      logger.error("redis sub error", { instanceId: this.instanceId, error: err.message });
    });

    this.sub.on("ready", () => {
      logger.info("redis sub ready", { instanceId: this.instanceId });
      // Resubscribe to active match channels after reconnect
      if (this.subscribedMatches.size > 0 && this.sub) {
        const channels = [...this.subscribedMatches].map(getMatchChannel);
        void this.sub.subscribe(...channels).catch((err: unknown) => {
          logger.error("redis resubscribe failed", {
            instanceId: this.instanceId,
            error: err instanceof Error ? err.message : "unknown",
          });
        });
      }
    });

    this.sub.on("message", (channel, raw) => {
      if (!channel.startsWith(CHANNEL_PREFIX) || !channel.endsWith(CHANNEL_SUFFIX)) {
        return;
      }
      try {
        const envelope = JSON.parse(raw) as RedisMatchEnvelope;
        if (!envelope || envelope.originId === this.instanceId) {
          return; // Skip own published event (already broadcast locally)
        }
        for (const handler of this.handlers) {
          handler(envelope.matchId, envelope.event);
        }
      } catch (err: unknown) {
        logger.error("redis message parse error", {
          channel,
          error: err instanceof Error ? err.message : "unknown",
        });
      }
    });

    void this.connect();
  }

  private async connect(): Promise<void> {
    if (!this.pub || !this.sub) return;
    try {
      await Promise.all([this.pub.connect(), this.sub.connect()]);
      logger.info("redis pub/sub connected", { instanceId: this.instanceId });
    } catch (err: unknown) {
      logger.error("redis initial connect failed (continuing with local delivery)", {
        instanceId: this.instanceId,
        error: err instanceof Error ? err.message : "unknown",
      });
    }
  }

  onMatchEvent(handler: MatchEventHandler): () => void {
    this.handlers.add(handler);
    return () => {
      this.handlers.delete(handler);
    };
  }

  async subscribeMatch(matchId: string): Promise<void> {
    if (!this.enabled || !this.sub || this.subscribedMatches.has(matchId)) {
      return;
    }
    this.subscribedMatches.add(matchId);
    try {
      await this.sub.subscribe(getMatchChannel(matchId));
    } catch (err: unknown) {
      logger.error("redis subscribe failed", {
        matchId,
        error: err instanceof Error ? err.message : "unknown",
      });
    }
  }

  async unsubscribeMatch(matchId: string): Promise<void> {
    if (!this.enabled || !this.sub || !this.subscribedMatches.has(matchId)) {
      return;
    }
    this.subscribedMatches.delete(matchId);
    try {
      await this.sub.unsubscribe(getMatchChannel(matchId));
    } catch (err: unknown) {
      logger.error("redis unsubscribe failed", {
        matchId,
        error: err instanceof Error ? err.message : "unknown",
      });
    }
  }

  async publishBall(matchId: string, event: BallEvent): Promise<void> {
    if (!this.enabled || !this.pub) {
      return;
    }
    const envelope: RedisMatchEnvelope = {
      originId: this.instanceId,
      matchId,
      event,
    };
    try {
      await this.pub.publish(getMatchChannel(matchId), JSON.stringify(envelope));
    } catch (err: unknown) {
      // Persisted ball is already in PostgreSQL; log and keep local WS alive
      logger.error("redis publish failed", {
        matchId,
        seq: event.seq,
        error: err instanceof Error ? err.message : "unknown",
      });
    }
  }

  async close(): Promise<void> {
    this.subscribedMatches.clear();
    this.handlers.clear();
    await Promise.allSettled([
      this.sub ? this.sub.quit() : Promise.resolve(),
      this.pub ? this.pub.quit() : Promise.resolve(),
    ]);
    this.sub = null;
    this.pub = null;
  }
}