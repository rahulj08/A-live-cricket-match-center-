import type { ExtraType } from "@prisma/client";
import type { BallEvent } from "@krikbuzz/contracts";
import { getEnv } from "../env";
import { logger } from "../lib/logger";
import { prisma } from "../lib/prisma";
import { predictionsService } from "./predictions";

const DEMO_MATCH_ID = "demo";
const DEMO_LOCK_KEY = 918273645;
const MAX_LEGAL_BALLS = 120; // 20 overs T20
const MAX_WICKETS = 10;

const BATTERS = [
  "R. Sharma",
  "Y. Jaiswal",
  "V. Kohli",
  "S. Gill",
  "S. Yadav",
  "H. Pandya",
  "R. Jadeja",
  "A. Patel",
  "K. Yadav",
  "J. Bumrah",
  "M. Siraj",
] as const;

const BOWLERS = ["M. Starc", "P. Cummins", "A. Zampa", "G. Maxwell", "J. Hazlewood"] as const;

type BallListener = (matchId: string, event: BallEvent) => void;

interface DeliveryTemplate {
  weight: number;
  extraType: ExtraType;
  runsBat: number;
  extras: number;
  wicket: boolean;
  dismissal: string | null;
  commentary: string;
}

const DELIVERY_POOL: readonly DeliveryTemplate[] = [
  { weight: 28, extraType: "NONE", runsBat: 0, extras: 0, wicket: false, dismissal: null, commentary: "Dot ball outside off, good length." },
  { weight: 30, extraType: "NONE", runsBat: 1, extras: 0, wicket: false, dismissal: null, commentary: "Tucked into mid-wicket for a crisp single." },
  { weight: 12, extraType: "NONE", runsBat: 2, extras: 0, wicket: false, dismissal: null, commentary: "Driven through covers for a quick brace." },
  { weight: 2, extraType: "NONE", runsBat: 3, extras: 0, wicket: false, dismissal: null, commentary: "Placed in the deep gap, hard running for three!" },
  { weight: 11, extraType: "NONE", runsBat: 4, extras: 0, wicket: false, dismissal: null, commentary: "Cracking boundary through point!" },
  { weight: 6, extraType: "NONE", runsBat: 6, extras: 0, wicket: false, dismissal: null, commentary: "Launched straight down the ground for six!" },
  { weight: 3, extraType: "WIDE", runsBat: 0, extras: 1, wicket: false, dismissal: null, commentary: "Wide down the leg side." },
  { weight: 1, extraType: "NOBALL", runsBat: 1, extras: 1, wicket: false, dismissal: null, commentary: "No-ball for overstepping, batter steals one." },
  { weight: 1, extraType: "BYE", runsBat: 0, extras: 1, wicket: false, dismissal: null, commentary: "Keeper misses it, sneaky bye taken." },
  { weight: 2, extraType: "LEGBYE", runsBat: 0, extras: 1, wicket: false, dismissal: null, commentary: "Off the pads for a leg-bye." },
  { weight: 3, extraType: "NONE", runsBat: 0, extras: 0, wicket: true, dismissal: "caught", commentary: "Thick edge and taken sharply!" },
  { weight: 1, extraType: "NONE", runsBat: 0, extras: 0, wicket: true, dismissal: "bowled", commentary: "Timbers! Knocked over middle stump!" },
];

const TOTAL_WEIGHT = DELIVERY_POOL.reduce((sum, item) => sum + item.weight, 0);

function pickWeightedDelivery(): DeliveryTemplate {
  let r = Math.random() * TOTAL_WEIGHT;
  for (const item of DELIVERY_POOL) {
    r -= item.weight;
    if (r <= 0) return item;
  }
  return DELIVERY_POOL[0]!;
}

class MatchSimulatorService {
  private timers = new Map<string, NodeJS.Timeout>();
  private inFlight = new Set<string>();
  private listeners = new Set<BallListener>();

  onBall(listener: BallListener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private emitBall(matchId: string, event: BallEvent): void {
    for (const listener of this.listeners) {
      listener(matchId, event);
    }
  }

  async startDemoLoop(): Promise<void> {
    const env = getEnv();
    const intervalMs = Math.min(env.SIMULATION_INTERVAL_MS, 3000);

    try {
      const locked = await prisma.$queryRaw<Array<{ pg_try_advisory_lock: boolean }>>`
        SELECT pg_try_advisory_lock(${DEMO_LOCK_KEY})
      `;
      if (!locked[0]?.pg_try_advisory_lock) {
        logger.info("demo simulator lock held by another instance");
        return;
      }
    } catch (error: unknown) {
      logger.info("advisory lock unavailable, starting single local loop", {
        error: error instanceof Error ? error.message : "unknown",
      });
    }

    this.startLoop(DEMO_MATCH_ID, intervalMs);
  }

  startLoop(matchId: string, intervalMs = 3000): void {
    if (this.timers.has(matchId)) {
      return;
    }
    const safeInterval = Math.max(250, Math.min(intervalMs, 3000));
    const timer = setInterval(() => {
      void this.generateNextBall(matchId).catch((error: unknown) => {
        logger.error("simulator tick failed", {
          matchId,
          error: error instanceof Error ? error.message : "unknown",
        });
      });
    }, safeInterval);
    timer.unref();
    this.timers.set(matchId, timer);
  }

  stopAll(): void {
    for (const timer of this.timers.values()) {
      clearInterval(timer);
    }
    this.timers.clear();
    void prisma.$executeRaw`SELECT pg_advisory_unlock(${DEMO_LOCK_KEY})`.catch(() => undefined);
  }

  async generateNextBall(matchId: string): Promise<BallEvent> {
    if (this.inFlight.has(matchId)) {
      const latest = await prisma.ball.findFirst({
        where: { matchId },
        orderBy: { seq: "desc" },
      });
      if (latest) {
        return this.toBallEvent(latest);
      }
    }

    this.inFlight.add(matchId);
    try {
      const template = pickWeightedDelivery();

      const created = await prisma.$transaction(async (tx) => {
        const match = await tx.match.findUnique({ where: { id: matchId } });
        if (!match) {
          throw new Error(`Match not found: ${matchId}`);
        }

        let legalBallsSoFar = await tx.ball.count({
          where: { matchId, legal: true },
        });
        let wicketsSoFar = await tx.ball.count({
          where: { matchId, wicket: true },
        });

        // Auto-reset match after 20 overs or all out (10 wickets)
        if (legalBallsSoFar >= MAX_LEGAL_BALLS || wicketsSoFar >= MAX_WICKETS) {
          await tx.ball.deleteMany({ where: { matchId } });
          await tx.matchCounter.upsert({
            where: { matchId },
            update: { nextSeq: 1 },
            create: { matchId, nextSeq: 1 },
          });
          legalBallsSoFar = 0;
          wicketsSoFar = 0;
          logger.info("demo match reached end of innings, auto-resetting", { matchId });
        }

        const counter = await tx.matchCounter.upsert({
          where: { matchId },
          update: {},
          create: { matchId, nextSeq: 1 },
        });

        const seq = counter.nextSeq;
        await tx.matchCounter.update({
          where: { matchId },
          data: { nextSeq: seq + 1 },
        });

        const legal = template.extraType !== "WIDE" && template.extraType !== "NOBALL";
        const overNumber = Math.floor(legalBallsSoFar / 6) + 1;
        const ballInOver = legal ? (legalBallsSoFar % 6) + 1 : null;

        const strikerIndex = Math.min(wicketsSoFar, BATTERS.length - 1);
        const nonStrikerIndex = Math.min(wicketsSoFar + 1, BATTERS.length - 1);
        const striker = BATTERS[strikerIndex] ?? BATTERS[0];
        const nonStriker = BATTERS[nonStrikerIndex] ?? BATTERS[1] ?? BATTERS[0];
        const bowler = BOWLERS[Math.floor(legalBallsSoFar / 6) % BOWLERS.length] ?? BOWLERS[0];

        return tx.ball.create({
          data: {
            matchId,
            seq,
            innings: 1,
            overNumber,
            ballInOver,
            legal,
            extraType: template.extraType,
            runsBat: template.runsBat,
            extras: template.extras,
            totalRuns: template.runsBat + template.extras,
            wicket: template.wicket,
            dismissal: template.dismissal,
            striker,
            nonStriker,
            bowler,
            commentary: template.commentary,
          },
        });
      });

      const event = this.toBallEvent(created);
      this.emitBall(matchId, event);

      if (created.legal && created.ballInOver === 6) {
        void predictionsService
          .scoreCompletedOver(matchId, created.innings, created.overNumber)
          .catch((error: unknown) => {
            logger.error("failed to score completed over", {
              matchId,
              innings: created.innings,
              overNumber: created.overNumber,
              error: error instanceof Error ? error.message : "unknown",
            });
          });
      }

      return event;
    } finally {
      this.inFlight.delete(matchId);
    }
  }

  private toBallEvent(row: {
    seq: number;
    innings: number;
    overNumber: number;
    ballInOver: number | null;
    legal: boolean;
    extraType: ExtraType;
    runsBat: number;
    extras: number;
    totalRuns: number;
    wicket: boolean;
    dismissal: string | null;
    striker: string;
    nonStriker: string;
    bowler: string;
    commentary: string | null;
    createdAt: Date;
  }): BallEvent {
    return {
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
  }
}

export const matchSimulator = new MatchSimulatorService();