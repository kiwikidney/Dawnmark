"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import { MovementChart } from "@/components/movement-chart";
import { RatingPill } from "@/components/rating-pill";
import { useForecast } from "@/components/forecast-provider";
import { Button } from "@/components/ui/button";
import { formatInHg, formatMph, formatTemp } from "@/lib/format";
import { getServerSnapshot, getSnapshot, subscribe } from "@/lib/store";
import type { DayForecast } from "@/lib/types";
import { formatTime } from "@/lib/time";
import { compassLabel, windWorks } from "@/lib/wind";

export function ForecastScreen() {
  const app = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const { status, forecast, refresh } = useForecast();
  const zone = forecast?.timezone ?? app.settings.location.timezone;

  return (
    <div className="mx-auto flex max-w-6xl flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="font-heading text-4xl tracking-tight">This week</h1>
          <p className="mt-1 max-w-xl text-muted-foreground">
            Colored for legal shooting light only. If the strongest movement is before dawn or after sunset, the day stays poor.
          </p>
        </div>
        {forecast ? <CountLine days={forecast.days} /> : null}
      </header>

      {forecast?.notice ? (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-dawn/50 bg-dawn/10 px-4 py-3">
          <p className="max-w-2xl text-sm leading-relaxed">{forecast.notice}</p>
          <Button type="button" variant="outline" className="h-11" onClick={refresh}>
            Retry weather
          </Button>
        </div>
      ) : null}

      {status === "loading" || !forecast ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <div key={index} className="h-48 animate-pulse rounded-xl bg-card" />
          ))}
        </div>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 2xl:grid-cols-7">
          {forecast.days.map((day) => (
            <DayCard key={day.date} day={day} timeZone={zone} />
          ))}
        </div>
      )}

      {forecast ? (
        <p className="text-sm text-muted-foreground">
          {sourceLabel(forecast.source)}
          {forecast.fetchedAt
            ? ` · updated ${formatTime(new Date(forecast.fetchedAt), zone)}`
            : ""}
          {" · "}
          {app.settings.minutesBeforeSunrise} min before sunrise to {app.settings.minutesAfterSunset} min after sunset
        </p>
      ) : null}
    </div>
  );
}

function CountLine({ days }: { days: DayForecast[] }) {
  const good = days.filter((day) => day.rating === "good").length;
  const fair = days.filter((day) => day.rating === "fair").length;
  const poor = days.filter((day) => day.rating === "poor").length;
  return (
    <p className="text-sm font-medium tabular-nums">
      <span className="text-good">{good} good</span>
      <span className="text-muted-foreground"> · </span>
      <span className="text-fair">{fair} fair</span>
      <span className="text-muted-foreground"> · </span>
      <span className="text-poor">{poor} poor</span>
    </p>
  );
}

function DayCard({ day, timeZone }: { day: DayForecast; timeZone: string }) {
  const windowText = day.bestLegalWindow
    ? `${formatTime(new Date(day.bestLegalWindow.start), timeZone)}–${formatTime(new Date(day.bestLegalWindow.end), timeZone)}`
    : "No legal window";
  const temp =
    day.tempMinF != null && day.tempMaxF != null
      ? `${formatTemp(day.tempMinF)}–${formatTemp(day.tempMaxF)}`
      : "—";
  return (
    <Link
      href={`/day/${day.date}`}
      className="flex min-h-52 flex-col rounded-xl bg-card p-4 ring-1 ring-foreground/10 transition hover:ring-dawn"
    >
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="font-heading text-2xl leading-none">{day.weekday}</p>
          <p className="mt-1 text-sm text-muted-foreground">{day.monthDay}</p>
        </div>
        <RatingPill rating={day.rating} />
      </div>
      <p className="mt-3 flex-1 text-[0.98rem] leading-snug">{day.reason}</p>
      <div className="mt-4 border-t pt-3">
        <p className="text-xs tracking-wide text-muted-foreground uppercase">Best legal window</p>
        <p className="mt-0.5 font-medium tabular-nums">{windowText}</p>
        <p className="mt-1 text-sm text-muted-foreground tabular-nums">
          Score {day.legalScore} · {temp} · {compassLabel(day.wind.deg)} {formatMph(day.wind.mph)}
        </p>
      </div>
    </Link>
  );
}

export function DayScreen({ date }: { date: string }) {
  const app = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const { status, forecast } = useForecast();
  const zone = forecast?.timezone ?? app.settings.location.timezone;
  const day = forecast?.days.find((item) => item.date === date);

  if (status === "loading" || !forecast) {
    return <div className="mx-auto h-80 max-w-5xl animate-pulse rounded-xl bg-card" />;
  }

  if (!day) {
    return (
      <div className="mx-auto max-w-xl">
        <h1 className="font-heading text-3xl">That day isn&apos;t in this week</h1>
        <p className="mt-2 text-muted-foreground">Dawnmark keeps a 7-day window from today.</p>
        <Link href="/" className="mt-4 inline-flex h-11 items-center font-medium text-dawn">
          Back to the week
        </Link>
      </div>
    );
  }

  const legalWindow = day.bestLegalWindow
    ? `${formatTime(new Date(day.bestLegalWindow.start), zone)}–${formatTime(new Date(day.bestLegalWindow.end), zone)}`
    : "None";
  const huntable = app.stands.map((stand) => ({
    stand,
    works: stand.goodWinds.length > 0 && windWorks(day.wind.deg, stand.goodWinds),
  }));

  return (
    <div className="mx-auto flex max-w-5xl flex-col gap-5">
      <div>
        <Link href="/" className="text-sm text-muted-foreground hover:text-foreground">
          Week
        </Link>
        <div className="mt-2 flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="font-heading text-4xl tracking-tight">
              {day.weekdayLong}, {day.monthDay}
            </h1>
            <p className="mt-1 text-muted-foreground">
              {day.moonName} · {Math.round(day.moonIllumination * 100)}% lit · {rutLabel(day.rutPhase)}
            </p>
          </div>
          <RatingPill rating={day.rating} large />
        </div>
      </div>

      {day.forcedPoor ? (
        <div className="rounded-xl bg-poor px-4 py-4 text-poor-ink">
          <p className="text-lg font-semibold leading-snug">{day.reason}</p>
          <p className="mt-1 text-sm leading-relaxed opacity-90">
            Legal-light score is {day.legalScore}. It does not change the color. Night movement never turns a day green.
          </p>
        </div>
      ) : null}

      <div className="grid gap-3 sm:grid-cols-3">
        <Stat label="Best legal window" value={legalWindow} />
        <Stat
          label="Temp in legal light"
          value={
            day.tempMinF != null && day.tempMaxF != null
              ? `${formatTemp(day.tempMinF)} to ${formatTemp(day.tempMaxF)}`
              : "—"
          }
        />
        <Stat
          label="Wind in that window"
          value={`${compassLabel(day.wind.deg)} ${formatMph(day.wind.mph)}${day.wind.gustMph - day.wind.mph >= 6 ? `, gusts ${formatMph(day.wind.gustMph)}` : ""}`}
        />
      </div>

      <MovementChart day={day} timeZone={zone} />

      <section className="grid gap-4 lg:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)]">
        <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
          <h2 className="font-heading text-2xl">Why this score</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {day.explanations.map((note) => (
              <li key={note.id} className="flex gap-3">
                <span
                  className={
                    note.impact === "positive"
                      ? "mt-1 size-2.5 shrink-0 rounded-full bg-good"
                      : note.impact === "negative"
                        ? "mt-1 size-2.5 shrink-0 rounded-full bg-poor"
                        : "mt-1 size-2.5 shrink-0 rounded-full bg-muted-foreground"
                  }
                  aria-hidden
                />
                <div>
                  <p className="font-medium">{note.title}</p>
                  <p className="text-muted-foreground">{note.detail}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>
        <div className="flex flex-col gap-4">
          <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="font-heading text-2xl">Light and moon</h2>
            <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
              <Pair label="Sunrise" value={formatTime(new Date(day.sunrise), zone)} />
              <Pair label="Sunset" value={formatTime(new Date(day.sunset), zone)} />
              <Pair label="Legal start" value={formatTime(new Date(day.legalStart), zone)} />
              <Pair label="Legal end" value={formatTime(new Date(day.legalEnd), zone)} />
            </dl>
            <ul className="mt-3 flex flex-col gap-1 text-sm text-muted-foreground">
              {day.periods.map((period) => (
                <li key={`${period.label}-${period.center}`}>
                  {period.kind === "major" ? "Major" : "Minor"} · {period.label}{" "}
                  {formatTime(new Date(period.start), zone)}–{formatTime(new Date(period.end), zone)}
                </li>
              ))}
            </ul>
          </div>
          <div className="rounded-xl bg-card p-4 ring-1 ring-foreground/10">
            <h2 className="font-heading text-2xl">Stands for this window</h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Wind {compassLabel(day.wind.deg)} {formatMph(day.wind.mph)}
              {day.hours.find((hour) => hour.inBestLegal)?.pressureHpa
                ? ` · ${formatInHg(day.hours.find((hour) => hour.inBestLegal)!.pressureHpa!)}`
                : ""}
            </p>
            {app.stands.length === 0 ? (
              <p className="mt-3 text-muted-foreground">
                No stands saved.{" "}
                <Link href="/stands" className="text-dawn">
                  Drop some on the map.
                </Link>
              </p>
            ) : (
              <ul className="mt-3 flex flex-col gap-2">
                {huntable.map(({ stand, works }) => (
                  <li key={stand.id} className="flex items-center justify-between gap-3">
                    <span className="font-medium">{stand.name}</span>
                    <span className={works ? "text-sm font-medium text-good" : "text-sm text-muted-foreground"}>
                      {stand.goodWinds.length === 0 ? "Set winds" : works ? "Huntable" : "Wrong wind"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
      <p className="text-xs tracking-wide text-muted-foreground uppercase">{label}</p>
      <p className="mt-1 text-lg font-medium tabular-nums">{value}</p>
    </div>
  );
}

function Pair({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="font-medium tabular-nums">{value}</dd>
    </div>
  );
}

function sourceLabel(source: "live" | "cache" | "demo") {
  if (source === "live") return "Live Open-Meteo forecast";
  if (source === "cache") return "Saved forecast on this phone";
  return "Sample weather";
}

function rutLabel(phase: DayForecast["rutPhase"]) {
  if (phase === "pre") return "Pre-rut";
  if (phase === "peak") return "Peak rut";
  if (phase === "post") return "Post-rut";
  return "Outside rut dates";
}
