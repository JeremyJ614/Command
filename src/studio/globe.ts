/** The planet, drawn per pixel: real daylight, NASA city lights, live satellite cloud, air glow, and whatever is laid over it. */
export const RAD = Math.PI / 180;
export type LonLat = [lon: number, lat: number];
/** Where the camera looks, and where the globe sits in the picture (pixels). */
export type Look = { lon: number; lat: number; roll?: number; x: number; y: number; r: number; /** Camera distance in globe radii. */ far?: number };
export type SatFrame = { east: HTMLImageElement | null; west: HTMLImageElement | null };
export type Spot2 = { x: number; y: number; /** In front of the globe, not behind it. */ front: boolean; /** 1 facing us, 0 at the edge. */ face: number };

/** The point with the sun overhead at a time: [lon, lat]. Good to a fraction of a degree. */
export function subsolar(ms: number): LonLat {
  const d = ms / 864e5 - 10957.5, g = (357.529 + 0.98560028 * d) * RAD, q = 280.459 + 0.98564736 * d, L = (q + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, e = (23.439 - 0.00000036 * d) * RAD;
  const ra = Math.atan2(Math.cos(e) * Math.sin(L), Math.cos(L)) / RAD, gmst = 280.46061837 + 360.98564736629 * d;
  return [((((ra - gmst) % 360) + 540) % 360) - 180, Math.asin(Math.sin(e) * Math.sin(L)) / RAD];
}
export const vec = (lon: number, lat: number): [number, number, number] => [Math.cos(lat * RAD) * Math.cos(lon * RAD), Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD)];

export const pictureFrom = (url: string, ms = 40_000) => new Promise<HTMLImageElement | null>((ok) => {
  const img = new Image(), late = setTimeout(() => ok(null), ms);
  img.crossOrigin = "anonymous";
  img.onload = () => { clearTimeout(late); img.decode().catch(() => {}).then(() => ok(img)); };
  img.onerror = () => { clearTimeout(late); ok(null); };
  img.src = url;
});

const WMS = "https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?SERVICE=WMS&REQUEST=GetMap&VERSION=1.1.1&SRS=EPSG:4326&STYLES=&FORMAT=image/jpeg";
export const EAST = [-155, -75, 5, 75], WEST = [-180, -75, -95, 75];
/** GOES East and West at one time (whole 10 minutes), about 11 km a pixel. */
export async function satFrame(ms: number, px = 10): Promise<SatFrame> {
  const at = new Date(Math.round(ms / 600_000) * 600_000).toISOString().slice(0, 19) + "Z";
  const one = (sat: string, b: number[]) => {
    const url = `${WMS}&LAYERS=GOES-${sat}_ABI_GeoColor&BBOX=${b.join(",")}&WIDTH=${(b[2] - b[0]) * px}&HEIGHT=${(b[3] - b[1]) * px}&TIME=${at}`;
    return pictureFrom(url).then((i) => i ?? pictureFrom(url));
  };
  const [east, west] = await Promise.all([one("East", EAST), one("West", WEST)]);
  return { east, west };
}
/** Polar satellites' clouds for the rest of the world, from the last full day. */
export const worldClouds = () => pictureFrom(`${WMS}&LAYERS=VIIRS_NOAA20_CorrectedReflectance_TrueColor&BBOX=-180,-90,180,90&WIDTH=2048&HEIGHT=1024&TIME=${new Date(Date.now() - 2 * 864e5).toISOString().slice(0, 10)}`);
let ground: Promise<[HTMLImageElement | null, HTMLImageElement | null]> | null = null;
export async function loadGround() {
  ground ??= Promise.all([pictureFrom("/globe/earth.jpg"), pictureFrom("/globe/lights.jpg")]);
  const [day, night] = await ground;
  if (!day || !night) { ground = null; throw new Error("The globe's pictures didn't load. Check your connection and try again."); }
  return { day, night };
}

const VS = `#version 300 es
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;
const FS = `#version 300 es
precision highp float; precision highp sampler2D;
uniform vec2 uC; uniform float uR, uD, uMix, uSat, uWorld, uOverOn, uLight, uDim, uAir;
uniform mat3 uView; uniform vec3 uSun, uTint; uniform vec4 uOverBox;
uniform sampler2D uDay, uNight, uClouds, uEa, uEb, uWa, uWb, uOver;
out vec4 o;
const float PI = 3.14159265;
const vec4 E = vec4(-155.0, -75.0, 5.0, 75.0), W = vec4(-180.0, -75.0, -95.0, 75.0);
const vec3 SE = vec3(0.2554, -0.9668, 0.0), SW = vec3(-0.7314, -0.6820, 0.0);
float luma(vec3 c){ return dot(c, vec3(0.3, 0.59, 0.11)); }
vec3 sat(sampler2D a, sampler2D b, vec4 box, vec2 ll, vec2 gx, vec2 gy){
  vec2 s = 1.0 / vec2(box.z - box.x, box.w - box.y), uv = vec2((ll.x - box.x) * s.x, (box.w - ll.y) * s.y), k = s * vec2(360.0, 180.0);
  return mix(textureGrad(a, uv, gx * k, gy * k).rgb, textureGrad(b, uv, gx * k, gy * k).rgb, uMix);
}
void main(){
  vec2 q = (gl_FragCoord.xy - uC) / uR;
  float len = length(q), T = 1.0 / sqrt(uD * uD - 1.0);
  vec3 sunV = uView * uSun;
  vec3 limb = normalize(vec3(q, 0.25));
  float towards = smoothstep(-0.45, 0.55, dot(limb, sunV));
  // Air outside the edge: a thin bright line, then a soft blue fall-off, strongest on the day side.
  float out1 = max(len - 1.0, 0.0);
  float air = (exp(-out1 * 60.0) * 0.85 + exp(-out1 * 13.0) * 0.42) * (0.16 + 0.84 * towards) * uAir;
  vec3 airCol = mix(vec3(0.10, 0.26, 0.85), vec3(0.42, 0.72, 1.0), exp(-out1 * 34.0));
  vec4 space = vec4(airCol * air, air * 0.8);
  vec3 d = normalize(vec3(q * T, -1.0));
  float b = uD * d.z, disc = max(b * b - (uD * uD - 1.0), 0.0);
  vec3 n = normalize(vec3(0.0, 0.0, uD) + d * (-b - sqrt(disc)));
  vec3 e = transpose(uView) * n;
  float lat = asin(clamp(e.z, -1.0, 1.0)), lon = atan(e.y, e.x);
  vec2 uv = vec2(lon / (2.0 * PI) + 0.5, 0.5 - lat / PI), gx = dFdx(uv), gy = dFdy(uv);
  gx.x -= round(gx.x); gy.x -= round(gy.x);
  float cover = clamp((1.0 - len) * uR + 0.5, 0.0, 1.0);
  if (cover <= 0.0) { o = space; return; }
  float ndl = dot(e, uSun), lit = smoothstep(-0.10, 0.34, ndl), night = 1.0 - smoothstep(-0.16, 0.06, ndl);
  vec3 ground = textureGrad(uDay, uv, gx, gy).rgb, lamps = textureGrad(uNight, uv, gx, gy).rgb, halo = textureGrad(uNight, uv, gx * 9.0, gy * 9.0).rgb;
  float lamp = max(0.0, lamps.r - lamps.b * 0.9), haze = max(0.0, halo.r - halo.b * 0.9);
  vec3 city = vec3(1.0, 0.76, 0.42) * (lamp * 3.6 + haze * 2.6) * uLight;
  float water = smoothstep(0.02, 0.12, ground.b - max(ground.r, ground.g * 0.86));
  vec3 view = -d, h = normalize(view + sunV);
  float glint = pow(max(dot(n, h), 0.0), 70.0) * 0.5 + pow(max(dot(n, h), 0.0), 12.0) * 0.12;
  vec3 col = ground * (0.05 + 1.25 * lit) + water * glint * vec3(1.0, 0.92, 0.78) * lit;
  col += ground * vec3(0.10, 0.14, 0.30) * night * 0.5;
  // Yesterday's clouds where no weather satellite of ours looks.
  vec3 wx = textureGrad(uClouds, uv, gx, gy).rgb;
  float cloud = smoothstep(0.38, 0.86, min(wx.r, min(wx.g, wx.b))) * uWorld;
  col = mix(col, vec3(0.95, 0.97, 1.0) * (0.045 + 1.02 * lit), cloud * 0.92);
  col += city * night * (1.0 - cloud * 0.85);
  // Live cloud from GOES, each satellite where it sees best, melting into the rest.
  float ce = dot(e, SE), cw = dot(e, SW);
  float seen = max(smoothstep(0.27, 0.46, ce), smoothstep(0.27, 0.46, cw) * smoothstep(-180.0, -168.0, lon * 180.0 / PI)) * uSat;
  if (seen > 0.001) {
    vec2 ll = vec2(lon, lat) * 180.0 / PI;
    float west = smoothstep(-0.05, 0.05, cw - ce) * step(-179.9, ll.x) * step(ll.x, -95.2);
    vec3 g = west < 0.999 ? sat(uEa, uEb, E, ll, gx, gy) : vec3(0.0);
    if (west > 0.001) g = mix(g, sat(uWa, uWb, W, ll, gx, gy), west);
    // Cloud tops catch the low sun: brightness stands in for height.
    vec3 side = normalize(uSun - e * ndl + 1e-5) * 0.004;
    vec3 e2 = normalize(e + side); vec2 l2 = vec2(atan(e2.y, e2.x), asin(clamp(e2.z, -1.0, 1.0))) * 180.0 / PI;
    vec3 g2 = west < 0.5 ? sat(uEa, uEb, E, l2, gx, gy) : sat(uWa, uWb, W, l2, gx, gy);
    float relief = clamp((luma(g) - luma(g2)) * 1.5, -0.35, 0.4) * smoothstep(0.0, 0.25, ndl) * (1.0 - smoothstep(0.6, 1.0, ndl) * 0.5);
    vec3 dayG = pow(g, vec3(0.94)) * 1.16 * (1.0 + relief) + ground * 0.10 * lit;
    float thick = smoothstep(0.16, 0.5, luma(g));
    vec3 nightG = g * vec3(0.74, 0.86, 1.12) * 0.86 + ground * vec3(0.10, 0.15, 0.30) + vec3(0.004, 0.010, 0.026) + city * (1.0 - thick * 0.75);
    col = mix(col, mix(dayG, nightG, night), seen);
  }
  // Sunset light along the day's edge.
  col *= mix(vec3(1.0), vec3(1.22, 0.86, 0.62), exp(-pow((ndl - 0.05) / 0.10, 2.0)) * 0.75);
  col *= uDim;
  if (uOverOn > 0.0) {
    float lx = lon * 180.0 / PI; if (lx < uOverBox.x) lx += 360.0;
    vec2 s = 1.0 / vec2(uOverBox.z - uOverBox.x, uOverBox.w - uOverBox.y), ou = vec2((lx - uOverBox.x) * s.x, (uOverBox.w - lat * 180.0 / PI) * s.y), k = s * vec2(360.0, 180.0);
    vec4 ov = textureGrad(uOver, ou, gx * k, gy * k) * uOverOn * step(0.0, ou.x) * step(ou.x, 1.0) * step(0.0, ou.y) * step(ou.y, 1.0);
    float shade = 0.74 + 0.36 * max(dot(n, normalize(vec3(-0.45, 0.6, 0.75))), 0.0);
    col = col * (1.0 - ov.a) + ov.rgb * shade * (0.86 + 0.5 * luma(ground));
  }
  float rim = 1.0 - max(dot(n, view), 0.0);
  float day2 = 0.12 + 0.88 * smoothstep(-0.25, 0.35, ndl);
  col = mix(col, vec3(0.36, 0.62, 1.0) * day2 + uTint * 0.0, clamp(pow(rim, 3.2) * 0.82 * uAir, 0.0, 1.0) * day2);
  col += vec3(0.16, 0.34, 0.95) * pow(rim, 1.7) * 0.16 * day2 * uAir;
  o = mix(space, vec4(min(col, vec3(1.0)), 1.0), cover);
}`;

export class Globe {
  readonly canvas = document.createElement("canvas");
  private gl: WebGL2RenderingContext;
  private p: WebGLProgram;
  private day: WebGLTexture;
  private night: WebGLTexture;
  private clouds: WebGLTexture | null;
  private over: WebGLTexture | null = null;
  private none: WebGLTexture;
  private kept = new Map<HTMLImageElement, WebGLTexture>();
  private m = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  private look: Look = { lon: 0, lat: 0, x: 0, y: 0, r: 1 };
  private spots = new Map<string, WebGLUniformLocation | null>();

  constructor(ground: { day: HTMLImageElement; night: HTMLImageElement }, clouds: HTMLImageElement | null) {
    const gl = this.canvas.getContext("webgl2", { antialias: false, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true });
    if (!gl) throw new Error("This phone's browser can't draw 3D (WebGL2 is off).");
    this.gl = gl;
    this.p = gl.createProgram()!;
    for (const [type, src] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, FS]] as const) {
      const s = gl.createShader(type)!;
      gl.shaderSource(s, src);
      gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(`Globe shader: ${gl.getShaderInfoLog(s)}`);
      gl.attachShader(this.p, s);
    }
    gl.linkProgram(this.p);
    if (!gl.getProgramParameter(this.p, gl.LINK_STATUS)) throw new Error(`Globe program: ${gl.getProgramInfoLog(this.p)}`);
    this.day = this.upload(ground.day, true);
    this.night = this.upload(ground.night, true);
    this.clouds = clouds ? this.upload(clouds, true) : null;
    const blank = document.createElement("canvas");
    blank.width = blank.height = 1;
    this.none = this.upload(blank);
  }

  private upload(src: HTMLImageElement | HTMLCanvasElement, wrap = false, into?: WebGLTexture) {
    const gl = this.gl, t = into ?? gl.createTexture()!, ext = gl.getExtension("EXT_texture_filter_anisotropic");
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, src instanceof HTMLCanvasElement);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.generateMipmap(gl.TEXTURE_2D);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap ? gl.REPEAT : gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    if (ext) gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, 8);
    return t;
  }
  private frame(img: HTMLImageElement | null | undefined) {
    if (!img) return this.none;
    let t = this.kept.get(img);
    if (t) this.kept.delete(img);
    else t = this.upload(img);
    this.kept.set(img, t);
    // Two satellites, two frames, and the pair coming next.
    while (this.kept.size > 6) { const [k, old] = this.kept.entries().next().value!; this.gl.deleteTexture(old); this.kept.delete(k); }
    return t;
  }
  /** Lays a painted world map (or part of one) over the ground; call again when the canvas changes. */
  lay(c: HTMLCanvasElement) { this.over = this.upload(c, false, this.over ?? undefined); }

  /** Points the camera. Call before `project` or `draw`. */
  aim(l: Look) {
    this.look = l;
    const n = vec(l.lon, l.lat), e = [-Math.sin(l.lon * RAD), Math.cos(l.lon * RAD), 0], u = [n[1] * e[2] - n[2] * e[1], n[2] * e[0] - n[0] * e[2], n[0] * e[1] - n[1] * e[0]], c = Math.cos((l.roll ?? 0) * RAD), s = Math.sin((l.roll ?? 0) * RAD);
    this.m = [0, 1, 2].map((i) => e[i] * c + u[i] * s).concat([0, 1, 2].map((i) => u[i] * c - e[i] * s), n);
  }
  /** Where a place is in the picture; `up` lifts it off the ground, in globe radii. */
  project(lon: number, lat: number, up = 0): Spot2 {
    const v = vec(lon, lat), k = 1 + up, m = this.m, D = this.look.far ?? 5, T = 1 / Math.sqrt(D * D - 1);
    const x = (m[0] * v[0] + m[1] * v[1] + m[2] * v[2]) * k, y = (m[3] * v[0] + m[4] * v[1] + m[5] * v[2]) * k, z = (m[6] * v[0] + m[7] * v[1] + m[8] * v[2]) * k, qx = x / (D - z) / T, qy = y / (D - z) / T;
    return { x: this.look.x + qx * this.look.r, y: this.look.y - qy * this.look.r, front: z / k > 1 / D || (up > 0 && qx * qx + qy * qy > 1), face: Math.max(0, (z / k - 1 / D) / (1 - 1 / D)) };
  }

  draw(width: number, height: number, o: { sun: LonLat; a?: SatFrame; b?: SatFrame; mix?: number; overlay?: number; overBox?: [number, number, number, number]; lights?: number; dim?: number; air?: number }) {
    const gl = this.gl, cv = this.canvas, l = this.look;
    if (cv.width !== width || cv.height !== height) { cv.width = width; cv.height = height; }
    gl.viewport(0, 0, width, height);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.p);
    const at = (n: string) => { if (!this.spots.has(n)) this.spots.set(n, gl.getUniformLocation(this.p, n)); return this.spots.get(n)!; };
    const m = this.m, set: Record<string, number> = { uR: l.r, uD: l.far ?? 5, uMix: o.mix ?? 0, uSat: o.a?.east || o.a?.west ? 1 : 0, uWorld: this.clouds ? 1 : 0, uOverOn: this.over ? (o.overlay ?? 1) : 0, uLight: o.lights ?? 1, uDim: o.dim ?? 1, uAir: o.air ?? 1 };
    for (const k in set) gl.uniform1f(at(k), set[k]);
    gl.uniform2f(at("uC"), l.x, height - l.y);
    gl.uniformMatrix3fv(at("uView"), true, m);
    gl.uniform3fv(at("uSun"), vec(o.sun[0], o.sun[1]));
    gl.uniform4fv(at("uOverBox"), o.overBox ?? [-180, -90, 180, 90]);
    const pics: [string, WebGLTexture][] = [["uDay", this.day], ["uNight", this.night], ["uClouds", this.clouds ?? this.none], ["uEa", this.frame(o.a?.east)], ["uEb", this.frame((o.b ?? o.a)?.east ?? o.a?.east)], ["uWa", this.frame(o.a?.west ?? o.a?.east)], ["uWb", this.frame((o.b ?? o.a)?.west ?? o.a?.west)], ["uOver", this.over ?? this.none]];
    pics.forEach(([n, t], i) => { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t); gl.uniform1i(at(n), i); });
    gl.activeTexture(gl.TEXTURE0);
    gl.bindVertexArray(null);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    return cv;
  }
  dispose() { this.gl.getExtension("WEBGL_lose_context")?.loseContext(); this.kept.clear(); }
}

export type World = Record<"coast" | "lakes" | "borders" | "states", number[][]>;
let world: Promise<World> | null = null;
export const loadWorld = () => (world ??= fetch("/geo/world.json").then((r) => { if (!r.ok) throw new Error("Map data didn't load"); return r.json() as Promise<World>; }).catch((e) => { world = null; throw e; }));
/** Coastlines, countries and states drawn on the near side, fading out toward the edge. */
export function drawWorld(g: CanvasRenderingContext2D, globe: Globe, w: World, u: number, o: { coast?: string; line?: string; states?: number; a?: number } = {}) {
  const rows: [number[][], string, number, number][] = [[w.states, o.line ?? "#cfe0ff", 1, 0.42 * (o.states ?? 1)], [w.borders, o.line ?? "#cfe0ff", 1.3, 0.55], [w.lakes, o.coast ?? "#bfe0ff", 1.1, 0.6], [w.coast, o.coast ?? "#d9ecff", 1.5, 0.85]];
  g.save();
  g.lineJoin = "round";
  for (const [list, color, width, a] of rows) {
    if (a <= 0) continue;
    // Two brightness steps: the middle of the disc, and the slanted ring near the edge.
    const near = new Path2D(), far = new Path2D();
    for (const l of list) {
      let x = l[0], y = l[1], p = globe.project(x / 20, y / 20);
      for (let i = 2; i < l.length; i += 2) {
        x += l[i]; y += l[i + 1];
        const q = globe.project(x / 20, y / 20);
        if (p.front && q.front) { const s = q.face > 0.3 ? near : far; s.moveTo(p.x, p.y); s.lineTo(q.x, q.y); }
        p = q;
      }
    }
    g.strokeStyle = color;
    g.lineWidth = width * u;
    g.globalAlpha = a * (o.a ?? 1);
    g.stroke(near);
    g.globalAlpha = a * 0.45 * (o.a ?? 1);
    g.stroke(far);
  }
  g.restore();
}
