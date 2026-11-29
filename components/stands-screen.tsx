"use client";

import dynamic from "next/dynamic";
import { useMemo, useState, useSyncExternalStore } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { useForecast } from "@/components/forecast-provider";
import { formatMph } from "@/lib/format";
import { deleteStand, getServerSnapshot, getSnapshot, saveSettings, saveStand, subscribe } from "@/lib/store";
import type { CompassId, Stand } from "@/lib/types";
import { formatTime } from "@/lib/time";
import { COMPASS, compassLabel, windWorks } from "@/lib/wind";
import { reversePlace } from "@/lib/weather/open-meteo";

const StandsMap = dynamic(() => import("@/components/stands-map"), {
  ssr: false,
  loading: () => <div className="grid h-full min-h-[320px] place-items-center bg-card text-muted-foreground">Loading map…</div>,
});

type Draft = {
  id: string | null;
  name: string;
  latitude: number;
  longitude: number;
  goodWinds: CompassId[];
  notes: string;
};

export function StandsScreen() {
  const app = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const { forecast } = useForecast();
  const [dayIndex, setDayIndex] = useState(0);
  const [mode, setMode] = useState<"stand" | "area">("stand");
  const [draft, setDraft] = useState<Draft | null>(null);
  const days = forecast?.days ?? [];
  const day = days[Math.min(dayIndex, Math.max(days.length - 1, 0))];
  const zone = forecast?.timezone ?? app.settings.location.timezone;

  const huntableIds = useMemo(() => {
    if (!day) return [];
    return app.stands
      .filter((stand) => stand.goodWinds.length > 0 && windWorks(day.wind.deg, stand.goodWinds))
      .map((stand) => stand.id);
  }, [app.stands, day]);

  async function openNew(latitude: number, longitude: number) {
    if (mode === "area") {
      const place = await reversePlace(latitude, longitude);
      await saveSettings({
        ...app.settings,
        location: {
          name: place.name,
          latitude,
          longitude,
          timezone: app.settings.location.timezone,
        },
      });
      return;
    }
    setDraft({
      id: null,
      name: "",
      latitude,
      longitude,
      goodWinds: [],
      notes: "",
    });
  }

  function openExisting(id: string) {
    const stand = app.stands.find((item) => item.id === id);
    if (!stand) return;
    setDraft({
      id: stand.id,
      name: stand.name,
      latitude: stand.latitude,
      longitude: stand.longitude,
      goodWinds: stand.goodWinds,
      notes: stand.notes,
    });
  }

  async function save() {
    if (!draft || !draft.name.trim()) return;
    const stand: Stand = {
      id: draft.id ?? crypto.randomUUID(),
      name: draft.name.trim(),
      latitude: draft.latitude,
      longitude: draft.longitude,
      goodWinds: draft.goodWinds,
      notes: draft.notes.trim(),
      createdAt: app.stands.find((item) => item.id === draft.id)?.createdAt ?? new Date().toISOString(),
    };
    await saveStand(stand);
    setDraft(null);
  }

  async function useMapCenter() {
    const place = await reversePlace(app.settings.location.latitude, app.settings.location.longitude);
    await saveSettings({
      ...app.settings,
      location: { ...place, timezone: app.settings.location.timezone },
    });
  }

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-4xl tracking-tight">Stands</h1>
          <p className="mt-1 max-w-xl text-muted-foreground">
            Tap the map to drop a stand. Mark the wind directions that blow your scent off the trails deer use.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            variant={mode === "stand" ? "default" : "outline"}
            className="h-11"
            onClick={() => setMode("stand")}
          >
            Drop a stand
          </Button>
          <Button
            type="button"
            variant={mode === "area" ? "default" : "outline"}
            className="h-11"
            onClick={() => setMode("area")}
          >
            Move hunting area
          </Button>
          <Button type="button" variant="outline" className="h-11" onClick={useMapCenter}>
            Name the pin
          </Button>
        </div>
      </header>
      <p className="text-sm text-muted-foreground">
        {mode === "stand"
          ? "Tap the map to save a stand. The amber dot is the hunting area the forecast uses."
          : "Tap the map to move the forecast pin. Search still lives in the header and in Settings."}
      </p>

      {day ? (
        <div className="flex gap-2 overflow-x-auto pb-1">
          {days.map((item, index) => (
            <button
              key={item.date}
              type="button"
              onClick={() => setDayIndex(index)}
              className={`min-h-11 shrink-0 rounded-full px-3 text-sm ${index === dayIndex ? "bg-dawn text-[#1c1406]" : "bg-card ring-1 ring-foreground/10"}`}
            >
              {item.weekday}
            </button>
          ))}
        </div>
      ) : null}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
        <div className="isolate z-0 h-[min(62dvh,560px)] overflow-hidden rounded-xl ring-1 ring-foreground/10">
          <StandsMap
            latitude={app.settings.location.latitude}
            longitude={app.settings.location.longitude}
            stands={app.stands}
            huntableIds={huntableIds}
            theme={app.settings.theme}
            onPick={openNew}
            onSelect={openExisting}
          />
        </div>
        <aside className="flex flex-col gap-3">
          {day ? (
            <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
              <p className="text-xs tracking-wide text-muted-foreground uppercase">
                {day.weekdayLong} best window
              </p>
              <p className="mt-1 font-medium tabular-nums">
                {day.bestLegalWindow
                  ? `${formatTime(new Date(day.bestLegalWindow.start), zone)}–${formatTime(new Date(day.bestLegalWindow.end), zone)}`
                  : "No legal window"}
              </p>
              <p className="mt-1 text-sm">
                Wind {compassLabel(day.wind.deg)} {formatMph(day.wind.mph)}
                {day.wind.shifting ? " · direction swings" : ""}
              </p>
              <p className="mt-2 text-sm text-muted-foreground">
                {huntableIds.length} of {app.stands.length} stands huntable
              </p>
            </div>
          ) : (
            <p className="text-muted-foreground">Weather is still loading, so stand colors will catch up.</p>
          )}

          {app.stands.length === 0 ? (
            <div className="rounded-xl border border-dashed p-4">
              <p className="font-medium">No stands yet</p>
              <p className="mt-1 text-sm text-muted-foreground">
                Tap the map where you hunt. Then pick the winds that keep you clear of the deer&apos;s nose.
              </p>
            </div>
          ) : (
            <ul className="flex flex-col gap-2">
              {app.stands.map((stand) => {
                const works = huntableIds.includes(stand.id);
                return (
                  <li key={stand.id}>
                    <button
                      type="button"
                      onClick={() => openExisting(stand.id)}
                      className="flex w-full items-center justify-between gap-3 rounded-xl bg-card px-3 py-3 text-left ring-1 ring-foreground/10"
                    >
                      <span>
                        <span className="block font-medium">{stand.name}</span>
                        <span className="block text-sm text-muted-foreground">
                          {stand.goodWinds.length ? stand.goodWinds.join(" ") : "No winds set"}
                        </span>
                      </span>
                      <span className={works ? "text-sm font-medium text-good" : "text-sm text-muted-foreground"}>
                        {stand.goodWinds.length === 0 ? "Set winds" : works ? "Huntable" : "Wrong wind"}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>
      </div>

      <Dialog open={draft != null} onOpenChange={(open) => !open && setDraft(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl">{draft?.id ? "Edit stand" : "New stand"}</DialogTitle>
            <DialogDescription>
              Good winds are the directions the wind comes from when scent blows away from the approach.
            </DialogDescription>
          </DialogHeader>
          {draft ? (
            <div className="flex flex-col gap-3">
              <label className="flex flex-col gap-1 text-sm font-medium">
                Name
                <Input
                  value={draft.name}
                  onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                  placeholder="Creek crossing"
                  className="h-11"
                />
              </label>
              <p className="text-sm text-muted-foreground tabular-nums">
                {draft.latitude.toFixed(4)}, {draft.longitude.toFixed(4)}
              </p>
              <div>
                <p className="text-sm font-medium">Winds that work</p>
                <div className="mt-2 grid grid-cols-4 gap-2">
                  {COMPASS.map((point) => {
                    const on = draft.goodWinds.includes(point.id);
                    return (
                      <button
                        key={point.id}
                        type="button"
                        aria-pressed={on}
                        onClick={() =>
                          setDraft({
                            ...draft,
                            goodWinds: on
                              ? draft.goodWinds.filter((id) => id !== point.id)
                              : [...draft.goodWinds, point.id],
                          })
                        }
                        className={`h-11 rounded-lg text-sm font-medium ${on ? "bg-dawn text-[#1c1406]" : "bg-muted"}`}
                      >
                        {point.id}
                      </button>
                    );
                  })}
                </div>
              </div>
              <label className="flex flex-col gap-1 text-sm font-medium">
                Notes
                <Textarea
                  value={draft.notes}
                  onChange={(event) => setDraft({ ...draft, notes: event.target.value })}
                  placeholder="Deer come off the ridge to the north"
                />
              </label>
            </div>
          ) : null}
          <DialogFooter className="bg-transparent">
            {draft?.id ? (
              <Button
                type="button"
                variant="destructive"
                className="h-11"
                onClick={async () => {
                  if (draft.id) await deleteStand(draft.id);
                  setDraft(null);
                }}
              >
                Delete
              </Button>
            ) : null}
            <Button type="button" className="h-11" onClick={save} disabled={!draft?.name.trim()}>
              Save stand
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
