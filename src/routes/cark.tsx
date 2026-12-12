import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { getSpinStatus, spinWheel, WHEEL_PRIZES } from "@/lib/bet.functions";
import { formatPoints } from "@/lib/format";
import { nextMilestone } from "@/lib/streak";

export const Route = createFileRoute("/cark")({
  loader: () => getSpinStatus(),
  head: () => ({
    meta: [
      { title: "Günlük çark — RTFL Arena" },
      { name: "description", content: "Her gün bir kez çarkı çevir, bedava puan kazan." },
      { property: "og:title", content: "Günlük çark — RTFL Arena" },
      { property: "og:description", content: "Her gün bir kez çarkı çevir, bedava puan kazan." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: WheelPage,
});

const SLICE = 360 / WHEEL_PRIZES.length;
const COLORS = ["#7f1d1d", "#155e75", "#991b1b", "#6b21a8", "#7f1d1d", "#155e75", "#991b1b", "#a16207"];

function Wheel({ rotation, spinning }: { rotation: number; spinning: boolean }) {
  const r = 150;
  return (
    <div className="relative mx-auto aspect-square w-full max-w-[340px]">
      <div className="absolute top-[-6px] left-1/2 z-10 -translate-x-1/2 text-4xl drop-shadow-lg" aria-hidden>
        ▼
      </div>
      <svg
        viewBox="-160 -160 320 320"
        className="size-full drop-shadow-[0_0_40px_rgba(239,68,68,0.35)]"
        style={{
          transform: `rotate(${rotation}deg)`,
          transition: spinning ? "transform 4.5s cubic-bezier(0.17, 0.67, 0.12, 1)" : "none",
        }}
        role="img"
        aria-label="Şans çarkı"
      >
        <circle r={158} fill="#fbbf24" />
        {WHEEL_PRIZES.map((p, i) => {
          const a0 = ((i * SLICE - 90 - SLICE / 2) * Math.PI) / 180;
          const a1 = (((i + 1) * SLICE - 90 - SLICE / 2) * Math.PI) / 180;
          const mid = ((i * SLICE - 90) * Math.PI) / 180;
          return (
            <g key={i}>
              <path
                d={`M0 0 L${r * Math.cos(a0)} ${r * Math.sin(a0)} A${r} ${r} 0 0 1 ${r * Math.cos(a1)} ${r * Math.sin(a1)} Z`}
                fill={COLORS[i]}
                stroke="#fde68a"
                strokeWidth={2}
              />
              <text
                x={100 * Math.cos(mid)}
                y={100 * Math.sin(mid)}
                fill="white"
                fontSize={p >= 1000 ? 20 : 22}
                fontWeight={800}
                textAnchor="middle"
                dominantBaseline="middle"
                transform={`rotate(${i * SLICE} ${100 * Math.cos(mid)} ${100 * Math.sin(mid)})`}
              >
                {p}
              </text>
            </g>
          );
        })}
        <circle r={34} fill="#0f172a" stroke="#fbbf24" strokeWidth={4} />
      </svg>
      <img
        src="/logo.png"
        alt=""
        className="pointer-events-none absolute top-1/2 left-1/2 size-16 -translate-x-1/2 -translate-y-1/2"
      />
    </div>
  );
}

function useCountdown(target: string) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const ms = Math.max(0, new Date(target).getTime() - now);
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  const s = Math.floor((ms % 60_000) / 1000);
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

function WheelPage() {
  const status = Route.useLoaderData();
  const router = useRouter();
  const spin = useServerFn(spinWheel);
  const [rotation, setRotation] = useState(0);
  const [spinning, setSpinning] = useState(false);
  const [result, setResult] = useState<number | null>(status.prize);
  const [spun, setSpun] = useState(status.spun);
  const [nextReset, setNextReset] = useState(status.nextReset);
  const [streak, setStreak] = useState(status.streak);
  const milestone = nextMilestone(streak);
  const left = useCountdown(nextReset);

  async function onSpin() {
    setSpinning(true);
    try {
      const res = await spin();
      if (!res.ok) {
        toast.error(res.error);
        setSpinning(false);
        setSpun(true);
        return;
      }
      // Kazanılan dilim üstteki oka gelecek şekilde en az 6 tur döndür.
      const target = 360 * 6 + (360 - res.index * SLICE);
      setRotation((r) => r - (r % 360) + target);
      window.setTimeout(() => {
        setSpinning(false);
        setSpun(true);
        setResult(res.prize);
        setNextReset(res.nextReset);
        setStreak(res.streak);
        toast.success(`🎉 ${formatPoints(res.prize)} puan kazandın!`);
        if (res.bonus > 0) {
          toast.success(`🔥 ${res.streak}. gün serisi! +${formatPoints(res.bonus)} bonus puan`, { duration: 6000 });
        }
        void router.invalidate();
      }, 4700);
    } catch {
      toast.error("Çark çevrilemedi, tekrar dene.");
      setSpinning(false);
    }
  }

  return (
    <div className="min-h-screen pb-10">
      <SiteHeader viewer={status.viewer} />
      <main className="mx-auto max-w-md space-y-6 px-4 py-6 text-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">Her gün bedava puan</p>
          <h1 className="text-3xl">🎡 Günlük Çark</h1>
        </div>
        {!status.viewer.isAdmin && (
          <section className="match-card flex items-center justify-between gap-3 p-4 text-left">
            <div>
              <p className="text-lg font-bold">
                🔥 {streak} günlük seri
              </p>
              <p className="text-xs text-muted-foreground">
                {milestone.inSpins === 1
                  ? `${spun ? "Yarın" : "Bugün"} çevirirsen +${formatPoints(milestone.amount)} bonus`
                  : `${milestone.inSpins} gün üst üste çevirirsen +${formatPoints(milestone.amount)} bonus`}
              </p>
            </div>
            <div className="flex gap-1.5 text-center text-[11px]">
              {[3, 5, 7].map((d) => (
                <span
                  key={d}
                  className={`rounded-lg border px-2 py-1 ${((streak - 1) % 7) + 1 >= d && streak > 0 ? "border-accent bg-accent/15 text-accent" : "border-border text-muted-foreground"}`}
                >
                  {d}. gün
                  <br />+{d === 3 ? 100 : d === 5 ? 250 : 500}
                </span>
              ))}
            </div>
          </section>
        )}
        <section className="match-card space-y-6 p-6">
          <Wheel rotation={rotation} spinning={spinning} />
          {status.viewer.isAdmin ? (
            <p className="text-sm text-muted-foreground">Yöneticiler çark çeviremez.</p>
          ) : spun && !spinning ? (
            <div className="space-y-1">
              {result !== null && (
                <p className="text-lg">
                  Bugün <span className="font-bold text-accent">{formatPoints(result)} puan</span> kazandın!
                </p>
              )}
              <p className="text-sm text-muted-foreground">
                Sonraki çevirme: <span className="font-mono font-semibold text-foreground">{left}</span>
              </p>
            </div>
          ) : (
            <Button size="lg" className="w-full text-base" disabled={spinning} onClick={() => void onSpin()}>
              {spinning ? "Dönüyor…" : "Çarkı çevir!"}
            </Button>
          )}
        </section>
        <p className="text-xs text-muted-foreground">
          Çark her gün gece 00:00'da (Türkiye saati) yenilenir. Ödüller: 10 ile 1000 puan arası.
        </p>
      </main>
    </div>
  );
}
