/**
 * The 3D map: real terrain draped with the chosen basemap, edge to edge, lifted and colored by
 * gust speed, with glowing state lines and wind streamlines. Plain WebGL2, so every exported
 * frame is exactly what the preview shows.
 */
import { sample, type Field } from "./data";
import type { Palette } from "./ramp";

export type View = { frame: number; peak: number; rise: number; pitch: number; bearing: number; zoom: number };
/** Brings a basemap to a dim, even level whatever its style (bright satellite cloud or near black). */
function exposureFor(plate: HTMLCanvasElement) {
  const c = document.createElement("canvas");
  c.width = c.height = 48;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(plate, 0, 0, 48, 48);
  const d = g.getImageData(0, 0, 48, 48).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
  return Math.min(1.7, Math.max(0.34, 0.15 / Math.max(0.01, sum / (48 * 48 * 255))));
}

export type SceneInput = {
  palette: Palette;
  plate: HTMLCanvasElement;
  elevation: Float32Array;
  elevCols: number;
  elevRows: number;
  field: Field;
  /** Map depth over width. */
  depth: number;
  /** Chosen cells (255) against surroundings (0), one byte per data cell. */
  mask: Uint8Array<ArrayBuffer>;
  /** Surrounding lines and the chosen area's own outlines, in map coordinates (0..1). */
  lines: [number, number][][];
  outlines: [number, number][][];
  /** The chosen area within the map (0..1) and where it sits in the picture (fractions). */
  focus: [x0: number, y0: number, x1: number, y1: number];
  stage: [x: number, y: number, w: number, h: number];
  terrain: number;
  lift: number;
};

const COMMON = `#version 300 es
precision highp float;
uniform sampler2D uElev, uA, uB, uPeak;
uniform float uMix, uPeakMix, uRise, uTerrain, uLift, uDepth;
uniform mat4 uVP;
float gustAt(vec2 p){ float g = mix(texture(uA,p).r, texture(uB,p).r, uMix); return mix(g, texture(uPeak,p).r, uPeakMix) * 127.5; }
float heightAt(vec2 p){
  float land = pow(clamp(texture(uElev,p).r, 0.0, 1.0), 0.85) * 0.15 * uTerrain;
  float wind = pow(clamp((gustAt(p) - 8.0) / 82.0, 0.0, 1.0), 1.25) * 0.17 * uLift;
  return (land + wind) * uRise;
}
vec3 world(vec2 p, float y){ return vec3(p.x * 2.0 - 1.0, y, (p.y * 2.0 - 1.0) * uDepth); }
`;

const LAND_VS = `${COMMON}
layout(location=0) in vec3 aP; // map x, map y
out vec2 vUv; out vec3 vN; out vec3 vW;
void main(){
  vec2 p = aP.xy; float d = 0.004;
  float h = heightAt(p);
  vN = normalize(vec3(-(heightAt(p+vec2(d,0)) - heightAt(p-vec2(d,0))) / (4.0*d), 1.0, -(heightAt(p+vec2(0,d)) - heightAt(p-vec2(0,d))) / (4.0*d*uDepth)));
  vUv = p;
  vW = world(p, h);
  gl_Position = uVP * vec4(vW, 1.0);
}`;

const LAND_FS = `${COMMON}
uniform sampler2D uPlate, uRamp, uMask;
uniform vec3 uEye;
uniform float uExposure;
in vec2 vUv; in vec3 vN; in vec3 vW;
out vec4 o;
void main(){
  float g = gustAt(vUv);
  vec3 wind = texture(uRamp, vec2(g / 128.0, 0.5)).rgb;
  // Every basemap, bright or dark, is brought to the same level so the data reads on top of it.
  vec3 base = texture(uPlate, vUv).rgb * uExposure;
  float lum = dot(base, vec3(0.3, 0.59, 0.11));
  float soft = lum > 0.22 ? 0.22 + (lum - 0.22) * 0.28 : lum;
  base *= soft / max(lum, 0.001);
  lum = soft;
  float a = smoothstep(3.0, 26.0, g) * 0.84;
  vec3 c = mix(base, wind * (0.74 + 0.9 * lum) + base * 0.14, a);
  // Fine relief from the elevation itself, sharper than the mesh.
  vec2 tx = 1.0 / vec2(textureSize(uElev, 0));
  float dx = texture(uElev, vUv + vec2(tx.x,0)).r - texture(uElev, vUv - vec2(tx.x,0)).r;
  float dy = texture(uElev, vUv + vec2(0,tx.y)).r - texture(uElev, vUv - vec2(0,tx.y)).r;
  c *= clamp(1.0 + (dx + dy) * 8.0 * uTerrain, 0.74, 1.28);
  vec3 n = normalize(vN), l = normalize(vec3(-0.55, 0.72, -0.42)), v = normalize(uEye - vW);
  c *= 0.66 + 0.5 * max(dot(n, l), 0.0);
  c += vec3(1.0, 0.93, 0.8) * pow(max(dot(reflect(-l, n), v), 0.0), 30.0) * 0.07;
  c += vec3(0.35, 0.45, 1.0) * pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.12;
  // Contour every 10 mph once it is windy.
  float k = g / 10.0, f = fract(k);
  float line = 1.0 - smoothstep(0.0, fwidth(k) * 1.3, min(f, 1.0 - f));
  c += line * 0.13 * step(19.0, g) * smoothstep(0.004, 0.02, fwidth(k));
  // The surroundings step back so the chosen area carries the picture.
  float chosen = smoothstep(0.2, 0.8, texture(uMask, vUv).r);
  c = mix(mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 0.55) * 0.6, c, chosen);
  // The map dissolves into the stage at its edges.
  float e = smoothstep(0.0, 0.13, min(vUv.x, 1.0 - vUv.x)) * smoothstep(0.0, 0.11, min(vUv.y, 1.0 - vUv.y));
  // Highlights roll off instead of clipping to white.
  float top = max(c.r, max(c.g, c.b));
  if (top > 0.72) c *= (0.72 + (top - 0.72) / (1.0 + (top - 0.72) * 2.6)) / top;
  o = vec4(c * e, e);
}`;

const LINE_VS = `${COMMON}
uniform vec2 uRes; uniform float uWidth, uAbove;
layout(location=0) in vec4 aSeg; // from.xy, to.xy
layout(location=1) in vec3 aSide; // side, end, alpha
layout(location=2) in vec3 aColor;
out float vAlpha; out vec3 vColor;
void main(){
  vec4 a = uVP * vec4(world(aSeg.xy, heightAt(aSeg.xy) + uAbove), 1.0);
  vec4 b = uVP * vec4(world(aSeg.zw, heightAt(aSeg.zw) + uAbove), 1.0);
  vec2 d = (b.xy / b.w - a.xy / a.w) * uRes;
  vec2 n = length(d) > 0.0001 ? normalize(vec2(-d.y, d.x)) : vec2(0.0);
  vec4 p = aSide.y > 0.5 ? b : a;
  p.xy += n * aSide.x * uWidth / uRes * p.w;
  vAlpha = aSide.z;
  vColor = aColor;
  gl_Position = p;
}`;
const LINE_FS = `#version 300 es
precision highp float;
uniform vec4 uColor; in float vAlpha; in vec3 vColor; out vec4 o;
void main(){ float a = uColor.a * vAlpha; o = vec4(uColor.rgb * vColor * a, a); }`;

const CORNERS = [[-1, 0], [1, 0], [-1, 1], [-1, 1], [1, 0], [1, 1]];
const FLOATS = 7;
const PARTICLES = 3400, TRAIL = 18, FLOW = 10;

function seg(out: Float32Array, at: number, ax: number, ay: number, bx: number, by: number, alpha: number) {
  for (const [side, end] of CORNERS) {
    out[at++] = ax; out[at++] = ay; out[at++] = bx; out[at++] = by;
    out[at++] = side; out[at++] = end; out[at++] = alpha;
  }
  return at;
}

export class WindScene {
  readonly canvas = document.createElement("canvas");
  private gl: WebGL2RenderingContext;
  private land: WebGLProgram;
  private line: WebGLProgram;
  private vaoTop!: WebGLVertexArrayObject;
  private vaoOutline!: WebGLVertexArrayObject;
  private vaoLines!: WebGLVertexArrayObject;
  private vaoFlow!: WebGLVertexArrayObject;
  private flowBuffer!: WebGLBuffer;
  private counts = { top: 0, lines: 0, outline: 0 };
  private tex: Record<"plate" | "elev" | "a" | "b" | "peak" | "ramp" | "mask", WebGLTexture>;
  private loaded = [-1, -1];
  private vp = new Float32Array(16);
  private seed = 1;
  private exposure = 1;
  private particles = new Float32Array(PARTICLES * TRAIL * 2);
  private age = new Float32Array(PARTICLES);
  private life = new Float32Array(PARTICLES);
  private speed = new Float32Array(PARTICLES);
  private flow = new Float32Array(PARTICLES * (TRAIL - 1) * 6 * FLOW);
  private view: View = { frame: 0, peak: 0, rise: 1, pitch: 0.8, bearing: 0, zoom: 1 };
  private w = 1;
  private h = 1;

  constructor(private input: SceneInput) {
    this.exposure = exposureFor(input.plate);
    const gl = this.canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error("This phone's browser can't draw 3D (WebGL2 is off).");
    this.gl = gl;
    this.land = this.program(LAND_VS, LAND_FS);
    this.line = this.program(LINE_VS, LINE_FS);
    const f = input.field;
    const elev = Float32Array.from(input.elevation, (m) => Math.max(0, m) / 3500);
    const ramp = new Uint8Array(128 * 4);
    for (let i = 0; i < 128; i++) ramp.set([...input.palette.ground(i + 0.5), 255], i * 4);
    this.tex = {
      plate: this.texture(gl.RGBA8, input.plate.width, input.plate.height, gl.RGBA, gl.UNSIGNED_BYTE, input.plate, true),
      elev: this.texture(gl.R16F, input.elevCols, input.elevRows, gl.RED, gl.FLOAT, elev),
      a: this.texture(gl.RGBA8, f.cols, f.rows, gl.RGBA, gl.UNSIGNED_BYTE, f.frames[0]),
      b: this.texture(gl.RGBA8, f.cols, f.rows, gl.RGBA, gl.UNSIGNED_BYTE, f.frames[1]),
      peak: this.texture(gl.RGBA8, f.cols, f.rows, gl.RGBA, gl.UNSIGNED_BYTE, f.peak),
      ramp: this.texture(gl.RGBA8, 128, 1, gl.RGBA, gl.UNSIGNED_BYTE, ramp),
      mask: this.texture(gl.R8, f.cols, f.rows, gl.RED, gl.UNSIGNED_BYTE, input.mask),
    };
    this.buildLand();
    const lines = this.buildLines(input.lines), outline = this.buildLines(input.outlines);
    this.vaoLines = lines.vao;
    this.vaoOutline = outline.vao;
    this.counts.lines = lines.count;
    this.counts.outline = outline.count;
    this.buildFlow();
  }

  private program(vs: string, fs: string) {
    const gl = this.gl, p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`3D shader: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(p, s);
    }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`3D program: ${gl.getProgramInfoLog(p)}`);
    return p;
  }

  private texture(internal: number, w: number, h: number, format: number, type: number, data: ArrayBufferView | HTMLCanvasElement, mip = false) {
    const gl = this.gl, t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (data instanceof HTMLCanvasElement) gl.texImage2D(gl.TEXTURE_2D, 0, internal, format, type, data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (mip) {
      gl.generateMipmap(gl.TEXTURE_2D);
      const ext = gl.getExtension("EXT_texture_filter_anisotropic");
      if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    }
    return t;
  }

  private vao(data: Float32Array, layout: [size: number, offset: number][], stride: number, usage: number = this.gl.STATIC_DRAW) {
    const gl = this.gl, vao = gl.createVertexArray()!, buf = gl.createBuffer()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, data, usage);
    layout.forEach(([size, offset], i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, size, gl.FLOAT, false, stride * 4, offset * 4);
    });
    return { vao, buf };
  }

  private buildLand() {
    const gl = this.gl, nx = 420, ny = Math.min(520, Math.max(160, Math.round(nx * this.input.depth)));
    const verts = new Float32Array((nx + 1) * (ny + 1) * 3);
    for (let j = 0, k = 0; j <= ny; j++) for (let i = 0; i <= nx; i++, k += 3) verts.set([i / nx, j / ny, 0], k);
    const idx = new Uint32Array(nx * ny * 6);
    for (let j = 0, k = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        const a = j * (nx + 1) + i, b = a + nx + 1;
        idx.set([a, b, a + 1, a + 1, b, b + 1], k);
        k += 6;
      }
    }
    this.vaoTop = this.vao(verts, [[3, 0]], 3).vao;
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    this.counts.top = idx.length;
  }

  private buildLines(lines: [number, number][][]) {
    const pieces: [number, number, number, number][] = [];
    const inside = (p: [number, number]) => p[0] >= 0 && p[0] <= 1 && p[1] >= 0 && p[1] <= 1;
    for (const line of lines) {
      for (let i = 1; i < line.length; i++) {
        const a = line[i - 1], b = line[i];
        const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], (b[1] - a[1]) * this.input.depth) / 0.006));
        if (n > 400) continue;
        for (let s = 0; s < n; s++) {
          const p: [number, number] = [a[0] + ((b[0] - a[0]) * s) / n, a[1] + ((b[1] - a[1]) * s) / n];
          const q: [number, number] = [a[0] + ((b[0] - a[0]) * (s + 1)) / n, a[1] + ((b[1] - a[1]) * (s + 1)) / n];
          if (inside(p) && inside(q)) pieces.push([...p, ...q]);
        }
      }
    }
    const data = new Float32Array(pieces.length * 6 * FLOATS);
    pieces.reduce((at, p) => seg(data, at, ...p, 1), 0);
    return { vao: this.vao(data, [[4, 0], [3, 4]], FLOATS).vao, count: pieces.length * 6 };
  }

  private buildFlow() {
    const f = this.vao(this.flow, [[4, 0], [3, 4], [3, 7]], FLOW, this.gl.DYNAMIC_DRAW);
    this.vaoFlow = f.vao;
    this.flowBuffer = f.buf;
  }

  private random() {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  private spawn(i: number) {
    // Streamlines live where the story is: the chosen area and a margin round it.
    const [x0, y0, x1, y1] = this.input.focus, mx = (x1 - x0) * 0.3, my = (y1 - y0) * 0.3;
    const u = x0 - mx + this.random() * (x1 - x0 + mx * 2), v = y0 - my + this.random() * (y1 - y0 + my * 2);
    for (let t = 0; t < TRAIL; t++) this.particles.set([u, v], (i * TRAIL + t) * 2);
    this.age[i] = 0;
    this.life[i] = 1 + this.random() * 2.6;
  }

  /** Restart the streamlines so a clip always begins the same way. */
  reset(frame: number) {
    this.seed = 1;
    for (let i = 0; i < PARTICLES; i++) {
      this.spawn(i);
      this.age[i] = this.random() * this.life[i];
    }
    for (let i = 0; i < 24; i++) this.advance(1 / 30, frame);
  }

  /** Move the streamlines forward by `dt` seconds of film. */
  advance(dt: number, frame: number) {
    const f = this.input.field;
    const i0 = Math.min(f.frames.length - 1, Math.floor(frame)), i1 = Math.min(f.frames.length - 1, i0 + 1), mix = frame - i0;
    const a: [number, number, number] = [0, 0, 0], b: [number, number, number] = [0, 0, 0];
    const [fx0, , fx1] = this.input.focus, k = 0.014 * (fx1 - fx0) * dt, p = this.particles;
    for (let i = 0; i < PARTICLES; i++) {
      const head = i * TRAIL * 2;
      p.copyWithin(head + 2, head, head + (TRAIL - 1) * 2);
      const u = p[head], v = p[head + 1];
      sample(f, f.frames[i0], u, v, a);
      sample(f, f.frames[i1], u, v, b);
      const east = a[1] + (b[1] - a[1]) * mix, north = a[2] + (b[2] - a[2]) * mix;
      const gust = a[0] + (b[0] - a[0]) * mix;
      p[head] = u + east * k;
      p[head + 1] = v - (north * k) / this.input.depth;
      this.speed[i] = gust;
      this.age[i] += dt;
      if (this.age[i] > this.life[i] || p[head] < 0 || p[head] > 1 || p[head + 1] < 0 || p[head + 1] > 1) this.spawn(i);
    }
  }

  resize(w: number, h: number) {
    this.w = this.canvas.width = w;
    this.h = this.canvas.height = h;
  }

  /** Perspective camera, then scaled and centered so the slab fills the picture at any tilt. */
  private camera(v: View): [number, number, number] {
    const p = Math.max(0.02, v.pitch), b = v.bearing, dist = 7;
    const eye: [number, number, number] = [dist * Math.sin(p) * Math.sin(b), dist * Math.cos(p), dist * Math.sin(p) * Math.cos(b)];
    const fwd = [-eye[0] / dist, -eye[1] / dist, -eye[2] / dist];
    const up = [-Math.sin(b) * Math.cos(p), Math.sin(p), -Math.cos(b) * Math.cos(p)];
    const right = [fwd[1] * up[2] - fwd[2] * up[1], fwd[2] * up[0] - fwd[0] * up[2], fwd[0] * up[1] - fwd[1] * up[0]];
    const f = 1 / Math.tan((22 * Math.PI) / 360), near = 0.5, far = 40, aspect = this.w / this.h;
    const view = (x: number, y: number, z: number) => {
      const d = [x - eye[0], y - eye[1], z - eye[2]];
      return [d[0] * right[0] + d[1] * right[1] + d[2] * right[2], d[0] * up[0] + d[1] * up[1] + d[2] * up[2], d[0] * fwd[0] + d[1] * fwd[1] + d[2] * fwd[2]];
    };
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
    const D = this.input.depth, [u0, v0, u1, v1] = this.input.focus, [sx, sy, sw, sh] = this.input.stage;
    for (const u of [u0, u1]) for (const t of [v0, v1]) for (const y of [0, 0.06]) {
      const c = view(u * 2 - 1, y, (t * 2 - 1) * D), px = ((f / aspect) * c[0]) / c[2], py = (f * c[1]) / c[2];
      x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
    }
    const s = Math.min((2 * sw) / (x1 - x0), (2 * sh) / (y1 - y0)) * v.zoom;
    const ox = (sx + sw / 2) * 2 - 1 - (s * (x0 + x1)) / 2, oy = 1 - (sy + sh / 2) * 2 - (s * (y0 + y1)) / 2;
    const A = (far + near) / (far - near), B = (-2 * far * near) / (far - near);
    const t = [-(right[0] * eye[0] + right[1] * eye[1] + right[2] * eye[2]), -(up[0] * eye[0] + up[1] * eye[1] + up[2] * eye[2]), -(fwd[0] * eye[0] + fwd[1] * eye[1] + fwd[2] * eye[2])];
    for (let c = 0; c < 4; c++) {
      const r = c < 3 ? right[c] : t[0], u = c < 3 ? up[c] : t[1], d = c < 3 ? fwd[c] : t[2];
      this.vp[c * 4] = (s * f * r) / aspect + ox * d;
      this.vp[c * 4 + 1] = s * f * u + oy * d;
      this.vp[c * 4 + 2] = A * d + (c === 3 ? B : 0);
      this.vp[c * 4 + 3] = d;
    }
    return eye;
  }

  /** Where a slab position lands in the picture, for labels (pixels from the top-left). */
  project(u: number, v: number, above = 0.02): [number, number] {
    const { field, elevation, elevCols, elevRows, depth, terrain, lift } = this.input, view = this.view;
    const e = elevation[Math.min(elevRows - 1, Math.max(0, Math.floor(v * elevRows))) * elevCols + Math.min(elevCols - 1, Math.max(0, Math.floor(u * elevCols)))];
    const i0 = Math.floor(view.frame), i1 = Math.min(field.frames.length - 1, i0 + 1), mix = view.frame - i0;
    const a = sample(field, field.frames[i0], u, v, [0, 0, 0])[0], b = sample(field, field.frames[i1], u, v, [0, 0, 0])[0];
    const gust = (a + (b - a) * mix) * (1 - view.peak) + sample(field, field.peak, u, v, [0, 0, 0])[0] * view.peak;
    const y = (Math.pow(Math.min(1, Math.max(0, e) / 3500), 0.85) * 0.15 * terrain + Math.pow(Math.min(1, Math.max(0, (gust - 8) / 82)), 1.25) * 0.17 * lift) * view.rise + above;
    const x = u * 2 - 1, z = (v * 2 - 1) * depth, m = this.vp;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [(((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) / 2) * this.w, ((1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) / 2) * this.h];
  }

  private uniforms(p: WebGLProgram, mix: number) {
    const gl = this.gl, at = (n: string) => gl.getUniformLocation(p, n);
    gl.useProgram(p);
    gl.uniformMatrix4fv(at("uVP"), false, this.vp);
    gl.uniform1f(at("uMix"), mix);
    gl.uniform1f(at("uPeakMix"), this.view.peak);
    gl.uniform1f(at("uRise"), this.view.rise);
    gl.uniform1f(at("uTerrain"), this.input.terrain);
    gl.uniform1f(at("uLift"), this.input.lift);
    gl.uniform1f(at("uDepth"), this.input.depth);
    const names = { uElev: this.tex.elev, uA: this.tex.a, uB: this.tex.b, uPeak: this.tex.peak, uPlate: this.tex.plate, uRamp: this.tex.ramp, uMask: this.tex.mask };
    Object.entries(names).forEach(([name, tex], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, tex);
      gl.uniform1i(at(name), unit);
    });
    return at;
  }

  private upload(slot: 0 | 1, i: number) {
    if (this.loaded[slot] === i) return;
    const gl = this.gl, f = this.input.field;
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, slot ? this.tex.b : this.tex.a);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, f.cols, f.rows, gl.RGBA, gl.UNSIGNED_BYTE, f.frames[i]);
    this.loaded[slot] = i;
  }

  render(view: View) {
    const gl = this.gl, last = this.input.field.frames.length - 1;
    this.view = view;
    const i0 = Math.min(last, Math.floor(view.frame)), mix = view.frame - i0;
    this.upload(0, i0);
    this.upload(1, Math.min(last, i0 + 1));
    const eye = this.camera(view);
    gl.viewport(0, 0, this.w, this.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);

    let at = this.uniforms(this.land, mix);
    gl.uniform3fv(at("uEye"), eye);
    gl.uniform1f(at("uExposure"), this.exposure);
    gl.bindVertexArray(this.vaoTop);
    gl.drawElements(gl.TRIANGLES, this.counts.top, gl.UNSIGNED_INT, 0);

    at = this.uniforms(this.line, mix);
    const k = this.w / 1080;
    gl.uniform2f(at("uRes"), this.w, this.h);
    gl.enable(gl.BLEND);
    gl.depthMask(false);
    const stroke = (vao: WebGLVertexArrayObject, count: number, width: number, above: number, color: readonly number[], add = false) => {
      gl.bindVertexArray(vao);
      gl.vertexAttrib3f(2, 1, 1, 1);
      gl.blendFunc(gl.ONE, add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1f(at("uWidth"), width * k);
      gl.uniform1f(at("uAbove"), above);
      gl.uniform4fv(at("uColor"), color);
      gl.drawArrays(gl.TRIANGLES, 0, count);
    };
    stroke(this.vaoLines, this.counts.lines, 1.5, 0.004, [0.86, 0.89, 1, 0.34]);
    // The chosen area: a soft gold glow, then a fine bright edge.
    stroke(this.vaoOutline, this.counts.outline, 13, 0.004, [0.96, 0.72, 0.3, 0.11], true);
    stroke(this.vaoOutline, this.counts.outline, 5, 0.005, [0.96, 0.76, 0.36, 0.24], true);
    stroke(this.vaoOutline, this.counts.outline, 1.9, 0.006, [1, 0.87, 0.55, 0.92]);

    let n = 0;
    const p = this.particles, out = this.flow;
    const bands = this.input.palette.bands;
    const rgb = bands.map((b) => [1, 3, 5].map((c) => parseInt(b.color.slice(c, c + 2), 16) / 255));
    for (let i = 0; i < PARTICLES; i++) {
      const fade = Math.max(0, Math.min(1, this.age[i] * 2.5, (this.life[i] - this.age[i]) * 2));
      const strength = fade * Math.min(1, 0.44 + Math.max(0, this.speed[i] - 10) / 40);
      let band = 0;
      while (band < bands.length - 1 && this.speed[i] >= bands[band + 1].from) band++;
      const [r, g, b] = rgb[band];
      for (let t = 0; t < TRAIL - 1; t++) {
        const a = (i * TRAIL + t) * 2, along = 1 - t / (TRAIL - 1), white = t === 0 ? 0.8 : t === 1 ? 0.4 : 0;
        const ax = p[a + 2], ay = p[a + 3], bx = p[a], by = p[a + 1], al = strength * Math.pow(along, 1.4);
        for (const [side, end] of CORNERS) {
          out[n++] = ax; out[n++] = ay; out[n++] = bx; out[n++] = by;
          out[n++] = side * (0.35 + 0.65 * along); out[n++] = end; out[n++] = al;
          out[n++] = r + (1 - r) * white; out[n++] = g + (1 - g) * white; out[n++] = b + (1 - b) * white;
        }
      }
    }
    gl.bindVertexArray(this.vaoFlow);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.flowBuffer);
    gl.bufferSubData(gl.ARRAY_BUFFER, 0, out);
    gl.blendFunc(gl.ONE, gl.ONE);
    gl.uniform1f(at("uAbove"), 0.013);
    // A wide faint pass for the glow, then the bright thread.
    gl.uniform1f(at("uWidth"), 7.5 * k);
    gl.uniform4f(at("uColor"), 1, 1, 1, 0.08);
    gl.drawArrays(gl.TRIANGLES, 0, n / FLOW);
    gl.uniform1f(at("uWidth"), 2.6 * k);
    gl.uniform4f(at("uColor"), 1, 1, 1, 0.95);
    gl.drawArrays(gl.TRIANGLES, 0, n / FLOW);
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }

  dispose() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
