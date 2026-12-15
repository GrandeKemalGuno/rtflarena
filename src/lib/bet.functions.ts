import { createServerFn } from "@tanstack/react-start";
import { useSession } from "@tanstack/react-start/server";
import { redirect } from "@tanstack/react-router";
import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { z } from "zod";

import { bonusForStreak } from "./streak";
import {
  defaultPlayers,
  defaultRating,
  fillPlayers,
  lambdas,
  marketOdds,
  marketWins,
  VF_MAX_SELECTIONS,
  VF_MAX_STAKE,
  VF_PLAY_MS,
  VF_TEAM_SIZE,
  vfRound,
  vfStartsAt,
  vfState,
  type MarketKey,
  type VfBet,
  type VfEvent,
  type VfFixture,
  type VfTeam,
} from "./vfootball";
import { LIVE_RUN_MS, liveRaceNo, liveStartsAt, liveState, type LiveBetView } from "./live-race";
import { HORSES, placeOdds, RACE_MAX_STAKE, winWeights } from "./horses";

import {
  buildExtra,
  MARKET_KEYS,
  MAX_EXTRA_OPTIONS,
  MAX_EXTRAS,
  MAX_ODD,
  MIN_EXTRA_OPTIONS,
  MIN_ODD,
  MIN_STAKE,
  parseExtras,
  settleKeys,
  type MarketGroup,
  type Odds,
} from "./markets";

type GateSession = { playerId?: string; role?: "user" | "admin" };

export type Viewer = { id: string; name: string; isAdmin: boolean; balance: number };
export type TeamDTO = { id: string; name: string; logo: string | null };
export type MatchDTO = {
  id: string;
  homeTeamId: string;
  awayTeamId: string;
  league: string;
  kickoff: string;
  odds: Odds;
  favorite: "home" | "away" | null;
  extras: MarketGroup[];
  homeScore: number | null;
  awayScore: number | null;
  /** FFT: maç iptal edildi, tahminler iade edildi. */
  cancelled: boolean;
};
export type CouponStatus = "pending" | "won" | "lost" | "void";
export type Badge = { icon: string; label: string };
type StatRow = { player_id: string; status: string; total_odds: number; stake: number; payout: number; created_at: string };

/** Mevcut verilerden hesaplanan başarı rozetleri. */
function computeBadges(rows: StatRow[], balance: number): Badge[] {
  const badges: Badge[] = [];
  let streak = 0;
  for (const r of rows) {
    if (r.status !== "won") break;
    streak += 1;
  }
  if (streak >= 3) badges.push({ icon: "🔥", label: `${streak} kupon üst üste tuttu` });
  const bestOdd = rows.reduce((m, r) => (r.status === "won" ? Math.max(m, Number(r.total_odds)) : m), 0);
  if (bestOdd >= 10) badges.push({ icon: "🎯", label: `${bestOdd.toFixed(2)}x oran tutturdu` });
  if (balance >= 10000) badges.push({ icon: "💎", label: "10.000 puanı geçti" });
  return badges;
}
export type CouponDTO = {
  id: string;
  stake: number;
  totalOdds: number;
  status: CouponStatus;
  payout: number;
  createdAt: string;
  selections: {
    id: string;
    marketKey: string;
    label: string | null;
    odd: number;
    homeName: string;
    awayName: string;
    status: CouponStatus;
    matchId: string | null;
  }[];
};
export type AdminCouponDTO = CouponDTO & { playerName: string };
export type AdminLoginDTO = { id: string; name: string; at: string };
export type MemberDTO = { id: string; name: string; balance: number; createdAt: string };
export type ArchivedMatchDTO = {
  id: string;
  homeName: string;
  awayName: string;
  homeLogo: string | null;
  awayLogo: string | null;
  league: string;
  kickoff: string;
  homeScore: number | null;
  awayScore: number | null;
  cancelled: boolean;
  deletedAt: string;
};
export type Board = {
  viewer: Viewer;
  teams: TeamDTO[];
  matches: MatchDTO[];
  coupons: CouponDTO[];
  leaderboard: { id: string; name: string; balance: number; settled: number; won: number; pending: number; badges: Badge[] }[];
  /** Son 7 günde açılan ve sonuçlanan kuponlara göre net kazanç sıralaması. */
  weekly: { id: string; name: string; net: number; won: number }[];
  /** Başlamış maç id → kimin ne oynadığı. */
  revealed: Record<string, { name: string; key: string; label: string | null }[]>;
  /** Biten maç id → o maçta tutturan oyuncuların isimleri. */
  winners: Record<string, string[]>;
  /** Maç id → seçenek → kaç kuponda oynandığı. */
  picks: Record<string, Record<string, number>>;
};

function sessionConfig() {
  const password = process.env["SESSION_SECRET"];
  if (!password) throw new Error("SESSION_SECRET is not set");
  return {
    password,
    name: "rtfl-gate",
    maxAge: 60 * 60 * 24 * 30,
    // SameSite=None: the editor preview shows the site inside a frame on another domain.
    cookie: { httpOnly: true, secure: true, sameSite: "none" as const, path: "/" },
  };
}

// Remembers which member this browser registered as, so one device cannot open several accounts.
function deviceConfig() {
  return { ...sessionConfig(), name: "rtfl-device", maxAge: 60 * 60 * 24 * 365 };
}

type DeviceSession = { playerId?: string };

function codeMatches(input: string, expected: string | undefined): boolean {
  if (!expected) return false;
  const a = createHash("sha256").update(input, "utf8").digest();
  const b = createHash("sha256").update(expected, "utf8").digest();
  return timingSafeEqual(a, b);
}

async function admin() {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin;
}

function asStatus(value: string): CouponStatus {
  return value === "won" || value === "lost" || value === "void" ? value : "pending";
}

async function readViewer(): Promise<Viewer | null> {
  const session = await useSession<GateSession>(sessionConfig());
  const { playerId, role } = session.data;
  if (!playerId || !role) return null;
  const db = await admin();
  const { data, error } = await db
    .from("players")
    .select("id, name, balance")
    .eq("id", playerId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!data) return null;
  return { id: data.id, name: data.name, isAdmin: role === "admin", balance: Number(data.balance) };
}

async function requireViewer(): Promise<Viewer> {
  const viewer = await readViewer();
  if (!viewer) throw redirect({ to: "/giris" });
  return viewer;
}

async function requireAdmin(): Promise<Viewer> {
  const viewer = await requireViewer();
  if (!viewer.isAdmin) throw redirect({ to: "/" });
  return viewer;
}

function cleanOdds(raw: unknown, extras: MarketGroup[] = []): Odds {
  const out: Odds = {};
  if (!raw || typeof raw !== "object") return out;
  const rec = raw as Record<string, unknown>;
  for (const key of [...MARKET_KEYS, ...extras.flatMap((g) => g.options.map((o) => o.key))]) {
    const v = rec[key];
    if (typeof v === "number" && Number.isFinite(v) && v >= MIN_ODD && v <= MAX_ODD) out[key] = v;
  }
  return out;
}

type CouponRow = {
  id: string;
  stake: number;
  total_odds: number;
  status: string;
  payout: number;
  created_at: string;
  coupon_selections: {
    id: string;
    market_key: string;
    label: string | null;
    odd: number;
    home_name: string;
    away_name: string;
    status: string;
    match_id?: string | null;
  }[];
};

const COUPON_COLUMNS =
  "id, stake, total_odds, status, payout, created_at, coupon_selections(id, market_key, label, odd, home_name, away_name, status, match_id)";

function toCoupon(c: CouponRow): CouponDTO {
  return {
    id: c.id,
    stake: Number(c.stake),
    totalOdds: Number(c.total_odds),
    status: asStatus(c.status),
    payout: Number(c.payout),
    createdAt: c.created_at,
    selections: c.coupon_selections.map((s) => ({
      id: s.id,
      marketKey: s.market_key,
      label: s.label,
      odd: Number(s.odd),
      homeName: s.home_name,
      awayName: s.away_name,
      status: asStatus(s.status),
      matchId: s.match_id ?? null,
    })),
  };
}

async function loadBoard(viewer: Viewer): Promise<Board> {
  const db = await admin();
  const [teamsRes, matchesRes, couponsRes, playersRes, statsRes, picksRes, winnersRes, revealRes] = await Promise.all([
    db.from("teams").select("id, name, logo").order("name"),
    db
      .from("matches")
      .select("id, home_team_id, away_team_id, league, kickoff, odds, favorite, extras, home_score, away_score, cancelled")
      .order("kickoff"),
    db
      .from("coupons")
      .select(COUPON_COLUMNS)
      .eq("player_id", viewer.id)
      .order("created_at", { ascending: false })
      .limit(30),
    db
      .from("players")
      .select("id, name, balance")
      .eq("is_admin", false)
      .order("balance", { ascending: false })
      .limit(50),
    // Sonuçlanmış kuponlar: Puan Durumu istatistikleri için.
    db
      .from("coupons")
      .select("player_id, status, total_odds, stake, payout, created_at")
      .in("status", ["won", "lost", "pending"])
      .order("created_at", { ascending: false })
      .limit(10000),
    db.from("coupon_selections").select("match_id, market_key").not("match_id", "is", null).limit(20000),
    db
      .from("coupon_selections")
      .select("match_id, coupons(player_id, players(name))")
      .eq("status", "won")
      .not("match_id", "is", null)
      .limit(20000),
    db
      .from("coupon_selections")
      .select("match_id, market_key, label, matches!inner(kickoff), coupons(players(name))")
      .lte("matches.kickoff", new Date().toISOString())
      .gte("matches.kickoff", new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString())
      .limit(5000),
  ]);
  for (const res of [teamsRes, matchesRes, couponsRes, playersRes, statsRes, picksRes, winnersRes, revealRes]) {
    if (res.error) throw new Error(res.error.message);
  }
  const stats = new Map<string, { settled: number; won: number; rows: StatRow[] }>();
  const weekAgo = Date.now() - 7 * 24 * 60 * 60 * 1000;
  const weeklyNet = new Map<string, { net: number; won: number }>();
  const pendingCount = new Map<string, number>();
  for (const c of (statsRes.data ?? []) as StatRow[]) {
    if (c.status === "pending") {
      pendingCount.set(c.player_id, (pendingCount.get(c.player_id) ?? 0) + 1);
      continue;
    }
    const st = stats.get(c.player_id) ?? { settled: 0, won: 0, rows: [] };
    st.settled += 1;
    if (c.status === "won") st.won += 1;
    st.rows.push(c);
    stats.set(c.player_id, st);
    if (new Date(c.created_at).getTime() >= weekAgo) {
      const w = weeklyNet.get(c.player_id) ?? { net: 0, won: 0 };
      w.net += (c.status === "won" ? Number(c.payout) : 0) - Number(c.stake);
      if (c.status === "won") w.won += 1;
      weeklyNet.set(c.player_id, w);
    }
  }
  const players = playersRes.data ?? [];
  const weekly = players
    .filter((p) => weeklyNet.has(p.id))
    .map((p) => ({ id: p.id, name: p.name, net: weeklyNet.get(p.id)!.net, won: weeklyNet.get(p.id)!.won }))
    .sort((a, b) => b.net - a.net);
  const winners: Record<string, string[]> = {};
  type WinnerRow = { match_id: string | null; coupons: { player_id: string; players: { name: string } | null } | null };
  for (const w of (winnersRes.data ?? []) as unknown as WinnerRow[]) {
    const name = w.coupons?.players?.name;
    if (!w.match_id || !name) continue;
    const list = (winners[w.match_id] ??= []);
    if (!list.includes(name)) list.push(name);
  }
  const picks: Record<string, Record<string, number>> = {};
  for (const s of picksRes.data ?? []) {
    if (!s.match_id) continue;
    const m = (picks[s.match_id] ??= {});
    m[s.market_key] = (m[s.market_key] ?? 0) + 1;
  }
  const revealed: Board["revealed"] = {};
  type RevealRow = { match_id: string | null; market_key: string; label: string | null; coupons: { players: { name: string } | null } | null };
  for (const r of (revealRes.data ?? []) as unknown as RevealRow[]) {
    const name = r.coupons?.players?.name;
    if (!r.match_id || !name) continue;
    const list = (revealed[r.match_id] ??= []);
    if (!list.some((x) => x.name === name && x.key === r.market_key)) list.push({ name, key: r.market_key, label: r.label });
  }
  return {
    viewer,
    picks,
    revealed,
    weekly,
    winners,
    teams: (teamsRes.data ?? []).map((t) => ({ id: t.id, name: t.name, logo: t.logo })),
    matches: (matchesRes.data ?? []).map((m) => {
      const extras = parseExtras(m.extras);
      return {
        id: m.id,
        homeTeamId: m.home_team_id,
        awayTeamId: m.away_team_id,
        league: m.league,
        kickoff: m.kickoff,
        odds: cleanOdds(m.odds, extras),
        favorite: m.favorite === "home" || m.favorite === "away" ? m.favorite : null,
        extras,
        homeScore: m.home_score,
        awayScore: m.away_score,
        cancelled: m.cancelled,
      };
    }),
    coupons: (couponsRes.data ?? []).map(toCoupon),
    leaderboard: players.map((p) => ({
      id: p.id,
      name: p.name,
      balance: Number(p.balance),
      settled: stats.get(p.id)?.settled ?? 0,
      won: stats.get(p.id)?.won ?? 0,
      pending: pendingCount.get(p.id) ?? 0,
      badges: computeBadges(stats.get(p.id)?.rows ?? [], Number(p.balance)),
    })),
  };
}

/** Oyuncu profili. Bekleyen kuponlar, maçları başlamadan başkalarına gösterilmez. */
export const getPlayerProfile = createServerFn({ method: "GET" })
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    const viewer = await requireViewer();
    const db = await admin();
    const { data: player, error } = await db
      .from("players")
      .select("id, name, balance, is_admin")
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!player || player.is_admin) return { viewer, profile: null };
    const { data: rows, error: cErr } = await db
      .from("coupons")
      .select(`${COUPON_COLUMNS}, player_id`)
      .eq("player_id", data.id)
      .order("created_at", { ascending: false })
      .limit(50);
    if (cErr) throw new Error(cErr.message);
    const all = (rows ?? []) as unknown as (CouponRow & { player_id: string })[];
    const matchIds = [...new Set(all.flatMap((c) => c.coupon_selections.map((s) => s.match_id ?? null).filter((x): x is string => !!x)))];
    const kickoffs = new Map<string, number>();
    if (matchIds.length > 0) {
      const { data: ms, error: mErr } = await db.from("matches").select("id, kickoff").in("id", matchIds);
      if (mErr) throw new Error(mErr.message);
      for (const m of ms ?? []) kickoffs.set(m.id, new Date(m.kickoff).getTime());
    }
    const now = Date.now();
    const isSelf = viewer.id === player.id;
    let hidden = 0;
    const coupons: CouponDTO[] = [];
    for (const c of all) {
      const started = c.coupon_selections.every((s) => !s.match_id || (kickoffs.get(s.match_id) ?? 0) <= now);
      if (!isSelf && c.status === "pending" && !started) {
        hidden += 1;
        continue;
      }
      coupons.push(toCoupon(c));
    }
    const settledRows: StatRow[] = all
      .filter((c) => c.status === "won" || c.status === "lost")
      .map((c) => ({ player_id: c.player_id, status: c.status, total_odds: c.total_odds, stake: c.stake, payout: c.payout, created_at: c.created_at }));
    const won = settledRows.filter((r) => r.status === "won");
    return {
      viewer,
      profile: {
        id: player.id,
        name: player.name,
        balance: Number(player.balance),
        settled: settledRows.length,
        won: won.length,
        bestPayout: won.reduce((m, r) => Math.max(m, Number(r.payout)), 0),
        bestOdd: won.reduce((m, r) => Math.max(m, Number(r.total_odds)), 0),
        badges: computeBadges(settledRows, Number(player.balance)),
        coupons,
        hidden,
      },
    };
  });

/** Profil fotoğrafı: depolamaya avatars/<oyuncu id>.webp olarak kaydedilir. */
export const uploadAvatar = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z.object({ image: z.string().startsWith("data:image/").max(400_000) }).parse(data),
  )
  .handler(async ({ data }) => {
    const viewer = await requireViewer();
    const db = await admin();
    const match = /^data:(image\/(?:webp|png|jpeg));base64,(.+)$/.exec(data.image);
    const contentType = match?.[1];
    const b64 = match?.[2];
    if (!contentType || !b64) return { ok: false as const, error: "Geçersiz resim." };
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
    const bucket = await db.storage.getBucket("avatars");
    if (bucket.error) {
      const created = await db.storage.createBucket("avatars", { public: true });
      if (created.error && !/exist/i.test(created.error.message)) {
        return { ok: false as const, error: "Fotoğraf deposu hazırlanamadı." };
      }
    }
    const { error } = await db.storage
      .from("avatars")
      .upload(`${viewer.id}.webp`, bytes, { contentType, upsert: true, cacheControl: "60" });
    if (error) return { ok: false as const, error: "Fotoğraf yüklenemedi, tekrar dene." };
    return { ok: true as const };
  });

/* ---------------- Sanal futbol ---------------- */

const VF_BUCKET = "vfoot";

async function ensureVfBucket(db: Db) {
  const bucket = await db.storage.getBucket(VF_BUCKET);
  if (bucket.error) {
    const created = await db.storage.createBucket(VF_BUCKET, { public: false });
    if (created.error && !/exist/i.test(created.error.message)) throw new Error("Sanal futbol hazırlanamadı.");
  }
}
async function vfRead<T>(db: Db, path: string): Promise<T | null> {
  const file = await db.storage.from(VF_BUCKET).download(path);
  if (!file.data) return null;
  try {
    return JSON.parse(await file.data.text()) as T;
  } catch {
    return null;
  }
}
function vfWrite(db: Db, path: string, value: unknown, upsert: boolean) {
  return db.storage.from(VF_BUCKET).upload(path, JSON.stringify(value), { contentType: "application/json", upsert });
}

function vfSeedBytes(label: string): Buffer {
  return createHmac("sha256", process.env["SESSION_SECRET"] ?? "rtfl").update(label).digest();
}
function vfRand(label: string) {
  const digest = vfSeedBytes(label);
  let seed = digest.readUInt32BE(0);
  return {
    seed: digest.readUInt32BE(4),
    next: () => {
      seed = (seed + 0x6d2b79f5) | 0;
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
  };
}
function poissonSample(lambda: number, rand: () => number): number {
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= rand();
  } while (p > L && k < 12);
  return k - 1;
}

/** Maçın sonucu: güçlü takım daha olası kazanır, ama her maçta gizli bir form farkı vardır (sürprizler olur). Goller rastgele bir kadro ismine atanır. */
function vfSimulate(round: number, m: number, rh: number, ra: number, homePlayers?: string[], awayPlayers?: string[]) {
  const r = vfRand(`vf:${round}:${m}`);
  const lam = lambdas(rh, ra);
  const lh = lam.h * Math.exp((r.next() - 0.5) * 0.6);
  const la = lam.a * Math.exp((r.next() - 0.5) * 0.6);
  const hs = poissonSample(lh, r.next);
  const as = poissonSample(la, r.next);
  const hp = homePlayers && homePlayers.length > 0 ? homePlayers : defaultPlayers();
  const ap = awayPlayers && awayPlayers.length > 0 ? awayPlayers : defaultPlayers();
  const events: VfEvent[] = [];
  for (let i = 0; i < hs; i++) events.push({ min: 1 + Math.floor(r.next() * 90), side: "h", player: hp[Math.floor(r.next() * hp.length)] });
  for (let i = 0; i < as; i++) events.push({ min: 1 + Math.floor(r.next() * 90), side: "a", player: ap[Math.floor(r.next() * ap.length)] });
  events.sort((a, b) => a.min - b.min);
  return { hs, as, events, seed: r.seed };
}

let ratingCache: { at: number; map: Record<string, number> } | null = null;
async function vfRatings(db: Db): Promise<Record<string, number>> {
  if (ratingCache && Date.now() - ratingCache.at < 10_000) return ratingCache.map;
  await ensureVfBucket(db);
  const map = (await vfRead<Record<string, number>>(db, "ratings.json")) ?? {};
  ratingCache = { at: Date.now(), map };
  return map;
}

let playersCache: { at: number; map: Record<string, string[]> } | null = null;
async function vfPlayers(db: Db): Promise<Record<string, string[]>> {
  if (playersCache && Date.now() - playersCache.at < 10_000) return playersCache.map;
  await ensureVfBucket(db);
  const map = (await vfRead<Record<string, string[]>>(db, "players.json")) ?? {};
  playersCache = { at: Date.now(), map };
  return map;
}

/** Turun maçları: takımlar karıştırılıp ikişer ikişer eşleştirilir (en fazla 3 maç). */
async function vfFixtures(db: Db, round: number): Promise<VfFixture[]> {
  const [{ data: teams, error }, ratings, players] = await Promise.all([
    db.from("teams").select("id, name, logo").order("id"),
    vfRatings(db),
    vfPlayers(db),
  ]);
  if (error) throw new Error(error.message);
  const list: VfTeam[] = (teams ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    logo: t.logo,
    rating: ratings[t.id] ?? defaultRating(t.id),
    players: fillPlayers(players[t.id]),
  }));
  const r = vfRand(`vf-fix:${round}`);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(r.next() * (i + 1));
    [list[i], list[j]] = [list[j] as VfTeam, list[i] as VfTeam];
  }
  const count = Math.min(3, Math.floor(list.length / 2));
  return Array.from({ length: count }, (_, m) => {
    const home = list[m * 2] as VfTeam;
    const away = list[m * 2 + 1] as VfTeam;
    return { m, home, away, odds: marketOdds(home.rating, away.rating), result: null };
  });
}

type VfOpen = { open: VfBet[] };
type VfSettled = VfBet & { won: boolean; payout: number; hs: number; as: number };

async function settleVfBets(db: Db, playerId: string, now: number): Promise<VfSettled[]> {
  const index = await vfRead<VfOpen>(db, `p/${playerId}.json`);
  if (!index || index.open.length === 0) return [];
  const results: VfSettled[] = [];
  const still: VfBet[] = [];
  const players = await vfPlayers(db);
  let n = 0;
  for (const bet of index.open) {
    n += 1;
    if (now < vfStartsAt(bet.round) + VF_PLAY_MS) {
      still.push(bet);
      continue;
    }
    // Aynı bahis iki kez ödenmesin.
    const claim = await vfWrite(db, `paid/${playerId}-${bet.round}-${bet.m}-${bet.key}-${n}.json`, { at: now }, false);
    if (claim.error) continue;
    const homePlayers = bet.homeId ? fillPlayers(players[bet.homeId]) : undefined;
    const awayPlayers = bet.awayId ? fillPlayers(players[bet.awayId]) : undefined;
    const sim = vfSimulate(bet.round, bet.m, bet.rh, bet.ra, homePlayers, awayPlayers);
    const won = marketWins(bet.key, sim.hs, sim.as);
    const payout = won ? Math.round(bet.stake * bet.odd) : 0;
    if (payout > 0) {
      const { error } = await db.rpc("add_points", { p_player: playerId, p_amount: payout });
      if (error) throw new Error(error.message);
    }
    results.push({ ...bet, won, payout, hs: sim.hs, as: sim.as });
  }
  await vfWrite(db, `p/${playerId}.json`, { open: still }, true);
  return results;
}

export const getVirtualRound = createServerFn({ method: "GET" }).handler(async () => {
  const viewer = await requireViewer();
  const db = await admin();
  await ensureVfBucket(db);
  const now = Date.now();
  const round = vfRound(now);
  const state = vfState(now);
  const settled = viewer.isAdmin ? [] : await settleVfBets(db, viewer.id, now);
  const [{ data: me }, fixtures, index] = await Promise.all([
    db.from("players").select("balance").eq("id", viewer.id).maybeSingle(),
    vfFixtures(db, round),
    viewer.isAdmin ? Promise.resolve(null) : vfRead<VfOpen>(db, `p/${viewer.id}.json`),
  ]);
  // Sonuçlar bahisler kapanınca açıklanır.
  if (state !== "betting") {
    for (const f of fixtures) f.result = vfSimulate(round, f.m, f.home.rating, f.away.rating, f.home.players, f.away.players);
  }
  const previous = await Promise.all(
    [1, 2, 3].map(async (back) => {
      const fx = await vfFixtures(db, round - back);
      return {
        round: round - back,
        matches: fx.map((f) => {
          const sim = vfSimulate(round - back, f.m, f.home.rating, f.away.rating, f.home.players, f.away.players);
          return { home: f.home.name, away: f.away.name, hs: sim.hs, as: sim.as };
        }),
      };
    }),
  );
  return {
    viewer: { ...viewer, balance: me ? Number(me.balance) : viewer.balance },
    now,
    round,
    state,
    fixtures,
    mine: (index?.open ?? []).filter((b) => b.round === round),
    settled,
    previous,
  };
});

export const placeVirtualBets = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        stake: z.number().int().min(1).max(VF_MAX_STAKE),
        selections: z
          .array(z.object({ m: z.number().int().min(0).max(2), key: z.string().max(10) }))
          .min(1)
          .max(VF_MAX_SELECTIONS),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const viewer = await requireViewer();
    if (viewer.isAdmin) return { ok: false as const, error: "Yöneticiler bahis oynayamaz." };
    const db = await admin();
    await ensureVfBucket(db);
    const now = Date.now();
    const round = vfRound(now);
    if (vfState(now) !== "betting") return { ok: false as const, error: "Bahisler kapandı, sıradaki turu bekle." };
    const fixtures = await vfFixtures(db, round);
    const index = (await vfRead<VfOpen>(db, `p/${viewer.id}.json`)) ?? { open: [] };
    const already = index.open.filter((b) => b.round === round);
    const seen = new Set(already.map((b) => `${b.m}:${b.key}`));
    const fresh: VfBet[] = [];
    for (const sel of data.selections) {
      const f = fixtures[sel.m];
      const odd = f?.odds[sel.key as MarketKey];
      if (!f || odd === undefined) return { ok: false as const, error: "Geçersiz seçim." };
      const id = `${sel.m}:${sel.key}`;
      if (seen.has(id)) continue;
      seen.add(id);
      fresh.push({
        round,
        m: sel.m,
        key: sel.key as MarketKey,
        stake: data.stake,
        odd,
        home: f.home.name,
        away: f.away.name,
        rh: f.home.rating,
        ra: f.away.rating,
        homeId: f.home.id,
        awayId: f.away.id,
      });
    }
    if (fresh.length === 0) return { ok: false as const, error: "Bu seçimlere zaten oynadın." };
    if (already.length + fresh.length > 12) return { ok: false as const, error: "Bir turda en fazla 12 bahis oynayabilirsin." };
    const total = data.stake * fresh.length;
    const paid = await changeBalance(db, viewer.id, -total);
    if (!paid.ok) return { ok: false as const, error: "Puanın yetmiyor." };
    index.open.push(...fresh);
    const saved = await vfWrite(db, `p/${viewer.id}.json`, index, true);
    if (saved.error) {
      await changeBalance(db, viewer.id, total);
      return { ok: false as const, error: "Bahis kaydedilemedi, puanın iade edildi." };
    }
    return { ok: true as const, balance: paid.balance, count: fresh.length };
  });

/** Yönetici: takım güçleri (varsayılan değer takım kimliğinden üretilir). */
export const getTeamRatings = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdmin();
  const db = await admin();
  const [{ data: teams, error }, ratings] = await Promise.all([
    db.from("teams").select("id, name, logo").order("name"),
    vfRatings(db),
  ]);
  if (error) throw new Error(error.message);
  return (teams ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    logo: t.logo,
    rating: ratings[t.id] ?? defaultRating(t.id),
    custom: ratings[t.id] !== undefined,
  }));
});

export const setTeamRating = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z.object({ teamId: z.string().uuid(), rating: z.number().int().min(1).max(100).nullable() }).parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await admin();
    await ensureVfBucket(db);
    const map = { ...((await vfRead<Record<string, number>>(db, "ratings.json")) ?? {}) };
    if (data.rating === null) delete map[data.teamId];
    else map[data.teamId] = data.rating;
    const saved = await vfWrite(db, "ratings.json", map, true);
    if (saved.error) return { ok: false as const, error: "Kaydedilemedi." };
    ratingCache = null;
    return { ok: true as const };
  });

/** Yönetici: takım kadroları (7 oyuncu ismi, verilmezse "Oyuncu 1..7" kullanılır). */
export const getTeamPlayers = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdmin();
  const db = await admin();
  const [{ data: teams, error }, players] = await Promise.all([
    db.from("teams").select("id, name, logo").order("name"),
    vfPlayers(db),
  ]);
  if (error) throw new Error(error.message);
  return (teams ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    logo: t.logo,
    players: fillPlayers(players[t.id]),
    custom: Boolean(players[t.id]),
  }));
});

export const setTeamPlayers = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        teamId: z.string().uuid(),
        players: z.array(z.string().trim().max(24)).length(VF_TEAM_SIZE).nullable(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await admin();
    await ensureVfBucket(db);
    const map = { ...((await vfRead<Record<string, string[]>>(db, "players.json")) ?? {}) };
    if (data.players === null) delete map[data.teamId];
    else map[data.teamId] = fillPlayers(data.players);
    const saved = await vfWrite(db, "players.json", map, true);
    if (saved.error) return { ok: false as const, error: "Kaydedilemedi." };
    playersCache = null;
    return { ok: true as const };
  });

/* ---------------- Canlı at yarışı ---------------- */

type Db = Awaited<ReturnType<typeof admin>>;
type OpenBet = { raceNo: number; horse: number; stake: number; kind: "win" | "place" };

async function ensureLiveBucket(db: Db) {
  const bucket = await db.storage.getBucket("live");
  if (bucket.error) {
    const created = await db.storage.createBucket("live", { public: false });
    if (created.error && !/exist/i.test(created.error.message)) throw new Error("Canlı yarış hazırlanamadı.");
  }
}

async function readJson<T>(db: Db, path: string): Promise<T | null> {
  const file = await db.storage.from("live").download(path);
  if (!file.data) return null;
  try {
    return JSON.parse(await file.data.text()) as T;
  } catch {
    return null;
  }
}

function writeJson(db: Db, path: string, value: unknown, upsert: boolean) {
  return db.storage.from("live").upload(path, JSON.stringify(value), { contentType: "application/json", upsert });
}

/** Yarışın sonucu sunucu sırrından üretilir: herkes için aynı, başlamadan önce tahmin edilemez. */
function liveOrder(raceNo: number): number[] {
  const secret = process.env["SESSION_SECRET"] ?? "rtfl";
  const digest = createHmac("sha256", secret).update(`live-race:${raceNo}`).digest();
  let seed = digest.readUInt32BE(0);
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const left = winWeights().map((w, i) => ({ w, i }));
  const order: number[] = [];
  while (left.length > 0) {
    const total = left.reduce((a, b) => a + b.w, 0);
    let roll = rand() * total;
    let k = 0;
    for (; k < left.length - 1; k++) {
      roll -= left[k]?.w ?? 0;
      if (roll < 0) break;
    }
    order.push((left.splice(k, 1)[0] as { i: number }).i);
  }
  return order;
}

/** Bakiyeyi "eski değerdeyse güncelle" ile değiştirir; yetmiyorsa başarısız olur. */
async function changeBalance(db: Db, playerId: string, delta: number): Promise<{ ok: true; balance: number } | { ok: false }> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const { data: p, error } = await db.from("players").select("balance").eq("id", playerId).maybeSingle();
    if (error) throw new Error(error.message);
    if (!p) return { ok: false };
    const next = Number(p.balance) + delta;
    if (next < 0) return { ok: false };
    const { data: updated, error: uErr } = await db
      .from("players")
      .update({ balance: next })
      .eq("id", playerId)
      .eq("balance", p.balance)
      .select("balance");
    if (uErr) throw new Error(uErr.message);
    if (updated && updated.length > 0) return { ok: true, balance: next };
  }
  return { ok: false };
}

type LiveResult = { raceNo: number; horse: number; kind: "win" | "place"; stake: number; won: boolean; payout: number; winner: number };

/** Oyuncunun biten yarışlardaki bahislerini sonuçlandırıp kazancı öder. */
async function settleLiveBets(db: Db, playerId: string, now: number): Promise<LiveResult[]> {
  const index = await readJson<{ open: OpenBet[] }>(db, `p/${playerId}.json`);
  if (!index || index.open.length === 0) return [];
  const results: LiveResult[] = [];
  const stillOpen: OpenBet[] = [];
  for (const bet of index.open) {
    if (now < liveStartsAt(bet.raceNo) + LIVE_RUN_MS) {
      stillOpen.push(bet);
      continue;
    }
    // Aynı bahis iki kez ödenmesin: "ödendi" kaydı ikinci kez oluşturulamaz.
    const claim = await writeJson(db, `paid/${playerId}-${bet.raceNo}.json`, { at: now }, false);
    if (claim.error) continue;
    const order = liveOrder(bet.raceNo);
    const winner = order[0] ?? 0;
    const won = bet.kind === "win" ? winner === bet.horse : order.slice(0, 3).includes(bet.horse);
    const odd = bet.kind === "win" ? (HORSES[bet.horse]?.odd ?? 0) : (placeOdds()[bet.horse] ?? 0);
    const payout = won ? Math.round(bet.stake * odd) : 0;
    if (payout > 0) {
      const { error } = await db.rpc("add_points", { p_player: playerId, p_amount: payout });
      if (error) throw new Error(error.message);
    }
    results.push({ ...bet, won, payout, winner });
  }
  await writeJson(db, `p/${playerId}.json`, { open: stillOpen }, true);
  return results;
}

let betsCache: { raceNo: number; at: number; bets: LiveBetView[] } | null = null;

async function loadRaceBets(db: Db, raceNo: number, now: number): Promise<LiveBetView[]> {
  if (betsCache && betsCache.raceNo === raceNo && now - betsCache.at < 3000) return betsCache.bets;
  const { data: files } = await db.storage.from("live").list(`r/${raceNo}`, { limit: 60 });
  const bets = (
    await Promise.all((files ?? []).map((f) => readJson<LiveBetView>(db, `r/${raceNo}/${f.name}`)))
  ).filter((b): b is LiveBetView => !!b);
  betsCache = { raceNo, at: now, bets };
  return bets;
}

export const getLiveRace = createServerFn({ method: "GET" }).handler(async () => {
  const viewer = await requireViewer();
  const db = await admin();
  await ensureLiveBucket(db);
  const now = Date.now();
  const raceNo = liveRaceNo(now);
  const state = liveState(now);
  const settled = viewer.isAdmin ? [] : await settleLiveBets(db, viewer.id, now);
  const { data: me } = await db.from("players").select("balance").eq("id", viewer.id).maybeSingle();
  const bets = await loadRaceBets(db, raceNo, now);
  const mine = viewer.isAdmin ? null : ((await readJson<{ open: OpenBet[] }>(db, `p/${viewer.id}.json`))?.open.find((b) => b.raceNo === raceNo) ?? null);
  // Yarış başlamadan sıralama kimseye verilmez.
  const order = state === "betting" ? null : liveOrder(raceNo);
  const history = Array.from({ length: 8 }, (_, i) => raceNo - 1 - i).map((n) => ({ raceNo: n, winner: liveOrder(n)[0] ?? 0 }));
  return {
    viewer: { ...viewer, balance: me ? Number(me.balance) : viewer.balance },
    now,
    raceNo,
    state,
    order,
    bets,
    mine,
    settled,
    history,
  };
});

export const placeLiveBet = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        horse: z.number().int().min(0).max(HORSES.length - 1),
        stake: z.number().int().min(1).max(RACE_MAX_STAKE),
        kind: z.enum(["win", "place"]),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const viewer = await requireViewer();
    if (viewer.isAdmin) return { ok: false as const, error: "Yöneticiler yarışa katılamaz." };
    const db = await admin();
    await ensureLiveBucket(db);
    const now = Date.now();
    const raceNo = liveRaceNo(now);
    if (liveState(now) !== "betting") return { ok: false as const, error: "Bahisler kapandı, sıradaki yarışı bekle." };
    // Yarış başına tek bahis: dosya zaten varsa yükleme reddedilir.
    const view: LiveBetView = { name: viewer.name, horse: data.horse, kind: data.kind, stake: data.stake };
    const claim = await writeJson(db, `r/${raceNo}/${viewer.id}.json`, view, false);
    if (claim.error) return { ok: false as const, error: "Bu yarışa zaten oynadın." };
    const paid = await changeBalance(db, viewer.id, -data.stake);
    if (!paid.ok) {
      await db.storage.from("live").remove([`r/${raceNo}/${viewer.id}.json`]);
      return { ok: false as const, error: "Puanın yetmiyor." };
    }
    const index = (await readJson<{ open: OpenBet[] }>(db, `p/${viewer.id}.json`)) ?? { open: [] };
    index.open.push({ raceNo, horse: data.horse, stake: data.stake, kind: data.kind });
    const saved = await writeJson(db, `p/${viewer.id}.json`, index, true);
    if (saved.error) {
      await changeBalance(db, viewer.id, data.stake);
      await db.storage.from("live").remove([`r/${raceNo}/${viewer.id}.json`]);
      return { ok: false as const, error: "Bahis kaydedilemedi, puanın iade edildi." };
    }
    betsCache = null;
    return { ok: true as const, balance: paid.balance };
  });

/* ---------------- Maç günü görselleri ---------------- */

export type BannerDTO = { id: string; url: string; title: string; until: string | null; createdAt: string };
type BannerRecord = { id: string; file: string; title: string; until: string | null; createdAt: string };
const BANNER_MANIFEST = "manifest.json";

async function ensureBannerBucket(db: Db) {
  const bucket = await db.storage.getBucket("banners");
  if (bucket.error) {
    const created = await db.storage.createBucket("banners", { public: true });
    if (created.error && !/exist/i.test(created.error.message)) throw new Error("Görsel deposu hazırlanamadı.");
  }
}

async function readBanners(db: Db): Promise<BannerRecord[]> {
  try {
    await ensureBannerBucket(db);
    const file = await db.storage.from("banners").download(BANNER_MANIFEST);
    if (!file.data) return [];
    const parsed = JSON.parse(await file.data.text()) as BannerRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function toBannerDTO(db: Db, r: BannerRecord): BannerDTO {
  return {
    id: r.id,
    url: db.storage.from("banners").getPublicUrl(r.file).data.publicUrl,
    title: r.title,
    until: r.until,
    createdAt: r.createdAt,
  };
}

/** Ana sayfada gösterilen, süresi dolmamış maç günü görselleri (yeniden eskiye). */
export const getBanners = createServerFn({ method: "GET" }).handler(async () => {
  await requireViewer();
  const db = await admin();
  const now = Date.now();
  return (await readBanners(db))
    .filter((r) => !r.until || new Date(r.until).getTime() > now)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((r) => toBannerDTO(db, r));
});

/** Yönetim paneli: süresi dolanlar dahil tüm görseller. */
export const getAllBanners = createServerFn({ method: "GET" }).handler(async () => {
  await requireAdmin();
  const db = await admin();
  return (await readBanners(db))
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((r) => toBannerDTO(db, r));
});

export const addBanner = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        image: z.string().startsWith("data:image/").max(2_500_000),
        title: z.string().trim().max(80),
        until: z.string().datetime().nullable(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await admin();
    const match = /^data:(image\/(?:webp|png|jpeg));base64,(.+)$/.exec(data.image);
    const contentType = match?.[1];
    const b64 = match?.[2];
    if (!contentType || !b64) return { ok: false as const, error: "Geçersiz resim." };
    await ensureBannerBucket(db);
    const id = `${Date.now()}`;
    const file = `img-${id}.${contentType === "image/png" ? "png" : contentType === "image/jpeg" ? "jpg" : "webp"}`;
    const up = await db.storage
      .from("banners")
      .upload(file, Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)), { contentType, upsert: false, cacheControl: "3600" });
    if (up.error) return { ok: false as const, error: "Görsel yüklenemedi." };
    const list = await readBanners(db);
    list.push({ id, file, title: data.title, until: data.until, createdAt: new Date().toISOString() });
    const saved = await db.storage
      .from("banners")
      .upload(BANNER_MANIFEST, JSON.stringify(list), { contentType: "application/json", upsert: true, cacheControl: "0" });
    if (saved.error) {
      await db.storage.from("banners").remove([file]);
      return { ok: false as const, error: "Görsel kaydedilemedi." };
    }
    return { ok: true as const };
  });

export const deleteBanner = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ id: z.string().regex(/^\d{10,16}$/) }).parse(data))
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await admin();
    const list = await readBanners(db);
    const target = list.find((r) => r.id === data.id);
    if (!target) return { ok: false as const, error: "Görsel bulunamadı." };
    const rest = list.filter((r) => r.id !== data.id);
    const saved = await db.storage
      .from("banners")
      .upload(BANNER_MANIFEST, JSON.stringify(rest), { contentType: "application/json", upsert: true, cacheControl: "0" });
    if (saved.error) return { ok: false as const, error: "Görsel silinemedi." };
    await db.storage.from("banners").remove([target.file]);
    return { ok: true as const };
  });

/* ---------------- Sezonlar ---------------- */

export type SeasonRecord = {
  name: string;
  endedAt: string;
  top: { name: string; balance: number }[];
};
const SEASONS_FILE = "seasons.json";

async function ensureSeasonBucket(db: Awaited<ReturnType<typeof admin>>) {
  const bucket = await db.storage.getBucket("seasons");
  if (bucket.error) {
    const created = await db.storage.createBucket("seasons", { public: false });
    if (created.error && !/exist/i.test(created.error.message)) throw new Error("Sezon kaydı hazırlanamadı.");
  }
}

async function readSeasons(db: Awaited<ReturnType<typeof admin>>): Promise<SeasonRecord[]> {
  try {
    await ensureSeasonBucket(db);
    const file = await db.storage.from("seasons").download(SEASONS_FILE);
    if (!file.data) return [];
    const parsed = JSON.parse(await file.data.text()) as SeasonRecord[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export const getSeasons = createServerFn({ method: "GET" }).handler(async () => {
  await requireViewer();
  return readSeasons(await admin());
});

/** Sezonu bitirir: ilk üçü kaydeder, herkesin puanını 1000'e çeker. */
export const resetSeason = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z.object({ name: z.string().trim().min(1).max(40), confirm: z.literal("SIFIRLA") }).parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await admin();
    const pending = await db.from("coupons").select("id", { count: "exact", head: true }).eq("status", "pending");
    if (pending.error) throw new Error(pending.error.message);
    if ((pending.count ?? 0) > 0) {
      return {
        ok: false as const,
        error: `${pending.count} bekleyen kupon var. Önce maç sonuçlarını girip kuponları sonuçlandır.`,
      };
    }
    const { data: top, error } = await db
      .from("players")
      .select("name, balance")
      .eq("is_admin", false)
      .order("balance", { ascending: false })
      .limit(3);
    if (error) throw new Error(error.message);
    const record: SeasonRecord = {
      name: data.name,
      endedAt: new Date().toISOString(),
      top: (top ?? []).map((p) => ({ name: p.name, balance: Number(p.balance) })),
    };
    // Önce şampiyonlar kaydedilir; kayıt başarısız olursa puanlara dokunulmaz.
    const list = [record, ...(await readSeasons(db))];
    const saved = await db.storage
      .from("seasons")
      .upload(SEASONS_FILE, JSON.stringify(list), { contentType: "application/json", upsert: true });
    if (saved.error) return { ok: false as const, error: "Şampiyonlar kaydedilemedi, puanlar sıfırlanmadı." };
    const { error: rErr } = await db.from("players").update({ balance: 1000 }).eq("is_admin", false);
    if (rErr) throw new Error(rErr.message);
    return { ok: true as const, record };
  });

/* ---------------- Günlük şans çarkı ---------------- */

/** Çarktaki dilimler (sırası çizimle aynı) ve gelme olasılıkları. */
export const WHEEL_PRIZES = [10, 50, 25, 250, 75, 500, 100, 1000] as const;
const WHEEL_WEIGHTS = [26, 18, 24, 6, 12, 2.5, 10, 0.5];
const TR_OFFSET_MS = 3 * 60 * 60 * 1000;

/** Türkiye saatine göre bugünün anahtarı (gece 00:00'da yenilenir). */
function spinDay(now = Date.now()): string {
  return new Date(now + TR_OFFSET_MS).toISOString().slice(0, 10);
}
function nextSpinReset(now = Date.now()): string {
  const tr = new Date(now + TR_OFFSET_MS);
  const midnightTr = Date.UTC(tr.getUTCFullYear(), tr.getUTCMonth(), tr.getUTCDate() + 1);
  return new Date(midnightTr - TR_OFFSET_MS).toISOString();
}
async function ensureSpinBucket(db: Awaited<ReturnType<typeof admin>>) {
  const bucket = await db.storage.getBucket("spins");
  if (bucket.error) {
    const created = await db.storage.createBucket("spins", { public: false });
    if (created.error && !/exist/i.test(created.error.message)) throw new Error("Çark hazırlanamadı.");
  }
}

const DAY_MS = 24 * 60 * 60 * 1000;

async function spunOn(db: Awaited<ReturnType<typeof admin>>, day: string, playerId: string): Promise<boolean> {
  const { data } = await db.storage.from("spins").list(day, { search: playerId, limit: 1 });
  return !!data && data.length > 0;
}

/** Bugünden (ya da dünden) geriye doğru kesintisiz çark çevirilen gün sayısı. */
async function countStreak(db: Awaited<ReturnType<typeof admin>>, playerId: string, fromDaysAgo: number): Promise<number> {
  const days = Array.from({ length: 15 }, (_, i) => spinDay(Date.now() - (fromDaysAgo + i) * DAY_MS));
  const flags = await Promise.all(days.map((d) => spunOn(db, d, playerId)));
  let n = 0;
  for (const f of flags) {
    if (!f) break;
    n += 1;
  }
  return n;
}

export const getSpinStatus = createServerFn({ method: "GET" }).handler(async () => {
  const viewer = await requireViewer();
  const db = await admin();
  const day = spinDay();
  await ensureSpinBucket(db);
  const { data } = await db.storage.from("spins").list(day, { search: viewer.id, limit: 1 });
  let prize: number | null = null;
  if (data && data.length > 0) {
    const file = await db.storage.from("spins").download(`${day}/${viewer.id}.json`);
    if (file.data) {
      try {
        prize = Number((JSON.parse(await file.data.text()) as { prize: number }).prize) || null;
      } catch {
        prize = null;
      }
    }
  }
  const spun = !!data && data.length > 0;
  const streak = await countStreak(db, viewer.id, spun ? 0 : 1);
  return { viewer, spun, prize, streak, nextReset: nextSpinReset() };
});

export const spinWheel = createServerFn({ method: "POST" }).handler(async () => {
  const viewer = await requireViewer();
  if (viewer.isAdmin) return { ok: false as const, error: "Yöneticiler çark çeviremez." };
  const db = await admin();
  await ensureSpinBucket(db);
  // Ödül sunucuda seçilir; tarayıcıdan değiştirilemez.
  const total = WHEEL_WEIGHTS.reduce((a, b) => a + b, 0);
  let roll = Math.random() * total;
  let index = 0;
  for (; index < WHEEL_WEIGHTS.length - 1; index++) {
    roll -= WHEEL_WEIGHTS[index] ?? 0;
    if (roll < 0) break;
  }
  const prize = WHEEL_PRIZES[index] ?? 10;
  // Aynı gün için dosya zaten varsa yükleme reddedilir: iki kez çevrilemez.
  const claim = await db.storage
    .from("spins")
    .upload(`${spinDay()}/${viewer.id}.json`, JSON.stringify({ prize, at: new Date().toISOString() }), {
      contentType: "application/json",
      upsert: false,
    });
  if (claim.error) return { ok: false as const, error: "Bugün çarkı zaten çevirdin. Yarın tekrar gel!" };
  const streak = 1 + (await countStreak(db, viewer.id, 1));
  const bonus = bonusForStreak(streak);
  const { data: balance, error } = await db.rpc("add_points", { p_player: viewer.id, p_amount: prize + bonus });
  if (error) throw new Error(error.message);
  return { ok: true as const, index, prize, bonus, streak, balance: Number(balance), nextReset: nextSpinReset() };
});

/** Paylaşılan kupon linki: giriş yapmış her üye görebilir. */
export const getSharedCoupon = createServerFn({ method: "GET" })
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    const viewer = await requireViewer();
    const db = await admin();
    const { data: row, error } = await db
      .from("coupons")
      .select(`${COUPON_COLUMNS}, players(name)`)
      .eq("id", data.id)
      .maybeSingle();
    if (error) throw new Error(error.message);
    if (!row) return { viewer, coupon: null, playerName: null };
    const player = (row as unknown as { players: { name: string } | null }).players;
    return {
      viewer,
      coupon: toCoupon(row as unknown as CouponRow),
      playerName: player?.name ?? "Bilinmeyen oyuncu",
    };
  });

export const getViewer = createServerFn({ method: "GET" }).handler(async () => readViewer());

const PBKDF2_ITERATIONS = 100_000;

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

async function derivePassword(password: string, saltHex: string): Promise<string> {
  const salt = new Uint8Array((saltHex.match(/.{2}/g) ?? []).map((h) => parseInt(h, 16)));
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt, iterations: PBKDF2_ITERATIONS },
    key,
    256,
  );
  return toHex(new Uint8Array(bits));
}

async function hashPassword(password: string): Promise<string> {
  const salt = toHex(crypto.getRandomValues(new Uint8Array(16)));
  return `${salt}:${await derivePassword(password, salt)}`;
}

async function passwordMatches(password: string, stored: string | null): Promise<boolean> {
  const [salt, hash] = (stored ?? "").split(":");
  if (!salt || !hash) return false;
  const derived = await derivePassword(password, salt);
  return timingSafeEqual(Buffer.from(derived, "hex"), Buffer.from(hash, "hex"));
}

async function slowFail(error: string) {
  await new Promise((r) => setTimeout(r, 600)); // slows down guessing
  return { ok: false as const, error };
}

// Three ways in: a member registers (own password + the invite code), a member signs in
// (name + own password), or the owner signs in with the admin code.
export const login = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .discriminatedUnion("mode", [
        z.object({
          mode: z.literal("register"),
          name: z.string().trim().min(2).max(24),
          password: z.string().min(4).max(100),
          code: z.string().min(1).max(200),
        }),
        z.object({
          mode: z.literal("login"),
          name: z.string().trim().min(2).max(24),
          password: z.string().min(1).max(100),
        }),
        z.object({
          mode: z.literal("admin"),
          name: z.string().trim().min(2).max(24),
          code: z.string().min(1).max(200),
        }),
      ])
      .parse(data),
  )
  .handler(async ({ data }) => {
    const db = await admin();
    const nameKey = data.name.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ");
    const existing = await db
      .from("players")
      .select("id, is_admin, password_hash")
      .eq("name_key", nameKey)
      .maybeSingle();
    if (existing.error) throw new Error(existing.error.message);
    let playerId = existing.data?.id;
    const session = await useSession<GateSession>(sessionConfig());

    if (data.mode === "admin") {
      if (!codeMatches(data.code, process.env["ADMIN_PASSWORD"])) {
        return slowFail("Yönetici kodu yanlış.");
      }
      if (!playerId) {
        const created = await db
          .from("players")
          .insert({ name: data.name, name_key: nameKey, is_admin: true })
          .select("id")
          .single();
        if (created.error) throw new Error(created.error.message);
        playerId = created.data.id;
      } else if (!existing.data?.is_admin) {
        // The owner's own name stays out of the leaderboard.
        const flagged = await db.from("players").update({ is_admin: true }).eq("id", playerId);
        if (flagged.error) throw new Error(flagged.error.message);
      }
      // Every admin-code sign-in is recorded for the owner to review in Yönetim.
      const logged = await db.from("admin_logins").insert({ name: data.name });
      if (logged.error) console.error("admin_logins insert failed:", logged.error.message);
      await session.update({ playerId, role: "admin" });
      return { ok: true as const };
    }

    if (data.mode === "login") {
      const ok =
        !!existing.data &&
        !existing.data.is_admin &&
        (await passwordMatches(data.password, existing.data.password_hash));
      if (!ok || !playerId) return slowFail("İsim ya da şifre yanlış.");
      await session.update({ playerId, role: "user" });
      return { ok: true as const };
    }

    if (!codeMatches(data.code, process.env["SITE_PASSWORD"])) {
      return slowFail("Davet kodu yanlış. Kodu yöneticiden al.");
    }
    if (existing.data) {
      return { ok: false as const, error: "Bu isim alınmış. Kayıtlıysan Giriş yap bölümünü kullan." };
    }
    const device = await useSession<DeviceSession>(deviceConfig());
    if (device.data.playerId) {
      const owner = await db
        .from("players")
        .select("name")
        .eq("id", device.data.playerId)
        .maybeSingle();
      if (owner.error) throw new Error(owner.error.message);
      if (owner.data) {
        return {
          ok: false as const,
          error: `Bu cihazda zaten "${owner.data.name}" adına kayıt var. Birden fazla hesap açılamaz.`,
        };
      }
    }
    const created = await db
      .from("players")
      .insert({
        name: data.name,
        name_key: nameKey,
        password_hash: await hashPassword(data.password),
      })
      .select("id")
      .single();
    if (created.error) {
      if (created.error.code === "23505") return { ok: false as const, error: "Bu isim alınmış." };
      throw new Error(created.error.message);
    }
    await device.update({ playerId: created.data.id });
    await session.update({ playerId: created.data.id, role: "user" });
    return { ok: true as const };
  });

export const logout = createServerFn({ method: "POST" }).handler(async () => {
  const session = await useSession<GateSession>(sessionConfig());
  await session.clear();
  return { ok: true as const };
});

export const getBoard = createServerFn({ method: "GET" }).handler(async () => {
  const viewer = await requireViewer();
  return loadBoard(viewer);
});

// Silinen maçların arşivi; giriş yapmış herkes görebilir.
export const getArchive = createServerFn({ method: "GET" }).handler(async () => {
  const viewer = await requireViewer();
  const db = await admin();
  const [archive, teams] = await Promise.all([
    db
      .from("archived_matches")
      .select("id, home_team_id, away_team_id, home_name, away_name, league, kickoff, home_score, away_score, cancelled, deleted_at")
      .order("kickoff", { ascending: false })
      .limit(200),
    db.from("teams").select("id, logo"),
  ]);
  if (archive.error) throw new Error(archive.error.message);
  if (teams.error) throw new Error(teams.error.message);
  const logos = new Map(teams.data.map((t) => [t.id, t.logo]));
  return {
    viewer,
    matches: archive.data.map(
      (m): ArchivedMatchDTO => ({
        id: m.id,
        homeName: m.home_name,
        awayName: m.away_name,
        homeLogo: (m.home_team_id && logos.get(m.home_team_id)) || null,
        awayLogo: (m.away_team_id && logos.get(m.away_team_id)) || null,
        league: m.league,
        kickoff: m.kickoff,
        homeScore: m.home_score,
        awayScore: m.away_score,
        cancelled: m.cancelled,
        deletedAt: m.deleted_at,
      }),
    ),
  };
});

export const getAdminBoard = createServerFn({ method: "GET" }).handler(async () => {
  const viewer = await requireAdmin();
  const db = await admin();
  const [board, allCoupons, members, adminLogins] = await Promise.all([
    loadBoard(viewer),
    db
      .from("coupons")
      .select(`${COUPON_COLUMNS}, players(name)`)
      .order("created_at", { ascending: false })
      .limit(200),
    db
      .from("players")
      .select("id, name, balance, created_at")
      .eq("is_admin", false)
      .order("created_at", { ascending: false }),
    db
      .from("admin_logins")
      .select("id, name, created_at")
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  if (adminLogins.error) throw new Error(adminLogins.error.message);
  if (members.error) throw new Error(members.error.message);
  if (allCoupons.error) throw new Error(allCoupons.error.message);
  return {
    ...board,
    allCoupons: allCoupons.data.map(
      (c): AdminCouponDTO => ({ ...toCoupon(c), playerName: c.players?.name ?? "?" }),
    ),
    adminLogins: adminLogins.data.map(
      (l): AdminLoginDTO => ({ id: l.id, name: l.name, at: l.created_at }),
    ),
    members: members.data.map(
      (m): MemberDTO => ({
        id: m.id,
        name: m.name,
        balance: Number(m.balance),
        createdAt: m.created_at,
      }),
    ),
  };
});

export const deleteMember = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    const viewer = await requireAdmin();
    if (data.id === viewer.id) return { ok: false as const, error: "Kendi kaydını silemezsin." };
    const db = await admin();
    const { error } = await db.from("players").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

const PLACE_ERRORS: Record<string, string> = {
  INSUFFICIENT: "Puanın yetmiyor.",
  CLOSED: "Listendeki bir maç kapanmış ya da puan çarpanı kaldırılmış. Listeni güncelle.",
  BAD_STAKE: "Geçerli bir puan gir.",
  BAD_PICKS: "Tahmin listesi geçersiz.",
};

export const placeCoupon = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        stake: z.number().int().min(MIN_STAKE).max(1_000_000_000),
        picks: z
          .array(z.object({ matchId: z.string().uuid(), key: z.string().regex(/^[a-z0-9]{2,10}$/) }))
          .min(1)
          .max(20),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const viewer = await requireViewer();
    // Sonuçları yönetici girdiği için yöneticiler tahmin gönderemez.
    if (viewer.isAdmin) return { ok: false as const, error: "Yöneticiler tahmin gönderemez." };
    const db = await admin();
    const { error } = await db.rpc("place_coupon", {
      p_player: viewer.id,
      p_stake: data.stake,
      p_picks: data.picks.map((p) => ({ match_id: p.matchId, key: p.key })),
    });
    if (error) {
      const code = Object.keys(PLACE_ERRORS).find((k) => error.message.includes(k));
      if (code) return { ok: false as const, error: PLACE_ERRORS[code] ?? "Tahmin gönderilemedi." };
      throw new Error(error.message);
    }
    return { ok: true as const };
  });

export const addTeam = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        name: z.string().trim().min(1).max(40),
        logo: z
          .string()
          .max(400_000)
          .regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/)
          .nullable(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await admin();
    const { error } = await db.from("teams").insert({ name: data.name, logo: data.logo });
    if (error) {
      if (error.code === "23505") return { ok: false as const, error: "Bu isimde takım zaten var." };
      throw new Error(error.message);
    }
    return { ok: true as const };
  });

export const deleteTeam = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await admin();
    // Remove the team's matches first so open coupons on them are cancelled properly.
    const matches = await db
      .from("matches")
      .select("id")
      .or(`home_team_id.eq.${data.id},away_team_id.eq.${data.id}`);
    if (matches.error) throw new Error(matches.error.message);
    for (const m of matches.data) {
      const removed = await db.rpc("remove_match", { p_match: m.id });
      if (removed.error) throw new Error(removed.error.message);
    }
    const { error } = await db.from("teams").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

/** Yönetici arşive geçmiş bir maç ekler (takımlar, tarih ve skor seçilerek). */
export const addArchivedMatch = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        homeTeamId: z.string().uuid(),
        awayTeamId: z.string().uuid(),
        league: z.string().trim().max(60),
        kickoff: z.string().datetime(),
        homeScore: z.number().int().min(0).max(99).nullable(),
        awayScore: z.number().int().min(0).max(99).nullable(),
      })
      .refine((d) => d.homeTeamId !== d.awayTeamId, "Takımlar farklı olmalı")
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await admin();
    const { data: teams, error: tErr } = await db
      .from("teams")
      .select("id, name")
      .in("id", [data.homeTeamId, data.awayTeamId]);
    if (tErr) throw new Error(tErr.message);
    const name = (id: string) => teams?.find((t) => t.id === id)?.name;
    const homeName = name(data.homeTeamId);
    const awayName = name(data.awayTeamId);
    if (!homeName || !awayName) return { ok: false as const, error: "Takım bulunamadı." };
    const { error } = await db.from("archived_matches").insert({
      home_team_id: data.homeTeamId,
      away_team_id: data.awayTeamId,
      home_name: homeName,
      away_name: awayName,
      league: data.league,
      kickoff: data.kickoff,
      home_score: data.homeScore,
      away_score: data.awayScore,
    });
    if (error) return { ok: false as const, error: "Maç arşive eklenemedi." };
    return { ok: true as const };
  });

export const addMatch = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        homeTeamId: z.string().uuid(),
        awayTeamId: z.string().uuid(),
        league: z.string().trim().max(60),
        kickoff: z.string().datetime(),
        odds: z.record(z.string(), z.number().min(MIN_ODD).max(MAX_ODD)),
        favorite: z.enum(["home", "away"]).nullable(),
      })
      .refine((d) => d.homeTeamId !== d.awayTeamId, "Takımlar farklı olmalı")
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await admin();
    const { error } = await db.from("matches").insert({
      home_team_id: data.homeTeamId,
      away_team_id: data.awayTeamId,
      league: data.league,
      kickoff: data.kickoff,
      odds: cleanOdds(data.odds),
      favorite: data.favorite,
    });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const deleteMatch = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await admin();
    const { error } = await db.rpc("remove_match", { p_match: data.id });
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const settleMatch = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        id: z.string().uuid(),
        homeScore: z.number().int().min(0).max(99),
        awayScore: z.number().int().min(0).max(99),
        extraWinners: z.record(z.string(), z.string().max(12)),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await admin();
    const found = await db.from("matches").select("extras").eq("id", data.id).maybeSingle();
    if (found.error) throw new Error(found.error.message);
    if (!found.data) return { ok: false as const, error: "Maç bulunamadı." };
    const keys = settleKeys(data.homeScore, data.awayScore, parseExtras(found.data.extras), data.extraWinners);
    if (!keys) return { ok: false as const, error: "Her ekstra tahmin için kazanan seçeneği seç." };
    const { error } = await db.rpc("settle_match", {
      p_match: data.id,
      p_home: data.homeScore,
      p_away: data.awayScore,
      p_keys: keys,
    });
    if (error) {
      if (error.message.includes("ALREADY_SETTLED")) {
        return { ok: false as const, error: "Bu maçın sonucu zaten girilmiş." };
      }
      throw new Error(error.message);
    }
    return { ok: true as const };
  });

// FFT: maç iptal edilir. Bekleyen tahminler iptal sayılır ve puanlar SQL fonksiyonunda iade edilir.
export const cancelMatch = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await admin();
    const { error } = await db.rpc("cancel_match", { p_match: data.id });
    if (error) {
      if (error.message.includes("ALREADY_SETTLED")) {
        return { ok: false as const, error: "Bu maçın sonucu girilmiş ya da maç zaten iptal edilmiş." };
      }
      throw new Error(error.message);
    }
    return { ok: true as const };
  });

// Maç saatini değiştirir (erteleme). Sonucu girilmiş maçta değişmez.
export const setKickoff = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ id: z.string().uuid(), kickoff: z.string().datetime() }).parse(data))
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await admin();
    const updated = await db
      .from("matches")
      .update({ kickoff: data.kickoff })
      .eq("id", data.id)
      .is("home_score", null)
      .eq("cancelled", false)
      .select("id");
    if (updated.error) throw new Error(updated.error.message);
    if (updated.data.length === 0) {
      return { ok: false as const, error: "Sonucu girilmiş maçın saati değiştirilemez." };
    }
    return { ok: true as const };
  });

export const MAX_POINT_GRANT = 1_000_000;

// Yönetici bir üyeye puan ekler; bakiye yalnızca SQL fonksiyonunda değişir.
export const addPoints = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z.object({ id: z.string().uuid(), amount: z.number().int().min(1).max(MAX_POINT_GRANT) }).parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await admin();
    const { data: balance, error } = await db.rpc("add_points", { p_player: data.id, p_amount: data.amount });
    if (error) {
      if (error.message.includes("NO_PLAYER")) return { ok: false as const, error: "Üye bulunamadı." };
      throw new Error(error.message);
    }
    return { ok: true as const, balance: Number(balance) };
  });

export const setFavorite = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z.object({ id: z.string().uuid(), favorite: z.enum(["home", "away"]).nullable() }).parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await admin();
    const { error } = await db.from("matches").update({ favorite: data.favorite }).eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const addExtra = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        matchId: z.string().uuid(),
        title: z.string().trim().min(1).max(40),
        options: z
          .array(
            z.object({
              label: z.string().trim().min(1).max(24),
              odd: z.number().min(MIN_ODD).max(MAX_ODD),
            }),
          )
          .min(MIN_EXTRA_OPTIONS)
          .max(MAX_EXTRA_OPTIONS),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await admin();
    const found = await db.from("matches").select("odds, extras, home_score").eq("id", data.matchId).maybeSingle();
    if (found.error) throw new Error(found.error.message);
    if (!found.data) return { ok: false as const, error: "Maç bulunamadı." };
    if (found.data.home_score !== null) {
      return { ok: false as const, error: "Sonucu girilmiş maça ekstra tahmin eklenemez." };
    }
    const extras = parseExtras(found.data.extras);
    if (extras.length >= MAX_EXTRAS) {
      return { ok: false as const, error: `Bir maça en fazla ${MAX_EXTRAS} ekstra tahmin eklenebilir.` };
    }
    const extra = buildExtra(
      extras,
      data.title,
      data.options.map((o) => o.label),
    );
    const odds = cleanOdds(found.data.odds, extras);
    extra.options.forEach((o, i) => {
      const odd = data.options[i]?.odd;
      if (odd !== undefined) odds[o.key] = odd;
    });
    const { error } = await db
      .from("matches")
      .update({ odds, extras: [...extras, extra] })
      .eq("id", data.matchId);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });

export const removeExtra = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ matchId: z.string().uuid(), extraId: z.string().max(8) }).parse(data))
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await admin();
    const found = await db.from("matches").select("odds, extras, home_score").eq("id", data.matchId).maybeSingle();
    if (found.error) throw new Error(found.error.message);
    if (!found.data) return { ok: false as const, error: "Maç bulunamadı." };
    if (found.data.home_score !== null) {
      return { ok: false as const, error: "Sonucu girilmiş maçta değişiklik yapılamaz." };
    }
    const extras = parseExtras(found.data.extras);
    const target = extras.find((g) => g.id === data.extraId);
    if (!target) return { ok: true as const };
    const keys = target.options.map((o) => o.key);
    // Bu seçeneğe tahmin gönderen varsa kaldırılmaz: puan iadesi yalnızca maç silinince yapılır.
    const used = await db
      .from("coupon_selections")
      .select("id", { count: "exact", head: true })
      .eq("match_id", data.matchId)
      .in("market_key", keys);
    if (used.error) throw new Error(used.error.message);
    if ((used.count ?? 0) > 0) {
      return { ok: false as const, error: "Bu ekstra tahmine tahmin gönderen var, kaldırılamaz." };
    }
    const rest = extras.filter((g) => g.id !== data.extraId);
    const { error } = await db
      .from("matches")
      .update({ odds: cleanOdds(found.data.odds, rest), extras: rest })
      .eq("id", data.matchId);
    if (error) throw new Error(error.message);
    return { ok: true as const };
      });
  export const deleteArchivedMatch = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({ id: z.string().uuid() }).parse(data))
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await admin();
    const { error } = await db.from("archived_matches").delete().eq("id", data.id);
    if (error) throw new Error(error.message);
    return { ok: true as const };
  });
export type TopMatchStatDTO = { homeName: string; awayName: string; betCount: number };
export type AdminStatsDTO = {
  topMatch: TopMatchStatDTO | null;
  topCoupon: AdminCouponDTO | null;
};

// İstatistikler: en çok bahis oynanan maç ve en yüksek oranlı kazanan kupon.
export const getAdminStats = createServerFn({ method: "GET" }).handler(async (): Promise<AdminStatsDTO> => {
  await requireAdmin();
  const db = await admin();
  const [selections, topCoupon] = await Promise.all([
    db.from("coupon_selections").select("match_id, home_name, away_name"),
    db
      .from("coupons")
      .select(`${COUPON_COLUMNS}, players(name)`)
      .eq("status", "won")
      .order("total_odds", { ascending: false })
      .limit(1)
      .maybeSingle(),
  ]);
  if (selections.error) throw new Error(selections.error.message);
  if (topCoupon.error) throw new Error(topCoupon.error.message);

  const counts = new Map<string, { homeName: string; awayName: string; betCount: number }>();
  for (const s of selections.data) {
    const existing = counts.get(s.match_id);
    if (existing) existing.betCount += 1;
    else counts.set(s.match_id, { homeName: s.home_name, awayName: s.away_name, betCount: 1 });
  }
  let topMatch: TopMatchStatDTO | null = null;
  for (const v of counts.values()) {
    if (!topMatch || v.betCount > topMatch.betCount) topMatch = v;
  }

  return {
    topMatch,
    topCoupon: topCoupon.data
      ? { ...toCoupon(topCoupon.data), playerName: topCoupon.data.players?.name ?? "?" }
      : null,
  };
});
