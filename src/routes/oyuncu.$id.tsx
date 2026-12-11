import { createFileRoute, Link } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Camera } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { AvatarImage } from "@/components/avatar-image";

import { CouponCard } from "@/components/coupon-card";
import { SiteHeader } from "@/components/site-header";
import { getPlayerProfile, uploadAvatar } from "@/lib/bet.functions";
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
  const upload = useServerFn(uploadAvatar);
  const fileRef = useRef<HTMLInputElement>(null);
  const [version, setVersion] = useState<number | undefined>();
  const [busy, setBusy] = useState(false);
  const isSelf = profile?.id === viewer.id;

  async function onFile(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    try {
      const image = await shrinkImage(file);
      const res = await upload({ data: { image } });
      if (res.ok) {
        setVersion(Date.now());
        toast.success("Profil fotoğrafın güncellendi.");
      } else {
        toast.error(res.error);
      }
    } catch {
      toast.error("Bu dosya açılamadı, başka bir fotoğraf dene.");
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }
  return (
    <div className="min-h-screen pb-10">
      <SiteHeader viewer={viewer} />
      <main className="mx-auto max-w-4xl space-y-6 px-4 py-6">
        {!profile ? (
          <p className="match-card p-8 text-center text-muted-foreground">Bu oyuncu bulunamadı.</p>
        ) : (
          <>
            <section className="match-card flex flex-wrap items-center gap-4 p-5">
              <div className="relative">
                <AvatarImage id={profile.id} name={profile.name} version={version} className="size-20 text-3xl" />
                {isSelf && (
                  <>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => fileRef.current?.click()}
                      aria-label="Profil fotoğrafını değiştir"
                      className="absolute -right-1 -bottom-1 grid size-8 place-items-center rounded-full border border-border bg-primary text-primary-foreground shadow disabled:opacity-60"
                    >
                      <Camera className="size-4" />
                    </button>
                    <input
                      ref={fileRef}
                      type="file"
                      accept="image/*"
                      className="hidden"
                      onChange={(e) => void onFile(e.target.files?.[0])}
                    />
                  </>
                )}
              </div>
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

/** Fotoğrafı ortadan kare kırpıp 256 piksele küçültür (webp). */
async function shrinkImage(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, 256, 256);
  return canvas.toDataURL("image/webp", 0.85);
}
