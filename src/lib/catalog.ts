/** Everything that's built, so the hubs can be arranged. New videos, pages and posters are added here. */
export type HubId = "videos" | "pages";
export type Item = { id: string; hub: HubId; title: string; blurb: string; href: string; section: string; tint: string };

export const ITEMS: Item[] = [
  { id: "spc-outlook", hub: "pages", title: "SPC Outlook", blurb: "Threat level, tornado, hail and wind for Days 1 to 3, raised off a 3D map.", href: "/social-pages/spc-outlook", section: "Severe weather", tint: "116, 214, 157" },
  { id: "severe-probability", hub: "pages", title: "Severe Probability", blurb: "The chance of severe storms, Days 1 to 7, in your five plain-word steps.", href: "/social-pages/severe-probability", section: "Severe weather", tint: "255, 111, 97" },
  { id: "wind-3d", hub: "videos", title: "3D Wind Gusts", blurb: "Forecast gusts over 3D terrain with streaming wind, pressure centres and city values.", href: "/social-videos/wind-3d", section: "Forecast", tint: "92, 132, 236" },
];
export const itemsIn = (hub: HubId) => ITEMS.filter((x) => x.hub === hub);
