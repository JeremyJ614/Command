/** An edit is a description; the picture is redrawn from it, so nothing is ever lost. */
export type Params = {
  exposure: number; brightness: number; contrast: number; highlights: number; shadows: number; whites: number; blacks: number;
  saturation: number; vibrance: number; warmth: number; tint: number;
  sharpness: number; clarity: number; noise: number; dehaze: number; vignette: number;
};
export const DEFAULT_PARAMS: Params = { exposure: 0, brightness: 0, contrast: 0, highlights: 0, shadows: 0, whites: 0, blacks: 0, saturation: 0, vibrance: 0, warmth: 0, tint: 0, sharpness: 0, clarity: 0, noise: 0, dehaze: 0, vignette: 0 };

export const SLIDERS: { group: string; items: { key: keyof Params; label: string; min: number }[] }[] = [
  { group: "Light", items: [["exposure", "Exposure"], ["brightness", "Brightness"], ["contrast", "Contrast"], ["highlights", "Highlights"], ["shadows", "Shadows"], ["whites", "Whites"], ["blacks", "Blacks"]].map(([key, label]) => ({ key: key as keyof Params, label, min: -100 })) },
  { group: "Color", items: [["saturation", "Saturation"], ["vibrance", "Vibrance"], ["warmth", "Warmth"], ["tint", "Tint"]].map(([key, label]) => ({ key: key as keyof Params, label, min: -100 })) },
  { group: "Detail", items: [{ key: "sharpness", label: "Sharpness", min: 0 }, { key: "clarity", label: "Clarity", min: -100 }, { key: "noise", label: "Noise reduction", min: 0 }, { key: "dehaze", label: "Dehaze", min: -100 }, { key: "vignette", label: "Vignette", min: 0 }] },
];

/** Curve heights at 0, 25, 50, 75 and 100% input, then the levels handles. */
export type Tone = { curve: [number, number, number, number, number]; black: number; gamma: number; white: number };
export const DEFAULT_TONE: Tone = { curve: [0, 0.25, 0.5, 0.75, 1], black: 0, gamma: 1, white: 1 };

export const ASPECTS = [
  { id: "full", label: "Original", ratio: 0 },
  { id: "feed", label: "Feed 4:5", ratio: 5 / 4 },
  { id: "story", label: "Stories 9:16", ratio: 16 / 9 },
  { id: "square", label: "Square", ratio: 1 },
  { id: "wide", label: "Wide 16:9", ratio: 9 / 16 },
] as const;
export type AspectId = (typeof ASPECTS)[number]["id"];

/** `zoom` 1 is the largest crop that fits; `cx`/`cy` place it (0..1 of the picture). */
export type Frame = { aspect: AspectId; angle: number; turns: number; flip: boolean; zoom: number; cx: number; cy: number };
export const DEFAULT_FRAME: Frame = { aspect: "full", angle: 0, turns: 0, flip: false, zoom: 1, cx: 0.5, cy: 0.5 };

export type TextStyle = "headline" | "banner" | "big" | "tag" | "stamp";
export type Mark =
  | { id: string; kind: "text"; style: TextStyle; text: string; color: string; x: number; y: number; size: number }
  | { id: string; kind: "arrow"; color: string; x: number; y: number; x2: number; y2: number; size: number }
  | { id: string; kind: "callout"; text: string; color: string; x: number; y: number; x2: number; y2: number; size: number }
  | { id: string; kind: "circle"; color: string; x: number; y: number; x2: number; y2: number; size: number };

/** A lifted object or subject, placed in picture coordinates (0..1 of the base). */
export type Layer = { id: string; name: string; image: ImageBitmap; x: number; y: number; scale: number; visible: boolean };

export type Edit = { params: Params; tone: Tone; frame: Frame; marks: Mark[]; logo: boolean; hdr: boolean };
export const freshEdit = (): Edit => ({ params: { ...DEFAULT_PARAMS }, tone: { ...DEFAULT_TONE }, frame: { ...DEFAULT_FRAME }, marks: [], logo: false, hdr: false });
