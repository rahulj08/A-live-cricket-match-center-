'use client';

import { useEffect, useState } from 'react';

export const REACTION_EMOJIS = ['🔥', '👏', '😱', '💯'] as const;
export type ReactionEmoji = (typeof REACTION_EMOJIS)[number];

export interface FloatingReaction {
  id: string;
  emoji: ReactionEmoji;
  leftPct: number;
}

export function ReactionBar({ onSend }: { onSend: (emoji: ReactionEmoji) => void }) {
  return (
    <div className="flex items-center gap-2">
      {REACTION_EMOJIS.map((emoji) => (
        <button
          key={emoji}
          type="button"
          onClick={() => onSend(emoji)}
          className="rounded-full border border-white/15 bg-slate-800/80 px-3 py-1 text-base transition active:scale-90 hover:bg-slate-700"
          aria-label={`React with ${emoji}`}
        >
          {emoji}
        </button>
      ))}
    </div>
  );
}

export function FloatingReactionsLayer({ items }: { items: FloatingReaction[] }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-24 z-40 h-56 overflow-hidden">
      {items.map((item) => (
        <span
          key={item.id}
          style={{ left: `${item.leftPct}%` }}
          className="absolute bottom-0 animate-bounce text-3xl opacity-90 transition-all duration-1000"
        >
          {item.emoji}
        </span>
      ))}
    </div>
  );
}

export function useFloatingReactions() {
  const [items, setItems] = useState<FloatingReaction[]>([]);

  const pushReaction = (emoji: ReactionEmoji) => {
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const leftPct = 15 + Math.floor(Math.random() * 70);
    setItems((prev) => [...prev.slice(-18), { id, emoji, leftPct }]);
    setTimeout(() => {
      setItems((prev) => prev.filter((x) => x.id !== id));
    }, 1800);
  };

  useEffect(() => () => setItems([]), []);
  return { items, pushReaction };
}