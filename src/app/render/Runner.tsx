"use client";

/** Opened by the render machine only: it hands in a job, this page draws it and uploads the files. */
import { useEffect, useRef, useState } from "react";
import { CLOUD_BYTES, cleanSpec, type CloudSize, type CloudSpec } from "@/lib/cloud";
import { stillFrame } from "@/studio/cover";
import { SIZES, encode } from "@/studio/export";
import { loadItem } from "@/studio/items";
import { fit } from "@/studio/items/types";

type Job = { spec: CloudSpec; size: CloudSize; part: number; parts: number };
declare global {
  interface Window {
    __job?: Job;
    __done?: { video: string; thumb: string | null; note: string | null };
    __error?: string;
    __progress?: number;
  }
}

const base64 = (blob: Blob) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(String(r.result).split(",")[1]);
    r.onerror = () => no(new Error("The file couldn't be read"));
    r.readAsDataURL(blob);
  });

/** Draws one piece of the film. Several of these run side by side and the pieces are joined. */
async function run(job: Job, el: HTMLCanvasElement) {
  const { part, parts: count } = job, spec = cleanSpec(job.spec);
  if (!spec) throw new Error("This template can't be read.");
  const item = await loadItem(spec.item);
  const ratio = SIZES.find((x) => x.id === job.size)!.ratio;
  const ready = await item.gather({ selection: spec.selection, style: spec.style, ratio, detail: spec.width > 1080, colors: spec.colors, values: fit(item.options, spec.values) }, () => {});
  el.width = spec.width;
  el.height = Math.round((spec.width * ratio) / 2) * 2;
  const g = el.getContext("2d")!;
  const film = ready.film({ width: el.width, height: el.height, seconds: spec.seconds, title: spec.title.trim() || ready.title, sub: spec.sub.trim() || ready.sub });
  const total = Math.round(spec.seconds * 30), from = Math.floor((total * part) / count), to = Math.floor((total * (part + 1)) / count);
  for (let i = 0; i < from; i++) film.seek(i / 30);
  const video = await encode(el, spec.seconds, (t) => film.draw(g, t), (p) => (window.__progress = p), new AbortController().signal, CLOUD_BYTES, from, to);
  const thumb = part === count - 1 ? await base64(await stillFrame(el, () => film.draw(g, spec.seconds - 0.05))) : null;
  film.dispose();
  return { video: await base64(video), thumb, note: ready.notes[0]?.slice(0, 200) ?? null };
}

export function Runner() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const started = useRef(false);
  const [state, setState] = useState("This page is used by the render machine.");

  useEffect(() => {
    const job = window.__job;
    if (!job || started.current || !canvas.current) return;
    started.current = true;
    queueMicrotask(() => setState("Rendering…"));
    run(job, canvas.current).then(
      (done) => { window.__done = done; setState("Done."); },
      (e: Error) => { window.__error = e.message; setState(e.message); },
    );
  }, []);

  return (
    <main className="wrap">
      <header className="title"><h1>Render</h1><p>{state}</p></header>
      <canvas ref={canvas} style={{ width: "100%", height: "auto" }} />
    </main>
  );
}
