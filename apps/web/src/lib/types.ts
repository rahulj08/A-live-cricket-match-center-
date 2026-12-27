export interface User {
  id: string;
  name: string;
  email: string;
  role?: "USER" | "ADMIN";
}

export interface MatchSummary {
  id: string;
  title?: string;
  teamA?: string;
  teamB?: string;
  status?: string;
  runs?: number;
  wickets?: number;
  overs?: string;
  runRate?: number;
}

export interface BallEvent {
  id: string;
  matchId: string;
  seq: number;
  innings: number;
  overNumber: number;
  ballInOver: number | null;
  legal: boolean;
  runsBat: number;
  extras: number;
  totalRuns: number;
  wicket: boolean;
  dismissal?: string | null;
  commentary?: string | null;
  createdAt?: string;
}

export interface CommentaryEvent {
  type: "commentary";
  matchId: string;
  ballId: string;
  innings: number;
  overNumber: number;
  ballNumber: number;
  commentary: string;
  source: "gemini" | "fallback";
}

export interface LeaderboardEntry {
  userId: string;
  userName: string;
  points: number;
  correctPredictions?: number;
}

export interface ChatMessage {
  id: string;
  matchId: string;
  userId: string;
  userName: string;
  text: string;
  createdAt: string;
}

export interface PredictionRecord {
  id: string;
  matchId: string;
  overNumber: number;
  pick: string;
  status?: string;
  pointsAwarded?: number;
}

export type WsStatus = "connecting" | "live" | "reconnecting" | "offline";