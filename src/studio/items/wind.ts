/** The 3D wind forecast, as a studio item. */
import { defaultTitle, gather, makeFilm, makeScene } from "../wind/build";
import type { Studio } from "./types";

export const wind: Studio = {
  area: "mine",
  seconds: { choices: [15, 20, 30], value: 20 },
  options: [
    { key: "hours", label: "Forecast", kind: "choice", choices: [{ value: "24", label: "24 hours" }, { value: "48", label: "48 hours" }, { value: "120", label: "5 days" }], value: "48" },
    { key: "terrain", label: "Terrain height", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
    { key: "lift", label: "Wind lift", kind: "range", min: 0, max: 2.5, step: 0.1, value: 1 },
  ],
  async gather(ask, progress) {
    const parts = await gather({ selection: ask.selection, style: ask.style, ratio: ask.ratio, detail: ask.detail, colors: ask.colors, hours: Number(ask.values.hours) }, progress);
    const age = Math.round((Date.now() - parts.field.run.getTime()) / 3_600_000);
    return {
      title: defaultTitle(parts),
      sub: "",
      notes: [age > 12 ? `The newest forecast run is ${age} hours old.` : "", parts.plate.provider !== "mapbox" ? "Your map provider didn't answer, so the free backup map is used." : ""].filter(Boolean),
      film(o) {
        const scene = makeScene(parts, Number(ask.values.terrain), Number(ask.values.lift));
        return { ...makeFilm(parts, scene, o), dispose: () => scene.dispose() };
      },
    };
  },
};
