import { createFileRoute } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { FootballPitch } from "@/components/football-pitch";
import { SiteHeader } from "@/components/site-header";
import { TeamLogo } from "@/components/team-logo";
import { Button } from "@/components/ui/button";
import { getVirtualRound, placeVirtualBets } from "@/lib/bet.functions";
import { formatOdd, formatPoints } from "@/lib/format";
import {
  marketLabel,
  VF_CYCLE_MS,
  VF_MARKETS,
  VF_MAX_SELECTIONS,
  VF_MAX_STAKE,
  VF_PLAY_MS,
  vfRound,
  vfStartsAt,
  type MarketKey,
  type VfFixture,
} from "@/lib/vfootball";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/sanal-futbol")({
  loader: () => getVirtualRound(),
  head: () => ({
    meta: [
      { title: "Sanal futbol — RTFL Arena" },
      { name: "description", content: "Her dakika 3 sanal maç: tahmin et, maçı sahada izle." },
      { property: "og:title", content: "Sanal futbol — RTFL Arena" },
      { property: "og:description", content: "Her dakika 3 sanal maç: tahmin et, maçı sahada izle." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: VirtualFootballPage,
});

const secs = (ms: number) => Math.max(0, Math.ceil(ms / 1000));

function Strength({ home, away }: { home: number; away: number }) {
  const total = Math.max(1, home + away);
  return (
    <div className="mt-1 flex items-center gap-2 text-[10px] text-muted-foreground" title="Takım güçleri">
      <span className="w-6 text-right tabular-nums">{home}</span>
      <span className="flex h-1.5 flex-1 overflow-hidden rounded-full bg-black/30">
        <span className="bg-primary" style={{ width: `${(home / total) * 100}%` }} />
        <span className="bg-accent" style={{ width: `${(away / total) * 100}%` }} />
      </span>
      <span className="w-6 tabular-nums">{away}</span>
    </div>
  );
}

function VirtualFootballPage() {
  const initial = Route.useLoaderData();
  const fetchRound = useServerFn(getVirtualRound);
  const placeBets = useServerFn(placeVirtualBets);
  const [data, setData] = useState(initial);
  const offset = useRef(initial.now - Date.now());
  const [clock, setClock] = useState(() => Date.now() + offset.current);
  const [selected, setSelected] = useState<{ m: number; key: MarketKey }[]>([]);
  const [stake, setStake] = useState("50");
  const [busy, setBusy] = useState(false);
  const [watch, setWatch] = useState(0);
  const shown = useRef(new Set<string>());

  const refresh = useCallback(async () => {
    try {
      const res = await fetchRound();
      offset.current = res.now - Date.now();
      setData(res);
    } catch {
      // bir sonraki denemede düzelir
    }
  }, [fetchRound]);

  useEffect(() => {
    const id = window.setInterval(() => setClock(Date.now() + offset.current), 250);
    return () => window.clearInterval(id);
  }, []);
  useEffect(() => {
    const id = window.setInterval(() => void refresh(), 4000);
    return () => window.clearInterval(id);
  }, [refresh]);

  const round = vfRound(clock);
  const startsAt = vfStartsAt(round);
  const state = clock < startsAt ? "betting" : clock < startsAt + VF_PLAY_MS ? "playing" : "finished";
  const nextAt = (round + 1) * VF_CYCLE_MS;

  // Tur ya da evre değişince sunucudan güncel veriyi iste (sonuçlar açılır, bahisler sonuçlanır).
  useEffect(() => {
    void refresh();
    if (state === "betting") setSelected([]);
  }, [round, state, refresh]);

  const sameRound = data.round === round;
  const fixtures: VfFixture[] = sameRound ? data.fixtures : [];
  const mine = sameRound ? data.mine : [];

  const minuteFor = useCallback(() => {
    const t = Date.now() + offset.current;
    return Math.min(90, Math.max(0, ((t - startsAt) / VF_PLAY_MS) * 90));
  }, [startsAt]);

  useEffect(() => {
    for (const r of data.settled) {
      const id = `${r.round}-${r.m}-${r.key}-${r.stake}`;
      if (shown.current.has(id)) continue;
      shown.current.add(id);
      const label = `${r.home} ${r.hs}-${r.as} ${r.away} · ${marketLabel(r.key)}`;
      if (r.won) toast.success(`✅ ${label} tuttu! +${formatPoints(r.payout - r.stake)} puan`, { duration: 7000 });
      else toast(`❌ ${label} yattı`, { duration: 5000 });
    }
  }, [data.settled]);

  const stakeValue = Math.floor(Number(stake));
  const canBet = state === "betting" && !data.viewer.isAdmin && fixtures.length > 0;
  const total = Math.max(0, stakeValue) * selected.length;
  const playedKeys = new Set(mine.map((b) => `${b.m}:${b.key}`));

  function toggle(m: number, key: MarketKey) {
    setSelected((prev) => {
      const exists = prev.some((s) => s.m === m && s.key === key);
      if (exists) return prev.filter((s) => !(s.m === m && s.key === key));
      if (prev.length >= VF_MAX_SELECTIONS) {
        toast.error(`En fazla ${VF_MAX_SELECTIONS} seçim yapabilirsin.`);
        return prev;
      }
      return [...prev, { m, key }];
    });
  }

  async function submit() {
    if (selected.length === 0) {
      toast.error("Önce bir seçim yap.");
      return;
    }
    if (!Number.isFinite(stakeValue) || stakeValue < 1 || stakeValue > VF_MAX_STAKE) {
      toast.error(`Her bahis için 1 ile ${VF_MAX_STAKE} arasında puan gir.`);
      return;
    }
    if (total > data.viewer.balance) {
      toast.error("Puanın yetmiyor.");
      return;
    }
    setBusy(true);
    try {
      const res = await placeBets({ data: { stake: stakeValue, selections: selected } });
      if (res.ok) {
        toast.success(`🎟️ ${res.count} bahis alındı, bol şans!`);
        setSelected([]);
      } else {
        toast.error(res.error);
      }
      await refresh();
    } catch {
      toast.error("Bahis gönderilemedi, tekrar dene.");
    } finally {
      setBusy(false);
    }
  }

  const watched = fixtures[Math.min(watch, Math.max(0, fixtures.length - 1))];
  const scoreAt = (f: VfFixture, side: "h" | "a") => () =>
    f.result ? f.result.events.filter((e) => e.side === side && e.min <= minuteFor()).length : 0;

  const stateLabel =
    state === "betting"
      ? `Bahisler açık · maçlara ${secs(startsAt - clock)} sn`
      : state === "playing"
        ? "🔴 CANLI — maçlar oynanıyor"
        : `Sonuçlar · yeni tur ${secs(nextAt - clock)} sn sonra`;

  return (
    <div className="min-h-screen pb-10">
      <SiteHeader viewer={data.viewer} />
      <main className="mx-auto max-w-5xl space-y-5 px-4 py-6">
        <div>
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">Her dakika yeni maçlar</p>
          <h1 className="text-3xl">⚽ Sanal Futbol</h1>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-semibold">Tur #{round % 100000}</span>
          <span
            className={cn(
              "rounded-full px-3 py-1 text-xs font-semibold",
              state === "playing" ? "animate-pulse bg-red-500/30 text-red-200" : "bg-black/30 text-muted-foreground",
            )}
          >
            {stateLabel}
          </span>
        </div>

        {fixtures.length === 0 ? (
          <p className="match-card p-8 text-center text-muted-foreground">
            {sameRound ? "Sanal maç için en az 2 takım gerekiyor. Yönetimden takım ekle." : "Maçlar hazırlanıyor…"}
          </p>
        ) : (
          <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
            <div className="space-y-4">
              {/* Saha */}
              {watched && (
                <section className="match-card space-y-2 p-3" aria-label="Saha">
                  <div className="flex items-center justify-between gap-2 text-sm">
                    <span className="truncate font-semibold">
                      {watched.home.name} – {watched.away.name}
                    </span>
                    <span className="text-xs text-muted-foreground">Sahada izlenen maç</span>
                  </div>
                  <FootballPitch
                    key={`${round}-${watched.m}-${watched.result ? "r" : "w"}`}
                    seed={watched.result?.seed ?? 1}
                    events={watched.result?.events ?? []}
                    strongHome={Math.min(0.8, Math.max(0.2, watched.home.rating / (watched.home.rating + watched.away.rating)))}
                    homeId={watched.home.id}
                    awayId={watched.away.id}
                    homePlayers={watched.home.players}
                    awayPlayers={watched.away.players}
                    minute={watched.result ? minuteFor : () => 0}
                    hs={scoreAt(watched, "h")}
                    as={scoreAt(watched, "a")}
                  />
                </section>
              )}

              {/* Maçlar */}
              {fixtures.map((f) => {
                const min = Math.floor(minuteFor());
                const hs = f.result ? f.result.events.filter((e) => e.side === "h" && e.min <= minuteFor()).length : null;
                const as = f.result ? f.result.events.filter((e) => e.side === "a" && e.min <= minuteFor()).length : null;
                return (
                  <article key={f.m} className={cn("match-card match-red overflow-hidden", watch === f.m && "ring-1 ring-primary/60")}>
                    <button
                      type="button"
                      onClick={() => setWatch(f.m)}
                      className="grid w-full grid-cols-[1fr_auto_1fr] items-center gap-3 px-4 py-4 text-center"
                      aria-label={`${f.home.name} ${f.away.name} maçını sahada izle`}
                    >
                      <span className="flex min-w-0 flex-col items-center gap-1.5">
                        <TeamLogo name={f.home.name} logo={f.home.logo} className="size-12" />
                        <span className="w-full truncate text-sm font-semibold">{f.home.name}</span>
                      </span>
                      <span className="min-w-20">
                        {f.result && state !== "betting" ? (
                          <>
                            <span className="block font-display text-3xl tabular-nums">
                              {hs}-{as}
                            </span>
                            <span className="text-xs font-semibold text-accent">
                              {state === "finished" ? "MS" : `${Math.min(90, min)}'`}
                            </span>
                          </>
                        ) : (
                          <span className="font-display text-2xl text-muted-foreground">VS</span>
                        )}
                      </span>
                      <span className="flex min-w-0 flex-col items-center gap-1.5">
                        <TeamLogo name={f.away.name} logo={f.away.logo} className="size-12" />
                        <span className="w-full truncate text-sm font-semibold">{f.away.name}</span>
                      </span>
                    </button>
                    <div className="px-4">
                      <Strength home={f.home.rating} away={f.away.rating} />
                    </div>
                    <div className="grid gap-3 border-t border-border bg-background/30 p-4 sm:grid-cols-2">
                      {VF_MARKETS.map((mk) => (
                        <div key={mk.id} className={mk.id === "ms" ? "sm:col-span-2" : undefined}>
                          <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                            {mk.title}
                          </p>
                          <div className="flex gap-2">
                            {mk.options.map((o) => {
                              const active = selected.some((s) => s.m === f.m && s.key === o.key);
                              const played = playedKeys.has(`${f.m}:${o.key}`);
                              return (
                                <button
                                  key={o.key}
                                  type="button"
                                  disabled={!canBet || played}
                                  aria-pressed={active}
                                  onClick={() => toggle(f.m, o.key)}
                                  className={cn(
                                    "flex flex-1 items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-sm transition-all disabled:cursor-not-allowed disabled:opacity-60",
                                    active
                                      ? "border-primary bg-primary text-primary-foreground shadow-[0_0_24px_-6px_var(--primary)]"
                                      : played
                                        ? "border-accent/60 bg-accent/10"
                                        : "border-white/15 bg-white/10 hover:-translate-y-0.5 hover:border-primary/70 hover:bg-primary/15",
                                  )}
                                >
                                  <span className="text-xs font-medium">{played ? `✓ ${o.label}` : o.label}</span>
                                  <span className="text-base font-bold tabular-nums">{formatOdd(f.odds[o.key])}x</span>
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Kupon */}
            <aside className="space-y-4">
              <section className="match-card space-y-3 p-4 lg:sticky lg:top-4">
                <h2 className="text-lg">🎟️ Kuponun</h2>
                {data.viewer.isAdmin ? (
                  <p className="text-sm text-muted-foreground">Yöneticiler izleyebilir ama bahis oynayamaz.</p>
                ) : (
                  <>
                    {selected.length === 0 ? (
                      <p className="text-sm text-muted-foreground">Oran butonlarına dokunarak seçim yap.</p>
                    ) : (
                      <ul className="space-y-1.5 text-sm">
                        {selected.map((s) => {
                          const f = fixtures[s.m];
                          return (
                            <li key={`${s.m}${s.key}`} className="flex justify-between gap-2 rounded-lg bg-secondary px-3 py-2">
                              <span className="min-w-0 truncate">
                                {f?.home.name}–{f?.away.name}
                                <span className="text-muted-foreground"> · {marketLabel(s.key)}</span>
                              </span>
                              <span className="shrink-0 font-semibold">{f ? formatOdd(f.odds[s.key]) : ""}x</span>
                            </li>
                          );
                        })}
                      </ul>
                    )}
                    <div className="space-y-2">
                      <label htmlFor="vf-stake" className="text-sm font-semibold">
                        Her bahis için puan <span className="font-normal text-muted-foreground">(en fazla {VF_MAX_STAKE})</span>
                      </label>
                      <input
                        id="vf-stake"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={VF_MAX_STAKE}
                        value={stake}
                        onChange={(e) => setStake(e.target.value)}
                        disabled={!canBet}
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
                          onClick={() => setStake(String(VF_MAX_STAKE))}
                          className="rounded-lg border border-accent/50 bg-accent/10 px-2 py-1.5 text-xs font-semibold text-accent disabled:opacity-60"
                        >
                          Max
                        </button>
                      </div>
                    </div>
                    {selected.length > 0 && (
                      <p className="text-center text-sm">
                        Toplam: <span className="font-bold text-accent">{formatPoints(total)} puan</span>
                      </p>
                    )}
                    <Button className="w-full" size="lg" disabled={!canBet || busy || selected.length === 0} onClick={() => void submit()}>
                      {state !== "betting" ? "Bahisler kapalı" : busy ? "Gönderiliyor…" : "Bahsi oyna"}
                    </Button>
                    <p className="text-center text-xs text-muted-foreground">Bakiyen: {formatPoints(data.viewer.balance)} puan</p>
                  </>
                )}
              </section>

              {mine.length > 0 && (
                <section className="match-card space-y-2 p-4">
                  <h2 className="text-base">Bu turdaki bahislerin</h2>
                  <ul className="space-y-1.5 text-xs">
                    {mine.map((b, i) => (
                      <li key={i} className="flex justify-between gap-2 rounded-lg bg-black/25 px-3 py-1.5">
                        <span className="min-w-0 truncate">
                          {b.home}–{b.away} · {marketLabel(b.key)}
                        </span>
                        <span className="shrink-0 font-semibold">
                          {formatPoints(b.stake)} × {formatOdd(b.odd)}
                        </span>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </aside>
          </div>
        )}

        {data.previous.some((p) => p.matches.length > 0) && (
          <section aria-label="Önceki turlar" className="match-card space-y-2 p-4">
            <h2 className="text-lg">📊 Önceki turların sonuçları</h2>
            <div className="grid gap-2 sm:grid-cols-3">
              {data.previous.map((p) => (
                <div key={p.round} className="space-y-1 rounded-lg bg-black/25 p-3 text-xs">
                  <p className="font-semibold text-muted-foreground">Tur #{p.round % 100000}</p>
                  {p.matches.map((m, i) => (
                    <p key={i} className="flex justify-between gap-2">
                      <span className="truncate">
                        {m.home} – {m.away}
                      </span>
                      <span className="shrink-0 font-bold tabular-nums">
                        {m.hs}-{m.as}
                      </span>
                    </p>
                  ))}
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
