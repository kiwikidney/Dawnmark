/**
 * Dawnmark movement model
 * -----------------------
 * One place to tune how a day gets its color. Nothing in the UI invents a score.
 *
 * Two different questions get two different numbers:
 *
 * 1. Activity — when deer are likely on their feet, including the middle of the night.
 *    This finds the day's strongest movement window. Solunar timing leads, because that
 *    is the signal that used to paint whole days green in the old Bushnell app.
 *
 * 2. Hunt score — how good a sit is, and only inside legal shooting light.
 *    Weather and rut weigh more here than the moon does. A pretty moon at 1 AM
 *    does not raise this number.
 *
 * The day color:
 *    - If the strongest activity window falls outside legal shooting hours, the day is
 *      POOR. Night movement never turns a day green. The card says when that peak is.
 *    - Otherwise the color comes from the hunt score of the best legal window,
 *      blended with the rest of legal light so one lucky half-hour cannot carry a bad day.
 *
 * Weights below are the knobs. They do not need to sum to 1.00, but these do.
 * Thresholds are on the 0–100 hunt score.
 */

import { moonDay, sunAltitudeDeg, sunClock, type MoonEvent } from "@/lib/astro";
import type {
  DayForecast,
  Explanation,
  HourPoint,
  Rating,
  RutPhase,
  RutSettings,
  SolunarKind,
  SolunarPeriod,
  TimedWindow,
  WeatherHour,
} from "@/lib/types";
import {
  addDaysISO,
  formatMonthDay,
  formatTime,
  formatWeekday,
  isoDateInZone,
  parseISODate,
  partsInZone,
  startOfLocalDay,
  zonedTimeToUtc,
} from "@/lib/time";
import { angularDistance, averageWind, compassLabel, windSpread } from "@/lib/wind";

export const ACTIVITY_WEIGHTS = {
  /** Moon overhead / underfoot / rise / set. Moderate on purpose — it places the peak, it does not grade the hunt. */
  solunar: 0.62,
  /** Dawn and dusk still matter when no solunar period is nearby. */
  timeOfDay: 0.23,
  /** Enough weather influence to knock down a period in a gale, not enough to hide a night peak. */
  weather: 0.15,
} as const;

export const HUNT_WEIGHTS = {
  weather: 0.42,
  rut: 0.28,
  solunar: 0.2,
  moonPhase: 0.1,
} as const;

export const SCORE_THRESHOLDS = {
  good: 68,
  fair: 46,
} as const;

/**
 * Same cutoffs `scoreWeather` uses for a cold-front push and a moving barometer.
 * Alert selection imports these so a push cannot invent a second definition.
 */
export const WEATHER_FRONT = {
  /** °F colder than the same hour yesterday. The model calls this a cold-front push. */
  coldFrontDropF: 14,
  /** °F colder than yesterday. A push needs this plus a real pressure change. */
  notableDropF: 8,
  /** hPa the barometer fell over 24 hours in the post-front pattern. */
  postFrontFallHpa: 3,
  /** hPa rise over 3 hours that completes the post-front pattern. */
  postFrontRiseHpa: 0.6,
  /** hPa rise over 3 hours that counts on its own. */
  rising3hHpa: 1,
  /** hPa fall over 3 hours. Deer often move ahead of that front. */
  falling3hHpa: 1,
} as const;

export type PressurePattern = "post-front" | "rising" | "falling";

/** The pressure branches inside `scoreWeather`, in the same order. */
export function classifyPressure(delta3h: number | null, delta24h: number | null): PressurePattern | null {
  if (delta3h == null || delta24h == null) return null;
  if (delta24h <= -WEATHER_FRONT.postFrontFallHpa && delta3h >= WEATHER_FRONT.postFrontRiseHpa) return "post-front";
  if (delta3h >= WEATHER_FRONT.rising3hHpa) return "rising";
  if (delta3h <= -WEATHER_FRONT.falling3hHpa) return "falling";
  return null;
}

export const SOLUNAR = {
  /** Major period is the classical ~2 hours around moon overhead and moon underfoot. */
  majorHalfMinutes: 60,
  /** Minor period is ~1 hour around moonrise and moonset. */
  minorHalfMinutes: 30,
  majorPeak: 100,
  minorPeak: 66,
  /** Deer still move a little outside named periods. */
  baseline: 16,
  /**
   * A period whose center is this close to sunrise or sunset gets a bump.
   * That is the old "period overlaps the change of light" rule.
   */
  sunOverlapMinutes: 90,
  sunOverlapBoost: 1.12,
} as const;

/** Best-window length. Two hours matches a major period and a realistic sit. */
export const WINDOW_MINUTES = 120;

/** How finely we slide that window across the day. */
export const SAMPLE_MINUTES = 10;

/**
 * A peak whose center is this close to the legal window still counts as huntable.
 * Keeps a major period sitting on sunrise from being called "after dark" by a minute.
 */
export const LEGAL_PEAK_GRACE_MINUTES = 15;

/**
 * Rough monthly mean temperature (°F) for Stephenville.
 * Used only as "cooler or warmer than a normal day this month."
 * Not a climate product — swap these if you want a tighter normal.
 * Latitude adjustment below shifts them when the pin moves north or south.
 */
export const STEPHENVILLE_MONTHLY_MEAN_F = [44, 48, 56, 64, 72, 79, 83, 82, 75, 65, 54, 46];

export function decideRating(legalScore: number, peakInLegalLight: boolean): Rating {
  if (!peakInLegalLight) return "poor";
  if (legalScore >= SCORE_THRESHOLDS.good) return "good";
  if (legalScore >= SCORE_THRESHOLDS.fair) return "fair";
  return "poor";
}

export function rutPhaseOn(iso: string, rut: RutSettings): RutPhase {
  if (iso < rut.preStart || iso > rut.postEnd) return "off";
  if (iso < rut.peakStart) return "pre";
  if (iso <= rut.peakEnd) return "peak";
  return "post";
}

export function moonPhaseScore(phase: number): number {
  const distNew = Math.min(phase, 1 - phase);
  const distFull = Math.abs(phase - 0.5);
  const dist = Math.min(distNew, distFull);
  return 100 - (dist / 0.25) * 55;
}

type WeatherSample = {
  tempF: number;
  windMph: number;
  gustMph: number;
  windFromDeg: number;
  pressureHpa: number;
  cloudPct: number;
  precipIn: number;
  normalF: number;
  temp24hAgo: number | null;
  pressureDelta3h: number | null;
  pressureDelta24h: number | null;
};

type WeatherPart = { id: string; delta: number; detail: string };

/**
 * Weather score for a single moment, 0–100.
 * Deer in this country move better on a cooling trend, a barometer that is
 * changing after a front, and a breeze. They sulk in a gale, a downpour,
 * or a warm spell.
 */
export function scoreWeather(sample: WeatherSample): { score: number; parts: WeatherPart[] } {
  const parts: WeatherPart[] = [];
  let score = 50;

  const anomaly = sample.tempF - sample.normalF;
  if (anomaly <= -12) {
    parts.push({
      id: "temp",
      delta: 16,
      detail: `${Math.round(sample.tempF)}° is about ${Math.round(-anomaly)}° under the normal for this hour.`,
    });
  } else if (anomaly <= -6) {
    parts.push({
      id: "temp",
      delta: 10,
      detail: `${Math.round(sample.tempF)}° is cooler than a normal day this month.`,
    });
  } else if (anomaly >= 14) {
    parts.push({
      id: "temp",
      delta: -18,
      detail: `${Math.round(sample.tempF)}° is well above normal. Deer often wait this out.`,
    });
  } else if (anomaly >= 7) {
    parts.push({
      id: "temp",
      delta: -10,
      detail: `${Math.round(sample.tempF)}° is warmer than normal for this hour.`,
    });
  }

  if (sample.tempF < 22) {
    parts.push({
      id: "hard-cold",
      delta: -12,
      detail: `${Math.round(sample.tempF)}° is cold enough that deer often stay bedded until it eases.`,
    });
  } else if (sample.tempF < 28) {
    parts.push({
      id: "hard-cold",
      delta: -4,
      detail: `${Math.round(sample.tempF)}° is a hard chill. Movement tends to be short.`,
    });
  }

  if (sample.temp24hAgo != null) {
    const drop = sample.temp24hAgo - sample.tempF;
    if (drop >= WEATHER_FRONT.coldFrontDropF) {
      parts.push({
        id: "front",
        delta: 18,
        detail: `Temperature is down ${Math.round(drop)}° from yesterday. That is a cold-front push.`,
      });
    } else if (drop >= WEATHER_FRONT.notableDropF) {
      parts.push({
        id: "front",
        delta: 12,
        detail: `Temperature is down ${Math.round(drop)}° from the same hour yesterday.`,
      });
    } else if (drop <= -10) {
      parts.push({
        id: "front",
        delta: -8,
        detail: `It is ${Math.round(-drop)}° warmer than yesterday. A warming trend usually slows daylight movement.`,
      });
    }
  }

  const wind = sample.windMph;
  if (wind <= 3) {
    parts.push({
      id: "wind",
      delta: 4,
      detail: `Wind is only ${Math.round(wind)} mph. Deer will move, but scent can pool in the timber.`,
    });
  } else if (wind <= 12) {
    parts.push({
      id: "wind",
      delta: 16,
      detail: `Wind ${Math.round(wind)} mph from the ${compassLabel(sample.windFromDeg)} is in the easy range: deer travel and scent stays directional.`,
    });
  } else if (wind <= 15) {
    parts.push({
      id: "wind",
      delta: 4,
      detail: `Wind ${Math.round(wind)} mph is getting noticeable but still huntable on the right stand.`,
    });
  } else if (wind <= 20) {
    parts.push({
      id: "wind",
      delta: -14,
      detail: `Wind ${Math.round(wind)} mph is above the 15 mph line where daylight movement usually thins out.`,
    });
  } else {
    parts.push({
      id: "wind",
      delta: -28,
      detail: `Wind ${Math.round(wind)} mph is high enough to keep most deer in cover.`,
    });
  }

  const gustGap = sample.gustMph - sample.windMph;
  if (sample.gustMph >= 28) {
    parts.push({
      id: "gust",
      delta: -12,
      detail: `Gusts to ${Math.round(sample.gustMph)} mph will bump deer even if the average looks moderate.`,
    });
  } else if (gustGap >= 12) {
    parts.push({
      id: "gust",
      delta: -8,
      detail: `Gusts are ${Math.round(gustGap)} mph over the sustained wind.`,
    });
  }

  if (sample.pressureDelta24h != null && sample.pressureDelta3h != null) {
    const pressure = classifyPressure(sample.pressureDelta3h, sample.pressureDelta24h);
    if (pressure === "post-front") {
      parts.push({
        id: "pressure",
        delta: 16,
        detail: `The barometer fell ${Math.abs(sample.pressureDelta24h).toFixed(1)} hPa over the last day and is rising now. That is the post-front pattern.`,
      });
    } else if (pressure === "rising") {
      parts.push({
        id: "pressure",
        delta: 10,
        detail: `Pressure is rising (${sample.pressureDelta3h.toFixed(1)} hPa over 3 hours).`,
      });
    } else if (pressure === "falling") {
      parts.push({
        id: "pressure",
        delta: 8,
        detail: `Pressure is falling (${sample.pressureDelta3h.toFixed(1)} hPa over 3 hours). Deer often move ahead of a front.`,
      });
    }
  }

  if (sample.precipIn >= 0.08) {
    parts.push({
      id: "rain",
      delta: -26,
      detail: `About ${sample.precipIn.toFixed(2)} in of rain this hour. Heavy rain shuts movement down.`,
    });
  } else if (sample.precipIn >= 0.02) {
    parts.push({
      id: "rain",
      delta: -12,
      detail: `Light rain (${sample.precipIn.toFixed(2)} in). Some deer stay on their feet, most shorten the trip.`,
    });
  } else if (sample.cloudPct >= 30 && sample.cloudPct <= 85) {
    parts.push({
      id: "cloud",
      delta: 4,
      detail: "Broken cloud cover. Soft light, and deer are usually willing to leave cover.",
    });
  }

  for (const part of parts) score += part.delta;
  return { score: clamp(score, 0, 100), parts };
}

export function buildForecast(input: {
  now?: Date;
  timeZone: string;
  latitude: number;
  longitude: number;
  minutesBeforeSunrise: number;
  minutesAfterSunset: number;
  rut: RutSettings;
  hours: WeatherHour[];
  dayCount?: number;
}): DayForecast[] {
  const now = input.now ?? new Date();
  const timeZone = input.timeZone;
  const dayCount = input.dayCount ?? 7;
  const today = isoDateInZone(now, timeZone);
  const index = indexHours(input.hours, timeZone);
  const days: DayForecast[] = [];

  for (let offset = 0; offset < dayCount; offset++) {
    const date = addDaysISO(today, offset, timeZone);
    days.push(
      scoreDay({
        date,
        timeZone,
        latitude: input.latitude,
        longitude: input.longitude,
        minutesBeforeSunrise: input.minutesBeforeSunrise,
        minutesAfterSunset: input.minutesAfterSunset,
        rut: input.rut,
        index,
      }),
    );
  }

  return days;
}

type HourIndex = Map<number, WeatherHour>;

function scoreDay(input: {
  date: string;
  timeZone: string;
  latitude: number;
  longitude: number;
  minutesBeforeSunrise: number;
  minutesAfterSunset: number;
  rut: RutSettings;
  index: HourIndex;
}): DayForecast {
  const { date, timeZone, latitude, longitude } = input;
  const sun = sunClock(date, timeZone, latitude, longitude);
  const moon = moonDay(date, timeZone, latitude, longitude);
  const legalStart = new Date(sun.sunrise.getTime() - input.minutesBeforeSunrise * 60_000);
  const legalEnd = new Date(sun.sunset.getTime() + input.minutesAfterSunset * 60_000);
  const phase = rutPhaseOn(date, input.rut);
  const phaseScore = moonPhaseScore(moon.phase);

  const origin = startOfLocalDay(date, timeZone);
  const samples: Sample[] = [];
  const from = origin.getTime() - 70 * 60_000;
  const to = origin.getTime() + (24 * 60 + 70) * 60_000;
  for (let time = from; time <= to; time += SAMPLE_MINUTES * 60_000) {
    samples.push(
      scoreInstant(new Date(time), {
        latitude,
        longitude,
        timeZone,
        sun,
        events: moon.events,
        illumination: moon.illumination,
        phase,
        phaseScore,
        index: input.index,
        legalStart,
        legalEnd,
      }),
    );
  }

  const dayStart = origin.getTime();
  const dayEnd = dayStart + 24 * 60 * 60_000;
  const windows = slideWindows(samples, dayStart, dayEnd, legalStart, legalEnd);

  const peak = windows.reduce((best, window) => (window.activity > best.activity ? window : best), windows[0]);
  // The sit we recommend has to be centered inside shooting hours.
  // Grace on `inLegalLight` is only for the red-day test, so a period
  // sitting on sunrise still counts as a legal peak.
  const legalWindows = windows.filter(
    (window) => window.center >= legalStart && window.center <= legalEnd && window.legalHunt > 0,
  );
  const bestLegal = legalWindows.reduce<WindowScore | null>(
    (best, window) => (!best || window.legalHunt > best.legalHunt ? window : best),
    null,
  );

  const legalSamples = samples.filter(
    (sample) =>
      sample.time.getTime() >= dayStart &&
      sample.time.getTime() < dayEnd &&
      sample.inLegal,
  );
  const legalMean = legalSamples.length
    ? average(legalSamples.map((sample) => sample.hunt))
    : 0;
  const legalScore = bestLegal ? 0.65 * bestLegal.legalHunt + 0.35 * legalMean : 0;
  const peakInLegal = Boolean(peak?.inLegalLight);
  const rating = decideRating(legalScore, peakInLegal);
  const forcedPoor = !peakInLegal;

  const peakWindow = toTimed(peak);
  const bestTimed = bestLegal ? clipToLegal(bestLegal, legalStart, legalEnd) : null;
  const darkSentence = forcedPoor ? darknessSentence(peak, sun.sunrise, sun.sunset, timeZone) : "";

  const focus = bestLegal ?? peak;
  const reason = forcedPoor ? darkSentence : reasonLine(focus, legalScore);

  const windSamples = (bestLegal ?? peak).samples.filter((sample) => sample.weather && sample.inLegal);
  const windAvg = averageWind(
    windSamples.map((sample) => ({
      deg: sample.weather!.windFromDeg,
      mph: sample.weather!.windMph,
    })),
  );
  const gust = windSamples.length
    ? average(windSamples.map((sample) => sample.weather!.gustMph))
    : 0;
  const shifting = windSpread(windSamples.map((sample) => sample.weather!.windFromDeg)) >= 50;

  const legalWeather = legalSamples.map((sample) => sample.weather).filter((item): item is WeatherSample => Boolean(item));
  const temps = legalWeather.map((item) => item.tempF);
  const explanations = buildExplanations({
    forcedPoor,
    darkSentence,
    peak,
    bestLegal,
    sun,
    timeZone,
    moonName: moon.name,
    illumination: moon.illumination,
    phase,
    legalScore,
    rating,
    shifting,
    legalWindMax: maxWind(legalSamples),
    legalWindowLabel: bestTimed
      ? `${formatTime(new Date(bestTimed.start), timeZone)} to ${formatTime(new Date(bestTimed.end), timeZone)}`
      : "",
  });

  const hours = buildHours({
    date,
    timeZone,
    samples,
    legalStart,
    legalEnd,
    peak,
    bestLegal,
  });

  const periods: SolunarPeriod[] = moon.events.map((event) => {
    const half = (event.kind === "major" ? SOLUNAR.majorHalfMinutes : SOLUNAR.minorHalfMinutes) * 60_000;
    return {
      kind: event.kind,
      label: event.label,
      center: event.center.toISOString(),
      start: new Date(event.center.getTime() - half).toISOString(),
      end: new Date(event.center.getTime() + half).toISOString(),
    };
  });

  const noon = new Date(sun.solarNoon);
  return {
    date,
    weekday: formatWeekday(noon, timeZone, "short"),
    weekdayLong: formatWeekday(noon, timeZone, "long"),
    monthDay: formatMonthDay(noon, timeZone),
    rating,
    forcedPoor,
    reason,
    legalScore: Math.round(legalScore),
    sunrise: sun.sunrise.toISOString(),
    sunset: sun.sunset.toISOString(),
    legalStart: legalStart.toISOString(),
    legalEnd: legalEnd.toISOString(),
    bestLegalWindow: bestTimed,
    peakWindow,
    moonPhase: moon.phase,
    moonIllumination: moon.illumination,
    moonName: moon.name,
    rutPhase: phase,
    periods,
    hours,
    explanations,
    wind: {
      deg: windAvg.deg,
      mph: windAvg.mph,
      gustMph: gust,
      shifting,
    },
    tempMinF: temps.length ? Math.min(...temps) : null,
    tempMaxF: temps.length ? Math.max(...temps) : null,
    precipIn: legalWeather.reduce((sum, item) => sum + item.precipIn, 0),
  };
}

type Sample = {
  time: Date;
  activity: number;
  hunt: number;
  inLegal: boolean;
  solunar: SolunarKind;
  weather: WeatherSample | null;
  weatherScore: number;
  weatherParts: WeatherPart[];
};

type WindowScore = {
  start: Date;
  end: Date;
  center: Date;
  activity: number;
  hunt: number;
  inLegalLight: boolean;
  /** Hunt score using only samples inside legal light, so after-dark minutes cannot raise it. */
  legalHunt: number;
  samples: Sample[];
};

function scoreInstant(
  time: Date,
  ctx: {
    latitude: number;
    longitude: number;
    timeZone: string;
    sun: { sunrise: Date; sunset: Date };
    events: MoonEvent[];
    illumination: number;
    phase: RutPhase;
    phaseScore: number;
    index: HourIndex;
    legalStart: Date;
    legalEnd: Date;
  },
): Sample {
  const sunAlt = sunAltitudeDeg(time, ctx.latitude, ctx.longitude);
  const solunar = solunarAt(time, ctx.events, ctx.sun.sunrise, ctx.sun.sunset, ctx.illumination, sunAlt);
  const tod = crepuscular(time, ctx.sun.sunrise, ctx.sun.sunset);
  const weather = weatherAt(time, ctx.timeZone, ctx.latitude, ctx.index);
  const scored = weather ? scoreWeather(weather) : { score: 50, parts: [] as WeatherPart[] };
  const activity =
    ACTIVITY_WEIGHTS.solunar * solunar.value +
    ACTIVITY_WEIGHTS.timeOfDay * tod +
    ACTIVITY_WEIGHTS.weather * scored.score;
  const rut = rutComponent(ctx.phase, tod);
  const hunt =
    HUNT_WEIGHTS.weather * scored.score +
    HUNT_WEIGHTS.rut * rut +
    HUNT_WEIGHTS.solunar * clamp(solunar.value, 0, 100) +
    HUNT_WEIGHTS.moonPhase * ctx.phaseScore;

  return {
    time,
    activity,
    hunt: clamp(hunt, 0, 100),
    inLegal: time >= ctx.legalStart && time <= ctx.legalEnd,
    solunar: solunar.kind,
    weather,
    weatherScore: scored.score,
    weatherParts: scored.parts,
  };
}

function solunarAt(
  time: Date,
  events: MoonEvent[],
  sunrise: Date,
  sunset: Date,
  illumination: number,
  sunAlt: number,
): { value: number; kind: SolunarKind } {
  let best: number = SOLUNAR.baseline;
  let kind: SolunarKind = "none";
  for (const event of events) {
    const half = event.kind === "major" ? SOLUNAR.majorHalfMinutes : SOLUNAR.minorHalfMinutes;
    const distMin = Math.abs(time.getTime() - event.center.getTime()) / 60_000;
    if (distMin > half) continue;
    const bell = Math.cos((distMin / half) * (Math.PI / 2));
    const nearSun =
      Math.abs(event.center.getTime() - sunrise.getTime()) <= SOLUNAR.sunOverlapMinutes * 60_000 ||
      Math.abs(event.center.getTime() - sunset.getTime()) <= SOLUNAR.sunOverlapMinutes * 60_000;
    const peak =
      (event.kind === "major" ? SOLUNAR.majorPeak : SOLUNAR.minorPeak) *
      (nearSun ? SOLUNAR.sunOverlapBoost : 1);
    const height = peak * bell;
    if (height > best) {
      best = height;
      kind = event.kind;
    }
  }
  // Bright moons shift movement into the night. Dark moons give it back to the day.
  // Applied before any cap so a midnight major can outrank a noon major.
  const night = clamp(-sunAlt / 12, 0, 1);
  const day = clamp(sunAlt / 20, 0, 1);
  const delta =
    illumination * (0.42 * night - 0.18 * day) + (1 - illumination) * (0.22 * day - 0.12 * night);
  return { value: best * (1 + delta), kind };
}

function crepuscular(time: Date, sunrise: Date, sunset: Date): number {
  const dawnMin = (time.getTime() - sunrise.getTime()) / 60_000;
  const duskMin = (time.getTime() - sunset.getTime()) / 60_000;
  const sigma = 80;
  const dawn = Math.exp(-(dawnMin ** 2) / (2 * sigma * sigma));
  const dusk = Math.exp(-(duskMin ** 2) / (2 * sigma * sigma));
  return 30 + Math.max(dawn, dusk) * 62;
}

function rutComponent(phase: RutPhase, tod: number): number {
  // Peak rut lifts the middle of the day. Outside the rut, dawn and dusk do almost all the work.
  const base = { off: 36, pre: 60, peak: 84, post: 64 }[phase];
  const todWeight = { off: 0.72, pre: 0.5, peak: 0.32, post: 0.48 }[phase];
  return base * (1 - todWeight) + tod * todWeight;
}

function slideWindows(samples: Sample[], dayStart: number, dayEnd: number, legalStart: Date, legalEnd: Date): WindowScore[] {
  const windows: WindowScore[] = [];
  const half = (WINDOW_MINUTES / 2) * 60_000;
  const grace = LEGAL_PEAK_GRACE_MINUTES * 60_000;
  for (let center = dayStart; center < dayEnd; center += SAMPLE_MINUTES * 60_000) {
    const start = center - half;
    const end = center + half;
    const slice = samples.filter((sample) => sample.time.getTime() >= start && sample.time.getTime() < end);
    if (slice.length === 0) continue;
    const legalSlice = slice.filter((sample) => sample.inLegal);
    const centerDate = new Date(center);
    const overlapMs = legalSlice.length * SAMPLE_MINUTES * 60_000;
    const centerInCore = centerDate >= legalStart && centerDate <= legalEnd;
    const centerInGrace = centerDate >= new Date(legalStart.getTime() - grace) && centerDate <= new Date(legalEnd.getTime() + grace);
    const inLegalLight = centerInCore || (centerInGrace && overlapMs >= 30 * 60_000);
    windows.push({
      start: new Date(start),
      end: new Date(end),
      center: centerDate,
      activity: average(slice.map((sample) => sample.activity)),
      hunt: average(slice.map((sample) => sample.hunt)),
      legalHunt: legalSlice.length ? average(legalSlice.map((sample) => sample.hunt)) : 0,
      inLegalLight,
      samples: slice,
    });
  }
  return windows;
}

function darknessSentence(peak: WindowScore, sunrise: Date, sunset: Date, timeZone: string): string {
  const span = `${formatTime(peak.start, timeZone)} to ${formatTime(peak.end, timeZone)}`;
  if (peak.center.getTime() >= sunset.getTime()) {
    return `Peak movement expected after dark (${span})`;
  }
  if (peak.center.getTime() <= sunrise.getTime()) {
    return `Peak movement expected before legal light (${span})`;
  }
  return `Peak movement expected outside legal shooting hours (${span})`;
}

function reasonLine(window: WindowScore, legalScore: number): string {
  const mid = window.samples[Math.floor(window.samples.length / 2)] ?? window.samples[0];
  if (!mid) return legalScore >= SCORE_THRESHOLDS.good ? "Solid legal-light movement" : "Quiet legal light";
  const wind = mid.weather?.windMph ?? 0;
  const precip = average(window.samples.map((sample) => sample.weather?.precipIn ?? 0));
  if (precip >= 0.08) return "Rain through the best legal window";
  if (wind >= 20) return `Wind ${Math.round(wind)} mph through legal light`;
  if (wind >= 16) return `Gusty ${Math.round(wind)} mph wind limits movement`;

  const bits: string[] = [];
  const front = mid.weatherParts.find((part) => part.id === "front" && part.delta > 0);
  const pressure = mid.weatherParts.find((part) => part.id === "pressure");
  const temp = mid.weatherParts.find((part) => part.id === "temp");
  if (front) bits.push("cold front");
  if (mid.solunar === "major") bits.push("major period in legal light");
  else if (mid.solunar === "minor") bits.push("minor period in the best window");
  if (pressure && pressure.delta >= 16) bits.push("barometer rising after a front");
  else if (pressure && pressure.detail.startsWith("Pressure is falling")) bits.push("falling barometer");
  else if (pressure && pressure.detail.startsWith("Pressure is rising")) bits.push("rising barometer");
  if (temp && temp.delta >= 10) bits.push("cooler than normal");
  if (temp && temp.delta <= -10) bits.push("warmer than normal");
  if (bits.length === 0 && wind <= 12) bits.push("light wind, no single strong driver");
  if (bits.length === 0) bits.push("mixed conditions in legal light");
  const sentence = bits.slice(0, 2).join(" and ");
  return sentence.charAt(0).toUpperCase() + sentence.slice(1);
}

function buildExplanations(input: {
  forcedPoor: boolean;
  darkSentence: string;
  peak: WindowScore;
  bestLegal: WindowScore | null;
  sun: { sunrise: Date; sunset: Date };
  timeZone: string;
  moonName: string;
  illumination: number;
  phase: RutPhase;
  legalScore: number;
  rating: Rating;
  shifting: boolean;
  legalWindMax: number;
  legalWindowLabel: string;
}): Explanation[] {
  const notes: Explanation[] = [];
  const tz = input.timeZone;

  if (input.forcedPoor) {
    notes.push({
      id: "dark",
      title: "Peak is outside legal light",
      detail: `${input.darkSentence}. The strongest movement today is not a time you can hunt, so the day stays poor no matter what the moon does after dark.`,
      impact: "negative",
    });
  } else {
    notes.push({
      id: "peak",
      title: "Peak falls in legal light",
      detail: `The strongest window is ${formatTime(input.peak.start, tz)} to ${formatTime(input.peak.end, tz)}, inside shooting hours.`,
      impact: "positive",
    });
  }

  if (input.bestLegal) {
    const mid = input.bestLegal.samples.find((sample) => sample.inLegal) ?? input.bestLegal.samples[Math.floor(input.bestLegal.samples.length / 2)];
    const solunar =
      mid?.solunar === "major"
        ? "A major solunar period sits in that window."
        : mid?.solunar === "minor"
          ? "A minor solunar period sits in that window."
          : "No named solunar period covers that window. The score is coming from weather, rut, and time of day.";
    notes.push({
      id: "legal-window",
      title: "Best legal sit",
      detail: `${input.legalWindowLabel}. ${solunar} Legal-light score ${Math.round(input.legalScore)}.`,
      impact: input.rating === "poor" ? "neutral" : "positive",
    });
    if (mid) {
      const ranked = [...mid.weatherParts].sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta));
      for (const part of ranked.slice(0, 3)) {
        notes.push({
          id: part.id,
          title: partTitle(part.id),
          detail: part.detail,
          impact: part.delta > 2 ? "positive" : part.delta < -2 ? "negative" : "neutral",
        });
      }
    }
    if (input.shifting) {
      notes.push({
        id: "shift",
        title: "Wind shift",
        detail: "Wind direction swings by 50° or more inside the best window. A stand that is right at the start may be wrong by the end.",
        impact: "negative",
      });
    }
    const windowWind = average(
      input.bestLegal.samples.filter((sample) => sample.inLegal && sample.weather).map((sample) => sample.weather!.windMph),
    );
    if (input.legalWindMax >= 22 && windowWind < 16) {
      notes.push({
        id: "wind-elsewhere",
        title: "Wind is not even",
        detail: `Other legal hours hit about ${Math.round(input.legalWindMax)} mph. Hunt the window above. The rest of the day is a different wind.`,
        impact: "negative",
      });
    }
  }

  notes.push({
    id: "rut",
    title: "Rut",
    detail: rutSentence(input.phase),
    impact: input.phase === "off" ? "neutral" : "positive",
  });

  notes.push({
    id: "moon",
    title: "Moon",
    detail: `${input.moonName}, ${Math.round(input.illumination * 100)}% lit. New and full moons raise the solunar peaks. A bright moon also pulls more of that movement into the night, which is why a full-moon major after dark cannot turn the day green.`,
    impact: "neutral",
  });

  return notes;
}

function rutSentence(phase: RutPhase): string {
  switch (phase) {
    case "pre":
      return "Pre-rut dates are on. Bucks are covering ground, still mostly at dawn and dusk.";
    case "peak":
      return "Peak rut is on. Daytime movement gets a real lift, including the middle of the day.";
    case "post":
      return "Post-rut is on. There is still a bump over the off season, but not the all-day travel of the peak.";
    default:
      return "Outside your rut dates. Expect the usual dawn and dusk pattern, with a quiet midday.";
  }
}

function partTitle(id: string): string {
  switch (id) {
    case "temp":
      return "Temperature";
    case "hard-cold":
      return "Hard cold";
    case "front":
      return "Temperature trend";
    case "wind":
      return "Wind";
    case "gust":
      return "Gusts";
    case "pressure":
      return "Barometer";
    case "rain":
      return "Rain";
    case "cloud":
      return "Cloud cover";
    default:
      return "Weather";
  }
}

function buildHours(input: {
  date: string;
  timeZone: string;
  samples: Sample[];
  legalStart: Date;
  legalEnd: Date;
  peak: WindowScore;
  bestLegal: WindowScore | null;
}): HourPoint[] {
  const points: HourPoint[] = [];
  for (let hour = 0; hour < 24; hour++) {
    const time = zonedTimeToUtc({ ...parseISODate(input.date), hour, minute: 0 }, input.timeZone);
    const sample = nearestSample(input.samples, time);
    const weather = sample?.weather ?? null;
    points.push({
      time: time.toISOString(),
      hour,
      activity: clamp(Math.round(sample?.activity ?? 0), 0, 100),
      inLegalLight: time >= input.legalStart && time <= input.legalEnd,
      inPeak: time >= input.peak.start && time < input.peak.end,
      inBestLegal: input.bestLegal ? time >= input.bestLegal.start && time < input.bestLegal.end : false,
      solunar: sample?.solunar ?? "none",
      tempF: weather?.tempF ?? null,
      windMph: weather?.windMph ?? null,
      gustMph: weather?.gustMph ?? null,
      windFromDeg: weather?.windFromDeg ?? null,
      pressureHpa: weather?.pressureHpa ?? null,
      cloudPct: weather?.cloudPct ?? null,
      precipIn: weather?.precipIn ?? null,
    });
  }
  return points;
}

function nearestSample(samples: Sample[], time: Date): Sample | null {
  let best: Sample | null = null;
  let bestDist = Infinity;
  for (const sample of samples) {
    const dist = Math.abs(sample.time.getTime() - time.getTime());
    if (dist < bestDist) {
      best = sample;
      bestDist = dist;
    }
  }
  return best;
}

function toTimed(window: WindowScore): TimedWindow {
  return {
    start: window.start.toISOString(),
    end: window.end.toISOString(),
    center: window.center.toISOString(),
    score: Math.round(clamp(window.activity, 0, 100)),
    inLegalLight: window.inLegalLight,
  };
}

function clipToLegal(window: WindowScore, legalStart: Date, legalEnd: Date): TimedWindow {
  const start = new Date(Math.max(window.start.getTime(), legalStart.getTime()));
  const end = new Date(Math.min(window.end.getTime(), legalEnd.getTime()));
  return {
    start: start.toISOString(),
    end: end.toISOString(),
    center: window.center.toISOString(),
    score: Math.round(window.legalHunt),
    inLegalLight: true,
  };
}

function maxWind(samples: Sample[]): number {
  let max = 0;
  for (const sample of samples) {
    if (sample.weather) max = Math.max(max, sample.weather.windMph);
  }
  return max;
}

function normalTempF(month: number, hour: number, latitude: number): number {
  const base = STEPHENVILLE_MONTHLY_MEAN_F[month - 1] ?? 60;
  const latAdjust = (32.22 - latitude) * 1.6;
  const amplitude = month >= 5 && month <= 8 ? 12 : 11;
  const diurnal = Math.cos(((hour - 15) / 24) * 2 * Math.PI) * amplitude;
  return base + latAdjust + diurnal;
}

function indexHours(hours: WeatherHour[], timeZone: string): HourIndex {
  const map: HourIndex = new Map();
  for (const hour of hours) {
    const [date, hm] = hour.time.split("T");
    if (!date || !hm) continue;
    const [h, m] = hm.split(":").map(Number);
    const instant = zonedTimeToUtc({ ...parseISODate(date), hour: h, minute: m || 0 }, timeZone);
    map.set(instant.getTime(), hour);
  }
  return map;
}

function weatherAt(time: Date, timeZone: string, latitude: number, index: HourIndex): WeatherSample | null {
  const parts = partsInZone(time, timeZone);
  const start = zonedTimeToUtc(
    { year: parts.year, month: parts.month, day: parts.day, hour: parts.hour, minute: 0 },
    timeZone,
  );
  const nextWall = addHour(parts);
  const next = zonedTimeToUtc(nextWall, timeZone);
  const left = index.get(start.getTime());
  const right = index.get(next.getTime()) ?? left;
  if (!left || !right) return nearestHour(index, time);
  const span = next.getTime() - start.getTime() || 3_600_000;
  const frac = clamp((time.getTime() - start.getTime()) / span, 0, 1);
  const earlier = lookupOffset(index, time, -24);
  const pressure3 = lookupOffset(index, time, -3);
  const pressure24 = lookupOffset(index, time, -24);
  const blended: WeatherSample = {
    tempF: mix(left.tempF, right.tempF, frac),
    windMph: mix(left.windMph, right.windMph, frac),
    gustMph: mix(left.gustMph, right.gustMph, frac),
    windFromDeg: mixDirection(left.windFromDeg, right.windFromDeg, 1 - frac, frac),
    pressureHpa: mix(left.pressureHpa, right.pressureHpa, frac),
    cloudPct: mix(left.cloudPct, right.cloudPct, frac),
    precipIn: mix(left.precipIn, right.precipIn, frac),
    normalF: normalTempF(parts.month, parts.hour, latitude),
    temp24hAgo: earlier?.tempF ?? null,
    pressureDelta3h: pressure3 ? mix(left.pressureHpa, right.pressureHpa, frac) - pressure3.pressureHpa : null,
    pressureDelta24h: pressure24 ? mix(left.pressureHpa, right.pressureHpa, frac) - pressure24.pressureHpa : null,
  };
  return blended;
}

function nearestHour(index: HourIndex, time: Date): WeatherSample | null {
  let best: WeatherHour | null = null;
  let bestDist = Infinity;
  let bestKey = 0;
  for (const [key, hour] of index) {
    const dist = Math.abs(key - time.getTime());
    if (dist < bestDist) {
      best = hour;
      bestDist = dist;
      bestKey = key;
    }
  }
  if (!best || bestDist > 2 * 60 * 60_000) return null;
  const parts = partsInZone(new Date(bestKey), "UTC");
  return {
    tempF: best.tempF,
    windMph: best.windMph,
    gustMph: best.gustMph,
    windFromDeg: best.windFromDeg,
    pressureHpa: best.pressureHpa,
    cloudPct: best.cloudPct,
    precipIn: best.precipIn,
    normalF: normalTempF(parts.month, parts.hour, 32.22),
    temp24hAgo: null,
    pressureDelta3h: null,
    pressureDelta24h: null,
  };
}

function lookupOffset(index: HourIndex, time: Date, hours: number): WeatherHour | null {
  const target = time.getTime() + hours * 3_600_000;
  let best: WeatherHour | null = null;
  let bestDist = Infinity;
  for (const [key, hour] of index) {
    const dist = Math.abs(key - target);
    if (dist < bestDist) {
      best = hour;
      bestDist = dist;
    }
  }
  if (!best || bestDist > 90 * 60_000) return null;
  return best;
}

function addHour(parts: { year: number; month: number; day: number; hour: number }): {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
} {
  const utc = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour + 1, 0, 0);
  const date = new Date(utc);
  return {
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
    hour: date.getUTCHours(),
    minute: 0,
  };
}

function mix(a: number, b: number, frac: number): number {
  return a + (b - a) * frac;
}

function mixDirection(a: number, b: number, wa: number, wb: number): number {
  if (angularDistance(a, b) > 120 && wa > 0 && wb > 0) {
    return wa >= wb ? a : b;
  }
  const ar = (a * Math.PI) / 180;
  const br = (b * Math.PI) / 180;
  const x = Math.cos(ar) * wa + Math.cos(br) * wb;
  const y = Math.sin(ar) * wa + Math.sin(br) * wb;
  return (((Math.atan2(y, x) * 180) / Math.PI) + 360) % 360;
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}
