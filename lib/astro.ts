import { getMoonIllumination, getMoonTimes, getPosition, getTimes } from "suncalc";
import { localNoon, utcOffsetMinutes } from "@/lib/time";

export type SunClock = {
  sunrise: Date;
  sunset: Date;
  solarNoon: Date;
};

export type MoonEvent = {
  kind: "major" | "minor";
  label: "Overhead" | "Underfoot" | "Moonrise" | "Moonset";
  center: Date;
};

export type MoonDay = {
  phase: number;
  illumination: number;
  waxing: boolean;
  name: string;
  events: MoonEvent[];
};

/**
 * Sun times for the civil day `iso` in `timeZone`.
 * suncalc's utcOffset pins the result to that civil day (minutes, positive east of UTC).
 */
export function sunClock(iso: string, timeZone: string, latitude: number, longitude: number): SunClock {
  const noon = localNoon(iso, timeZone);
  const offset = utcOffsetMinutes(timeZone, noon);
  const times = getTimes(noon, latitude, longitude, 0, offset);
  if (!times.sunrise || !times.sunset) {
    throw new Error(`No sunrise/sunset for ${iso} at ${latitude}, ${longitude}`);
  }
  return { sunrise: times.sunrise, sunset: times.sunset, solarNoon: times.solarNoon };
}

export function sunAltitudeDeg(date: Date, latitude: number, longitude: number): number {
  return getPosition(date, latitude, longitude).altitude;
}

export function moonDay(iso: string, timeZone: string, latitude: number, longitude: number): MoonDay {
  const noon = localNoon(iso, timeZone);
  const offset = utcOffsetMinutes(timeZone, noon);
  const illumination = getMoonIllumination(noon);
  const times = getMoonTimes(noon, latitude, longitude, offset);
  const events: MoonEvent[] = [];
  if (times.transit) events.push({ kind: "major", label: "Overhead", center: times.transit });
  if (times.lowerTransit) events.push({ kind: "major", label: "Underfoot", center: times.lowerTransit });
  if (times.rise) events.push({ kind: "minor", label: "Moonrise", center: times.rise });
  if (times.set) events.push({ kind: "minor", label: "Moonset", center: times.set });
  events.sort((a, b) => a.center.getTime() - b.center.getTime());
  return {
    phase: illumination.phase,
    illumination: illumination.fraction,
    waxing: illumination.waxing,
    name: moonPhaseName(illumination.phase),
    events,
  };
}

export function moonPhaseName(phase: number): string {
  const stops: [number, string][] = [
    [0.033, "New moon"],
    [0.216, "Waxing crescent"],
    [0.283, "First quarter"],
    [0.466, "Waxing gibbous"],
    [0.533, "Full moon"],
    [0.716, "Waning gibbous"],
    [0.783, "Last quarter"],
    [0.966, "Waning crescent"],
    [1, "New moon"],
  ];
  for (const [edge, name] of stops) {
    if (phase <= edge) return name;
  }
  return "New moon";
}
