/**
 * Everything that's built, so the hubs can be arranged. New videos, pages and posters are added here.
 * Owner's rule (2026-12-31): only videos and posters are videos. A page is just a page: a still picture.
 */
export type HubId = "videos" | "pages";
export type Item = { id: string; hub: HubId; title: string; blurb: string; href: string; section: string; tint: string };

export const ITEMS: Item[] = [
  // Pages: finished stills, never videos.
  { id: "spc-outlook", hub: "pages", title: "SPC Outlook", blurb: "Threat level, tornado, hail and wind for Days 1 to 3, over a raised 3D map.", href: "/social-pages/spc-outlook", section: "Severe weather", tint: "116, 214, 157" },
  { id: "severe-probability", hub: "pages", title: "Severe Probability", blurb: "The chance of severe storms, Days 1 to 7, in your five plain-word steps.", href: "/social-pages/severe-probability", section: "Severe weather", tint: "255, 111, 97" },
  { id: "severe-live", hub: "pages", title: "Live Severe Weather", blurb: "Today's SPC outlook with warnings, watches, discussions and reports. Turn each one on or off.", href: "/social-pages/severe-live", section: "Severe weather", tint: "232, 139, 255" },
  { id: "alerts", hub: "pages", title: "Warnings, Watches & Advisories", blurb: "Every land alert in effect, raised by urgency, with live counts.", href: "/social-pages/alerts", section: "Severe weather", tint: "255, 166, 64" },
  { id: "warnings-reports", hub: "pages", title: "Warnings & Reports", blurb: "Warnings in effect with every storm report placed on the map.", href: "/social-pages/warnings-reports", section: "Severe weather", tint: "192, 132, 252" },
  { id: "climate", hub: "pages", title: "Climate Outlooks", blurb: "CPC temperature, precipitation and drought outlooks, from 6 days to over a year out.", href: "/social-pages/climate", section: "Climate and hazards", tint: "255, 135, 135" },
  { id: "drought", hub: "pages", title: "US Drought Monitor", blurb: "This week's drought map with the share of any state or region in each level.", href: "/social-pages/drought", section: "Climate and hazards", tint: "255, 170, 0" },
  { id: "outages", hub: "pages", title: "Power Outages", blurb: "Counties raised by how many customers are out, with the hardest-hit places.", href: "/social-pages/outages", section: "Climate and hazards", tint: "255, 122, 61" },
  { id: "fall-stats", hub: "pages", title: "Fall Statistics", blurb: "The season in numbers over a valley in full color, in two designs.", href: "/social-pages/fall-stats", section: "Climate and hazards", tint: "196, 48, 28" },
  { id: "daylight", hub: "pages", title: "Daylight Tracker", blurb: "Where the sun stands right now over a real horizon, with every sky of the year under it.", href: "/social-pages/daylight", section: "Sky and space", tint: "255, 198, 90" },
  { id: "brief", hub: "pages", title: "Daily Brief", blurb: "The next 24 hours in four windows, each with its real light and weather.", href: "/social-pages/brief", section: "Daily posts", tint: "76, 201, 240" },
  { id: "timing", hub: "pages", title: "Storm Timing", blurb: "Two days as one long sky, with every storm chance standing in it as a cloud.", href: "/social-pages/timing", section: "Severe weather", tint: "249, 115, 22" },
  { id: "astronomy", hub: "pages", title: "Astronomy Tonight", blurb: "The real sky over any town tonight: stars, constellations, planets and the moon in their true places.", href: "/social-pages/astronomy", section: "Sky and space", tint: "154, 140, 255" },
  // Videos (and posters, which move too). An item can have a page and a video.
  { id: "spc-outlook", hub: "videos", title: "SPC Outlook", blurb: "Threat level, tornado, hail and wind for Days 1 to 3, raised off a 3D map.", href: "/social-videos/spc-outlook", section: "Severe weather", tint: "116, 214, 157" },
  { id: "severe-probability", hub: "videos", title: "Severe Probability", blurb: "The chance of severe storms, Days 1 to 7, in your five plain-word steps.", href: "/social-videos/severe-probability", section: "Severe weather", tint: "255, 111, 97" },
  { id: "severe-live", hub: "videos", title: "Live Severe Weather", blurb: "Today's SPC outlook with warnings, watches, discussions and reports. Turn each one on or off.", href: "/social-videos/severe-live", section: "Severe weather", tint: "232, 139, 255" },
  { id: "alerts", hub: "videos", title: "Warnings, Watches & Advisories", blurb: "Every land alert in effect, raised by urgency, with live counts.", href: "/social-videos/alerts", section: "Severe weather", tint: "255, 166, 64" },
  { id: "warnings-reports", hub: "videos", title: "Warnings & Reports", blurb: "Warnings in effect with storm reports landing in the order they happened.", href: "/social-videos/warnings-reports", section: "Severe weather", tint: "192, 132, 252" },
  { id: "climate", hub: "videos", title: "Climate Outlooks", blurb: "CPC temperature, precipitation and drought outlooks, from 6 days to over a year out.", href: "/social-videos/climate", section: "Season and climate", tint: "255, 135, 135" },
  { id: "drought", hub: "videos", title: "US Drought Monitor", blurb: "This week's drought map with the share of any state or region in each level.", href: "/social-videos/drought", section: "Season and climate", tint: "255, 170, 0" },
  { id: "outages", hub: "videos", title: "Power Outages", blurb: "Counties raised by how many customers are out, with the hardest-hit places.", href: "/social-videos/outages", section: "Climate and hazards", tint: "255, 122, 61" },
  { id: "fall-stats", hub: "videos", title: "Fall Statistics", blurb: "The season in numbers over a valley in full color, in two designs.", href: "/social-videos/fall-stats", section: "Season and climate", tint: "196, 48, 28" },
  { id: "daylight", hub: "videos", title: "Daylight Tracker", blurb: "The sun travels its whole day over a real horizon, with every sky of the year under it.", href: "/social-videos/daylight", section: "Sky and space", tint: "255, 198, 90" },
  { id: "brief", hub: "videos", title: "Daily Brief", blurb: "The next 24 hours through four windows, each with its real light and weather.", href: "/social-videos/brief", section: "Daily posts", tint: "76, 201, 240" },
  { id: "timing", hub: "videos", title: "Storm Timing", blurb: "Two days as one long sky, with every storm chance standing in it as a cloud.", href: "/social-videos/timing", section: "Severe weather", tint: "249, 115, 22" },
  { id: "fall-map", hub: "videos", title: "Fall Color Playback", blurb: "The season's first-color reports sweep south as the land turns gold and red.", href: "/social-videos/fall-map", section: "Season and climate", tint: "240, 160, 48" },
  { id: "alert-hour", hub: "videos", title: "Alert of the Hour", blurb: "Moving poster: the most dangerous alert in the country, lit up with live radar and a real countdown.", href: "/social-videos/alert-hour", section: "Posters", tint: "255, 90, 99" },
  { id: "heat-grid", hub: "videos", title: "Storm Report Heat Grid", blurb: "Moving poster: glass columns rise from the 3D map wherever tornado, hail and wind reports pile up.", href: "/social-videos/heat-grid", section: "Posters", tint: "255, 138, 31" },
  { id: "snow-board", hub: "videos", title: "Snow Leaderboard", blurb: "Moving poster: the snowiest cities as cores of real snow, building up day by day beside a yardstick.", href: "/social-videos/snow-board", section: "Posters", tint: "157, 185, 230" },
  { id: "hurricane-names", hub: "videos", title: "Hurricane Name Tracker", blurb: "Moving poster: the season's names light up in front of a turning hurricane, each drawing its storm's real path.", href: "/social-videos/hurricane-names", section: "Posters", tint: "255, 82, 217" },
  { id: "earth-day", hub: "videos", title: "Earth in 24 Hours", blurb: "The whole planet through one real day: live cloud, sunrise and sunset, city lights and every storm's lightning.", href: "/social-videos/earth-day", section: "Earth from space", tint: "95, 168, 255" },
  { id: "jet-globe", hub: "videos", title: "Jet Stream Globe", blurb: "The planet's rivers of wind lifted off a turning globe, streaming in their real directions and speeds.", href: "/social-videos/jet-globe", section: "Earth from space", tint: "61, 240, 194" },
  { id: "lake-effect", hub: "videos", title: "Lake Effect from Space", blurb: "Cloud streets rise off the Great Lakes in 3D, the radar bands come ashore, then the snow they left.", href: "/social-videos/lake-effect", section: "Earth from space", tint: "124, 224, 255" },
  { id: "chase-replay", hub: "videos", title: "Storm Chase Replay", blurb: "One of your own chases as a film: the whole drive, then each tornado close up on the radar's real scans.", href: "/social-videos/chase-replay", section: "Storm chasing", tint: "245, 200, 107" },
  { id: "chase-3d", hub: "videos", title: "Storm Chase Replay 3D", blurb: "The same chase with the storms standing over the map as tall as the radar measured them.", href: "/social-videos/chase-3d", section: "Storm chasing", tint: "255, 106, 106" },
  { id: "week-ahead", hub: "videos", title: "The Week Ahead", blurb: "Seven days pass over one town, hour by hour, under the sky, sun and moon each hour will really have.", href: "/social-videos/week-ahead", section: "Forecast", tint: "124, 196, 255" },
  { id: "warming-stripes", hub: "videos", title: "Warming Stripes", blurb: "Every year since 1895 at any place: a wall of stripes that stands up in 3D, then gathers into decades.", href: "/social-videos/warming-stripes", section: "Climate and hazards", tint: "255, 106, 106" },
  { id: "wind-3d", hub: "videos", title: "3D Wind Gusts", blurb: "Forecast gusts over 3D terrain with streaming wind, pressure centres and city values.", href: "/social-videos/wind-3d", section: "Forecast", tint: "92, 132, 236" },
];
export const itemsIn = (hub: HubId) => ITEMS.filter((x) => x.hub === hub);
