import Link from "next/link";
import { ArrowRight, Sparkles, Trophy, Radio } from "lucide-react";

export default function HomePage() {
  return (
    <div className="space-y-8">
      <section className="kb-card relative overflow-hidden p-8 sm:p-12">
        <div className="max-w-2xl space-y-5">
          <span className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-semibold text-emerald-300 ring-1 ring-emerald-500/30">
            <Radio className="h-3.5 w-3.5" /> Broadcast-Grade Live Telemetry
          </span>
          <h1 className="text-4xl font-black tracking-tight text-white sm:text-5xl">
            Every ball, grounded in <span className="text-emerald-400">real match truth.</span>
          </h1>
          <p className="text-base text-zinc-300">
            Watch live WebSocket scoreboards with sequence replay, async Gemini ball commentary, over predictions,
            moderated fan chat, and database-grounded Ask the Match.
          </p>
          <div className="flex flex-wrap gap-3 pt-2">
            <Link
              href="/match/demo"
              className="inline-flex items-center gap-2 rounded-xl bg-emerald-500 px-5 py-3 text-sm font-semibold text-black hover:bg-emerald-400"
            >
              Enter Live Match Centre <ArrowRight className="h-4 w-4" />
            </Link>
            <Link
              href="/leaderboard"
              className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-medium text-white hover:bg-white/10"
            >
              <Trophy className="h-4 w-4 text-emerald-400" /> Leaderboard
            </Link>
          </div>
        </div>
      </section>

      <section className="grid gap-4 sm:grid-cols-3">
        {[
          { title: "Sequence Replay WS", desc: "Reconnects automatically and replays missed deliveries from your last seq." },
          { title: "Zero-Hallucination AI", desc: "Deterministic PostgreSQL stats first; Gemini only formats verified facts." },
          { title: "Live Fan Arena", desc: "Over-locked predictions, AI-moderated chat, and instant leaderboard updates." },
        ].map((f) => (
          <div key={f.title} className="kb-card p-5">
            <Sparkles className="mb-3 h-5 w-5 text-emerald-400" />
            <h2 className="text-base font-bold text-white">{f.title}</h2>
            <p className="mt-1.5 text-sm text-zinc-400">{f.desc}</p>
          </div>
        ))}
      </section>
    </div>
  );
}