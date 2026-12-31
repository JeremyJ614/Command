/** Every color set the owner can change in Settings. */
import { PALETTES, paletteKey, type PaletteId } from "./maps/palettes";
import { EVENTS, GROUPS, REPORTS } from "./severe";
import { BANDS, bandKey } from "./wind/ramp";

export const COLOR_SETS: { name: string; colors: { key: string; label: string; color: string }[] }[] = [
  { name: "Wind gusts", colors: BANDS.map((b, i) => ({ key: bandKey(i), label: `${b.from}+ mph`, color: b.color })) },
  ...GROUPS.map((g) => ({ name: g.label, colors: EVENTS.filter((e) => e.group === g.value).map((e) => ({ key: e.key, label: e.event.replace(/ (Warning|Watch|Advisory)$/, ""), color: e.color })) })),
  { name: "Storm reports", colors: Object.values(REPORTS).map(({ key, label, color }) => ({ key, label, color })) },
  ...(Object.keys(PALETTES) as PaletteId[]).map((id) => ({ name: PALETTES[id].name, colors: PALETTES[id].steps.map((s, i) => ({ key: paletteKey(id, i), label: s.label.split(" · ")[0], color: s.color })) })),
];
