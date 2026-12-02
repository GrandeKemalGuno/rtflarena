import { createServerFn } from "@tanstack/react-start";
import { useSession } from "@tanstack/react-start/server";
import { redirect } from "@tanstack/react-router";
import { createHash, timingSafeEqual } from "node:crypto";
import { z } from "zod";

import { MARKET_KEYS, MAX_ODD, MIN_ODD, MIN_STAKE, winningKeys, type Odds } from "./markets";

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
  homeScore: number | null;
  awayScore: number | null;
};
export type CouponStatus = "pending" | "won" | "lost" | "void";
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
    odd: number;
    homeName: string;
    awayName: string;
    status: CouponStatus;
  }[];
};
export type MemberDTO = { id: string; name: string; balance: number; createdAt: string };
export type Board = {
  viewer: Viewer;
  teams: TeamDTO[];
  matches: MatchDTO[];
  coupons: CouponDTO[];
  leaderboard: { id: string; name: string; balance: number }[];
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

function cleanOdds(raw: unknown): Odds {
  const out: Odds = {};
  if (!raw || typeof raw !== "object") return out;
  const rec = raw as Record<string, unknown>;
  for (const key of MARKET_KEYS) {
    const v = rec[key];
    if (typeof v === "number" && Number.isFinite(v) && v >= MIN_ODD && v <= MAX_ODD) out[key] = v;
  }
  return out;
}

async function loadBoard(viewer: Viewer): Promise<Board> {
  const db = await admin();
  const [teamsRes, matchesRes, couponsRes, playersRes] = await Promise.all([
    db.from("teams").select("id, name, logo").order("name"),
    db
      .from("matches")
      .select("id, home_team_id, away_team_id, league, kickoff, odds, home_score, away_score")
      .order("kickoff"),
    db
      .from("coupons")
      .select(
        "id, stake, total_odds, status, payout, created_at, coupon_selections(id, market_key, odd, home_name, away_name, status)",
      )
      .eq("player_id", viewer.id)
      .order("created_at", { ascending: false })
      .limit(30),
    db
      .from("players")
      .select("id, name, balance")
      .eq("is_admin", false)
      .order("balance", { ascending: false })
      .limit(50),
  ]);
  for (const res of [teamsRes, matchesRes, couponsRes, playersRes]) {
    if (res.error) throw new Error(res.error.message);
  }
  return {
    viewer,
    teams: (teamsRes.data ?? []).map((t) => ({ id: t.id, name: t.name, logo: t.logo })),
    matches: (matchesRes.data ?? []).map((m) => ({
      id: m.id,
      homeTeamId: m.home_team_id,
      awayTeamId: m.away_team_id,
      league: m.league,
      kickoff: m.kickoff,
      odds: cleanOdds(m.odds),
      homeScore: m.home_score,
      awayScore: m.away_score,
    })),
    coupons: (couponsRes.data ?? []).map((c) => ({
      id: c.id,
      stake: Number(c.stake),
      totalOdds: Number(c.total_odds),
      status: asStatus(c.status),
      payout: Number(c.payout),
      createdAt: c.created_at,
      selections: c.coupon_selections.map((s) => ({
        id: s.id,
        marketKey: s.market_key,
        odd: Number(s.odd),
        homeName: s.home_name,
        awayName: s.away_name,
        status: asStatus(s.status),
      })),
    })),
    leaderboard: (playersRes.data ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      balance: Number(p.balance),
    })),
  };
}

export const getViewer = createServerFn({ method: "GET" }).handler(async () => readViewer());

export const login = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        name: z.string().trim().min(2).max(24),
        code: z.string().min(1).max(200),
        asAdmin: z.boolean(),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    // Members register with the site code on the main form; the admin code only works on the admin form.
    const isAdmin = data.asAdmin && codeMatches(data.code, process.env["ADMIN_PASSWORD"]);
    const isUser = !data.asAdmin && codeMatches(data.code, process.env["SITE_PASSWORD"]);
    if (!isAdmin && !isUser) {
      await new Promise((r) => setTimeout(r, 600)); // slows down guessing
      return { ok: false as const, error: "Kod yanlış." };
    }
    const db = await admin();
    const nameKey = data.name.toLocaleLowerCase("tr-TR").replace(/\s+/g, " ");
    let playerId: string | undefined;
    const existing = await db.from("players").select("id").eq("name_key", nameKey).maybeSingle();
    if (existing.error) throw new Error(existing.error.message);
    playerId = existing.data?.id;

    const device = await useSession<DeviceSession>(deviceConfig());
    if (!isAdmin && device.data.playerId && device.data.playerId !== playerId) {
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
    if (!playerId) {
      const created = await db
        .from("players")
        .insert({ name: data.name, name_key: nameKey })
        .select("id")
        .single();
      if (created.error) throw new Error(created.error.message);
      playerId = created.data.id;
    }
    if (isAdmin) {
      // The owner's own name stays out of the leaderboard.
      const flagged = await db.from("players").update({ is_admin: true }).eq("id", playerId);
      if (flagged.error) throw new Error(flagged.error.message);
    }
    if (!isAdmin) await device.update({ playerId });
    const session = await useSession<GateSession>(sessionConfig());
    await session.update({ playerId, role: isAdmin ? "admin" : "user" });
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

export const getAdminBoard = createServerFn({ method: "GET" }).handler(async () => {
  const viewer = await requireAdmin();
  const db = await admin();
  const [board, members] = await Promise.all([
    loadBoard(viewer),
    db
      .from("players")
      .select("id, name, balance, created_at")
      .eq("is_admin", false)
      .order("created_at", { ascending: false }),
  ]);
  if (members.error) throw new Error(members.error.message);
  return {
    ...board,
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
  CLOSED: "Kupondaki bir maç kapanmış ya da oranı kaldırılmış. Kuponu güncelle.",
  BAD_STAKE: "Geçerli bir puan gir.",
  BAD_PICKS: "Kupon geçersiz.",
};

export const placeCoupon = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        stake: z.number().int().min(MIN_STAKE).max(1_000_000_000),
        picks: z
          .array(z.object({ matchId: z.string().uuid(), key: z.enum(MARKET_KEYS as [string, ...string[]]) }))
          .min(1)
          .max(20),
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    const viewer = await requireViewer();
    const db = await admin();
    const { error } = await db.rpc("place_coupon", {
      p_player: viewer.id,
      p_stake: data.stake,
      p_picks: data.picks.map((p) => ({ match_id: p.matchId, key: p.key })),
    });
    if (error) {
      const code = Object.keys(PLACE_ERRORS).find((k) => error.message.includes(k));
      if (code) return { ok: false as const, error: PLACE_ERRORS[code] ?? "Kupon oynanamadı." };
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

export const addMatch = createServerFn({ method: "POST" })
  .inputValidator((data) =>
    z
      .object({
        homeTeamId: z.string().uuid(),
        awayTeamId: z.string().uuid(),
        league: z.string().trim().max(60),
        kickoff: z.string().datetime(),
        odds: z.record(z.string(), z.number().min(MIN_ODD).max(MAX_ODD)),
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
      })
      .parse(data),
  )
  .handler(async ({ data }) => {
    await requireAdmin();
    const db = await admin();
    const { error } = await db.rpc("settle_match", {
      p_match: data.id,
      p_home: data.homeScore,
      p_away: data.awayScore,
      p_keys: winningKeys(data.homeScore, data.awayScore),
    });
    if (error) {
      if (error.message.includes("ALREADY_SETTLED")) {
        return { ok: false as const, error: "Bu maçın sonucu zaten girilmiş." };
      }
      throw new Error(error.message);
    }
    return { ok: true as const };
  });
