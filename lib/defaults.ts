import type { Settings } from "@/lib/types";

export const DEFAULT_LOCATION = {
  name: "Stephenville, TX",
  latitude: 32.22,
  longitude: -98.2,
  timezone: "America/Chicago",
};

/**
 * Erath County whites typically move into pre-rut in late October,
 * breed in the first half of November, and trail off through early December.
 * Dates are for the current season and can be edited in Settings.
 */
export function defaultSettings(year = 2026): Settings {
  return {
    location: { ...DEFAULT_LOCATION },
    minutesBeforeSunrise: 30,
    minutesAfterSunset: 30,
    rut: {
      preStart: `${year}-10-20`,
      peakStart: `${year}-11-06`,
      peakEnd: `${year}-11-18`,
      postEnd: `${year}-12-08`,
    },
    theme: "dark",
  };
}

export function mergeSettings(raw: unknown): Settings {
  const defaults = defaultSettings();
  if (!raw || typeof raw !== "object") return defaults;
  const record = raw as Partial<Settings>;
  const location = { ...defaults.location, ...(record.location ?? {}) };
  const rut = { ...defaults.rut, ...(record.rut ?? {}) };
  return {
    location: {
      name: typeof location.name === "string" && location.name.trim() ? location.name : defaults.location.name,
      latitude: clampNumber(location.latitude, -90, 90, defaults.location.latitude),
      longitude: clampNumber(location.longitude, -180, 180, defaults.location.longitude),
      timezone: typeof location.timezone === "string" && location.timezone ? location.timezone : defaults.location.timezone,
    },
    minutesBeforeSunrise: clampNumber(record.minutesBeforeSunrise, 0, 120, defaults.minutesBeforeSunrise),
    minutesAfterSunset: clampNumber(record.minutesAfterSunset, 0, 120, defaults.minutesAfterSunset),
    rut: {
      preStart: isIsoDate(rut.preStart) ? rut.preStart : defaults.rut.preStart,
      peakStart: isIsoDate(rut.peakStart) ? rut.peakStart : defaults.rut.peakStart,
      peakEnd: isIsoDate(rut.peakEnd) ? rut.peakEnd : defaults.rut.peakEnd,
      postEnd: isIsoDate(rut.postEnd) ? rut.postEnd : defaults.rut.postEnd,
    },
    theme: record.theme === "light" ? "light" : "dark",
  };
}

function clampNumber(value: unknown, min: number, max: number, fallback: number): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function isIsoDate(value: unknown): value is string {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
}
