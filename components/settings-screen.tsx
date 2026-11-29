"use client";

import { useState, useSyncExternalStore } from "react";
import { LocationDialog } from "@/components/location-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { NotificationSettings } from "@/components/notification-settings";
import { clearLocalData, getServerSnapshot, getSnapshot, saveSettings, subscribe } from "@/lib/store";
import type { RutSettings, Settings } from "@/lib/types";

export function SettingsScreen() {
  const app = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const [placeOpen, setPlaceOpen] = useState(false);
  const [clearOpen, setClearOpen] = useState(false);
  const settings = app.settings;
  const rutOrder =
    settings.rut.preStart <= settings.rut.peakStart &&
    settings.rut.peakStart <= settings.rut.peakEnd &&
    settings.rut.peakEnd <= settings.rut.postEnd;

  async function patch(next: Partial<Settings>) {
    // Read the latest snapshot so two quick taps don't overwrite each other
    // with the settings from the render that started the first tap.
    await saveSettings({ ...getSnapshot().settings, ...next });
  }

  async function patchRut(next: Partial<RutSettings>) {
    await saveSettings({ ...settings, rut: { ...settings.rut, ...next } });
  }

  return (
    <div className="mx-auto flex max-w-2xl flex-col gap-6">
      <header>
        <h1 className="font-heading text-4xl tracking-tight">Settings</h1>
        <p className="mt-1 text-muted-foreground">
          Stored on this phone. Stands and hunts stay here. If notifications are on, the hunting area and alert preferences are saved with this phone so the evening check can run.
        </p>
      </header>

      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-2xl">Hunting area</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {settings.location.name} · {settings.location.latitude.toFixed(2)}, {settings.location.longitude.toFixed(2)} · {settings.location.timezone}
        </p>
        <Button type="button" className="mt-3 h-11" onClick={() => setPlaceOpen(true)}>
          Search or use my location
        </Button>
        <p className="mt-2 text-sm text-muted-foreground">
          To drop the pin on a map, open Stands and choose Move hunting area.
        </p>
      </section>

      <NotificationSettings settings={settings} onChange={(next) => void patch(next)} />

      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-2xl">Legal shooting light</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Texas general rule is 30 minutes before sunrise to 30 minutes after sunset. Dawnmark scores a day only inside this window.
        </p>
        <Offset
          label="Minutes before sunrise"
          value={settings.minutesBeforeSunrise}
          onChange={(minutesBeforeSunrise) => patch({ minutesBeforeSunrise })}
        />
        <Offset
          label="Minutes after sunset"
          value={settings.minutesAfterSunset}
          onChange={(minutesAfterSunset) => patch({ minutesAfterSunset })}
        />
      </section>

      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-2xl">Rut dates</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          Defaults match a typical Erath County season: pre-rut from late October, peak in early to mid November, post-rut into early December. Change them for your place.
        </p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <DateField label="Pre-rut starts" value={settings.rut.preStart} onChange={(preStart) => patchRut({ preStart })} />
          <DateField label="Peak starts" value={settings.rut.peakStart} onChange={(peakStart) => patchRut({ peakStart })} />
          <DateField label="Peak ends" value={settings.rut.peakEnd} onChange={(peakEnd) => patchRut({ peakEnd })} />
          <DateField label="Post-rut ends" value={settings.rut.postEnd} onChange={(postEnd) => patchRut({ postEnd })} />
        </div>
        {rutOrder ? null : (
          <p className="mt-2 text-sm text-poor">Put these in order: pre-rut, peak start, peak end, post-rut end.</p>
        )}
      </section>

      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-2xl">Appearance</h2>
        <p className="mt-1 text-sm text-muted-foreground">Dark is the default so the screen stays readable in a stand at dawn.</p>
        <div className="mt-3 grid grid-cols-2 gap-2">
          {(["dark", "light"] as const).map((theme) => (
            <button
              key={theme}
              type="button"
              onClick={() => patch({ theme })}
              className={`h-12 rounded-lg font-medium capitalize ${settings.theme === theme ? "bg-dawn text-[#1c1406]" : "bg-muted"}`}
              aria-pressed={settings.theme === theme}
            >
              {theme}
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-2xl">How a day gets its color</h2>
        <div className="mt-2 space-y-2 text-sm leading-relaxed text-muted-foreground">
          <p>The strongest two-hour movement window can fall at night. If it does, the day is poor, with the clock times on the card. A full moon at midnight will not paint the day green.</p>
          <p>When that peak is inside legal light, the color comes from the best legal sit: weather weighs the most, then rut timing, then solunar periods, then moon phase. Wind over about 15 mph, heavy rain, and unusually warm air pull a day down. A cold front, a rising or falling barometer, and a light breeze lift it.</p>
          <p>The numbers live in <span className="text-foreground">lib/scoring/model.ts</span> if you want to change a weight.</p>
        </div>
      </section>

      <section className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
        <h2 className="font-heading text-2xl">On this phone</h2>
        <p className="mt-1 text-sm text-muted-foreground">
          {app.stands.length} stands · {app.hunts.length} logged sits. Clearing removes them and turns off notifications on this phone. It does not touch the forecast.
        </p>
        <Button type="button" variant="destructive" className="mt-3 h-11" onClick={() => setClearOpen(true)}>
          Clear local data
        </Button>
      </section>

      <LocationDialog open={placeOpen} onOpenChange={setPlaceOpen} settings={settings} />
      <Dialog open={clearOpen} onOpenChange={setClearOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-heading text-xl">Clear stands, hunts, and settings?</DialogTitle>
            <DialogDescription>This stays on the phone either way. There is no account to restore from.</DialogDescription>
          </DialogHeader>
          <DialogFooter className="bg-transparent">
            <Button type="button" variant="outline" className="h-11" onClick={() => setClearOpen(false)}>
              Keep them
            </Button>
            <Button
              type="button"
              variant="destructive"
              className="h-11"
              onClick={async () => {
                await clearLocalData();
                setClearOpen(false);
              }}
            >
              Clear
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Offset({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <div className="mt-4">
      <div className="flex items-baseline justify-between">
        <p className="text-sm font-medium">{label}</p>
        <p className="tabular-nums">{value} min</p>
      </div>
      <Slider
        min={0}
        max={90}
        step={5}
        value={[value]}
        onValueChange={(next) => onChange(Array.isArray(next) ? next[0] : next)}
        className="mt-3"
        aria-label={label}
      />
    </div>
  );
}

function DateField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  return (
    <label className="flex flex-col gap-1 text-sm font-medium">
      {label}
      <Input type="date" value={value} onChange={(event) => onChange(event.target.value)} className="h-11" />
    </label>
  );
}
