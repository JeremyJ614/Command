/** Hand finished files to the phone's share sheet, or download them. */
export const canShare = (files: File[]) => typeof navigator !== "undefined" && !!navigator.canShare?.({ files });

export async function download(files: File[]) {
  for (const f of files) {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(f);
    a.download = f.name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
    await new Promise((r) => setTimeout(r, 350));
  }
}
