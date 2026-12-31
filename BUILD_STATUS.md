# Build status

## Phases
1. Foundation and go-live: DONE (theme, fonts, branding, icon, Storm Diamonds menu, PIN lock, PWA)
2. Map and studio engine (9 maps + 3D terrain, Mapbox capped at 10,000/month then MapLibre, location checkboxes, both sizes, on-phone export)
3. First new screen: 3D wind video. STOP for the owner's review.
4. Background rendering (Modal, GitHub), alerts, gallery, Morning Pack
5. Sections, reorder, rename, color controls, templates
6. SPC outlooks, severe probability, warnings and reports, live severe page
7. CPC, drought, outages, fall, daylight
8. Daily Brief, astronomy, storm timing, imported posters
9. Imported videos
10. Warning videos, counters, tornado tracks, three-day risk
11. Rain, future radar, 3D snow, hail, rainfall and flood maps
12. 3D waves with Great Lakes, hurricane, both globes
13. Polar Plunge, Heat Dome, jet ribbon, soundings
14. Season videos, stargazing, weather engines, 3D showpieces
15. Record Smasher, Risk Ladder, Fire Size, Season So Far
16-20. New videos   21-23. New pages   24. Posters   25-26. Editor   27. Android APK, limit meter, final sweep

## Services
- Vercel project `jays-wx-command` (team `jays20`). Not Git-linked: deploy with `vercel deploy --prod` using the owner's token.
- Supabase project `Command` (`qlokpxdhsnhmewjnlugw`): `unlock_attempts` table (PIN rate limit).
- Vercel env: APP_PIN, DEVICE_KEY, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_MAPBOX_TOKEN.

## Free-limit ledger
- Functions: `/api/unlock` only (runs once per device). Every page is static; the lock is a routing rule.
- Stored: brand images and icons (~1 MB). Database: PIN tries, kept one day.
- Dependencies for the map and export engine: mapbox-gl, maplibre-gl, mediabunny (browser only).

## Commands
`npm run typecheck` · `npm run build` · `npm run dev`

## Bug log
- Logo cut-out kept a black square; menu button had a grey box. Fixed before first release.
