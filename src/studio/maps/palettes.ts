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
  warm: p("Warmer than normal", ["33%", "#ffd8a8"], ["40%", "#ffa94d"], ["50%", "#ff8787"], ["60%", "#fa5252"], ["70%", "#e03131"], ["80%", "#c92a2a"], ["90%", "#8b1a1a"]),
  cold: p("Colder than normal", ["33%", "#a5d8ff"], ["40%", "#74c0fc"], ["50%", "#4dabf7"], ["60%", "#339af0"], ["70%", "#1c7ed6"], ["80%", "#1864ab"], ["90%", "#0b3d78"]),
  wet: p("Wetter than normal", ["33%", "#b2f2bb"], ["40%", "#8ce99a"], ["50%", "#51cf66"], ["60%", "#37b24d"], ["70%", "#2b8a3e"], ["80%", "#1f6f30"], ["90%", "#124d21"]),
  dry: p("Drier than normal", ["33%", "#ffe8cc"], ["40%", "#f4c58a"], ["50%", "#e0a35e"], ["60%", "#c98a46"], ["70%", "#a86b2d"], ["80%", "#82511f"], ["90%", "#5c3815"]),
  even: p("Near normal", ["Near normal", "#adb5bd"]),
  doutlook: p("Drought outlook", ["Drought persists", "#a0782c"], ["Drought improves", "#e3d3b0"], ["Drought ends", "#9bc26b"], ["Drought develops", "#ffd43b"]),
  usdm: p("US Drought Monitor", ["Abnormally Dry", "#ffff00"], ["Moderate Drought", "#fcd37f"], ["Severe Drought", "#ffaa00"], ["Extreme Drought", "#e60000"], ["Exceptional Drought", "#730000"]),
  outage: p("Power outages", ["1 to 99 out", "#a67a1e"], ["100 to 999 out", "#e0a93a"], ["1,000 to 9,999 out", "#ff7a3d"], ["10,000 to 49,999 out", "#ff3b30"], ["50,000 or more out", "#ff4fa3"]),
  sun: p("Sun and twilight", ["Sunrise", "#f5c86b"], ["Sunset", "#ff7a3d"], ["Solar noon", "#fff3c4"], ["First light", "#7cc4ff"], ["Last light", "#9a8cff"], ["Dark sky", "#5b4bd6"]),
  brief: p("Daily brief", ["Rain", "#4cc9f0"], ["High", "#ff7a3d"], ["Low", "#7cc4ff"], ["Wind", "#59e0c2"], ["Alerts and risk", "#ff5a63"], ["Sun", "#f5c86b"], ["Moon", "#cdd6ff"]),
  timing: p("Storm timing risk", ["High", "#d946ef"], ["Moderate", "#ef4444"], ["Enhanced", "#f97316"], ["Slight", "#eab308"], ["Marginal", "#86efac"], ["None", "#4ade80"]),
  timinghaz: p("Storm timing hazards", ["Tornado", "#ef4444"], ["Wind", "#22d3ee"], ["Hail", "#a855f7"]),
  radar: p("Radar", ["Light rain", "#2f7fd6"], ["Steady rain", "#19c7a4"], ["Moderate rain", "#27d04b"], ["Heavy rain", "#ffe14a"], ["Very heavy rain", "#ff8a1f"], ["Intense rain, hail", "#f0243a"], ["Large hail likely", "#ff63f0"]),
  snowcore: p("Snow leaderboard", ["Snow", "#f1f7ff"], ["Shade in the snow", "#9db9e6"], ["Above normal", "#7ce0ff"], ["Below normal", "#ffab6b"]),
  hurricane: p("Hurricane strength", ["Depression", "#7fb2e8"], ["Tropical storm", "#35d0f0"], ["Category 1", "#ffe066"], ["Category 2", "#ffb03b"], ["Category 3", "#ff7a2f"], ["Category 4", "#ff3b4e"], ["Category 5", "#ff52d9"]),
  jet: p("Wind around the world", ["Light", "#2b5fd9"], ["Breezy", "#2fb4ff"], ["Strong", "#3df0c2"], ["Fast", "#ffd84a"], ["Fastest", "#ff4fa0"]),
  lakesnow: p("Lake effect snow", ["A dusting", "#6f8fc9"], ["1 inch", "#4db8ff"], ["3 inches", "#7ce9ff"], ["6 inches", "#f2f7ff"], ["12 inches", "#d59bff"], ["24 inches", "#ff6fd8"]),
  ef: p("Tornado rating", ["Not rated", "#a9c1ff"], ["EF0", "#5fd3ff"], ["EF1", "#4be38a"], ["EF2", "#ffe14a"], ["EF3", "#ff9a2e"], ["EF4", "#ff4646"], ["EF5", "#ff5cf0"]),
  airrain: p("Rain in the air slices", ["Light", "#2f7d5b"], ["Steady", "#4be38a"], ["Moderate", "#ffe14a"], ["Heavy", "#ff8a2e"], ["Intense", "#ff3b5c"]),
  airwarm: p("Air temperature aloft", ["Bitter", "#5b2fb8"], ["Cold", "#2b6ff0"], ["Cool", "#46d0e6"], ["Mild", "#ffe08a"], ["Warm", "#ff8a3c"], ["Hot", "#e0263e"]),
  airdamp: p("Moisture aloft", ["Dry", "#7a5230"], ["Fairly dry", "#b08a5a"], ["In between", "#5f7f8c"], ["Damp", "#1fae9a"], ["Soaked", "#7dffe0"]),
  airspin: p("Spin aloft", ["Calm", "#1b2350"], ["A little", "#4a3fb0"], ["Some", "#a050e8"], ["Strong", "#ff6fc0"], ["Strongest", "#ffe38a"]),
  dew: p("Dew point", ["45°", "#8a6a3c"], ["50°", "#a9b04a"], ["55°", "#58b85a"], ["60°", "#17a97a"], ["65°", "#0f9fb5"], ["70°", "#3b6fe0"], ["75°", "#a04be0"]),
  stripes: p("Warming stripes", ["Much cooler", "#0a2f8f"], ["Cooler", "#1c5fd0"], ["Cool", "#4c9bea"], ["A little cool", "#a5d3f5"], ["A little warm", "#ffc9a3"], ["Warm", "#ff7f50"], ["Warmer", "#e2263a"], ["Much warmer", "#8f0524"]),
  earthday: p("Earth in 24 Hours", ["Lightning", "#8fd0ff"]),
  snowamt: p("Snow amounts", ["1″", "#4f78c4"], ["2″", "#4aa3ec"], ["4″", "#5fd6ff"], ["6″", "#b9f1ff"], ["8″", "#ffffff"], ["12″", "#e3c4ff"], ["18″", "#c07bff"], ["24″", "#ff5fc8"], ["36″+", "#ffd166"]),
  snowodds: p("Snow chances", ["10%", "#3a5fae"], ["20%", "#3f82d6"], ["30%", "#45a8f2"], ["40%", "#62cdfb"], ["50%", "#a4e9ff"], ["60%", "#f2fbff"], ["70%", "#dcc2ff"], ["80%", "#b77cff"], ["90%+", "#ff62cf"]),
  iceamt: p("Ice amounts", ["Glaze", "#7fd6e8"], [".10″", "#8f9bff"], [".25″", "#c77bff"], [".50″", "#ff5fb4"], [".75″", "#ff5a63"], ["1″+", "#ffc24a"]),
  iceodds: p("Ice chances", ["10%", "#4d6fb0"], ["20%", "#5a8fd0"], ["30%", "#7fb6ee"], ["40%", "#a8d4ff"], ["50%", "#d0c8ff"], ["60%", "#c99bff"], ["70%", "#e070e8"], ["80%", "#ff5fb4"], ["90%+", "#ff5a63"]),
  wssi: p("Winter impacts", ["Below minor", "#b9cddd"], ["Minor", "#faf5a3"], ["Moderate", "#f7962f"], ["Major", "#e61f26"], ["Extreme", "#8a55c8"]),
  raindry: p("Drier than normal rain", ["Near normal", "#c9c3b4"], ["A little dry", "#e8cf8a"], ["Dry", "#e0a043"], ["Very dry", "#c4622a"], ["Driest", "#8f2320"]),
  rainwet: p("Wetter than normal rain", ["Near normal", "#c9c3b4"], ["A little wet", "#8fdca0"], ["Wet", "#27b6a0"], ["Very wet", "#2f86f0"], ["Wettest", "#8a4bf0"]),
  soil: p("Soil moisture", ["Very dry", "#8c3b1e"], ["Dry", "#d08a45"], ["Fair", "#d9cf86"], ["Moist", "#63c08a"], ["Wet", "#2a9fd6"], ["Soaked", "#3b4fe0"]),
  heatrisk: p("Heat risk", ["Little to none", "#4fbf7a"], ["Minor", "#ffe35a"], ["Moderate", "#ff9a2e"], ["Major", "#f0302e"], ["Extreme", "#b43ae0"]),
  firewx: p("Fire weather", ["A few dry storms", "#b98a4e"], ["Dry storms", "#e07a2a"], ["Elevated", "#ffb02e"], ["Critical", "#ff4a2e"], ["Extreme", "#ff3fd0"]),
  nhcodds: p("Tropical development", ["Low chance", "#ffe04a"], ["Medium chance", "#ff9a2e"], ["High chance", "#ff3b3b"]),
  stormrank: p("Storm threat", ["None", "#59e0c2"], ["Ordinary", "#62b8ff"], ["Strong", "#ffd23e"], ["Dangerous", "#ff8a2e"], ["Extreme", "#ff3b52"]),
  stormload: p("Water in a storm", ["Light", "#5f7fc4"], ["Moderate", "#3fb8f0"], ["Heavy", "#57e0a8"], ["Very heavy", "#ffc23e"], ["Extreme", "#ff4a6a"]),
  fall: p("Fall color", ["Just turned", "#b6d94c"], ["A few weeks in", "#f0a030"], ["Six weeks or more", "#c4301c"]),
};
export type PaletteId = keyof typeof PALETTES;
/** The wind map already uses "wind.N", so outlook colors have their own prefix. */
export const paletteKey = (id: PaletteId, i: number) => `o${id}.${i}`;
export const stepsOf = (id: PaletteId, colors?: Colors): Step[] => PALETTES[id].steps.map((s, i) => ({ ...s, color: pick(colors, paletteKey(id, i), s.color) }));
/** One step's color by itself. */
export const ladderColor = (i: number, colors?: Colors, id: PaletteId = "stormrank") => stepsOf(id, colors)[Math.max(0, i)].color;
