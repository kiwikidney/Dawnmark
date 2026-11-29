"use client";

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
import { formatInHg, formatMph, formatTemp } from "@/lib/format";
import { buildSnapshot } from "@/lib/snapshot";
import { deleteHunt, getServerSnapshot, getSnapshot, saveHunt, subscribe } from "@/lib/store";
import type { Hunt } from "@/lib/types";
import { formatLongDate, isoDateInZone, parseISODate, partsInZone, zonedTimeToUtc } from "@/lib/time";
import { compassLabel } from "@/lib/wind";

export function HuntLogScreen() {
  const app = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const { forecast } = useForecast();
  const [open, setOpen] = useState(false);
  const zone = forecast?.timezone ?? app.settings.location.timezone;
  const now = new Date();
  const parts = partsInZone(now, zone);
  const [date, setDate] = useState(isoDateInZone(now, zone));
  const [time, setTime] = useState(`${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}`);
  const [standId, setStandId] = useState<string>("");
  const [deerSeen, setDeerSeen] = useState(0);
  const [bucks, setBucks] = useState(0);
  const [does, setDoes] = useState(0);
  const [notes, setNotes] = useState("");

  const preview = useMemo(
    () => buildSnapshot(date, time, app.settings, forecast),
    [date, time, app.settings, forecast],
  );

  const hunts = [...app.hunts].sort((a, b) => `${b.date}T${b.time}`.localeCompare(`${a.date}T${a.time}`));

  async function save() {
    const stand = app.stands.find((item) => item.id === standId) ?? null;
    const seen = Math.max(deerSeen, bucks + does);
    const hunt: Hunt = {
      id: crypto.randomUUID(),
      date,
      time,
      standId: stand?.id ?? null,
      standName: stand?.name ?? null,
      deerSeen: seen,
      bucks,
      does,
      notes: notes.trim(),
      createdAt: new Date().toISOString(),
      snapshot: buildSnapshot(date, time, app.settings, forecast),
    };
    await saveHunt(hunt);
    setOpen(false);
    setDeerSeen(0);
    setBucks(0);
    setDoes(0);
    setNotes("");
  }

  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-4">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-4xl tracking-tight">Hunt log</h1>
          <p className="mt-1 text-muted-foreground">
            Each sit keeps the weather, moon, and score from that hour so you can later see what actually moved deer.
          </p>
        </div>
        <Button type="button" className="h-11" onClick={() => setOpen(true)}>
          Log a sit
        </Button>
      </header>

      {hunts.length === 0 ? (
        <div className="rounded-xl border border-dashed px-4 py-10 text-center">
          <p className="font-heading text-2xl">Nothing logged yet</p>
          <p className="mx-auto mt-2 max-w-md text-muted-foreground">
            After a sit, write down what you saw. Dawnmark attaches the wind, temperature, pressure, and moon for you.
          </p>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {hunts.map((hunt) => (
            <li key={hunt.id} className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-heading text-xl">
                    {formatLongDate(zonedTimeToUtc({ ...parseISODate(hunt.date), hour: 12, minute: 0 }, zone), zone)}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {formatClock(hunt.time)} · {hunt.standName ?? "No stand"}
                  </p>
                </div>
                <Button type="button" variant="ghost" className="h-10" onClick={() => deleteHunt(hunt.id)}>
                  Delete
                </Button>
              </div>
              <p className="mt-3 text-lg">
                {hunt.deerSeen} deer · {hunt.bucks} buck{hunt.bucks === 1 ? "" : "s"} · {hunt.does} doe
                {hunt.does === 1 ? "" : "s"}
              </p>
              {hunt.notes ? <p className="mt-1 text-muted-foreground">{hunt.notes}</p> : null}
              <p className="mt-3 text-sm text-muted-foreground">{snapshotLine(hunt)}</p>
            </li>
          ))}
        </ul>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-heading text-xl">Log a sit</DialogTitle>
            <DialogDescription>Weather and moon are saved with the entry. You can edit the counts before you save.</DialogDescription>
          </DialogHeader>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1 text-sm font-medium">
              Date
              <Input type="date" value={date} onChange={(event) => setDate(event.target.value)} className="h-11" />
            </label>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Time
              <Input type="time" value={time} onChange={(event) => setTime(event.target.value)} className="h-11" />
            </label>
          </div>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Stand
            <select
              value={standId}
              onChange={(event) => setStandId(event.target.value)}
              className="h-11 rounded-lg border bg-transparent px-3"
            >
              <option value="">No stand</option>
              {app.stands.map((stand) => (
                <option key={stand.id} value={stand.id}>
                  {stand.name}
                </option>
              ))}
            </select>
          </label>
          <div className="grid grid-cols-3 gap-2">
            <Stepper label="Deer seen" value={deerSeen} onChange={setDeerSeen} />
            <Stepper label="Bucks" value={bucks} onChange={setBucks} />
            <Stepper label="Does" value={does} onChange={setDoes} />
          </div>
          <label className="flex flex-col gap-1 text-sm font-medium">
            Notes
            <Textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Two does at the edge, buck stayed in the creek bottom" />
          </label>
          <p className="rounded-lg bg-muted px-3 py-2 text-sm">{previewLine(preview)}</p>
          <DialogFooter className="bg-transparent">
            <Button type="button" className="h-11" onClick={save}>
              Save sit
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function Stepper({ label, value, onChange }: { label: string; value: number; onChange: (value: number) => void }) {
  return (
    <div className="rounded-lg bg-muted p-2 text-center">
      <p className="text-xs text-muted-foreground">{label}</p>
      <div className="mt-1 flex items-center justify-between gap-1">
        <button type="button" className="size-9 rounded-md bg-background text-lg" onClick={() => onChange(Math.max(0, value - 1))} aria-label={`Fewer ${label}`}>
          −
        </button>
        <span className="font-heading text-2xl tabular-nums">{value}</span>
        <button type="button" className="size-9 rounded-md bg-background text-lg" onClick={() => onChange(value + 1)} aria-label={`More ${label}`}>
          +
        </button>
      </div>
    </div>
  );
}

function formatClock(time: string) {
  const [hourText, minuteText] = time.split(":");
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const suffix = hour >= 12 ? "PM" : "AM";
  const hour12 = hour % 12 || 12;
  return `${hour12}:${String(minute).padStart(2, "0")} ${suffix}`;
}

function snapshotLine(hunt: Hunt) {
  const snap = hunt.snapshot;
  const bits = [];
  if (snap.temperatureF != null) bits.push(formatTemp(snap.temperatureF));
  if (snap.windMph != null && snap.windDirectionDeg != null) {
    bits.push(`${compassLabel(snap.windDirectionDeg)} ${formatMph(snap.windMph)}`);
  }
  if (snap.pressureHpa != null) bits.push(formatInHg(snap.pressureHpa));
  if (snap.moonName) bits.push(snap.moonName);
  bits.push(snap.solunar === "none" ? "No solunar period" : `${snap.solunar} period`);
  bits.push(snap.inLegalLight ? "In legal light" : "Outside legal light");
  return bits.join(" · ");
}

function previewLine(snap: Hunt["snapshot"]) {
  if (snap.temperatureF == null) {
    return `${snap.moonName ?? "Moon"} will be saved. Weather for that hour isn't in the current forecast.`;
  }
  const wind =
    snap.windMph != null && snap.windDirectionDeg != null
      ? `${compassLabel(snap.windDirectionDeg)} ${formatMph(snap.windMph)}`
      : "wind unknown";
  const pressure = snap.pressureHpa != null ? formatInHg(snap.pressureHpa) : "pressure unknown";
  return `Will attach ${formatTemp(snap.temperatureF)}, ${wind}, ${pressure}, ${snap.moonName ?? "moon"}.`;
}
