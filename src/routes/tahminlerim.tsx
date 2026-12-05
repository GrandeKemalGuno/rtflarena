import { createFileRoute, Link } from "@tanstack/react-router";

import { CouponCard } from "@/components/coupon-card";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { getBoard } from "@/lib/bet.functions";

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
  const pending = board.coupons.filter((c) => c.status === "pending");
  const done = board.coupons.filter((c) => c.status !== "pending");

  return (
    <div className="min-h-screen pb-10">
      <SiteHeader viewer={board.viewer} />
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
        <div className="flex items-center gap-3">
          <h1 className="text-2xl text-accent">Tahminlerim</h1>
          <span className="h-px flex-1 bg-gradient-to-r from-accent/60 to-transparent" />
          {board.coupons.length > 0 && (
            <span className="rounded-full border border-accent/40 px-2.5 py-0.5 text-xs font-semibold text-accent">
              {board.coupons.length} tahmin
            </span>
          )}
        </div>
        {board.coupons.length === 0 ? (
          <div className="rounded-lg border border-dashed border-border p-8 text-center">
            <p className="text-muted-foreground">Henüz tahmin göndermedin.</p>
            <Button asChild className="mt-4">
              <Link to="/">Maçlara git</Link>
            </Button>
          </div>
        ) : (
          <>
            {pending.length > 0 && (
              <section aria-labelledby="pending-title" className="space-y-3">
                <h2 id="pending-title" className="text-lg">
                  Bekleyenler ({pending.length})
                </h2>
                <ul className="grid gap-3 sm:grid-cols-2">
                  {pending.map((c) => (
                    <CouponCard key={c.id} coupon={c} />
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
                    <CouponCard key={c.id} coupon={c} />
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
