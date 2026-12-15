import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Plus, Trash2, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { CouponCard } from "@/components/coupon-card";
import { SiteHeader } from "@/components/site-header";
import { TeamLogo } from "@/components/team-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  addArchivedMatch,
  addBanner,
  deleteBanner,
  getAllBanners,
  getTeamPlayers,
  getTeamRatings,
  setTeamPlayers,
  setTeamRating,
  type BannerDTO,
  resetSeason,
  addExtra,
  addMatch,
  addPoints,
  addTeam,
  cancelMatch,
  deleteArchivedMatch,
  deleteMatch,
  deleteMember,
  deleteTeam,
  getAdminBoard,
  getAdminStats,
  getArchive,
  removeExtra,
  setFavorite,
  setKickoff,
  settleMatch,
  type AdminCouponDTO,
  type AdminLoginDTO,
  type AdminStatsDTO,
  type ArchivedMatchDTO,
  type MatchDTO,
  type MemberDTO,
  type TeamDTO,
} from "@/lib/bet.functions";
import { formatKickoff, formatPoints, shiftKickoff, toLocalInput } from "@/lib/format";
import { fileToLogoDataUrl } from "@/lib/logo";
import {
  EXTRA_NONE,
  MARKET_GROUPS,
  MAX_EXTRA_OPTIONS,
  MIN_EXTRA_OPTIONS,
  parseOdd,
  type MarketGroup,
} from "@/lib/markets";

export const Route = createFileRoute("/yonetim")({
      loader: async () => {
    const [board, archive, stats, banners, ratings, players] = await Promise.all([
      getAdminBoard(),
      getArchive(),
      getAdminStats(),
      getAllBanners(),
      getTeamRatings(),
      getTeamPlayers(),
    ]);
    return { ...board, archivedMatches: archive.matches, stats, banners, ratings, players };
  },
  head: () => ({
    meta: [
      { title: "Yönetim — RTFL Arena" },
      { name: "description", content: "RTFL Arena yönetim sayfası: takım, maç ve sonuç girişi." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Yönetim — RTFL Arena" },
      { property: "og:description", content: "Takım, maç ve sonuç girişi." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminPage,
});

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring";
function StatsPanel({ stats }: { stats: AdminStatsDTO }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <section aria-labelledby="top-match-title" className="rounded-xl border border-red-400/35 bg-card p-4">
        <h2 id="top-match-title" className="text-sm font-semibold text-muted-foreground">
          En çok bahis oynanan maç
        </h2>
        {stats.topMatch ? (
          <p className="mt-2 text-lg font-semibold text-accent">
            {stats.topMatch.homeName} – {stats.topMatch.awayName}
            <span className="ml-2 text-sm font-normal text-muted-foreground">
              ({stats.topMatch.betCount} bahis)
            </span>
          </p>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">Henüz veri yok.</p>
        )}
      </section>
      <section aria-labelledby="top-coupon-title" className="rounded-xl border border-red-400/35 bg-card p-4">
        <h2 id="top-coupon-title" className="text-sm font-semibold text-muted-foreground">
          En yüksek oranlı kazanan kupon
        </h2>
        {stats.topCoupon ? (
          <>
            <p className="mt-2 text-lg font-semibold text-accent">
              {stats.topCoupon.totalOdds}x
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                {stats.topCoupon.playerName} · {formatPoints(stats.topCoupon.stake)} puan yatırdı ·{" "}
                {formatPoints(stats.topCoupon.payout)} puan kazandı
              </span>
            </p>
            <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
              {stats.topCoupon.selections.map((s) => (
                <li key={s.id}>
                  {s.homeName} – {s.awayName}: {s.label ?? s.marketKey} ({s.odd}x)
                </li>
              ))}
            </ul>
          </>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">Henüz kazanan kupon yok.</p>
        )}
      </section>
    </div>
  );
}
function AdminPage() {
  const board = Route.useLoaderData();
  const router = useRouter();
  const teams = useMemo(() => new Map(board.teams.map((t) => [t.id, t])), [board.teams]);
  const refresh = () => router.invalidate();

  return (
    <div className="min-h-screen pb-10">
      <SiteHeader viewer={board.viewer} />
      <main className="mx-auto max-w-6xl space-y-8 px-4 py-6">
        <h1 className="text-2xl text-accent">Yönetim</h1>
        <StatsPanel stats={board.stats} />
        <div className="grid gap-6 lg:grid-cols-2">
          <TeamsPanel teams={board.teams} onChange={refresh} />
          <MatchForm teams={board.teams} onChange={refresh} />
        </div>
        <section aria-labelledby="admin-matches" className="rounded-xl border border-red-400/35 bg-card p-4">
          <h2 id="admin-matches" className="text-xl text-accent">
            Maçlar
          </h2>
          {board.matches.length === 0 ? (
            <p className="mt-2 text-sm text-muted-foreground">Henüz maç yok.</p>
          ) : (
            <ul className="mt-3 divide-y divide-border">
              {board.matches.map((m) => (
                <MatchRow
                  key={m.id}
                  match={m}
                  home={teams.get(m.homeTeamId)}
                  away={teams.get(m.awayTeamId)}
                  onChange={refresh}
                />
              ))}
            </ul>
          )}
        </section>
        <RatingsPanel ratings={board.ratings} onChange={refresh} />
        <PlayersPanel players={board.players} onChange={refresh} />
        <BannerPanel banners={board.banners} onChange={refresh} />
        <ArchivePanel matches={board.archivedMatches} teams={board.teams} onChange={refresh} />
        <SeasonPanel onChange={refresh} />
        <CouponsPanel coupons={board.allCoupons} />
        <MembersPanel members={board.members} onChange={refresh} />
        <AdminLoginsPanel logins={board.adminLogins} />
      </main>
    </div>
  );
}
/** Fotoğrafı en fazla 1600 piksel genişliğe küçültüp webp yapar (oran korunur). */
async function shrinkBanner(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1600 / bitmap.width);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("canvas");
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/webp", 0.88);
}

function RatingsPanel({
  ratings,
  onChange,
}: {
  ratings: { id: string; name: string; logo: string | null; rating: number; custom: boolean }[];
  onChange: () => Promise<void>;
}) {
  const save = useServerFn(setTeamRating);
  const [values, setValues] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  async function apply(teamId: string, rating: number | null) {
    setBusyId(teamId);
    try {
      const res = await save({ data: { teamId, rating } });
      if (res.ok) toast.success(rating === null ? "Varsayılan güce döndü." : "Takım gücü kaydedildi.");
      else toast.error(res.error);
      setValues((v) => {
        const next = { ...v };
        delete next[teamId];
        return next;
      });
      await onChange();
    } catch {
      toast.error("Kaydedilemedi.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="rounded-xl border border-red-400/35 bg-card p-4">
      <h2 className="text-lg">⚽ Sanal futbol: takım güçleri</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        1 ile 100 arası bir güç ver. Güçlü takım daha sık kazanır, ama zayıf takım da sürpriz yapabilir; oranlar bu farka göre
        otomatik hesaplanır. Ayarlamazsan her takıma sabit bir güç verilir.
      </p>
      {ratings.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Önce takım ekle.</p>
      ) : (
        <ul className="mt-3 grid gap-2 sm:grid-cols-2">
          {ratings.map((t) => {
            const v = values[t.id] ?? String(t.rating);
            const n = Math.floor(Number(v));
            const valid = Number.isFinite(n) && n >= 1 && n <= 100;
            return (
              <li key={t.id} className="flex items-center gap-2 rounded-lg bg-background/30 px-3 py-2">
                <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                  {t.name}
                  {!t.custom && <span className="ml-1 text-[10px] font-normal text-muted-foreground">(varsayılan)</span>}
                </span>
                <Input
                  type="number"
                  min={1}
                  max={100}
                  inputMode="numeric"
                  value={v}
                  aria-label={`${t.name} gücü`}
                  className="h-8 w-16"
                  onChange={(e) => setValues((x) => ({ ...x, [t.id]: e.target.value }))}
                />
                <Button type="button" size="sm" disabled={!valid || busyId === t.id || n === t.rating} onClick={() => void apply(t.id, n)}>
                  Kaydet
                </Button>
                {t.custom && (
                  <Button type="button" size="sm" variant="outline" disabled={busyId === t.id} onClick={() => void apply(t.id, null)}>
                    ↺
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function PlayersPanel({
  players,
  onChange,
}: {
  players: { id: string; name: string; logo: string | null; players: string[]; custom: boolean }[];
  onChange: () => Promise<void>;
}) {
  const save = useServerFn(setTeamPlayers);
  const [open, setOpen] = useState<string | null>(null);
  const [values, setValues] = useState<Record<string, string[]>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  function rowValues(t: { id: string; players: string[] }) {
    return values[t.id] ?? t.players;
  }

  async function apply(teamId: string, next: string[] | null) {
    setBusyId(teamId);
    try {
      const res = await save({ data: { teamId, players: next } });
      if (res.ok) toast.success(next === null ? "Varsayılan kadroya döndü." : "Kadro kaydedildi.");
      else toast.error(res.error);
      setValues((v) => {
        const n = { ...v };
        delete n[teamId];
        return n;
      });
      await onChange();
    } catch {
      toast.error("Kaydedilemedi.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section className="rounded-xl border border-red-400/35 bg-card p-4">
      <h2 className="text-lg">🏃 Sanal futbol: 7'ye 7 kadrolar</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Her takıma 7 oyuncu ismi ver; goller sahada bu isimlerden birine yazılır. Ayarlamazsan "Oyuncu 1..7" kullanılır.
      </p>
      {players.length === 0 ? (
        <p className="mt-3 text-sm text-muted-foreground">Önce takım ekle.</p>
      ) : (
        <ul className="mt-3 space-y-2">
          {players.map((t) => {
            const v = rowValues(t);
            const dirty = JSON.stringify(v) !== JSON.stringify(t.players);
            const isOpen = open === t.id;
            return (
              <li key={t.id} className="rounded-lg bg-background/30 p-3">
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-2 text-left"
                  onClick={() => setOpen(isOpen ? null : t.id)}
                >
                  <span className="min-w-0 flex-1 truncate text-sm font-semibold">
                    {t.name}
                    {!t.custom && <span className="ml-1 text-[10px] font-normal text-muted-foreground">(varsayılan)</span>}
                  </span>
                  <span className="text-xs text-muted-foreground">{isOpen ? "Gizle" : "Kadroyu düzenle"}</span>
                </button>
                {isOpen && (
                  <div className="mt-3 space-y-2">
                    <div className="grid gap-1.5 sm:grid-cols-2">
                      {Array.from({ length: 7 }, (_, i) => (
                        <Input
                          key={i}
                          value={v[i] ?? ""}
                          maxLength={24}
                          placeholder={`Oyuncu ${i + 1}`}
                          aria-label={`${t.name} ${i + 1}. oyuncu`}
                          className="h-8"
                          onChange={(e) => {
                            const next = [...v];
                            next[i] = e.target.value;
                            setValues((x) => ({ ...x, [t.id]: next }));
                          }}
                        />
                      ))}
                    </div>
                    <div className="flex gap-2">
                      <Button type="button" size="sm" disabled={!dirty || busyId === t.id} onClick={() => void apply(t.id, v)}>
                        Kaydet
                      </Button>
                      {t.custom && (
                        <Button type="button" size="sm" variant="outline" disabled={busyId === t.id} onClick={() => void apply(t.id, null)}>
                          Varsayılana dön
                        </Button>
                      )}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function BannerPanel({ banners, onChange }: { banners: BannerDTO[]; onChange: () => Promise<void> }) {
  const add = useServerFn(addBanner);
  const remove = useServerFn(deleteBanner);
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState<string | null>(null);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const file = fd.get("image");
    const title = String(fd.get("title") ?? "").trim();
    const untilRaw = String(fd.get("until") ?? "");
    if (!(file instanceof File) || file.size === 0) {
      toast.error("Bir görsel seç.");
      return;
    }
    const until = untilRaw ? new Date(untilRaw) : null;
    if (until && Number.isNaN(until.getTime())) {
      toast.error("Bitiş tarihi geçersiz.");
      return;
    }
    setBusy(true);
    try {
      const image = await shrinkBanner(file);
      const res = await add({ data: { image, title, until: until ? until.toISOString() : null } });
      if (res.ok) {
        toast.success("Görsel ana sayfaya eklendi.");
        form.reset();
      } else {
        toast.error(res.error);
      }
      await onChange();
    } catch {
      toast.error("Görsel eklenemedi. Başka bir dosya dene.");
    } finally {
      setBusy(false);
    }
  }

  async function onRemove(id: string) {
    setRemoving(id);
    try {
      const res = await remove({ data: { id } });
      if (res.ok) toast.success("Görsel silindi.");
      else toast.error(res.error);
      await onChange();
    } catch {
      toast.error("Görsel silinemedi.");
    } finally {
      setRemoving(null);
    }
  }

  return (
    <section className="rounded-xl border border-red-400/35 bg-card p-4">
      <h2 className="text-lg">🖼️ Maç günü görselleri</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Eklediğin görseller ana sayfada, maçların üstünde görünür. Birden fazla görsel varsa kendiliğinden döner.
      </p>
      <form onSubmit={onSubmit} noValidate className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1 sm:col-span-2">
          <Label htmlFor="banner-image">Görsel</Label>
          <Input id="banner-image" name="image" type="file" accept="image/*" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="banner-title">Başlık (isteğe bağlı)</Label>
          <Input id="banner-title" name="title" maxLength={80} placeholder="ör. Derbi günü!" />
        </div>
        <div className="space-y-1">
          <Label htmlFor="banner-until">Yayından kalkacağı tarih (isteğe bağlı)</Label>
          <Input id="banner-until" name="until" type="datetime-local" />
        </div>
        <div className="sm:col-span-2">
          <Button type="submit" disabled={busy}>
            <Plus /> {busy ? "Yükleniyor…" : "Görseli ekle"}
          </Button>
        </div>
      </form>
      {banners.length > 0 && (
        <ul className="mt-4 grid gap-3 sm:grid-cols-2">
          {banners.map((b) => {
            const expired = b.until !== null && new Date(b.until).getTime() <= Date.now();
            return (
              <li key={b.id} className="overflow-hidden rounded-xl border border-border bg-background/30">
                <img src={b.url} alt={b.title || "Maç günü görseli"} loading="lazy" className="block h-32 w-full object-cover" />
                <div className="flex items-center justify-between gap-2 p-2.5 text-sm">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">{b.title || "Başlıksız"}</span>
                    <span className="text-xs text-muted-foreground">
                      {expired ? "⏹ Süresi doldu" : b.until ? `Bitiş: ${formatKickoff(b.until)}` : "Süresiz yayında"}
                    </span>
                  </span>
                  <Button
                    type="button"
                    variant="destructive"
                    size="icon"
                    aria-label="Görseli sil"
                    disabled={removing === b.id}
                    onClick={() => void onRemove(b.id)}
                  >
                    <Trash2 />
                  </Button>
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

function SeasonPanel({ onChange }: { onChange: () => Promise<void> }) {
  const reset = useServerFn(resetSeason);
  const [name, setName] = useState("");
  const [word, setWord] = useState("");
  const [busy, setBusy] = useState(false);
  const ready = name.trim().length > 0 && word === "SIFIRLA";

  async function onReset() {
    setBusy(true);
    try {
      const res = await reset({ data: { name: name.trim(), confirm: "SIFIRLA" } });
      if (res.ok) {
        toast.success("Sezon bitti: şampiyonlar kaydedildi, herkesin puanı 1000'e döndü.");
        setName("");
        setWord("");
      } else {
        toast.error(res.error);
      }
      await onChange();
    } catch {
      toast.error("Sezon sıfırlanamadı.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="rounded-xl border border-red-400/35 bg-card p-4">
      <h2 className="text-lg">🏆 Sezonu bitir</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        İlk üç oyuncu "Şampiyonlar" listesine kaydedilir ve <strong>herkesin puanı 1000'e döner</strong>. Bu işlem geri
        alınamaz. Bekleyen kupon varsa önce maçları sonuçlandırmalısın.
      </p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <div className="space-y-1">
          <Label htmlFor="season-name">Sezon adı</Label>
          <Input id="season-name" value={name} maxLength={40} placeholder="ör. Season 9" onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="space-y-1">
          <Label htmlFor="season-confirm">Onay için SIFIRLA yaz</Label>
          <Input id="season-confirm" value={word} placeholder="SIFIRLA" onChange={(e) => setWord(e.target.value)} />
        </div>
      </div>
      <Button className="mt-3" variant="destructive" disabled={!ready || busy} onClick={() => void onReset()}>
        {busy ? "Sıfırlanıyor…" : "Sezonu bitir ve puanları sıfırla"}
      </Button>
    </section>
  );
}

function ArchivePanel({
  matches,
  teams,
  onChange,
}: {
  matches: ArchivedMatchDTO[];
  teams: TeamDTO[];
  onChange: () => Promise<void>;
}) {
  const remove = useServerFn(deleteArchivedMatch);
  const add = useServerFn(addArchivedMatch);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  async function onAdd(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    const fd = new FormData(form);
    const homeTeamId = String(fd.get("home") ?? "");
    const awayTeamId = String(fd.get("away") ?? "");
    const kickoffRaw = String(fd.get("kickoff") ?? "");
    const hs = String(fd.get("homeScore") ?? "").trim();
    const as = String(fd.get("awayScore") ?? "").trim();
    if (!homeTeamId || !awayTeamId) { toast.error("İki takımı da seç."); return; }
    if (homeTeamId === awayTeamId) { toast.error("Takımlar farklı olmalı."); return; }
    const kickoff = new Date(kickoffRaw);
    if (!kickoffRaw || Number.isNaN(kickoff.getTime())) { toast.error("Maç tarihini seç."); return; }
    if ((hs === "") !== (as === "")) { toast.error("Skoru iki takım için de gir ya da ikisini de boş bırak."); return; }
    const homeScore = hs === "" ? null : Number(hs);
    const awayScore = as === "" ? null : Number(as);
    setAdding(true);
    try {
      const res = await add({
        data: {
          homeTeamId,
          awayTeamId,
          league: String(fd.get("league") ?? "").trim(),
          kickoff: kickoff.toISOString(),
          homeScore,
          awayScore,
        },
      });
      if (res.ok) {
        toast.success("Maç arşive eklendi.");
        form.reset();
      } else {
        toast.error(res.error);
      }
      await onChange();
    } catch {
      toast.error("Maç arşive eklenemedi.");
    } finally {
      setAdding(false);
    }
  }

  async function onDelete(match: ArchivedMatchDTO) {
    const title = `${match.homeName} – ${match.awayName}`;
    if (
      !window.confirm(
        `${title} maçı arşivden kalıcı olarak silinsin mi? Bu işlem geri alınamaz.`,
      )
    ) {
      return;
    }
    setBusyId(match.id);
    try {
      const res = await remove({ data: { id: match.id } });
      if (res.ok) toast.success("Maç arşivden kalıcı olarak silindi.");
      else toast.error(res.error);
      await onChange();
    } catch {
      toast.error("Maç silinemedi.");
    } finally {
      setBusyId(null);
    }
  }

  return (
    <section aria-labelledby="archive-title" className="rounded-xl border border-red-400/35 bg-card p-4">
      <h2 id="archive-title" className="text-xl text-accent">
        Arşiv ({matches.length})
      </h2>
      <form onSubmit={onAdd} noValidate className="mt-3 space-y-3 rounded-xl border border-border bg-background/30 p-3">
        <p className="text-sm font-semibold">Arşive maç ekle</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="arc-home">Ev sahibi</Label>
            <select id="arc-home" name="home" defaultValue="" className="h-9 w-full rounded-lg border border-border bg-secondary px-2 text-sm">
              <option value="" disabled>
                Takım seç
              </option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="arc-away">Deplasman</Label>
            <select id="arc-away" name="away" defaultValue="" className="h-9 w-full rounded-lg border border-border bg-secondary px-2 text-sm">
              <option value="" disabled>
                Takım seç
              </option>
              {teams.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="arc-kickoff">Tarih ve saat</Label>
            <Input id="arc-kickoff" name="kickoff" type="datetime-local" />
          </div>
          <div className="space-y-1">
            <Label htmlFor="arc-league">Lig (isteğe bağlı)</Label>
            <Input id="arc-league" name="league" maxLength={60} placeholder="ör. RTFL Season 8" />
          </div>
          <div className="space-y-1 sm:col-span-2">
            <Label htmlFor="arc-hs">Skor (boş bırakılırsa "Sonuçsuz")</Label>
            <div className="flex items-center gap-2">
              <Input id="arc-hs" name="homeScore" type="number" min={0} max={99} inputMode="numeric" className="w-20" aria-label="Ev sahibi skoru" />
              <span className="text-muted-foreground">–</span>
              <Input name="awayScore" type="number" min={0} max={99} inputMode="numeric" className="w-20" aria-label="Deplasman skoru" />
            </div>
          </div>
        </div>
        <Button type="submit" disabled={adding || teams.length < 2}>
          <Plus /> {adding ? "Ekleniyor…" : "Arşive ekle"}
        </Button>
      </form>
      {matches.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Arşivde maç yok.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border text-sm">
          {matches.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 py-2">
              <div className="flex min-w-0 flex-1 basis-56 items-center gap-2">
                <TeamLogo name={m.homeName} logo={m.homeLogo} className="size-7" />
                <TeamLogo name={m.awayName} logo={m.awayLogo} className="size-7" />
                <div className="min-w-0">
                  <p className="truncate font-semibold">
                    {m.homeName} – {m.awayName}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {m.league ? `${m.league} · ` : ""}
                    {formatKickoff(m.kickoff)}
                  </p>
                </div>
              </div>
              <span className="shrink-0 text-xs text-muted-foreground">
                {m.cancelled
                  ? "FFT"
                  : m.homeScore !== null && m.awayScore !== null
                    ? `${m.homeScore} - ${m.awayScore}`
                    : "Sonuçsuz"}
              </span>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`${m.homeName} – ${m.awayName} maçını arşivden kalıcı sil`}
                disabled={busyId === m.id}
                onClick={() => onDelete(m)}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
function AdminLoginsPanel({ logins }: { logins: AdminLoginDTO[] }) {
  return (
    <section aria-labelledby="admin-logins-title" className="rounded-xl border border-red-400/35 bg-card p-4">
      <h2 id="admin-logins-title" className="text-xl text-accent">
        Yönetici girişleri
      </h2>
      <p className="mt-1 text-xs text-muted-foreground">
        Yönetici koduyla yapılan son {logins.length} giriş. Tanımadığın bir isim görürsen kodu değiştir.
      </p>
      {logins.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Henüz kayıtlı giriş yok.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border text-sm">
          {logins.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-3 py-2">
              <span className="truncate font-semibold">{l.name}</span>
              <span className="shrink-0 text-muted-foreground">{formatKickoff(l.at)}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MembersPanel({ members, onChange }: { members: MemberDTO[]; onChange: () => Promise<void> }) {
  const remove = useServerFn(deleteMember);
  const grant = useServerFn(addPoints);
  const [amounts, setAmounts] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);

  async function onGrant(member: MemberDTO) {
    const raw = (amounts[member.id] ?? "").trim();
    const amount = /^\d{1,7}$/.test(raw) ? Number(raw) : 0;
    if (amount < 1 || amount > 1_000_000) {
      toast.error("Eklenecek puanı tam sayı olarak yaz (1 – 1.000.000).");
      return;
    }
    setBusyId(member.id);
    try {
      const res = await grant({ data: { id: member.id, amount } });
      if (res.ok) {
        toast.success(`${member.name} üyesine ${formatPoints(amount)} puan eklendi. Yeni puanı: ${formatPoints(res.balance)}`);
        setAmounts((prev) => ({ ...prev, [member.id]: "" }));
      } else toast.error(res.error);
      await onChange();
    } catch {
      toast.error("Puan eklenemedi.");
    } finally {
      setBusyId(null);
    }
  }

  async function onDelete(member: MemberDTO) {
    if (!window.confirm(`${member.name} kaydı, puanı ve tahminleriyle birlikte silinsin mi?`)) return;
    try {
      const res = await remove({ data: { id: member.id } });
      if (res.ok) toast.success("Üye silindi.");
      else toast.error(res.error);
      await onChange();
    } catch {
      toast.error("Üye silinemedi.");
    }
  }

  return (
    <section aria-labelledby="members-title" className="rounded-xl border border-red-400/35 bg-card p-4">
      <h2 id="members-title" className="text-xl text-accent">
        Kayıtlı üyeler ({members.length})
      </h2>
      {members.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Henüz kayıt olan yok.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border text-sm">
          {members.map((m) => (
            <li key={m.id} className="flex flex-wrap items-center gap-3 py-2">
              <div className="min-w-0 flex-1 basis-40">
                <p className="truncate font-semibold">{m.name}</p>
                <p className="text-xs text-muted-foreground">Kayıt: {formatKickoff(m.createdAt)}</p>
              </div>
              <span className="shrink-0 font-semibold text-accent">{formatPoints(m.balance)} puan</span>
              <form
                className="flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  void onGrant(m);
                }}
              >
                <Input
                  aria-label={`${m.name} üyesine eklenecek puan`}
                  inputMode="numeric"
                  placeholder="Puan"
                  className="w-24"
                  value={amounts[m.id] ?? ""}
                  onChange={(e) => setAmounts((prev) => ({ ...prev, [m.id]: e.target.value }))}
                />
                <Button type="submit" size="sm" variant="secondary" disabled={busyId === m.id}>
                  <Plus /> Puan ekle
                </Button>
              </form>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`${m.name} üyesini sil`}
                onClick={() => onDelete(m)}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function CouponsPanel({ coupons }: { coupons: AdminCouponDTO[] }) {
  const [member, setMember] = useState("");
  const names = useMemo(
    () => [...new Set(coupons.map((c) => c.playerName))].sort((a, b) => a.localeCompare(b, "tr")),
    [coupons],
  );
  const shown = member ? coupons.filter((c) => c.playerName === member) : coupons;

  return (
    <section aria-labelledby="all-coupons-title" className="rounded-xl border border-red-400/35 bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 id="all-coupons-title" className="text-xl text-accent">
          Gönderilen tahminler ({shown.length})
        </h2>
        {names.length > 1 && (
          <div className="w-full sm:w-56">
            <Label htmlFor="coupon-member" className="sr-only">
              Üyeye göre göster
            </Label>
            <select
              id="coupon-member"
              className={selectClass}
              value={member}
              onChange={(e) => setMember(e.target.value)}
            >
              <option value="">Tüm üyeler</option>
              {names.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </div>
        )}
      </div>
      {shown.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Henüz tahmin gönderen yok.</p>
      ) : (
        <ul className="mt-3 grid gap-3 md:grid-cols-2">
          {shown.map((c) => (
            <CouponCard key={c.id} coupon={c} playerName={c.playerName} />
          ))}
        </ul>
      )}
    </section>
  );
}

function TeamsPanel({ teams, onChange }: { teams: TeamDTO[]; onChange: () => Promise<void> }) {
  const add = useServerFn(addTeam);
  const remove = useServerFn(deleteTeam);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const name = String(form.get("name") ?? "").trim();
    const file = form.get("logo");
    if (!name) {
      toast.error("Takım adını yaz.");
      return;
    }
    setBusy(true);
    try {
      const logo = file instanceof File && file.size > 0 ? await fileToLogoDataUrl(file) : null;
      const res = await add({ data: { name, logo } });
      if (res.ok) {
        toast.success("Takım eklendi.");
        formEl.reset();
        await onChange();
      } else {
        toast.error(res.error);
      }
    } catch {
      toast.error("Takım eklenemedi.");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(team: TeamDTO) {
    if (!window.confirm(`${team.name} ve bu takımın maçları silinsin mi?`)) return;
    try {
      await remove({ data: { id: team.id } });
      toast.success("Takım silindi.");
      await onChange();
    } catch {
      toast.error("Takım silinemedi.");
    }
  }

  return (
    <section aria-labelledby="teams-title" className="rounded-xl border border-red-400/35 bg-card p-4">
      <h2 id="teams-title" className="text-xl text-accent">
        Takımlar
      </h2>
      <form onSubmit={onSubmit} className="mt-3 space-y-3" noValidate>
        <div className="space-y-2">
          <Label htmlFor="team-name">Takım adı</Label>
          <Input id="team-name" name="name" maxLength={40} />
        </div>
        <div className="space-y-2">
          <Label htmlFor="team-logo">Logo</Label>
          <Input id="team-logo" name="logo" type="file" accept="image/*" />
        </div>
        <Button type="submit" disabled={busy}>
          {busy ? "Ekleniyor…" : "Takım ekle"}
        </Button>
      </form>
      {teams.length > 0 && (
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {teams.map((t) => (
            <li key={t.id} className="flex items-center gap-2 rounded-md bg-secondary p-2 text-sm">
              <TeamLogo name={t.name} logo={t.logo} className="size-8" />
              <span className="min-w-0 flex-1 truncate font-medium">{t.name}</span>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`${t.name} takımını sil`}
                onClick={() => onDelete(t)}
              >
                <Trash2 />
              </Button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function MatchForm({ teams, onChange }: { teams: TeamDTO[]; onChange: () => Promise<void> }) {
  const add = useServerFn(addMatch);
  const [busy, setBusy] = useState(false);

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formEl = e.currentTarget;
    const form = new FormData(formEl);
    const homeTeamId = String(form.get("home") ?? "");
    const awayTeamId = String(form.get("away") ?? "");
    const kickoffRaw = String(form.get("kickoff") ?? "");
    const favoriteRaw = String(form.get("favorite") ?? "");
    if (!homeTeamId || !awayTeamId) {
      toast.error("İki takımı da seç.");
      return;
    }
    if (homeTeamId === awayTeamId) {
      toast.error("Takımlar farklı olmalı.");
      return;
    }
    const kickoff = new Date(kickoffRaw);
    if (!kickoffRaw || Number.isNaN(kickoff.getTime())) {
      toast.error("Maç tarihini ve saatini seç.");
      return;
    }
    const odds: Record<string, number> = {};
    for (const g of MARKET_GROUPS) {
      for (const o of g.options) {
        const raw = String(form.get(`odd-${o.key}`) ?? "").trim();
        if (!raw) continue;
        const value = parseOdd(raw);
        if (value === null) {
          toast.error(`${g.title} – ${o.label}: geçerli bir puan çarpanı yaz (örn. 1.85).`);
          return;
        }
        odds[o.key] = value;
      }
    }
    if (Object.keys(odds).length === 0) {
      toast.error("En az bir puan çarpanı gir.");
      return;
    }
    setBusy(true);
    try {
      await add({
        data: {
          homeTeamId,
          awayTeamId,
          league: String(form.get("league") ?? "").trim(),
          kickoff: kickoff.toISOString(),
          odds,
          favorite: favoriteRaw === "home" || favoriteRaw === "away" ? favoriteRaw : null,
        },
      });
      toast.success("Maç eklendi.");
      formEl.reset();
      await onChange();
    } catch {
      toast.error("Maç eklenemedi.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-labelledby="match-form-title" className="rounded-xl border border-red-400/35 bg-card p-4">
      <h2 id="match-form-title" className="text-xl text-accent">
        Maç ekle
      </h2>
      {teams.length < 2 ? (
        <p className="mt-2 text-sm text-muted-foreground">Maç eklemek için önce en az iki takım ekle.</p>
      ) : (
        <form onSubmit={onSubmit} className="mt-3 space-y-4" noValidate>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="home">Ev sahibi</Label>
              <select id="home" name="home" className={selectClass} defaultValue="">
                <option value="" disabled>
                  Seç
                </option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="away">Deplasman</Label>
              <select id="away" name="away" className={selectClass} defaultValue="">
                <option value="" disabled>
                  Seç
                </option>
                {teams.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="league">Lig / turnuva</Label>
              <Input id="league" name="league" maxLength={60} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="kickoff">Tarih ve saat</Label>
              <Input id="kickoff" name="kickoff" type="datetime-local" />
            </div>
            <div className="space-y-2 sm:col-span-2">
              <Label htmlFor="favorite">Favori takım</Label>
              <select id="favorite" name="favorite" className={selectClass} defaultValue="">
                <option value="">Favori yok</option>
                <option value="home">Ev sahibi</option>
                <option value="away">Deplasman</option>
              </select>
            </div>
          </div>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Puan çarpanları — boş bıraktığın seçenek sitede görünmez. Ekstra tahminleri maçı
              ekledikten sonra aşağıdaki maç listesinden eklersin.
            </p>
            {MARKET_GROUPS.map((g) => (
              <fieldset key={g.id}>
                <legend className="mb-1 text-sm font-medium">{g.title}</legend>
                <div className="flex gap-2">
                  {g.options.map((o) => (
                    <div key={o.key} className="flex-1">
                      <Label htmlFor={`odd-${o.key}`} className="text-xs text-muted-foreground">
                        {o.label}
                      </Label>
                      <Input
                        id={`odd-${o.key}`}
                        name={`odd-${o.key}`}
                        inputMode="decimal"
                        placeholder="1.85"
                      />
                    </div>
                  ))}
                </div>
              </fieldset>
            ))}
          </div>
          <Button type="submit" disabled={busy}>
            {busy ? "Ekleniyor…" : "Maç ekle"}
          </Button>
        </form>
      )}
    </section>
  );
}

function MatchRow({
  match,
  home,
  away,
  onChange,
}: {
  match: MatchDTO;
  home: TeamDTO | undefined;
  away: TeamDTO | undefined;
  onChange: () => Promise<void>;
}) {
  const remove = useServerFn(deleteMatch);
  const settle = useServerFn(settleMatch);
  const favorite = useServerFn(setFavorite);
  const dropExtra = useServerFn(removeExtra);
  const reschedule = useServerFn(setKickoff);
  const cancel = useServerFn(cancelMatch);
  const [newTime, setNewTime] = useState("");
  const [winners, setWinners] = useState<Record<string, string>>({});
  const [homeScore, setHomeScore] = useState("");
  const [awayScore, setAwayScore] = useState("");
  const [busy, setBusy] = useState(false);
  const finished = match.cancelled || (match.homeScore !== null && match.awayScore !== null);
  const title = `${home?.name ?? "?"} – ${away?.name ?? "?"}`;

  async function onCancel() {
    if (
      !window.confirm(
        `${title} maçı FFT ile iptal edilsin mi? Bu maça gönderilen tahminler iptal sayılır, puanlar geri döner. Sonradan değiştirilemez.`,
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await cancel({ data: { id: match.id } });
      if (res.ok) toast.success("Maç iptal edildi, puanlar geri verildi.");
      else toast.error(res.error);
      await onChange();
    } catch {
      toast.error("Maç iptal edilemedi.");
    } finally {
      setBusy(false);
    }
  }

  async function onSettle() {
    if (!/^\d{1,2}$/.test(homeScore) || !/^\d{1,2}$/.test(awayScore)) {
      toast.error("İki takımın da gol sayısını yaz.");
      return;
    }
    if (match.extras.some((g) => !winners[g.id])) {
      toast.error("Her ekstra tahmin için kazanan seçeneği seç.");
      return;
    }
    if (!window.confirm(`${title} sonucu ${homeScore} - ${awayScore} olarak kaydedilsin mi? Sonradan değiştirilemez.`)) {
      return;
    }
    setBusy(true);
    try {
      const res = await settle({
        data: {
          id: match.id,
          homeScore: Number(homeScore),
          awayScore: Number(awayScore),
          extraWinners: winners,
        },
      });
      if (res.ok) toast.success("Sonuç girildi, tahminler hesaplandı.");
      else toast.error(res.error);
      await onChange();
    } catch {
      toast.error("Sonuç girilemedi.");
    } finally {
      setBusy(false);
    }
  }

  async function onKickoff(iso: string) {
    try {
      const res = await reschedule({ data: { id: match.id, kickoff: iso } });
      if (res.ok) {
        toast.success(`Maç saati ${formatKickoff(iso)} olarak güncellendi.`);
        setNewTime("");
      } else toast.error(res.error);
      await onChange();
    } catch {
      toast.error("Maç saati değiştirilemedi.");
    }
  }

  function onExactTime() {
    const d = new Date(newTime);
    if (!newTime || Number.isNaN(d.getTime())) {
      toast.error("Yeni tarih ve saati seç.");
      return;
    }
    void onKickoff(d.toISOString());
  }

  async function onFavorite(value: string) {
    try {
      await favorite({ data: { id: match.id, favorite: value === "home" || value === "away" ? value : null } });
      toast.success("Favori güncellendi.");
      await onChange();
    } catch {
      toast.error("Favori kaydedilemedi.");
    }
  }

  async function onRemoveExtra(extra: MarketGroup) {
    if (!window.confirm(`"${extra.title}" ekstra tahmini kaldırılsın mı?`)) return;
    try {
      const res = await dropExtra({ data: { matchId: match.id, extraId: extra.id } });
      if (res.ok) toast.success("Ekstra tahmin kaldırıldı.");
      else toast.error(res.error);
      await onChange();
    } catch {
      toast.error("Ekstra tahmin kaldırılamadı.");
    }
  }

  async function onDelete() {
    if (!window.confirm(`${title} maçı silinsin mi? Bekleyen tahminlerde bu maç iptal sayılır.`)) return;
    try {
      await remove({ data: { id: match.id } });
      toast.success("Maç silindi.");
      await onChange();
    } catch {
      toast.error("Maç silinemedi.");
    }
  }

  return (
    <li className="flex flex-wrap items-center gap-3 py-3 text-sm">
      <div className="flex min-w-0 flex-1 basis-56 items-center gap-2">
        <TeamLogo name={home?.name ?? "?"} logo={home?.logo} className="size-8" />
        <TeamLogo name={away?.name ?? "?"} logo={away?.logo} className="size-8" />
        <div className="min-w-0">
          <p className="truncate font-semibold">{title}</p>
          <p className="text-xs text-muted-foreground">
            {match.league ? `${match.league} · ` : ""}
            {formatKickoff(match.kickoff)}
          </p>
        </div>
      </div>
      {match.cancelled ? (
        <span className="rounded-md border border-destructive/50 bg-destructive/15 px-2.5 py-1 text-sm font-bold text-destructive">
          FFT · Maç iptal edildi
        </span>
      ) : finished ? (
        <span className="font-display text-lg text-accent">
          {match.homeScore} - {match.awayScore}
        </span>
      ) : (
        <div className="flex items-center gap-2">
          <Input
            aria-label={`${home?.name ?? "Ev sahibi"} gol`}
            inputMode="numeric"
            className="w-14 text-center"
            value={homeScore}
            onChange={(e) => setHomeScore(e.target.value)}
          />
          <span aria-hidden="true">-</span>
          <Input
            aria-label={`${away?.name ?? "Deplasman"} gol`}
            inputMode="numeric"
            className="w-14 text-center"
            value={awayScore}
            onChange={(e) => setAwayScore(e.target.value)}
          />
          <Button size="sm" disabled={busy} onClick={onSettle}>
            Sonucu gir
          </Button>
          <Button
            size="sm"
            variant="destructive"
            disabled={busy}
            aria-label={`${title} maçını FFT ile iptal et`}
            onClick={onCancel}
          >
            FFT
          </Button>
        </div>
      )}
      <Button variant="ghost" size="icon" aria-label={`${title} maçını sil`} onClick={onDelete}>
        <Trash2 />
      </Button>
      {!finished && (
        <div className="basis-full space-y-3 rounded-md bg-secondary/60 p-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-muted-foreground">Maçı ileri al</span>
            {[
              [15, "+15 dk"],
              [30, "+30 dk"],
              [60, "+1 saat"],
            ].map(([minutes, text]) => (
              <Button
                key={minutes}
                size="sm"
                variant="secondary"
                onClick={() => onKickoff(shiftKickoff(match.kickoff, Number(minutes)))}
              >
                {text}
              </Button>
            ))}
            <Input
              type="datetime-local"
              aria-label={`${title} yeni tarih ve saat`}
              className="w-auto"
              value={newTime || toLocalInput(match.kickoff)}
              onChange={(e) => setNewTime(e.target.value)}
            />
            <Button size="sm" disabled={!newTime} onClick={onExactTime}>
              Saati kaydet
            </Button>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Label htmlFor={`fav-${match.id}`} className="text-xs text-muted-foreground">
              Favori takım
            </Label>
            <select
              id={`fav-${match.id}`}
              className={`${selectClass} w-auto min-w-40`}
              value={match.favorite ?? ""}
              onChange={(e) => onFavorite(e.target.value)}
            >
              <option value="">Favori yok</option>
              <option value="home">{home?.name ?? "Ev sahibi"}</option>
              <option value="away">{away?.name ?? "Deplasman"}</option>
            </select>
          </div>
          {match.extras.length > 0 && (
            <ul className="space-y-2">
              {match.extras.map((g) => (
                <li key={g.id} className="flex flex-wrap items-center gap-2 rounded-md bg-background/60 p-2">
                  <div className="min-w-0 flex-1 basis-48">
                    <p className="font-semibold">{g.title}</p>
                    <p className="text-xs text-muted-foreground">
                      {g.options
                        .map((o) => `${o.label} ${match.odds[o.key] !== undefined ? `${match.odds[o.key]}x` : ""}`)
                        .join(" · ")}
                    </p>
                  </div>
                  <select
                    aria-label={`${g.title} kazanan seçenek`}
                    className={`${selectClass} w-auto min-w-40`}
                    value={winners[g.id] ?? ""}
                    onChange={(e) => setWinners((prev) => ({ ...prev, [g.id]: e.target.value }))}
                  >
                    <option value="">Kazanan seçenek…</option>
                    {g.options.map((o) => (
                      <option key={o.key} value={o.key}>
                        {o.label}
                      </option>
                    ))}
                    <option value={EXTRA_NONE}>Hiçbiri kazanmadı</option>
                  </select>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={`${g.title} ekstra tahminini kaldır`}
                    onClick={() => onRemoveExtra(g)}
                  >
                    <X />
                  </Button>
                </li>
              ))}
            </ul>
          )}
          <ExtraForm matchId={match.id} onChange={onChange} />
        </div>
      )}
    </li>
  );
}

type ExtraRow = { label: string; odd: string };
const emptyRows = (): ExtraRow[] => Array.from({ length: MIN_EXTRA_OPTIONS }, () => ({ label: "", odd: "" }));

function ExtraForm({ matchId, onChange }: { matchId: string; onChange: () => Promise<void> }) {
  const add = useServerFn(addExtra);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState("");
  const [rows, setRows] = useState<ExtraRow[]>(emptyRows);
  const [busy, setBusy] = useState(false);

  function setRow(index: number, patch: Partial<ExtraRow>) {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!title.trim()) {
      toast.error("Ekstra tahminin başlığını yaz.");
      return;
    }
    const options: { label: string; odd: number }[] = [];
    for (const r of rows) {
      const odd = parseOdd(r.odd);
      if (!r.label.trim() || odd === null) {
        toast.error("Her seçeneğe bir ad ve geçerli bir puan çarpanı yaz (örn. 1.85).");
        return;
      }
      options.push({ label: r.label.trim(), odd });
    }
    setBusy(true);
    try {
      const res = await add({ data: { matchId, title: title.trim(), options } });
      if (res.ok) {
        toast.success("Ekstra tahmin eklendi.");
        setTitle("");
        setRows(emptyRows());
        setOpen(false);
      } else {
        toast.error(res.error);
      }
      await onChange();
    } catch {
      toast.error("Ekstra tahmin eklenemedi.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <Button variant="secondary" size="sm" onClick={() => setOpen(true)}>
        <Plus /> Ekstra tahmin ekle
      </Button>
    );
  }

  return (
    <form onSubmit={onSubmit} className="space-y-3 rounded-md border border-border bg-card p-3" noValidate>
      <div className="space-y-2">
        <Label htmlFor={`extra-title-${matchId}`}>Ekstra tahmin başlığı</Label>
        <Input
          id={`extra-title-${matchId}`}
          maxLength={40}
          placeholder="İlk golü kim atar?"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
        />
      </div>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="flex items-center gap-2">
            <Input
              aria-label={`${i + 1}. seçenek adı`}
              maxLength={24}
              placeholder={`${i + 1}. seçenek`}
              value={r.label}
              onChange={(e) => setRow(i, { label: e.target.value })}
            />
            <Input
              aria-label={`${i + 1}. seçenek puan çarpanı`}
              inputMode="decimal"
              placeholder="1.85"
              className="w-24"
              value={r.odd}
              onChange={(e) => setRow(i, { odd: e.target.value })}
            />
            {rows.length > MIN_EXTRA_OPTIONS && (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`${i + 1}. seçeneği çıkar`}
                onClick={() => setRows((prev) => prev.filter((_, j) => j !== i))}
              >
                <X />
              </Button>
            )}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap gap-2">
        {rows.length < MAX_EXTRA_OPTIONS && (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            onClick={() => setRows((prev) => [...prev, { label: "", odd: "" }])}
          >
            <Plus /> Seçenek ekle
          </Button>
        )}
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? "Ekleniyor…" : "Kaydet"}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
          Vazgeç
        </Button>
      </div>
    </form>
  );
}
