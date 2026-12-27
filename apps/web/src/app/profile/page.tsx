"use client";

import Link from "next/link";
import { useAuth } from "@/components/AuthProvider";

export default function ProfilePage() {
  const { user, loading, logout } = useAuth();

  if (loading) return <div className="kb-card p-6 text-sm text-zinc-400">Loading profile…</div>;
  if (!user) {
    return (
      <div className="kb-card space-y-3 p-6">
        <h1 className="text-xl font-bold text-white">Profile</h1>
        <p className="text-sm text-zinc-400">Sign in to view your fan profile and JWT session.</p>
        <Link href="/login" className="inline-block rounded-lg bg-emerald-500 px-4 py-2 text-sm font-semibold text-black">
          Login
        </Link>
      </div>
    );
  }

  return (
    <div className="kb-card max-w-lg space-y-4 p-6">
      <h1 className="text-2xl font-bold text-white">{user.name}</h1>
      <p className="text-sm text-zinc-400">{user.email}</p>
      <p className="text-xs text-emerald-400">Role: {user.role || "USER"}</p>
      <button type="button" onClick={logout} className="rounded-lg border border-white/15 px-4 py-2 text-sm text-rose-300">
        Sign out
      </button>
    </div>
  );
}