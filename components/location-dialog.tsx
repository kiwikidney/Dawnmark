"use client";

import { useEffect, useState } from "react";
import { LocateFixed, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { saveSettings } from "@/lib/store";
import type { Settings } from "@/lib/types";
import { reversePlace, searchPlaces, type GeocodeHit } from "@/lib/weather/open-meteo";

export function LocationDialog({
  open,
  onOpenChange,
  settings,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  settings: Settings;
}) {
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GeocodeHit[]>([]);
  const [status, setStatus] = useState<string | null>(null);

  const visible = query.trim().length < 2 ? [] : results;

  useEffect(() => {
    if (!open) return;
    const trimmed = query.trim();
    if (trimmed.length < 2) return;
    const controller = new AbortController();
    const timer = window.setTimeout(() => {
      searchPlaces(trimmed, controller.signal)
        .then((hits) => {
          setResults(hits);
          setStatus(hits.length ? null : "No places matched that.");
        })
        .catch(() => {
          if (!controller.signal.aborted) setStatus("Place search didn't respond.");
        });
    }, 280);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [query, open]);

  async function choose(hit: { name: string; latitude: number; longitude: number; timezone: string }) {
    await saveSettings({
      ...settings,
      location: {
        name: hit.name,
        latitude: hit.latitude,
        longitude: hit.longitude,
        timezone: hit.timezone || settings.location.timezone,
      },
    });
    onOpenChange(false);
    setQuery("");
    setResults([]);
  }

  async function useBrowserLocation() {
    if (!navigator.geolocation) {
      setStatus("This browser doesn't share location.");
      return;
    }
    setStatus("Finding you…");
    navigator.geolocation.getCurrentPosition(
      async (position) => {
        const place = await reversePlace(position.coords.latitude, position.coords.longitude);
        await choose({ ...place, timezone: settings.location.timezone });
        setStatus(null);
      },
      () => setStatus("Location permission was blocked. Search for a town instead."),
      { enableHighAccuracy: false, timeout: 8000 },
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="font-heading text-xl">Hunting area</DialogTitle>
          <DialogDescription>
            Sun, moon, and weather are calculated for this pin. Default is Stephenville, Texas.
          </DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3">
          <Input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search a town or county"
            aria-label="Search a town or county"
            className="h-11"
            autoFocus
          />
          <Button type="button" variant="outline" className="h-11 justify-start" onClick={useBrowserLocation}>
            <LocateFixed />
            Use this phone&apos;s location
          </Button>
          {status ? <p className="text-sm text-muted-foreground">{status}</p> : null}
          <ul className="flex max-h-64 flex-col gap-1 overflow-auto">
            {visible.map((hit) => (
              <li key={`${hit.latitude}-${hit.longitude}-${hit.name}`}>
                <button
                  type="button"
                  className="flex w-full items-start gap-2 rounded-lg px-2 py-2 text-left hover:bg-muted"
                  onClick={() => choose(hit)}
                >
                  <MapPin className="mt-0.5 size-4 shrink-0 text-dawn" />
                  <span>
                    <span className="block font-medium">{hit.name}</span>
                    <span className="block text-sm text-muted-foreground">{hit.detail}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      </DialogContent>
    </Dialog>
  );
}
