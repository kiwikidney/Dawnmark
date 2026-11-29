import { moonDay, sunClock } from "@/lib/astro";
import type { FactorSnapshot, Forecast, HourPoint, Settings, SolunarKind } from "@/lib/types";
import { parseISODate, zonedTimeToUtc } from "@/lib/time";
import { rutPhaseOn } from "@/lib/scoring/model";

export function buildSnapshot(date: string, time: string, settings: Settings, forecast: Forecast | null): FactorSnapshot {
  const [hourText, minuteText] = time.split(":");
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const zone = settings.location.timezone;
  const instant = zonedTimeToUtc(
    { ...parseISODate(date), hour: Number.isFinite(hour) ? hour : 0, minute: Number.isFinite(minute) ? minute : 0 },
    zone,
  );
  const day = forecast?.days.find((item) => item.date === date) ?? null;
  const point = day ? closestHour(day.hours, instant) : null;
  let moonName: string | null = day?.moonName ?? null;
  let moonPhase: number | null = day?.moonPhase ?? null;
  let moonIllumination: number | null = day?.moonIllumination ?? null;
  let solunar: SolunarKind = point?.solunar ?? "none";
  let inLegalLight = point?.inLegalLight ?? false;

  try {
    const moon = moonDay(date, zone, settings.location.latitude, settings.location.longitude);
    moonName = moon.name;
    moonPhase = moon.phase;
    moonIllumination = moon.illumination;
    const hit = moon.events.find((event) => {
      const half = (event.kind === "major" ? 60 : 30) * 60_000;
      return Math.abs(instant.getTime() - event.center.getTime()) <= half;
    });
    if (hit) solunar = hit.kind;
    const sun = sunClock(date, zone, settings.location.latitude, settings.location.longitude);
    const start = sun.sunrise.getTime() - settings.minutesBeforeSunrise * 60_000;
    const end = sun.sunset.getTime() + settings.minutesAfterSunset * 60_000;
    inLegalLight = instant.getTime() >= start && instant.getTime() <= end;
  } catch {
    // Keep forecast values if the sun doesn't rise or set.
  }

  const fresh = point && Math.abs(new Date(point.time).getTime() - instant.getTime()) <= 90 * 60_000;

  return {
    temperatureF: fresh ? point?.tempF ?? null : null,
    windMph: fresh ? point?.windMph ?? null : null,
    windGustMph: fresh ? point?.gustMph ?? null : null,
    windDirectionDeg: fresh ? point?.windFromDeg ?? null : null,
    pressureHpa: fresh ? point?.pressureHpa ?? null : null,
    cloudCoverPct: fresh ? point?.cloudPct ?? null : null,
    precipIn: fresh ? point?.precipIn ?? null : null,
    moonPhase,
    moonIllumination,
    moonName,
    solunar,
    rutPhase: rutPhaseOn(date, settings.rut),
    inLegalLight,
    hourActivity: fresh ? point?.activity ?? null : null,
    legalScore: day?.legalScore ?? null,
    rating: day?.rating ?? null,
    forcedPoor: day?.forcedPoor ?? false,
    weatherSource: fresh && forecast ? forecast.source : "none",
  };
}

function closestHour(hours: HourPoint[], instant: Date): HourPoint | null {
  let best: HourPoint | null = null;
  let bestDist = Infinity;
  for (const hour of hours) {
    const dist = Math.abs(new Date(hour.time).getTime() - instant.getTime());
    if (dist < bestDist) {
      best = hour;
      bestDist = dist;
    }
  }
  return best;
}
