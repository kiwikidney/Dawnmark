import { moonDay, sunClock } from "../lib/astro";
import { addDaysISO, formatTime, isoDateInZone } from "../lib/time";

const tz = "America/Chicago";
const lat = 32.22;
const lng = -98.2;
const today = isoDateInZone(new Date(), tz);

for (let i = 0; i < 8; i++) {
  const iso = addDaysISO(today, i, tz);
  const sun = sunClock(iso, tz, lat, lng);
  const moon = moonDay(iso, tz, lat, lng);
  const events = moon.events
    .map((event) => `${event.label} ${formatTime(event.center, tz)}`)
    .join(", ");
  console.log(
    `${iso} rise ${formatTime(sun.sunrise, tz)} set ${formatTime(sun.sunset, tz)} | ${moon.name} ${(moon.illumination * 100).toFixed(0)}% | ${events}`,
  );
}
