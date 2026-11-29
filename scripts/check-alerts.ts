import { defaultSettings, mergeSettings } from "../lib/defaults";
import { locationChanged, pruneSent, selectDayAlerts, selectFrontAlerts } from "../lib/push/alerts";
import { cronAuthorized } from "../lib/push/cron";
import { EXCELLENT_LEGAL_SCORE } from "../lib/push/types";
import { classifyPressure, SCORE_THRESHOLDS, WEATHER_FRONT } from "../lib/scoring/model";
import type { DayForecast, WeatherHour, WeekdayIndex } from "../lib/types";
import { weekdayIndex } from "../lib/time";

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error("FAIL", message);
    process.exitCode = 1;
  } else {
    console.log("ok", message);
  }
}

const HUNT: WeekdayIndex[] = [0, 5, 6];
const ZONE = "America/Chicago";
// Thursday 26 Nov 2026, 6:00 PM CST.
const NOW = new Date("2026-11-27T00:00:00.000Z");
const OPEN = "2026-11-30T23:00:00.000Z";

function day(partial: Partial<DayForecast> & Pick<DayForecast, "date" | "rating" | "legalScore">): DayForecast {
  return {
    weekday: "Thu",
    weekdayLong: "Thursday",
    monthDay: "Nov 26",
    forcedPoor: false,
    reason: "Cold front and major period in legal light",
    sunrise: OPEN,
    sunset: OPEN,
    legalStart: OPEN,
    legalEnd: OPEN,
    bestLegalWindow: {
      start: "2026-11-27T12:40:00.000Z",
      end: "2026-11-27T14:40:00.000Z",
      center: "2026-11-27T13:40:00.000Z",
      score: partial.legalScore,
      inLegalLight: true,
    },
    peakWindow: {
      start: OPEN,
      end: OPEN,
      center: OPEN,
      score: 70,
      inLegalLight: true,
    },
    moonPhase: 0.5,
    moonIllumination: 1,
    moonName: "Full moon",
    rutPhase: "post",
    periods: [],
    hours: [],
    explanations: [],
    wind: { deg: 0, mph: 8, gustMph: 12, shifting: false },
    tempMinF: 40,
    tempMaxF: 55,
    precipIn: 0,
    ...partial,
  };
}

function hour(time: string, tempF: number, pressureHpa: number): WeatherHour {
  return {
    time,
    tempF,
    windMph: 8,
    gustMph: 12,
    windFromDeg: 320,
    pressureHpa,
    cloudPct: 40,
    precipIn: 0,
  };
}

const sunday = day({
  date: "2026-11-29",
  weekday: "Sun",
  weekdayLong: "Sunday",
  monthDay: "Nov 29",
  rating: "good",
  legalScore: EXCELLENT_LEGAL_SCORE,
});
const saturdayGood = day({
  date: "2026-11-28",
  weekday: "Sat",
  weekdayLong: "Saturday",
  monthDay: "Nov 28",
  rating: "good",
  legalScore: SCORE_THRESHOLDS.good,
});
const wednesday = day({
  date: "2026-12-02",
  weekday: "Wed",
  weekdayLong: "Wednesday",
  monthDay: "Dec 2",
  rating: "good",
  legalScore: 90,
});
const forced = day({
  date: "2026-11-29",
  weekdayLong: "Sunday",
  monthDay: "Nov 29",
  rating: "poor",
  forcedPoor: true,
  legalScore: 88,
  reason: "Peak movement expected after dark (11:40 PM to 1:40 AM)",
});

const week = [sunday, saturdayGood, wednesday];

const excellent = selectDayAlerts({
  days: week,
  timeZone: ZONE,
  huntingDays: HUNT,
  includeGoodDays: false,
  previously: {},
  now: NOW,
});
assert(excellent.length === 1 && excellent[0].date === "2026-11-29", "excellent Sunday alerts, Wednesday does not");
assert(excellent[0].title.startsWith("Excellent"), "title carries the Excellent rating");
assert(excellent[0].body.includes("Cold front and major period"), "body carries the one-line reason");
assert(excellent[0].body.includes("Best legal sit"), "body carries the sit window");
assert(excellent[0].url === "/day/2026-11-29", "alert opens that day");

const withGood = selectDayAlerts({
  days: week,
  timeZone: ZONE,
  huntingDays: HUNT,
  includeGoodDays: true,
  previously: {},
  now: NOW,
});
assert(
  withGood.map((item) => item.date).join(",") === "2026-11-29,2026-11-28",
  "Good days are included only when asked",
);

const again = selectDayAlerts({
  days: week,
  timeZone: ZONE,
  huntingDays: HUNT,
  includeGoodDays: false,
  previously: { "2026-11-29": "excellent" },
  now: NOW,
});
assert(again.length === 0, "the same Excellent day is not sent twice");

const upgraded = selectDayAlerts({
  days: [sunday],
  timeZone: ZONE,
  huntingDays: HUNT,
  includeGoodDays: false,
  previously: { "2026-11-29": "good" },
  now: NOW,
});
assert(upgraded.length === 1 && upgraded[0].level === "excellent", "Good to Excellent sends again");

const downgraded = selectDayAlerts({
  days: [saturdayGood],
  timeZone: ZONE,
  huntingDays: HUNT,
  includeGoodDays: true,
  previously: { "2026-11-28": "excellent" },
  now: NOW,
});
assert(downgraded.length === 0, "a weaker rating does not send again");

const closed = selectDayAlerts({
  days: [{ ...sunday, legalEnd: "2026-11-26T22:00:00.000Z" }],
  timeZone: ZONE,
  huntingDays: HUNT,
  includeGoodDays: false,
  previously: {},
  now: NOW,
});
assert(closed.length === 0, "a hunting day whose legal light has ended does not alert");

const night = selectDayAlerts({
  days: [forced],
  timeZone: ZONE,
  huntingDays: HUNT,
  includeGoodDays: true,
  previously: {},
  now: NOW,
});
assert(night.length === 0, "a forced-poor night peak is not an Excellent day");

const fridayFront = selectFrontAlerts({
  days: [
    day({ date: "2026-11-27", weekdayLong: "Friday", monthDay: "Nov 27", rating: "fair", legalScore: 60 }),
  ],
  hours: [
    hour("2026-11-26T03:00", 60, 1012),
    hour("2026-11-26T06:00", 58, 1010),
    hour("2026-11-27T03:00", 48, 1006),
    hour("2026-11-27T06:00", 40, 1000),
  ],
  timeZone: ZONE,
  huntingDays: HUNT,
  previously: {},
  now: NOW,
});
assert(fridayFront.length === 1 && fridayFront[0].rank === 2, "18° drop with a falling barometer is a cold front");
assert(fridayFront[0].body.includes("Friday is a hunting day"), "front copy names the hunting day");
assert(fridayFront[0].body.includes("Best legal sit"), "front copy includes the sit when light remains");

const repeatFront = selectFrontAlerts({
  days: [day({ date: "2026-11-27", weekdayLong: "Friday", monthDay: "Nov 27", rating: "fair", legalScore: 60 })],
  hours: [
    hour("2026-11-26T06:00", 58, 1010),
    hour("2026-11-27T03:00", 48, 1006),
    hour("2026-11-27T06:00", 40, 1000),
  ],
  timeZone: ZONE,
  huntingDays: HUNT,
  previously: { "2026-11-27": 2 },
  now: NOW,
});
assert(repeatFront.length === 0, "the same cold front is not sent twice");

const stronger = selectFrontAlerts({
  days: [day({ date: "2026-11-27", weekdayLong: "Friday", monthDay: "Nov 27", rating: "fair", legalScore: 60 })],
  hours: [
    hour("2026-11-26T06:00", 58, 1010),
    hour("2026-11-27T03:00", 48, 1006),
    hour("2026-11-27T06:00", 40, 1000),
  ],
  timeZone: ZONE,
  huntingDays: HUNT,
  previously: { "2026-11-27": 1 },
  now: NOW,
});
assert(stronger.length === 1 && stronger[0].rank === 2, "a cool-down that becomes a cold front sends again");

const tuesday = selectFrontAlerts({
  days: [day({ date: "2026-11-24", weekdayLong: "Tuesday", monthDay: "Nov 24", rating: "fair", legalScore: 50 })],
  hours: [
    hour("2026-11-23T06:00", 60, 1016),
    hour("2026-11-24T03:00", 50, 1008),
    hour("2026-11-24T06:00", 42, 1002),
  ],
  timeZone: ZONE,
  huntingDays: HUNT,
  previously: {},
  now: new Date("2026-11-24T00:00:00.000Z"),
});
assert(tuesday.length === 0, "a midweek front that is not the day before a hunt stays quiet");

const dayBefore = selectFrontAlerts({
  days: [
    day({
      date: "2026-11-26",
      weekdayLong: "Thursday",
      monthDay: "Nov 26",
      rating: "fair",
      legalScore: 55,
      legalEnd: "2026-11-26T23:30:00.000Z",
    }),
    day({ date: "2026-11-27", weekdayLong: "Friday", monthDay: "Nov 27", rating: "fair", legalScore: 60 }),
  ],
  hours: [
    hour("2026-11-25T06:00", 62, 1018),
    hour("2026-11-26T03:00", 55, 1010),
    hour("2026-11-26T06:00", 48, 1004),
  ],
  timeZone: ZONE,
  huntingDays: HUNT,
  previously: {},
  now: NOW,
});
assert(
  dayBefore.length === 1 && dayBefore[0].date === "2026-11-26" && dayBefore[0].body.includes("day before Friday"),
  "a front the evening before a hunting day still sends",
);

const mild = selectFrontAlerts({
  days: [day({ date: "2026-11-27", weekdayLong: "Friday", monthDay: "Nov 27", rating: "fair", legalScore: 60 })],
  hours: [hour("2026-11-26T06:00", 50, 1013), hour("2026-11-27T06:00", 41, 1012.5)],
  timeZone: ZONE,
  huntingDays: HUNT,
  previously: {},
  now: NOW,
});
assert(mild.length === 0, "a 9° drop without a real pressure change is not an alert");

const coolDown = selectFrontAlerts({
  days: [day({ date: "2026-11-27", weekdayLong: "Friday", monthDay: "Nov 27", rating: "fair", legalScore: 60 })],
  hours: [
    hour("2026-11-26T06:00", 55, 1016),
    hour("2026-11-27T03:00", 50, 1014),
    hour("2026-11-27T06:00", 45, 1010),
  ],
  timeZone: ZONE,
  huntingDays: HUNT,
  previously: {},
  now: NOW,
});
assert(coolDown.length === 1 && coolDown[0].rank === 1, "a 10° drop with a falling barometer is the lesser alert");

assert(weekdayIndex("2026-11-29", ZONE) === 0, "Nov 29 2026 is Sunday in Chicago");
assert(new Set(defaultSettings().huntingDays).size === 3, "three default hunting days");
assert([0, 5, 6].every((day) => defaultSettings().huntingDays.includes(day as WeekdayIndex)), "defaults are Fri Sat Sun");
assert(mergeSettings({}).notifyIncludeGood === false, "Good days default off");
assert(mergeSettings({}).notifyColdFronts === true, "cold fronts default on");
assert(mergeSettings({ huntingDays: [] }).huntingDays.length === 0, "an explicit empty hunting week is kept");
assert(mergeSettings({ notifyIncludeGood: true }).notifyIncludeGood === true, "Good days can be turned on");

assert(classifyPressure(1.2, -4) === "post-front", "post-front pressure matches the scorer");
assert(classifyPressure(-1.5, -1) === "falling", "a falling barometer matches the scorer");
assert(classifyPressure(0.2, -1) === null, "a small wobble is not a pressure change");
assert(WEATHER_FRONT.coldFrontDropF === 14 && WEATHER_FRONT.notableDropF === 8, "front cutoffs stay on the model");

assert(locationChanged(
  { name: "A", latitude: 32.22, longitude: -98.2, timezone: ZONE },
  { name: "B", latitude: 33, longitude: -98.2, timezone: ZONE },
), "a moved pin resets alert memory");
assert(!locationChanged(
  { name: "A", latitude: 32.22, longitude: -98.2, timezone: ZONE },
  { name: "A", latitude: 32.24, longitude: -98.21, timezone: ZONE },
), "a small pin nudge keeps alert memory");

const pruned = pruneSent({ "2026-10-01": "excellent" as const, "2026-11-20": "good" as const }, "2026-11-26", ZONE);
assert(pruned["2026-11-20"] === "good" && !pruned["2026-10-01"], "alert memory drops days older than two weeks");

process.env.CRON_SECRET = "test-secret";
assert(cronAuthorized("Bearer test-secret"), "cron accepts the bearer secret");
assert(!cronAuthorized("Bearer test-secret-nope"), "cron rejects a different secret of another length");
assert(!cronAuthorized("Bearer wrong-secret"), "cron rejects the wrong secret");
assert(!cronAuthorized(null), "cron rejects a missing header");
delete process.env.CRON_SECRET;
assert(!cronAuthorized("Bearer test-secret"), "cron rejects every caller when the secret is unset");
