import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

import { SiteHeader } from "@/components/site-header";
import { Button } from "@/components/ui/button";
import { getLiveRace, placeLiveBet } from "@/lib/bet.functions";
import { formatPoints } from "@/lib/format";
import { HORSES, placeOdds, RACE_MAX_STAKE, type RaceKind } from "@/lib/horses";
import { LIVE_CYCLE_MS, LIVE_RUN_MS, liveRaceNo, liveStartsAt } from "@/lib/live-race";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/canli-yaris")({
  loader: () => getLiveRace(),
  head: () => ({
    meta: [
      { title: "Canlı at yarışı — RTFL Arena" },
      { name: "description", content: "Her 3 dakikada bir herkesle aynı anda canlı at yarışı." },
      { property: "og:title", content: "Canlı at yarışı — RTFL Arena" },
      { property: "og:description", content: "Her 3 dakikada bir herkesle aynı anda canlı at yarışı." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: LiveRacePage,
});

const LANE_COLORS = ["#ef4444", "#22d3ee", "#facc15", "#a855f7", "#f97316", "#4ade80"];
const BASE_MS = 8000;
const STEP_MS = 500;

/** Herkes aynı yarışı görsün diye rastgelelik yarış numarasından üretilir. */
function seeded(seed: number) {
  let s = seed | 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function mmss(ms: number) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function confetti() {
  const bits = ["🎉", "✨", "🏆", "🎊", "⭐"];
  for (let i = 0; i < 36; i++) {
    const el = document.createElement("span");
    el.textContent = bits[i % bits.length] ?? "🎉";
    el.style.cssText = `position:fixed;top:-30px;left:${Math.random() * 100}vw;font-size:${18 + Math.random() * 18}px;pointer-events:none;z-index:100`;
    document.body.appendChild(el);
    el.animate(
      [
        { transform: "translateY(0) rotate(0deg)", opacity: 1 },
        { transform: `translateY(${window.innerHeight + 60}px) rotate(${Math.random() * 720 - 360}deg)`, opacity: 0.9 },
      ],
      { duration: 2200 + Math.random() * 1800, easing: "ease-in", delay: Math.random() * 500, fill: "forwards" },
    ).onfinish = () => el.remove();
  }
}

function LiveRacePage() {
  const initial = Route.useLoaderData();
  const fetchLive = useServerFn(getLiveRace);
  const bet = useServerFn(placeLiveBet);
  const [data, setData] = useState(initial);
  const offset = useRef(initial.now - Date.now());
  const [clock, setClock] = useState(() => Date.now() + offset.current);
  const [kind, setKind] = useState<RaceKind>("win");
  const [horse, setHorse] = useState<number | null>(null);
  const [stake, setStake] = useState("50");
  const [busy, setBusy] = useState(false);
  const [commentary, setCommentary] = useState("Bahisler açık, atını seç!");
  const runners = useRef<(HTMLDivElement | null)[]>([]);
  const animated = useRef<number | null>(null);
  const leaderTimer = useRef<number | null>(null);
  const shownResults = useRef(new Set<number>());

  const place = useMemo(() => placeOdds(), []);
  const oddOf = (i: number, k: RaceKind) => (k === "win" ? (HORSES[i]?.odd ?? 0) : (place[i] ?? 0));

  const refresh = useCallback(async () => {
    try {
      const res = await fetchLive();
      offset.current = res.now - Date.now();
      setData(res);
    } catch {
      // bağlantı koptuysa bir sonraki denemede düzelir
    }
  }, [fetchLive]);

  // Saat: sunucu saatine göre her çeyrek saniyede güncellenir.
  useEffect(() => {
    const id = window.setInterval(() => setClock(Date.now() + offset.current), 250);
    return () => window.clearInterval(id);
  }, []);
  // Düzenli yenileme (bahisler, oynayanlar, sonuçlar).
  useEffect(() => {
    const id = window.setInterval(() => void refresh(), 5000);
    return () => window.clearInterval(id);
  }, [refresh]);

  const raceNo = liveRaceNo(clock);
  const startsAt = liveStartsAt(raceNo);
  const state = clock < startsAt ? "betting" : clock < startsAt + LIVE_RUN_MS ? "running" : "finished";
  const nextAt = (raceNo + 1) * LIVE_CYCLE_MS;

  // Yarış değişince ya da başlayınca sunucudan güncel veriyi hemen iste.
  useEffect(() => {
    void refresh();
  }, [raceNo, state, refresh]);

  const order = data.raceNo === raceNo ? data.order : null;

  // Yeni yarışta atları başa al.
  useEffect(() => {
    if (state === "betting") {
      runners.current.forEach((el) => el?.getAnimations().forEach((a) => a.cancel()));
      animated.current = null;
      setCommentary("Bahisler açık, atını seç!");
    }
  }, [raceNo, state]);

  // Yarışı oynat: herkes aynı anda, aynı görüntüyü izler.
  useEffect(() => {
    if (!order || state === "betting" || animated.current === raceNo) return;
    animated.current = raceNo;
    const elapsed = clock - startsAt;
    order.forEach((h, rank) => {
      const el = runners.current[h];
      if (!el) return;
      const rand = seeded(raceNo * 31 + h);
      const a = 18 + rand() * 14;
      const b = Math.max(a + 8, 45 + rand() * 18);
      const c = Math.max(b + 6, 72 + rand() * 14);
      const at = (p: number, offset?: number) => ({
        left: `${p}%`,
        transform: `translateX(-${p}%)`,
        ...(offset === undefined ? {} : { offset }),
      });
      const anim = el.animate([at(0), at(a, 0.25), at(b, 0.55), at(c, 0.8), at(100)], {
        duration: BASE_MS + rank * STEP_MS,
        easing: "ease-in-out",
        fill: "forwards",
      });
      anim.currentTime = Math.max(0, elapsed);
    });
    if (state === "running") {
      setCommentary("Yarış başladı! 🏁");
      let leader = -1;
      if (leaderTimer.current) window.clearInterval(leaderTimer.current);
      leaderTimer.current = window.setInterval(() => {
        let best = -1;
        let bestX = -1;
        runners.current.forEach((el, i) => {
          const x = el?.getBoundingClientRect().right ?? -1;
          if (x > bestX) {
            bestX = x;
            best = i;
          }
        });
        if (best !== leader && best >= 0) {
          setCommentary(leader === -1 ? `${HORSES[best]?.name} hızlı çıktı!` : `${HORSES[best]?.name} öne geçti! 🔥`);
          leader = best;
        }
      }, 350);
    }
  }, [order, state, raceNo, clock, startsAt]);

  useEffect(() => {
    if (state === "finished" && leaderTimer.current) {
      window.clearInterval(leaderTimer.current);
      leaderTimer.current = null;
      const w = order?.[0];
      if (w !== undefined) setCommentary(`🏁 Kazanan: ${HORSES[w]?.name}!`);
    }
  }, [state, order]);
  useEffect(
    () => () => {
      if (leaderTimer.current) window.clearInterval(leaderTimer.current);
    },
    [],
  );

  // Sonuçlanan bahisler için bildirim.
  useEffect(() => {
    for (const r of data.settled) {
      if (shownResults.current.has(r.raceNo)) continue;
      shownResults.current.add(r.raceNo);
      if (r.won) {
        toast.success(`🏆 Canlı yarışı bildin! +${formatPoints(r.payout - r.stake)} puan`, { duration: 7000 });
        confetti();
      } else {
        toast(`😢 ${HORSES[r.horse]?.name} bu sefer olmadı, ${formatPoints(r.stake)} puan gitti.`, { duration: 6000 });
      }
    }
  }, [data.settled]);

  const stakeValue = Math.floor(Number(stake));
  const mine = data.raceNo === raceNo ? data.mine : null;
  const canBet = state === "betting" && !mine && !data.viewer.isAdmin;

  async function submit() {
    if (horse === null) {
      toast.error("Önce bir at seç.");
      return;
    }
    if (!Number.isFinite(stakeValue) || stakeValue < 1 || stakeValue > RACE_MAX_STAKE) {
      toast.error(`1 ile ${RACE_MAX_STAKE} arasında bir puan gir.`);
      return;
    }
    setBusy(true);
    try {
      const res = await bet({ data: { horse, stake: stakeValue, kind } });
      if (res.ok) toast.success("Bahsin alındı, bol şans! 🍀");
      else toast.error(res.error);
      await refresh();
    } catch {
      toast.error("Bahis gönderilemedi, tekrar dene.");
    } finally {
      setBusy(false);
    }
  }

  const stateLabel =
    state === "betting"
      ? `Bahisler açık · yarışa ${mmss(startsAt - clock)}`
      : state === "running"
        ? "🔴 CANLI — yarış sürüyor"
        : `Sıradaki yarışın bahisleri ${mmss(nextAt - clock)} sonra açılıyor`;

  const grouped = HORSES.map((_, i) => data.bets.filter((b) => b.horse === i));

  return (
    <div className="min-h-screen pb-10">
      <SiteHeader viewer={data.viewer} />
      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">Her 3 dakikada bir</p>
          <h1 className="text-3xl">🔴 Canlı At Yarışı</h1>
        </div>

        <section aria-label="Pist" className="match-card space-y-2 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <span className="font-semibold">Yarış #{raceNo % 10000}</span>
            <span
              className={cn(
                "rounded-full px-3 py-1 text-xs font-semibold",
                state === "running" ? "animate-pulse bg-red-500/30 text-red-200" : "bg-black/30 text-muted-foreground",
              )}
            >
              {stateLabel}
            </span>
          </div>
          {HORSES.map((h, i) => (
            <div key={h.name} className="flex items-center gap-2">
              <span className="w-6 shrink-0 text-center font-display text-xs text-muted-foreground">{i + 1}</span>
              <div
                className={cn(
                  "relative h-11 flex-1 overflow-hidden rounded-lg bg-black/30",
                  mine?.horse === i && "ring-1 ring-accent/70",
                )}
              >
                <div className="absolute inset-y-0 right-0 w-2 bg-[repeating-linear-gradient(0deg,#fff_0_6px,#111_6px_12px)] opacity-80" />
                <div
                  ref={(el) => {
                    runners.current[i] = el;
                  }}
                  className="absolute top-0 left-0 flex h-full items-center gap-1 text-2xl"
                >
                  <span style={{ transform: "scaleX(-1)", filter: `drop-shadow(0 0 6px ${LANE_COLORS[i]})` }}>🐎</span>
                  <span className="rounded px-1.5 py-0.5 text-[10px] font-bold text-black" style={{ background: LANE_COLORS[i] }}>
                    {h.name}
                  </span>
                </div>
              </div>
            </div>
          ))}
          <p role="status" aria-live="polite" className="rounded-lg bg-black/30 px-3 py-2 text-center text-sm font-semibold">
            🎙️ {commentary}
          </p>
        </section>

        <section className="match-card space-y-4 p-4">
          {data.viewer.isAdmin ? (
            <p className="text-center text-sm text-muted-foreground">Yöneticiler yarışı izleyebilir ama bahis oynayamaz.</p>
          ) : mine ? (
            <p className="text-center text-sm">
              ✅ Bahsin alındı:{" "}
              <span className="font-bold text-accent">
                {HORSES[mine.horse]?.name} · {mine.kind === "win" ? "Birinci" : "İlk üç"} · {formatPoints(mine.stake)} puan
              </span>
              <br />
              <span className="text-muted-foreground">Sonuç yarış bitince otomatik hesaplanır.</span>
            </p>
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
                    disabled={!canBet}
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
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                {HORSES.map((h, i) => (
                  <button
                    key={h.name}
                    type="button"
                    disabled={!canBet}
                    aria-pressed={horse === i}
                    onClick={() => setHorse(i)}
                    className={cn(
                      "flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-left text-sm transition-all disabled:opacity-50",
                      horse === i
                        ? "border-primary bg-primary text-primary-foreground shadow-[0_0_24px_-6px_var(--primary)]"
                        : "border-white/15 bg-white/10 hover:border-primary/70 hover:bg-primary/15",
                    )}
                  >
                    <span className="truncate font-medium">
                      {i + 1}. {h.name}
                    </span>
                    <span className="shrink-0 text-base font-bold tabular-nums">{oddOf(i, kind).toFixed(2)}x</span>
                  </button>
                ))}
              </div>
              <div className="space-y-2">
                <label htmlFor="live-stake" className="text-sm font-semibold">
                  Yatırılacak puan <span className="font-normal text-muted-foreground">(en fazla {RACE_MAX_STAKE})</span>
                </label>
                <input
                  id="live-stake"
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={RACE_MAX_STAKE}
                  value={stake}
                  disabled={!canBet}
                  onChange={(e) => setStake(e.target.value)}
                  className="h-10 w-full rounded-lg border border-border bg-secondary px-3 text-sm"
                />
                <div className="grid grid-cols-4 gap-1.5">
                  {[10, 50, 100].map((v) => (
                    <button
                      key={v}
                      type="button"
                      disabled={!canBet}
                      onClick={() => setStake(String(v))}
                      className="rounded-lg border border-border bg-secondary px-2 py-1.5 text-xs font-semibold hover:border-primary/60 disabled:opacity-60"
                    >
                      {v}
                    </button>
                  ))}
                  <button
                    type="button"
                    disabled={!canBet}
                    onClick={() => setStake(String(Math.max(1, Math.min(RACE_MAX_STAKE, Math.floor(data.viewer.balance)))))}
                    className="rounded-lg border border-accent/50 bg-accent/10 px-2 py-1.5 text-xs font-semibold text-accent disabled:opacity-60"
                  >
                    Max
                  </button>
                </div>
              </div>
              <Button size="lg" className="w-full text-base" disabled={!canBet || busy} onClick={() => void submit()}>
                {state === "betting" ? (busy ? "Gönderiliyor…" : "🎟️ Bahsi oyna") : "Bahisler kapalı"}
              </Button>
              <p className="text-center text-xs text-muted-foreground">
                Her yarışa bir bahis oynanır. Bakiyen: {formatPoints(data.viewer.balance)} puan.
              </p>
            </>
          )}
        </section>

        <section aria-label="Bu yarışa oynayanlar" className="match-card space-y-3 p-4">
          <h2 className="text-lg">👥 Bu yarışa oynayanlar</h2>
          {data.bets.length === 0 ? (
            <p className="text-sm text-muted-foreground">Henüz kimse oynamadı. İlk bahsi sen yap!</p>
          ) : (
            <ul className="space-y-1.5 text-sm">
              {grouped.map((list, i) =>
                list.length === 0 ? null : (
                  <li key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-black/25 px-3 py-1.5">
                    <span className="font-semibold" style={{ color: LANE_COLORS[i] }}>
                      {HORSES[i]?.name}
                    </span>
                    <span className="text-muted-foreground">
                      {list.map((b) => `${b.name}${b.kind === "place" ? " (ilk üç)" : ""}`).join(", ")}
                    </span>
                  </li>
                ),
              )}
            </ul>
          )}
        </section>

        <section aria-label="Önceki yarışlar" className="match-card space-y-2 p-4">
          <h2 className="text-lg">📊 Önceki yarışlar</h2>
          <div className="flex flex-wrap gap-1.5 text-xs">
            {data.history.map((h) => (
              <span key={h.raceNo} className="rounded-full border border-border bg-secondary px-2.5 py-1">
                🏆 {HORSES[h.winner]?.name}
              </span>
            ))}
          </div>
        </section>
      </main>
    </div>
  );
}
