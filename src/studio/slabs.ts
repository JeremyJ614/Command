/** Slabs of glass cut in the shape of the lower 48, stacked in the air, each wearing one field of the forecast in relief. Plain WebGL2, sharp at any size. */
import type { State } from "./places";
import { contour } from "./maps/dissolve";

export type Slab = { y: number; /** 0 gone, 1 there. */ a: number; /** 0 dim, 1 in the light. */ lit: number; tint: [number, number, number]; relief: number };
export type Look = { x: number; y: number; /** Pixels across the country. */ size: number; turn: number; pitch: number; ty: number; time: number };
/** The lon/lat window every field covers. */
export const WINDOW = { w: -130, s: 20, e: -60, n: 55 };
const RAD = Math.PI / 180, A1 = 29.5 * RAD, A2 = 45.5 * RAD, N = (Math.sin(A1) + Math.sin(A2)) / 2, K = Math.cos(A1) ** 2 + 2 * N * Math.sin(A1), RHO = (lat: number) => Math.sqrt(K - 2 * N * Math.sin(lat * RAD)) / N, R0 = RHO(38.2), S = 2.74, FAR = 6.2;
const place = (u: number, v: number): [number, number] => { const lon = WINDOW.w + u * (WINDOW.e - WINDOW.w), lat = WINDOW.n - v * (WINDOW.n - WINDOW.s), r = RHO(lat), th = N * (lon + 96) * RAD; return [r * Math.sin(th) * S, -(R0 - r * Math.cos(th)) * S]; };
export const uvOf = (lon: number, lat: number): [number, number] => [(lon - WINDOW.w) / (WINDOW.e - WINDOW.w), (WINDOW.n - lat) / (WINDOW.n - WINDOW.s)];

const HEAD = `#version 300 es
precision highp float;
uniform vec4 uCam; // cos turn, sin turn, cos pitch, sin pitch
uniform vec4 uFit; // centre x, y (ndc), scale x, y
uniform float uTy, uBase, uRelief;
uniform sampler2D uH;
vec4 cam(vec3 p){
  float x = p.x*uCam.x + p.z*uCam.y, z = -p.x*uCam.y + p.z*uCam.x, y = p.y - uTy;
  float w = ${FAR.toFixed(2)} - (z*uCam.z + y*uCam.w), up = y*uCam.z - z*uCam.w;
  return vec4(uFit.x*w + x*uFit.z, uFit.y*w + up*uFit.w, 1.2857*w - 4.5714, w); // near 2, far 16
}
vec2 place(vec2 p){
  float lat = radians(${WINDOW.n.toFixed(1)} - p.y*${(WINDOW.n - WINDOW.s).toFixed(1)}), th = ${N.toFixed(8)}*radians(${WINDOW.w.toFixed(1)} + p.x*${(WINDOW.e - WINDOW.w).toFixed(1)} + 96.0), r = sqrt(${K.toFixed(8)} - ${(2 * N).toFixed(8)}*sin(lat))/${N.toFixed(8)};
  return vec2(r*sin(th), r*cos(th) - ${R0.toFixed(8)})*${S.toFixed(2)};
}
float high(vec2 p){ return texture(uH, p).r*uRelief; }
`;
const TOP_VS = `${HEAD}layout(location=0) in vec2 aP; out vec2 vP; out vec3 vN;
void main(){ vP = aP; vec2 q = place(aP); float d = 0.004; float hx = high(aP+vec2(d,0)) - high(aP-vec2(d,0)), hz = high(aP+vec2(0,d)) - high(aP-vec2(0,d));
  vN = normalize(vec3(-hx*32.0, 1.0, -hz*56.0)); gl_Position = cam(vec3(q.x, uBase + high(aP), q.y)); }`;
const TOP_FS = `${HEAD}uniform sampler2D uC, uM; uniform float uA, uLit, uT; uniform vec3 uTint; in vec2 vP; in vec3 vN; out vec4 o;
void main(){ vec4 m = texture(uM, vP); if (m.r < 0.5) discard; vec4 f = texture(uC, vP); vec3 n = normalize(vN);
  vec3 ground = mix(vec3(0.035,0.055,0.12), uTint*0.22, 0.45);
  float sun = clamp(dot(n, normalize(vec3(-0.55,0.78,-0.42))), 0.0, 1.0), shine = pow(clamp(dot(n, normalize(vec3(-0.3,0.9,0.35))), 0.0, 1.0), 40.0);
  vec3 c = mix(ground, f.rgb, f.a)*(0.42 + 0.86*sun) + shine*0.1;
  c = mix(c, vec3(1.0), m.g*0.34); c += uTint*m.b*0.9;
  float s = fract(uT*0.12)*2.4 - 0.7, sweep = exp(-pow((vP.x + vP.y*0.35 - s)*9.0, 2.0)); c += sweep*0.16*uLit;
  float grey = dot(c, vec3(0.3,0.59,0.11)); c = mix(vec3(grey)*0.5 + c*0.16, c, uLit);
  float a = uA*mix(0.5, 0.97, uLit); o = vec4(c*a, a); }`;
const SIDE_VS = `${HEAD}layout(location=0) in vec3 aP; uniform float uThick; out float vK; out vec2 vP;
void main(){ vK = aP.z; vP = aP.xy; vec2 q = place(aP.xy); gl_Position = cam(vec3(q.x, uBase + mix(-uThick, high(aP.xy), aP.z), q.y)); }`;
const SIDE_FS = `${HEAD}uniform float uA, uLit; uniform vec3 uTint; in float vK; in vec2 vP; out vec4 o;
void main(){ float rim = pow(vK, 10.0), low = pow(1.0 - vK, 6.0); vec3 c = uTint*(0.2 + 0.5*vK) + uTint*rim*0.9 + vec3(rim*0.55) + uTint*low*0.4;
  c *= mix(0.42, 1.0, uLit); float a = uA*mix(0.32, 0.86, uLit); o = vec4(c*a, a); }`;

export class Slabs {
  readonly canvas = document.createElement("canvas");
  private gl: WebGL2RenderingContext;
  private top: WebGLProgram;
  private side: WebGLProgram;
  private face: { vao: WebGLVertexArrayObject; count: number };
  private wall: { vao: WebGLVertexArrayObject; count: number };
  private mask: WebGLTexture;
  private fields: { color: WebGLTexture; height: WebGLTexture }[];
  private look: Look = { x: 0, y: 0, size: 100, turn: 0, pitch: 0.5, ty: 0, time: 0 };
  /** Inside the country, for anything that only belongs over land. */
  readonly inside: (u: number, v: number) => boolean;

  constructor(states: State[], fields: { color: HTMLCanvasElement; height: Uint8Array<ArrayBuffer>; cols: number; rows: number }[]) {
    const gl = this.canvas.getContext("webgl2", { antialias: true, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error("This phone's browser can't draw 3D (WebGL2 is off).");
    this.gl = gl;
    this.top = this.program(TOP_VS, TOP_FS);
    this.side = this.program(SIDE_VS, SIDE_FS);
    // The country, its state lines and its glowing coast, in one picture.
    const W = 2048, H = 1024, pic = document.createElement("canvas"), g = pic.getContext("2d", { willReadFrequently: true })!, path = new Path2D(), fill = document.createElement("canvas");
    pic.width = fill.width = W;
    pic.height = fill.height = H;
    for (const s of states) if (s.id !== "AK" && s.id !== "HI") for (const ring of s.rings) { ring.forEach(([x, y], i) => { const [u, v] = uvOf(x, y); if (i) path.lineTo(u * W, v * H); else path.moveTo(u * W, v * H); }); path.closePath(); }
    const f = fill.getContext("2d", { willReadFrequently: true })!;
    f.fillStyle = f.strokeStyle = "#f00";
    f.fill(path);
    f.lineWidth = 2.5;
    f.stroke(path);
    const gw = 700, gh = 350, small = document.createElement("canvas"), q = small.getContext("2d", { willReadFrequently: true })!;
    small.width = gw;
    small.height = gh;
    q.drawImage(fill, 0, 0, gw, gh);
    const px = q.getImageData(0, 0, gw, gh).data, solid = Float32Array.from({ length: gw * gh }, (_, i) => px[i * 4 + 3] / 255), coast = contour(solid, gw, gh, 1, 0, 0.5).filter((l) => l.length > 40).map((l) => l.map(([x, y]): [number, number] => [x / gw, y / gh]));
    this.inside = (u, v) => u > 0 && u < 1 && v > 0 && v < 1 && solid[Math.floor(v * gh) * gw + Math.floor(u * gw)] > 0.5;
    g.fillStyle = "#000";
    g.fillRect(0, 0, W, H);
    g.globalCompositeOperation = "lighter";
    g.drawImage(fill, 0, 0);
    g.strokeStyle = "#0f0";
    g.lineWidth = 1.7;
    g.stroke(path);
    g.strokeStyle = "#00f";
    g.lineWidth = 5;
    g.lineJoin = "round";
    for (const l of coast) { g.beginPath(); l.forEach(([x, y], i) => (i ? g.lineTo(x * W, y * H) : g.moveTo(x * W, y * H))); g.stroke(); }
    this.mask = this.texture(pic, true);
    this.fields = fields.map((x) => ({ color: this.texture(x.color, true), height: this.texture(x.height, false, x.cols, x.rows) }));
    const nx = 300, ny = 170, pts = new Float32Array((nx + 1) * (ny + 1) * 2), idx: number[] = [], b = { u0: 0.06, u1: 0.93, v0: 0.13, v1: 0.89 };
    for (let j = 0, k = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { pts[k++] = b.u0 + ((b.u1 - b.u0) * i) / nx; pts[k++] = b.v0 + ((b.v1 - b.v0) * j) / ny; }
    for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = j * (nx + 1) + i, c = a + nx + 1; idx.push(a, c, a + 1, a + 1, c, c + 1); }
    this.face = { vao: this.mesh(pts, 2), count: idx.length };
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(idx), gl.STATIC_DRAW);
    const strip: number[] = [];
    for (const l of coast) for (let i = 1; i < l.length; i++) { const [p, r] = [l[i - 1], l[i]]; strip.push(p[0], p[1], 0, r[0], r[1], 0, p[0], p[1], 1, p[0], p[1], 1, r[0], r[1], 0, r[0], r[1], 1); }
    this.wall = { vao: this.mesh(new Float32Array(strip), 3), count: strip.length / 3 };
  }
  private program(vs: string, fs: string) {
    const gl = this.gl, p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]] as const) { const s = gl.createShader(type)!; gl.shaderSource(s, src); gl.compileShader(s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`3D shader: ${gl.getShaderInfoLog(s)}`); gl.attachShader(p, s); }
    gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(`3D program: ${gl.getProgramInfoLog(p)}`);
    return p;
  }
  private texture(data: HTMLCanvasElement | Uint8Array<ArrayBuffer>, mip: boolean, w = 0, h = 0) {
    const gl = this.gl, t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    if (data instanceof HTMLCanvasElement) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, data);
    else gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, w, h, 0, gl.RED, gl.UNSIGNED_BYTE, data);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR);
    for (const k of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, k, gl.CLAMP_TO_EDGE);
    if (mip) { gl.generateMipmap(gl.TEXTURE_2D); const x = gl.getExtension("EXT_texture_filter_anisotropic"); if (x) gl.texParameterf(gl.TEXTURE_2D, x.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
    return t;
  }
  private mesh(data: Float32Array, size: number) {
    const gl = this.gl, vao = gl.createVertexArray()!;
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, size, gl.FLOAT, false, 0, 0);
    return vao;
  }
  resize(w: number, h: number) { this.canvas.width = w; this.canvas.height = h; }

  render(look: Look, slabs: Slab[]) {
    this.look = look;
    const gl = this.gl, { width: W, height: H } = this.canvas, z = (look.size / 2) * FAR;
    gl.viewport(0, 0, W, H);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    slabs.forEach((s, i) => {
      if (s.a <= 0.004) return;
      // Dim slabs must not hide the ones around them.
      for (const [p, part] of [[this.side, this.wall], [this.top, this.face]] as const) {
        const at = (n: string) => gl.getUniformLocation(p, n);
        gl.useProgram(p);
        gl.uniform4f(at("uCam"), Math.cos(look.turn), Math.sin(look.turn), Math.cos(look.pitch), Math.sin(look.pitch));
        gl.uniform4f(at("uFit"), (look.x / W) * 2 - 1, 1 - (look.y / H) * 2, (z / W) * 2, (z / H) * 2);
        gl.uniform1f(at("uTy"), look.ty); gl.uniform1f(at("uBase"), s.y); gl.uniform1f(at("uRelief"), s.relief); gl.uniform1f(at("uA"), s.a); gl.uniform1f(at("uLit"), s.lit); gl.uniform1f(at("uT"), look.time); gl.uniform1f(at("uThick"), 0.045);
        gl.uniform3f(at("uTint"), ...s.tint);
        [this.fields[i].height, this.fields[i].color, this.mask].forEach((t, k) => { gl.activeTexture(gl.TEXTURE0 + k); gl.bindTexture(gl.TEXTURE_2D, t); });
        gl.uniform1i(at("uH"), 0); gl.uniform1i(at("uC"), 1); gl.uniform1i(at("uM"), 2);
        gl.bindVertexArray(part.vao);
        if (part === this.face) gl.drawElements(gl.TRIANGLES, part.count, gl.UNSIGNED_INT, 0);
        else gl.drawArrays(gl.TRIANGLES, 0, part.count);
      }
    });
  }
  /** Where a spot (0..1 of the window) at height `y` lands in the picture. */
  project(u: number, v: number, y: number): [number, number] {
    const { x, y: cy, size, turn, pitch, ty } = this.look, [px, pz] = place(u, v), c = Math.cos(turn), s = Math.sin(turn), X = px * c + pz * s, Z = -px * s + pz * c, Y = y - ty, w = FAR - (Z * Math.cos(pitch) + Y * Math.sin(pitch)), k = ((size / 2) * FAR) / w;
    return [x + X * k, cy - (Y * Math.cos(pitch) - Z * Math.sin(pitch)) * k];
  }
  dispose() { this.gl.getExtension("WEBGL_lose_context")?.loseContext(); }
}
