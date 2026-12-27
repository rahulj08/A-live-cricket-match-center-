"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "next/navigation";
import { apiFetch } from "@/lib/api";
import { useMatchSocket } from "@/hooks/useMatchSocket";
import { ScoreHeader } from "@/components/match/ScoreHeader";
import { BallTimeline } from "@/components/match/BallTimeline";
import { PredictionsPanel } from "@/components/match/PredictionsPanel";
import { LiveChat } from "@/components/match/LiveChat";
import { AskMatchPanel } from "@/components/match/AskMatchPanel";
import { WinProbabilityBar } from "@/components/match/WinProbabilityBar";
import {
  FloatingReactionsLayer,
  ReactionBar,
  useFloatingReactions,
  type ReactionEmoji,
} from "@/components/match/ReactionOverlay";
import { OverChartAndSummary, type OverRunPoint } from "@/components/match/OverChartAndSummary";
import type { BallEvent, ChatMessage, CommentaryEvent, LeaderboardEntry } from "@/lib/types";

type RightTab = "ai" | "chat" | "predict";

const STORAGE_PREFIX = "kb:scorecard:v1:";

interface CachedScorecard {
  savedAt: string;
  balls: BallEvent[];
  leaderboard: LeaderboardEntry[];
  messages: ChatMessage[];
}

function readCachedScorecard(matchId: string): CachedScorecard | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(`${STORAGE_PREFIX}${matchId}`);
    if (!raw) return null;
    return JSON.parse(raw) as CachedScorecard;
  } catch {
    return null;
  }
}

function writeCachedScorecard(matchId: string, payload: CachedScorecard): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(`${STORAGE_PREFIX}${matchId}`, JSON.stringify(payload));
  } catch {
    // Ignore quota/storage restrictions
  }
}

function MatchCentreContent() {
  const params = useParams<{ id: string }>();
  const matchId = params?.id || "demo";

  const [balls, setBalls] = useState<BallEvent[]>([]);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<RightTab>("ai");
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const [cachedAt, setCachedAt] = useState<string | null>(null);

  const toastTimerRef = useRef<number | null>(null);
  const { items: floatingReactions, pushReaction } = useFloatingReactions();

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => {
      setToast((cur) => (cur === msg ? null : cur));
    }, 3500);
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const syncOnline = () => setIsOffline(!navigator.onLine);
    syncOnline();
    window.addEventListener("online", syncOnline);
    window.addEventListener("offline", syncOnline);
    return () => {
      window.removeEventListener("online", syncOnline);
      window.removeEventListener("offline", syncOnline);
    };
  }, []);

  const loadInitial = useCallback(async () => {
    setLoading(true);
    setError(null);

    const cached = readCachedScorecard(matchId);
    if (cached) {
      setBalls(cached.balls);
      setLeaderboard(cached.leaderboard);
      setMessages(cached.messages);
      setCachedAt(cached.savedAt);
    }

    try {
      const [ballsRes, lbRes, chatRes] = await Promise.allSettled([
        apiFetch<{ balls?: BallEvent[] } | BallEvent[]>(`/api/matches/${matchId}/balls`),
        apiFetch<{ leaderboard?: LeaderboardEntry[] } | LeaderboardEntry[]>(
          `/api/matches/${matchId}/leaderboard`
        ),
        apiFetch<{ messages?: ChatMessage[] } | ChatMessage[]>(`/api/matches/${matchId}/chat`),
      ]);

      let nextBalls = cached?.balls ?? [];
      let nextLb = cached?.leaderboard ?? [];
      let nextChat = cached?.messages ?? [];
      let anySuccess = false;

      if (ballsRes.status === "fulfilled") {
        nextBalls = Array.isArray(ballsRes.value) ? ballsRes.value : ballsRes.value.balls ?? [];
        setBalls(nextBalls);
        anySuccess = true;
      }
      if (lbRes.status === "fulfilled") {
        nextLb = Array.isArray(lbRes.value) ? lbRes.value : lbRes.value.leaderboard ?? [];
        setLeaderboard(nextLb);
        anySuccess = true;
      }
      if (chatRes.status === "fulfilled") {
        nextChat = Array.isArray(chatRes.value) ? chatRes.value : chatRes.value.messages ?? [];
        setMessages(nextChat);
        anySuccess = true;
      }

      if (anySuccess) {
        const savedAt = new Date().toISOString();
        setCachedAt(savedAt);
        writeCachedScorecard(matchId, {
          savedAt,
          balls: nextBalls,
          leaderboard: nextLb,
          messages: nextChat,
        });
      } else if (!cached) {
        setError("Failed to load match");
      }
    } catch (err) {
      if (!cached) {
        setError(err instanceof Error ? err.message : "Failed to load match");
      }
    } finally {
      setLoading(false);
    }
  }, [matchId]);

  useEffect(() => {
    void loadInitial();
  }, [loadInitial]);

  const onBall = useCallback((ball: BallEvent) => {
    setBalls((prev) =>
      prev.some((x) => x.id === ball.id || x.seq === ball.seq) ? prev : [...prev, ball]
    );
  }, []);

  const onCommentary = useCallback((ev: CommentaryEvent) => {
    setBalls((prev) =>
      prev.map((b) => (b.id === ev.ballId ? { ...b, commentary: ev.commentary } : b))
    );
  }, []);

  const onLeaderboard = useCallback((rows: LeaderboardEntry[]) => setLeaderboard(rows), []);
  const onChatMessage = useCallback((msg: ChatMessage) => {
    setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
  }, []);

  const maxSeq = useMemo(() => balls.reduce((m, b) => Math.max(m, b.seq), 0), [balls]);
  const { status } = useMatchSocket({
    matchId,
    initialSeq: maxSeq,
    onBall,
    onCommentary,
    onLeaderboard,
    onChatMessage,
  });

  useEffect(() => {
    if (balls.length === 0) return;
    const savedAt = new Date().toISOString();
    writeCachedScorecard(matchId, { savedAt, balls, leaderboard, messages });
    setCachedAt(savedAt);
  }, [balls, leaderboard, messages, matchId]);

  const handleReaction = useCallback(
    (emoji: ReactionEmoji) => {
      pushReaction(emoji);
      void apiFetch(`/api/matches/${matchId}/reactions`, {
        method: "POST",
        body: JSON.stringify({ emoji }),
      }).catch(() => {
        // Local reaction already rendered optimistically
      });
    },
    [matchId, pushReaction]
  );

  const stats = useMemo(() => {
    let runs = 0;
    let wickets = 0;
    let legal = 0;
    let lastOver = 1;
    let boundaries = 0;
    let sixes = 0;
    const byOver = new Map<number, { over: number; runs: number; wickets: number }>();

    for (const b of balls) {
      runs += b.totalRuns;
      if (b.wicket) wickets += 1;
      if (b.legal) legal += 1;
      if (b.totalRuns === 4) boundaries += 1;
      if (b.totalRuns >= 6) sixes += 1;
      if (b.overNumber > lastOver) lastOver = b.overNumber;

      const cur = byOver.get(b.overNumber) ?? { over: b.overNumber, runs: 0, wickets: 0 };
      cur.runs += b.totalRuns;
      if (b.wicket) cur.wickets += 1;
      byOver.set(b.overNumber, cur);
    }

    const overs = `${Math.floor(legal / 6)}.${legal % 6}`;
    const rr = legal > 0 ? (runs / (legal / 6)).toFixed(2) : "0.00";
    const overRuns: OverRunPoint[] = Array.from(byOver.values()).sort((a, b) => a.over - b.over);

    return { runs, wickets, overs, rr, currentOver: lastOver, legal, overRuns, boundaries, sixes };
  }, [balls]);

  const isLive = status === "live";
  const isStaleOffline = isOffline || status === "offline";
  const connectionLabel = isOffline
    ? "Offline · Cached Scorecard"
    : isLive
      ? "Live WSS"
      : status === "connecting"
        ? "Connecting"
        : "Offline";

  if (loading && balls.length === 0) {
    return (
      <div className="space-y-4">
        <div className="h-32 animate-pulse rounded-2xl border border-white/10 bg-zinc-900/70" />
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="h-96 animate-pulse rounded-2xl border border-white/10 bg-zinc-900/60 lg:col-span-7" />
          <div className="h-96 animate-pulse rounded-2xl border border-white/10 bg-zinc-900/60 lg:col-span-5" />
        </div>
      </div>
    );
  }

  if (error && balls.length === 0) {
    return (
      <div className="space-y-3 rounded-2xl border border-rose-500/30 bg-zinc-950/90 p-6">
        <p className="text-sm font-medium text-rose-300">{error}</p>
        <button
          type="button"
          onClick={() => void loadInitial()}
          className="rounded-lg bg-emerald-400 px-4 py-2 text-xs font-semibold text-zinc-950 transition hover:bg-emerald-300"
        >
          Retry Connection
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-5 pb-10">
      {toast && (
        <div
          role="status"
          className="fixed bottom-5 right-5 z-50 rounded-xl border border-emerald-400/30 bg-zinc-950/95 px-4 py-2.5 text-xs font-medium text-emerald-200 shadow-2xl backdrop-blur"
        >
          {toast}
        </div>
      )}

      <FloatingReactionsLayer items={floatingReactions} />

      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-zinc-950/75 px-4 py-2.5 backdrop-blur">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-2 rounded-full px-3 py-1 text-[11px] font-semibold tracking-wide ${
              isStaleOffline
                ? "border border-amber-400/30 bg-amber-500/10 text-amber-300"
                : isLive
                  ? "border border-emerald-400/30 bg-emerald-500/10 text-emerald-300"
                  : "border border-sky-400/30 bg-sky-500/10 text-sky-300"
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                isStaleOffline
                  ? "bg-amber-400"
                  : isLive
                    ? "animate-pulse bg-emerald-400"
                    : "bg-sky-400"
              }`}
            />
            {connectionLabel}
          </span>
          <span className="text-xs text-zinc-400 tabular-nums">
            Match <strong className="font-semibold text-zinc-200">{matchId}</strong> · Seq #{maxSeq}
          </span>
          {isStaleOffline && cachedAt && (
            <span className="text-[11px] text-amber-300/90">
              Snapshot from{" "}
              {new Date(cachedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}{" "}
              (not live)
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 text-[11px] text-zinc-400 tabular-nums">
          <span className="rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1">
            4s: <strong className="text-emerald-300">{stats.boundaries}</strong>
          </span>
          <span className="rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1">
            6s: <strong className="text-violet-300">{stats.sixes}</strong>
          </span>
          <span className="rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-1">
            Balls: <strong className="text-zinc-100">{stats.legal}</strong>
          </span>
        </div>
      </div>

      <div className="rounded-2xl border border-white/10 bg-gradient-to-br from-zinc-900/90 via-zinc-950/90 to-emerald-950/20 p-1 shadow-xl shadow-black/30">
        <ScoreHeader
          matchId={matchId}
          runs={stats.runs}
          wickets={stats.wickets}
          overs={stats.overs}
          runRate={stats.rr}
          currentOver={stats.currentOver}
          status={status}
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-12">
        <div className="flex items-center justify-between rounded-2xl border border-white/10 bg-zinc-950/70 px-4 py-3 lg:col-span-5">
          <span className="text-xs font-medium text-zinc-400">Crowd Reactions</span>
          <ReactionBar onSend={handleReaction} />
        </div>
        <div className="rounded-2xl border border-white/10 bg-zinc-950/70 px-4 py-3 lg:col-span-7">
          <WinProbabilityBar
            teamAName="Team A"
            teamBName="Team B"
            battingTeam="A"
            runs={stats.runs}
            wickets={stats.wickets}
            ballsBowled={stats.legal}
          />
        </div>
      </div>

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="space-y-5 lg:col-span-7">
          <div className="rounded-2xl border border-white/10 bg-zinc-950/70 p-1">
            <OverChartAndSummary
              matchTitle={`Match ${matchId}`}
              scoreText={`${stats.runs}/${stats.wickets}`}
              oversText={`${stats.overs} ov (RR ${stats.rr})`}
              overRuns={stats.overRuns}
            />
          </div>
          <div className="rounded-2xl border border-white/10 bg-zinc-950/70 p-1">
            <BallTimeline balls={balls} />
          </div>
        </div>

        <div className="space-y-5 lg:col-span-5 lg:sticky lg:top-4 lg:self-start">
          <div className="rounded-2xl border border-white/10 bg-zinc-950/80 p-3 backdrop-blur">
            <div className="mb-3 grid grid-cols-3 gap-1 rounded-xl bg-zinc-900 p-1">
              {(
                [
                  { id: "ai", label: "Ask AI" },
                  { id: "chat", label: `Chat (${messages.length})` },
                  { id: "predict", label: "Predict" },
                ] as const
              ).map((tab) => {
                const active = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setActiveTab(tab.id)}
                    className={`rounded-lg py-2 text-xs font-semibold transition ${
                      active
                        ? "bg-emerald-400 text-zinc-950 shadow-sm"
                        : "text-zinc-400 hover:text-zinc-100"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {activeTab === "ai" && <AskMatchPanel matchId={matchId} />}
            {activeTab === "chat" && (
              <LiveChat matchId={matchId} messages={messages} onToast={showToast} />
            )}
            {activeTab === "predict" && (
              <PredictionsPanel
                matchId={matchId}
                currentOver={stats.currentOver}
                onToast={showToast}
              />
            )}
          </div>

          <section className="rounded-2xl border border-white/10 bg-zinc-950/75 p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-semibold text-white">Live Leaderboard</h2>
              <span className="text-[11px] text-zinc-400">Top {Math.min(leaderboard.length, 8)}</span>
            </div>
            {leaderboard.length === 0 ? (
              <p className="rounded-xl border border-dashed border-white/10 px-3 py-4 text-center text-xs text-zinc-400">
                No prediction points yet. Lock a ball call to climb.
              </p>
            ) : (
              <ol className="space-y-1.5 text-xs tabular-nums">
                {leaderboard.slice(0, 8).map((row, i) => (
                  <li
                    key={row.userId}
                    className="flex items-center justify-between rounded-xl border border-white/[0.06] bg-zinc-900/60 px-3 py-2"
                  >
                    <span className="flex items-center gap-2.5 text-zinc-200">
                      <span
                        className={`inline-flex h-5 w-5 items-center justify-center rounded-md text-[11px] font-bold ${
                          i === 0
                            ? "bg-amber-400/20 text-amber-300"
                            : i === 1
                              ? "bg-zinc-400/20 text-zinc-200"
                              : i === 2
                                ? "bg-orange-400/20 text-orange-300"
                                : "bg-white/5 text-zinc-400"
                        }`}
                      >
                        {i + 1}
                      </span>
                      {row.userName}
                    </span>
                    <span className="font-semibold text-emerald-300">{row.points} pts</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}

export default function MatchCentrePage() {
  return (
    <Suspense
      fallback={
        <div className="h-64 animate-pulse rounded-2xl border border-white/10 bg-zinc-900/60 p-6 text-sm text-zinc-400">
          Loading Live Match Centre…
        </div>
      }
    >
      <MatchCentreContent />
    </Suspense>
  );
}