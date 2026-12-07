import { describe, expect, it } from "vitest";

import { dueReminders, reminderKey, filterMatches, leagueOptions, NO_FILTERS, EXTRA_MARKET } from "@/lib/match-filters";

const now = new Date("2026-12-06T12:00:00.000Z").getTime(); // İstanbul 15:00
const match = (id: string, league: string, kickoff: string, odds: Record<string, number>, extra = false) => ({
  id,
  league,
  kickoff,
  odds: extra ? { ...odds, x1o1: 2 } : odds,
  extras: extra ? [{ id: "x1", title: "İlk gol", options: [{ key: "x1o1", label: "Ev" }] }] : [],
  homeScore: null as number | null,
});
const matches = [
  match("a", "Süper Lig", "2026-12-06T17:00:00.000Z", { ms1: 1.5 }),
  match("b", "1. Lig", "2026-12-07T17:00:00.000Z", { a25: 1.8 }, true),
  match("c", "Süper Lig", "2026-12-20T17:00:00.000Z", { kgv: 1.7 }),
];
const ids = (list: { id: string }[]) => list.map((m) => m.id);

describe("maç filtreleri", () => {
  it("filtre yokken bütün maçlar görünür", () => {
    expect(ids(filterMatches(matches, NO_FILTERS, now))).toEqual(["a", "b", "c"]);
  });

  it("lige göre süzer", () => {
    expect(leagueOptions(matches)).toEqual(["1. Lig", "Süper Lig"]);
    expect(ids(filterMatches(matches, { ...NO_FILTERS, league: "Süper Lig" }, now))).toEqual(["a", "c"]);
  });

  it("başlama saatine göre süzer: bugün, yarın, bu hafta", () => {
    expect(ids(filterMatches(matches, { ...NO_FILTERS, when: "today" }, now))).toEqual(["a"]);
    expect(ids(filterMatches(matches, { ...NO_FILTERS, when: "tomorrow" }, now))).toEqual(["b"]);
    expect(ids(filterMatches(matches, { ...NO_FILTERS, when: "week" }, now))).toEqual(["a", "b"]);
  });

  it("tahmin türüne göre süzer", () => {
    expect(ids(filterMatches(matches, { ...NO_FILTERS, market: "au25" }, now))).toEqual(["b"]);
    expect(ids(filterMatches(matches, { ...NO_FILTERS, market: EXTRA_MARKET }, now))).toEqual(["b"]);
  });
});

describe("maç bildirimi", () => {
  const kickoff = "2026-12-06T17:00:00.000Z";
  const list = [match("a", "", kickoff, {})];
  const at = (iso: string) => new Date(iso).getTime();

  it("15 dakika kala çıkar, daha önce çıkmaz", () => {
    expect(ids(dueReminders(list, at("2026-12-06T16:44:59.000Z"), new Set()))).toEqual([]);
    expect(ids(dueReminders(list, at("2026-12-06T16:45:00.000Z"), new Set()))).toEqual(["a"]);
  });

  it("aynı maç için ikinci kez çıkmaz, maç başlayınca da çıkmaz", () => {
    expect(ids(dueReminders(list, at("2026-12-06T16:50:00.000Z"), new Set([reminderKey(list[0]!)])))).toEqual([]);
    expect(ids(dueReminders(list, at(kickoff), new Set()))).toEqual([]);
  });

  it("maç saati ileri alınırsa yeni saat için yeniden çıkar", () => {
    const seen = new Set([reminderKey(list[0]!)]);
    const moved = [match("a", "", "2026-12-06T17:30:00.000Z", {})];
    expect(ids(dueReminders(moved, at("2026-12-06T16:50:00.000Z"), seen))).toEqual([]);
    expect(ids(dueReminders(moved, at("2026-12-06T17:20:00.000Z"), seen))).toEqual(["a"]);
  });

  it("FFT ile iptal edilen maç için bildirim çıkmaz", () => {
    const cancelled = [{ ...match("a", "", kickoff, {}), cancelled: true }];
    expect(ids(dueReminders(cancelled, at("2026-12-06T16:50:00.000Z"), new Set()))).toEqual([]);
  });
});
