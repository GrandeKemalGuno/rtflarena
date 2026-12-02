// Bahis seçenekleri ve kupon hesapları. Tarayıcıda ve sunucuda ortak kullanılır.

export type MarketOption = { key: string; label: string };
export type MarketGroup = { id: string; title: string; options: MarketOption[] };

export const MARKET_GROUPS: MarketGroup[] = [
  {
    id: "ms",
    title: "Maç Sonucu",
    options: [
      { key: "ms1", label: "1" },
      { key: "msx", label: "X" },
      { key: "ms2", label: "2" },
    ],
  },
  {
    id: "au15",
    title: "1.5 Alt / Üst",
    options: [
      { key: "a15", label: "Alt" },
      { key: "u15", label: "Üst" },
    ],
  },
  {
    id: "au25",
    title: "2.5 Alt / Üst",
    options: [
      { key: "a25", label: "Alt" },
      { key: "u25", label: "Üst" },
    ],
  },
  {
    id: "au35",
    title: "3.5 Alt / Üst",
    options: [
      { key: "a35", label: "Alt" },
      { key: "u35", label: "Üst" },
    ],
  },
  {
    id: "kg",
    title: "Karşılıklı Gol",
    options: [
      { key: "kgv", label: "Var" },
      { key: "kgy", label: "Yok" },
    ],
  },
];

export const MARKET_KEYS: string[] = MARKET_GROUPS.flatMap((g) => g.options.map((o) => o.key));

export const MIN_ODD = 1.01;
export const MAX_ODD = 1000;

export type Odds = Record<string, number>;

/** "2,50" veya "2.5" gibi yazılan oranı sayıya çevirir; geçersizse null döner. */
export function parseOdd(input: string): number | null {
  const cleaned = input.trim().replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value) || value < MIN_ODD || value > MAX_ODD) return null;
  return Math.round(value * 100) / 100;
}

/** Kupondaki oranların çarpımı (2 hane). Boş kuponda 0. */
export function totalOdds(odds: number[]): number {
  if (odds.length === 0) return 0;
  const product = odds.reduce((acc, o) => acc * o, 1);
  return Math.round(product * 100) / 100;
}

/** Olası kazanç = miktar × toplam oran. */
export function potentialWin(stake: number, odds: number[]): number {
  if (!Number.isFinite(stake) || stake <= 0) return 0;
  return Math.round(stake * totalOdds(odds) * 100) / 100;
}

export function optionLabel(key: string): string {
  for (const g of MARKET_GROUPS) {
    const o = g.options.find((x) => x.key === key);
    if (o) return `${g.title}: ${o.label}`;
  }
  return key;
}

export const STARTING_POINTS = 1000;
export const MIN_STAKE = 1;

/** Skora göre kazanan seçeneklerin anahtarları. */
export function winningKeys(home: number, away: number): string[] {
  const total = home + away;
  const keys: string[] = [];
  keys.push(home > away ? "ms1" : home === away ? "msx" : "ms2");
  keys.push(total < 1.5 ? "a15" : "u15");
  keys.push(total < 2.5 ? "a25" : "u25");
  keys.push(total < 3.5 ? "a35" : "u35");
  keys.push(home > 0 && away > 0 ? "kgv" : "kgy");
  return keys;
}
