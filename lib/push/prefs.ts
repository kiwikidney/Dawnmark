import { mergeSettings } from "@/lib/defaults";
import type { PushPrefs } from "@/lib/push/types";

/**
 * Accept a subscription body and return prefs the cron can score.
 * Returns null when the location is missing or the time zone is not real.
 * Other fields fall back the same way Settings does.
 */
export function parsePushPrefs(raw: unknown): PushPrefs | null {
  if (!raw || typeof raw !== "object") return null;
  const body = raw as Record<string, unknown>;
  const loc = body.location;
  if (!loc || typeof loc !== "object") return null;
  const location = loc as Record<string, unknown>;
  if (typeof location.name !== "string" || !location.name.trim()) return null;
  if (typeof location.latitude !== "number" || typeof location.longitude !== "number") return null;
  if (typeof location.timezone !== "string" || !isTimeZone(location.timezone)) return null;

  const settings = mergeSettings({
    location: {
      name: location.name,
      latitude: location.latitude,
      longitude: location.longitude,
      timezone: location.timezone,
    },
    minutesBeforeSunrise: body.minutesBeforeSunrise as number | undefined,
    minutesAfterSunset: body.minutesAfterSunset as number | undefined,
    rut: body.rut as PushPrefs["rut"] | undefined,
    huntingDays: body.huntingDays as PushPrefs["huntingDays"] | undefined,
    notifyIncludeGood: body.includeGoodDays === true,
    notifyColdFronts: body.coldFronts === false ? false : body.coldFronts === true ? true : undefined,
  });

  return {
    location: settings.location,
    minutesBeforeSunrise: settings.minutesBeforeSunrise,
    minutesAfterSunset: settings.minutesAfterSunset,
    rut: settings.rut,
    huntingDays: settings.huntingDays,
    includeGoodDays: settings.notifyIncludeGood,
    coldFronts: settings.notifyColdFronts,
  };
}

export function isPushEndpoint(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2000) return false;
  try {
    const url = new URL(value);
    return url.protocol === "https:";
  } catch {
    return false;
  }
}

export function isPushKey(value: unknown): value is string {
  return typeof value === "string" && value.length >= 8 && value.length <= 200 && /^[A-Za-z0-9_-]+$/.test(value);
}

function isTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
