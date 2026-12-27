import type { ExtraType } from "@prisma/client";

export interface BallInput {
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
}

export interface BatterStats {
  name: string;
  runs: number;
  ballsFaced: number;
  fours: number;
  sixes: number;
  dismissals: number;
}

export interface BowlerStats {
  name: string;
  legalBalls: number;
  overs: string;
  runsConceded: number;
  wickets: number;
  wides: number;
  noBalls: number;
}

export interface ScoreboardSummary {
  currentInnings: number;
  totalRuns: number;
  batterRuns: number;
  extras: number;
  wickets: number;
  legalBalls: number;
  overs: string;
  runRate: number;
  batters: Record<string, BatterStats>;
  bowlers: Record<string, BowlerStats>;
}

export function formatOversFromLegalBalls(legalBalls: number): string {
  const completedOvers = Math.floor(legalBalls / 6);
  const ballsInCurrentOver = legalBalls % 6;
  return `${completedOvers}.${ballsInCurrentOver}`;
}

export function isBowlerCreditDismissal(wicket: boolean, dismissal: string | null): boolean {
  if (!wicket || !dismissal) {
    return false;
  }
  const normalized = dismissal.trim().toLowerCase();
  return (
    !normalized.includes("run out") &&
    !normalized.includes("retired") &&
    !normalized.includes("timed out") &&
    !normalized.includes("obstructing")
  );
}

export function computeScoreboard(balls: readonly BallInput[]): ScoreboardSummary {
  let currentInnings = 1;
  let totalRuns = 0;
  let batterRuns = 0;
  let extras = 0;
  let wickets = 0;
  let legalBalls = 0;

  const batters: Record<string, BatterStats> = {};
  const bowlers: Record<string, BowlerStats> = {};

  const ensureBatter = (name: string): BatterStats => {
    if (!batters[name]) {
      batters[name] = { name, runs: 0, ballsFaced: 0, fours: 0, sixes: 0, dismissals: 0 };
    }
    return batters[name];
  };

  const ensureBowler = (name: string): BowlerStats => {
    if (!bowlers[name]) {
      bowlers[name] = {
        name,
        legalBalls: 0,
        overs: "0.0",
        runsConceded: 0,
        wickets: 0,
        wides: 0,
        noBalls: 0,
      };
    }
    return bowlers[name];
  };

  for (const ball of balls) {
    currentInnings = ball.innings;
    totalRuns += ball.totalRuns;
    batterRuns += ball.runsBat;
    extras += ball.extras;
    if (ball.wicket) {
      wickets += 1;
    }
    if (ball.legal) {
      legalBalls += 1;
    }

    const strikerStats = ensureBatter(ball.striker);
    strikerStats.runs += ball.runsBat;
    if (ball.extraType !== "WIDE") {
      strikerStats.ballsFaced += 1;
    }
    if (ball.runsBat === 4) {
      strikerStats.fours += 1;
    }
    if (ball.runsBat === 6) {
      strikerStats.sixes += 1;
    }
    if (ball.wicket) {
      strikerStats.dismissals += 1;
    }

    const bowlerStats = ensureBowler(ball.bowler);
    if (ball.legal) {
      bowlerStats.legalBalls += 1;
    }
    if (ball.extraType === "WIDE") {
      bowlerStats.wides += 1;
    }
    if (ball.extraType === "NOBALL") {
      bowlerStats.noBalls += 1;
    }
    if (ball.extraType !== "BYE" && ball.extraType !== "LEGBYE") {
      bowlerStats.runsConceded += ball.totalRuns;
    }
    if (isBowlerCreditDismissal(ball.wicket, ball.dismissal)) {
      bowlerStats.wickets += 1;
    }
    bowlerStats.overs = formatOversFromLegalBalls(bowlerStats.legalBalls);
  }

  const oversCompletedFloat = legalBalls / 6;
  const runRate =
    oversCompletedFloat > 0 ? Number((totalRuns / oversCompletedFloat).toFixed(2)) : 0;

  return {
    currentInnings,
    totalRuns,
    batterRuns,
    extras,
    wickets,
    legalBalls,
    overs: formatOversFromLegalBalls(legalBalls),
    runRate,
    batters,
    bowlers,
  };
}