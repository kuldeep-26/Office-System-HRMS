const TIME_ZONE = "Asia/Kolkata";

export function kolkataDate(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TIME_ZONE }).format(date);
}

export function attendanceDaySummary(events: any[], date = kolkataDate()) {
  const today = events
    .filter((event) => kolkataDate(new Date(event.event_time)) === date)
    .sort((a, b) => new Date(a.event_time).getTime() - new Date(b.event_time).getTime());
  const open = new Map<string, number>();
  let minutes = 0;
  let latestCheckIn: string | undefined;
  let latestCheckOut: string | undefined;
  for (const event of today) {
    const timestamp = new Date(event.event_time).getTime();
    if (event.event_type === "check_in") {
      open.set(event.session_id, timestamp);
      latestCheckIn = event.event_time;
    } else if (event.event_type === "check_out") {
      const started = open.get(event.session_id);
      if (started !== undefined) {
        minutes += Math.max(0, Math.floor((timestamp - started) / 60_000));
        open.delete(event.session_id);
      }
      latestCheckOut = event.event_time;
    }
  }
  for (const started of open.values()) minutes += Math.max(0, Math.floor((Date.now() - started) / 60_000));
  return { events: today, isCheckedIn: open.size > 0, checkIn: latestCheckIn, checkOut: latestCheckOut, minutes };
}

export function formatMinutes(minutes: number): string {
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

export function formatClock(value?: string): string {
  return value ? new Date(value).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "—";
}
