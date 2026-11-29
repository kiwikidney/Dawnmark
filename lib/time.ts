/** Wall-clock helpers. All hunting times are shown in the stand's time zone, not the phone's. */

export type WallTime = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second?: number;
};

export function pad(n: number): string {
  return String(n).padStart(2, "0");
}

export function parseISODate(iso: string): { year: number; month: number; day: number } {
  const [year, month, day] = iso.split("-").map(Number);
  return { year, month, day };
}

export function isoFromParts(year: number, month: number, day: number): string {
  return `${year}-${pad(month)}-${pad(day)}`;
}

/** Offset of `timeZone` at `date`: local = UTC + offset. Chicago in winter is -360 minutes. */
export function zoneOffsetMs(timeZone: string, date: Date): number {
  const parts = partsInZone(date, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second ?? 0,
  );
  return asUtc - date.getTime();
}

export function utcOffsetMinutes(timeZone: string, date: Date): number {
  return Math.round(zoneOffsetMs(timeZone, date) / 60000);
}

export function partsInZone(date: Date, timeZone: string): WallTime {
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  });
  const map: Record<string, string> = {};
  for (const part of dtf.formatToParts(date)) {
    if (part.type !== "literal") map[part.type] = part.value;
  }
  let hour = Number(map.hour);
  if (hour === 24) hour = 0;
  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    hour,
    minute: Number(map.minute),
    second: Number(map.second),
  };
}

/** Convert a wall-clock time in `timeZone` to a UTC instant. Two passes handle DST. */
export function zonedTimeToUtc(wall: WallTime, timeZone: string): Date {
  const utcGuess = Date.UTC(
    wall.year,
    wall.month - 1,
    wall.day,
    wall.hour,
    wall.minute,
    wall.second ?? 0,
  );
  const first = utcGuess - zoneOffsetMs(timeZone, new Date(utcGuess));
  const second = utcGuess - zoneOffsetMs(timeZone, new Date(first));
  return new Date(second);
}

export function isoDateInZone(date: Date, timeZone: string): string {
  const parts = partsInZone(date, timeZone);
  return isoFromParts(parts.year, parts.month, parts.day);
}

export function addDaysISO(iso: string, days: number, timeZone: string): string {
  const noon = zonedTimeToUtc({ ...parseISODate(iso), hour: 12, minute: 0 }, timeZone);
  return isoDateInZone(new Date(noon.getTime() + days * 86_400_000), timeZone);
}

export function startOfLocalDay(iso: string, timeZone: string): Date {
  return zonedTimeToUtc({ ...parseISODate(iso), hour: 0, minute: 0 }, timeZone);
}

export function localNoon(iso: string, timeZone: string): Date {
  return zonedTimeToUtc({ ...parseISODate(iso), hour: 12, minute: 0 }, timeZone);
}

export function formatTime(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
    minute: "2-digit",
  }).format(date);
}

export function formatHourTick(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    hour: "numeric",
  }).format(date);
}

const SHORT_WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/** 0 = Sunday … 6 = Saturday, for a calendar date in `timeZone`. */
export function weekdayIndex(iso: string, timeZone: string): number {
  const noon = zonedTimeToUtc({ ...parseISODate(iso), hour: 12, minute: 0 }, timeZone);
  const label = formatWeekday(noon, timeZone, "short");
  const index = SHORT_WEEKDAYS.indexOf(label as (typeof SHORT_WEEKDAYS)[number]);
  return index >= 0 ? index : 0;
}

export function formatWeekday(date: Date, timeZone: string, width: "short" | "long" = "short"): string {
  return new Intl.DateTimeFormat("en-US", { timeZone, weekday: width }).format(date);
}

export function formatMonthDay(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    month: "short",
    day: "numeric",
  }).format(date);
}

export function formatLongDate(date: Date, timeZone: string): string {
  return new Intl.DateTimeFormat("en-US", {
    timeZone,
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(date);
}

export function sameLocalDay(a: Date, b: Date, timeZone: string): boolean {
  return isoDateInZone(a, timeZone) === isoDateInZone(b, timeZone);
}
