/**
 * The basemap "plate": one of the Weather Center's styles, rendered flat and top-down without
 * labels, so the 3D scene can drape it over real terrain. One map load per plate.
 */
import "maplibre-gl/dist/maplibre-gl.css";
import "mapbox-gl/dist/mapbox-gl.css";
import { claimMapbox, mapboxToken, type MapProvider } from "@/map/provider";
import { buildStyle, type StyleId } from "@/map/styles";
import type { Box } from "./geo";
import { latAt, lonAt } from "./geo";

export type Plate = { canvas: HTMLCanvasElement; provider: MapProvider };

async function render(provider: MapProvider, style: StyleId, box: Box, width: number, height: number): Promise<HTMLCanvasElement> {
  const host = document.createElement("div");
  // Laid out at half size and drawn at double density: line weights stay readable.
  const cw = Math.round(width / 2), ch = Math.round(height / 2);
  host.style.cssText = `position:fixed;left:-99999px;top:0;width:${cw}px;height:${ch}px`;
  document.body.append(host);

  const spec = buildStyle(provider, style, undefined, { phone: true });
  spec.layers = spec.layers.filter((l) => l.type !== "symbol" && l.type !== "circle");
  const center: [number, number] = [lonAt((box.x0 + box.x1) / 2), latAt((box.y0 + box.y1) / 2)];
  const zoom = Math.log2(cw / (512 * (box.x1 - box.x0)));
  const common = { container: host, style: spec as never, center, zoom, interactive: false, attributionControl: false, fadeDuration: 0 };

  let map: { once(e: string, f: () => void): void; on(e: string, f: (x: { error?: { status?: number } }) => void): void; remove(): void; getCanvas(): HTMLCanvasElement };
  if (provider === "mapbox") {
    const mb = (await import("mapbox-gl")).default;
    mb.accessToken = mapboxToken()!;
    map = new mb.Map({ ...common, projection: "mercator", preserveDrawingBuffer: true, pixelRatio: 2 } as never) as never;
  } else {
    const ml = await import("maplibre-gl");
    ml.setWorkerUrl(`/vendor/maplibre/${ml.getVersion()}/maplibre-gl-worker.mjs`);
    map = new ml.Map({ ...common, pixelRatio: 2, maxCanvasSize: [8192, 8192], canvasContextAttributes: { preserveDrawingBuffer: true } } as never) as never;
  }

  try {
    await new Promise<void>((resolve, reject) => {
      // A slow tile must not stall the film: after 25 s take what has arrived.
      const timer = setTimeout(resolve, 25_000);
      map.on("error", (e) => {
        if (e.error?.status === 401 || e.error?.status === 403 || e.error?.status === 429) {
          clearTimeout(timer);
          reject(new Error("map refused"));
        }
      });
      map.once("idle", () => {
        clearTimeout(timer);
        resolve();
      });
    });
    const src = map.getCanvas(), out = document.createElement("canvas");
    out.width = width;
    out.height = height;
    out.getContext("2d")!.drawImage(src, 0, 0, width, height);
    return out;
  } finally {
    map.remove();
    host.remove();
  }
}

const cache = new Map<string, Promise<Plate>>();

export function basemapPlate(style: StyleId, box: Box, width: number, height: number): Promise<Plate> {
  const key = [style, box.x0, box.y0, box.x1, box.y1, width].join();
  let p = cache.get(key);
  if (!p) {
    p = (async () => {
      if (claimMapbox()) {
        try {
          return { canvas: await render("mapbox", style, box, width, height), provider: "mapbox" as const };
        } catch {
          /* fall through to the free map */
        }
      }
      return { canvas: await render("maplibre", style, box, width, height), provider: "maplibre" as const };
    })();
    cache.set(key, p);
    p.catch(() => cache.delete(key));
  }
  return p;
}
