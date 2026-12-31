"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AreaPicker, setArea } from "@/components/studio/AreaPicker";
import { StylePicker } from "@/components/studio/StylePicker";
import s from "@/components/studio/ui.module.css";
import { QUALITIES, SIZES, bestSize, encode, type QualityId, type SizeId } from "@/studio/export";
import { savePrefs, usePrefs } from "@/studio/store";
import { cloud, keepInGallery } from "@/studio/cloud";
import { stillFrame } from "@/studio/cover";
import { defaultTitle, gather, makeFilm, makeScene, type Parts } from "@/studio/wind/build";

const HOURS = [{ h: 24, label: "24 hours" }, { h: 48, label: "48 hours" }, { h: 120, label: "5 days" }];
const SECONDS = [15, 20, 30];
const PREVIEW_WIDTH = 720;
type Made = { url: string; file: File; note: string };

const save = (file: File, url: string) => {
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
};

export function Studio() {
  const { selection, style, colors } = usePrefs();
  const tints = JSON.stringify(colors);
  const [hours, setHours] = useState(48);
  const [size, setSize] = useState<SizeId>("feed");
  const [quality, setQuality] = useState<QualityId>("sharp");
  const [seconds, setSeconds] = useState(20);
  const [terrain, setTerrain] = useState(1);
  const [lift, setLift] = useState(1);
  const [title, setTitle] = useState("");
  const [parts, setParts] = useState<Parts | null>(null);
  const [status, setStatus] = useState<{ label: string; p: number } | null>({ label: "Starting", p: 0 });
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(true);
  const [made, setMade] = useState<Made | null>(null);
  const [exporting, setExporting] = useState<number | null>(null);
  const [retry, setRetry] = useState(0);
  const canvas = useRef<HTMLCanvasElement>(null);
  const clock = useRef(0);
  const scrub = useRef<HTMLInputElement>(null);
  const stop = useRef<AbortController | null>(null);
  const ahead = useRef<{ from: Parts; full: Promise<Parts> } | null>(null);
  const cover = useRef<Blob | null>(null);
  const [note, setNote] = useState("");
  const ratio = SIZES.find((x) => x.id === size)!.ratio;
  const area = JSON.stringify(selection);

  // 1. The map, ground and forecast. Only the choices that change them run this again.
  useEffect(() => {
    let live = true;
    const wait = setTimeout(() => {
      setError("");
      setParts(null);
      setStatus({ label: "Loading places", p: 0.02 });
      gather({ selection: JSON.parse(area), style, hours, ratio, detail: false, colors: JSON.parse(tints) }, (label, p) => live && setStatus({ label, p }))
        .then((x) => { if (live) { setParts(x); setStatus(null); } })
        .catch((e: Error) => { if (live) { setError(e.message); setStatus(null); } });
    }, 350); // several taps in a row cost one map load
    return () => { live = false; clearTimeout(wait); };
  }, [area, style, hours, ratio, retry, tints]);

  // While you watch the preview, the full-detail map loads in the background, so making the file starts at once.
  useEffect(() => {
    if (!parts || quality === "hd") return;
    const wait = setTimeout(() => {
      if (ahead.current?.from === parts) return;
      const full = gather({ ...parts.spec, detail: true }, () => {});
      full.catch(() => { ahead.current = null; });
      ahead.current = { from: parts, full };
    }, 4000);
    return () => clearTimeout(wait);
  }, [parts, quality]);

  // 2. The preview: the same drawing code as the export, at screen size.
  useEffect(() => {
    const el = canvas.current;
    if (!parts || !el || exporting !== null || made) return;
    el.width = PREVIEW_WIDTH;
    el.height = Math.round(PREVIEW_WIDTH * ratio);
    let scene, film;
    try {
      scene = makeScene(parts, terrain, lift);
      film = makeFilm(parts, scene, { width: el.width, height: el.height, seconds, title });
    } catch (e) {
      queueMicrotask(() => setError((e as Error).message));
      return;
    }
    const g = el.getContext("2d")!;
    let raf = 0, before = performance.now(), dirty = true;
    const draw = (now: number) => {
      const dt = Math.min(0.1, (now - before) / 1000);
      before = now;
      if (playing) clock.current = (clock.current + dt) % seconds;
      const t = Math.min(clock.current, seconds - 0.001);
      if (playing || dirty || Number(scrub.current?.dataset.moved)) {
        film.draw(g, t);
        dirty = false;
        if (scrub.current) {
          scrub.current.dataset.moved = "0";
          scrub.current.value = String(t);
        }
      }
      raf = requestAnimationFrame(draw);
    };
    document.fonts.ready.then(() => (raf = requestAnimationFrame(draw)));
    return () => { cancelAnimationFrame(raf); scene.dispose(); };
  }, [parts, terrain, lift, seconds, title, playing, exporting, made, ratio]);

  const drop = useCallback(() => setMade((m) => { if (m) URL.revokeObjectURL(m.url); return null; }), []);
  const change = <T,>(set: (v: T) => void) => (v: T) => { drop(); set(v); };

  async function produce(kind: "video" | "cover") {
    if (!parts) return;
    drop();
    setError("");
    setExporting(0);
    const ctl = (stop.current = new AbortController());
    let lock: WakeLockSentinel | undefined;
    try {
      lock = await navigator.wakeLock?.request("screen").catch(() => undefined);
      const want = QUALITIES.find((q) => q.id === quality)!.width;
      const out = await bestSize(want, ratio);
      const sharp = out.width > 1080 ? await (ahead.current?.from === parts ? ahead.current.full : gather({ ...parts.spec, detail: true }, () => {})) : parts;
      const el = document.createElement("canvas");
      el.width = out.width;
      el.height = out.height;
      const g = el.getContext("2d")!;
      const scene = makeScene(sharp, terrain, lift);
      try {
        const film = makeFilm(sharp, scene, { ...out, seconds, title });
        const stamp = new Date().toISOString().slice(0, 10);
        let file: File;
        if (kind === "cover") {
          film.draw(g, Math.min(clock.current, seconds - 0.001));
          const blob = await new Promise<Blob>((ok, no) => el.toBlob((b) => (b ? ok(b) : no(new Error("The picture didn't save"))), "image/png"));
          file = new File([blob], `wind-${stamp}-${out.width}x${out.height}.png`, { type: "image/png" });
        } else {
          const blob = await encode(el, seconds, (t) => film.draw(g, t), setExporting, ctl.signal);
          cover.current = await stillFrame(el, () => film.draw(g, seconds - 0.05));
          file = new File([blob], `wind-${stamp}-${out.width}x${out.height}.mp4`, { type: "video/mp4" });
        }
        setMade({ url: URL.createObjectURL(file), file, note: `${out.width} × ${out.height}, ${(file.size / 1e6).toFixed(1)} MB${out.width < want ? " (the largest this phone can encode)" : ""}` });
      } finally {
        scene.dispose();
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    } finally {
      lock?.release();
      setExporting(null);
    }
  }

  const share = () => made && navigator.share({ files: [made.file] }).catch(() => {});

  const name = title.trim() || (parts ? defaultTitle(parts) : "Wind gusts");
  const spec = { selection, style, hours, seconds, title, terrain, lift, width: quality === "hd" ? 1080 : 1440, colors };
  async function ask(label: string, work: () => Promise<unknown>) {
    setNote("Sending…");
    try {
      await work();
      setNote(label);
    } catch (e) {
      setNote((e as Error).message);
    }
  }
  const keep = () => made && cover.current && ask("Saved to your gallery.", () => keepInGallery(name, size, made.file, cover.current!));

  // What to know before posting.
  const age = parts ? (parts.spec.hours && Math.round((parts.loaded - parts.field.run.getTime()) / 3_600_000)) : 0;
  const warnings = parts ? [
    age > 12 ? `The newest forecast run is ${age} hours old.` : "",
    parts.plate.provider !== "mapbox" ? "Your map provider didn't answer, so the free backup map is used." : "",
  ].filter(Boolean) : [];

  return (
    <main className="wrap">
      <header className="title">
        <h1>3D Wind Gusts</h1>
        <p>Live NOAA forecast over 3D terrain, on any of your maps.</p>
      </header>

      <div className={s.stage}>
        <div className={s.frame} style={{ width: `min(100%, ${(46 / ratio).toFixed(1)}svh)`, aspectRatio: `1 / ${ratio}` }}>
          {made ? (
            made.file.type.startsWith("video") ? <video src={made.url} controls playsInline autoPlay loop muted /> :
              // eslint-disable-next-line @next/next/no-img-element
              <img src={made.url} alt="Saved cover" style={{ width: "100%", height: "100%" }} />
          ) : <canvas ref={canvas} aria-label="Video preview" />}
          {(status || exporting !== null) && (
            <div className={s.busy} role="status">
              <span className={s.spinner} aria-hidden />
              <b>{exporting !== null ? `Making your file… ${Math.round(exporting * 100)}%` : status!.label}</b>
              <div className={s.bar}><i style={{ transform: `scaleX(${exporting ?? status!.p})` }} /></div>
              {exporting !== null && <button type="button" className="btn" onClick={() => stop.current?.abort()}>Cancel</button>}
            </div>
          )}
        </div>
        {!made && parts && exporting === null && (
          <div className={s.scrub}>
            <button type="button" aria-label={playing ? "Pause" : "Play"} onClick={() => setPlaying(!playing)}>{playing ? "❚❚" : "▶"}</button>
            <input ref={scrub} type="range" className={s.range} min={0} max={seconds} step={0.05} defaultValue={0} aria-label="Position in the video" onChange={(e) => { setPlaying(false); clock.current = Number(e.target.value); e.target.dataset.moved = "1"; }} />
          </div>
        )}
      </div>

      {error && (
        <section className="glow" style={{ ["--g" as string]: "255, 141, 155" }} role="alert">
          <p style={{ margin: "0 0 10px" }}>{error}</p>
          <button type="button" className="btn" onClick={() => { setError(""); setRetry((n) => n + 1); }}>Try again</button>
        </section>
      )}

      {made && (
        <section className="glow" style={{ ["--g" as string]: "103, 224, 163" }}>
          <p className={s.label}>Ready: {made.note}</p>
          <div className={s.row}>
            <button type="button" className="btn btn-gold" onClick={() => save(made.file, made.url)}>Save to phone</button>
            {typeof navigator !== "undefined" && "share" in navigator && <button type="button" className="btn" onClick={share}>Share</button>}
            {made.file.type.startsWith("video") && made.file.size < 50e6 && <button type="button" className="btn" onClick={keep}>Keep in gallery</button>}
            <button type="button" className="btn" onClick={drop}>Back to preview</button>
          </div>
        </section>
      )}

      <div className={s.row}>
        <button type="button" className="btn btn-gold" disabled={!parts || exporting !== null} onClick={() => produce("video")}>Make video</button>
        <button type="button" className="btn" disabled={!parts || exporting !== null} onClick={() => produce("cover")}>Save this frame</button>
      </div>

      {warnings.length > 0 && (
        <section className="glow" style={{ ["--g" as string]: "255, 190, 90" }}>
          <p className={s.label}>Check before posting</p>
          {warnings.map((w) => <p key={w} className="hint">{w}</p>)}
        </section>
      )}

      <section className="glow" style={{ ["--g" as string]: "96, 214, 160" }}>
        <p className={s.label}>Make it without your phone</p>
        <p className="hint" style={{ marginBottom: 10 }}>A free render machine builds it and sends it to your Gallery. You can close the app.</p>
        <div className={s.row}>
          <button type="button" className="btn btn-gold" onClick={() => ask("Queued. It lands in your Gallery in a few minutes.", () => cloud({ action: "render", name, spec, sizes: [size] }))}>Render {size === "feed" ? "Feed" : "Stories"}</button>
          <button type="button" className="btn" onClick={() => ask("Both sizes queued.", () => cloud({ action: "render", name, spec, sizes: ["feed", "story"] }))}>Both sizes</button>
        </div>
        <div className={s.row} style={{ marginTop: 10 }}>
          <button type="button" className="btn" onClick={() => ask("Saved as a template.", () => cloud({ action: "save", name, spec, sizes: [size] }))}>Save template</button>
          <button type="button" className="btn" onClick={() => ask("Added to your Morning Pack.", () => cloud({ action: "save", name, spec, sizes: [size], morning: true }))}>Add to Morning Pack</button>
        </div>
        {note && <p className="hint" role="status" style={{ marginTop: 10 }}>{note}</p>}
      </section>

      <section className="glow">
        <div className={s.group}>
          <p className={s.label}>Shape</p>
          <div className={s.seg}>{SIZES.map((x) => <button key={x.id} type="button" aria-pressed={size === x.id} onClick={() => change(setSize)(x.id)}>{x.label}</button>)}</div>
          <p className={s.label}>Forecast</p>
          <div className={s.seg}>{HOURS.map((x) => <button key={x.h} type="button" aria-pressed={hours === x.h} onClick={() => change(setHours)(x.h)}>{x.label}</button>)}</div>
          <p className={s.label}>Video length</p>
          <div className={s.seg}>{SECONDS.map((x) => <button key={x} type="button" aria-pressed={seconds === x} onClick={() => change(setSeconds)(x)}>{x} sec</button>)}</div>
          <p className={s.label}>Quality</p>
          <div className={s.seg}>{QUALITIES.map((x) => <button key={x.id} type="button" aria-pressed={quality === x.id} onClick={() => change(setQuality)(x.id)}>{x.label}</button>)}</div>
        </div>
      </section>

      <section className="glow" style={{ ["--g" as string]: "169, 139, 255" }}>
        <p className={s.label}>Area</p>
        <AreaPicker value={selection} onChange={(v) => { drop(); setArea(v); }} />
      </section>

      <section className="glow" style={{ ["--g" as string]: "242, 199, 92" }}>
        <p className={s.label}>Map</p>
        <StylePicker value={style} onChange={(v) => { drop(); savePrefs({ style: v }); }} />
      </section>

      <section className="glow">
        <div className={s.group}>
          <label className={s.label} htmlFor="title">Title</label>
          <input id="title" className={s.text} value={title} maxLength={46} placeholder={parts ? defaultTitle(parts) : "Wind gusts"} onChange={(e) => change(setTitle)(e.target.value)} />
          <label className={s.label} htmlFor="terrain">Terrain height</label>
          <input id="terrain" type="range" className={s.range} min={0} max={2.5} step={0.1} value={terrain} onChange={(e) => change(setTerrain)(Number(e.target.value))} />
          <label className={s.label} htmlFor="lift">Wind lift</label>
          <input id="lift" type="range" className={s.range} min={0} max={2.5} step={0.1} value={lift} onChange={(e) => change(setLift)(Number(e.target.value))} />
        </div>
      </section>
    </main>
  );
}
