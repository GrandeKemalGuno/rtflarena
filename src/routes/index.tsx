import { createFileRoute, Link, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Star, X } from "lucide-react";
import { memo, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";

import { SiteHeader } from "@/components/site-header";
import { TeamLogo } from "@/components/team-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  getBanners,
  getBoard,
  placeCoupon,
  type MatchDTO,
  type TeamDTO,
} from "@/lib/bet.functions";
import { countdownParts, formatKickoff, formatOdd, formatPoints } from "@/lib/format";
import { MARKET_GROUPS, optionLabel, potentialWin, totalOdds } from "@/lib/markets";
import {
  dueReminders,
  EXTRA_MARKET,
  filterMatches,
  leagueOptions,
  NO_FILTERS,
  reminderKey,
  type MatchFilters,
  type WhenFilter,
} from "@/lib/match-filters";
import { cn } from "@/lib/utils";

export const Route = createFileRoute("/")({
  loader: async () => {
    const [board, banners] = await Promise.all([getBoard(), getBanners().catch(() => [])]);
    return { ...board, banners };
  },
  head: () => ({
    meta: [
      { title: "RTFL Arena — Maç Tahminleri" },
      { name: "description", content: "RTFL Arena: RTFL oyuncuları için ücretsiz, puanla oynanan maç tahmin simülasyonu." },
      { property: "og:title", content: "RTFL Arena — Maç Tahminleri" },
      { property: "og:description", content: "RTFL oyuncuları için ücretsiz, puanla oynanan maç tahmin simülasyonu." },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "https://rtflarena.lovable.app/og.png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { name: "twitter:image", content: "https://rtflarena.lovable.app/og.png" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: HomePage,
});

type Slip = Record<string, string>;

const NOTIFIED_KEY = "rtfl-match-reminders";
const filterSelectClass =
  "h-9 w-full rounded-lg border border-border bg-secondary px-2 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring";

function isOpen(match: MatchDTO, now: number): boolean {
  return match.homeScore === null && !match.cancelled && new Date(match.kickoff).getTime() > now;
}

function HomePage() {
  const board = Route.useLoaderData();
  const isAdmin = board.viewer.isAdmin;
  const router = useRouter();
  const place = useServerFn(placeCoupon);
  const [slip, setSlip] = useState<Slip>({});

  // Sonuçlanan kuponlar için bildirim: daha önce haber verilmemiş kazanan/kaybeden kuponları bir kez gösterir.
  useEffect(() => {
    if (board.viewer.isAdmin) return;
    const storeKey = `rtfl-seen-${board.viewer.id}`;
    try {
      const settled = board.coupons.filter((c) => c.status === "won" || c.status === "lost");
      const raw = localStorage.getItem(storeKey);
      if (raw === null) {
        // İlk ziyaret: eski kuponlar için bildirim yağdırma.
        localStorage.setItem(storeKey, JSON.stringify(settled.map((c) => c.id)));
        return;
      }
      const seen = new Set<string>(JSON.parse(raw) as string[]);
      const fresh = settled.filter((c) => !seen.has(c.id));
      if (fresh.length === 0) return;
      const won = fresh.filter((c) => c.status === "won");
      const lost = fresh.length - won.length;
      const gain = won.reduce((sum, c) => sum + c.payout - c.stake, 0);
      if (won.length > 0) {
        toast.success(`🎉 ${won.length} kuponun tuttu, +${formatPoints(gain)} puan!`, { duration: 8000 });
      }
      if (lost > 0) toast(`😢 ${lost} kuponun yattı, bir dahaki sefere!`, { duration: 8000 });
      localStorage.setItem(storeKey, JSON.stringify([...seen, ...fresh.map((c) => c.id)].slice(-200)));
    } catch {
      // tarayıcı depolaması kapalıysa bildirim gösterilmez
    }
  }, [board.coupons, board.viewer.id, board.viewer.isAdmin]);

  // Paylaşılan kupondan "Bu kuponu sen de oyna" ile gelindiyse seçimleri listeye ekle.
  useEffect(() => {
    const raw = sessionStorage.getItem("rtfl-import-slip");
    if (!raw) return;
    sessionStorage.removeItem("rtfl-import-slip");
    try {
      const wanted = JSON.parse(raw) as { matchId: string; key: string }[];
      const t = Date.now();
      const next: Slip = {};
      for (const w of wanted) {
        const m = board.matches.find((x) => x.id === w.matchId);
        if (m && isOpen(m, t) && m.odds[w.key] !== undefined) next[w.matchId] = w.key;
      }
      const added = Object.keys(next).length;
      if (added === 0) {
        toast.error("Bu kupondaki maçların hepsi başlamış, eklenemedi.");
      } else {
        setSlip(next);
        toast.success(
          added === wanted.length ? "Kupon tahmin listene eklendi." : `${added} maç eklendi, başlamış maçlar atlandı.`,
        );
      }
    } catch {
      // bozuk veri: görmezden gel
    }
  }, [board.matches]);
  const [stake, setStake] = useState("50");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [ticking, setTicking] = useState(false);

  useEffect(() => {
    setTicking(true);
    setNow(Date.now());
    // Sayfanın geneli 15 saniyede bir güncellenir; saniye sayacı her kartın kendi içinde döner.
    const id = window.setInterval(() => setNow(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const teams = useMemo(() => new Map(board.teams.map((t) => [t.id, t])), [board.teams]);
  const [filters, setFilters] = useState<MatchFilters>(NO_FILTERS);
  const leagues = useMemo(() => leagueOptions(board.matches), [board.matches]);
  const visible = filterMatches(board.matches, filters, now);
  const filtered = filters.league !== "" || filters.when !== "all" || filters.market !== "";
  const hasExtras = board.matches.some((m) => m.extras.length > 0);

  // Maç başlamak üzereyken bir kez bildirim gösterir; aynı ziyarette tekrar etmez.
  const notified = useRef<Set<string> | null>(null);
  useEffect(() => {
    if (!ticking) return;
    if (!notified.current) {
      let saved: unknown = [];
      try {
        saved = JSON.parse(window.sessionStorage.getItem(NOTIFIED_KEY) ?? "[]");
      } catch {
        saved = [];
      }
      notified.current = new Set(Array.isArray(saved) ? saved.filter((x) => typeof x === "string") : []);
    }
    const due = dueReminders(board.matches, now, notified.current);
    if (due.length === 0) return;
    for (const m of due) {
      notified.current.add(reminderKey(m));
      const minutes = Math.max(1, Math.ceil((new Date(m.kickoff).getTime() - now) / 60_000));
      toast.info(`${teams.get(m.homeTeamId)?.name ?? "?"} – ${teams.get(m.awayTeamId)?.name ?? "?"} başlamak üzere`, {
        description: `Maçın başlamasına ${minutes} dakika kaldı. Tahminini göndermeyi unutma!`,
        duration: 15_000,
      });
    }
    try {
      window.sessionStorage.setItem(NOTIFIED_KEY, JSON.stringify([...notified.current]));
    } catch {
      // Depolama kapalıysa bildirim yalnızca bu sayfa açıkken tekrar etmez.
    }
  }, [now, ticking, board.matches, teams]);

  const picks = board.matches.flatMap((m) => {
    const key = slip[m.id];
    const odd = key ? m.odds[key] : undefined;
    return key && odd !== undefined && isOpen(m, now) ? [{ match: m, key, odd }] : [];
  });
  const odds = picks.map((p) => p.odd);
  const stakeValue = /^\d+$/.test(stake.trim()) ? Number(stake.trim()) : 0;

  const toggle = useCallback((matchId: string, key: string) => {
    setSlip((prev) => {
      const next = { ...prev };
      if (next[matchId] === key) delete next[matchId];
      else next[matchId] = key;
      return next;
    });
  }, []);

  const [confirming, setConfirming] = useState(false);

  /** Önce kontrol eder, sonra onay penceresini açar. */
  function askConfirm() {
    if (picks.length === 0) return;
    if (stakeValue < 1) {
      toast.error("Kullanmak istediğin puanı tam sayı olarak gir.");
      return;
    }
    if (stakeValue > board.viewer.balance) {
      toast.error("Puanın yetmiyor.");
      return;
    }
    setConfirming(true);
  }

  async function submit() {
    setConfirming(false);
    setBusy(true);
    try {
      const res = await place({
        data: { stake: stakeValue, picks: picks.map((p) => ({ matchId: p.match.id, key: p.key })) },
      });
      if (res.ok) {
        toast.success("Tahmin gönderildi. Bol şans!");
        setSlip({});
      } else {
        toast.error(res.error);
      }
      await router.invalidate();
    } catch {
      toast.error("Tahmin gönderilemedi, tekrar dene.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="min-h-screen pb-24 lg:pb-10">
      <SiteHeader viewer={board.viewer} showBanner />
      {board.banners.length > 0 && (
        <div className="mx-auto max-w-6xl px-4 pt-6">
          <MatchDayBanners banners={board.banners} />
        </div>
      )}
      <main className="mx-auto grid max-w-6xl gap-6 px-4 py-6 lg:grid-cols-[1fr_340px]">
        <section aria-labelledby="matches-title" className="space-y-4">
          <div className="flex items-center gap-3">
            <h1 id="matches-title" className="text-2xl text-foreground">
              Maçlar
            </h1>
            <span className="h-px flex-1 bg-gradient-to-r from-primary/60 to-transparent" />
            {board.matches.length > 0 && (
              <span className="rounded-full border border-border bg-secondary px-2.5 py-0.5 text-xs font-semibold text-muted-foreground">
                {filtered ? `${visible.length} / ${board.matches.length}` : board.matches.length} maç
              </span>
            )}
          </div>
          {board.matches.length > 0 && (
            <div className="match-card grid gap-3 p-3 sm:grid-cols-3">
              <div className="space-y-1">
                <Label htmlFor="f-league" className="text-xs text-muted-foreground">Lig</Label>
                <select
                  id="f-league"
                  className={filterSelectClass}
                  value={filters.league}
                  onChange={(e) => setFilters((f) => ({ ...f, league: e.target.value }))}
                >
                  <option value="">Tüm ligler</option>
                  {leagues.map((l) => (
                    <option key={l} value={l}>{l}</option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="f-when" className="text-xs text-muted-foreground">Başlama saati</Label>
                <select
                  id="f-when"
                  className={filterSelectClass}
                  value={filters.when}
                  onChange={(e) => setFilters((f) => ({ ...f, when: e.target.value as WhenFilter }))}
                >
                  <option value="all">Hepsi</option>
                  <option value="today">Bugün</option>
                  <option value="tomorrow">Yarın</option>
                  <option value="week">Önümüzdeki 7 gün</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="f-market" className="text-xs text-muted-foreground">Tahmin türü</Label>
                <select
                  id="f-market"
                  className={filterSelectClass}
                  value={filters.market}
                  onChange={(e) => setFilters((f) => ({ ...f, market: e.target.value }))}
                >
                  <option value="">Tüm türler</option>
                  {MARKET_GROUPS.map((g) => (
                    <option key={g.id} value={g.id}>{g.title}</option>
                  ))}
                  {hasExtras && <option value={EXTRA_MARKET}>Ekstra tahmin</option>}
                </select>
              </div>
            </div>
          )}
          {board.matches.length === 0 ? (
            <p className="rounded-lg border border-dashed border-border p-8 text-center text-muted-foreground">
              Fikstür açıklanmadı
            </p>
          ) : visible.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border p-8 text-center text-muted-foreground">
              <p>Bu filtrelere uyan maç yok.</p>
              <Button variant="link" onClick={() => setFilters(NO_FILTERS)}>Filtreleri temizle</Button>
            </div>
          ) : (
            visible.map((m) => (
              <MatchCard
                key={m.id}
                match={m}
                home={teams.get(m.homeTeamId)}
                away={teams.get(m.awayTeamId)}
                open={isOpen(m, now)}
                canPick={!isAdmin}
                picks={board.picks[m.id] ?? NO_PICKS}
                winners={board.winners[m.id] ?? NO_NAMES}
                revealed={board.revealed[m.id] ?? NO_REVEALED}
                now={now}
                live={ticking}
                selected={slip[m.id]}
                onPick={toggle}
              />
            ))
          )}
        </section>

        <aside className="space-y-6">
          {isAdmin ? (
            <section className="match-card space-y-2 p-5 lg:sticky lg:top-4">
              <h2 className="text-lg text-primary">Yönetici modu</h2>
              <p className="text-sm text-muted-foreground">
                Maç sonuçlarını sen girdiğin için tahmin gönderemezsin. Maçları ve üyeleri{" "}
                <Link to="/yonetim" className="font-semibold text-primary underline-offset-4 hover:underline">
                  Yönetim
                </Link>{" "}
                sayfasından yönetebilirsin.
              </p>
            </section>
          ) : (
          <section
            id="kupon"
            aria-labelledby="slip-title"
            className="match-card overflow-hidden lg:sticky lg:top-4"
          >
            <div className="kilim-border" />
            <div className="space-y-4 p-4">
              <h2 id="slip-title" className="text-lg text-foreground">
                Tahmin Listem
              </h2>
              {picks.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Tahmin listene eklemek için bir puan çarpanına dokun.
                </p>
              ) : (
                <ul className="space-y-2">
                  {picks.map((p) => (
                    <li
                      key={p.match.id}
                      className="flex items-start gap-2 rounded-xl border border-border bg-secondary p-2.5 text-sm"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold">
                          {teams.get(p.match.homeTeamId)?.name} – {teams.get(p.match.awayTeamId)?.name}
                        </p>
                        <p className="text-muted-foreground">{optionLabel(p.key, p.match.extras)}</p>
                      </div>
                      <span className="font-bold text-accent">{formatOdd(p.odd)}x</span>
                      <button
                        type="button"
                        onClick={() => toggle(p.match.id, p.key)}
                        aria-label="Tahmin listesinden çıkar"
                        className="rounded p-0.5 text-muted-foreground hover:text-foreground"
                      >
                        <X className="size-4" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
              <div className="space-y-2">
                <Label htmlFor="stake">Kullanılacak Puan</Label>
                <Input
                  id="stake"
                  inputMode="numeric"
                  value={stake}
                  onChange={(e) => setStake(e.target.value)}
                />
                <div className="grid grid-cols-4 gap-1.5">
                  {[50, 100, 500].map((v) => (
                    <button
                      key={v}
                      type="button"
                      onClick={() => setStake(String(v))}
                      className={cn(
                        "rounded-lg border px-2 py-1.5 text-xs font-semibold transition-colors",
                        stakeValue === v
                          ? "border-primary bg-primary/15 text-primary"
                          : "border-border bg-secondary hover:border-primary/60",
                      )}
                    >
                      {v}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => setStake(String(Math.floor(board.viewer.balance)))}
                    className="rounded-lg border border-accent/50 bg-accent/10 px-2 py-1.5 text-xs font-semibold text-accent transition-colors hover:bg-accent/20"
                  >
                    Hepsi
                  </button>
                </div>
              </div>
              <dl className="space-y-1 text-sm">
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Toplam Puan Çarpanı</dt>
                  <dd className="font-bold">{picks.length ? `${formatOdd(totalOdds(odds))}x` : "—"}</dd>
                </div>
                <div className="flex justify-between">
                  <dt className="text-muted-foreground">Kazanılacak Puan</dt>
                  <dd className="font-bold text-accent">
                    {picks.length ? formatPoints(potentialWin(stakeValue, odds)) : "—"}
                  </dd>
                </div>
              </dl>
              <Button className="w-full" size="lg" disabled={busy || picks.length === 0} onClick={askConfirm}>
                {busy ? "Gönderiliyor…" : "Tahmini Gönder"}
              </Button>
              <Link to="/nasil-oynanir" className="block text-center text-xs text-muted-foreground hover:text-primary">
                Nasıl oynanır?
              </Link>
              <AlertDialog open={confirming} onOpenChange={setConfirming}>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Tahmini gönderiyor musun?</AlertDialogTitle>
                    <AlertDialogDescription>Gönderilen tahmin geri alınamaz.</AlertDialogDescription>
                  </AlertDialogHeader>
                  <ul className="space-y-1.5 text-sm">
                    {picks.map((p) => (
                      <li key={p.match.id} className="flex justify-between gap-2 rounded-lg bg-secondary px-3 py-2">
                        <span className="min-w-0 truncate">
                          {teams.get(p.match.homeTeamId)?.name} – {teams.get(p.match.awayTeamId)?.name}
                          <span className="text-muted-foreground"> · {optionLabel(p.key, p.match.extras)}</span>
                        </span>
                        <span className="shrink-0 font-semibold">{formatOdd(p.odd)}x</span>
                      </li>
                    ))}
                  </ul>
                  <dl className="grid grid-cols-3 gap-2 text-center text-sm">
                    <div className="rounded-lg bg-secondary p-2">
                      <dt className="text-xs text-muted-foreground">Puan</dt>
                      <dd className="font-bold">{formatPoints(stakeValue)}</dd>
                    </div>
                    <div className="rounded-lg bg-secondary p-2">
                      <dt className="text-xs text-muted-foreground">Çarpan</dt>
                      <dd className="font-bold">{formatOdd(totalOdds(odds))}x</dd>
                    </div>
                    <div className="rounded-lg bg-secondary p-2">
                      <dt className="text-xs text-muted-foreground">Kazanç</dt>
                      <dd className="font-bold text-accent">{formatPoints(potentialWin(stakeValue, odds))}</dd>
                    </div>
                  </dl>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Vazgeç</AlertDialogCancel>
                    <AlertDialogAction onClick={() => void submit()}>Evet, gönder</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </section>
          )}

          {!isAdmin && (
          <p className="text-center text-sm text-muted-foreground">
            Gönderdiğin tahminler{" "}
            <Link to="/tahminlerim" className="font-semibold text-accent underline-offset-4 hover:underline">
              Tahminlerim
            </Link>{" "}
            sayfasında.
          </p>
          )}
        </aside>
      </main>

      {picks.length > 0 && (
        <a
          href="#kupon"
          className="fixed inset-x-3 bottom-3 flex items-center justify-between rounded-2xl bg-primary px-4 py-3 text-sm font-semibold text-primary-foreground shadow-lg lg:hidden"
        >
          <span>{picks.length} maç listede</span>
          <span>Çarpan {formatOdd(totalOdds(odds))}x · Listeye git</span>
        </a>
      )}
    </div>
  );
}

/** Maç günü görselleri: birden fazlaysa kendiliğinden döner. */
function MatchDayBanners({ banners }: { banners: { id: string; url: string; title: string }[] }) {
  const [i, setI] = useState(0);
  const [paused, setPaused] = useState(false);
  useEffect(() => {
    if (banners.length < 2 || paused) return;
    const id = window.setInterval(() => setI((n) => (n + 1) % banners.length), 6000);
    return () => window.clearInterval(id);
  }, [banners.length, paused]);
  const current = banners[i % banners.length];
  if (!current) return null;
  return (
    <section
      aria-label="Maç günü"
      className="match-card relative overflow-hidden"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <img key={current.id} src={current.url} alt={current.title || "Maç günü görseli"} className="block h-auto w-full" />
      {current.title && (
        <p className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 to-transparent px-4 pt-8 pb-3 font-display text-lg">
          {current.title}
        </p>
      )}
      {banners.length > 1 && (
        <div className="absolute top-3 right-3 flex gap-1.5">
          {banners.map((b, n) => (
            <button
              key={b.id}
              type="button"
              aria-label={`${n + 1}. görsel`}
              onClick={() => setI(n)}
              className={`size-2.5 rounded-full border border-white/70 ${n === i % banners.length ? "bg-white" : "bg-black/40"}`}
            />
          ))}
        </div>
      )}
    </section>
  );
}

const NO_PICKS: Record<string, number> = {};
const NO_NAMES: string[] = [];
const NO_REVEALED: { name: string; key: string; label: string | null }[] = [];

/** Kendi içinde saniyede bir güncellenen geri sayım; sayfanın tamamını yeniden çizdirmez. */
function LiveCountdown({ kickoff }: { kickoff: string }) {
  const [t, setT] = useState(() => Date.now());
  useEffect(() => {
    const id = window.setInterval(() => setT(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);
  const countdown = countdownParts(kickoff, t);
  if (!countdown) return <span className="font-display text-2xl text-muted-foreground">VS</span>;
  return (
    <div role="timer" aria-label="Maça kalan süre" className="flex flex-col items-center gap-1.5">
      <span className="text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">Başlamasına</span>
      <div className="flex gap-1 sm:gap-1.5">
        {countdown.days > 0 && <TimeBox value={countdown.days} unit="gün" />}
        <TimeBox value={countdown.hours} unit="sa" />
        <TimeBox value={countdown.minutes} unit="dk" />
        <TimeBox value={countdown.seconds} unit="sn" />
      </div>
    </div>
  );
}

const MatchCard = memo(function MatchCard({
  match,
  home,
  away,
  open,
  canPick,
  picks,
  winners,
  revealed,
  now,
  live,
  selected,
  onPick,
}: {
  match: MatchDTO;
  home: TeamDTO | undefined;
  away: TeamDTO | undefined;
  open: boolean;
  canPick: boolean;
  picks: Record<string, number>;
  winners: string[];
  revealed: { name: string; key: string; label: string | null }[];
  now: number;
  live: boolean;
  selected: string | undefined;
  onPick: (matchId: string, key: string) => void;
}) {
  const finished = match.homeScore !== null && match.awayScore !== null;
  const groups = [...MARKET_GROUPS, ...match.extras].filter((g) => g.options.some((o) => match.odds[o.key] !== undefined));
  const minutesLeft = Math.round((new Date(match.kickoff).getTime() - now) / 60000);
  const soon = open && !match.cancelled && minutesLeft > 0 && minutesLeft <= 60;
  return (
    <article
      className={cn(
        "match-card match-red overflow-hidden",
        soon && "ring-1 ring-orange-400/70 shadow-[0_0_30px_-10px_rgb(251_146_60)]",
        selected && "ring-1 ring-primary/60",
      )}
    >
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 pt-3 text-xs">
        <span className="truncate font-semibold uppercase tracking-wider text-muted-foreground">
          {match.league || "Maç"}
        </span>
        <span className="flex items-center gap-2 text-muted-foreground">
          {formatKickoff(match.kickoff)}
          {soon && (
            <StatusPill className="animate-pulse bg-orange-400/20 text-orange-300">Son {minutesLeft} dk!</StatusPill>
          )}
          {match.cancelled ? (
            <StatusPill className="bg-destructive/20 text-destructive">İptal</StatusPill>
          ) : finished ? (
            <StatusPill className="bg-secondary text-foreground">Bitti</StatusPill>
          ) : open ? (
            <StatusPill className="bg-gem/15 text-gem">
              <span className="size-1.5 animate-pulse rounded-full bg-gem" /> Açık
            </StatusPill>
          ) : (
            <StatusPill className="bg-destructive/20 text-destructive">Kapandı</StatusPill>
          )}
        </span>
      </div>

      <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 px-4 py-5 sm:gap-4">
        <TeamSide team={home} favorite={match.favorite === "home"} />
        <div className="flex flex-col items-center gap-2">
          {match.cancelled ? (
            <span className="rounded-xl bg-destructive/15 px-3 py-2 text-center text-sm font-bold text-destructive">
              Maç iptal edildi
            </span>
          ) : finished ? (
            <span className="rounded-2xl border border-border bg-secondary px-4 py-2 font-display text-3xl tabular-nums sm:text-4xl">
              {match.homeScore}<span className="px-1 text-muted-foreground">:</span>{match.awayScore}
            </span>
          ) : live ? (
            <LiveCountdown kickoff={match.kickoff} />
          ) : (
            <span className="font-display text-2xl text-muted-foreground">VS</span>
          )}
        </div>
        <TeamSide team={away} favorite={match.favorite === "away"} />
      </div>

      {groups.length > 0 && (
        <div className="grid gap-3 border-t border-border bg-background/30 p-4 sm:grid-cols-2">
          {groups.map((g) => {
            const groupTotal = g.options.reduce((sum, o) => sum + (picks[o.key] ?? 0), 0);
            return (
            <div key={g.id} className={g.id === "ms" ? "sm:col-span-2" : undefined}>
              <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                {g.title}
              </p>
              <div className="flex flex-wrap gap-2">
                {g.options.map((o) => {
                  const odd = match.odds[o.key];
                  const active = selected === o.key;
                  return (
                    <button
                      key={o.key}
                      type="button"
                      disabled={!open || !canPick || odd === undefined}
                      aria-pressed={active}
                      onClick={() => onPick(match.id, o.key)}
                      className={cn(
                        "flex min-w-16 flex-1 items-center justify-between gap-2 rounded-xl border px-3 py-2.5 text-sm transition-all disabled:cursor-not-allowed disabled:opacity-50",
                        active
                          ? "border-primary bg-primary text-primary-foreground shadow-[0_0_24px_-6px_var(--primary)]"
                          : "border-white/15 bg-white/10 hover:-translate-y-0.5 hover:border-primary/70 hover:bg-primary/15",
                      )}
                    >
                      <span className={cn("text-xs font-medium", active ? "font-semibold" : "text-foreground/75")}>
                        {o.label}
                      </span>
                      <span className="flex flex-col items-end leading-tight">
                        <span className="text-base font-bold tabular-nums">
                          {odd !== undefined ? `${formatOdd(odd)}x` : "—"}
                        </span>
                        {groupTotal > 0 && (
                          <span className={cn("text-[10px] tabular-nums", active ? "opacity-80" : "text-muted-foreground")}>
                            %{Math.round(((picks[o.key] ?? 0) / groupTotal) * 100)} oynadı
                          </span>
                        )}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
            );
          })}
        </div>
      )}
      {!open && !match.cancelled && revealed.length > 0 && (
        <div className="border-t border-border px-4 py-2.5 text-xs">
          <p className="mb-1.5 font-semibold text-muted-foreground">👀 Arkadaşların ne dedi?</p>
          <div className="flex flex-wrap gap-1.5">
            {revealed.map((r) => (
              <span key={`${r.name}-${r.key}`} className="rounded-full border border-border bg-secondary px-2 py-0.5">
                <span className="font-semibold">{r.name}</span>
                <span className="text-muted-foreground"> · {optionLabel(r.key, match.extras, r.label)}</span>
              </span>
            ))}
          </div>
        </div>
      )}
      {finished && !match.cancelled && (
        <p className="border-t border-border bg-gem/5 px-4 py-2.5 text-xs">
          <span className="font-semibold text-gem">🏆 Tutturanlar: </span>
          <span className="text-muted-foreground">{winners.length > 0 ? winners.join(", ") : "Kimse tutturamadı"}</span>
        </p>
      )}
    </article>
  );
});

function TeamSide({ team, favorite }: { team: TeamDTO | undefined; favorite: boolean }) {
  return (
    <div className="flex min-w-0 flex-col items-center gap-2 text-center">
      <span className="grid size-18 place-items-center rounded-full border border-border bg-secondary p-2 sm:size-20">
        <TeamLogo name={team?.name ?? "?"} logo={team?.logo} className="size-12 sm:size-14" />
      </span>
      <span className="w-full truncate text-sm font-semibold sm:text-base">{team?.name}</span>
      {favorite && <FavoriteBadge />}
    </div>
  );
}

function StatusPill({ className, children }: { className: string; children: ReactNode }) {
  return (
    <span className={cn("flex items-center gap-1.5 rounded-full px-2 py-0.5 font-semibold", className)}>
      {children}
    </span>
  );
}

function FavoriteBadge() {
  return (
    <span className="flex items-center gap-1 rounded-full bg-accent px-2 py-0.5 text-[11px] font-bold uppercase tracking-wide text-accent-foreground">
      <Star className="size-3 fill-current" /> Favori
    </span>
  );
}

function TimeBox({ value, unit }: { value: number; unit: string }) {
  return (
    <span className="flex min-w-9 flex-col items-center rounded-xl border border-border bg-secondary px-1.5 py-1.5 sm:min-w-11">
      <span className="font-display text-base leading-none tabular-nums sm:text-lg">
        {String(value).padStart(2, "0")}
      </span>
      <span className="mt-0.5 text-[10px] leading-none text-muted-foreground">{unit}</span>
    </span>
  );
}
