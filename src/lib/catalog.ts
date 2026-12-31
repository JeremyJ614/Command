/** Everything that's built, so the hubs can be arranged. New videos, pages and posters are added here. */
export type HubId = "videos" | "pages";
export type Item = { id: string; hub: HubId; title: string; blurb: string; href: string; section: string; tint: string };

export const ITEMS: Item[] = [
  { id: "wind-3d", hub: "videos", title: "3D Wind Gusts", blurb: "Forecast gusts over 3D terrain with streaming wind, pressure centres and city values.", href: "/social-videos/wind", section: "Forecast", tint: "92, 132, 236" },
];
