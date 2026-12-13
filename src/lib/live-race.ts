/** Canlı yarış zamanlaması: her 3 dakikada bir yarış, ilk 2 dakika bahis açık. */
export const LIVE_CYCLE_MS = 3 * 60 * 1000;
export const LIVE_BET_MS = 2 * 60 * 1000;
/** Yarışın ekranda sürme süresi (en yavaş atın bitişi + yavaşlama payı). */
export const LIVE_RUN_MS = 37 * 1000;

export function liveRaceNo(now: number): number {
  return Math.floor(now / LIVE_CYCLE_MS);
}
export function liveStartsAt(raceNo: number): number {
  return raceNo * LIVE_CYCLE_MS + LIVE_BET_MS;
}

export type LiveState = "betting" | "running" | "finished";
export function liveState(now: number): LiveState {
  const startsAt = liveStartsAt(liveRaceNo(now));
  if (now < startsAt) return "betting";
  if (now < startsAt + LIVE_RUN_MS) return "running";
  return "finished";
}

export type LiveBetView = { name: string; horse: number; kind: "win" | "place"; stake: number };
