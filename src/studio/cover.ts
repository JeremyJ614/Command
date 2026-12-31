/** A small cover picture of a finished film, for the gallery. */
export function stillFrame(source: HTMLCanvasElement, draw: () => void) {
  draw();
  const small = document.createElement("canvas");
  small.width = 540;
  small.height = Math.round((540 * source.height) / source.width);
  small.getContext("2d")!.drawImage(source, 0, 0, small.width, small.height);
  return new Promise<Blob>((ok, no) => small.toBlob((b) => (b ? ok(b) : no(new Error("No cover picture"))), "image/jpeg", 0.86));
}
