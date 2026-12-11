import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useRef, useState } from "react";
import { toast } from "sonner";

import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { getRaceInfo, playRace } from "@/lib/bet.functions";
import { formatPoints } from "@/lib/format";
import { HORSES, RACE_MAX_STAKE } from "@/lib/horses";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/at-yarisi")({
  loader: () => getRaceInfo(),
  head: () => ({
    meta: [
      { title: "At yarışı — RTFL Arena" },
      { name: "description", content: "Atını seç, puanını yatır, yarışı izle." },
      { property: "og:title", content: "At yarışı — RTFL Arena" },
      { property: "og:description", content: "Atını seç, puanını yatır, yarışı izle." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: RacePage,
});

const LANE_COLORS = ["#ef4444", "#22d3ee", "#facc15", "#a855f7", "#f97316", "#4ade80"];
const BASE_MS = 6000;

type Outcome = { won: boolean; winner: number; payout: number; stake: number };

function RacePage() {
  const { viewer } = Route.useLoaderData();
  const router = useRouter();
  const play = useServerFn(playRace);
  const [horse, setHorse] = useState<number | null>(null);
  const [stake, setStake] = useState("50");
  const [running, setRunning] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [balance, setBalance] = useState(viewer.balance);
  const runners = useRef<(HTMLDivElement | null)[]>([]);

  const stakeValue = Math.floor(Number(stake));
  const maxStake = Math.min(RACE_MAX_STAKE, Math.floor(balance));

  async function start() {
    if (horse === null) {
      toast.error("Önce bir at seç.");
      return;
    }
    if (!Number.isFinite(stakeValue) || stakeValue < 1) {
      toast.error("Yatıracağın puanı gir.");
      return;
    }
    if (stakeValue > RACE_MAX_STAKE) {
      toast.error(`En fazla ${RACE_MAX_STAKE} puan yatırabilirsin.`);
      return;
    }
    if (stakeValue > balance) {
      toast.error("Puanın yetmiyor.");
      return;
    }
    setRunning(true);
    setOutcome(null);
    try {
      const res = await play({ data: { horse, stake: stakeValue } });
      if (!res.ok) {
        toast.error(res.error);
        setRunning(false);
        return;
      }
      // Her at kendi hızında koşar; bitiş sırası sunucunun belirlediği sırayla aynıdır.
      res.order.forEach((h, rank) => {
        const el = runners.current[h];
        if (!el) return;
        const a = 18 + Math.random() * 14;
        const b = Math.max(a + 8, 45 + Math.random() * 18);
        const c = Math.max(b + 6, 72 + Math.random() * 14);
        const at = (p: number, offset?: number) => ({
          left: `${p}%`,
          transform: `translateX(-${p}%)`,
          ...(offset === undefined ? {} : { offset }),
        });
        el.animate([at(0), at(a, 0.25), at(b, 0.55), at(c, 0.8), at(100)], {
          duration: BASE_MS + rank * 450,
          easing: "ease-in-out",
          fill: "forwards",
        });
      });
      window.setTimeout(() => {
        setBalance(res.balance);
        setOutcome({ won: res.won, winner: res.winner, payout: res.payout, stake: stakeValue });
        setRunning(false);
        if (res.won) toast.success(`🏆 Kazandın! +${formatPoints(res.payout - stakeValue)} puan`);
        void router.invalidate();
      }, BASE_MS + 5 * 450 + 200);
    } catch {
      toast.error("Yarış başlatılamadı, tekrar dene.");
      setRunning(false);
    }
  }

  function again() {
    runners.current.forEach((el) => el?.getAnimations().forEach((an) => an.cancel()));
    setOutcome(null);
  }

  return (
    <div className="min-h-screen pb-10">
      <SiteHeader viewer={{ ...viewer, balance }} />
      <main className="mx-auto max-w-3xl space-y-6 px-4 py-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">Mini oyun</p>
          <h1 className="text-3xl">🏇 At Yarışı</h1>
        </div>

        <section aria-label="Pist" className="match-card space-y-2 p-4">
          {HORSES.map((h, i) => (
            <div key={h.name} className="flex items-center gap-2">
              <span
                className={cn(
                  "w-6 shrink-0 text-center font-display text-xs",
                  horse === i ? "text-accent" : "text-muted-foreground",
                )}
              >
                {i + 1}
              </span>
              <div className="relative h-11 flex-1 overflow-hidden rounded-lg bg-black/30">
                <div className="absolute inset-y-0 right-0 w-2 bg-[repeating-linear-gradient(0deg,#fff_0_6px,#111_6px_12px)] opacity-80" />
                <div
                  ref={(el) => {
                    runners.current[i] = el;
                  }}
                  className="absolute top-0 left-0 flex h-full items-center gap-1 text-2xl"
                >
                  <span style={{ transform: "scaleX(-1)", filter: `drop-shadow(0 0 6px ${LANE_COLORS[i]})` }}>🐎</span>
                  <span
                    className="rounded px-1.5 py-0.5 text-[10px] font-bold text-black"
                    style={{ background: LANE_COLORS[i] }}
                  >
                    {h.name}
                  </span>
                </div>
              </div>
            </div>
          ))}
        </section>

        {outcome && (
          <section
            className={cn(
              "match-card p-4 text-center",
              outcome.won ? "ring-2 ring-accent" : "",
            )}
          >
            <p className="text-lg">
              🏁 Kazanan: <span className="font-bold text-accent">{HORSES[outcome.winner]?.name}</span>
            </p>
            <p className={cn("mt-1 text-sm", outcome.won ? "text-gem" : "text-destructive")}>
              {outcome.won
                ? `Tebrikler! ${formatPoints(outcome.payout)} puan kazandın (net +${formatPoints(outcome.payout - outcome.stake)}).`
                : `Bu sefer olmadı, ${formatPoints(outcome.stake)} puan gitti.`}
            </p>
            <Button className="mt-3" onClick={again}>
              Yeni yarış
            </Button>
          </section>
        )}

        {!outcome && (
          <section className="match-card space-y-4 p-4">
            {viewer.isAdmin ? (
              <p className="text-center text-sm text-muted-foreground">Yöneticiler yarışa katılamaz.</p>
            ) : (
              <>
                <div>
                  <p className="mb-2 text-sm font-semibold">Atını seç</p>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                    {HORSES.map((h, i) => (
                      <button
                        key={h.name}
                        type="button"
                        disabled={running}
                        aria-pressed={horse === i}
                        onClick={() => setHorse(i)}
                        className={cn(
                          "flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition-all disabled:opacity-60",
                          horse === i
                            ? "border-primary bg-primary text-primary-foreground shadow-[0_0_24px_-6px_var(--primary)]"
                            : "border-white/15 bg-white/10 hover:border-primary/70 hover:bg-primary/15",
                        )}
                      >
                        <span className="truncate font-medium">
                          {i + 1}. {h.name}
                        </span>
                        <span className="shrink-0 text-base font-bold tabular-nums">{h.odd}x</span>
                      </button>
                    ))}
                  </div>
                </div>
                <div className="space-y-2">
                  <label htmlFor="race-stake" className="text-sm font-semibold">
                    Yatırılacak puan <span className="font-normal text-muted-foreground">(en fazla {RACE_MAX_STAKE})</span>
                  </label>
                  <input
                    id="race-stake"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    max={RACE_MAX_STAKE}
                    value={stake}
                    disabled={running}
                    onChange={(e) => setStake(e.target.value)}
                    className="h-10 w-full rounded-lg border border-border bg-secondary px-3 text-sm"
                  />
                  <div className="grid grid-cols-4 gap-1.5">
                    {[10, 50, 100].map((v) => (
                      <button
                        key={v}
                        type="button"
                        disabled={running}
                        onClick={() => setStake(String(v))}
                        className="rounded-lg border border-border bg-secondary px-2 py-1.5 text-xs font-semibold hover:border-primary/60 disabled:opacity-60"
                      >
                        {v}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={running}
                      onClick={() => setStake(String(Math.max(1, maxStake)))}
                      className="rounded-lg border border-accent/50 bg-accent/10 px-2 py-1.5 text-xs font-semibold text-accent disabled:opacity-60"
                    >
                      Max
                    </button>
                  </div>
                </div>
                <Button size="lg" className="w-full text-base" disabled={running} onClick={() => void start()}>
                  {running ? "Yarış sürüyor…" : "🏁 Yarışı başlat"}
                </Button>
                <p className="text-center text-xs text-muted-foreground">
                  Atını bulursan yatırdığın puan x oran kadar kazanırsın. Bakiyen: {formatPoints(balance)} puan.
                </p>
              </>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
