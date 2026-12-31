/** The film for everything that isn't a map: a painted scene, the same title, source line and branding. */
import { drawBrand, loadLogo } from "./brand";
import { TEXT, alpha, broadcastFonts, ease, titleBlock, type Ctx, type Fonts } from "./broadcast";
import type { Film, Shot } from "./items/types";
import { loadCities, type Selection, type Spot } from "./places";
import { getJson } from "./fetch";
import type { HudCtx } from "./sky/kit";
import type { Layout } from "./stage";

export type Kit = { fonts: Fonts; logo: HTMLImageElement };
export const loadKit = async (): Promise<Kit> => {
  const [fonts, logo] = await Promise.all([broadcastFonts(), loadLogo()]);
  return { fonts, logo };
};

/** Where the facts came from, bottom left, and the branding, bottom right. */
export function foot(c: Ctx, W: number, H: number, t: number, source: string, credit: string, logo: HTMLImageElement) {
  const { g, u, font } = c;
  g.save();
  g.globalAlpha = ease((t - 0.7) / 0.8);
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  g.font = `700 ${13 * u}px ${font.mono}`;
  g.fillStyle = alpha(TEXT, 0.72);
  g.fillText(source.toUpperCase(), 42 * u, H - 34 * u, 690 * u);
  g.font = `500 ${11 * u}px ${font.body}`;
  g.fillStyle = "rgba(255,255,255,0.5)";
  g.fillText(credit, 42 * u, H - 14 * u, 690 * u);
  g.restore();
  drawBrand(g, W, H, logo, font.body);
}

export type Scene = Shot & {
  kit: Kit; layout: Layout; kick: string; source: string; credit: string;
  /** Paints the whole picture under the title; `h` is for the sky art, `c` for boards. */
  paint(c: Ctx, h: HudCtx, t: number): void;
  dispose?(): void;
};
export function plateFilm(o: Scene): Film {
  const { width: W, height: H } = o, u = W / 1080, font = o.kit.fonts;
  return {
    seconds: o.seconds,
    seek() {},
    draw(g, t) {
      const c: Ctx = { g, u, font };
      g.clearRect(0, 0, W, H);
      o.paint(c, { g, w: W, h: H, u, sec: t, font, ink: "#ffffff" }, t);
      titleBlock(c, o.layout.title * u, t, { kick: o.kick, title: o.title, sub: o.sub, width: W });
      foot(c, W, H, t, o.source, o.credit, o.kit.logo);
    },
    dispose() { o.dispose?.(); },
  };
}

/** One place for the items about a single spot: the chosen one, or the biggest town in the chosen states. */
export async function placeOf(selection: Selection): Promise<Spot> {
  if (selection.kind === "spot") return selection.spot;
  const best = (await loadCities()).filter((c) => selection.states.includes(c[1])).sort((a, b) => b[4] - a[4])[0];
  if (!best) throw new Error("Pick a place first.");
  return { name: best[0], lon: best[2], lat: best[3] };
}
/** The place's own time zone, from the National Weather Service. */
export async function zoneOf(spot: Spot) {
  try {
    const r = await getJson<{ properties: { timeZone: string } }>(`https://api.weather.gov/points/${spot.lat.toFixed(3)},${spot.lon.toFixed(3)}`, "The time zone", 1440);
    if (r.properties.timeZone) return { tz: r.properties.timeZone, sure: true };
  } catch { /* the phone's own zone stands in, and the item says so */ }
  return { tz: Intl.DateTimeFormat().resolvedOptions().timeZone, sure: false };
}
