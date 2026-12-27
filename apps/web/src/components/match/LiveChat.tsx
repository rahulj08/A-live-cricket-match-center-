"use client";

import { useState } from "react";
import { MessageSquare, Send } from "lucide-react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/AuthProvider";
import type { ChatMessage } from "@/lib/types";

export function LiveChat({
  matchId,
  messages,
  onToast,
}: {
  matchId: string;
  messages: ChatMessage[];
  onToast: (msg: string) => void;
}) {
  const { user } = useAuth();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);

  async function sendMessage(e: React.FormEvent) {
    e.preventDefault();
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    if (!user) {
      onToast("Log in to join live fan chat.");
      return;
    }
    setSending(true);
    try {
      await apiFetch(`/api/matches/${matchId}/chat`, {
        method: "POST",
        body: JSON.stringify({ text: trimmed }),
      });
      setText("");
    } catch (err) {
      onToast(err instanceof Error ? err.message : "Message blocked by moderation.");
    } finally {
      setSending(false);
    }
  }

  return (
    <section className="kb-card flex h-80 flex-col p-4">
      <div className="mb-2 flex items-center gap-2">
        <MessageSquare className="h-4 w-4 text-emerald-400" />
        <h2 className="text-sm font-semibold text-white">Fan Chat</h2>
      </div>

      <div className="flex-1 space-y-2 overflow-y-auto pr-1">
        {messages.length === 0 ? (
          <p className="text-xs text-zinc-400">No messages yet. Start the conversation.</p>
        ) : (
          messages.map((m) => (
            <div key={m.id} className="rounded-lg bg-[#0b0f10] px-3 py-2 text-xs">
              <span className="font-semibold text-emerald-400">{m.userName}</span>{" "}
              <span className="text-zinc-200">{m.text}</span>
            </div>
          ))
        )}
      </div>

      <form onSubmit={(e) => void sendMessage(e)} className="mt-3 flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder={user ? "Say something to fans…" : "Sign in to chat…"}
          className="flex-1 rounded-lg border border-white/10 bg-[#0b0f10] px-3 py-2 text-xs text-white focus:border-emerald-500 focus:outline-none"
        />
        <button
          type="submit"
          disabled={sending || !text.trim()}
          aria-label="Send chat message"
          className="rounded-lg bg-emerald-500 px-3 py-2 text-black hover:bg-emerald-400 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
        </button>
      </form>
    </section>
  );
}