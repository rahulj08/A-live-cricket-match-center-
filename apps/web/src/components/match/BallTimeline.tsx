import { Sparkles } from "lucide-react";
import type { BallEvent } from "@/lib/types";

export function BallTimeline({ balls }: { balls: BallEvent[] }) {
  const recent = balls.slice(-18).reverse();

  return (
    <section className="kb-card p-4 sm:p-5">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-semibold text-white">Ball-by-Ball & AI Commentary</h2>
        <span className="text-xs text-zinc-400">{balls.length} deliveries</span>
      </div>

      {recent.length === 0 ? (
        <p className="rounded-lg border border-white/5 bg-[#0b0f10] p-4 text-sm text-zinc-400">
          Waiting for persisted deliveries from the match simulator…
        </p>
      ) : (
        <ul className="space-y-2.5">
          {recent.map((b) => {
            const tag = b.wicket ? "W" : b.runsBat === 6 ? "6" : b.runsBat === 4 ? "4" : String(b.totalRuns);
            const tagCls = b.wicket
              ? "bg-rose-500/20 text-rose-300 ring-rose-500/40"
              : b.runsBat >= 4
              ? "bg-emerald-500/20 text-emerald-300 ring-emerald-500/40"
              : "bg-white/5 text-zinc-200 ring-white/10";

            return (
              <li key={b.id ?? `${b.seq}-${b.overNumber}-${b.ballInOver ?? "x"}`} className="rounded-xl border border-white/5 bg-[#0b0f10] p-3">
                <div className="flex items-start gap-3">
                  <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-xs font-bold ring-1 ${tagCls}`}>
                    {tag}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center justify-between text-xs text-zinc-400">
                      <span>
                        Over {b.overNumber}.{b.ballInOver ?? "•"} · Seq #{b.seq}
                      </span>
                      <span>{b.totalRuns} runs</span>
                    </div>
                    <p className="mt-1 flex items-start gap-1.5 text-sm text-zinc-200">
                      <Sparkles className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-400" />
                      <span>{b.commentary || "Generating AI commentary…"}</span>
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}