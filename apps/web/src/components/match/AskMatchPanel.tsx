"use client";

import { useState } from "react";
import { Sparkles, Send, Loader2 } from "lucide-react";
import { apiFetch } from "@/lib/api";

const SUGGESTED = ["How many runs have been scored?", "How many wickets have fallen?", "What is the current run rate?"];

export function AskMatchPanel({ matchId }: { matchId: string }) {
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function ask(q: string) {
    const trimmed = q.trim();
    if (trimmed.length < 2 || loading) return;
    setLoading(true);
    setError(null);
    setQuestion(trimmed);
    try {
      const res = await apiFetch<{ answer: string }>(`/api/matches/${matchId}/ask`, {
        method: "POST",
        body: JSON.stringify({ question: trimmed }),
      });
      setAnswer(res.answer);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to query match data.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <section className="kb-card p-4">
      <div className="mb-2.5 flex items-center gap-2">
        <Sparkles className="h-4 w-4 text-emerald-400" />
        <h2 className="text-sm font-semibold text-white">Ask the Match</h2>
      </div>
      <div className="mb-2.5 flex flex-wrap gap-1.5">
        {SUGGESTED.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => void ask(s)}
            className="rounded-full border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-zinc-300 hover:border-emerald-500/40 hover:text-emerald-300"
          >
            {s}
          </button>
        ))}
      </div>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          void ask(question);
        }}
        className="flex gap-2"
      >
        <input
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          placeholder="Ask about score, wickets, run rate…"
          className="flex-1 rounded-lg border border-white/10 bg-[#0b0f10] px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={loading || question.trim().length < 2}
          aria-label="Ask match question"
          className="rounded-lg bg-emerald-500 px-3 py-2 text-black hover:bg-emerald-400 disabled:opacity-50"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
        </button>
      </form>
      {error && <p className="mt-2 text-xs text-rose-400">{error}</p>}
      {answer && !error && (
        <p className="mt-2.5 rounded-lg border border-emerald-500/20 bg-emerald-500/5 p-3 text-xs leading-relaxed text-zinc-200">
          {answer}
        </p>
      )}
    </section>
  );
}