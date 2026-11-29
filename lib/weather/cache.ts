import { readJson, STORAGE_KEYS, writeJson } from "@/lib/storage/repository";
import type { Location, WeatherHour } from "@/lib/types";

export type CachedWeather = {
  latitude: number;
  longitude: number;
  timezone: string;
  fetchedAt: string;
  hours: WeatherHour[];
};

export function readWeatherCache(location: Location): CachedWeather | null {
  const cached = readJson<CachedWeather>(STORAGE_KEYS.weather);
  if (!cached?.hours?.length || !cached.fetchedAt) return null;
  if (Math.abs(cached.latitude - location.latitude) > 0.05) return null;
  if (Math.abs(cached.longitude - location.longitude) > 0.05) return null;
  return cached;
}

export function writeWeatherCache(location: Location, pack: Omit<CachedWeather, "latitude" | "longitude">) {
  const value: CachedWeather = {
    latitude: location.latitude,
    longitude: location.longitude,
    timezone: pack.timezone,
    fetchedAt: pack.fetchedAt,
    hours: pack.hours,
  };
  writeJson(STORAGE_KEYS.weather, value);
}
