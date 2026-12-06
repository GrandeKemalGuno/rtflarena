const dateFmt = new Intl.DateTimeFormat("tr-TR", {
  timeZone: "Europe/Istanbul",
  day: "2-digit",
  month: "short",
  weekday: "short",
  hour: "2-digit",
  minute: "2-digit",
});

export function formatKickoff(iso: string): string {
  return dateFmt.format(new Date(iso));
}

export function formatPoints(value: number): string {
  return value.toLocaleString("tr-TR", { maximumFractionDigits: 2 });
}

export function formatOdd(value: number): string {
  return value.toFixed(2);
}

/** Maç saatini verilen dakika kadar ileri (ya da eksi değerle geri) alır. */
export function shiftKickoff(kickoffIso: string, minutes: number): string {
  return new Date(new Date(kickoffIso).getTime() + minutes * 60_000).toISOString();
}

/** Saat seçme kutusunun (datetime-local) beklediği yerel "YYYY-AA-GGTSS:DD" yazımı. */
export function toLocalInput(kickoffIso: string): string {
  const d = new Date(kickoffIso);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** Başlama saatine kalan süre; süre dolduysa null. */
export function countdownParts(
  kickoffIso: string,
  now: number,
): { days: number; hours: number; minutes: number; seconds: number } | null {
  const left = Math.floor((new Date(kickoffIso).getTime() - now) / 1000);
  if (!(left > 0)) return null;
  return {
    days: Math.floor(left / 86400),
    hours: Math.floor((left % 86400) / 3600),
    minutes: Math.floor((left % 3600) / 60),
    seconds: left % 60,
  };
}
