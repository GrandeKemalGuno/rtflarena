import { createFileRoute } from "@tanstack/react-router";

import { SiteHeader } from "@/components/site-header";
import { TeamLogo } from "@/components/team-logo";
import { getArchive } from "@/lib/bet.functions";
import { formatKickoff } from "@/lib/format";

export const Route = createFileRoute("/arsiv")({
  loader: () => getArchive(),
  head: () => ({
    meta: [
      { title: "Arşiv — RTFL Arena" },
      { name: "description", content: "RTFL Arena'da listeden kaldırılan maçların arşivi." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Arşiv — RTFL Arena" },
      { property: "og:description", content: "Listeden kaldırılan maçların arşivi." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ArchivePage,
});

function ArchivePage() {
  const { viewer, matches } = Route.useLoaderData();

  return (
    <div className="min-h-screen pb-10">
      <SiteHeader viewer={viewer} />
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl text-accent">Arşiv</h1>
          <span className="h-px flex-1 bg-gradient-to-r from-accent/60 to-transparent" />
          {matches.length > 0 && (
            <span className="rounded-full border border-accent/40 px-2.5 py-0.5 text-xs font-semibold text-accent">
              {matches.length} maç
            </span>
          )}
        </div>
        <p className="text-sm text-muted-foreground">Listeden kaldırılan maçlar burada durur.</p>
        {matches.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-8 text-center">
            <p className="text-muted-foreground">Arşivde maç yok.</p>
          </div>
        ) : (
          <ul className="space-y-3">
            {matches.map((m) => (
              <li key={m.id} className="match-card rounded-xl p-4">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  <span className="font-semibold uppercase tracking-wide">{m.league || "Maç"}</span>
                  <span>Maç saati: {formatKickoff(m.kickoff)}</span>
                </div>
                <div className="mt-3 grid grid-cols-[1fr_auto_1fr] items-center gap-3">
                  <div className="flex min-w-0 items-center justify-end gap-2">
                    <span className="truncate text-right font-semibold">{m.homeName}</span>
                    <TeamLogo name={m.homeName} logo={m.homeLogo} />
                  </div>
                  <span className="rounded-md border border-border bg-secondary px-3 py-1 font-display text-lg">
                    {m.cancelled ? "FFT" : m.homeScore !== null && m.awayScore !== null ? `${m.homeScore} - ${m.awayScore}` : "–"}
                  </span>
                  <div className="flex min-w-0 items-center gap-2">
                    <TeamLogo name={m.awayName} logo={m.awayLogo} />
                    <span className="truncate font-semibold">{m.awayName}</span>
                  </div>
                </div>
                <p className="mt-3 text-xs text-muted-foreground">
                  {m.cancelled ? "Maç iptal edildi" : m.homeScore === null ? "Sonuç girilmeden kaldırıldı" : "Sonuçlandı"} · Kaldırılma:{" "}
                  {formatKickoff(m.deletedAt)}
                </p>
              </li>
            ))}
          </ul>
        )}
      </main>
    </div>
  );
}
