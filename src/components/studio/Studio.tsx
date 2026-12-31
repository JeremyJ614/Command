"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { AreaPicker, setArea } from "./AreaPicker";
import { StylePicker } from "./StylePicker";
import s from "./ui.module.css";
import { QUALITIES, SIZES, bestSize, encode, type QualityId, type SizeId } from "@/studio/export";
import { savePrefs, usePrefs } from "@/studio/store";
import { cloud, keepInGallery } from "@/studio/cloud";
import { stillFrame } from "@/studio/cover";
import { loadItem } from "@/studio/items";
import { defaults, fit, type Ask, type Film, type Ready, type Studio as Item, type Values } from "@/studio/items/types";
import type { Selection } from "@/studio/places";
import { Options } from "./Options";

const PREVIEW_WIDTH = 720;
type Made = { url: string; file: File; note: string };
type Loaded = { ask: Ask; ready: Ready };
type Memory = { values?: Values; selection?: Selection; seconds?: number; size?: SizeId; quality?: QualityId };
const memory = (id: string): Memory => {
  try {
    return JSON.parse(localStorage.getItem(`wx:item:${id}`) ?? "{}");
  } catch {
    return {};
  }
};

const save = (file: File, url: string) => {
  const a = document.createElement("a");
  a.href = url;
  a.download = file.name;
  a.click();
};

type Props = { id: string; hub: "videos" | "pages"; title: string; blurb: string };

/** Opens an item: its code, then the way it was last set up on this phone. */
export function Studio(props: Props) {
  const [item, setItem] = useState<{ item: Item; memory: Memory } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => { loadItem(props.id).then((x) => setItem({ item: x, memory: memory(props.id) }), (e: Error) => setError(e.message)); }, [props.id]);
  if (item) return <Room {...props} {...item} />;
  return (
    <main className="wrap">
      <header className="title"><h1>{props.title}</h1><p>{props.blurb}</p></header>
      {error ? <p role="alert">{error}</p> : <div className={s.stage}><div className={s.frame} style={{ width: "min(100%, 36.8svh)", aspectRatio: "4 / 5" }}><div className={s.busy} role="status"><span className={s.spinner} aria-hidden /><b>Opening</b></div></div></div>}
    </main>
  );
}

function Room({ id, hub, title: heading, blurb, item, memory: was }: Props & { item: Item; memory: Memory }) {
  const { selection: mine, style, colors } = usePrefs();
  const tints = JSON.stringify(colors);
  const [values, setValues] = useState<Values>(() => fit(item.options, was.values));
  const [own, setOwn] = useState<Selection | null>(was.selection ?? null);
  const selection = item.area === "mine" ? mine : (own ?? (item.area === "none" || item.area === "place" ? mine : item.area));
  const [size, setSize] = useState<SizeId>(was.size ?? "feed");
  const [quality, setQuality] = useState<QualityId>(was.quality ?? "sharp");
  const [seconds, setSeconds] = useState(item.seconds.choices.includes(was.seconds ?? 0) ? was.seconds! : item.seconds.value);
  const [title, setTitle] = useState("");
  const [sub, setSub] = useState("");
  const [parts, setParts] = useState<Loaded | null>(null);
  const [status, setStatus] = useState<{ label: string; p: number } | null>({ label: "Starting", p: 0 });
  const [error, setError] = useState("");
  const [playing, setPlaying] = useState(true);
  const [made, setMade] = useState<Made | null>(null);
  const [exporting, setExporting] = useState<number | null>(null);
  const [retry, setRetry] = useState(0);
  const chosen = JSON.stringify(values);
  const canvas = useRef<HTMLCanvasElement>(null);
  const clock = useRef(0);
  const scrub = useRef<HTMLInputElement>(null);
  const stop = useRef<AbortController | null>(null);
  const ahead = useRef<{ from: Loaded; full: Promise<Loaded> } | null>(null);
  const cover = useRef<Blob | null>(null);
  const [note, setNote] = useState("");
  const ratio = SIZES.find((x) => x.id === size)!.ratio;
  const area = JSON.stringify(selection);
  const load = useCallback((ask: Ask, tell: (label: string, p: number) => void): Promise<Loaded> => item.gather(ask, tell).then((ready) => ({ ask, ready })), [item]);

  useEffect(() => {
    localStorage.setItem(`wx:item:${id}`, JSON.stringify({ values, seconds, size, quality, ...(own ? { selection: own } : {}) }));
  }, [id, values, seconds, size, quality, own]);

  // 1. The map, ground and forecast. Only the choices that change them run this again.
  useEffect(() => {
    let live = true;
    const wait = setTimeout(() => {
      setError("");
      setParts(null);
      setStatus({ label: "Loading places", p: 0.02 });
      load({ selection: JSON.parse(area), style, ratio, detail: false, colors: JSON.parse(tints), values: JSON.parse(chosen) }, (label, p) => live && setStatus({ label, p }))
        .then((x) => { if (live) { setParts(x); setStatus(null); } })
        .catch((e: Error) => { if (live) { setError(e.message); setStatus(null); } });
    }, 350); // several taps in a row cost one map load
    return () => { live = false; clearTimeout(wait); };
  }, [load, area, style, ratio, retry, tints, chosen]);

  // While you watch the preview, the full-detail map loads in the background, so making the file starts at once.
  useEffect(() => {
    if (!parts || quality === "hd") return;
    const wait = setTimeout(() => {
      if (ahead.current?.from === parts) return;
      const full = load({ ...parts.ask, detail: true }, () => {});
      full.catch(() => { ahead.current = null; });
      ahead.current = { from: parts, full };
    }, 4000);
    return () => clearTimeout(wait);
  }, [parts, quality, load]);

  // 2. The preview: the same drawing code as the export, at screen size.
  useEffect(() => {
    const el = canvas.current;
    if (!parts || !el || exporting !== null || made) return;
    el.width = PREVIEW_WIDTH;
    el.height = Math.round(PREVIEW_WIDTH * ratio);
    let film: Film;
    try {
      film = parts.ready.film({ width: el.width, height: el.height, seconds, title: title.trim() || parts.ready.title, sub: sub.trim() || parts.ready.sub });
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
    return () => { cancelAnimationFrame(raf); film.dispose(); };
  }, [parts, seconds, title, sub, playing, exporting, made, ratio]);

  const drop = useCallback(() => setMade((m) => { if (m) URL.revokeObjectURL(m.url); return null; }), []);
  const change = <T,>(set: (v: T) => void) => (v: T) => { drop(); set(v); };

  async function produce(kind: "video" | "cover", at?: number) {
    if (!parts) return;
    drop();
    setError("");
    setExporting(0);
    const ctl = (stop.current = new AbortController());
    let lock: WakeLockSentinel | undefined;
    try {
      lock = await navigator.wakeLock?.request("screen").catch(() => undefined);
      const want = QUALITIES.find((q) => q.id === quality)!.width;
      const out = kind === "cover" ? { width: want, height: Math.round((want * ratio) / 2) * 2 } : await bestSize(want, ratio);
      const sharp = out.width > 1080 ? await (ahead.current?.from === parts ? ahead.current.full : load({ ...parts.ask, detail: true }, () => {})) : parts;
      const el = document.createElement("canvas");
      el.width = out.width;
      el.height = out.height;
      const g = el.getContext("2d")!;
      const film = sharp.ready.film({ ...out, seconds, title: title.trim() || parts.ready.title, sub: sub.trim() || parts.ready.sub });
      try {
        const stamp = new Date().toISOString().slice(0, 10);
        let file: File;
        if (kind === "cover") {
          film.draw(g, at ?? Math.min(clock.current, seconds - 0.001));
          const blob = await new Promise<Blob>((ok, no) => el.toBlob((b) => (b ? ok(b) : no(new Error("The picture didn't save"))), "image/png"));
          file = new File([blob], `${id}-${stamp}-${out.width}x${out.height}.png`, { type: "image/png" });
        } else {
          const blob = await encode(el, seconds, (t) => film.draw(g, t), setExporting, ctl.signal);
          cover.current = await stillFrame(el, () => film.draw(g, seconds - 0.05));
          file = new File([blob], `${id}-${stamp}-${out.width}x${out.height}.mp4`, { type: "video/mp4" });
        }
        setMade({ url: URL.createObjectURL(file), file, note: `${out.width} × ${out.height}, ${(file.size / 1e6).toFixed(1)} MB${out.width < want ? " (the largest this phone can encode)" : ""}` });
      } finally {
        film.dispose();
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setError((e as Error).message);
    } finally {
      lock?.release();
      setExporting(null);
    }
  }

  const share = () => made && navigator.share({ files: [made.file] }).catch(() => {});

  const name = title.trim() || parts?.ready.title || heading;
  const spec = { item: id, selection, style, seconds, title, sub, width: quality === "hd" ? 1080 : 1440, colors, values };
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

  const warnings = parts?.ready.notes ?? [];
  const idle = parts && exporting === null;

  return (
    <main className="wrap">
      <header className="title">
        <h1>{heading}</h1>
        <p>{blurb}</p>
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
        {hub === "pages" && <button type="button" className="btn btn-gold" disabled={!idle} onClick={() => produce("cover", seconds - 0.05)}>Make picture</button>}
        <button type="button" className={hub === "videos" ? "btn btn-gold" : "btn"} disabled={!idle} onClick={() => produce("video")}>Make video</button>
        <button type="button" className="btn" disabled={!idle} onClick={() => produce("cover")}>Save this frame</button>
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

      {item.options.length > 0 && (
        <section className="glow" style={{ ["--g" as string]: "108, 155, 255" }}>
          <Options options={item.options} values={values} onChange={(v) => { drop(); setValues(v); }} />
          {JSON.stringify(values) !== JSON.stringify(defaults(item.options)) && <button type="button" className="btn" style={{ marginTop: 14 }} onClick={() => { drop(); setValues(defaults(item.options)); }}>Reset these choices</button>}
        </section>
      )}

      <section className="glow">
        <div className={s.group}>
          <p className={s.label}>Shape</p>
          <div className={s.seg}>{SIZES.map((x) => <button key={x.id} type="button" aria-pressed={size === x.id} onClick={() => change(setSize)(x.id)}>{x.label}</button>)}</div>
          <p className={s.label}>Video length</p>
          <div className={s.seg}>{item.seconds.choices.map((x) => <button key={x} type="button" aria-pressed={seconds === x} onClick={() => change(setSeconds)(x)}>{x} sec</button>)}</div>
          <p className={s.label}>Quality</p>
          <div className={s.seg}>{QUALITIES.map((x) => <button key={x.id} type="button" aria-pressed={quality === x.id} onClick={() => change(setQuality)(x.id)}>{x.label}</button>)}</div>
        </div>
      </section>

      {item.area !== "none" && (
        <section className="glow" style={{ ["--g" as string]: "169, 139, 255" }}>
          <p className={s.label}>{item.area === "place" ? "Place" : "Area"}</p>
          <AreaPicker placeOnly={item.area === "place"} value={selection} onChange={(v) => { drop(); if (item.area === "mine") setArea(v); else setOwn(v); }} />
        </section>
      )}

      {!item.mapless && <section className="glow" style={{ ["--g" as string]: "242, 199, 92" }}>
        <p className={s.label}>Map</p>
        <StylePicker value={style} onChange={(v) => { drop(); savePrefs({ style: v }); }} />
      </section>}

      <section className="glow">
        <div className={s.group}>
          <label className={s.label} htmlFor="title">Title</label>
          <input id="title" className={s.text} value={title} maxLength={46} placeholder={parts?.ready.title ?? heading} onChange={(e) => change(setTitle)(e.target.value)} />
          <label className={s.label} htmlFor="sub">Line under the title</label>
          <input id="sub" className={s.text} value={sub} maxLength={80} placeholder={parts?.ready.sub ?? ""} onChange={(e) => change(setSub)(e.target.value)} />
        </div>
      </section>
    </main>
  );
}
