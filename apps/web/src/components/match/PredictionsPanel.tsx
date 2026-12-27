"use client";

import { useState } from "react";
import { Lock, Target } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/AuthProvider";

const PICKS = ["0-5 runs", "6-10 runs", "11-15 runs", "16+ runs", "Wicket in over"];

export function PredictionsPanel({
  matchId,
  currentOver,
  onToast,
}: {
  matchId: string;
  currentOver: number;
  onToast: (msg: string) => void;
}) {
  const { user } = useAuth();
  const [lockedOver, setLockedOver] = useState<number | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const isLocked = lockedOver === currentOver;

  async function submitPick(pick: string) {
    if (!user) {
      onToast("Please log in to submit over predictions.");
      return;
    }
    if (isLocked || submitting) return;
    setSubmitting(true);
    try {
      await apiFetch(`/api/matches/${matchId}/predictions`, {
        method: "POST",
        body: JSON.stringify({ overNumber: currentOver, pick }),
      });
      setSelected(pick);
      setLockedOver(currentOver);
      onToast(`Prediction locked for Over ${currentOver}: ${pick}`);
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Prediction rejected.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="kb-card p-4">
      <div className="mb-3 flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Target className="h-4 w-4 text-emerald-400" />
          <h2 className="text-sm font-semibold text-white">Over {currentOver} Prediction</h2>
        </div>
        {isLocked && (
          <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-medium text-amber-300">
            <Lock className="h-3 w-3" /> Locked
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {PICKS.map((pick) => {
          const active = selected === pick;
          return (
            <button
              key={pick}
              type="button"
              disabled={isLocked || submitting}
              onClick={() => void submitPick(pick)}
              className={`rounded-lg border px-3 py-2 text-xs font-medium transition ${
                active
                  ? "border-emerald-500 bg-emerald-500/15 text-emerald-300"
                  : "border-white/10 bg-[#0b0f10] text-zinc-200 hover:border-emerald-500/40 disabled:opacity-50"
              }`}
            >
              {pick}
            </button>
          );
        })}
      </div>
    </section>
  );
}