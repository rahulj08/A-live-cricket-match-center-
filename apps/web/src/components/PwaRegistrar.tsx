"use client";

import { useEffect, useState } from "react";

export function PwaRegistrar() {
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    setIsOnline(navigator.onLine);

    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") {
      navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
    }

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  if (isOnline) {
    return null;
  }

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-3 left-1/2 z-50 -translate-x-1/2 rounded-full border border-amber-400/40 bg-slate-950/95 px-4 py-1.5 text-xs font-medium text-amber-300 shadow-lg"
    >
      Offline — Showing cached scorecard (not live). Will auto-resume on reconnect.
    </div>
  );
}