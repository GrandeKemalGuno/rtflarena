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
