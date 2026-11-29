"use client";

import type { DayForecast } from "@/lib/types";
import { formatHourTick, formatTime } from "@/lib/time";

export function MovementChart({ day, timeZone }: { day: DayForecast; timeZone: string }) {
  const width = 720;
  const height = 196;
  const padL = 4;
  const padR = 4;
  const padT = 12;
  const padB = 28;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const dayStart = new Date(day.hours[0]?.time ?? day.sunrise).getTime();
  const dayEnd = dayStart + 24 * 60 * 60 * 1000;
  const xAt = (iso: string) => padL + ((new Date(iso).getTime() - dayStart) / (dayEnd - dayStart)) * innerW;
  const legalX = xAt(day.legalStart);
  const legalW = Math.max(0, xAt(day.legalEnd) - legalX);
  const barW = innerW / 24 - 3;

  const summary = day.forcedPoor
    ? `${day.reason}. Legal light is shaded.`
    : `Movement through the day. Legal light is shaded. Best sit ${formatTime(new Date(day.bestLegalWindow?.start ?? day.legalStart), timeZone)} to ${formatTime(new Date(day.bestLegalWindow?.end ?? day.legalEnd), timeZone)}.`;

  return (
    <figure className="rounded-xl bg-card p-3 ring-1 ring-foreground/10">
      <figcaption className="mb-2 flex flex-wrap items-baseline justify-between gap-2 px-1">
        <span className="font-heading text-lg">Movement through the day</span>
        <span className="text-sm text-muted-foreground">Shaded band is legal light</span>
      </figcaption>
      <svg viewBox={`0 0 ${width} ${height}`} className="h-auto w-full" role="img" aria-label={summary}>
        <rect x={legalX} y={padT} width={legalW} height={innerH} fill="var(--legal-wash)" rx="6" />
        {day.hours.map((hour) => {
          const barH = Math.max(2, (hour.activity / 100) * innerH);
          const x = padL + (hour.hour / 24) * innerW + 1.5;
          const y = padT + innerH - barH;
          const fill = barFill(hour);
          return <rect key={hour.hour} x={x} y={y} width={barW} height={barH} rx="2" fill={fill} />;
        })}
        <line
          x1={xAt(day.sunrise)}
          x2={xAt(day.sunrise)}
          y1={padT}
          y2={padT + innerH}
          stroke="var(--dawn)"
          strokeDasharray="3 3"
          strokeWidth="1.5"
        />
        <line
          x1={xAt(day.sunset)}
          x2={xAt(day.sunset)}
          y1={padT}
          y2={padT + innerH}
          stroke="var(--dawn)"
          strokeDasharray="3 3"
          strokeWidth="1.5"
        />
        {[0, 6, 12, 18].map((hour) => {
          const point = day.hours[hour];
          if (!point) return null;
          return (
            <text
              key={hour}
              x={padL + ((hour + 0.5) / 24) * innerW}
              y={height - 8}
              textAnchor="middle"
              fill="currentColor"
              fontSize="13"
              opacity="0.75"
            >
              {formatHourTick(new Date(point.time), timeZone).replace(" ", "")}
            </text>
          );
        })}
      </svg>
      <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 px-1 text-sm text-muted-foreground">
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-dawn" /> Best legal window
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm" style={{ background: "var(--night-bar)" }} /> Outside legal light
        </li>
        <li className="flex items-center gap-1.5">
          <span className="size-2.5 rounded-sm bg-poor" /> Peak outside legal light
        </li>
      </ul>
    </figure>
  );
}

function barFill(hour: { inPeak: boolean; inLegalLight: boolean; inBestLegal: boolean }) {
  if (hour.inPeak && !hour.inLegalLight) return "var(--poor)";
  if (hour.inBestLegal) return "var(--dawn)";
  if (hour.inLegalLight) return "color-mix(in oklch, var(--dawn) 55%, var(--night-bar))";
  return "var(--night-bar)";
}
