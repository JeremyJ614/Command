# Build status

## Phases
1. Foundation and go-live: DONE (theme, fonts, branding, icon, Storm Diamonds menu, PIN lock, PWA)
2. Map and studio engine: DONE (9 maps + 3D terrain, Mapbox capped at 10,000/month then MapLibre, location checkboxes, both sizes, on-phone export)
3. First new screen: 3D wind video: DONE (broadcast look from the Weather Center, `src/studio/broadcast.ts`: reuse it for every video and graphic)
4. Background rendering (GitHub runners), Ready alerts, Gallery, templates, Morning Pack: DONE. Taps render on Modal: 32 cores, the film drawn in 8 pieces and joined (Modal GPUs need a payment card on the account, so renders stay on CPU).
5. Sections, reorder, rename, color controls, templates: DONE
6. SPC Outlook, Severe Probability, Warnings Watches & Advisories, Warnings & Reports, Live Severe Weather: DONE
7. Climate Outlooks (all CPC), US Drought Monitor, Power Outages, Fall Color playback, Fall Statistics (both designs), Daylight Tracker: DONE
8. Daily Brief, Storm Timing, Astronomy (page), Alert of the Hour (poster): DONE. Posters Storm Report Heat Grid, Snow Leaderboard, Hurricane Name Tracker: DONE (phase 8 complete). Phase 9, the imported videos: Earth in 24 Hours, Jet Stream Globe, Lake Effect from Space, Storm Chase Replay, Storm Chase Replay 3D, Warming Stripes, The Week Ahead, Breaking Warning Card, Gulf Moisture Return, Five Biggest Fires and The Atmosphere in Slices DONE. People Under Warnings and the four warning counters DONE. Owner's order from 2026-12-31: the 25 new pages, then make sure no page plays a video, then the 19 posters, then back to the videos. New pages DONE so far: Snow Probability, Winter Severity Index, Ice Forecast, Rain vs. Normal, Soil Moisture, Fire Weather Outlook, HeatRisk, Seven-Day Development Areas, Storm Cell Tracker, Town Arrival Board, Storm Tops and Water Load (`cells.ts`: the radars' storm list from Iowa State, live or any past moment, read by the phone) (gridded NWS maps are read back to values in `src/studio/raster.ts`). (Next videos: the tornado and three-day risk set).
9. Imported videos
10. Warning videos, counters, tornado tracks, three-day risk
11. Rain, future radar, 3D snow, hail, rainfall and flood maps
12. 3D waves with Great Lakes, hurricane, both globes
13. Polar Plunge, Heat Dome, jet ribbon, soundings
14. Season videos, stargazing, weather engines, 3D showpieces
15. Record Smasher, Risk Ladder, Fire Size, Season So Far
16-20. New videos   21-23. New pages   24. Posters   25-26. Editor: DONE   27. Android APK, limit meter, big screen, final sweep: DONE (sweep repeats after Phases 6-24)

**Owner, 2026-12-31:** model raised; build every page and video now, world class. Push after every two finished, never stop between them, and give the owner the quality promise after every five.

**Owner, 2026-12-31: pages are pages.** Only outline items marked "(Video)" or "(poster)" move. Everything else is a still in Social Pages: no playback, no length, no video button. The moving versions first made of those pages stay in Social Videos; new page items get a page only.

## Services
- Vercel project `jays-wx-command` (team `jays20`). Not Git-linked: deploy with `vercel deploy --prod` using the owner's token.
- Supabase project `Command` (`qlokpxdhsnhmewjnlugw`): `unlock_attempts` table (PIN rate limit).
- Vercel env: APP_PIN, DEVICE_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_MAPBOX_TOKEN.

- Render flow: phone -> `/api/cloud` -> Modal sandbox (one-hour pass), or the daily `render.yml` for the Morning Pack (GitHub OIDC) -> `/api/runner` -> private bucket `renders` -> web push.
- Supabase tables `recipes`, `renders`, `push_subs` (RLS, service role only).
- Vercel env also: VAPID_PUBLIC, VAPID_PRIVATE, MODAL_TOKEN_ID, MODAL_TOKEN_SECRET.

## How an item is built
- One studio screen (`src/components/studio/Studio.tsx`) runs every item. An item is a `Studio` object in `src/studio/items/` (options, length, area, `gather` -> `film`), listed in `items/index.ts` and `src/lib/catalog.ts`. The render machine, templates and Morning Pack use the same object (`CloudSpec.item` + `values`).
- 3D maps: `stage.ts` (map, ground, borders, layout) + `maps/scene.ts` (painted, raised layers) + `maps/film.ts` (camera, sweep, towns) + a panel such as `maps/ladder.ts`. Panels sit under the map stage, never on it.
- Colors: `maps/palettes.ts`, editable in Settings through `src/studio/colors.ts`.

- Pages and videos: `hub` in `catalog.ts` decides. The studio passes `page: true` to `film()`, which draws the finished picture (flatter, square camera, more towns). Mark video-only options `motion: true`. Each hub keeps its own saved set-up.

## Painted scenes (no map)
`src/studio/painted.ts` (`plateFilm`, `placeOf`, `zoneOf`) plus `src/studio/sky/` (skies, clouds, storms, trees, sun, NASA moon; brought over from the Weather Center's own art). `area: "place"` items show only My places and city search; `mapless: true` hides the map picker.

## Free-limit ledger
- `winter/` on the `data` branch (87 small files, about 4 MB, replaced every six hours by `scripts/winter.py`): WPC snow and ice chances and percentiles for Snow Probability and Ice Forecast. Winter Severity Index reads the NWS map service from the phone.
- `public/geo/people.bin` (1.4 MB, 0.8 MB zipped, 2020 Census, `scripts/build_people.py`, built once a decade) loads only for People Under Warnings. The counters read the Iowa Environmental Mesonet warning archive from the phone (about 0.75 MB a month of warnings, nothing stored).
- `wind_grids.py` also writes `air/` (8 forecast hours at five heights, about 1 MB, replaced every run). Fires are read by the phone from the interagency fire center (NIFC ArcGIS, open to browsers).
- `wind_grids.py` also writes one small gray dew point picture per forecast hour (`d###.png`) on the `data` branch, which each run replaces. `public/geo/towns.json` (0.7 MB, 266 KB zipped, Census 2024, `scripts/build_towns.py`) loads only for close maps. The breaking card reads api.weather.gov and NEXRAD from the phone.
- Warming Stripes reads PRISM yearly temperatures from NOAA's Regional Climate Centers (ACIS GridData) and The Week Ahead reads api.weather.gov, both fetched by the phone; nothing stored.
- Chase replays: `/api/chases` passes the owner's chase list through from the Weather Center's public, cached answer (one small call when a chase video opens). Radar scans come straight from the public NEXRAD Level III bucket to the phone (`src/studio/scans.ts`, unzipped with `bz2`, 16 KB, MIT), older chases from Iowa State's archive. `src/studio/skyview.ts` reads GOES pictures from NASA GIBS.
- Globes: `src/studio/globe.ts` (planet, daylight, GOES GeoColor from NASA GIBS by the phone), `flow.ts` (wind streams), `public/globe/*.jpg` (1.3 MB, NASA public domain), `public/geo/world.json` (Natural Earth, built by `scripts/build_world.py`). Global winds and lightning come from the Weather repo's public data branch, read only (`src/studio/shared.ts`).
- Hurricane seasons 2004 on: `public/storms/<year>.json` (about 870 KB in all, one cached file per season asked for). `scripts/storms.mjs` refreshes this season and last onto the `data` branch inside the existing wind job, no new schedule. Snow records: the phone asks NOAA's ACIS service directly.
- `public/sky/stars.json` (89 KB, d3-celestial data, BSD licence beside it): real star chart, one cached static file.
- Radar: `src/studio/radar.ts` reads NOAA's national mosaic straight from the phone (one picture per map), turns it back into dBZ and paints it in the editable `radar` palette. Reuse it for every radar item.
- Outages and fall reports: read by the phone from the Weather repository's public `outages` (300 KB, every 30 min) and `data` branches on GitHub. Read only; nothing there is changed.
- CPC outlooks (NWS map service, about 650 KB, kept 30 minutes) and the Drought Monitor (NDMC's ArcGIS layer, 200 KB, kept an hour): read by the phone.
- Live alerts: `api.weather.gov` active list (160 KB) decides what is in effect; NWS map service lends county shapes; storm reports from `iem.weather.im`. All read by the phone, kept 1 to 3 minutes.
- SPC and NWS outlooks: read by the phone straight from spc.noaa.gov and mapservices.weather.noaa.gov (both allow it), kept 5 minutes. Nothing through Vercel.
- Functions: `/api/unlock` only (runs once per device). Every page is static; the lock is a routing rule.
- Stored: brand images and icons (~1 MB), map outlines and city list (`public/geo`). Database: PIN tries, kept one day.
- Wind data: GitHub Action `wind.yml` 4 times a day (free, public repo) replaces the orphan `data` branch; the phone reads it from raw.githubusercontent.com, never through Vercel.
- Video rendering happens on the phone or on free GitHub runners (public repo); no Vercel CPU.
- `/api/cloud` and `/api/runner`: a few short calls per video, no polling, no cron on Vercel. The daily Morning Pack cron is GitHub's (09:07 UTC).
- Stored videos: at most 700 MB or 14 days (Supabase free storage is 1 GB). New dependency: web-push (server only).
- Cloud renders use up to 2 Mapbox loads each, outside the phone's own counter.
- Modal: about $0.33 per 20-second video from the $30 monthly credit (about 90). `render_log` counts it and cloud renders stop at $27. New server dependency: modal (7 MB).
- Dependencies for the map and export engine: mapbox-gl, maplibre-gl, mediabunny (browser only).
- Editor dependencies, browser only: @imgly/background-removal, onnxruntime-web, @mediapipe/tasks-vision. The upscaler model (5 MB) is the only model Vercel serves.

- Editor (Phases 25-26): all on the phone. AI models load on first use from jsDelivr (MediaPipe 0.10.35 wasm, ONNX runtime 1.21), Google storage (Magic Grab, 6 MB), staticimgly.com (cut-out, @imgly/background-removal, AGPL-3.0, ~80 MB); Zoom Enhance is Real-ESRGAN General x4v3 (BSD-3, 5 MB in public/models, cached a year). Nothing is uploaded, no server functions.

- Android: `android/` is a Trusted Web Activity; the built APK is `public/app/jays-wx.apk` (0.9 MB). Signing key and its password are in the private Supabase bucket `vault`, never in the repo.

## Commands
`npm run typecheck` · `npm run build` · `npm run dev`

## Bug log
- Wind film: the owner rejected the first frame design; rebuilt in the Weather Center's style.
- Needle-like peaks in the Rockies: elevation is smoothed before meshing.
- One Mapbox account answers 429 for satellite imagery: the plate falls back to MapLibre by itself.
- National wind maps on satellite styles washed out to white, with needle mountains and gold on every border: the basemap is now exposure-levelled, relief flattens as the view widens, borders stay quiet on big regions. Visual polish of films and pages is on hold until the owner raises the model.
- Background renders took over 10 minutes (3D on a CPU): now drawn in pieces side by side; particle paths are seeded, so pieces join without a seam.
- Render button answered 'machine didn't answer': the GitHub token had no write permission. Taps now use Modal.
- Logo cut-out kept a black square; menu button had a grey box. Fixed before first release.
- SPC's Day 4-8 GeoJSON files were a month old (Dec 2) while the outlook itself was current: Days 4-7 now come from the NWS map service, and an out-of-date file says so instead of looking quiet.
- Canadian towns shared the code "CA" with California and were labeled on US maps: they are "CAN" now.
- The NWS alert map service answers "no features" for a moment every time it reloads, which drew "0 warnings" on a day with 100. Counts now come only from the official list, and missing shapes mean retry, then an error, never "all clear".
- `expiration` in the map service is not the end of an alert: filtering on it dropped 15 active ones. Removed.
- Storm reports: mesonet.agron.iastate.edu redirects without CORS headers, so browsers block it. Use `iem.weather.im` directly.
- Drought shares were a point low: coast cells were counted all or nothing. `shareOf` counts partial coverage and now matches NDMC's official figures for the Lower 48.
- Panels named states outside the chosen area: `statesIn` keeps to the selection.
