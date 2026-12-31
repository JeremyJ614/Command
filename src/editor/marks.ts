/** Text in weather styles, arrows, circles and callouts, drawn and grabbed in picture coordinates. */
import type { Fonts } from "@/studio/broadcast";
import type { Mark, TextStyle } from "./types";

export const STYLES: { id: TextStyle; label: string }[] = [
  { id: "headline", label: "Headline" },
  { id: "banner", label: "Alert banner" },
  { id: "big", label: "Big number" },
  { id: "tag", label: "Label" },
  { id: "stamp", label: "Data stamp" },
];
export const COLORS = ["#f5c86b", "#ffffff", "#ff4a64", "#ffa53a", "#ecec55", "#43e0b4", "#27b4ff", "#a98bff"];

type Box = { x: number; y: number; w: number; h: number };
export type Handle = { mark: Mark; point: "body" | "end"; dx: number; dy: number };

function textBlock(g: CanvasRenderingContext2D, m: Extract<Mark, { kind: "text" }>, W: number, font: Fonts): Box {
  const s = (m.size / 100) * W, lines = m.text.split("\n");
  const face = m.style === "tag" || m.style === "stamp" ? `700 ${s * 0.62}px ${font.mono}` : `800 ${s * (m.style === "big" ? 2.4 : m.style === "banner" ? 0.9 : 1.15)}px ${font.display}`;
  g.font = face;
  g.textBaseline = "alphabetic";
  g.textAlign = "left";
  const lh = s * (m.style === "big" ? 2.3 : m.style === "tag" || m.style === "stamp" ? 0.95 : 1.15);
  const tw = Math.max(1, ...lines.map((l) => g.measureText(l).width));
  const pad = m.style === "headline" || m.style === "big" ? s * 0.18 : s * 0.42;
  const box = { x: m.x * W - tw / 2 - pad, y: 0, w: tw + pad * 2, h: lines.length * lh + pad };
  box.y = m.y * (g.canvas.height) - box.h / 2;
  g.save();
  if (m.style === "banner") {
    g.shadowColor = "rgba(0,0,0,0.55)";
    g.shadowBlur = s * 0.5;
    g.fillStyle = m.color;
    g.beginPath();
    g.roundRect(box.x, box.y, box.w, box.h, s * 0.18);
    g.fill();
  } else if (m.style === "tag" || m.style === "stamp") {
    g.fillStyle = "rgba(6,10,20,0.82)";
    g.beginPath();
    g.roundRect(box.x, box.y, box.w, box.h, s * 0.22);
    g.fill();
    g.strokeStyle = m.color;
    g.lineWidth = s * 0.05;
    g.stroke();
    if (m.style === "stamp") {
      g.fillStyle = m.color;
      g.fillRect(box.x, box.y + box.h * 0.16, s * 0.1, box.h * 0.68);
    }
  }
  lines.forEach((line, i) => {
    const x = m.x * W - (m.style === "stamp" ? tw / 2 : g.measureText(line).width / 2), y = box.y + pad / 2 + lh * (i + 0.8);
    if (m.style === "headline" || m.style === "big") {
      g.lineJoin = "round";
      g.lineWidth = s * 0.16;
      g.strokeStyle = "rgba(2,4,10,0.85)";
      g.strokeText(line, x, y);
      g.shadowColor = m.color;
      g.shadowBlur = s * 0.45;
    }
    const lightBanner = m.style === "banner" && ["#ffffff", "#ecec55", "#f5c86b", "#43e0b4"].includes(m.color);
    g.fillStyle = m.style === "banner" ? (lightBanner ? "#0b0f1d" : "#ffffff") : m.style === "tag" || (m.style === "stamp" && i > 0) ? "#f4efe2" : m.color;
    g.fillText(line, x, y);
    g.shadowBlur = 0;
  });
  g.restore();
  return box;
}

function arrow(g: CanvasRenderingContext2D, x: number, y: number, x2: number, y2: number, w: number, color: string) {
  const a = Math.atan2(y2 - y, x2 - x), head = w * 3.4;
  g.save();
  g.lineCap = "round";
  g.lineJoin = "round";
  for (const [stroke, extra] of [["rgba(2,4,10,0.8)", w * 0.8], [color, 0]] as const) {
    g.strokeStyle = g.fillStyle = stroke;
    g.lineWidth = w + extra;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x2 - Math.cos(a) * head * 0.7, y2 - Math.sin(a) * head * 0.7);
    g.stroke();
    g.beginPath();
    g.moveTo(x2, y2);
    g.lineTo(x2 - Math.cos(a - 0.46) * head, y2 - Math.sin(a - 0.46) * head);
    g.lineTo(x2 - Math.cos(a + 0.46) * head, y2 - Math.sin(a + 0.46) * head);
    g.closePath();
    g.lineWidth = extra || 1;
    g.stroke();
    g.fill();
  }
  g.restore();
}

/** Draws every mark and returns where each one is, for touch. */
export function drawMarks(g: CanvasRenderingContext2D, marks: Mark[], font: Fonts, selected?: string) {
  const W = g.canvas.width, H = g.canvas.height, boxes = new Map<string, Box>();
  for (const m of marks) {
    const w = (m.size / 100) * W * 0.22;
    if (m.kind === "text") boxes.set(m.id, textBlock(g, m, W, font));
    else {
      const x = m.x * W, y = m.y * H, x2 = m.x2 * W, y2 = m.y2 * H;
      if (m.kind === "arrow") arrow(g, x, y, x2, y2, w, m.color);
      else if (m.kind === "circle") {
        g.save();
        for (const [style, width] of [["rgba(2,4,10,0.75)", w * 1.8], [m.color, w]] as const) {
          g.strokeStyle = style;
          g.lineWidth = width;
          g.beginPath();
          g.ellipse(x, y, Math.max(4, Math.abs(x2 - x)), Math.max(4, Math.abs(y2 - y)), 0, 0, Math.PI * 2);
          g.stroke();
        }
        g.restore();
      } else {
        arrow(g, x2, y2, x, y, w * 0.7, m.color);
        const b = textBlock(g, { id: m.id, kind: "text", style: "tag", text: m.text, color: m.color, x: m.x2, y: m.y2, size: m.size }, W, font);
        boxes.set(m.id, b);
      }
      if (m.kind === "circle") boxes.set(m.id, { x: x - Math.abs(x2 - x), y: y - Math.abs(y2 - y), w: Math.abs(x2 - x) * 2, h: Math.abs(y2 - y) * 2 });
      if (m.kind === "arrow") boxes.set(m.id, { x: Math.min(x, x2), y: Math.min(y, y2), w: Math.abs(x2 - x), h: Math.abs(y2 - y) });
    }
    if (m.id === selected) {
      const b = boxes.get(m.id)!;
      g.save();
      g.setLineDash([W * 0.012, W * 0.01]);
      g.strokeStyle = "#ffffff";
      g.lineWidth = W * 0.003;
      g.strokeRect(b.x - W * 0.01, b.y - W * 0.01, b.w + W * 0.02, b.h + W * 0.02);
      if (m.kind !== "text") {
        g.setLineDash([]);
        g.fillStyle = "#ffffff";
        for (const [px, py] of [[m.x * W, m.y * H], [m.x2 * W, m.y2 * H]]) {
          g.beginPath();
          g.arc(px, py, W * 0.016, 0, Math.PI * 2);
          g.fill();
        }
      }
      g.restore();
    }
  }
  return boxes;
}

/** What a finger at (x, y), 0..1 of the picture, has taken hold of. */
export function grab(marks: Mark[], boxes: Map<string, Box>, x: number, y: number, W: number, H: number): Handle | null {
  const near = (px: number, py: number) => Math.hypot((x - px) * W, (y - py) * H) < W * 0.05;
  for (const m of [...marks].reverse()) {
    if (m.kind !== "text" && near(m.x2, m.y2)) return { mark: m, point: "end", dx: x - m.x2, dy: y - m.y2 };
    const b = boxes.get(m.id);
    const pad = W * 0.03;
    if ((m.kind !== "text" && near(m.x, m.y)) || (b && x * W > b.x - pad && x * W < b.x + b.w + pad && y * H > b.y - pad && y * H < b.y + b.h + pad)) return { mark: m, point: "body", dx: x - m.x, dy: y - m.y };
  }
  return null;
}

/** The mark after being dragged to (x, y). */
export function dragged(h: Handle, x: number, y: number): Mark {
  const m = h.mark;
  if (m.kind !== "text" && h.point === "end") return { ...m, x2: x - h.dx, y2: y - h.dy };
  const nx = x - h.dx, ny = y - h.dy;
  return m.kind === "text" ? { ...m, x: nx, y: ny } : { ...m, x: nx, y: ny, x2: m.x2 + nx - m.x, y2: m.y2 + ny - m.y };
}
