# Dawnmark

Deer movement during legal shooting light. Built for a hunter based in Stephenville, Texas (Erath County). The week is colored only for the hours you can legally shoot. A full-moon major period at midnight does not turn the day green.

## Features

1. **Hunting area.** Starts at Stephenville (32.22°N, 98.20°W). Search a place, use the phone's location, or drop the pin on the stands map.
2. **Legal shooting light.** Default is 30 minutes before sunrise to 30 minutes after sunset. Both offsets are sliders in Settings. Sun and moon times are computed on the device with `suncalc`, in the area's time zone.
3. **Movement score.** Each hour gets an activity number (including the night) and the day gets a legal-light score. Solunar periods are one input. Weather and rut weigh more on the hunt score. Weather is hourly from [Open-Meteo](https://open-meteo.com/) (no key): temperature, wind speed, gusts, direction, pressure, cloud cover, and precipitation.
4. **Night peaks stay poor.** If the strongest two-hour movement window falls outside legal light, the day is poor and the card says so, for example `Peak movement expected before legal light (5:10 AM to 7:10 AM)` or `Peak movement expected after dark (11:40 PM to 1:40 AM)`.
5. **Seven-day calendar.** Good, fair, or poor, with a one-line reason, the best legal window, and a daylight score.
6. **Day detail.** Hourly movement chart with legal light shaded, solunar periods, sunrise and sunset, moon phase, temperature and wind for the best window, and a plain-language breakdown.
7. **Stands.** Save a stand on an OpenStreetMap / CARTO map with the wind directions that keep your scent off the approach. Each day's best window marks which stands are huntable.
8. **Rut dates.** Pre-rut, peak, and post-rut are editable. Defaults are a typical Erath County season: 20 Oct–5 Nov pre-rut, 6–18 Nov peak, through 8 Dec post-rut.
9. **Hunt log.** Date, time, stand, deer seen, bucks, does, and notes. The entry stores temperature, wind, pressure, cloud, precip, moon, solunar period, rut phase, and the scores so a later model can learn what actually moved deer.
10. **Installable PWA.** Web manifest, 192 and 512 icons, maskable icon, apple touch icon, `standalone` display, safe-area insets, and a service worker. On an iPhone, Share → Add to Home Screen.
11. **Settings and a failed-weather fallback.** If Open-Meteo doesn't answer, Dawnmark shows the last forecast saved on the phone, or a labeled sample week. The moon is still the real one. Theme is dark by default for a stand at dawn, with a light option.

There is no account and no database. Stands, hunts, and settings go through `lib/storage/repository.ts`. The current implementation is `localStorage`. A backend replaces that module, not the screens.

## Stack, and why

- **Next.js (App Router) and TypeScript.** Same shape as the last app, file-based routes, and first-class manifest and icon support.
- **Tailwind CSS and shadcn/ui.** Accessible controls (buttons, dialogs, sliders, inputs) without a second visual language. Type is Outfit for the UI and Fraunces for the name and dates, sized to read in low light.
- **suncalc.** Sunrise, sunset, moonrise, moonset, overhead, and underfoot on the device. No astronomy API, and it still works with no signal.
- **Open-Meteo.** Hourly forecast, no key, CORS open, so the browser can call it directly.
- **Leaflet with OpenStreetMap and CARTO tiles.** Stands on a real map without a token. Dark tiles follow the theme.
- **localStorage behind a repository.** The phone is the database until a sync API is worth it.

## How scoring works

All of the numbers live in [`lib/scoring/model.ts`](lib/scoring/model.ts). Change a weight there and the whole app follows.

Two questions, two scores:

- **Activity** answers "when are deer on their feet?" including the middle of the night. It is mostly solunar timing (moon overhead and underfoot are major periods, about two hours; moonrise and moonset are minor, about one hour), plus a dawn/dusk curve, plus a smaller dose of weather. A period within 90 minutes of sunrise or sunset is boosted. A bright moon shifts movement into the night; a dark moon gives it back to the day. That is what decides *where* the peak sits.
- **Hunt score** answers "how good is a legal sit?" Weather is 42%, rut 28%, solunar 20%, moon phase 10%. Only minutes inside legal light count. Wind of 4–12 mph helps. Above 15 mph hurts, and above 20 mph hurts hard. Gusts are penalized on their own. A drop of 8°F or more from yesterday, and a barometer that is rising after a fall or still falling ahead of a front, both help. Heavy rain and unusually warm air hurt. Very cold air (under about 28°F) shortens movement. Rut phase lifts the day, and peak rut lifts midday specifically.

The day's legal-light score is 65% the best two-hour sit inside shooting hours and 35% the average of all legal light, so one decent half-hour cannot carry a rotten day.

Colors, when the peak is inside legal light:

- **Good** at 68 and up
- **Fair** from 46 to 67
- **Poor** under 46

If the peak is outside legal light, the color is **poor** even when the daylight score is high. The daylight score stays on the card so you can see what you gave up.

Weather compared with "normal" uses a rough Stephenville monthly mean, shifted a little if the pin moves north or south. It is a heuristic, not a climate product.

## Run it

```bash
npm install
npm run dev
```

Open [http://127.0.0.1:3847](http://127.0.0.1:3847).

```bash
npm run check:scoring
```

That checks the night-peak rule and prints the current Stephenville week from live Open-Meteo data.

```bash
npm run build
npm start
```

`npm start` serves the production build, which is what the service worker is meant to sit in front of.

### iPhone home screen

Use Safari. Share → Add to Home Screen. The icon, the standalone window (no Safari chrome), and the status-bar inset come from the manifest, `app/apple-icon.png`, and the `appleWebApp` metadata. The service worker caches navigations and Open-Meteo responses after the first successful load. It does not pretend to be a full offline map pack.

## Suggested next steps

1. **Fit the weights to the hunt log.** The snapshot on each sit is already shaped for it: temperature, wind, pressure, moon, solunar, rut phase, and whether you were in legal light. After a season, raise the factors that show up on days with deer and drop the ones that don't.
2. **Per-stand habits.** Some stands are morning only. A "I hunt this stand at dawn" flag would hide an evening window that the wind likes but you won't sit.
3. **A real offline week.** The service worker keeps the last Open-Meteo response. Pinning the scored week into storage as soon as it loads would make a dead-zone stand open on the same cards, not just the shell.
4. **The evening-before ping.** Once there is a backend, notify the night before a good morning. The repository interface is the seam for that account.
5. **Shooting hours by county.** The 30-minute Texas default is right for Erath County. A small table would matter if the same phone is used on a trip where legal light is a fixed clock time instead of a sunrise offset.
