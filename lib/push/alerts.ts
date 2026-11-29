import { classifyPressure, SCORE_THRESHOLDS, WEATHER_FRONT, type PressurePattern } from "@/lib/scoring/model";
import type { DayForecast, WeatherHour, WeekdayIndex } from "@/lib/types";
import { addDaysISO, formatTime, formatWeekday, isoFromParts, pad, parseISODate, partsInZone, weekdayIndex, zonedTimeToUtc } from "@/lib/time";
import { ALERT_RANK, EXCELLENT_LEGAL_SCORE, FRONT_LOOKAHEAD_DAYS, type AlertLevel, type DayAlert, type FrontAlert, type SentAlerts } from "@/lib/push/types";
import type { Location } from "@/lib/types";

const PRESSURE_RANK: Record<PressurePattern, number> = {
  rising: 1,
  falling: 2,
  "post-front": 3,
};

const PRESSURE_PHRASE: Record<PressurePattern, string> = {
  "post-front": "the barometer is rising after a fall",
  falling: "the barometer is falling",
  rising: "the barometer is rising",
};

export function dayAlertLevel(day: DayForecast): AlertLevel | null {
  if (day.forcedPoor || day.rating !== "good") return null;
  if (day.legalScore >= EXCELLENT_LEGAL_SCORE) return "excellent";
  if (day.legalScore >= SCORE_THRESHOLDS.good) return "good";
  return null;
}

export function selectDayAlerts(input: {
  days: DayForecast[];
  timeZone: string;
  huntingDays: WeekdayIndex[];
  includeGoodDays: boolean;
  previously: SentAlerts["days"];
  now: Date;
}): DayAlert[] {
  const today = isoDate(input.now, input.timeZone);
  const alerts: DayAlert[] = [];
  for (const day of input.days) {
    if (day.date < today) continue;
    if (Date.parse(day.legalEnd) <= input.now.getTime()) continue;
    if (!input.huntingDays.includes(weekdayIndex(day.date, input.timeZone) as WeekdayIndex)) continue;
    const level = dayAlertLevel(day);
    if (!level) continue;
    if (level === "good" && !input.includeGoodDays) continue;
    const previous = input.previously[day.date];
    if (previous && ALERT_RANK[level] <= ALERT_RANK[previous]) continue;
    const label = level === "excellent" ? "Excellent" : "Good";
    const sit = sitSentence(day, input.timeZone);
    alerts.push({
      kind: "day",
      date: day.date,
      level,
      title: `${label} · ${day.weekdayLong}, ${day.monthDay}`,
      body: [sentence(day.reason), sit].filter(Boolean).join(" "),
      url: `/day/${day.date}`,
      tag: `day-${day.date}`,
    });
  }
  return alerts;
}

export function selectFrontAlerts(input: {
  days: DayForecast[];
  hours: WeatherHour[];
  timeZone: string;
  huntingDays: WeekdayIndex[];
  previously: SentAlerts["fronts"];
  now: Date;
}): FrontAlert[] {
  const byStamp = new Map<string, WeatherHour>();
  for (const hour of input.hours) byStamp.set(hour.time.slice(0, 16), hour);
  const alerts: FrontAlert[] = [];

  for (const day of input.days.slice(0, FRONT_LOOKAHEAD_DAYS)) {
    const reading = readFront(day.date, byStamp, input.timeZone);
    if (!reading) continue;
    const nextDate = addDaysISO(day.date, 1, input.timeZone);
    const legalStillOpen = Date.parse(day.legalEnd) > input.now.getTime();
    const onHunt = legalStillOpen && input.huntingDays.includes(weekdayIndex(day.date, input.timeZone) as WeekdayIndex);
    const beforeHunt = input.huntingDays.includes(weekdayIndex(nextDate, input.timeZone) as WeekdayIndex);
    if (!onHunt && !beforeHunt) continue;
    const previous = input.previously[day.date] ?? 0;
    if (reading.rank <= previous) continue;

    const nextName =
      input.days.find((item) => item.date === nextDate)?.weekdayLong ??
      formatWeekday(zonedTimeToUtc({ ...parseISODate(nextDate), hour: 12, minute: 0 }, input.timeZone), input.timeZone, "long");
    const when = onHunt ? `${day.weekdayLong} is a hunting day.` : `That is the day before ${nextName}, a hunting day.`;
    const drop = Math.round(reading.dropF);
    const pressure = reading.pressure ? `, and ${PRESSURE_PHRASE[reading.pressure]}` : "";
    const lead =
      reading.rank === 2
        ? `Cold front: about ${drop}° colder than yesterday${pressure}.`
        : `About ${drop}° colder than yesterday, and ${reading.pressure ? PRESSURE_PHRASE[reading.pressure] : "the barometer is moving"}.`;
    const title = reading.rank === 2 ? `Cold front · ${day.weekdayLong}, ${day.monthDay}` : `Sharp cool-down · ${day.weekdayLong}, ${day.monthDay}`;
    alerts.push({
      kind: "front",
      date: day.date,
      rank: reading.rank,
      title,
      body: [lead, when, sitSentence(day, input.timeZone)].filter(Boolean).join(" "),
      url: `/day/${day.date}`,
      tag: `front-${day.date}`,
    });
  }
  return alerts;
}

export function locationChanged(previous: Location, next: Location): boolean {
  return (
    previous.timezone !== next.timezone ||
    Math.abs(previous.latitude - next.latitude) > 0.25 ||
    Math.abs(previous.longitude - next.longitude) > 0.25
  );
}

export function pruneSent<T>(sent: Record<string, T>, today: string, timeZone: string): Record<string, T> {
  const cutoff = addDaysISO(today, -14, timeZone);
  const next: Record<string, T> = {};
  for (const [date, value] of Object.entries(sent)) {
    if (/^\d{4}-\d{2}-\d{2}$/.test(date) && date >= cutoff) next[date] = value;
  }
  return next;
}

export function emptySent(): SentAlerts {
  return { days: {}, fronts: {} };
}

function readFront(
  date: string,
  hours: Map<string, WeatherHour>,
  timeZone: string,
): { dropF: number; pressure: PressurePattern | null; rank: 1 | 2 } | null {
  let maxDrop: number | null = null;
  let pressure: PressurePattern | null = null;
  for (const [stamp, hour] of hours) {
    if (!stamp.startsWith(date)) continue;
    const yesterday = hours.get(shiftStamp(stamp, -24, timeZone));
    const threeHours = hours.get(shiftStamp(stamp, -3, timeZone));
    if (yesterday) {
      const drop = yesterday.tempF - hour.tempF;
      if (maxDrop == null || drop > maxDrop) maxDrop = drop;
    }
    const delta3 = threeHours ? hour.pressureHpa - threeHours.pressureHpa : null;
    const delta24 = yesterday ? hour.pressureHpa - yesterday.pressureHpa : null;
    const kind = classifyPressure(delta3, delta24);
    if (kind && (pressure == null || PRESSURE_RANK[kind] > PRESSURE_RANK[pressure])) pressure = kind;
  }
  if (maxDrop == null) return null;
  if (maxDrop >= WEATHER_FRONT.coldFrontDropF) return { dropF: maxDrop, pressure, rank: 2 };
  if (maxDrop >= WEATHER_FRONT.notableDropF && pressure) return { dropF: maxDrop, pressure, rank: 1 };
  return null;
}

function shiftStamp(stamp: string, hoursDelta: number, timeZone: string): string {
  const [date, hm] = stamp.split("T");
  const [hour, minute] = (hm ?? "00:00").split(":").map(Number);
  const utc = zonedTimeToUtc({ ...parseISODate(date), hour, minute: minute || 0 }, timeZone);
  const shifted = new Date(utc.getTime() + hoursDelta * 3_600_000);
  const parts = partsInZone(shifted, timeZone);
  return `${isoFromParts(parts.year, parts.month, parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

function sitSentence(day: DayForecast, timeZone: string): string {
  if (!day.bestLegalWindow) return "";
  const start = formatTime(new Date(day.bestLegalWindow.start), timeZone);
  const end = formatTime(new Date(day.bestLegalWindow.end), timeZone);
  return `Best legal sit ${start} to ${end}.`;
}

function sentence(text: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

function isoDate(now: Date, timeZone: string): string {
  const parts = partsInZone(now, timeZone);
  return isoFromParts(parts.year, parts.month, parts.day);
}
