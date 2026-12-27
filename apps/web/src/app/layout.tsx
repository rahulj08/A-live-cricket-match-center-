import { Suspense } from "react";
import type { Metadata } from "next";
import "./globals.css";
import { AuthProvider } from "@/components/AuthProvider";
import { Navbar } from "@/components/Navbar";
import { PwaRegistrar } from "@/components/PwaRegistrar";

export const metadata: Metadata = {
  title: "Krikbuzz Live — Real-Time Cricket & AI Match Centre",
  description:
    "Live ball-by-ball cricket, AI commentary, grounded Q&A, predictions, and moderated fan chat.",
  manifest: "/manifest.webmanifest",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen antialiased">
        <AuthProvider>
          <Suspense fallback={<div className="h-16 border-b border-white/10 bg-[#0b0f10]" />}>
            <Navbar />
          </Suspense>
          <main className="mx-auto max-w-7xl px-4 py-6 sm:px-6">{children}</main>
          <Suspense fallback={null}>
            <PwaRegistrar />
          </Suspense>
        </AuthProvider>
      </body>
    </html>
  );
}