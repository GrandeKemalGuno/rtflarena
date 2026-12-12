/**
 * At yarışı atları. İsimleri ve oranları buradan değiştirebilirsin.
 * Kazanma ihtimali orana göre otomatik hesaplanır (oran düşük = favori at).
 */
export const HORSES = [
  { name: "Şimşek", odd: 3 },
  { name: "Kara Fırtına", odd: 3.75 },
  { name: "Altın Yele", odd: 5 },
  { name: "Rüzgâr", odd: 7.5 },
  { name: "Boz Kurt", odd: 9 },
  { name: "Sürpriz Pamuk", odd: 15 },
] as const;

/** Bir yarışa yatırılabilecek en yüksek puan. */
export const RACE_MAX_STAKE = 200;

/** Yer bahsi (ilk üçe girer) için oranların geri ödeme yüzdesi. */
const PLACE_RTP = 0.85;

/** Her atın birinci gelme ihtimali: oran düşük = favori. */
export function winWeights(): number[] {
  return HORSES.map((h) => 1 / h.odd);
}

/** Her atın ilk üçe girme ihtimali (tüm sıralamalar tek tek hesaplanır). */
export function placeProbabilities(): number[] {
  const w = winWeights();
  const n = w.length;
  const probs = new Array<number>(n).fill(0);
  const total = w.reduce((a, b) => a + b, 0);
  for (let a = 0; a < n; a++) {
    for (let b = 0; b < n; b++) {
      if (b === a) continue;
      for (let c = 0; c < n; c++) {
        if (c === a || c === b) continue;
        const pa = (w[a] ?? 0) / total;
        const pb = (w[b] ?? 0) / (total - (w[a] ?? 0));
        const pc = (w[c] ?? 0) / (total - (w[a] ?? 0) - (w[b] ?? 0));
        const p = pa * pb * pc;
        probs[a] = (probs[a] ?? 0) + p;
        probs[b] = (probs[b] ?? 0) + p;
        probs[c] = (probs[c] ?? 0) + p;
      }
    }
  }
  return probs;
}

/** "İlk üçe girer" bahsinin oranları. */
export function placeOdds(): number[] {
  return placeProbabilities().map((p) => Math.max(1.1, Math.round((PLACE_RTP / p) * 100) / 100));
}

export type RaceKind = "win" | "place";
export type RaceHistoryItem = { w: number; o: number[] };
