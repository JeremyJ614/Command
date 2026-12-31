/** The branding on every frame, the same way the Weather Center does it: logo and names, bottom right. */
const SITE = "WEATHER.SSWX.SPACE";
const ACCENT = "#f5c86b";

export function loadLogo() {
  return new Promise<HTMLImageElement>((ok, no) => {
    const img = new Image();
    img.onload = () => ok(img);
    img.onerror = () => no(new Error("The logo didn't load"));
    img.src = "/brand/logo-720.webp";
  });
}

export function drawBrand(g: CanvasRenderingContext2D, W: number, H: number, logo: HTMLImageElement, font: string) {
  const k = W / 1080, lh = 62 * k, y0 = H - 8 * k - lh;
  g.save();
  g.shadowColor = "rgba(0,0,0,0.65)";
  g.shadowBlur = lh * 0.12;
  g.imageSmoothingQuality = "high";
  g.drawImage(logo, W - 12 * k - lh, y0, lh, lh);
  g.shadowBlur = 0;
  g.font = `700 ${Math.round(13 * k)}px ${font}`;
  const w = g.measureText(SITE).width + 26 * k, x = W - 16 * k - w - lh - 2 * k, b = H - 6 * k;
  g.fillStyle = "rgba(4,6,12,0.72)";
  g.beginPath();
  g.roundRect(x, b - 30 * k, w, 30 * k, 15 * k);
  g.fill();
  g.strokeStyle = ACCENT;
  g.globalAlpha = 0.8;
  g.lineWidth = 1.2 * k;
  g.stroke();
  g.globalAlpha = 1;
  g.fillStyle = ACCENT;
  g.textAlign = "left";
  g.textBaseline = "alphabetic";
  g.fillText(SITE, x + 13 * k, b - 9 * k);
  g.restore();
}
