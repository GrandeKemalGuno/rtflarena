/** Üst üste çark çeviren oyuncuların bonusları: seri günü → bonus puan (7 günde bir tekrarlanır). */
export const STREAK_BONUS: Record<number, number> = { 3: 100, 5: 250, 7: 500 };

/** Seri gününün 7 günlük döngüdeki yeri (1–7). */
export function streakCycle(streak: number): number {
  return ((streak - 1) % 7) + 1;
}

export function bonusForStreak(streak: number): number {
  return STREAK_BONUS[streakCycle(streak)] ?? 0;
}

/** Bir sonraki çevirişten sonra ulaşılacak en yakın bonus. */
export function nextMilestone(currentStreak: number): { inSpins: number; amount: number } {
  for (let k = currentStreak + 1; k < currentStreak + 9; k++) {
    const amount = bonusForStreak(k);
    if (amount > 0) return { inSpins: k - currentStreak, amount };
  }
  return { inSpins: 3, amount: 100 };
}
