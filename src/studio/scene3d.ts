/** What every 3D map shares: WebGL2 plumbing, the camera that keeps the area inside its stage, and draped lines. */
export type Rect = [x0: number, y0: number, x1: number, y1: number];
/** `fit` is what the stage frames right now; the whole chosen area when left out. */
export type Pose = { rise: number; pitch: number; bearing: number; zoom: number; fit?: Rect };
export type Line = [number, number][];
export type MapInput = {
  plate: HTMLCanvasElement;
  elevation: Float32Array;
  elevCols: number;
  elevRows: number;
  /** Map depth over width. */
  depth: number;
  /** Surrounding lines and the chosen area's own outlines, in map coordinates (0..1). */
  lines: Line[];
  outlines: Line[];
  /** The chosen area within the map (0..1) and where it sits in the picture (fractions). */
  focus: [x0: number, y0: number, x1: number, y1: number];
  stage: [x: number, y: number, w: number, h: number];
  terrain: number;
  lift: number;
};

export const CORNERS = [[-1, 0], [1, 0], [-1, 1], [-1, 1], [1, 0], [1, 1]];

/** Brings a basemap to a dim, even level whatever its style (bright satellite cloud or near black). */
export function exposureFor(plate: HTMLCanvasElement) {
  const c = document.createElement("canvas");
  c.width = c.height = 48;
  const g = c.getContext("2d", { willReadFrequently: true })!;
  g.drawImage(plate, 0, 0, 48, 48);
  const d = g.getImageData(0, 0, 48, 48).data;
  let sum = 0;
  for (let i = 0; i < d.length; i += 4) sum += 0.3 * d[i] + 0.59 * d[i + 1] + 0.11 * d[i + 2];
  return Math.min(2.6, Math.max(0.34, 0.165 / Math.max(0.01, sum / (48 * 48 * 255))));
}

/** Cuts lines into short pieces that hug the terrain; `write` lays out each piece's six corners. */
export function pieces(line: Line, depth: number, each: (ax: number, ay: number, bx: number, by: number, from: number, to: number) => void) {
  const inside = (x: number, y: number) => x >= 0 && x <= 1 && y >= 0 && y <= 1;
  let along = 0;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1], b = line[i], len = Math.hypot(b[0] - a[0], (b[1] - a[1]) * depth);
    const n = Math.max(1, Math.ceil(len / 0.006));
    if (n <= 400) {
      for (let s = 0; s < n; s++) {
        const p = s / n, q = (s + 1) / n;
        const ax = a[0] + (b[0] - a[0]) * p, ay = a[1] + (b[1] - a[1]) * p, bx = a[0] + (b[0] - a[0]) * q, by = a[1] + (b[1] - a[1]) * q;
        if (inside(ax, ay) && inside(bx, by)) each(ax, ay, bx, by, along + len * p, along + len * q);
      }
    }
    along += len;
  }
}

export abstract class Scene3D<I extends MapInput> {
  readonly canvas = document.createElement("canvas");
  protected gl: WebGL2RenderingContext;
  protected vp = new Float32Array(16);
  protected exposure: number;
  protected w = 1;
  protected h = 1;

  constructor(protected input: I) {
    this.exposure = exposureFor(input.plate);
    const gl = this.canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error("This phone's browser can't draw 3D (WebGL2 is off).");
    this.gl = gl;
  }

  protected program(vs: string, fs: string) {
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

  protected texture(internal: number, w: number, h: number, format: number, type: number, data: ArrayBufferView | HTMLCanvasElement, mip = false) {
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

  protected vao(data: Float32Array, layout: [size: number, offset: number][], stride: number, usage: number = this.gl.STATIC_DRAW) {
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

  /** The ground mesh: an even grid the shaders lift. */
  protected ground(nx = 420, most = 520) {
    const gl = this.gl, ny = Math.min(most, Math.max(160, Math.round(nx * this.input.depth)));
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
    const { vao } = this.vao(verts, [[3, 0]], 3);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, idx, gl.STATIC_DRAW);
    return { vao, count: idx.length };
  }

  /** Lines as ribbons: from.xy, to.xy, side, end, alpha. */
  protected ribbons(lines: Line[]) {
    const out: number[] = [];
    for (const line of lines) pieces(line, this.input.depth, (ax, ay, bx, by) => {
      for (const [side, end] of CORNERS) out.push(ax, ay, bx, by, side, end, 1);
    });
    return { vao: this.vao(new Float32Array(out), [[4, 0], [3, 4]], 7).vao, count: out.length / 7 };
  }

  resize(w: number, h: number) {
    this.w = this.canvas.width = w;
    this.h = this.canvas.height = h;
  }

  /** Perspective camera, then scaled and centered so the slab fills its stage at any tilt. */
  protected camera(v: Pose): [number, number, number] {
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
    const D = this.input.depth, [u0, v0, u1, v1] = v.fit ?? this.input.focus, [sx, sy, sw, sh] = this.input.stage;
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

  /** Raw elevation in metres at a slab position. */
  protected metres(u: number, v: number) {
    const { elevation, elevCols, elevRows } = this.input;
    return elevation[Math.min(elevRows - 1, Math.max(0, Math.floor(v * elevRows))) * elevCols + Math.min(elevCols - 1, Math.max(0, Math.floor(u * elevCols)))];
  }

  /** A slab position at height `y`, in pixels from the picture's top-left. */
  protected toScreen(u: number, v: number, y: number): [number, number] {
    const x = u * 2 - 1, z = (v * 2 - 1) * this.input.depth, m = this.vp;
    const w = m[3] * x + m[7] * y + m[11] * z + m[15];
    return [(((m[0] * x + m[4] * y + m[8] * z + m[12]) / w + 1) / 2) * this.w, ((1 - (m[1] * x + m[5] * y + m[9] * z + m[13]) / w) / 2) * this.h];
  }

  dispose() {
    this.gl.getExtension("WEBGL_lose_context")?.loseContext();
  }
}
