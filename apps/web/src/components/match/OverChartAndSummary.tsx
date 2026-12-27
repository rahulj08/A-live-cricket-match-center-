'use client';

import { useState } from 'react';

export interface OverRunPoint {
  over: number;
  runs: number;
  wickets?: number;
}

export function OverChartAndSummary({
  matchTitle,
  scoreText,
  oversText,
  overRuns,
}: {
  matchTitle: string;
  scoreText: string;
  oversText: string;
  overRuns: OverRunPoint[];
}) {
  const [copied, setCopied] = useState(false);

  const maxRuns = Math.max(6, ...overRuns.map((d) => d.runs));
  const width = Math.max(320, overRuns.length * 36);
  const height = 130;

  const copySummary = async () => {
    const text = `${matchTitle} — ${scoreText} (${oversText})`;
    await navigator.clipboard.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="rounded-xl border border-white/10 bg-slate-900/70 p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="text-sm font-semibold text-white">Runs Per Over</h3>
        <button
          type="button"
          onClick={copySummary}
          className="rounded-lg border border-white/15 px-3 py-1 text-xs font-medium text-slate-200 hover:bg-slate-800"
        >
          {copied ? 'Copied!' : 'Copy Summary'}
        </button>
      </div>

      <div className="overflow-x-auto">
        <svg viewBox={`0 0 ${width} ${height}`} className="h-32 w-full min-w-[320px]">
          {overRuns.map((pt, idx) => {
            const barH = Math.max(4, Math.round((pt.runs / maxRuns) * 88));
            const x = idx * 36 + 10;
            const y = height - 24 - barH;
            return (
              <g key={pt.over}>
                <rect
                  x={x}
                  y={y}
                  width={20}
                  height={barH}
                  rx={4}
                  className={pt.wickets ? 'fill-rose-500' : 'fill-emerald-500'}
                />
                <text x={x + 10} y={y - 4} textAnchor="middle" className="fill-slate-300 text-[10px]">
                  {pt.runs}
                </text>
                <text x={x + 10} y={height - 8} textAnchor="middle" className="fill-slate-400 text-[10px]">
                  {pt.over}
                </text>
              </g>
            );
          })}
        </svg>
      </div>
    </div>
  );
}