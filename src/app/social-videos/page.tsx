import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Social Videos" };

export default function Page() {
  return (
    <main className="wrap">
      <header className="title">
        <h1>Social Videos</h1>
        <p>Animated weather films for your pages.</p>
      </header>
      <Link href="/social-videos/wind" className="glow" style={{ ["--g" as string]: "92, 132, 236" }}>
        <h2>3D Wind Gusts</h2>
        <p className="hint" style={{ marginTop: 6 }}>Forecast gusts over 3D terrain with streaming wind, pressure centres and city values.</p>
      </Link>
      <p className="hint">The other videos arrive phase by phase after your review of this one.</p>
    </main>
  );
}
