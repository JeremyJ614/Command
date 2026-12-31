/** An honest notice for a studio whose first screen hasn't been built yet. */
export function Soon({ title, text, phase }: { title: string; text: string; phase: string }) {
  return (
    <main className="wrap">
      <header className="title">
        <h1>{title}</h1>
        <p>{text}</p>
      </header>
      <section className="glow">
        <h2>Not built yet</h2>
        <p className="hint" style={{ marginTop: 8 }}>{phase}</p>
      </section>
    </main>
  );
}
