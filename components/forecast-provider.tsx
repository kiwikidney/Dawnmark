"use client";

import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { buildForecast } from "@/lib/scoring/model";
import type { Forecast, Settings, WeatherHour, WeatherSource } from "@/lib/types";
import { buildDemoWeather } from "@/lib/weather/demo";
import { readWeatherCache, writeWeatherCache } from "@/lib/weather/cache";
import { fetchOpenMeteo } from "@/lib/weather/open-meteo";

type ForecastContextValue = {
  status: "loading" | "ready";
  forecast: Forecast | null;
  refresh: () => void;
};

const ForecastContext = createContext<ForecastContextValue | null>(null);

type WeatherPackState = {
  timezone: string;
  hours: WeatherHour[];
  fetchedAt: string | null;
  source: WeatherSource;
  notice: string | null;
};

function cachedPack(settings: Settings): WeatherPackState | null {
  if (typeof window === "undefined") return null;
  const cached = readWeatherCache(settings.location);
  if (!cached) return null;
  return {
    timezone: cached.timezone || settings.location.timezone,
    hours: cached.hours,
    fetchedAt: cached.fetchedAt,
    source: "cache",
    notice: null,
  };
}

export function ForecastProvider({
  settings,
  children,
}: {
  settings: Settings;
  children: React.ReactNode;
}) {
  const [revision, setRevision] = useState(0);
  const locationKey = `${settings.location.latitude.toFixed(3)},${settings.location.longitude.toFixed(3)}`;
  const [trackedKey, setTrackedKey] = useState(locationKey);
  const [pack, setPack] = useState<WeatherPackState | null>(() => cachedPack(settings));
  const [status, setStatus] = useState<"loading" | "ready">(() => (cachedPack(settings) ? "ready" : "loading"));

  if (trackedKey !== locationKey) {
    const cached = cachedPack(settings);
    setTrackedKey(locationKey);
    setPack(cached);
    setStatus(cached ? "ready" : "loading");
  }

  useEffect(() => {
    const controller = new AbortController();

    fetchOpenMeteo(settings.location, controller.signal)
      .then((result) => {
        writeWeatherCache(settings.location, result);
        setPack({
          timezone: result.timezone || settings.location.timezone,
          hours: result.hours,
          fetchedAt: result.fetchedAt,
          source: "live",
          notice: null,
        });
        setStatus("ready");
      })
      .catch(() => {
        if (controller.signal.aborted) return;
        const stillCached = readWeatherCache(settings.location);
        if (stillCached) {
          const ageHours = (Date.now() - new Date(stillCached.fetchedAt).getTime()) / 3_600_000;
          setPack({
            timezone: stillCached.timezone || settings.location.timezone,
            hours: stillCached.hours,
            fetchedAt: stillCached.fetchedAt,
            source: "cache",
            notice:
              ageHours > 2
                ? "Live weather didn't refresh. Showing the last forecast saved on this phone."
                : null,
          });
          setStatus("ready");
          return;
        }
        setPack({
          timezone: settings.location.timezone,
          hours: buildDemoWeather(settings.location),
          fetchedAt: null,
          source: "demo",
          notice: "Live weather didn't load. This is a sample week for the pin on the map, with the real moon. Retry when you have a signal.",
        });
        setStatus("ready");
      });

    return () => controller.abort();
  }, [locationKey, revision, settings.location]);

  const forecast = useMemo<Forecast | null>(() => {
    if (!pack) return null;
    const days = buildForecast({
      timeZone: pack.timezone,
      latitude: settings.location.latitude,
      longitude: settings.location.longitude,
      minutesBeforeSunrise: settings.minutesBeforeSunrise,
      minutesAfterSunset: settings.minutesAfterSunset,
      rut: settings.rut,
      hours: pack.hours,
    });
    return {
      days,
      source: pack.source,
      fetchedAt: pack.fetchedAt,
      timezone: pack.timezone,
      notice: pack.notice,
    };
  }, [pack, settings]);

  const value = useMemo<ForecastContextValue>(
    () => ({
      status,
      forecast,
      refresh: () => setRevision((value) => value + 1),
    }),
    [status, forecast],
  );

  return <ForecastContext.Provider value={value}>{children}</ForecastContext.Provider>;
}

export function useForecast() {
  const value = useContext(ForecastContext);
  if (!value) throw new Error("useForecast must be used inside ForecastProvider");
  return value;
}
