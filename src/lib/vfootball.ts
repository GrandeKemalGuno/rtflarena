/** Sanal futbol: her dakika 3 maç. Süre ve olasılık hesapları hem sunucuda hem tarayıcıda kullanılır. */
export const VF_CYCLE_MS = 70_000;
/** İlk 24 saniye bahis açık. */
export const VF_BET_MS = 24_000;
/** Maçlar 40 saniyede oynanır (90 dakika hızlandırılmış, daha yavaş ve izlenebilir — pas, top kapma, kaçan şut vb. görülebilsin diye). */
export const VF_PLAY_MS = 40_000;
export const VF_MAX_STAKE = 200;
export const VF_MAX_SELECTIONS = 6;
export const VF_MARGIN = 0.95; // bahis oranlarının geri ödeme yüzdesi (kasa değil, gerçek olasılık)
/** Sahadaki takım başına oyuncu sayısı (7'ye 7). */
export const VF_TEAM_SIZE = 7;

export type VfState = "betting" | "playing" | "finished";

export const vfRound = (now: number) => Math.floor(now / VF_CYCLE_MS);
export const vfStartsAt = (round: number) => round * VF_CYCLE_MS + VF_BET_MS;
export function vfState(now: number): VfState {
  const start = vfStartsAt(vfRound(now));
  if (now < start) return "betting";
  if (now < start + VF_PLAY_MS) return "playing";
  return "finished";
}

export type MarketKey = "1" | "X" | "2" | "u15" | "o15" | "u25" | "o25" | "u35" | "o35" | "btts_y" | "btts_n";

export const VF_MARKETS: { id: string; title: string; options: { key: MarketKey; label: string }[] }[] = [
  {
    id: "ms",
    title: "Maç sonucu",
    options: [
      { key: "1", label: "1" },
      { key: "X", label: "X" },
      { key: "2", label: "2" },
    ],
  },
  {
    id: "g15",
    title: "1.5 Alt / Üst",
    options: [
      { key: "u15", label: "Alt" },
      { key: "o15", label: "Üst" },
    ],
  },
  {
    id: "g25",
    title: "2.5 Alt / Üst",
    options: [
      { key: "u25", label: "Alt" },
      { key: "o25", label: "Üst" },
    ],
  },
  {
    id: "g35",
    title: "3.5 Alt / Üst",
    options: [
      { key: "u35", label: "Alt" },
      { key: "o35", label: "Üst" },
    ],
  },
  {
    id: "kg",
    title: "Karşılıklı gol",
    options: [
      { key: "btts_y", label: "Var" },
      { key: "btts_n", label: "Yok" },
    ],
  },
];

export function marketLabel(key: string): string {
  for (const m of VF_MARKETS) {
    const o = m.options.find((x) => x.key === key);
    if (o) return m.id === "ms" ? `Maç sonucu ${o.label}` : `${m.title.replace(" Alt / Üst", "")} ${o.label}`;
  }
  return key;
}

/** Bir takımın gücü 1–100. Takım ayrıca ayarlanmadıysa kimliğinden sabit bir değer üretilir. */
export function defaultRating(teamId: string): number {
  let h = 2166136261;
  for (let i = 0; i < teamId.length; i++) h = Math.imul(h ^ teamId.charCodeAt(i), 16777619);
  return 35 + ((h >>> 0) % 51); // 35–85
}

/** İki takımın güç farkından beklenen gol sayıları. */
export function lambdas(rh: number, ra: number): { h: number; a: number } {
  const d = (rh - ra) / 50;
  return { h: 1.5 * Math.exp(0.55 * d) * 1.06, a: 1.2 * Math.exp(-0.55 * d) };
}

function poisson(k: number, lambda: number): number {
  let f = 1;
  for (let i = 2; i <= k; i++) f *= i;
  return (Math.exp(-lambda) * Math.pow(lambda, k)) / f;
}

/** Tüm skorların olasılıklarından her bahis seçeneğinin gerçek olasılığı ve adil oranı. */
export function marketOdds(rh: number, ra: number): Record<MarketKey, number> {
  const { h, a } = lambdas(rh, ra);
  const N = 10;
  const p: Record<MarketKey, number> = { "1": 0, X: 0, "2": 0, u15: 0, o15: 0, u25: 0, o25: 0, u35: 0, o35: 0, btts_y: 0, btts_n: 0 };
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const pr = poisson(i, h) * poisson(j, a);
      const total = i + j;
      if (i > j) p["1"] += pr;
      else if (i === j) p.X += pr;
      else p["2"] += pr;
      if (total <= 1) p.u15 += pr;
      else p.o15 += pr;
      if (total <= 2) p.u25 += pr;
      else p.o25 += pr;
      if (total <= 3) p.u35 += pr;
      else p.o35 += pr;
      if (i >= 1 && j >= 1) p.btts_y += pr;
      else p.btts_n += pr;
    }
  }
  const out = {} as Record<MarketKey, number>;
  (Object.keys(p) as MarketKey[]).forEach((k) => {
    out[k] = Math.min(40, Math.max(1.05, Math.round((VF_MARGIN / Math.max(p[k], 0.0001)) * 100) / 100));
  });
  return out;
}

export function marketWins(key: string, hs: number, as: number): boolean {
  const total = hs + as;
  switch (key) {
    case "1": return hs > as;
    case "X": return hs === as;
    case "2": return hs < as;
    case "u15": return total <= 1;
    case "o15": return total >= 2;
    case "u25": return total <= 2;
    case "o25": return total >= 3;
    case "u35": return total <= 3;
    case "o35": return total >= 4;
    case "btts_y": return hs >= 1 && as >= 1;
    case "btts_n": return !(hs >= 1 && as >= 1);
    default: return false;
  }
}

/** Takıma özel 7 oyuncu ismi verilmemişse kullanılan varsayılan kadro. */
export function defaultPlayers(): string[] {
  return Array.from({ length: VF_TEAM_SIZE }, (_, i) => `Oyuncu ${i + 1}`);
}

/** Kayıtlı isimlerle varsayılanları birleştirir, her zaman tam VF_TEAM_SIZE eleman döner. */
export function fillPlayers(names?: (string | null | undefined)[] | null): string[] {
  const def = defaultPlayers();
  return def.map((fallback, i) => {
    const v = names?.[i];
    return v && v.trim() ? v.trim() : fallback;
  });
}

export type VfEvent = { min: number; side: "h" | "a"; player?: string };
export type VfTeam = { id: string; name: string; logo: string | null; rating: number; players: string[] };
export type VfFixture = {
  m: number;
  home: VfTeam;
  away: VfTeam;
  odds: Record<MarketKey, number>;
  /** Bahisler kapandıktan sonra doldurulur. */
  result: { hs: number; as: number; events: VfEvent[]; seed: number } | null;
};
export type VfBet = {
  round: number;
  m: number;
  key: MarketKey;
  stake: number;
  odd: number;
  home: string;
  away: string;
  rh: number;
  ra: number;
  /** Gol atan oyuncunun ismini bulabilmek için takım kimlikleri (eski bahislerde olmayabilir). */
  homeId?: string;
  awayId?: string;
};
