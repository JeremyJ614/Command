"use client";

import { useEffect, useRef, useState } from "react";
import { canShare, download } from "@/editor/save";
import { clipSeconds, probe, renderVideo, type Clip, type RenderOptions } from "@/editor/video";
import s from "./editor.module.css";

const SHAPES = [
  { id: "feed", label: "Feed 4:5", w: 1080, h: 1350 },
  { id: "story", label: "Stories 9:16", w: 1080, h: 1920 },
  { id: "wide", label: "Wide 16:9", w: 1920, h: 1080 },
] as const;
const FITS: { id: RenderOptions["fit"]; label: string }[] = [
  { id: "smart", label: "Follow the action" },
  { id: "center", label: "Center crop" },
  { id: "whole", label: "Whole shot" },
];
const SPEEDS = [0.25, 0.5, 1, 1.5, 2, 4, 8];

export function VideoEditor() {
  const [clips, setClips] = useState<Clip[]>([]);
  const [shape, setShape] = useState<(typeof SHAPES)[number]["id"]>("feed");
  const [fit, setFit] = useState<RenderOptions["fit"]>("smart");
  const [progress, setProgress] = useState<number | null>(null);
  const [made, setMade] = useState<{ file: File; url: string } | null>(null);
  const [error, setError] = useState("");
  const [adding, setAdding] = useState(false);
  const stop = useRef<AbortController | null>(null);
  useEffect(() => () => void (made && URL.revokeObjectURL(made.url)), [made]);

  const add = async (files: FileList | null) => {
    setError("");
    const list = [...(files ?? [])];
    setAdding(true);
    for (const f of list) {
      try {
        const clip = await probe(f);
        setClips((all) => [...all, clip]);
      } catch (e) {
        setError(e instanceof Error ? e.message : "That video didn't open.");
      }
    }
    setAdding(false);
  };
  const set = (id: string, p: Partial<Clip>) => setClips((all) => all.map((c) => (c.id === id ? { ...c, ...p } : c)));
  const move = (i: number, by: number) =>
    setClips((all) => {
      const next = [...all];
      [next[i], next[i + by]] = [next[i + by], next[i]];
      return next;
    });
  const seconds = clips.reduce((n, c) => n + clipSeconds(c), 0);

  const make = async () => {
    const size = SHAPES.find((x) => x.id === shape)!;
    stop.current = new AbortController();
    setError("");
    setMade(null);
    setProgress(0);
    try {
      const blob = await renderVideo(clips, { width: size.w, height: size.h, fit }, setProgress, stop.current.signal);
      const file = new File([blob], `edit-${shape}.mp4`, { type: "video/mp4" });
      setMade({ file, url: URL.createObjectURL(file) });
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError(e instanceof Error ? e.message : "The video didn't finish.");
    }
    setProgress(null);
  };

  return (
    <>
      <label className={`btn ${clips.length ? "" : "btn-gold"} ${s.pick}`}>
        {clips.length ? "Add more clips" : "Open videos"}
        <input type="file" accept="video/*" multiple onChange={(e) => (add(e.target.files), (e.target.value = ""))} />
      </label>
      {!clips.length && <p className="hint">Join clips, ramp the speed and reframe for Facebook. The finished video is silent.</p>}
      {error && <p className={s.error}>{error}</p>}
      {clips.map((c, i) => (
        <section key={c.id} className={`glow ${s.stack}`}>
          <div className={s.layer}>
            <b>
              {i + 1}. {c.file.name}
            </b>
            <button className={s.chip} disabled={i === 0} aria-label="Move earlier" onClick={() => move(i, -1)}>
              Up
            </button>
            <button className={s.chip} disabled={i === clips.length - 1} aria-label="Move later" onClick={() => move(i, 1)}>
              Down
            </button>
            <button className={s.chip} onClick={() => setClips((all) => all.filter((x) => x.id !== c.id))}>
              Remove
            </button>
          </div>
          {(["start", "end"] as const).map((k) => (
            <label key={k} className={s.slider}>
              <span>{k === "start" ? "Start at" : "End at"}</span>
              <b>{c[k].toFixed(1)}s</b>
              <input type="range" min={0} max={c.duration} step={0.1} value={c[k]} onChange={(e) => set(c.id, k === "start" ? { start: Math.min(Number(e.target.value), c.end - 0.2) } : { end: Math.max(Number(e.target.value), c.start + 0.2) })} />
            </label>
          ))}
          <div className={s.pair}>
            {(["speedIn", "speedOut"] as const).map((k) => (
              <label key={k}>
                <span>{k === "speedIn" ? "Speed at start" : "Speed at end"}</span>
                <select value={c[k]} onChange={(e) => set(c.id, { [k]: Number(e.target.value) })}>
                  {SPEEDS.map((v) => (
                    <option key={v} value={v}>
                      {v}x
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
        </section>
      ))}
      {!!clips.length && (
        <section className={`glow ${s.stack}`}>
          <div className={s.row}>
            {SHAPES.map((x) => (
              <button key={x.id} className={`${s.chip} ${shape === x.id ? s.on : ""}`} onClick={() => setShape(x.id)}>
                {x.label}
              </button>
            ))}
          </div>
          <div className={s.row}>
            {FITS.map((x) => (
              <button key={x.id} className={`${s.chip} ${fit === x.id ? s.on : ""}`} onClick={() => setFit(x.id)}>
                {x.label}
              </button>
            ))}
          </div>
          <p className="hint">
            {seconds.toFixed(1)} seconds finished, {clips.length} clip{clips.length > 1 ? "s" : ""}. Speed changes smoothly from start to end.
          </p>
          {progress === null ? (
            <button className="btn btn-gold" disabled={adding} onClick={make}>
              {adding ? "Opening clips" : "Make video"}
            </button>
          ) : (
            <>
              <div className={s.bar}>
                <i style={{ transform: `scaleX(${progress})` }} />
              </div>
              <button className="btn" onClick={() => stop.current?.abort()}>
                Stop ({Math.round(progress * 100)}%)
              </button>
            </>
          )}
          {made && (
            <>
              <video className={s.view} src={made.url} controls muted playsInline loop />
              <p className="hint">{(made.file.size / 1e6).toFixed(1)} MB</p>
              {canShare([made.file]) && (
                <button className="btn btn-gold" onClick={() => navigator.share({ files: [made.file] }).catch(() => {})}>
                  Share
                </button>
              )}
              <button className="btn" onClick={() => download([made.file])}>
                Download
              </button>
            </>
          )}
        </section>
      )}
    </>
  );
}
