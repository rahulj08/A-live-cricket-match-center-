export interface CachedScorecardSnapshot<T = unknown> {
  matchId: string;
  lastSeq: number;
  savedAt: string;
  data: T;
}

const PREFIX = "krikbuzz:scorecard:";

export function saveScorecardSnapshot<T>(matchId: string, lastSeq: number, data: T): void {
  if (typeof window === "undefined") return;
  try {
    const payload: CachedScorecardSnapshot<T> = {
      matchId,
      lastSeq,
      savedAt: new Date().toISOString(),
      data,
    };
    window.localStorage.setItem(`${PREFIX}${matchId}`, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

export function loadScorecardSnapshot<T>(matchId: string): CachedScorecardSnapshot<T> | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${PREFIX}${matchId}`);
    if (!raw) return null;
    return JSON.parse(raw) as CachedScorecardSnapshot<T>;
  } catch {
    return null;
  }
}

export function buildMatchWsUrl(baseWsUrl: string, matchId: string, lastSeq: number, token?: string): string {
  const safeSeq = Number.isFinite(lastSeq) && lastSeq >= 0 ? Math.floor(lastSeq) : 0;
  const url = new URL(baseWsUrl);
  url.searchParams.set("matchId", matchId);
  url.searchParams.set("since", String(safeSeq));
  if (token) {
    url.searchParams.set("token", token);
  }
  return url.toString();
}