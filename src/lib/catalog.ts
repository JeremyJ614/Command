/** Everything that's built, so the hubs can be arranged. New videos, pages and posters are added here. */
export type HubId = "videos" | "pages";
export type Item = { id: string; hub: HubId; title: string; blurb: string; href: string; section: string; tint: string };

export const ITEMS: Item[] = [
  { id: "spc-outlook", hub: "pages", title: "SPC Outlook", blurb: "Threat level, tornado, hail and wind for Days 1 to 3, raised off a 3D map.", href: "/social-pages/spc-outlook", section: "Severe weather", tint: "116, 214, 157" },
  { id: "severe-probability", hub: "pages", title: "Severe Probability", blurb: "The chance of severe storms, Days 1 to 7, in your five plain-word steps.", href: "/social-pages/severe-probability", section: "Severe weather", tint: "255, 111, 97" },
  { id: "severe-live", hub: "pages", title: "Live Severe Weather", blurb: "Today's SPC outlook with warnings, watches, discussions and reports. Turn each one on or off.", href: "/social-pages/severe-live", section: "Severe weather", tint: "232, 139, 255" },
  { id: "alerts", hub: "pages", title: "Warnings, Watches & Advisories", blurb: "Every land alert in effect, raised by urgency, with live counts.", href: "/social-pages/alerts", section: "Severe weather", tint: "255, 166, 64" },
  { id: "warnings-reports", hub: "pages", title: "Warnings & Reports", blurb: "Warnings in effect with storm reports landing in the order they happened.", href: "/social-pages/warnings-reports", section: "Severe weather", tint: "192, 132, 252" },
  { id: "climate", hub: "pages", title: "Climate Outlooks", blurb: "CPC temperature, precipitation and drought outlooks, from 6 days to over a year out.", href: "/social-pages/climate", section: "Climate and hazards", tint: "255, 135, 135" },
  { id: "drought", hub: "pages", title: "US Drought Monitor", blurb: "This week's drought map with the share of any state or region in each level.", href: "/social-pages/drought", section: "Climate and hazards", tint: "255, 170, 0" },
  { id: "outages", hub: "pages", title: "Power Outages", blurb: "Counties raised by how many customers are out, with the hardest-hit places.", href: "/social-pages/outages", section: "Climate and hazards", tint: "255, 122, 61" },
  { id: "fall-map", hub: "videos", title: "Fall Color Playback", blurb: "The season's first-color reports sweep south as the land turns gold and red.", href: "/social-videos/fall-map", section: "Season and climate", tint: "240, 160, 48" },
  { id: "fall-stats", hub: "pages", title: "Fall Statistics", blurb: "The season in numbers over a valley in full color, in two designs.", href: "/social-pages/fall-stats", section: "Climate and hazards", tint: "196, 48, 28" },
  { id: "daylight", hub: "pages", title: "Daylight Tracker", blurb: "The sun travels its whole day over a real horizon, with every sky of the year under it.", href: "/social-pages/daylight", section: "Sky and space", tint: "255, 198, 90" },
  { id: "wind-3d", hub: "videos", title: "3D Wind Gusts", blurb: "Forecast gusts over 3D terrain with streaming wind, pressure centres and city values.", href: "/social-videos/wind-3d", section: "Forecast", tint: "92, 132, 236" },
];
export const itemsIn = (hub: HubId) => ITEMS.filter((x) => x.hub === hub);
