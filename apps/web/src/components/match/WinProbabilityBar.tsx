'use client';

import { computeWinProbability, type WinProbInput } from '@/lib/winProbability';

export function WinProbabilityBar(props: WinProbInput) {
  const { teamAProb, teamBProb, requiredRunRate } = computeWinProbability(props);

  return (
    <div className="rounded-xl border border-white/10 bg-slate-900/70 p-3">
      <div className="mb-1.5 flex items-center justify-between text-xs font-medium text-slate-200">
        <span>{props.teamAName} {teamAProb}%</span>
        <span className="text-slate-400">
          {requiredRunRate !== null ? `RRR ${requiredRunRate}` : 'Live Win Prob'}
        </span>
        <span>{teamBProb}% {props.teamBName}</span>
      </div>
      <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-slate-800">
        <div
          className="bg-emerald-500 transition-all duration-500"
          style={{ width: `${teamAProb}%` }}
        />
        <div
          className="bg-sky-500 transition-all duration-500"
          style={{ width: `${teamBProb}%` }}
        />
      </div>
    </div>
  );
}