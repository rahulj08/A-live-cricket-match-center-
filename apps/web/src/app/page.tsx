import { publicEnv } from "@/lib/public-env";

export default function Home() {
  return (
    <main className="flex flex-1 items-center justify-center px-6 py-16">
      <section className="w-full max-w-xl rounded-2xl border border-white/10 bg-white/5 p-8">
        <p className="text-sm font-medium tracking-wide text-emerald-400">Krikbuzz</p>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight text-white">Krikbuzz Live</h1>
        <p className="mt-4 text-base leading-7 text-zinc-300">
          AI-powered real-time cricket match centre. Authentication and the live match view
          are added in the next phases.
        </p>
        <p className="mt-6 text-sm text-zinc-500">API {publicEnv.NEXT_PUBLIC_API_URL}</p>
      </section>
    </main>
  );
}
