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
          <h1 className="text-2xl text-accent">Puan Durumu</h1>
          <span className="h-px flex-1 bg-gradient-to-r from-accent/60 to-transparent" />
        </div>
        {board.leaderboard.length === 0 ? (
          <p className="rounded-lg border border-dashed border-border p-8 text-center text-muted-foreground">
            Henüz kayıt olan yok.
          </p>
        ) : (
          <ol className="overflow-hidden rounded-lg border border-border bg-card">
            {board.leaderboard.map((p, i) => (
              <li
                key={p.id}
                className={cn(
                  "flex items-center justify-between gap-3 border-b border-border/60 px-4 py-3 last:border-b-0",
                  p.id === board.viewer.id && "bg-secondary font-semibold",
                )}
              >
                <span className="flex min-w-0 items-center gap-3">
                  <span
                    className={cn(
                      "flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                      i < 3 ? "bg-accent text-accent-foreground" : "bg-secondary text-muted-foreground",
                    )}
                  >
                    {i + 1}
                  </span>
                  <span className="truncate">{p.name}</span>
                </span>
                <span className="shrink-0 font-bold text-accent tabular-nums">
                  {formatPoints(p.balance)} puan
                </span>
              </li>
            ))}
          </ol>
        )}
      </main>
    </div>
  );
}
