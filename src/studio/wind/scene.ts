/**
 * The 3D map: real terrain draped with the chosen basemap, edge to edge, lifted and colored by
 * gust speed, with glowing state lines and wind streamlines. Plain WebGL2, so every exported
 * frame is exactly what the preview shows.
 */
import { CORNERS, Scene3D, type MapInput, type Pose } from "../scene3d";
import { sample, type Field } from "./data";
import type { Palette } from "./ramp";

export type View = Pose & { frame: number; peak: number };
export type SceneInput = MapInput & {
  palette: Palette;
  field: Field;
  /** Chosen cells (255) against surroundings (0), one byte per data cell. */
  mask: Uint8Array<ArrayBuffer>;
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

const PARTICLES = 3400, TRAIL = 18, FLOW = 10;

export class WindScene extends Scene3D<SceneInput> {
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
  private seed = 1;
  private particles = new Float32Array(PARTICLES * TRAIL * 2);
  private age = new Float32Array(PARTICLES);
  private life = new Float32Array(PARTICLES);
  private speed = new Float32Array(PARTICLES);
  private flow = new Float32Array(PARTICLES * (TRAIL - 1) * 6 * FLOW);
  private view: View = { frame: 0, peak: 0, rise: 1, pitch: 0.8, bearing: 0, zoom: 1 };

  constructor(input: SceneInput) {
    super(input);
    const gl = this.gl;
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
    const land = this.ground(), lines = this.ribbons(input.lines), outline = this.ribbons(input.outlines);
    this.vaoTop = land.vao;
    this.counts.top = land.count;
    this.vaoLines = lines.vao;
    this.vaoOutline = outline.vao;
    this.counts.lines = lines.count;
    this.counts.outline = outline.count;
    this.buildFlow();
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

  /** Where a slab position lands in the picture, for labels (pixels from the top-left). */
  project(u: number, v: number, above = 0.02): [number, number] {
    const { field, terrain, lift } = this.input, view = this.view;
    const e = this.metres(u, v);
    const i0 = Math.floor(view.frame), i1 = Math.min(field.frames.length - 1, i0 + 1), mix = view.frame - i0;
    const a = sample(field, field.frames[i0], u, v, [0, 0, 0])[0], b = sample(field, field.frames[i1], u, v, [0, 0, 0])[0];
    const gust = (a + (b - a) * mix) * (1 - view.peak) + sample(field, field.peak, u, v, [0, 0, 0])[0] * view.peak;
    const y = (Math.pow(Math.min(1, Math.max(0, e) / 3500), 0.85) * 0.15 * terrain + Math.pow(Math.min(1, Math.max(0, (gust - 8) / 82)), 1.25) * 0.17 * lift) * view.rise + above;
    return this.toScreen(u, v, y);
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
}
