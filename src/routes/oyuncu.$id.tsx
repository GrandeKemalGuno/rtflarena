import { createFileRoute, Link } from "@tanstack/react-router";

import { CouponCard } from "@/components/coupon-card";
import { SiteHeader } from "@/components/site-header";
import { getPlayerProfile } from "@/lib/bet.functions";
import { formatOdd, formatPoints } from "@/lib/format";

export const Route = createFileRoute("/oyuncu/$id")({
  loader: ({ params }) => getPlayerProfile({ data: { id: params.id } }),
  head: () => ({
    meta: [
      { title: "Oyuncu profili — RTFL Arena" },
      { name: "description", content: "RTFL Arena oyuncusunun istatistikleri ve kuponları." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Oyuncu profili — RTFL Arena" },
      { property: "og:description", content: "RTFL Arena oyuncusunun istatistikleri ve kuponları." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: ProfilePage,
});

function ProfilePage() {
  const { viewer, profile } = Route.useLoaderData();
  return (
    <div className="min-h-screen pb-10">
      <SiteHeader viewer={viewer} />
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
        {!profile ? (
          <p className="match-card p-8 text-center text-muted-foreground">Bu oyuncu bulunamadı.</p>
        ) : (
          <>
            <section className="match-card flex flex-wrap items-center gap-4 p-5">
              <span className="grid size-16 place-items-center rounded-full bg-gradient-to-br from-primary to-chart-3 font-display text-2xl text-primary-foreground">
                {profile.name.slice(0, 1).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <h1 className="truncate text-2xl">{profile.name}</h1>
                {profile.badges.length > 0 ? (
                  <div className="mt-1 flex flex-wrap gap-1.5">
                    {profile.badges.map((b) => (
                      <span key={b.icon} className="rounded-full border border-border bg-secondary px-2.5 py-0.5 text-xs">
                        {b.icon} {b.label}
                      </span>
                    ))}
                  </div>
                ) : (
                  <p className="text-sm text-muted-foreground">Henüz rozet yok</p>
                )}
              </div>
            </section>

            <section aria-label="İstatistikler" className="match-card grid grid-cols-2 gap-px overflow-hidden sm:grid-cols-4">
              <Stat label="Bakiye" value={formatPoints(profile.balance)} hint="puan" />
              <Stat
                label="İsabet"
                value={profile.settled > 0 ? `%${Math.round((profile.won / profile.settled) * 100)}` : "—"}
                hint={`${profile.won}/${profile.settled} kupon`}
              />
              <Stat label="En büyük kazanç" value={profile.bestPayout > 0 ? `+${formatPoints(profile.bestPayout)}` : "—"} tone="text-gem" />
              <Stat label="En yüksek oran" value={profile.bestOdd > 0 ? `${formatOdd(profile.bestOdd)}x` : "—"} tone="text-accent" />
            </section>

            <section className="space-y-3">
              <h2 className="text-lg">Kuponları</h2>
              {profile.hidden > 0 && (
                <p className="text-sm text-muted-foreground">
                  🔒 {profile.hidden} kupon, maçları başlayınca görünecek.
                </p>
              )}
              {profile.coupons.length === 0 ? (
                <p className="match-card p-6 text-center text-muted-foreground">Gösterilecek kupon yok.</p>
              ) : (
                <ul className="grid gap-3 sm:grid-cols-2">
                  {profile.coupons.map((c) => (
                    <CouponCard key={c.id} coupon={c} />
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
        <Link to="/puan-durumu" className="inline-block text-sm font-semibold text-primary hover:underline">
          ← Puan Durumu
        </Link>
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
