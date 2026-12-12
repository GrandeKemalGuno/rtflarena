import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";

import { CouponCard } from "@/components/coupon-card";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { getBoard } from "@/lib/bet.functions";
import { formatOdd, formatPoints } from "@/lib/format";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/tahminlerim")({
  loader: () => getBoard(),
  head: () => ({
    meta: [
      { title: "Tahminlerim — RTFL Arena" },
      { name: "description", content: "RTFL Arena'da gönderdiğin tahmin listeleri ve sonuçları." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Tahminlerim — RTFL Arena" },
      { property: "og:description", content: "Gönderdiğin tahmin listeleri ve sonuçları." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: MyCouponsPage,
});

function MyCouponsPage() {
  const board = Route.useLoaderData();
  const [filter, setFilter] = useState<"all" | "pending" | "won" | "lost">("all");
  const visible = board.coupons.filter((c) => filter === "all" || c.status === filter);
  const pending = visible.filter((c) => c.status === "pending");
  const done = visible.filter((c) => c.status !== "pending");
  const settled = board.coupons.filter((c) => c.status === "won" || c.status === "lost");
  const won = settled.filter((c) => c.status === "won");
  const net = settled.reduce((sum, c) => sum + (c.status === "won" ? c.payout : 0) - c.stake, 0);
  const best = won.reduce((max, c) => Math.max(max, c.totalOdds), 0);

  return (
    <div className="min-h-screen pb-10">
      <SiteHeader viewer={board.viewer} />
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl text-foreground">Tahminlerim</h1>
          <span className="h-px flex-1 bg-gradient-to-r from-primary/60 to-transparent" />
          {board.coupons.length > 0 && (
            <span className="rounded-full border border-accent/40 px-2.5 py-0.5 text-xs font-semibold text-accent">
              {board.coupons.length} tahmin
            </span>
          )}
        </div>
        {settled.length > 0 && (
          <section aria-label="Karnem" className="match-card grid grid-cols-2 gap-px overflow-hidden sm:grid-cols-4">
            <Stat label="İsabet" value={`%${Math.round((won.length / settled.length) * 100)}`} hint={`${won.length}/${settled.length} kupon`} />
            <Stat
              label="Net kazanç"
              value={`${net >= 0 ? "+" : "−"}${formatPoints(Math.abs(net))}`}
              tone={net >= 0 ? "text-gem" : "text-destructive"}
            />
            <Stat label="En yüksek oran" value={best > 0 ? `${formatOdd(best)}x` : "—"} tone="text-accent" />
            <Stat label="Bakiye" value={formatPoints(board.viewer.balance)} hint="puan" />
          </section>
        )}
        {board.coupons.length > 0 && (
          <div role="tablist" aria-label="Kupon filtresi" className="match-card inline-flex flex-wrap gap-1 p-1">
            {(
              [
                ["all", "Hepsi"],
                ["pending", "⏳ Bekleyen"],
                ["won", "✅ Kazanan"],
                ["lost", "❌ Kaybeden"],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                role="tab"
                aria-selected={filter === key}
                onClick={() => setFilter(key)}
                className={cn(
                  "rounded-xl px-3 py-1.5 text-sm font-semibold transition-colors",
                  filter === key ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        )}
        {board.coupons.length === 0 ? (
          <div className="match-card p-8 text-center">
            <p className="text-muted-foreground">Henüz tahmin göndermedin.</p>
            <Button asChild className="mt-4">
              <Link to="/">Maçlara git</Link>
            </Button>
          </div>
        ) : (
          <>
            {visible.length === 0 && (
              <p className="match-card p-6 text-center text-muted-foreground">Bu filtrede kupon yok.</p>
            )}
            {pending.length > 0 && (
              <section aria-labelledby="pending-title" className="space-y-3">
                <h2 id="pending-title" className="text-lg">
                  Bekleyenler ({pending.length})
                </h2>
                <ul className="grid gap-3 sm:grid-cols-2">
                  {pending.map((c) => (
                    <CouponCard key={c.id} coupon={c} shareable />
                  ))}
                </ul>
              </section>
            )}
            {done.length > 0 && (
              <section aria-labelledby="done-title" className="space-y-3">
                <h2 id="done-title" className="text-lg">
                  Sonuçlananlar ({done.length})
                </h2>
                <ul className="grid gap-3 sm:grid-cols-2">
                  {done.map((c) => (
                    <CouponCard key={c.id} coupon={c} shareable />
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  );
}

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: string }) {
  return (
    <div className="bg-background/30 p-4">
      <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{label}</p>
      <p className={`font-display text-xl tabular-nums ${tone ?? ""}`}>{value}</p>
      {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
