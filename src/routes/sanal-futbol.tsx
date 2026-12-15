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
