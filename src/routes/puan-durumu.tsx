import { createFileRoute } from "@tanstack/react-router";

import { SiteHeader } from "@/components/site-header";
import { getBoard } from "@/lib/bet.functions";
import { formatPoints } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/puan-durumu")({
  loader: () => getBoard(),
  head: () => ({
    meta: [
      { title: "Puan Durumu — RTFL Arena" },
      { name: "description", content: "RTFL Arena üyelerinin puan sıralaması." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Puan Durumu — RTFL Arena" },
      { property: "og:description", content: "RTFL Arena üyelerinin puan sıralaması." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LeaderboardPage,
});

function LeaderboardPage() {
  const board = Route.useLoaderData();

  return (
    <div className="min-h-screen pb-10">
      <SiteHeader viewer={board.viewer} />
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-6">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl text-foreground">Puan Durumu</h1>
          <span className="h-px flex-1 bg-gradient-to-r from-primary/60 to-transparent" />
        </div>
        {board.leaderboard.length === 0 ? (
          <p className="match-card p-8 text-center text-muted-foreground">Henüz kayıt olan yok.</p>
        ) : (
          <ol className="match-card overflow-hidden">
            {board.leaderboard.map((p, i) => {
              const rate = p.settled > 0 ? Math.round((p.won / p.settled) * 100) : null;
              return (
                <li
                  key={p.id}
                  className={cn(
                    "flex items-center justify-between gap-3 border-b border-border px-4 py-3 last:border-b-0",
                    p.id === board.viewer.id && "bg-primary/10",
                  )}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span
                      className={cn(
                        "flex size-9 shrink-0 items-center justify-center rounded-full font-display text-sm",
                        i === 0
                          ? "bg-accent text-accent-foreground shadow-gold"
                          : i < 3
                            ? "border border-accent/60 text-accent"
                            : "bg-secondary text-muted-foreground",
                      )}
                    >
                      {i + 1}
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold">{p.name}</span>
                      <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        {p.settled === 0 ? (
                          "Henüz sonuçlanan tahmin yok"
                        ) : (
                          <>
                            <span>{p.settled} tahmin</span>
                            <span className="text-gem">{p.won} kazandı</span>
                            <span>
                              %{rate} isabet
                            </span>
                          </>
                        )}
                      </span>
                      {rate !== null && (
                        <span className="mt-1 block h-1 w-28 overflow-hidden rounded-full bg-secondary">
                          <span className="block h-full rounded-full bg-gradient-to-r from-primary to-chart-3" style={{ width: `${rate}%` }} />
                        </span>
                      )}
                    </span>
                  </span>
                  <span className="shrink-0 text-right font-bold text-accent tabular-nums">
                    {formatPoints(p.balance)}
                    <span className="block text-[11px] font-normal text-muted-foreground">puan</span>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </main>
    </div>
  );
}
