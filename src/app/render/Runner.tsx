"use client";

/** Opened by the render machine only: it hands in a job, this page draws it and uploads the files. */
import { useEffect, useRef, useState } from "react";
import { CLOUD_BYTES, type CloudSize, type CloudSpec } from "@/lib/cloud";
import { stillFrame } from "@/studio/cover";
import { SIZES, encode } from "@/studio/export";
import { gather, makeFilm, makeScene } from "@/studio/wind/build";

type Job = { spec: CloudSpec; size: CloudSize; video: string; thumb: string };
declare global {
  interface Window {
    __job?: Job;
    __done?: { bytes: number; note: string | null };
    __error?: string;
    __progress?: number;
  }
}

async function put(url: string, blob: Blob) {
  const r = await fetch(url, { method: "PUT", headers: { "Content-Type": blob.type }, body: blob });
  if (!r.ok) throw new Error(`Upload refused (${r.status})`);
}

async function run(job: Job, el: HTMLCanvasElement) {
  const { spec } = job;
  const ratio = SIZES.find((x) => x.id === job.size)!.ratio;
  const parts = await gather({ selection: spec.selection, style: spec.style, hours: spec.hours, ratio, detail: spec.width > 1080 }, () => {});
  el.width = spec.width;
  el.height = Math.round((spec.width * ratio) / 2) * 2;
  const g = el.getContext("2d")!;
  const scene = makeScene(parts, spec.terrain, spec.lift);
  const film = makeFilm(parts, scene, { width: el.width, height: el.height, seconds: spec.seconds, title: spec.title });
  const video = await encode(el, spec.seconds, (t) => film.draw(g, t), (p) => (window.__progress = p), new AbortController().signal, CLOUD_BYTES);
  const thumb = await stillFrame(el, () => film.draw(g, spec.seconds - 0.05));
  scene.dispose();
  await put(job.video, video);
  await put(job.thumb, thumb);
  return { bytes: video.size, note: parts.plate.provider === "mapbox" ? null : "Made with the free backup map." };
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
