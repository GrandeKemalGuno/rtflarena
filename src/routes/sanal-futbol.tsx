import { createFileRoute } from "@tanstack/react-router";
import { SiteHeader } from "@/components/site-header";
import { getVirtualRound } from "@/lib/bet.functions";

export const Route = createFileRoute("/sanal-futbol")({
  loader: () => getVirtualRound(),
  head: () => ({
    meta: [
      { title: "Sanal Futbol — RTFL Arena" },
      { name: "description", content: "Sanal futbol simülasyonu ve anlık tahminler." },
      { property: "og:title", content: "Sanal Futbol — RTFL Arena" },
      { property: "og:description", content: "Sanal futbol simülasyonu ve anlık tahminler." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SanalFutbolPage,
});

function SanalFutbolPage() {
  const data = Route.useLoaderData();

  return (
    <div className="min-h-screen bg-background text-foreground pb-20">
      <SiteHeader />
      <main className="container max-w-4xl mx-auto px-4 py-8">
        <div className="flex items-center justify-between mb-6">
          <h1 className="text-2xl font-black text-amber-400">⚽ Sanal Futbol</h1>
          <span className="text-sm px-3 py-1 rounded-full bg-amber-500/10 text-amber-400 font-semibold border border-amber-500/20">
            Tur #{data.round} ({data.state === "betting" ? "Bahisler Açık" : "Maçlar Oynanıyor"})
          </span>
        </div>

        <div className="grid gap-4">
          {data.fixtures.map((f) => (
            <div key={f.m} className="p-4 rounded-xl border border-border/40 bg-card/60 backdrop-blur flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="font-bold text-base">{f.home.name}</span>
                <span className="text-xs px-2 py-0.5 rounded bg-muted font-mono">VS</span>
                <span className="font-bold text-base">{f.away.name}</span>
              </div>
              <div className="flex gap-2">
                <span className="text-xs px-2.5 py-1 rounded bg-muted/60">1: {f.odds["1"]}</span>
                <span className="text-xs px-2.5 py-1 rounded bg-muted/60">X: {f.odds["X"]}</span>
                <span className="text-xs px-2.5 py-1 rounded bg-muted/60">2: {f.odds["2"]}</span>
              </div>
            </div>
          ))}
        </div>
      </main>
    </div>
  );
}
