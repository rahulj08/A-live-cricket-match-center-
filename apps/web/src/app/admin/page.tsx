"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/api";
import { useAuth } from "@/components/AuthProvider";

export default function AdminPage() {
  const { user } = useAuth();
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function triggerSimulate() {
    setBusy(true);
    setStatusMsg(null);
    try {
      await apiFetch("/api/matches/demo/simulate", {
        method: "POST",
        body: JSON.stringify({ action: "tick" }),
      });
      setStatusMsg("Simulated next delivery on match demo.");
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Admin action failed.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="kb-card max-w-xl space-y-4 p-6">
      <h1 className="text-2xl font-bold text-white">Admin Control Room</h1>
      <p className="text-sm text-zinc-400">
        Signed in as: <span className="text-white">{user ? `${user.name} (${user.role || "USER"})` : "Guest"}</span>
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={() => void triggerSimulate()}
        className="rounded-lg bg-emerald-500 px-4 py-2.5 text-sm font-semibold text-black hover:bg-emerald-400 disabled:opacity-50"
      >
        {busy ? "Triggering…" : "Simulate Next Ball (demo)"}
      </button>
      {statusMsg && <p className="text-xs text-emerald-300">{statusMsg}</p>}
    </div>
  );
}