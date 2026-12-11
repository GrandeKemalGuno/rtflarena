import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";

import { CouponCard } from "@/components/coupon-card";
import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { getSharedCoupon } from "@/lib/bet.functions";

export const Route = createFileRoute("/kupon/$id")({
  loader: ({ params }) => getSharedCoupon({ data: { id: params.id } }),
  head: () => ({
    meta: [
      { title: "Paylaşılan kupon — RTFL Arena" },
      { name: "description", content: "Bir RTFL Arena oyuncusunun paylaştığı tahmin kuponu." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "RTFL Arena kuponu" },
      { property: "og:description", content: "Arkadaşının oynadığı maçlara göz at." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: SharedCouponPage,
});

function SharedCouponPage() {
  const { viewer, coupon, playerName } = Route.useLoaderData();
  const navigate = useNavigate();
  const isOwn = coupon && playerName === viewer.name;

  function playToo() {
    if (!coupon) return;
    const picks = coupon.selections.filter((s) => s.matchId).map((s) => ({ matchId: s.matchId, key: s.marketKey }));
    sessionStorage.setItem("rtfl-import-slip", JSON.stringify(picks));
    void navigate({ to: "/" });
  }
  return (
    <div className="min-h-screen pb-10">
      <SiteHeader viewer={viewer} />
      <main className="mx-auto max-w-md space-y-5 px-4 py-6">
        {coupon ? (
          <>
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-primary">Paylaşılan kupon</p>
              <h1 className="text-2xl">{playerName}</h1>
            </div>
            <ul>
              <CouponCard coupon={coupon} />
            </ul>
          </>
        ) : (
          <p className="match-card p-8 text-center text-muted-foreground">Bu kupon bulunamadı.</p>
        )}
        {coupon && !isOwn && !viewer.isAdmin ? (
          <Button size="lg" className="w-full" onClick={playToo}>
            🎫 Bu kuponu sen de oyna
          </Button>
        ) : (
          <Button asChild className="w-full">
            <Link to="/">Maçlara git</Link>
          </Button>
        )}
      </main>
    </div>
  );
}
