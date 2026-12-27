import { prisma } from "../lib/prisma";

export type AskIntent =
  | "top_scorer"
  | "total_runs"
  | "wickets"
  | "run_rate"
  | "fours"
  | "top_bowler"
  | "last_over_runs"
  | "player_runs"
  | "unsupported_topic"
  | "insufficient_data";

export interface MatchStatsFactPack {
  matchId: string;
  intent: AskIntent;
  hasData: boolean;
  totalRuns: number;
  wickets: number;
  legalBalls: number;
  oversDisplay: string;
  runRate: number | null;
  fours: number;
  sixes: number;
  topScorer: { name: string; runs: number } | null;
  topBowler: { name: string; wickets: number; runsConceded: number } | null;
  lastOver: { innings: number; overNumber: number; runs: number } | null;
  queriedPlayer?: { name: string; found: boolean; runs: number | null };
  deterministicAnswer: string;
}

export function classifyAskIntent(question: string): { intent: AskIntent; playerQuery?: string } {
  const q = question.toLowerCase().trim();

  if (/\b(weather|bitcoin|crypto|stock|president|movie|recipe|who won the world cup in 1983|capital of)\b/.test(q)) {
    return { intent: "unsupported_topic" };
  }
  if (/\b(top scorer|most runs|highest scorer|leading run)\b/.test(q)) {
    return { intent: "top_scorer" };
  }
  if (/\b(most wickets|top bowler|highest wicket|most wicket)\b/.test(q)) {
    return { intent: "top_bowler" };
  }
  if (/\b(last over|previous over)\b/.test(q)) {
    return { intent: "last_over_runs" };
  }
  if (/\b(run rate|crr|economy rate)\b/.test(q)) {
    return { intent: "run_rate" };
  }
  if (/\b(fours?|boundaries|4s)\b/.test(q)) {
    return { intent: "fours" };
  }
  if (/\b(wickets?|out|dismissals?)\b/.test(q)) {
    return { intent: "wickets" };
  }
  if (/\b(total runs|how many runs|score|scored)\b/.test(q)) {
    const match = q.match(/(?:runs (?:by|for|of)|did)\s+([a-z][a-z\s.'-]{1,35}?)(?:\s+score|\s*\?|$)/i);
    const candidate = match?.[1]?.trim();
    if (candidate && !/^(india|pakistan|australia|england|team|match|this|the|both)$/i.test(candidate)) {
      return { intent: "player_runs", playerQuery: candidate };
    }
    return { intent: "total_runs" };
  }

  return { intent: "insufficient_data" };
}

export async function buildMatchStatsFactPack(
  matchId: string,
  question: string
): Promise<MatchStatsFactPack> {
  const match = await prisma.match.findUnique({
    where: { id: matchId },
    select: { id: true },
  });

  const balls = match
    ? await prisma.ball.findMany({
        where: { matchId },
        orderBy: [{ seq: "asc" }, { createdAt: "asc" }],
        select: {
          innings: true,
          overNumber: true,
          ballInOver: true,
          legal: true,
          runsBat: true,
          extras: true,
          totalRuns: true,
          wicket: true,
        },
      })
    : [];

  const { intent, playerQuery } = classifyAskIntent(question);

  if (!match || balls.length === 0) {
    const deterministicAnswer =
      intent === "unsupported_topic"
        ? "I can only answer questions grounded in this match's stored data."
        : "Available match data is insufficient to answer this question.";
    return {
      matchId,
      intent: intent === "unsupported_topic" ? "unsupported_topic" : "insufficient_data",
      hasData: false,
      totalRuns: 0,
      wickets: 0,
      legalBalls: 0,
      oversDisplay: "0.0",
      runRate: null,
      fours: 0,
      sixes: 0,
      topScorer: null,
      topBowler: null,
      lastOver: null,
      deterministicAnswer,
    };
  }

  let totalRuns = 0;
  let wickets = 0;
  let legalBalls = 0;
  let fours = 0;
  let sixes = 0;
  const overMap = new Map<string, { innings: number; overNumber: number; runs: number }>();

  for (const b of balls) {
    totalRuns += b.totalRuns;
    if (b.wicket) wickets += 1;
    if (b.legal) legalBalls += 1;
    if (b.runsBat === 4) fours += 1;
    if (b.runsBat === 6) sixes += 1;

    const key = `${b.innings}:${b.overNumber}`;
    const prevOver = overMap.get(key) ?? { innings: b.innings, overNumber: b.overNumber, runs: 0 };
    prevOver.runs += b.totalRuns;
    overMap.set(key, prevOver);
  }

  const oversCompleted = legalBalls / 6;
  const oversDisplay = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  const runRate = legalBalls > 0 ? Number((totalRuns / oversCompleted).toFixed(2)) : null;
  const oversList = [...overMap.values()];
  const lastOver = oversList.length > 0 ? oversList[oversList.length - 1] ?? null : null;

  let deterministicAnswer = "Available match data is insufficient to answer this question.";
  switch (intent) {
    case "unsupported_topic":
      deterministicAnswer = "I can only answer questions related to this match's stored data.";
      break;
    case "top_scorer":
      deterministicAnswer =
        "Available match data does not include individual batter records to determine the top scorer.";
      break;
    case "total_runs":
      deterministicAnswer = `Total runs scored so far: ${totalRuns} in ${oversDisplay} overs.`;
      break;
    case "wickets":
      deterministicAnswer = `${wickets} wicket${wickets === 1 ? "" : "s"} have fallen so far.`;
      break;
    case "run_rate":
      deterministicAnswer =
        runRate !== null
          ? `Current run rate is ${runRate} (${totalRuns} runs in ${oversDisplay} overs).`
          : "Available match data is insufficient to calculate the run rate.";
      break;
    case "fours":
      deterministicAnswer = `${fours} four${fours === 1 ? "" : "s"} have been hit so far.`;
      break;
    case "top_bowler":
      deterministicAnswer =
        "Available match data does not include bowler records to determine the top wicket-taker.";
      break;
    case "last_over_runs":
      deterministicAnswer = lastOver
        ? `${lastOver.runs} runs were scored in over ${lastOver.overNumber} (innings ${lastOver.innings}).`
        : "Available match data is insufficient to determine the last over runs.";
      break;
    case "player_runs":
      deterministicAnswer = `No stored match data found for player "${playerQuery}".`;
      break;
    default:
      deterministicAnswer = "Available match data is insufficient to answer this question.";
  }

  return {
    matchId,
    intent,
    hasData: true,
    totalRuns,
    wickets,
    legalBalls,
    oversDisplay,
    runRate,
    fours,
    sixes,
    topScorer: null,
    topBowler: null,
    lastOver,
    queriedPlayer: playerQuery ? { name: playerQuery, found: false, runs: null } : undefined,
    deterministicAnswer,
  };
}