import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../src/lib/prisma";
import { answerMatchQuestion } from "../src/services/askMatch";
import { ballCommentaryService } from "../src/services/ballCommentary";

vi.mock("../src/lib/prisma", () => ({
  prisma: {
    match: { findUnique: vi.fn() },
    ball: { findMany: vi.fn(), update: vi.fn() },
  },
}));

describe("Phase 7 AI features", () => {
  const originalKey = process.env.GEMINI_API_KEY;

  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GEMINI_API_KEY = "test-key";
  });

  afterEach(() => {
    process.env.GEMINI_API_KEY = originalKey;
    vi.unstubAllGlobals();
  });

  it("answers top scorer unavailability, total runs, wickets, and unknown player from DB facts", async () => {
    vi.mocked(prisma.match.findUnique).mockResolvedValue({ id: "demo" } as never);
    vi.mocked(prisma.ball.findMany).mockResolvedValue([
      { innings: 1, overNumber: 1, ballInOver: 1, legal: true, runsBat: 4, extras: 0, totalRuns: 4, wicket: false },
      { innings: 1, overNumber: 1, ballInOver: 2, legal: true, runsBat: 6, extras: 0, totalRuns: 6, wicket: false },
      { innings: 1, overNumber: 1, ballInOver: 3, legal: true, runsBat: 0, extras: 0, totalRuns: 0, wicket: true },
    ] as never);

    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("provider down")));

    const top = await answerMatchQuestion("demo", "Who is the top scorer?");
    const runs = await answerMatchQuestion("demo", "How many runs has India scored?");
    const wkts = await answerMatchQuestion("demo", "How many wickets have fallen?");
    const unknown = await answerMatchQuestion("demo", "How many runs did unknown player score?");

    expect(top.answer.toLowerCase()).toContain("does not include individual batter records");
    expect(runs.answer).toContain("10");
    expect(wkts.answer).toContain("1 wicket");
    expect(unknown.answer.toLowerCase()).toContain("no stored match data");
  });

  it("handles missing data and unsupported questions safely", async () => {
    vi.mocked(prisma.match.findUnique).mockResolvedValue({ id: "empty" } as never);
    vi.mocked(prisma.ball.findMany).mockResolvedValue([] as never);

    const missing = await answerMatchQuestion("empty", "What is the current run rate?");
    expect(missing.answer.toLowerCase()).toContain("insufficient");

    vi.mocked(prisma.ball.findMany).mockResolvedValue([
      { innings: 1, overNumber: 1, ballInOver: 1, legal: true, runsBat: 1, extras: 0, totalRuns: 1, wicket: false },
    ] as never);

    const offTopic = await answerMatchQuestion("empty", "What is the bitcoin price today?");
    expect(offTopic.answer.toLowerCase()).toContain("only answer questions related to this match");
  });

  it("falls back deterministically for ball commentary if Gemini fails", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, status: 503 }));
    vi.mocked(prisma.ball.update).mockResolvedValue({} as never);

    const event = await ballCommentaryService.generateAndPersist({
      id: "ball-1",
      matchId: "demo",
      innings: 1,
      overNumber: 1,
      ballNumber: 4,
      strikerName: "Hardik",
      bowlerName: "Bumrah",
      batsmanRuns: 6,
      extrasRuns: 0,
      totalRuns: 6,
      isWicket: false,
    });

    expect(event.source).toBe("fallback");
    expect(event.commentary).toContain("six");
    expect(prisma.ball.update).toHaveBeenCalledTimes(1);
  });
});