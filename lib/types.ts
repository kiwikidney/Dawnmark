export type Rating = "good" | "fair" | "poor";

export type SolunarKind = "major" | "minor" | "none";

export type RutPhase = "off" | "pre" | "peak" | "post";

export type Impact = "positive" | "negative" | "neutral";

export type WeatherSource = "live" | "cache" | "demo";

export type CompassId = "N" | "NE" | "E" | "SE" | "S" | "SW" | "W" | "NW";

export type ThemeChoice = "dark" | "light";

/** 0 is Sunday, matching `Date` and the hunting-area calendar. */
export type WeekdayIndex = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type Location = {
  name: string;
  latitude: number;
  longitude: number;
  timezone: string;
};

export type RutSettings = {
  /** Inclusive start of pre-rut, YYYY-MM-DD in the hunting area. */
  preStart: string;
  peakStart: string;
  peakEnd: string;
  /** Inclusive end of post-rut. */
  postEnd: string;
};

export type Settings = {
  location: Location;
  /** Minutes before sunrise that legal light starts. Texas default is 30. */
  minutesBeforeSunrise: number;
  /** Minutes after sunset that legal light ends. Texas default is 30. */
  minutesAfterSunset: number;
  rut: RutSettings;
  theme: ThemeChoice;
  /**
   * Weekdays Luke can hunt. Alerts for a strong day fire only on these.
   * Default is Friday, Saturday, and Sunday.
   */
  huntingDays: WeekdayIndex[];
  /** Also notify for Good days. Excellent days always notify. Default off. */
  notifyIncludeGood: boolean;
  /** Cold-front and sharp cool-down alerts. Default on. */
  notifyColdFronts: boolean;
};

export type Stand = {
  id: string;
  name: string;
  latitude: number;
  longitude: number;
  /** Wind directions the stand can hunt. Meteorological: the direction the wind comes FROM. */
  goodWinds: CompassId[];
  notes: string;
  createdAt: string;
};

/** Frozen conditions stored with a hunt so a later model can learn from real sits. */
export type FactorSnapshot = {
  temperatureF: number | null;
  windMph: number | null;
  windGustMph: number | null;
  windDirectionDeg: number | null;
  pressureHpa: number | null;
  cloudCoverPct: number | null;
  precipIn: number | null;
  moonPhase: number | null;
  moonIllumination: number | null;
  moonName: string | null;
  solunar: SolunarKind;
  rutPhase: RutPhase;
  inLegalLight: boolean;
  hourActivity: number | null;
  legalScore: number | null;
  rating: Rating | null;
  forcedPoor: boolean;
  weatherSource: WeatherSource | "none";
};

export type Hunt = {
  id: string;
  date: string;
  time: string;
  standId: string | null;
  standName: string | null;
  deerSeen: number;
  bucks: number;
  does: number;
  notes: string;
  createdAt: string;
  snapshot: FactorSnapshot;
};

export type WeatherHour = {
  /** Local time at the hunting area, "YYYY-MM-DDTHH:mm", no offset. */
  time: string;
  tempF: number;
  windMph: number;
  gustMph: number;
  windFromDeg: number;
  pressureHpa: number;
  cloudPct: number;
  precipIn: number;
};

export type TimedWindow = {
  start: string;
  end: string;
  center: string;
  /** Activity score for the peak window, hunt score for the legal window. */
  score: number;
  inLegalLight: boolean;
};

export type SolunarPeriod = {
  kind: "major" | "minor";
  label: "Overhead" | "Underfoot" | "Moonrise" | "Moonset";
  start: string;
  end: string;
  center: string;
};

export type Explanation = {
  id: string;
  title: string;
  detail: string;
  impact: Impact;
};

export type HourPoint = {
  time: string;
  hour: number;
  /** 0–100 movement likelihood, including hours you cannot legally hunt. */
  activity: number;
  inLegalLight: boolean;
  inPeak: boolean;
  inBestLegal: boolean;
  solunar: SolunarKind;
  tempF: number | null;
  windMph: number | null;
  gustMph: number | null;
  windFromDeg: number | null;
  pressureHpa: number | null;
  cloudPct: number | null;
  precipIn: number | null;
};

export type DayWind = {
  deg: number;
  mph: number;
  gustMph: number;
  shifting: boolean;
};

export type DayForecast = {
  date: string;
  weekday: string;
  weekdayLong: string;
  monthDay: string;
  rating: Rating;
  /** True when the strongest movement window is outside legal shooting hours. */
  forcedPoor: boolean;
  reason: string;
  legalScore: number;
  sunrise: string;
  sunset: string;
  legalStart: string;
  legalEnd: string;
  bestLegalWindow: TimedWindow | null;
  peakWindow: TimedWindow;
  moonPhase: number;
  moonIllumination: number;
  moonName: string;
  rutPhase: RutPhase;
  periods: SolunarPeriod[];
  hours: HourPoint[];
  explanations: Explanation[];
  wind: DayWind;
  tempMinF: number | null;
  tempMaxF: number | null;
  precipIn: number;
};

export type Forecast = {
  days: DayForecast[];
  source: WeatherSource;
  fetchedAt: string | null;
  timezone: string;
  notice: string | null;
};
