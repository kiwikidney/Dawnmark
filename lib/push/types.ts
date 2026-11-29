import type { Location, RutSettings, WeekdayIndex } from "@/lib/types";

/** Stronger than Good. A legal-light score at or above this, on a huntable day. */
export const EXCELLENT_LEGAL_SCORE = 80;

/** Cold-front checks look at today and the next three days, not the whole week. */
export const FRONT_LOOKAHEAD_DAYS = 4;

export type AlertLevel = "excellent" | "good";

export type PushPrefs = {
  location: Location;
  minutesBeforeSunrise: number;
  minutesAfterSunset: number;
  rut: RutSettings;
  huntingDays: WeekdayIndex[];
  includeGoodDays: boolean;
  coldFronts: boolean;
};

export type SentAlerts = {
  /** Date → the strongest day-rating already sent. */
  days: Record<string, AlertLevel>;
  /** Date → 1 for a sharp cool-down, 2 for a cold-front push. */
  fronts: Record<string, 1 | 2>;
};

export type PushKeys = {
  p256dh: string;
  auth: string;
};

export type PushSubscriptionRecord = {
  endpoint: string;
  keys: PushKeys;
  prefs: PushPrefs;
  sent: SentAlerts;
  updatedAt: string;
};

export type PushPayload = {
  title: string;
  body: string;
  url: string;
  tag: string;
};

export type DayAlert = PushPayload & {
  kind: "day";
  date: string;
  level: AlertLevel;
};

export type FrontAlert = PushPayload & {
  kind: "front";
  date: string;
  rank: 1 | 2;
};

export const ALERT_RANK: Record<AlertLevel, number> = {
  good: 1,
  excellent: 2,
};
