/** Outlook colors and wording, the same as the Weather Center's. Each can be changed in Settings. */
import { pick, type Colors } from "@/lib/colors/pick";
import type { Step } from "./ladder";

const p = (name: string, ...steps: [string, string][]) => ({ name, steps: steps.map(([label, color]): Step => ({ label, color })) });
export const PALETTES = {
  spccat: p("SPC outlook", ["General Thunder", "#a7c9b5"], ["Level 1 · Low", "#74d69d"], ["Level 2", "#fff08a"], ["Level 3", "#ffb36b"], ["Level 4", "#ff6b7a"], ["Level 5 · Extreme", "#e88bff"]),
  torn: p("Tornado likelihood", ["Level 1", "#c5ccf8"], ["Level 2 · Possible", "#99a3f5"], ["Level 3", "#6c76e8"], ["Level 4 · Fairly Certain", "#4a43b8"], ["Level 5 · Bet On It", "#2c1668"]),
  torni: p("Tornado intensity", ["Tornado risk area", "#ffeaf5"], ["Intensity 1", "#ff8fd1"], ["Intensity 2", "#f44caf"], ["Intensity 3 · Violent possible", "#9d1166"]),
  hail: p("Hail likelihood", ["Level 1", "#fff0df"], ["Level 2 · Possible", "#9be0d8"], ["Level 3", "#8cb6ed"], ["Level 4", "#b68de3"], ["Level 5 · Hail Certainty", "#fa99be"]),
  haili: p("Hail size", ["Hail risk area", "#81b5c9"], ["Intensity 1", "#2f688b"], ["Intensity 2", "#071c36"]),
  wind: p("Wind likelihood", ["Level 1", "#fff2c8"], ["Level 2 · High Winds Possible", "#f0cb62"], ["Level 3", "#c99b2c"], ["Level 4", "#8f6418"], ["Level 5 · Severe Wind Certain", "#4e380d"]),
  windi: p("Wind intensity", ["Wind risk area", "#ffc5a1"], ["Intensity 1", "#ff9169"], ["Intensity 2", "#ff6f61"], ["Intensity 3 · Extreme gusts possible", "#ad2600"]),
  sevprob: p("Severe probability", ["Very Slim Chance", "#a4b9da"], ["Slight Possibility", "#56c6a9"], ["Likely", "#d8ae47"], ["Near Guaranteed", "#ff6f61"], ["Destructive Storms Guaranteed", "#c43362"]),
};
export type PaletteId = keyof typeof PALETTES;
/** The wind map already uses "wind.N", so outlook colors have their own prefix. */
export const paletteKey = (id: PaletteId, i: number) => `o${id}.${i}`;
export const stepsOf = (id: PaletteId, colors?: Colors): Step[] => PALETTES[id].steps.map((s, i) => ({ ...s, color: pick(colors, paletteKey(id, i), s.color) }));
