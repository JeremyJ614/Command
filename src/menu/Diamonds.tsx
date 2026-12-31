"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { Icon } from "@/components/icons";
import { playDiamonds } from "./diamondFx";
import { D, placeAt, placeOf, R, S, namedAt, shownAt, SHOWN } from "./diamondRing";
import s from "./Diamonds.module.css";

/** Bottom to top: the three studios sit where the thumb lands first. */
const ITEMS = [
  { to: "/social-videos", label: "Social Videos", icon: "video", glow: "92, 132, 236" },
  { to: "/social-pages", label: "Social Pages", icon: "pages", glow: "150, 116, 232" },
  { to: "/editor", label: "Editor", icon: "editor", glow: "242, 199, 92" },
  { to: "/gallery", label: "Gallery", icon: "gallery", glow: "96, 214, 160" },
  { to: "/", label: "Home", icon: "home", glow: "70, 200, 230" },
  { to: "/settings", label: "Settings", icon: "settings", glow: "188, 108, 148" },
];

const px = (n: number) => `${n.toFixed(2)}px`;
const SIZES = { ["--s" as string]: px(S), ["--d" as string]: px(D), ["--r" as string]: px(R) } as CSSProperties;
/** A tap this soon after opening is the second half of a double tap, not a choice. */
const TOO_SOON = 400;

/** The faces of a step-cut stone, drawn square; the button that holds them is turned 45°. */
const Cut = () => (
  <svg className={s.cut} viewBox="0 0 100 100" aria-hidden>
    <path className={s.o1} d="M0 100V0L13 13V87Z" />
    <path className={s.o2} d="M0 0H100L87 13H13Z" />
    <path className={s.o3} d="M100 0V100L87 87V13Z" />
    <path className={s.o4} d="M100 100H0L13 87H87Z" />
    <path className={s.i1} d="M13 87V13L29 29V71Z" />
    <path className={s.i2} d="M13 13H87L71 29H29Z" />
    <path className={s.i3} d="M87 13V87L71 71V29Z" />
    <path className={s.i4} d="M87 87H13L29 71H71Z" />
    <path className={s.table} d="M29 29H71V71H29Z" />
    <path
      className={s.lines}
      d="M0 0L29 29M100 0L71 29M100 100L71 71M0 100L29 71M13 13H87V87H13ZM29 29H71V71H29Z"
    />
  </svg>
);

/**
 * Storm Diamonds: the Weather Center's floating menu. A square button on its corner; tap it and
 * five more slide out from under it, bottom to top, and dock around its inner side.
 */
export function Diamonds() {
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const [seen, setSeen] = useState(path);
  if (seen !== path) {
    setSeen(path);
    setOpen(false);
  }
  const rig = useRef<HTMLDivElement>(null);
  const hub = useRef<HTMLButtonElement>(null);
  const under = useRef<HTMLCanvasElement>(null);
  const over = useRef<HTMLCanvasElement>(null);
  const openedAt = useRef(0);
  const n = ITEMS.length;

  // The light behind the ring plays once as it opens.
  useEffect(() => {
    const c = under.current, at = rig.current;
    if (!open || !c || !over.current || !at || !hub.current) return;
    const colors: (string | undefined)[] = [];
    ITEMS.forEach((it, i) => {
      const p = placeOf(i, n, 0);
      if (p < SHOWN) colors[p] = it.glow;
    });
    return playDiamonds(
      c,
      over.current,
      { x: at.offsetLeft - c.offsetLeft, y: at.offsetTop - R - c.offsetTop, w: c.offsetWidth, h: c.offsetHeight, left: false, accent: "242, 199, 92", colors },
      matchMedia("(prefers-reduced-motion: reduce)").matches,
    );
  }, [open, n]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [open]);

  const toggle = () => {
    if (open && performance.now() - openedAt.current < TOO_SOON) return;
    if (!open) openedAt.current = performance.now();
    navigator.vibrate?.(8);
    setOpen(!open);
  };

  return (
    <div className={[s.menu, open && s.on].filter(Boolean).join(" ")}>
      <div className={s.scrim} onClick={() => setOpen(false)} aria-hidden />
      <canvas ref={under} className={s.fx} aria-hidden />
      <div ref={rig} className={s.rig} style={{ ...SIZES, bottom: "calc(16px + env(safe-area-inset-bottom, 0px) + var(--d))", right: "calc(14px + var(--d))" }}>
        <nav aria-label="Main menu" aria-hidden={!open}>
          <ul className={s.ring}>
            {ITEMS.map((it, i) => {
              const p = placeOf(i, n, 0);
              const [x, y] = placeAt(p);
              return (
                <li key={it.to} className={s.slot} style={{ ["--g" as string]: it.glow, ["--k" as string]: p, ["--x" as string]: px(x), ["--y" as string]: px(y), ["--o" as string]: shownAt(p), ["--t" as string]: namedAt(p) }}>
                  <div className={s.face}>
                    <Link className={s.page} href={it.to} tabIndex={open ? 0 : -1} draggable={false} aria-current={path === it.to ? "page" : undefined}
                      onClick={(e) => { if (performance.now() - openedAt.current < TOO_SOON) e.preventDefault(); else setOpen(false); }}>
                      <span className={s.tag}><span><b>{it.label}</b></span></span>
                      <span className={s.gem}>
                        <i className={s.run} aria-hidden />
                        <i className={s.body} aria-hidden><Cut /><i className={s.glint} /></i>
                        <i className={s.icon}><Icon name={it.icon} className={s.glyph} /></i>
                      </span>
                    </Link>
                  </div>
                </li>
              );
            })}
          </ul>
        </nav>
        <i className={s.ping} aria-hidden />
        <button ref={hub} type="button" className={s.hub} aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={toggle}>
          <span className={s.gem}>
            <i className={s.run} aria-hidden />
            <i className={s.body} aria-hidden><Cut /><i className={s.flash} /><i className={s.glint} /></i>
            <svg className={s.bolt} viewBox="0 0 24 24" aria-hidden>
              <path d="M14.4 2.6 7.4 12.6" /><path d="M7.4 12.6 16.6 11.4" /><path d="M16.6 11.4 9.6 21.4" />
            </svg>
          </span>
        </button>
      </div>
      <canvas ref={over} className={`${s.fx} ${s.over}`} aria-hidden />
    </div>
  );
}
