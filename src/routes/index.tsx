import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { X } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";

import { SiteHeader } from "@/components/site-header";
import { TeamLogo } from "@/components/team-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  getBoard,
  placeCoupon,
  type Board,
  type CouponDTO,
  type CouponStatus,
  type MatchDTO,
  type TeamDTO,
} from "@/lib/bet.functions";
import { countdownParts, formatKickoff, formatOdd, formatPoints } from "@/lib/format";
import { MARKET_GROUPS, optionLabel, potentialWin, totalOdds } from "@/lib/markets";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  loader: () => getBoard(),
  head: () => ({
    meta: [
      { title: "RTFL Bet — Maçlar ve Oranlar" },
      { name: "description", content: "RTFL Bet: davetli arkadaş grubu için puanla oynanan maç kuponları." },
      { property: "og:title", content: "RTFL Bet — Maçlar ve Oranlar" },
      { property: "og:description", content: "Davetli arkadaş grubu için puanla oynanan maç kuponları." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: HomePage,
});

type Slip = Record<string, string>;

function isOpen(match: MatchDTO, now: number): boolean {
  return match.homeScore === null && new Date(match.kickoff).getTime() > now;
}

function HomePage() {
  const board = Route.useLoaderData();
  const router = useRouter();
  const place = useServerFn(placeCoupon);
  const [slip, setSlip] = useState<Slip>({});
  const [stake, setStake] = useState("50");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [ticking, setTicking] = useState(false);

  useEffect(() => {
    setTicking(true);
    setNow(Date.now());
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const teams = useMemo(() => new Map(board.teams.map((t) => [t.id, t])), [board.teams]);

  const picks = board.matches.flatMap((m) => {
    const key = slip[m.id];
    const odd = key ? m.odds[key] : undefined;
    return key && odd !== undefined && isOpen(m, now) ? [{ match: m, key, odd }] : [];
  });
  const odds = picks.map((p) => p.odd);
  const stakeValue = /^\d+$/.test(stake.trim()) ? Number(stake.trim()) : 0;

  function toggle(matchId: string, key: string) {
    setSlip((prev) => {
      const next = { ...prev };
      if (next[matchId] === key) delete next[matchId];
      else next[matchId] = key;
      return next;
    });
  }

  async function submit() {
    if (picks.length === 0) return;
    if (stakeValue < 1) {
      toast.error("Yatırmak istediğin puanı tam sayı olarak gir.");
      return;
    }
    if (stakeValue > board.viewer.balance) {
      toast.error("Puanın yetmiyor.");
      return;
    }
    setBusy(true);
    try {
      const res = await place({
        data: { stake: stakeValue, picks: picks.map((p) => ({ matchId: p.match.id, key: p.key })) },
      });
      if (res.ok) {
        toast.success("Kupon oynandı. Bol şans!");
        setSlip({});
      } else {
        toast.error(res.error);
      }
      await router.invalidate();
    } catch {
      toast.error("Kupon oynanamadı, tekrar dene.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen pb-24 lg:pb-10">
      <SiteHeader viewer={board.viewer} page="home" />
      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[1fr_340px]">
        <section aria-labelledby="matches-title" className="space-y-4">
          <div className="flex items-center gap-3">
            <h1 id="matches-title" className="text-2xl text-accent">
              Maçlar
            </h1>
            <span className="h-px flex-1 bg-gradient-to-r from-accent/60 to-transparent" />
            {board.matches.length > 0 && (
              <span className="rounded-full border border-accent/40 px-2.5 py-0.5 text-xs font-semibold text-accent">
                {board.matches.length} maç
              </span>
            )}
          </div>
          {board.matches.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-8 text-center text-muted-foreground">
              Fikstür açıklanmadı
            </p>
          ) : (
            board.matches.map((m) => (
              <MatchCard
                key={m.id}
                match={m}
                home={teams.get(m.homeTeamId)}
                away={teams.get(m.awayTeamId)}
                open={isOpen(m, now)}
                countdown={ticking ? countdownParts(m.kickoff, now) : null}
                selected={slip[m.id]}
                onPick={(key) => toggle(m.id, key)}
              />
            ))
          )}
        </section>

        <aside className="space-y-6">
          <section
            id="kupon"
            aria-labelledby="slip-title"
            className="overflow-hidden rounded-lg border border-accent/50 bg-card lg:sticky lg:top-4"
          >
            <div className="kilim-border" />
            <div className="space-y-4 p-4">
              <h2 id="slip-title" className="text-xl text-accent">
                Kupon
              </h2>
              {picks.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Kupona eklemek için bir orana dokun.
                </p>
              ) : (
                <ul className="space-y-2">
                  {picks.map((p) => (
                    <li
                      key={p.match.id}
                      className="flex items-start gap-2 rounded-md bg-secondary p-2 text-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">
                          {teams.get(p.match.homeTeamId)?.name} – {teams.get(p.match.awayTeamId)?.name}
                        </p>
                        <p className="text-muted-foreground">{optionLabel(p.key)}</p>
                      </div>
                      <span className="font-bold text-accent">{formatOdd(p.odd)}</span>
                      <button
                        type="button"
                        onClick={() => toggle(p.match.id, p.key)}
                        aria-label="Kupondan çıkar"
                        className="rounded p-0.5 text-muted-foreground hover:text-foreground"
                      >
                        <X className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="space-y-2">
                <Label htmlFor="stake">Yatırılacak puan</Label>
                <Input
                  id="stake"
                  inputMode="numeric"
                  value={stake}
                  onChange={(e) => setStake(e.target.value)}
                />
              </div>
              <dl className="space-y-1 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Toplam oran</dt>
                  <dd className="font-bold">{picks.length ? formatOdd(totalOdds(odds)) : "—"}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Olası kazanç</dt>
                  <dd className="font-bold text-accent">
                    {picks.length ? `${formatPoints(potentialWin(stakeValue, odds))} puan` : "—"}
                  </dd>
                </div>
              </dl>
              <Button className="w-full" size="lg" disabled={busy || picks.length === 0} onClick={submit}>
                {busy ? "Oynanıyor…" : "Kuponu oyna"}
              </Button>
            </div>
          </section>

          <CouponList coupons={board.coupons} />
          <Leaderboard board={board} />
        </aside>
      </main>

      {picks.length > 0 && (
        <a
          href="#kupon"
          className="fixed inset-x-0 bottom-0 flex items-center justify-between border-t border-accent/60 bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground lg:hidden"
        >
          <span>{picks.length} maç kuponda</span>
          <span>Oran {formatOdd(totalOdds(odds))} · Kupona git</span>
        </a>
      )}
    </div>
  );
}

function MatchCard({
  match,
  home,
  away,
  open,
  countdown,
  selected,
  onPick,
}: {
  match: MatchDTO;
  home: TeamDTO | undefined;
  away: TeamDTO | undefined;
  open: boolean;
  countdown: ReturnType<typeof countdownParts>;
  selected: string | undefined;
  onPick: (key: string) => void;
}) {
  const finished = match.homeScore !== null && match.awayScore !== null;
  const groups = MARKET_GROUPS.filter((g) => g.options.some((o) => match.odds[o.key] !== undefined));
  return (
    <article className="match-card overflow-hidden rounded-2xl border border-accent/25">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border/60 px-4 py-2.5 text-xs">
        <span className="rounded-full bg-accent/15 px-2.5 py-1 font-semibold uppercase tracking-wide text-accent">
          {match.league || "Maç"}
        </span>
        <span className="flex items-center gap-2 text-muted-foreground">
          {formatKickoff(match.kickoff)}
          {finished ? (
            <span className="rounded-full bg-secondary px-2 py-0.5 font-semibold text-foreground">Bitti</span>
          ) : open ? (
            <span className="flex items-center gap-1.5 rounded-full bg-gem/15 px-2 py-0.5 font-semibold text-gem">
              <span className="size-1.5 rounded-full bg-gem" /> Açık
            </span>
          ) : (
            <span className="rounded-full bg-destructive/20 px-2 py-0.5 font-semibold text-destructive">
              Kapandı
            </span>
          )}
        </span>
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 py-5 sm:gap-4">
        <div className="flex min-w-0 flex-col items-center gap-2 text-center">
          <TeamLogo name={home?.name ?? "?"} logo={home?.logo} className="size-14 sm:size-16" />
          <span className="w-full truncate text-sm font-semibold sm:text-base">{home?.name}</span>
        </div>
        <div className="flex flex-col items-center gap-2">
          {finished ? (
            <span className="font-display text-3xl text-accent sm:text-4xl">
              {match.homeScore} - {match.awayScore}
            </span>
          ) : countdown ? (
            <div role="timer" aria-label="Maça kalan süre" className="flex flex-col items-center gap-1.5">
              <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
                Başlamasına
              </span>
              <div className="flex gap-1 sm:gap-1.5">
                {countdown.days > 0 && <TimeBox value={countdown.days} unit="gün" />}
                <TimeBox value={countdown.hours} unit="sa" />
                <TimeBox value={countdown.minutes} unit="dk" />
                <TimeBox value={countdown.seconds} unit="sn" />
              </div>
            </div>
          ) : (
            <span className="font-display text-2xl text-accent">VS</span>
          )}
        </div>
        <div className="flex min-w-0 flex-col items-center gap-2 text-center">
          <TeamLogo name={away?.name ?? "?"} logo={away?.logo} className="size-14 sm:size-16" />
          <span className="w-full truncate text-sm font-semibold sm:text-base">{away?.name}</span>
        </div>
      </div>

      {groups.length > 0 && (
        <div className="grid gap-3 border-t border-border/60 bg-background/40 p-4 sm:grid-cols-2">
          {groups.map((g) => (
            <div key={g.id} className={g.id === "ms" ? "sm:col-span-2" : undefined}>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {g.title}
              </p>
              <div className="flex gap-2">
                {g.options.map((o) => {
                  const odd = match.odds[o.key];
                  const active = selected === o.key;
                  return (
                    <button
                      key={o.key}
                      type="button"
                      disabled={!open || odd === undefined}
                      aria-pressed={active}
                      onClick={() => onPick(o.key)}
                      className={cn(
                        "flex flex-1 flex-col items-center gap-0.5 rounded-xl border px-2 py-2 text-sm transition-all disabled:cursor-not-allowed disabled:opacity-50",
                        active
                          ? "border-accent bg-accent text-accent-foreground shadow-gold"
                          : "border-border/70 bg-secondary/70 hover:-translate-y-0.5 hover:border-accent",
                      )}
                    >
                      <span className={cn("text-xs", active ? "font-medium" : "text-muted-foreground")}>
                        {o.label}
                      </span>
                      <span className="text-base font-bold tabular-nums">
                        {odd !== undefined ? formatOdd(odd) : "—"}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>
      )}
    </article>
  );
}

function TimeBox({ value, unit }: { value: number; unit: string }) {
  return (
    <span className="flex min-w-9 flex-col items-center rounded-lg border border-accent/30 bg-background/70 px-1.5 py-1 sm:min-w-11">
      <span className="font-display text-base leading-none text-accent tabular-nums sm:text-lg">
        {String(value).padStart(2, "0")}
      </span>
      <span className="mt-0.5 text-[10px] leading-none text-muted-foreground">{unit}</span>
    </span>
  );
}

const STATUS_LABEL: Record<CouponStatus, string> = {
  pending: "Bekliyor",
  won: "Kazandı",
  lost: "Kaybetti",
  void: "İade",
};

const STATUS_CLASS: Record<CouponStatus, string> = {
  pending: "text-muted-foreground",
  won: "text-accent",
  lost: "text-destructive",
  void: "text-muted-foreground",
};

function CouponList({ coupons }: { coupons: CouponDTO[] }) {
  return (
    <section aria-labelledby="coupons-title" className="rounded-lg border border-border bg-card p-4">
      <h2 id="coupons-title" className="text-xl text-accent">
        Kuponlarım
      </h2>
      {coupons.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Henüz kupon oynamadın.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {coupons.map((c) => (
            <li key={c.id} className="rounded-md bg-secondary p-3 text-sm">
              <div className="flex items-center justify-between">
                <span className={cn("font-bold", STATUS_CLASS[c.status])}>{STATUS_LABEL[c.status]}</span>
                <span className="text-muted-foreground">
                  {formatPoints(c.stake)} puan × {formatOdd(c.totalOdds)}
                </span>
              </div>
              <ul className="mt-2 space-y-1">
                {c.selections.map((s) => (
                  <li key={s.id} className="flex justify-between gap-2">
                    <span className="min-w-0 truncate">
                      {s.homeName} – {s.awayName}
                      <span className="text-muted-foreground"> · {optionLabel(s.marketKey)}</span>
                    </span>
                    <span className={cn("shrink-0 font-semibold", STATUS_CLASS[s.status])}>
                      {s.status === "void" ? "İptal" : formatOdd(s.odd)}
                    </span>
                  </li>
                ))}
              </ul>
              <p className="mt-2 text-right text-muted-foreground">
                {c.status === "pending"
                  ? `Olası kazanç ${formatPoints(c.stake * c.totalOdds)} puan`
                  : c.status === "lost"
                    ? "Kazanç yok"
                    : `+${formatPoints(c.payout)} puan`}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Leaderboard({ board }: { board: Board }) {
  return (
    <section aria-labelledby="leaders-title" className="rounded-lg border border-border bg-card p-4">
      <h2 id="leaders-title" className="text-xl text-accent">
        Puan Durumu
      </h2>
      {board.leaderboard.length === 0 && (
        <p className="mt-2 text-sm text-muted-foreground">Henüz kayıt olan yok.</p>
      )}
      <ol className="mt-3 space-y-1 text-sm">
        {board.leaderboard.map((p, i) => (
          <li
            key={p.id}
            className={cn(
              "flex items-center justify-between rounded px-2 py-1.5",
              p.id === board.viewer.id && "bg-secondary font-semibold",
            )}
          >
            <span className="min-w-0 truncate">
              <span className="mr-2 text-muted-foreground">{i + 1}.</span>
              {p.name}
            </span>
            <span className="shrink-0 text-accent">{formatPoints(p.balance)}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}
