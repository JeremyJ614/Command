/** Every color set the owner can change in Settings. */
import { PALETTES, paletteKey, type PaletteId } from "./maps/palettes";
import { BANDS, bandKey } from "./wind/ramp";

export const COLOR_SETS: { name: string; colors: { key: string; label: string; color: string }[] }[] = [
  { name: "Wind gusts", colors: BANDS.map((b, i) => ({ key: bandKey(i), label: `${b.from}+ mph`, color: b.color })) },
  ...(Object.keys(PALETTES) as PaletteId[]).map((id) => ({ name: PALETTES[id].name, colors: PALETTES[id].steps.map((s, i) => ({ key: paletteKey(id, i), label: s.label.split(" · ")[0], color: s.color })) })),
];
