"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { canvasOf, enhance, fill, lift, objectMask, subjectMask, type Progress } from "@/editor/ai";
import { compose, cropSize, flatten, framed, type Picture } from "@/editor/compose";
import { createPipeline, type Pipeline } from "@/editor/gl";
import { COLORS, dragged, grab, STYLES, type Handle } from "@/editor/marks";
import { canShare, download } from "@/editor/save";
import { weatherStamp } from "@/editor/stamp";
import { ASPECTS, DEFAULT_FRAME, DEFAULT_PARAMS, freshEdit, SLIDERS, type Edit, type Layer, type Mark, type TextStyle } from "@/editor/types";
import { ultraHdr } from "@/editor/ultrahdr";
import { broadcastFonts, type Fonts } from "@/studio/broadcast";
import { loadLogo } from "@/studio/brand";
import { ToneControls } from "./Tone";
import s from "./editor.module.css";

type Base = Picture & { image: HTMLCanvasElement };
type Doc = { name: string; base: Base; layers: Layer[]; original: Base; past: { base: Base; layers: Layer[] }[] };
const TABS = ["Adjust", "Curves", "Crop", "Magic", "Text", "Save"] as const;
type Tab = (typeof TABS)[number];
const uid = () => crypto.randomUUID();

async function load(file: File): Promise<Doc> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const k = Math.min(1, 4096 / Math.max(bitmap.width, bitmap.height));
  const image = canvasOf(bitmap.width * k, bitmap.height * k);
  image.getContext("2d")!.drawImage(bitmap, 0, 0, image.width, image.height);
  bitmap.close();
  const base = { image, width: image.width, height: image.height };
  return { name: file.name.replace(/\.\w+$/, ""), base, original: base, layers: [], past: [] };
}

export function PhotoEditor() {
  const [docs, setDocs] = useState<Doc[]>([]);
  const [at, setAt] = useState(0);
  const [edit, setEdit] = useState<Edit>(freshEdit);
  const [tab, setTab] = useState<Tab>("Adjust");
  const [busy, setBusy] = useState<{ label: string; p?: number } | null>(null);
  const [error, setError] = useState("");
  const [compare, setCompare] = useState(false);
  const [split, setSplit] = useState(0.5);
  const [grabbing, setGrabbing] = useState(false);
  const [selected, setSelected] = useState<string>();
  const [made, setMade] = useState<File[]>([]);
  const [tools, setTools] = useState<{ pipeline: Pipeline; fonts: Fonts; logo: HTMLImageElement } | null>(null);
  const view = useRef<HTMLCanvasElement>(null);
  const boxes = useRef(new Map<string, { x: number; y: number; w: number; h: number }>());
  const hold = useRef<{ mark?: Handle; layer?: { id: string; dx: number; dy: number }; pan?: { x: number; y: number; cx: number; cy: number } }>({});
  const doc = docs[at];
  // Layers are placed on the whole picture, so that tab shows it uncropped.
  const whole = tab === "Magic";
  const shown: Edit = whole ? { ...edit, frame: DEFAULT_FRAME, marks: [], logo: false } : edit;
  const patch = (p: Partial<Edit>) => setEdit((e) => ({ ...e, ...p }));

  useEffect(() => {
    Promise.all([broadcastFonts(), loadLogo()])
      .then(([fonts, logo]) => setTools({ pipeline: createPipeline(), fonts, logo }))
      .catch((e) => setError(e.message));
  }, []);

  const flat = useRef<{ base?: Base; layers?: Layer[]; pic?: Picture }>({});
  const picture = useCallback((d: Doc) => {
    if (flat.current.base !== d.base || flat.current.layers !== d.layers) flat.current = { base: d.base, layers: d.layers, pic: flatten(d.base, d.layers) };
    return flat.current.pic!;
  }, []);

  useEffect(() => {
    if (!doc || !tools || !view.current) return;
    const id = requestAnimationFrame(() => {
      const out = view.current!;
      boxes.current = compose(out, { pic: picture(doc), edit: shown, ...tools }, 1280, { selected: tab === "Text" ? selected : undefined });
      if (compare) {
        const before = framed(doc.original, shown.frame, 1280);
        const g = out.getContext("2d")!, x = split * out.width;
        g.save();
        g.beginPath();
        g.rect(0, 0, x, out.height);
        g.clip();
        g.drawImage(before, 0, 0, out.width, out.height);
        g.restore();
        g.fillStyle = "#fff";
        g.fillRect(x - out.width * 0.003, 0, out.width * 0.006, out.height);
        g.font = `700 ${out.width * 0.035}px ${tools.fonts.mono}`;
        g.textBaseline = "top";
        g.lineWidth = out.width * 0.008;
        g.strokeStyle = "#000";
        for (const [label, lx] of [["BEFORE", out.width * 0.03], ["AFTER", out.width * 0.97 - g.measureText("AFTER").width]] as const) {
          g.strokeText(label, lx, out.width * 0.03);
          g.fillText(label, lx, out.width * 0.03);
        }
      }
    });
    return () => cancelAnimationFrame(id);
  });

  const run = async (work: (progress: Progress) => Promise<void>) => {
    setError("");
    try {
      await work((label, p) => setBusy({ label, p }));
    } catch (e) {
      console.error(e);
      setError(e instanceof Error ? e.message : "That didn't work. Try again.");
    }
    setBusy(null);
  };
  const change = (base: Base, layers: Layer[]) => setDocs((all) => all.map((d, i) => (i === at ? { ...d, past: [...d.past.slice(-5), { base: d.base, layers: d.layers }], base, layers } : d)));
  const undo = () => setDocs((all) => all.map((d, i) => (i === at && d.past.length ? { ...d, ...d.past[d.past.length - 1], past: d.past.slice(0, -1) } : d)));
  const asBase = (image: HTMLCanvasElement) => ({ image, width: image.width, height: image.height });

  const addLayer = async (name: string, mask: Uint8Array) => {
    const source = doc.base.image;
    const cut = lift(source, mask);
    if (!cut) throw new Error("Nothing found there. Tap right on the thing you want.");
    const layer: Layer = { id: uid(), name, image: await createImageBitmap(cut.canvas), x: cut.x, y: cut.y, scale: 1, visible: true };
    change(asBase(fill(source, mask)), [...doc.layers, layer]);
  };

  const zoomEnhance = () =>
    run(async (progress) => {
      const crop = framed(picture(doc), edit.frame, 768);
      const big = await enhance(crop, progress);
      change(asBase(big), []);
      patch({ frame: { ...DEFAULT_FRAME, aspect: edit.frame.aspect } });
    });
  const removeBackground = () =>
    run(async (progress) => {
      const source = canvasOf(doc.base.width, doc.base.height);
      source.getContext("2d")!.drawImage(picture(doc).image, 0, 0);
      const mask = await subjectMask(source, progress);
      const cut = canvasOf(source.width, source.height);
      const g = cut.getContext("2d")!;
      g.drawImage(source, 0, 0);
      const data = g.getImageData(0, 0, cut.width, cut.height);
      for (let i = 0; i < mask.length; i++) data.data[i * 4 + 3] = mask[i];
      g.putImageData(data, 0, 0);
      change(asBase(cut), []);
    });
  const magicLayers = () => run(async (progress) => addLayer("Subject", await subjectMask(doc.base.image, progress)));

  const point = (e: React.PointerEvent) => {
    const r = view.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const down = (e: React.PointerEvent) => {
    const p = point(e);
    view.current!.setPointerCapture(e.pointerId);
    hold.current = {};
    if (compare) return setSplit(p.x);
    if (tab === "Magic") {
      if (grabbing) {
        setGrabbing(false);
        return void run(async (progress) => addLayer(`Object ${doc.layers.length + 1}`, await objectMask(doc.base.image, p.x, p.y, progress)));
      }
      const layer = [...doc.layers].reverse().find((l) => l.visible && Math.abs(p.x - l.x) * doc.base.width < (l.image.width * l.scale) / 2 && Math.abs(p.y - l.y) * doc.base.height < (l.image.height * l.scale) / 2);
      if (layer) hold.current.layer = { id: layer.id, dx: p.x - layer.x, dy: p.y - layer.y };
    } else if (tab === "Text") {
      const canvas = view.current!;
      const h = grab(edit.marks, boxes.current, p.x, p.y, canvas.width, canvas.height);
      setSelected(h?.mark.id);
      if (h) hold.current.mark = h;
    } else if (tab === "Crop") hold.current.pan = { x: p.x, y: p.y, cx: edit.frame.cx, cy: edit.frame.cy };
  };
  const move = (e: React.PointerEvent) => {
    if (!view.current?.hasPointerCapture(e.pointerId)) return;
    const p = point(e), h = hold.current;
    if (compare) return setSplit(Math.min(1, Math.max(0, p.x)));
    if (h.layer) setDocs((all) => all.map((d, i) => (i === at ? { ...d, layers: d.layers.map((l) => (l.id === h.layer!.id ? { ...l, x: p.x - h.layer!.dx, y: p.y - h.layer!.dy } : l)) } : d)));
    if (h.mark) patch({ marks: edit.marks.map((m) => (m.id === h.mark!.mark.id ? dragged(h.mark!, p.x, p.y) : m)) });
    if (h.pan) {
      const c = cropSize(doc.base.width, doc.base.height, edit.frame);
      const clamp = (v: number, half: number) => Math.min(1 - half, Math.max(half, v));
      patch({ frame: { ...edit.frame, cx: clamp(h.pan.cx - ((p.x - h.pan.x) * c.w) / c.W, c.w / c.W / 2), cy: clamp(h.pan.cy - ((p.y - h.pan.y) * c.h) / c.H, c.h / c.H / 2) } });
    }
  };

  const addMark = (mark: Mark) => {
    patch({ marks: [...edit.marks, mark] });
    setSelected(mark.id);
  };
  const addText = (style: TextStyle, text: string) => addMark({ id: uid(), kind: "text", style, text, color: style === "banner" ? "#ff4a64" : "#f5c86b", x: 0.5, y: style === "stamp" ? 0.88 : 0.2, size: style === "stamp" || style === "tag" ? 6 : 9 });
  const addShape = (kind: "arrow" | "circle" | "callout") =>
    addMark(
      kind === "callout"
        ? { id: uid(), kind, text: "Watch here", color: "#f5c86b", x: 0.45, y: 0.55, x2: 0.65, y2: 0.3, size: 6 }
        : { id: uid(), kind, color: "#ff4a64", x: kind === "circle" ? 0.5 : 0.3, y: kind === "circle" ? 0.5 : 0.65, x2: kind === "circle" ? 0.68 : 0.55, y2: kind === "circle" ? 0.62 : 0.45, size: 7 },
    );
  const mark = edit.marks.find((m) => m.id === selected);
  const setMark = (p: Partial<Mark>) => patch({ marks: edit.marks.map((m) => (m.id === selected ? ({ ...m, ...p } as Mark) : m)) });

  /** The finished file for one picture, sized and compressed for Facebook unless asked for full size. */
  const finish = async (d: Doc, how: "facebook" | "full" | "png"): Promise<File> => {
    const out = document.createElement("canvas");
    const pic = flatten(d.base, d.layers);
    compose(out, { pic, edit, ...tools! }, how === "facebook" ? 2048 : 4096);
    let final = out;
    const exact = { feed: [1080, 1350], story: [1080, 1920] }[edit.frame.aspect as "feed" | "story"];
    if (how === "facebook" && exact) {
      final = canvasOf(exact[0], exact[1]);
      const g = final.getContext("2d")!;
      g.imageSmoothingQuality = "high";
      g.drawImage(out, 0, 0, exact[0], exact[1]);
    }
    if (how === "png") {
      // The sliders work on color only; keep the see-through parts of a cut-out.
      const keep = framed(pic, edit.frame, 4096);
      const g = final.getContext("2d")!;
      g.globalCompositeOperation = "destination-in";
      g.drawImage(keep, 0, 0, final.width, final.height);
    }
    const blob = edit.hdr && how !== "png" ? await ultraHdr(final) : await new Promise<Blob>((ok, no) => final.toBlob((b) => (b ? ok(b) : no(new Error("The picture didn't save"))), how === "png" ? "image/png" : "image/jpeg", 0.93));
    return new File([blob], `${d.name}-edit.${how === "png" ? "png" : "jpg"}`, { type: blob.type });
  };
  const make = (how: "facebook" | "full" | "png", all: boolean) =>
    run(async (progress) => {
      setMade([]);
      const list = all ? docs : [doc];
      const files: File[] = [];
      for (const [i, d] of list.entries()) {
        progress(list.length > 1 ? `Saving ${i + 1} of ${list.length}` : "Saving", i / list.length);
        await new Promise((r) => setTimeout(r, 30));
        files.push(await finish(d, how));
      }
      setMade(files);
    });

  const open = (files: FileList | null) => {
    if (!files?.length) return;
    run(async (progress) => {
      progress("Opening");
      const next = await Promise.all([...files].map(load));
      setDocs(next);
      setAt(0);
      setEdit(freshEdit());
      setMade([]);
      setSelected(undefined);
    });
  };

  return (
    <>
      <label className={`btn ${docs.length ? "" : "btn-gold"} ${s.pick}`}>
        {docs.length ? "Open other photos" : "Open photos"}
        <input type="file" accept="image/*" multiple onChange={(e) => open(e.target.files)} />
      </label>
      {!doc && <p className="hint">Pick one photo, or several to give them all the same edit.</p>}
      {error && <p className={s.error}>{error}</p>}
      {doc && (
        <>
          <div className={s.stage}>
            <canvas ref={view} className={s.view} onPointerDown={down} onPointerMove={move} />
            {busy && (
              <div className={s.busy} role="status">
                <b>{busy.label}</b>
                <i style={{ transform: `scaleX(${busy.p ?? 0.15})` }} className={busy.p === undefined ? s.pulse : ""} />
              </div>
            )}
          </div>
          {docs.length > 1 && (
            <div className={s.row}>
              {docs.map((d, i) => (
                <button key={i} className={`${s.chip} ${i === at ? s.on : ""}`} onClick={() => setAt(i)}>
                  {i + 1}. {d.name.slice(0, 12)}
                </button>
              ))}
            </div>
          )}
          <div className={s.row}>
            <button className={`${s.chip} ${compare ? s.on : ""}`} aria-pressed={compare} onClick={() => setCompare(!compare)}>
              Compare
            </button>
            <button className={s.chip} disabled={!doc.past.length} onClick={undo}>
              Undo
            </button>
            <button className={s.chip} onClick={() => (setEdit(freshEdit()), change(doc.original, []), setSelected(undefined))}>
              Start over
            </button>
          </div>
          <div className={s.tabs} role="tablist">
            {TABS.map((t) => (
              <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? s.on : ""} onClick={() => (setTab(t), setGrabbing(false), setMade([]))}>
                {t}
              </button>
            ))}
          </div>

          <section className={`glow ${s.stack}`}>
            {tab === "Adjust" && (
              <>
                <label className={s.check}>
                  <input type="checkbox" checked={edit.hdr} onChange={(e) => patch({ hdr: e.target.checked })} />
                  Ultra HDR (brighter highlights on your Pixel)
                </label>
                {SLIDERS.map((g) => (
                  <details key={g.group} open={g.group === "Light"}>
                    <summary>{g.group}</summary>
                    <div className={s.stack}>
                      {g.items.map((i) => (
                        <label key={i.key} className={s.slider}>
                          <span>{i.label}</span>
                          <b>{edit.params[i.key]}</b>
                          <input type="range" min={i.min} max={100} value={edit.params[i.key]} onChange={(e) => patch({ params: { ...edit.params, [i.key]: Number(e.target.value) } })} />
                        </label>
                      ))}
                    </div>
                  </details>
                ))}
                <button className="btn" onClick={() => patch({ params: { ...DEFAULT_PARAMS } })}>
                  Reset sliders
                </button>
              </>
            )}
            {tab === "Curves" && <ToneControls tone={edit.tone} set={(tone) => patch({ tone })} />}
            {tab === "Crop" && (
              <>
                <div className={s.row}>
                  {ASPECTS.map((a) => (
                    <button key={a.id} className={`${s.chip} ${edit.frame.aspect === a.id ? s.on : ""}`} onClick={() => patch({ frame: { ...edit.frame, aspect: a.id, cx: 0.5, cy: 0.5 } })}>
                      {a.label}
                    </button>
                  ))}
                </div>
                <label className={s.slider}>
                  <span>Zoom</span>
                  <b>{edit.frame.zoom.toFixed(1)}x</b>
                  <input type="range" min={1} max={8} step={0.1} value={edit.frame.zoom} onChange={(e) => patch({ frame: { ...edit.frame, zoom: Number(e.target.value) } })} />
                </label>
                <label className={s.slider}>
                  <span>Straighten</span>
                  <b>{edit.frame.angle.toFixed(1)}°</b>
                  <input type="range" min={-20} max={20} step={0.1} value={edit.frame.angle} onChange={(e) => patch({ frame: { ...edit.frame, angle: Number(e.target.value) } })} />
                </label>
                <div className={s.row}>
                  <button className={s.chip} onClick={() => patch({ frame: { ...edit.frame, turns: (edit.frame.turns + 1) % 4, cx: 0.5, cy: 0.5 } })}>
                    Turn
                  </button>
                  <button className={s.chip} onClick={() => patch({ frame: { ...edit.frame, flip: !edit.frame.flip } })}>
                    Mirror
                  </button>
                  <button className={s.chip} onClick={() => patch({ frame: { ...DEFAULT_FRAME } })}>
                    Reset crop
                  </button>
                </div>
                <p className="hint">Drag the picture to move the crop. To zoom in and sharpen, set the zoom, then use Zoom Enhance.</p>
                <button className="btn btn-gold" disabled={!!busy} onClick={zoomEnhance}>
                  Zoom Enhance
                </button>
              </>
            )}
            {tab === "Magic" && (
              <>
                <button className="btn btn-gold" disabled={!!busy} onClick={zoomEnhance}>
                  Zoom Enhance (4x detail)
                </button>
                <button className="btn" disabled={!!busy} onClick={removeBackground}>
                  Remove background
                </button>
                <button className={`btn ${grabbing ? "btn-gold" : ""}`} disabled={!!busy} aria-pressed={grabbing} onClick={() => setGrabbing(!grabbing)}>
                  {grabbing ? "Now tap the thing to grab" : "Magic Grab"}
                </button>
                <button className="btn" disabled={!!busy} onClick={magicLayers}>
                  Magic Layers (lift the subject)
                </button>
                {doc.layers.map((l) => (
                  <div key={l.id} className={s.layer}>
                    <b>{l.name}</b>
                    <input type="range" aria-label={`${l.name} size`} min={0.2} max={3} step={0.02} value={l.scale} onChange={(e) => setDocs((all) => all.map((d, i) => (i === at ? { ...d, layers: d.layers.map((x) => (x.id === l.id ? { ...x, scale: Number(e.target.value) } : x)) } : d)))} />
                    <button className={s.chip} onClick={() => change(doc.base, doc.layers.map((x) => (x.id === l.id ? { ...x, visible: !x.visible } : x)))}>
                      {l.visible ? "Hide" : "Show"}
                    </button>
                  </div>
                ))}
                {!!doc.layers.length && <p className="hint">Drag a lifted object on the picture to move it.</p>}
              </>
            )}
            {tab === "Text" && (
              <>
                <div className={s.row}>
                  {STYLES.filter((t) => t.id !== "stamp").map((t) => (
                    <button key={t.id} className={s.chip} onClick={() => addText(t.id, t.id === "big" ? "72°" : t.id === "banner" ? "TORNADO WARNING" : t.id === "tag" ? "Lakeview" : "Storms Tonight")}>
                      + {t.label}
                    </button>
                  ))}
                  <button className={s.chip} disabled={!!busy} onClick={() => run(async (progress) => (progress("Reading your weather"), addText("stamp", await weatherStamp())))}>
                    + Data stamp
                  </button>
                  <button className={s.chip} onClick={() => addShape("arrow")}>
                    + Arrow
                  </button>
                  <button className={s.chip} onClick={() => addShape("circle")}>
                    + Circle
                  </button>
                  <button className={s.chip} onClick={() => addShape("callout")}>
                    + Callout
                  </button>
                </div>
                <label className={s.check}>
                  <input type="checkbox" checked={edit.logo} onChange={(e) => patch({ logo: e.target.checked })} />
                  StormSync logo and website, bottom right
                </label>
                {mark ? (
                  <>
                    {(mark.kind === "text" || mark.kind === "callout") && <textarea className={s.text} rows={2} value={mark.text} aria-label="Words" onChange={(e) => setMark({ text: e.target.value } as Partial<Mark>)} />}
                    <div className={s.row}>
                      {COLORS.map((c) => (
                        <button key={c} className={`${s.swatch} ${mark.color === c ? s.on : ""}`} style={{ background: c }} aria-label={`Color ${c}`} onClick={() => setMark({ color: c })} />
                      ))}
                    </div>
                    <label className={s.slider}>
                      <span>Size</span>
                      <b>{mark.size}</b>
                      <input type="range" min={3} max={24} step={0.5} value={mark.size} onChange={(e) => setMark({ size: Number(e.target.value) })} />
                    </label>
                    <button className="btn" onClick={() => (patch({ marks: edit.marks.filter((m) => m.id !== mark.id) }), setSelected(undefined))}>
                      Delete this
                    </button>
                  </>
                ) : (
                  <p className="hint">Tap anything on the picture to change it; drag to move it.</p>
                )}
              </>
            )}
            {tab === "Save" && (
              <>
                <button className="btn btn-gold" disabled={!!busy} onClick={() => make("facebook", false)}>
                  Make Facebook-ready photo
                </button>
                <button className="btn" disabled={!!busy} onClick={() => make("full", false)}>
                  Make full-size photo
                </button>
                <button className="btn" disabled={!!busy} onClick={() => make("png", false)}>
                  Make see-through PNG (cut-outs)
                </button>
                {docs.length > 1 && (
                  <button className="btn" disabled={!!busy} onClick={() => make("facebook", true)}>
                    Make all {docs.length} with these edits
                  </button>
                )}
                {!!made.length && (
                  <>
                    <p className="hint">Ready: {made.length === 1 ? `${made[0].name}, ${(made[0].size / 1e6).toFixed(1)} MB` : `${made.length} photos`}</p>
                    {canShare(made) && (
                      <button className="btn btn-gold" onClick={() => navigator.share({ files: made }).catch(() => {})}>
                        Share
                      </button>
                    )}
                    <button className="btn" onClick={() => download(made)}>
                      Download
                    </button>
                  </>
                )}
              </>
            )}
          </section>
        </>
      )}
    </>
  );
}
