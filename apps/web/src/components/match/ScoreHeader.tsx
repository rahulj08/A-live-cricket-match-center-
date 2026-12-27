import { Radio, WifiOff, RefreshCw } from "lucide-react";
import type { WsStatus } from "@/lib/types";

interface Props {
  matchId: string;
  runs: number;
  wickets: number;
  overs: string;
  runRate: string;
  currentOver: number;
  status: WsStatus;
}

export function ScoreHeader({
  matchId,
  runs,
  wickets,
  overs,
  runRate,
  currentOver,
  status,
}: Props) {
  const badge =
    status === "live"
      ? {
          label: "LIVE",
          cls: "border-emerald-400/35 bg-emerald-500/15 text-emerald-300",
          Icon: Radio,
          ping: true,
        }
      : status === "reconnecting" || status === "connecting"
        ? {
            label: status === "connecting" ? "CONNECTING" : "RECONNECTING",
            cls: "border-amber-400/35 bg-amber-500/15 text-amber-300",
            Icon: RefreshCw,
            ping: false,
          }
        : {
            label: "OFFLINE",
            cls: "border-rose-400/35 bg-rose-500/15 text-rose-300",
            Icon: WifiOff,
            ping: false,
          };

  const BadgeIcon = badge.Icon;

  return (
    <section className="relative overflow-hidden rounded-2xl border border-white/10 bg-zinc-950/90 p-5 sm:p-6">
      <div className="pointer-events-none absolute -right-16 -top-16 h-48 w-48 rounded-full bg-emerald-500/10 blur-3xl" />

      <div className="relative flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.07] pb-4">
        <div className="flex flex-wrap items-center gap-2.5">
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[11px] font-semibold tracking-wider ${badge.cls}`}
          >
            <span className="relative flex h-2 w-2">
              {badge.ping && (
                <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-75" />
              )}
              <BadgeIcon
                className={`relative h-3 w-3 ${status === "reconnecting" ? "animate-spin" : ""}`}
              />
            </span>
            {badge.label}
          </span>
          <span className="rounded-md border border-white/10 bg-white/[0.03] px-2.5 py-0.5 text-[11px] font-medium uppercase tracking-wider text-zinc-300">
            Match · {matchId}
          </span>
        </div>

        <span className="text-xs font-medium text-zinc-400 tabular-nums">
          Over <strong className="text-zinc-100">{currentOver}</strong> in progress
        </span>
      </div>

      <div className="relative mt-5 grid gap-6 sm:grid-cols-12 sm:items-end">
        <div className="flex items-center gap-3.5 sm:col-span-4">
          <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl border border-emerald-400/30 bg-gradient-to-br from-emerald-500/20 to-teal-500/10 text-sm font-black tracking-tight text-emerald-300">
            IND
          </div>
          <div className="min-w-0">
            <p className="truncate text-lg font-bold tracking-tight text-white">India XI</p>
            <p className="truncate text-xs text-zinc-400">vs Challengers XI</p>
          </div>
        </div>

        <div className="sm:col-span-4 sm:text-center">
          <p className="text-4xl font-black tracking-tight text-white tabular-nums sm:text-5xl">
            {runs}
            <span className="mx-0.5 text-emerald-400">/</span>
            <span className="text-zinc-200">{wickets}</span>
          </p>
          <p className="mt-1 text-xs font-medium text-zinc-400 tabular-nums">
            Overs <span className="text-zinc-200">{overs}</span>
          </p>
        </div>

        <div className="flex items-center gap-2.5 sm:col-span-4 sm:justify-end">
          <div className="rounded-xl border border-white/10 bg-zinc-900/80 px-3.5 py-2 text-right tabular-nums">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">CRR</p>
            <p className="text-base font-bold text-emerald-300">{runRate}</p>
          </div>
          <div className="rounded-xl border border-white/10 bg-zinc-900/80 px-3.5 py-2 text-right tabular-nums">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-zinc-400">Wkts</p>
            <p className="text-base font-bold text-zinc-100">{wickets}/10</p>
          </div>
        </div>
      </div>
    </section>
  );
}