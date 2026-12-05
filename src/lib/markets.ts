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

/**
 * Seçeneğin okunur adı. extras: maçın ekstra tahminleri; stored: tahmin gönderilirken
 * saklanan ad (maç ya da ekstra tahmin sonradan silinmiş olabilir).
 */
export function optionLabel(key: string, extras: MarketGroup[] = [], stored?: string | null): string {
  for (const g of [...MARKET_GROUPS, ...extras]) {
    const o = g.options.find((x) => x.key === key);
    if (o) return `${g.title}: ${o.label}`;
  }
  return stored || key;
}

// ---- Ekstra tahminler: yöneticinin maça özel yazdığı başlık + seçenekler.
// Grup kimliği "x3", seçenek anahtarı "x3o2" biçimindedir; çarpanları maçın odds alanında durur.

export const MAX_EXTRAS = 10;
export const MIN_EXTRA_OPTIONS = 2;
export const MAX_EXTRA_OPTIONS = 6;
const EXTRA_ID = /^x\d{1,3}$/;

/** Veritabanından gelen ekstra tahmin listesini doğrular; bozuk kayıtları atar. */
export function parseExtras(raw: unknown): MarketGroup[] {
  if (!Array.isArray(raw)) return [];
  const out: MarketGroup[] = [];
  for (const g of raw) {
    if (!g || typeof g !== "object") continue;
    const { id, title, options } = g as Record<string, unknown>;
    if (typeof id !== "string" || !EXTRA_ID.test(id) || typeof title !== "string" || !Array.isArray(options)) {
      continue;
    }
    const opts: MarketOption[] = [];
    for (const o of options) {
      if (!o || typeof o !== "object") continue;
      const { key, label } = o as Record<string, unknown>;
      if (typeof key === "string" && key.startsWith(`${id}o`) && typeof label === "string") {
        opts.push({ key, label });
      }
    }
    if (opts.length > 0) out.push({ id, title, options: opts });
  }
  return out;
}

/** Var olanlarla çakışmayan yeni bir ekstra tahmin grubu üretir. */
export function buildExtra(existing: MarketGroup[], title: string, labels: string[]): MarketGroup {
  const used = existing.map((g) => Number(g.id.slice(1))).filter((n) => Number.isFinite(n));
  const id = `x${Math.max(0, ...used) + 1}`;
  return { id, title, options: labels.map((label, i) => ({ key: `${id}o${i + 1}`, label })) };
}

/** Ekstra tahminde "hiçbiri kazanmadı" seçimi. */
export const EXTRA_NONE = "none";

/**
 * Sonuç girilirken kazanan anahtarların tamamı: skordan gelenler + yöneticinin her ekstra
 * tahmin için seçtiği seçenek. Bir ekstra tahmin cevapsızsa ya da seçim o gruba ait değilse null.
 */
export function settleKeys(
  home: number,
  away: number,
  extras: MarketGroup[],
  picked: Record<string, string>,
): string[] | null {
  const keys = winningKeys(home, away);
  for (const g of extras) {
    const choice = picked[g.id];
    if (choice === undefined || choice === "") return null;
    if (choice === EXTRA_NONE) continue;
    if (!g.options.some((o) => o.key === choice)) return null;
    keys.push(choice);
  }
  return keys;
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
