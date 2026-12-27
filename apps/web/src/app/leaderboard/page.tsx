"use client";

import { useCallback, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import type { LeaderboardEntry } from "@/lib/types";

export default function LeaderboardPage() {
  const [rows, setRows] = useState<LeaderboardEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadLeaderboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await apiFetch<{ leaderboard?: LeaderboardEntry[] } | LeaderboardEntry[]>(
        "/api/matches/demo/leaderboard"
      );
      setRows(Array.isArray(res) ? res : res.leaderboard ?? []);
    } catch (err) {
      setRows([]);
      setError(err instanceof Error ? err.message : "Failed to load leaderboard.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadLeaderboard();
  }, [loadLeaderboard]);

  return (
    <div className="kb-card p-6">
      <h1 className="mb-4 text-2xl font-bold text-white">Leaderboard</h1>
      {loading ? (
        <p className="text-sm text-zinc-400">Loading standings…</p>
      ) : error ? (
        <div className="space-y-3">
          <p className="text-sm text-rose-400">{error}</p>
          <button
            type="button"
            onClick={() => void loadLeaderboard()}
            className="rounded-lg bg-emerald-500 px-4 py-2 text-xs font-semibold text-black hover:bg-emerald-400"
          >
            Retry
          </button>
        </div>
      ) : rows.length === 0 ? (
        <p className="text-sm text-zinc-400">No leaderboard entries available yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-white/10 text-xs uppercase text-zinc-400">
              <tr>
                <th className="py-2">Rank</th>
                <th className="py-2">Fan</th>
                <th className="py-2 text-right">Points</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r, i) => (
                <tr key={r.userId} className="border-b border-white/5">
                  <td className="py-3 font-bold text-emerald-400">#{i + 1}</td>
                  <td className="py-3 text-white">{r.userName}</td>
                  <td className="py-3 text-right font-semibold text-white">{r.points}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}