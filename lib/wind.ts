import type { CompassId } from "@/lib/types";

export const COMPASS: { id: CompassId; deg: number; label: string }[] = [
  { id: "N", deg: 0, label: "North" },
  { id: "NE", deg: 45, label: "Northeast" },
  { id: "E", deg: 90, label: "East" },
  { id: "SE", deg: 135, label: "Southeast" },
  { id: "S", deg: 180, label: "South" },
  { id: "SW", deg: 225, label: "Southwest" },
  { id: "W", deg: 270, label: "West" },
  { id: "NW", deg: 315, label: "Northwest" },
];

/** A stand "works" when the forecast wind is within this many degrees of a saved direction. */
export const WIND_MATCH_DEGREES = 32;

const SIXTEEN = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

export function angularDistance(a: number, b: number): number {
  const raw = Math.abs(a - b) % 360;
  return raw > 180 ? 360 - raw : raw;
}

export function compassLabel(deg: number): string {
  const index = Math.round(deg / 22.5) % 16;
  return SIXTEEN[index] ?? "N";
}

export function averageWind(samples: { deg: number; mph: number }[]): { deg: number; mph: number } {
  if (samples.length === 0) return { deg: 0, mph: 0 };
  let x = 0;
  let y = 0;
  let speed = 0;
  for (const sample of samples) {
    const rad = (sample.deg * Math.PI) / 180;
    const weight = Math.max(sample.mph, 0.5);
    x += Math.cos(rad) * weight;
    y += Math.sin(rad) * weight;
    speed += sample.mph;
  }
  const deg = (Math.atan2(y, x) * 180) / Math.PI;
  return { deg: (deg + 360) % 360, mph: speed / samples.length };
}

export function windWorks(fromDeg: number, goodWinds: CompassId[]): boolean {
  return goodWinds.some((id) => {
    const point = COMPASS.find((item) => item.id === id);
    return point ? angularDistance(fromDeg, point.deg) <= WIND_MATCH_DEGREES : false;
  });
}

export function windSpread(degs: number[]): number {
  if (degs.length < 2) return 0;
  let max = 0;
  for (let i = 0; i < degs.length; i++) {
    for (let j = i + 1; j < degs.length; j++) {
      max = Math.max(max, angularDistance(degs[i], degs[j]));
    }
  }
  return max;
}
