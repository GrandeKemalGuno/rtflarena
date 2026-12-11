import { createFileRoute, Link } from "@tanstack/react-router";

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
        <Button asChild className="w-full">
          <Link to="/">Sen de tahmin yap</Link>
        </Button>
      </main>
    </div>
  );
}
