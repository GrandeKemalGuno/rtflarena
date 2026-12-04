import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useServerFn } from "@tanstack/react-start";
import { Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { CouponCard } from "@/components/coupon-card";
import { SiteHeader } from "@/components/site-header";
import { TeamLogo } from "@/components/team-logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  addMatch,
  addTeam,
  deleteMatch,
  deleteMember,
  deleteTeam,
  getAdminBoard,
  settleMatch,
  type AdminCouponDTO,
  type AdminLoginDTO,
  type MatchDTO,
  type MemberDTO,
  type TeamDTO,
} from "@/lib/bet.functions";
import { formatKickoff, formatPoints } from "@/lib/format";
import { fileToLogoDataUrl } from "@/lib/logo";
import { MARKET_GROUPS, parseOdd } from "@/lib/markets";

export const Route = createFileRoute("/yonetim")({
  loader: () => getAdminBoard(),
  head: () => ({
    meta: [
      { title: "Yönetim — RTFL Bet" },
      { name: "description", content: "RTFL Bet yönetim sayfası: takım, maç ve sonuç girişi." },
      { name: "robots", content: "noindex" },
      { property: "og:title", content: "Yönetim — RTFL Bet" },
      { property: "og:description", content: "Takım, maç ve sonuç girişi." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: AdminPage,
});

const selectClass =
  "h-9 w-full rounded-md border border-input bg-background px-3 text-sm focus-visible:outline-hidden focus-visible:ring-1 focus-visible:ring-ring";

function AdminPage() {
  const board = Route.useLoaderData();
  const router = useRouter();
  const teams = useMemo(() => new Map(board.teams.map((t) => [t.id, t])), [board.teams]);
  const refresh = () => router.invalidate();

  return (
    <div className="min-h-screen pb-10">
      <SiteHeader viewer={board.viewer} page="admin" />
      <main className="mx-auto max-w-6xl space-y-8 px-4 py-6">
        <h1 className="text-2xl text-accent">Yönetim</h1>
        <div className="grid gap-6 lg:grid-cols-2">
          <TeamsPanel teams={board.teams} onChange={refresh} />
          <MatchForm teams={board.teams} onChange={refresh} />
        </div>
        <section aria-labelledby="admin-matches" className="rounded-lg border border-border bg-card p-4">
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
        <CouponsPanel coupons={board.allCoupons} />
        <MembersPanel members={board.members} onChange={refresh} />
        <AdminLoginsPanel logins={board.adminLogins} />
      </main>
    </div>
  );
}

function AdminLoginsPanel({ logins }: { logins: AdminLoginDTO[] }) {
  return (
    <section aria-labelledby="admin-logins-title" className="rounded-lg border border-border bg-card p-4">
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
    <section aria-labelledby="members-title" className="rounded-lg border border-border bg-card p-4">
      <h2 id="members-title" className="text-xl text-accent">
        Kayıtlı üyeler ({members.length})
      </h2>
      {members.length === 0 ? (
        <p className="mt-2 text-sm text-muted-foreground">Henüz kayıt olan yok.</p>
      ) : (
        <ul className="mt-3 divide-y divide-border text-sm">
          {members.map((m) => (
            <li key={m.id} className="flex items-center gap-3 py-2">
              <div className="min-w-0 flex-1">
                <p className="truncate font-semibold">{m.name}</p>
                <p className="text-xs text-muted-foreground">Kayıt: {formatKickoff(m.createdAt)}</p>
              </div>
              <span className="shrink-0 font-semibold text-accent">{formatPoints(m.balance)} puan</span>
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
    <section aria-labelledby="all-coupons-title" className="rounded-lg border border-border bg-card p-4">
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
    <section aria-labelledby="teams-title" className="rounded-lg border border-border bg-card p-4">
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
    <section aria-labelledby="match-form-title" className="rounded-lg border border-border bg-card p-4">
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
          </div>
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">
              Puan çarpanları — boş bıraktığın seçenek sitede görünmez.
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
  const [homeScore, setHomeScore] = useState("");
  const [awayScore, setAwayScore] = useState("");
  const [busy, setBusy] = useState(false);
  const finished = match.homeScore !== null && match.awayScore !== null;
  const title = `${home?.name ?? "?"} – ${away?.name ?? "?"}`;

  async function onSettle() {
    if (!/^\d{1,2}$/.test(homeScore) || !/^\d{1,2}$/.test(awayScore)) {
      toast.error("İki takımın da gol sayısını yaz.");
      return;
    }
    if (!window.confirm(`${title} sonucu ${homeScore} - ${awayScore} olarak kaydedilsin mi? Sonradan değiştirilemez.`)) {
      return;
    }
    setBusy(true);
    try {
      const res = await settle({
        data: { id: match.id, homeScore: Number(homeScore), awayScore: Number(awayScore) },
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
      {finished ? (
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
        </div>
      )}
      <Button variant="ghost" size="icon" aria-label={`${title} maçını sil`} onClick={onDelete}>
        <Trash2 />
      </Button>
    </li>
  );
}
