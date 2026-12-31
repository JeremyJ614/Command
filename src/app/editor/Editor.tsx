"use client";

import { useState } from "react";
import { PhotoEditor } from "./PhotoEditor";
import { VideoEditor } from "./VideoEditor";
import s from "./editor.module.css";

export function Editor() {
  const [mode, setMode] = useState<"photo" | "video">("photo");
  return (
    <main className={`wrap ${s.wrap}`}>
      <div className="title">
        <h1>Editor</h1>
        <p>Everything runs on your phone. Nothing is uploaded.</p>
      </div>
      <div className={s.seg} role="tablist">
        {(["photo", "video"] as const).map((m) => (
          <button key={m} role="tab" aria-selected={mode === m} className={mode === m ? s.on : ""} onClick={() => setMode(m)}>
            {m === "photo" ? "Photos" : "Video"}
          </button>
        ))}
      </div>
      {/* Both stay mounted so switching never loses work. */}
      <div hidden={mode !== "photo"} className={s.stack}>
        <PhotoEditor />
      </div>
      <div hidden={mode !== "video"} className={s.stack}>
        <VideoEditor />
      </div>
    </main>
  );
}
