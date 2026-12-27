import { Router } from "express";
import { z } from "zod";
import {
  ballsResponseSchema,
  matchListResponseSchema,
  simulateResponseSchema,
} from "@krikbuzz/contracts";
import { prisma } from "../lib/prisma";
import { requireAdmin } from "../middleware/auth";
import { matchSimulator } from "../services/simulator";

export const matchesRouter = Router();

const sinceQuerySchema = z.object({
  since: z.coerce.number().int().min(0).default(0),
});

matchesRouter.get("/", async (_req, res, next) => {
  try {
    const matches = await prisma.match.findMany({
      orderBy: { createdAt: "asc" },
      select: {
        id: true,
        teamA: true,
        teamB: true,
        venue: true,
        format: true,
        status: true,
      },
    });
    res.json(matchListResponseSchema.parse({ matches }));
  } catch (error) {
    next(error);
  }
});

matchesRouter.get("/:id/balls", async (req, res, next) => {
  try {
    const parsedQuery = sinceQuerySchema.safeParse({
      since: req.query.since ?? 0,
    });
    if (!parsedQuery.success) {
      res.status(400).json({ error: "Invalid since query parameter" });
      return;
    }

    const match = await prisma.match.findUnique({
      where: { id: req.params.id },
      select: { id: true },
    });
    if (!match) {
      res.status(404).json({ error: "Match not found" });
      return;
    }

    const rows = await prisma.ball.findMany({
      where: {
        matchId: req.params.id,
        seq: { gt: parsedQuery.data.since },
      },
      orderBy: { seq: "asc" },
    });

    const balls = rows.map((row) => ({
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
    }));

    res.json(ballsResponseSchema.parse({ balls }));
  } catch (error) {
    next(error);
  }
});

matchesRouter.post("/:id/simulate", requireAdmin, async (req, res, next) => {
  try {
    const match = await prisma.match.findUnique({
      where: { id: req.params.id },
      select: { id: true },
    });
    if (!match) {
      res.status(404).json({ error: "Match not found" });
      return;
    }

    matchSimulator.startLoop(match.id, 3000);
    await matchSimulator.generateNextBall(match.id);

    res.status(202).json(
      simulateResponseSchema.parse({
        status: "running",
        matchId: match.id,
      })
    );
  } catch (error) {
    next(error);
  }
});