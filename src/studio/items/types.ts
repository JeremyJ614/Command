/** What a video or page must say about itself so one studio screen and one render machine can run them all. */
import type { StyleId } from "@/map/styles/types";
import type { Colors } from "@/lib/colors/pick";
import type { Selection } from "../places";

export type Value = string | number | boolean | string[];
export type Values = Record<string, Value>;
type Base = { key: string; label: string; hint?: string; /** Only means something in a video. */ motion?: boolean; /** Its name on a still page. */ pageLabel?: string; when?: (v: Values) => boolean };
export type Choice = { value: string; label: string };
export type Option = Base & (
  | { kind: "choice"; choices: Choice[]; value: string; /** More choices, fetched when the studio opens. */ load?: () => Promise<Choice[]> }
  | { kind: "many"; choices: Choice[]; value: string[]; /** More choices, fetched when the studio opens. */ load?: () => Promise<Choice[]> }
  | { kind: "toggle"; value: boolean }
  | { kind: "range"; min: number; max: number; step: number; value: number }
  | { kind: "text"; max: number; value: string }
);

export type Ask = { selection: Selection; style: StyleId; ratio: number; detail: boolean; colors?: Colors; values: Values };
export type Progress = (label: string, p: number) => void;
export type Film = { seconds: number; /** Plays up to `t` without drawing. */ seek(t: number): void; draw(g: CanvasRenderingContext2D, t: number): void; dispose(): void };
export type Shot = { width: number; height: number; seconds: number; title: string; sub: string; /** A still page, not a video: the finished picture, composed to be read rather than watched. */ page?: boolean };
export type Ready = {
  title: string;
  sub: string;
  /** Things to know before posting. */
  notes: string[];
  film(o: Shot): Film;
};
export type Studio = {
  options: Option[];
  seconds: { choices: number[]; value: number };
  /** When the length follows from the options (a speed, say) instead of being picked. */
  timing?: (v: Values) => number;
  /** The area it opens with: the owner's own, one single place, a fixed start, or none (nothing to choose). */
  area: "mine" | "place" | "none" | Selection;
  /** No map in it, so no map to choose. */
  mapless?: boolean;
  gather(ask: Ask, progress: Progress): Promise<Ready>;
};

export const defaults = (options: Option[]): Values => Object.fromEntries(options.map((o) => [o.key, o.value]));
/** Saved or posted values, kept only where they still fit the item's options. */
export function fit(options: Option[], raw: Values | undefined): Values {
  const out = defaults(options);
  for (const o of options) {
    const v = raw?.[o.key];
    if (v === undefined) continue;
    if (o.kind === "choice" && (o.choices.some((c) => c.value === v) || (o.load && typeof v === "string" && v.length < 140))) out[o.key] = v;
    if (o.kind === "many" && Array.isArray(v)) out[o.key] = v.filter((x) => typeof x === "string" && (o.choices.some((c) => c.value === x) || (o.load && x.length < 140))).slice(0, 200);
    if (o.kind === "toggle" && typeof v === "boolean") out[o.key] = v;
    if (o.kind === "range" && typeof v === "number" && Number.isFinite(v)) out[o.key] = Math.min(o.max, Math.max(o.min, v));
    if (o.kind === "text" && typeof v === "string") out[o.key] = v.slice(0, o.max);
  }
  return out;
}
