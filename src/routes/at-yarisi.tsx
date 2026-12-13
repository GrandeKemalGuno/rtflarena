import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { SiteHeader } from "@/components/site-header";
import { StadiumTrack, type StadiumHandle } from "@/components/stadium-track";
import { Button } from "@/components/ui/button";
import { getRaceInfo, playRace } from "@/lib/bet.functions";
import { formatPoints } from "@/lib/format";
import { HORSES, placeOdds, RACE_MAX_STAKE, type RaceHistoryItem, type RaceKind } from "@/lib/horses";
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
const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

type Phase = "idle" | "countdown" | "running" | "done";
type Outcome = { won: boolean; winner: number; payout: number; stake: number; kind: RaceKind; horse: number };

/** Kazanan atın üstünden konfeti yağdırır. */
function confetti() {
  const bits = ["🎉", "✨", "🏆", "🎊", "⭐"];
  for (let i = 0; i < 36; i++) {
    const el = document.createElement("span");
    el.textContent = bits[i % bits.length] ?? "🎉";
    el.style.cssText = `position:fixed;top:-30px;left:${Math.random() * 100}vw;font-size:${18 + Math.random() * 18}px;pointer-events:none;z-index:100`;
    document.body.appendChild(el);
    const dur = 2200 + Math.random() * 1800;
    el.animate(
      [
        { transform: "translateY(0) rotate(0deg)", opacity: 1 },
        { transform: `translateY(${window.innerHeight + 60}px) rotate(${Math.random() * 720 - 360}deg)`, opacity: 0.9 },
      ],
      { duration: dur, easing: "ease-in", delay: Math.random() * 500, fill: "forwards" },
    ).onfinish = () => el.remove();
  }
}

function RacePage() {
  const { viewer, history: initialHistory } = Route.useLoaderData();
  const router = useRouter();
  const play = useServerFn(playRace);
  const [kind, setKind] = useState<RaceKind>("win");
  const [horse, setHorse] = useState<number | null>(null);
  const [stake, setStake] = useState("50");
  const [phase, setPhase] = useState<Phase>("idle");
  const [count, setCount] = useState<string | null>(null);
  const [commentary, setCommentary] = useState("Atını seç ve yarışı başlat!");
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [balance, setBalance] = useState(viewer.balance);
  const [history, setHistory] = useState<RaceHistoryItem[]>(initialHistory);
  const track = useRef<StadiumHandle>(null);

  const place = useMemo(() => placeOdds(), []);
  const oddOf = (i: number, k: RaceKind) => (k === "win" ? (HORSES[i]?.odd ?? 0) : (place[i] ?? 0));
  const stakeValue = Math.floor(Number(stake));
  const maxStake = Math.min(RACE_MAX_STAKE, Math.floor(balance));
  const busy = phase === "countdown" || phase === "running";

  /** Son 5 yarıştaki form: ilk üçe girdi mi? */
  function form(i: number): boolean[] {
    return history.slice(0, 5).map((r) => r.o.includes(i));
  }
  /** Son 20 yarıştaki galibiyet sayıları. */
  const wins = useMemo(() => {
    const w = HORSES.map(() => 0);
    for (const r of history) w[r.w] = (w[r.w] ?? 0) + 1;
    return w;
  }, [history]);
  const maxWins = Math.max(1, ...wins);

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
    track.current?.reset();
    setOutcome(null);
    setPhase("countdown");
    try {
      const request = play({ data: { horse, stake: stakeValue, kind } });
      for (const c of ["3", "2", "1", "BAŞLA!"]) {
        setCount(c);
        await sleep(650);
      }
      setCount(null);
      const res = await request;
      if (!res.ok) {
        toast.error(res.error);
        setPhase("idle");
        return;
      }
      setPhase("running");
      await track.current?.start({ order: res.order, seed: Math.floor(Math.random() * 100000) });
      setBalance(res.balance);
      setHistory((prev) => [{ w: res.winner, o: res.order.slice(0, 3) }, ...prev].slice(0, 20));
      setOutcome({ won: res.won, winner: res.winner, payout: res.payout, stake: stakeValue, kind, horse });
      setCommentary(`🏁 Kazanan: ${HORSES[res.winner]?.name}!`);
      setPhase("done");
      if (res.won) {
        confetti();
        toast.success(`🏆 Kazandın! +${formatPoints(res.payout - stakeValue)} puan`);
      }
      void router.invalidate();
    } catch {
      toast.error("Yarış başlatılamadı, tekrar dene.");
      setCount(null);
      setPhase("idle");
    }
  }

  function again() {
    track.current?.reset();
    setOutcome(null);
    setPhase("idle");
    setCommentary("Atını seç ve yarışı başlat!");
  }

  return (
    <div className="min-h-screen pb-10">
      <SiteHeader viewer={{ ...viewer, balance }} />
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">Mini oyun</p>
          <h1 className="text-3xl">🏇 At Yarışı</h1>
        </div>

        <section aria-label="Pist" className="match-card relative space-y-2 p-4">
          {count && (
            <div className="absolute inset-0 z-10 grid place-items-center rounded-[inherit] bg-black/55">
              <span key={count} className="animate-pulse font-display text-6xl text-accent drop-shadow-lg sm:text-7xl">
                {count}
              </span>
            </div>
          )}
          <StadiumTrack ref={track} highlight={horse} onCommentary={setCommentary} />
          <p
            role="status"
            aria-live="polite"
            className="rounded-lg bg-black/30 px-3 py-2 text-center text-sm font-semibold"
          >
            🎙️ {commentary}
          </p>
        </section>

        {outcome && (
          <section className={cn("match-card p-4 text-center", outcome.won && "ring-2 ring-accent")}>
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
                <div role="tablist" aria-label="Bahis türü" className="grid grid-cols-2 gap-1 rounded-xl bg-black/25 p-1">
                  {(
                    [
                      ["win", "🥇 Birinci olur"],
                      ["place", "🏅 İlk üçe girer"],
                    ] as const
                  ).map(([k, label]) => (
                    <button
                      key={k}
                      role="tab"
                      aria-selected={kind === k}
                      disabled={busy}
                      onClick={() => setKind(k)}
                      className={cn(
                        "rounded-lg px-3 py-2 text-sm font-semibold transition-colors disabled:opacity-60",
                        kind === k ? "bg-primary text-primary-foreground" : "text-muted-foreground hover:text-foreground",
                      )}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div>
                  <p className="mb-2 text-sm font-semibold">Atını seç</p>
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {HORSES.map((h, i) => {
                      const f = form(i);
                      return (
                        <button
                          key={h.name}
                          type="button"
                          disabled={busy}
                          aria-pressed={horse === i}
                          onClick={() => setHorse(i)}
                          className={cn(
                            "flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition-all disabled:opacity-60",
                            horse === i
                              ? "border-primary bg-primary text-primary-foreground shadow-[0_0_24px_-6px_var(--primary)]"
                              : "border-white/15 bg-white/10 hover:border-primary/70 hover:bg-primary/15",
                          )}
                        >
                          <span className="min-w-0">
                            <span className="block truncate font-medium">
                              {i + 1}. {h.name}
                            </span>
                            {f.length > 0 && (
                              <span className="text-[11px]" title="Son 5 yarışta ilk üçe girdi mi?">
                                {f.map((ok) => (ok ? "🟢" : "🔴")).join("")}
                              </span>
                            )}
                          </span>
                          <span className="shrink-0 text-base font-bold tabular-nums">{oddOf(i, kind).toFixed(2)}x</span>
                        </button>
                      );
                    })}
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
                    disabled={busy}
                    onChange={(e) => setStake(e.target.value)}
                    className="h-10 w-full rounded-lg border border-border bg-secondary px-3 text-sm"
                  />
                  <div className="grid grid-cols-4 gap-1.5">
                    {[10, 50, 100].map((v) => (
                      <button
                        key={v}
                        type="button"
                        disabled={busy}
                        onClick={() => setStake(String(v))}
                        className="rounded-lg border border-border bg-secondary px-2 py-1.5 text-xs font-semibold hover:border-primary/60 disabled:opacity-60"
                      >
                        {v}
                      </button>
                    ))}
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setStake(String(Math.max(1, maxStake)))}
                      className="rounded-lg border border-accent/50 bg-accent/10 px-2 py-1.5 text-xs font-semibold text-accent disabled:opacity-60"
                    >
                      Max
                    </button>
                  </div>
                </div>
                {horse !== null && stakeValue >= 1 && (
                  <p className="text-center text-sm">
                    Kazanırsan:{" "}
                    <span className="font-bold text-accent">
                      {formatPoints(Math.round(stakeValue * oddOf(horse, kind)))} puan
                    </span>
                  </p>
                )}
                <Button size="lg" className="w-full text-base" disabled={busy} onClick={() => void start()}>
                  {busy ? "Yarış sürüyor…" : "🏁 Yarışı başlat"}
                </Button>
                <p className="text-center text-xs text-muted-foreground">Bakiyen: {formatPoints(balance)} puan.</p>
              </>
            )}
          </section>
        )}

        <section aria-label="Yarış geçmişi" className="match-card space-y-3 p-4">
          <h2 className="text-lg">📊 Son yarışlar</h2>
          {history.length === 0 ? (
            <p className="text-sm text-muted-foreground">Henüz yarış yapılmadı. İlk yarışı sen başlat!</p>
          ) : (
            <>
              <ul className="space-y-1.5 text-sm">
                {history.slice(0, 10).map((r, idx) => (
                  <li key={idx} className="flex flex-wrap items-center gap-x-3 rounded-lg bg-black/25 px-3 py-1.5">
                    <span className="font-semibold text-accent">🏆 {HORSES[r.w]?.name}</span>
                    <span className="text-xs text-muted-foreground">
                      2. {HORSES[r.o[1] ?? 0]?.name} · 3. {HORSES[r.o[2] ?? 0]?.name}
                    </span>
                  </li>
                ))}
              </ul>
              <div className="space-y-1.5">
                <p className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                  Son {history.length} yarışta galibiyetler
                </p>
                {HORSES.map((h, i) => (
                  <div key={h.name} className="flex items-center gap-2 text-xs">
                    <span className="w-28 shrink-0 truncate">{h.name}</span>
                    <span className="h-2 flex-1 overflow-hidden rounded-full bg-black/30">
                      <span
                        className="block h-full rounded-full"
                        style={{ width: `${((wins[i] ?? 0) / maxWins) * 100}%`, background: LANE_COLORS[i] }}
                      />
                    </span>
                    <span className="w-5 text-right tabular-nums">{wins[i] ?? 0}</span>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      </main>
    </div>
  );
}
