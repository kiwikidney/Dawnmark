import type { Location, WeatherHour } from "@/lib/types";

type OpenMeteoResponse = {
  timezone?: string;
  hourly?: {
    time: string[];
    temperature_2m: (number | null)[];
    wind_speed_10m: (number | null)[];
    wind_gusts_10m: (number | null)[];
    wind_direction_10m: (number | null)[];
    pressure_msl: (number | null)[];
    cloud_cover: (number | null)[];
    precipitation: (number | null)[];
  };
};

export type WeatherPack = {
  timezone: string;
  hours: WeatherHour[];
  fetchedAt: string;
};

export async function fetchOpenMeteo(location: Location, signal?: AbortSignal): Promise<WeatherPack> {
  const params = new URLSearchParams({
    latitude: String(location.latitude),
    longitude: String(location.longitude),
    hourly: [
      "temperature_2m",
      "wind_speed_10m",
      "wind_gusts_10m",
      "wind_direction_10m",
      "pressure_msl",
      "cloud_cover",
      "precipitation",
    ].join(","),
    temperature_unit: "fahrenheit",
    wind_speed_unit: "mph",
    precipitation_unit: "inch",
    timezone: location.timezone || "auto",
    forecast_days: "9",
    past_days: "2",
  });
  const response = await fetch(`https://api.open-meteo.com/v1/forecast?${params.toString()}`, { signal });
  if (!response.ok) {
    throw new Error(`Open-Meteo responded ${response.status}`);
  }
  const json = (await response.json()) as OpenMeteoResponse;
  const hourly = json.hourly;
  if (!hourly?.time?.length) throw new Error("Open-Meteo returned no hourly data");
  const hours: WeatherHour[] = [];
  let previous: WeatherHour | null = null;
  for (let i = 0; i < hourly.time.length; i++) {
    const hour: WeatherHour = {
      time: hourly.time[i].slice(0, 16),
      tempF: numberOr(hourly.temperature_2m[i], previous?.tempF ?? 50),
      windMph: numberOr(hourly.wind_speed_10m[i], previous?.windMph ?? 5),
      gustMph: numberOr(hourly.wind_gusts_10m[i], previous?.gustMph ?? 8),
      windFromDeg: numberOr(hourly.wind_direction_10m[i], previous?.windFromDeg ?? 0),
      pressureHpa: numberOr(hourly.pressure_msl[i], previous?.pressureHpa ?? 1016),
      cloudPct: numberOr(hourly.cloud_cover[i], previous?.cloudPct ?? 20),
      precipIn: numberOr(hourly.precipitation[i], 0),
    };
    hours.push(hour);
    previous = hour;
  }
  return {
    timezone: json.timezone || location.timezone,
    hours,
    fetchedAt: new Date().toISOString(),
  };
}

export type GeocodeHit = Location & { detail: string };

export async function searchPlaces(query: string, signal?: AbortSignal): Promise<GeocodeHit[]> {
  const params = new URLSearchParams({
    name: query,
    count: "6",
    language: "en",
    format: "json",
  });
  const response = await fetch(`https://geocoding-api.open-meteo.com/v1/search?${params.toString()}`, { signal });
  if (!response.ok) throw new Error("Place search failed");
  const json = (await response.json()) as {
    results?: {
      name: string;
      latitude: number;
      longitude: number;
      timezone?: string;
      admin1?: string;
      admin2?: string;
      country?: string;
    }[];
  };
  return (json.results ?? []).map((result) => {
    const region = [result.admin1, result.country].filter(Boolean).join(", ");
    return {
      name: region ? `${result.name}, ${result.admin1 ?? result.country}` : result.name,
      latitude: result.latitude,
      longitude: result.longitude,
      timezone: result.timezone || "America/Chicago",
      detail: [result.admin2, result.admin1, result.country].filter(Boolean).join(" · "),
    };
  });
}

export async function reversePlace(latitude: number, longitude: number): Promise<Location> {
  const fallback: Location = {
    name: `${latitude.toFixed(2)}°, ${longitude.toFixed(2)}°`,
    latitude,
    longitude,
    timezone: "America/Chicago",
  };
  try {
    const params = new URLSearchParams({
      latitude: String(latitude),
      longitude: String(longitude),
      localityLanguage: "en",
    });
    const response = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?${params.toString()}`);
    if (!response.ok) return fallback;
    const json = (await response.json()) as {
      city?: string;
      locality?: string;
      principalSubdivision?: string;
    };
    const place = json.city || json.locality;
    const region = json.principalSubdivision;
    return {
      name: place ? (region ? `${place}, ${region}` : place) : fallback.name,
      latitude,
      longitude,
      timezone: fallback.timezone,
    };
  } catch {
    return fallback;
  }
}

function numberOr(value: number | null | undefined, fallback: number): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}
