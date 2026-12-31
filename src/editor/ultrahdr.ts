/**
 * Ultra HDR (the Pixel camera's format): a normal JPEG plus a "gain map" picture that tells an HDR
 * screen which parts to make brighter. Other screens just show the normal JPEG.
 */
const BOOST = 2.2; // stops of extra light in the brightest parts: log2 of the headroom

const jpeg = (c: HTMLCanvasElement, q: number) => new Promise<Uint8Array>((ok, no) => c.toBlob((b) => (b ? b.arrayBuffer().then((a) => ok(new Uint8Array(a))) : no(new Error("The picture didn't save"))), "image/jpeg", q));
const ascii = (s: string) => new TextEncoder().encode(s);
const join = (...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  parts.reduce((at, p) => (out.set(p, at), at + p.length), 0);
  return out;
};
const segment = (marker: number, body: Uint8Array) => join(new Uint8Array([0xff, marker, (body.length + 2) >> 8, (body.length + 2) & 255]), body);
const xmp = (inner: string) =>
  segment(0xe1, ascii(`http://ns.adobe.com/xap/1.0/\0<x:xmpmeta xmlns:x="adobe:ns:meta/"><rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">${inner}</rdf:RDF></x:xmpmeta>`));
/** Right after the start marker (and the JFIF header, if there is one). */
const insert = (file: Uint8Array, ...segments: Uint8Array[]) => {
  const at = file[2] === 0xff && file[3] === 0xe0 ? 4 + ((file[4] << 8) | file[5]) : 2;
  return { bytes: join(file.subarray(0, at), ...segments, file.subarray(at)), at };
};

/** The multi-picture index that says where the second image starts. */
function mpf(primarySize: number, gainSize: number, gainOffset: number) {
  const body = new Uint8Array(4 + 82), v = new DataView(body.buffer);
  body.set(ascii("MPF\0"), 0);
  v.setUint32(4, 0x4d4d002a); // big endian TIFF header
  v.setUint32(8, 8);
  v.setUint16(12, 3);
  const entry = (i: number, tag: number, type: number, count: number, value: number) => {
    const at = 14 + i * 12;
    v.setUint16(at, tag); v.setUint16(at + 2, type); v.setUint32(at + 4, count); v.setUint32(at + 8, value);
  };
  entry(0, 0xb000, 7, 4, 0x30313030); // version "0100"
  entry(1, 0xb001, 4, 1, 2);
  entry(2, 0xb002, 7, 32, 50);
  v.setUint32(50, 0);
  v.setUint32(54, 0x030000); v.setUint32(58, primarySize); v.setUint32(62, 0);
  v.setUint32(70, 0); v.setUint32(74, gainSize); v.setUint32(78, gainOffset);
  return segment(0xe2, body);
}

export async function ultraHdr(source: HTMLCanvasElement) {
  const map = document.createElement("canvas");
  map.width = Math.max(1, source.width >> 1);
  map.height = Math.max(1, source.height >> 1);
  const g = map.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(source, 0, 0, map.width, map.height);
  const d = g.getImageData(0, 0, map.width, map.height);
  for (let i = 0; i < d.data.length; i += 4) {
    const l = (0.2126 * d.data[i] + 0.7152 * d.data[i + 1] + 0.0722 * d.data[i + 2]) / 255;
    const t = Math.min(1, Math.max(0, (l - 0.45) / 0.5));
    d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.round(255 * t * t * (3 - 2 * t));
  }
  g.putImageData(d, 0, 0);

  const HDR = 'xmlns:hdrgm="http://ns.adobe.com/hdr-gain-map/1.0/" hdrgm:Version="1.0"';
  const gain = insert(await jpeg(map, 0.9), xmp(`<rdf:Description rdf:about="" ${HDR} hdrgm:GainMapMin="0" hdrgm:GainMapMax="${BOOST}" hdrgm:Gamma="1" hdrgm:OffsetSDR="0.015625" hdrgm:OffsetHDR="0.015625" hdrgm:HDRCapacityMin="0" hdrgm:HDRCapacityMax="${BOOST}" hdrgm:BaseRenditionIsHDR="False"/>`)).bytes;
  const directory = xmp(
    `<rdf:Description rdf:about="" ${HDR} xmlns:Container="http://ns.google.com/photos/1.0/container/" xmlns:Item="http://ns.google.com/photos/1.0/container/item/"><Container:Directory><rdf:Seq><rdf:li rdf:parseType="Resource"><Container:Item Item:Semantic="Primary" Item:Mime="image/jpeg"/></rdf:li><rdf:li rdf:parseType="Resource"><Container:Item Item:Semantic="GainMap" Item:Mime="image/jpeg" Item:Length="${gain.length}"/></rdf:li></rdf:Seq></Container:Directory></rdf:Description>`,
  );
  const base = await jpeg(source, 0.95);
  const total = base.length + directory.length + mpf(0, 0, 0).length;
  const head = insert(base, directory);
  // Offsets in the index count from its own byte-order mark, which sits 8 bytes into the segment.
  const indexAt = head.at + directory.length;
  const index = mpf(total, gain.length, total - (indexAt + 8));
  const primary = join(head.bytes.subarray(0, indexAt), index, head.bytes.subarray(indexAt));
  return new Blob([join(primary, gain) as Uint8Array<ArrayBuffer>], { type: "image/jpeg" });
}
