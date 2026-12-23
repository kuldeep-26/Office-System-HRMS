const TIME_ZONE = "Asia/Kolkata";

export function kolkataDate(date = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit" }).formatToParts(date);
  const part = (key: string) => parts.find(p => p.type === key)?.value || "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

export function attendanceDaySummary(events: any[], date = kolkataDate()) {
  const sorted = events
    .filter(event => Number.isFinite(Date.parse(event.event_time)))
    .slice().sort((a, b) => Date.parse(a.event_time) - Date.parse(b.event_time));
  const today = sorted.filter(event => kolkataDate(new Date(event.event_time)) === date);
  const startOfDay = Date.parse(`${date}T00:00:00+05:30`);
  const endOfDay = startOfDay + 86_400_000;
  const now = Date.now();
  const open = new Map<string, number>();
  let elapsed = 0;
  const overlap = (start: number, end: number) =>
    Math.max(0, Math.min(end, endOfDay, now) - Math.max(start, startOfDay));
  for (const event of sorted) {
    const time = Date.parse(event.event_time);
    if (event.event_type === "check_in") open.set(event.session_id, time);
    else if (event.event_type === "check_out") {
      const start = open.get(event.session_id);
      if (start !== undefined) elapsed += overlap(start, time);
      open.delete(event.session_id);
    }
  }
  for (const started of open.values()) elapsed += overlap(started, now);
  const last = (type: string) => today.filter(e => e.event_type === type).at(-1)?.event_time;
  const isCheckedIn = open.size > 0;
  const activeStart = isCheckedIn ? new Date(Math.max(...open.values())).toISOString() : undefined;
  return { events: today, isCheckedIn, checkIn: activeStart || last("check_in"), checkOut: last("check_out"), minutes: Math.floor(elapsed / 60_000) };
}

export function formatMinutes(minutes: number): string {
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export function formatClock(value?: string): string {
  return value ? new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", timeZone: TIME_ZONE }) : "—";
}