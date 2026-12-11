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
