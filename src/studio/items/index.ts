/** Each item's code loads only when it's opened. Keep the ids the same as in src/lib/catalog.ts. */
import type { Studio } from "./types";

const LOAD: Record<string, () => Promise<Studio>> = {
  "wind-3d": () => import("./wind").then((m) => m.wind),
  "spc-outlook": () => import("./spc").then((m) => m.outlook),
  "severe-probability": () => import("./spc").then((m) => m.probability),
  alerts: () => import("./live").then((m) => m.alerts),
  "warnings-reports": () => import("./live").then((m) => m.warnReports),
  climate: () => import("./climate").then((m) => m.climate),
  drought: () => import("./climate").then((m) => m.drought),
  outages: () => import("./outages").then((m) => m.outages),
  "fall-map": () => import("./fall").then((m) => m.fallMap),
  "fall-stats": () => import("./fallstats").then((m) => m.fallStats),
  daylight: () => import("./daylight").then((m) => m.daylight),
  "alert-hour": () => import("./alerthour").then((m) => m.alertHour),
  "heat-grid": () => import("./heatgrid").then((m) => m.heatGrid),
  "snow-board": () => import("./snowboard").then((m) => m.snowBoard),
  "hurricane-names": () => import("./names").then((m) => m.names),
  "earth-day": () => import("./earthday").then((m) => m.earthDay),
  "jet-globe": () => import("./jetglobe").then((m) => m.jetGlobe),
  "lake-effect": () => import("./lakefx").then((m) => m.lakeEffect),
  "chase-replay": () => import("./chase").then((m) => m.chaseReplay),
  "chase-3d": () => import("./chase").then((m) => m.chase3d),
  "air-slices": () => import("./air").then((m) => m.air),
  "biggest-fires": () => import("./fires").then((m) => m.fires),
  "gulf-moisture": () => import("./gulf").then((m) => m.gulf),
  "tornado-count": () => import("./counter").then((m) => m.tornadoCount),
  "storm-count": () => import("./counter").then((m) => m.stormCount),
  "flood-count": () => import("./counter").then((m) => m.floodCount),
  "warning-count": () => import("./counter").then((m) => m.warningCount),
  "people-under": () => import("./people").then((m) => m.people),
  "breaking-warning": () => import("./breaking").then((m) => m.breaking),
  "warming-stripes": () => import("./stripes").then((m) => m.stripes),
  "week-ahead": () => import("./week").then((m) => m.week),
  astronomy: () => import("./astronomy").then((m) => m.astronomy),
  brief: () => import("./brief").then((m) => m.brief),
  timing: () => import("./timing").then((m) => m.timing),
  "snow-chance": () => import("./winter").then((m) => m.snowChance),
  "ice-forecast": () => import("./winter").then((m) => m.iceForecast),
  "winter-impact": () => import("./winter").then((m) => m.winterImpact),
  "severe-live": () => import("./live").then((m) => m.severeLive),
};
export const loadItem = (id: string): Promise<Studio> => {
  const load = LOAD[id];
  return load ? load() : Promise.reject(new Error("That item isn't in the app any more."));
};
