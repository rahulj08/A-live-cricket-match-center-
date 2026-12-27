import { describe, expect, it, vi, beforeEach } from "vitest";
import {
  buildLeaderboard,
  runsToBucket,
  scorePredictionBucket,
} from "../src/lib/predictions";
import { prisma } from "../src/lib/prisma";
import { predictionsService } from "../src/services/predictions";

vi.mock("../src/lib/prisma", () => ({
  prisma: {
    prediction: {
      findMany: vi.fn(),
    },
    $transaction: vi.fn(),
  },
}));

describe("predictions scoring & bucket mapping", () => {
  it("maps runs to expected prediction buckets", () => {
    expect(runsToBucket(0)).toBe("0-5");
    expect(runsToBucket(5)).toBe("0-5");
    expect(runsToBucket(6)).toBe("6-10");
    expect(runsToBucket(10)).toBe("6-10");
    expect(runsToBucket(11)).toBe("11+");
    expect(runsToBucket(24)).toBe("11+");
  });

  it("scores exact (10), adjacent (3), and non-adjacent (0) buckets", () => {
    expect(scorePredictionBucket("0-5", 4)).toEqual({ points: 10, isExact: true });
    expect(scorePredictionBucket("6-10", 10)).toEqual({ points: 10, isExact: true });
    expect(scorePredictionBucket("11+", 15)).toEqual({ points: 10, isExact: true });

    expect(scorePredictionBucket("0-5", 8)).toEqual({ points: 3, isExact: false });
    expect(scorePredictionBucket("6-10", 14)).toEqual({ points: 3, isExact: false });

    expect(scorePredictionBucket("0-5", 18)).toEqual({ points: 0, isExact: false });
    expect(scorePredictionBucket("11+", 2)).toEqual({ points: 0, isExact: false });
  });
});

describe("buildLeaderboard tie-breaking", () => {
  it("ranks by points, then exact predictions, then earliest createdAt, and counts all predictions", () => {
    const t1 = new Date("2026-12-26T04:00:00.000Z");
    const t2 = new Date("2026-12-26T04:05:00.000Z");
    const t3 = new Date("2026-12-26T04:10:00.000Z");

    const board = buildLeaderboard([
      // User B: 10 pts, 1 exact, later time
      { userId: "u-b", userName: "User B", points: 10, isExact: true, scoredAt: t2, createdAt: t2 },
      // User A: 10 pts, 1 exact, earlier time -> should beat User B
      { userId: "u-a", userName: "User A", points: 10, isExact: true, scoredAt: t1, createdAt: t1 },
      // User C: 10 pts, 0 exact (3+3+3+1? no, 10 from two 3s + open pred) -> lower exact count
      { userId: "u-c", userName: "User C", points: 10, isExact: false, scoredAt: t1, createdAt: t1 },
      // User D: only unscored/open prediction -> 0 pts, totalPredictions: 1
      { userId: "u-d", userName: "User D", points: 0, isExact: false, scoredAt: null, createdAt: t3 },
    ]);

    expect(board.map((e) => e.userId)).toEqual(["u-a", "u-b", "u-c", "u-d"]);
    expect(board[0]).toMatchObject({ rank: 1, totalPoints: 10, correctPredictions: 1, totalPredictions: 1 });
    expect(board[1]).toMatchObject({ rank: 2, totalPoints: 10, correctPredictions: 1, totalPredictions: 1 });
    expect(board[2]).toMatchObject({ rank: 3, totalPoints: 10, correctPredictions: 0, totalPredictions: 1 });
    expect(board[3]).toMatchObject({ rank: 4, totalPoints: 0, correctPredictions: 0, totalPredictions: 1 });
  });
});

describe("predictionsService.scoreCompletedOver idempotency", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("scores pending predictions once and skips double-scoring on retry", async () => {
    const updateMany = vi.fn().mockResolvedValue({ count: 1 });

    const txMock = {
      ball: {
        count: vi.fn().mockResolvedValue(6),
        findMany: vi.fn().mockResolvedValue([
          { totalRuns: 2 },
          { totalRuns: 1 },
          { totalRuns: 2 },
          { totalRuns: 1 },
          { totalRuns: 0 },
          { totalRuns: 2 },
        ]),
      },
      prediction: {
        findMany: vi
          .fn()
          .mockResolvedValueOnce([{ id: "pred-1", bucket: "RUNS_0_5" }])
          .mockResolvedValueOnce([]),
        updateMany,
      },
    };

    vi.mocked(prisma.$transaction).mockImplementation(async (cb: any) => cb(txMock));
    vi.mocked(prisma.prediction.findMany).mockResolvedValue([
      {
        userId: "u-1",
        bucket: "RUNS_0_5",
        actualBucket: "RUNS_0_5",
        status: "SCORED",
        points: 10,
        scoredAt: new Date("2026-12-26T04:30:00.000Z"),
        createdAt: new Date("2026-12-26T04:10:00.000Z"),
        user: { name: "Admin" },
      },
    ] as any);

    const firstRun = await predictionsService.scoreCompletedOver("demo", 1, 1);
    const secondRun = await predictionsService.scoreCompletedOver("demo", 1, 1);

    expect(firstRun).not.toBeNull();
    expect(firstRun?.[0]).toMatchObject({
      userId: "u-1",
      totalPoints: 10,
      correctPredictions: 1,
      totalPredictions: 1,
    });
    expect(updateMany).toHaveBeenCalledTimes(1);
    expect(secondRun).toBeNull();
  });
});