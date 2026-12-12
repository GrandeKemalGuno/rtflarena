import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";

import { AvatarImage } from "@/components/avatar-image";
import { SiteHeader } from "@/components/site-header";
import { getBoard, getSeasons } from "@/lib/bet.functions";
import { formatPoints } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/puan-durumu")({
  loader: async () => {
    const [board, seasons] = await Promise.all([getBoard(), getSeasons()]);
    return { ...board, seasons };
  },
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
  const [tab, setTab] = useState<"all" | "week" | "seasons">("all");

  return (
    <div className="min-h-screen pb-10">
      <SiteHeader viewer={board.viewer} />
      <main className="mx-auto max-w-2xl space-y-6 px-4 py-6">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl text-foreground">Puan Durumu</h1>
          <span className="h-px flex-1 bg-gradient-to-r from-primary/60 to-transparent" />
        </div>
        <div role="tablist" className="match-card inline-flex gap-1 p-1">
          {(
            [
              ["all", "Genel"],
              ["week", "👑 Haftanın kralı"],
              ...(board.seasons.length > 0 ? ([["seasons", "🏆 Şampiyonlar"]] as const) : []),
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={cn(
                "rounded-xl px-4 py-1.5 text-sm font-semibold transition-colors",
                tab === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === "seasons" ? (
          <ul className="space-y-3">
            {board.seasons.map((s) => (
              <li key={s.endedAt} className="match-card p-4">
                <div className="flex items-baseline justify-between gap-2">
                  <h2 className="text-lg">{s.name}</h2>
                  <span className="text-xs text-muted-foreground">
                    {new Date(s.endedAt).toLocaleDateString("tr-TR")}
                  </span>
                </div>
                <ol className="mt-2 space-y-1 text-sm">
                  {s.top.map((p, i) => (
                    <li key={p.name} className="flex justify-between rounded-lg bg-black/25 px-3 py-1.5">
                      <span>
                        {["🥇", "🥈", "🥉"][i]} <span className="font-semibold">{p.name}</span>
                      </span>
                      <span className="font-bold text-accent tabular-nums">{formatPoints(p.balance)}</span>
                    </li>
                  ))}
                </ol>
              </li>
            ))}
          </ul>
        ) : tab === "week" ? (
          <WeeklyBoard rows={board.weekly} viewerId={board.viewer.id} />
        ) : board.leaderboard.length === 0 ? (
          <p className="match-card p-8 text-center text-muted-foreground">Henüz kayıt olan yok.</p>
        ) : (
          <>
          {board.leaderboard.length >= 3 && <Podium top={board.leaderboard.slice(0, 3)} />}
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
                    <AvatarImage id={p.id} name={p.name} className="size-10 text-sm" />
                    <span className="min-w-0">
                      <Link
                        to="/oyuncu/$id"
                        params={{ id: p.id }}
                        className="flex items-center gap-1.5 truncate font-semibold hover:text-primary"
                      >
                        <span className="truncate">{p.name}</span>
                        {p.badges.map((b) => (
                          <span key={b.icon} title={b.label} aria-label={b.label} className="text-sm">
                            {b.icon}
                          </span>
                        ))}
                      </Link>
                      <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                        {p.settled === 0 ? (
                          p.pending > 0 ? `${p.pending} tahmin sonuç bekliyor` : "Henüz tahmin yok"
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
          </>
        )}
      </main>
    </div>
  );
}

type Entry = { id: string; name: string; balance: number };
const PODIUM = [
  { place: 2, height: "h-20", ring: "border-slate-200 text-slate-100 shadow-[0_0_16px_-4px_rgb(226_232_240)]", bar: "from-slate-200/45" },
  { place: 1, height: "h-28", ring: "border-accent text-accent shadow-gold", bar: "from-accent/40" },
  { place: 3, height: "h-14", ring: "border-orange-400/70 text-orange-300", bar: "from-orange-400/30" },
];

function Podium({ top }: { top: Entry[] }) {
  return (
    <section aria-label="İlk üç" className="match-card grid grid-cols-3 items-end gap-3 px-4 pt-6">
      {PODIUM.map(({ place, height, ring, bar }) => {
        const p = top[place - 1];
        if (!p) return null;
        return (
          <div key={p.id} className="flex min-w-0 flex-col items-center gap-2 text-center">
            {place === 1 && <span aria-hidden className="text-2xl">👑</span>}
            <span className="relative">
              <AvatarImage id={p.id} name={p.name} className={cn("size-14 border-2 text-lg", ring)} />
              <span className={cn("absolute -right-1 -bottom-1 grid size-6 place-items-center rounded-full border-2 bg-background font-display text-xs", ring)}>
                {place}
              </span>
            </span>
            <Link to="/oyuncu/$id" params={{ id: p.id }} className="w-full truncate text-sm font-semibold hover:text-primary">
              {p.name}
            </Link>
            <span className="text-xs font-bold text-accent tabular-nums">{formatPoints(p.balance)}</span>
            <div className={cn("w-full rounded-t-xl bg-gradient-to-t to-transparent", height, bar)} />
          </div>
        );
      })}
    </section>
  );
}

function WeeklyBoard({ rows, viewerId }: { rows: { id: string; name: string; net: number; won: number }[]; viewerId: string }) {
  if (rows.length === 0) {
    return <p className="match-card p-8 text-center text-muted-foreground">Son 7 günde sonuçlanan kupon yok.</p>;
  }
  return (
    <ol className="match-card overflow-hidden">
      {rows.map((p, i) => (
        <li
          key={p.id}
          className={cn(
            "flex items-center justify-between gap-3 border-b border-border px-4 py-3 last:border-b-0",
            p.id === viewerId && "bg-primary/10",
          )}
        >
          <span className="flex min-w-0 items-center gap-3">
            <span
              className={cn(
                "flex size-9 shrink-0 items-center justify-center rounded-full font-display text-sm",
                i === 0 ? "bg-accent text-accent-foreground shadow-gold" : "bg-secondary text-muted-foreground",
              )}
            >
              {i === 0 ? "👑" : i + 1}
            </span>
            <span className="min-w-0">
              <Link to="/oyuncu/$id" params={{ id: p.id }} className="block truncate font-semibold hover:text-primary">
                {p.name}
              </Link>
              <span className="text-xs text-muted-foreground">Bu hafta {p.won} kupon tuttu</span>
            </span>
          </span>
          <span className={cn("shrink-0 font-bold tabular-nums", p.net >= 0 ? "text-gem" : "text-destructive")}>
            {p.net >= 0 ? "+" : "−"}
            {formatPoints(Math.abs(p.net))}
          </span>
        </li>
      ))}
    </ol>
  );
}
