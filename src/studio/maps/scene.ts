/**
 * The 3D data map: real terrain under one or more painted layers. Colors drape over the ground,
 * a height grid raises them into lit plateaus, a sweep of light brings them in, and every edge is
 * real geometry, so it stays sharp at any export size.
 */
import { CORNERS, Scene3D, pieces, type Line, type MapInput, type Pose } from "../scene3d";

/** One painted moment: straight-alpha colors and a 0..255 height for the same box. */
export type Frame = { color: HTMLCanvasElement; height: Uint8Array<ArrayBuffer> };
export type Edge = { line: Line; color: string; level: number; dashed?: boolean; width?: number };
export type DrapeInput = MapInput & {
  frames: Frame[];
  heightCols: number;
  heightRows: number;
  edges: Edge[];
  /** Chosen area (255) against surroundings (0). */
  mask: Uint8Array<ArrayBuffer>;
  maskCols: number;
  maskRows: number;
  /** 1 when the layer is a body of its own, like cloud, and hides the ground's light and shape. */
  solid?: number;
};
export type DrapeView = Pose & { frame: number; /** 0 hidden, 1 fully swept in. */ sweep: number; time: number; /** Level whose edge breathes. */ top: number };

const TALL = 0.2;
const COMMON = `#version 300 es
precision highp float;
uniform sampler2D uElev, uHA, uHB;
uniform float uMix, uRise, uTerrain, uLift, uDepth, uSweep;
uniform mat4 uVP;
float front(vec2 p){ return uSweep * 1.25 - (p.x * 0.8 + p.y * 0.2); }
float shown(vec2 p){ return smoothstep(0.0, 0.16, front(p)); }
float heightAt(vec2 p){
  float land = pow(clamp(texture(uElev,p).r, 0.0, 1.0), 0.85) * 0.15 * uTerrain;
  float s = shown(p), data = mix(texture(uHA,p).r, texture(uHB,p).r, uMix);
  // A small overshoot as each area lands.
  return (land + data * ${TALL} * uLift * s * (1.0 + 0.35 * sin(s * 3.14159))) * uRise;
}
vec3 world(vec2 p, float y){ return vec3(p.x * 2.0 - 1.0, y, (p.y * 2.0 - 1.0) * uDepth); }
`;

const LAND_VS = `${COMMON}
layout(location=0) in vec3 aP;
out vec2 vUv; out vec3 vN; out vec3 vW;
void main(){
  vec2 p = aP.xy; float d = 0.003;
  float h = heightAt(p);
  vN = normalize(vec3(-(heightAt(p+vec2(d,0)) - heightAt(p-vec2(d,0))) / (4.0*d), 1.0, -(heightAt(p+vec2(0,d)) - heightAt(p-vec2(0,d))) / (4.0*d*uDepth)));
  vUv = p;
  vW = world(p, h);
  gl_Position = uVP * vec4(vW, 1.0);
}`;

const LAND_FS = `${COMMON}
uniform sampler2D uPlate, uCA, uCB, uMask;
uniform vec3 uEye;
uniform float uExposure, uTime, uSolid;
in vec2 vUv; in vec3 vN; in vec3 vW;
out vec4 o;
void main(){
  vec4 ov = mix(texture(uCA, vUv), texture(uCB, vUv), uMix) * shown(vUv);
  vec3 tint = ov.a > 0.003 ? ov.rgb / ov.a : vec3(0.0);
  vec3 base = texture(uPlate, vUv).rgb * uExposure;
  float lum = dot(base, vec3(0.3, 0.59, 0.11));
  float soft = lum > 0.22 ? 0.22 + (lum - 0.22) * 0.28 : lum;
  base *= soft / max(lum, 0.001);
  lum = soft;
  lum = mix(lum, 0.3, uSolid * ov.a);
  vec3 c = mix(base, tint * (0.66 + 1.05 * lum) + base * 0.16, ov.a);
  vec2 tx = 1.0 / vec2(textureSize(uElev, 0));
  float dx = texture(uElev, vUv + vec2(tx.x,0)).r - texture(uElev, vUv - vec2(tx.x,0)).r;
  float dy = texture(uElev, vUv + vec2(0,tx.y)).r - texture(uElev, vUv - vec2(0,tx.y)).r;
  c *= mix(clamp(1.0 + (dx + dy) * 8.0 * uTerrain, 0.74, 1.28), 1.0, uSolid * ov.a);
  vec3 n = normalize(vN), l = normalize(vec3(-0.55, 0.72, -0.42)), v = normalize(uEye - vW);
  // Walls fall into shadow, tops catch the light.
  c *= 0.52 + 0.66 * max(dot(n, l), 0.0);
  c += vec3(1.0, 0.93, 0.8) * pow(max(dot(reflect(-l, n), v), 0.0), 30.0) * 0.07;
  c += mix(vec3(0.35, 0.45, 1.0), tint, ov.a * 0.8) * pow(1.0 - max(dot(n, v), 0.0), 3.0) * 0.16;
  float chosen = smoothstep(0.2, 0.8, texture(uMask, vUv).r);
  vec3 quiet = mix(vec3(dot(c, vec3(0.3, 0.59, 0.11))), c, 0.55 + 0.45 * ov.a) * (0.6 + 0.3 * ov.a);
  c = mix(quiet, c, chosen);
  // The sweep: a blade of light with a warm wake.
  float f = front(vUv), on = step(0.001, uSweep) * (1.0 - smoothstep(0.86, 1.0, uSweep));
  c += on * (vec3(1.0, 0.9, 0.62) * exp(-pow(f * 70.0, 2.0)) * 0.75 + vec3(0.96, 0.74, 0.34) * exp(-max(f, 0.0) * 16.0) * step(0.0, f) * 0.16);
  float e = smoothstep(0.0, 0.13, min(vUv.x, 1.0 - vUv.x)) * smoothstep(0.0, 0.11, min(vUv.y, 1.0 - vUv.y));
  float peak = max(c.r, max(c.g, c.b));
  if (peak > 0.78) c *= (0.78 + (peak - 0.78) / (1.0 + (peak - 0.78) * 2.4)) / peak;
  o = vec4(c * e, e);
}`;

const LINE_VS = `${COMMON}
uniform vec2 uRes; uniform float uWidth, uAbove;
layout(location=0) in vec4 aSeg;
layout(location=1) in vec3 aSide;
void main(){
  vec4 a = uVP * vec4(world(aSeg.xy, heightAt(aSeg.xy) + uAbove), 1.0);
  vec4 b = uVP * vec4(world(aSeg.zw, heightAt(aSeg.zw) + uAbove), 1.0);
  vec2 d = (b.xy / b.w - a.xy / a.w) * uRes, n = length(d) > 0.0001 ? normalize(vec2(-d.y, d.x)) : vec2(0.0);
  vec4 p = aSide.y > 0.5 ? b : a;
  p.xy += n * aSide.x * uWidth / uRes * p.w;
  gl_Position = p;
}`;
const LINE_FS = `#version 300 es
precision highp float; uniform vec4 uColor; out vec4 o;
void main(){ o = vec4(uColor.rgb * uColor.a, uColor.a); }`;

const EDGE_VS = `${COMMON}
uniform vec2 uRes; uniform float uWidth;
layout(location=0) in vec4 aSeg;
layout(location=1) in vec4 aSide; // side, end, along, level
layout(location=2) in vec4 aColor; // rgb, dashed
layout(location=3) in float aWide;
out float vAcross; out float vAlong; out float vShown; out vec4 vColor; flat out float vLevel;
void main(){
  vec4 a = uVP * vec4(world(aSeg.xy, heightAt(aSeg.xy) + 0.006), 1.0);
  vec4 b = uVP * vec4(world(aSeg.zw, heightAt(aSeg.zw) + 0.006), 1.0);
  vec2 d = (b.xy / b.w - a.xy / a.w) * uRes, t = length(d) > 0.0001 ? normalize(d) : vec2(0.0), n = vec2(-t.y, t.x);
  float end = aSide.y; vec4 p = end > 0.5 ? b : a;
  // Pieces overlap a hair so corners close.
  p.xy += (n * aSide.x * uWidth * aWide + t * (end * 2.0 - 1.0) * 0.35 * aWide) / uRes * p.w;
  vAcross = aSide.x; vAlong = aSide.z; vLevel = aSide.w; vColor = aColor;
  vShown = shown(end > 0.5 ? aSeg.zw : aSeg.xy);
  gl_Position = p;
}`;
const EDGE_FS = `#version 300 es
precision highp float;
uniform float uGlow, uTime, uTop;
in float vAcross; in float vAlong; in float vShown; in vec4 vColor; flat in float vLevel;
out vec4 o;
void main(){
  float dash = vColor.a > 0.5 ? smoothstep(0.0, 0.12, abs(fract(vAlong * 42.0 - uTime * 0.12) - 0.5) - 0.17) : 1.0;
  float hot = step(uTop - 0.5, vLevel), beat = 0.5 + 0.5 * cos(uTime * 2.6);
  // Light running round each edge.
  float run = pow(1.0 - fract(vAlong * 1.6 - uTime * 0.16), 14.0);
  if (uGlow > 0.5) {
    float a = pow(1.0 - abs(vAcross), 2.2) * (0.2 + hot * 0.16 * beat + run * 0.34) * vShown * dash;
    o = vec4(vColor.rgb * a, 0.0);
  } else {
    float a = smoothstep(1.0, 0.6, abs(vAcross)) * vShown * dash;
    o = vec4(mix(vColor.rgb, vec3(1.0), clamp(0.1 + run * 0.6, 0.0, 1.0)) * a, a);
  }
}`;

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);

export class DrapeScene extends Scene3D<DrapeInput> {
  private land: WebGLProgram;
  private line: WebGLProgram;
  private edge: WebGLProgram;
  private mesh: { vao: WebGLVertexArrayObject; count: number };
  private around: { vao: WebGLVertexArrayObject; count: number };
  private own: { vao: WebGLVertexArrayObject; count: number };
  private rims: { vao: WebGLVertexArrayObject; count: number };
  private tex: Record<"plate" | "elev" | "ha" | "hb" | "ca" | "cb" | "mask", WebGLTexture>;
  private held = [-1, -1];
  private view: DrapeView = { frame: 0, sweep: 1, time: 0, top: 99, rise: 1, pitch: 0.6, bearing: 0, zoom: 1 };

  constructor(input: DrapeInput) {
    super(input);
    const gl = this.gl;
    this.land = this.program(LAND_VS, LAND_FS);
    this.line = this.program(LINE_VS, LINE_FS);
    this.edge = this.program(EDGE_VS, EDGE_FS);
    const first = input.frames[0], blank = new Uint8Array(4);
    this.tex = {
      plate: this.texture(gl.RGBA8, input.plate.width, input.plate.height, gl.RGBA, gl.UNSIGNED_BYTE, input.plate, true),
      elev: this.texture(gl.R16F, input.elevCols, input.elevRows, gl.RED, gl.FLOAT, Float32Array.from(input.elevation, (m) => Math.max(0, m) / 3500)),
      ha: this.texture(gl.R8, input.heightCols, input.heightRows, gl.RED, gl.UNSIGNED_BYTE, first.height),
      hb: this.texture(gl.R8, input.heightCols, input.heightRows, gl.RED, gl.UNSIGNED_BYTE, first.height),
      ca: this.texture(gl.RGBA8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, blank),
      cb: this.texture(gl.RGBA8, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, blank),
      mask: this.texture(gl.R8, input.maskCols, input.maskRows, gl.RED, gl.UNSIGNED_BYTE, input.mask),
    };
    this.mesh = this.ground(560, 700);
    this.around = this.ribbons(input.lines);
    this.own = this.ribbons(input.outlines);
    const out: number[] = [];
    for (const e of [...input.edges].sort((a, b) => a.level - b.level)) {
      const [r, g, b] = rgb(e.color);
      pieces(e.line, input.depth, (ax, ay, bx, by, from, to) => {
        for (const [side, end] of CORNERS) out.push(ax, ay, bx, by, side, end, end ? to : from, e.level, r, g, b, e.dashed ? 1 : 0, e.width ?? 1);
      });
    }
    this.rims = { vao: this.vao(new Float32Array(out), [[4, 0], [4, 4], [4, 8], [1, 12]], 13).vao, count: out.length / 13 };
  }

  private upload(slot: 0 | 1, i: number) {
    if (this.held[slot] === i) return;
    const gl = this.gl, f = this.input.frames[i];
    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, slot ? this.tex.cb : this.tex.ca);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, f.color);
    gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    gl.bindTexture(gl.TEXTURE_2D, slot ? this.tex.hb : this.tex.ha);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, this.input.heightCols, this.input.heightRows, gl.RED, gl.UNSIGNED_BYTE, f.height);
    this.held[slot] = i;
  }

  /** The first frame was repainted in place: send it to the card again. */
  refresh() { this.held[0] = -1; }

  private use(p: WebGLProgram, mix: number) {
    const gl = this.gl, at = (n: string) => gl.getUniformLocation(p, n), v = this.view;
    gl.useProgram(p);
    gl.uniformMatrix4fv(at("uVP"), false, this.vp);
    for (const [n, x] of Object.entries({ uMix: mix, uRise: v.rise, uTerrain: this.input.terrain, uLift: this.input.lift, uDepth: this.input.depth, uSweep: v.sweep, uTime: v.time, uTop: v.top, uExposure: this.exposure, uSolid: this.input.solid ?? 0 })) gl.uniform1f(at(n), x);
    Object.entries({ uElev: this.tex.elev, uHA: this.tex.ha, uHB: this.tex.hb, uCA: this.tex.ca, uCB: this.tex.cb, uPlate: this.tex.plate, uMask: this.tex.mask }).forEach(([n, t], unit) => {
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.uniform1i(at(n), unit);
    });
    gl.uniform2f(at("uRes"), this.w, this.h);
    return at;
  }

  /** Where a slab position lands in the picture (pixels), standing on the terrain and the data. */
  project(u: number, v: number, above = 0.012): [number, number] {
    const { frames, heightCols: c, heightRows: r, terrain, lift } = this.input, view = this.view;
    const i = Math.min(r - 1, Math.max(0, Math.floor(v * r))) * c + Math.min(c - 1, Math.max(0, Math.floor(u * c)));
    const i0 = Math.min(frames.length - 1, Math.floor(view.frame)), i1 = Math.min(frames.length - 1, i0 + 1), mix = view.frame - i0;
    const x = Math.min(1, Math.max(0, (view.sweep * 1.25 - (u * 0.8 + v * 0.2)) / 0.16)), s = x * x * (3 - 2 * x);
    const data = (frames[i0].height[i] * (1 - mix) + frames[i1].height[i] * mix) / 255;
    const land = Math.pow(Math.min(1, Math.max(0, this.metres(u, v)) / 3500), 0.85) * 0.15 * terrain;
    return this.toScreen(u, v, (land + data * TALL * lift * s * (1 + 0.35 * Math.sin(s * Math.PI))) * view.rise + above);
  }

  /** Points the camera without drawing, so labels can be placed ahead of time. */
  aim(view: DrapeView) {
    this.view = view;
    this.camera(view);
  }

  render(view: DrapeView) {
    const gl = this.gl, last = this.input.frames.length - 1;
    this.view = view;
    const i0 = Math.min(last, Math.floor(view.frame)), mix = Math.min(1, view.frame - i0);
    // Reuse a frame already on the card as playback moves along.
    if (this.held[1] === i0 && this.held[0] !== i0) {
      [this.tex.ca, this.tex.cb] = [this.tex.cb, this.tex.ca];
      [this.tex.ha, this.tex.hb] = [this.tex.hb, this.tex.ha];
      this.held.reverse();
    }
    this.upload(0, i0);
    this.upload(1, Math.min(last, i0 + 1));
    const eye = this.camera(view), k = this.w / 1080;
    gl.viewport(0, 0, this.w, this.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
    gl.enable(gl.DEPTH_TEST);
    gl.depthMask(true);
    gl.disable(gl.BLEND);
    let at = this.use(this.land, mix);
    gl.uniform3fv(at("uEye"), eye);
    gl.bindVertexArray(this.mesh.vao);
    gl.drawElements(gl.TRIANGLES, this.mesh.count, gl.UNSIGNED_INT, 0);

    gl.enable(gl.BLEND);
    gl.depthMask(false);
    at = this.use(this.line, mix);
    const stroke = (m: { vao: WebGLVertexArrayObject; count: number }, width: number, color: number[], add = false) => {
      if (!m.count) return;
      gl.blendFunc(gl.ONE, add ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
      gl.uniform1f(at("uWidth"), width * k);
      gl.uniform1f(at("uAbove"), 0.004);
      gl.uniform4fv(at("uColor"), color);
      gl.bindVertexArray(m.vao);
      gl.drawArrays(gl.TRIANGLES, 0, m.count);
    };
    stroke(this.around, 1.4, [0.86, 0.89, 1, 0.34]);
    stroke(this.own, 12, [0.96, 0.72, 0.3, 0.1], true);
    stroke(this.own, 1.8, [1, 0.87, 0.55, 0.85]);

    if (this.rims.count) {
      at = this.use(this.edge, mix);
      gl.bindVertexArray(this.rims.vao);
      for (const [glow, width] of [[1, 17], [1, 7], [0, 2.5]]) {
        gl.blendFunc(gl.ONE, glow ? gl.ONE : gl.ONE_MINUS_SRC_ALPHA);
        gl.uniform1f(at("uGlow"), glow);
        gl.uniform1f(at("uWidth"), width * k);
        gl.drawArrays(gl.TRIANGLES, 0, this.rims.count);
      }
    }
    gl.depthMask(true);
    gl.bindVertexArray(null);
  }
}
