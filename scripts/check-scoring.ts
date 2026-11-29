import { defaultSettings } from "../lib/defaults";
import { decideRating, scoreWeather, buildForecast, SCORE_THRESHOLDS } from "../lib/scoring/model";
import { fetchOpenMeteo } from "../lib/weather/open-meteo";
import { formatTime } from "../lib/time";

function assert(condition: boolean, message: string) {
  if (!condition) {
    console.error("FAIL", message);
    process.exitCode = 1;
  } else {
    console.log("ok", message);
  }
}

const calm = scoreWeather({
  tempF: 46,
  normalF: 52,
  temp24hAgo: 58,
  windMph: 7,
  gustMph: 11,
  windFromDeg: 320,
  pressureHpa: 1020,
  pressureDelta3h: 1.2,
  pressureDelta24h: -4,
  precipIn: 0,
  cloudPct: 40,
});
const gale = scoreWeather({
  tempF: 70,
  normalF: 54,
  temp24hAgo: 60,
  windMph: 28,
  gustMph: 46,
  windFromDeg: 180,
  pressureHpa: 1004,
  pressureDelta3h: -0.2,
  pressureDelta24h: -1,
  precipIn: 0.12,
  cloudPct: 100,
});

assert(calm.score > gale.score + 25, `calm weather (${calm.score}) beats a gale (${gale.score})`);
assert(decideRating(80, false) === "poor", "night peak forces poor even when legal score is 80");
assert(decideRating(SCORE_THRESHOLDS.good, true) === "good", "legal peak at the good line is good");
assert(decideRating(SCORE_THRESHOLDS.fair, true) === "fair", "legal peak at the fair line is fair");
assert(decideRating(SCORE_THRESHOLDS.fair - 1, true) === "poor", "just under fair is poor");

async function main() {
const settings = defaultSettings();
const weather = await fetchOpenMeteo(settings.location);
const days = buildForecast({
  timeZone: weather.timezone,
  latitude: settings.location.latitude,
  longitude: settings.location.longitude,
  minutesBeforeSunrise: settings.minutesBeforeSunrise,
  minutesAfterSunset: settings.minutesAfterSunset,
  rut: settings.rut,
  hours: weather.hours,
});

console.log("\nStephenville week\n");
for (const day of days) {
  const peak = `${formatTime(new Date(day.peakWindow.start), weather.timezone)}–${formatTime(new Date(day.peakWindow.end), weather.timezone)}`;
  const legal = day.bestLegalWindow
    ? `${formatTime(new Date(day.bestLegalWindow.start), weather.timezone)}–${formatTime(new Date(day.bestLegalWindow.end), weather.timezone)}`
    : "none";
  console.log(
    `${day.date} ${day.rating.toUpperCase()}${day.forcedPoor ? " FORCED" : ""} legal ${day.legalScore} peak ${peak} best ${legal}`,
  );
  console.log(`  ${day.reason}`);
  console.log(
    `  ${day.moonName} ${Math.round(day.moonIllumination * 100)}% rut ${day.rutPhase} wind ${Math.round(day.wind.mph)} ${day.wind.deg.toFixed(0)}° temp ${day.tempMinF?.toFixed(0)}–${day.tempMaxF?.toFixed(0)}`,
  );
}

const forced = days.filter((day) => day.forcedPoor);
assert(forced.length > 0, "at least one day is poor because the peak is outside legal light");
assert(
  forced.every((day) => /Peak movement expected (after dark|before legal light|outside legal)/.test(day.reason)),
  "forced days use the after-dark / before-light note",
);
const rated = new Set(days.map((day) => day.rating));
assert(rated.size >= 2, `week is not a single color (saw ${[...rated].join(", ")})`);
}

main();
