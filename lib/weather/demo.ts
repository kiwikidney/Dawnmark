import type { Location, WeatherHour } from "@/lib/types";
import { addDaysISO, isoDateInZone, pad } from "@/lib/time";

/**
 * A plausible North Texas week used only when Open-Meteo cannot be reached.
 * Solunar times are still computed for the real moon, so the after-dark rule
 * still shows up. The temperatures are invented.
 */
export function buildDemoWeather(location: Location, now = new Date()): WeatherHour[] {
  const today = isoDateInZone(now, location.timezone);
  const hours: WeatherHour[] = [];
  for (let day = -2; day < 9; day++) {
    const date = addDaysISO(today, day, location.timezone);
    for (let hour = 0; hour < 24; hour++) {
      hours.push(demoHour(date, hour, day));
    }
  }
  return hours;
}

function demoHour(date: string, hour: number, dayIndex: number): WeatherHour {
  const diurnal = Math.cos(((hour - 15) / 24) * 2 * Math.PI);
  // A front passes on day 2: warm and breezy, then a drop, then a calm cold morning.
  let high = 68;
  let low = 44;
  let wind = 8;
  let direction = 180;
  let pressure = 1016;
  let precip = 0;
  let cloud = 25;
  if (dayIndex <= 0) {
    high = 72;
    low = 48;
    wind = 10;
    direction = 190;
    pressure = 1013;
  } else if (dayIndex === 1) {
    high = 74;
    low = 52;
    wind = 16;
    direction = 200;
    pressure = 1006;
    cloud = 70;
  } else if (dayIndex === 2) {
    high = 58;
    low = 36;
    wind = hour < 12 ? 22 : 12;
    direction = 340;
    pressure = 1018;
    precip = hour >= 4 && hour <= 8 ? 0.04 : 0;
    cloud = 90;
  } else if (dayIndex === 3) {
    high = 54;
    low = 31;
    wind = 6;
    direction = 350;
    pressure = 1024;
    cloud = 15;
  } else if (dayIndex === 4) {
    high = 63;
    low = 38;
    wind = 9;
    direction = 20;
    pressure = 1021;
    cloud = 35;
  } else {
    high = 66;
    low = 42;
    wind = 11;
    direction = 160;
    pressure = 1017;
    cloud = 40;
  }
  const temp = low + ((diurnal + 1) / 2) * (high - low);
  const gust = wind + (dayIndex === 2 ? 14 : 5);
  return {
    time: `${date}T${pad(hour)}:00`,
    tempF: Math.round(temp * 10) / 10,
    windMph: wind,
    gustMph: gust,
    windFromDeg: direction,
    pressureHpa: pressure + (hour < 10 ? 1.2 : -0.4),
    cloudPct: cloud,
    precipIn: precip,
  };
}
