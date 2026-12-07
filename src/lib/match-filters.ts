// Maç listesi filtreleri ve "maç başlamak üzere" bildirimi. Saf fonksiyonlar; testleri var.
import { MARKET_GROUPS, type Odds, type MarketGroup } from "./markets";

export type WhenFilter = "all" | "today" | "tomorrow" | "week";
export type MatchFilters = { league: string; when: WhenFilter; market: string };
export const NO_FILTERS: MatchFilters = { league: "", when: "all", market: "" };

/** Tahmin türü filtresinde "ekstra tahmini olan maçlar" seçimi. */
export const EXTRA_MARKET = "extra";

/** Maç başlamasına kaç dakika kala bildirim çıkar. */
export const REMINDER_MINUTES = 15;

type FilterableMatch = {
  id: string;
  league: string;
  kickoff: string;
  odds: Odds;
  extras: MarketGroup[];
  homeScore: number | null;
  cancelled?: boolean;
};

const dayFmt = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Istanbul" });
const DAY = 86_400_000;

function dayKey(ms: number): string {
  return dayFmt.format(new Date(ms));
}

function hasOdds(m: FilterableMatch, groups: MarketGroup[]): boolean {
  return groups.some((g) => g.options.some((o) => m.odds[o.key] !== undefined));
}

/** Maçlarda geçen lig adları, alfabetik ve tekrarsız. */
export function leagueOptions(matches: { league: string }[]): string[] {
  return [...new Set(matches.map((m) => m.league.trim()).filter(Boolean))].sort((a, b) =>
    a.localeCompare(b, "tr"),
  );
}

export function filterMatches<T extends FilterableMatch>(matches: T[], f: MatchFilters, now: number): T[] {
  return matches.filter((m) => {
    if (f.league && m.league.trim() !== f.league) return false;
    const kickoff = new Date(m.kickoff).getTime();
    if (f.when === "today" && dayKey(kickoff) !== dayKey(now)) return false;
    if (f.when === "tomorrow" && dayKey(kickoff) !== dayKey(now + DAY)) return false;
    if (f.when === "week" && !(kickoff > now && kickoff <= now + 7 * DAY)) return false;
    if (f.market === EXTRA_MARKET) return hasOdds(m, m.extras);
    if (f.market) return hasOdds(m, MARKET_GROUPS.filter((g) => g.id === f.market));
    return true;
  });
}

/** Bildirimin anahtarı: maç saati değişirse yeni saat için bildirim yeniden çıkar. */
export function reminderKey(m: { id: string; kickoff: string }): string {
  return `${m.id}@${m.kickoff}`;
}

/** Başlamasına `minutes` dakika ya da daha az kalmış, henüz başlamamış ve bildirimi çıkmamış maçlar. */
export function dueReminders<T extends FilterableMatch>(
  matches: T[],
  now: number,
  notified: ReadonlySet<string>,
  minutes: number = REMINDER_MINUTES,
): T[] {
  return matches.filter((m) => {
    const left = new Date(m.kickoff).getTime() - now;
    return m.homeScore === null && !m.cancelled && left > 0 && left <= minutes * 60_000 && !notified.has(reminderKey(m));
  });
}
