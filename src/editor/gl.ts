/** Every slider in one WebGL2 pass, over two blurred copies of the picture (fine detail and broad light). */
import { toneTable } from "./curves";
import type { Params, Tone } from "./types";

const VS = `#version 300 es
out vec2 v;
void main(){ vec2 p = vec2((gl_VertexID << 1) & 2, gl_VertexID & 2); v = p; gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0); }`;

const BLUR = `#version 300 es
precision highp float;
uniform sampler2D uSrc; uniform vec2 uStep; in vec2 v; out vec4 o;
void main(){
  vec4 c = texture(uSrc, v) * 0.227027;
  c += (texture(uSrc, v + uStep * 1.3846) + texture(uSrc, v - uStep * 1.3846)) * 0.316216;
  c += (texture(uSrc, v + uStep * 3.2308) + texture(uSrc, v - uStep * 3.2308)) * 0.070270;
  o = c;
}`;

const EDIT = `#version 300 es
precision highp float;
uniform sampler2D uSrc, uFine, uWide, uTone;
uniform vec2 uPx;
uniform float exposure, brightness, contrast, highlights, shadows, whites, blacks, saturation, vibrance, warmth, tint, sharpness, clarity, noise, dehaze, vignette, uHdr, uFlip;
in vec2 v; out vec4 o;
const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);
void main(){
  vec2 uv = vec2(v.x, mix(v.y, 1.0 - v.y, uFlip));
  vec3 src = texture(uSrc, uv).rgb, c = src;
  if (noise > 0.0) {
    // Edge-keeping smoothing: neighbours count less the more they differ.
    vec3 sum = c; float total = 1.0, k = 18.0 + (1.0 - noise) * 120.0;
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++) {
      if (x == 0 && y == 0) continue;
      vec3 s = texture(uSrc, uv + vec2(x, y) * uPx * 1.2).rgb, d = s - src;
      float w = exp(-dot(d, d) * k - float(x * x + y * y) * 0.18);
      sum += s * w; total += w;
    }
    c = mix(c, sum / total, min(1.0, noise * 1.6));
  }
  vec3 fine = texture(uFine, uv).rgb, wide = texture(uWide, uv).rgb;
  c += (src - fine) * sharpness * 1.8;
  float L = dot(c, LUMA), mid = 1.0 - pow(abs(L * 2.0 - 1.0), 2.0);
  c += (src - wide) * clarity * 0.9 * mid;
  if (dehaze != 0.0) {
    float haze = min(wide.r, min(wide.g, wide.b)) * 0.85;
    float k = dehaze > 0.0 ? dehaze * haze : dehaze * 0.35;
    c = dehaze > 0.0 ? (c - k) / max(1.0 - k, 0.25) : mix(c, vec3(0.8), -k);
  }
  c *= pow(2.0, exposure * 2.0);
  float local = dot(wide, LUMA) * pow(2.0, exposure * 2.0);
  c *= 1.0 + shadows * 0.9 * (1.0 - smoothstep(0.0, 0.55, local));
  c *= 1.0 + highlights * 0.45 * smoothstep(0.45, 1.0, local);
  L = dot(c, LUMA);
  c += whites * 0.25 * smoothstep(0.5, 1.0, L);
  c += blacks * 0.2 * (1.0 - smoothstep(0.0, 0.45, L));
  c = pow(max(c, 0.0), vec3(pow(2.0, -brightness * 0.9)));
  c = (c - 0.5) * (1.0 + contrast * (contrast > 0.0 ? 0.9 : 0.6)) + 0.5;
  c *= vec3(1.0 + warmth * 0.16, 1.0 + tint * -0.1, 1.0 - warmth * 0.16);
  c.rb += tint * 0.04;
  L = dot(c, LUMA);
  float chroma = max(c.r, max(c.g, c.b)) - min(c.r, min(c.g, c.b));
  c = mix(vec3(L), c, max(0.0, 1.0 + saturation + vibrance * (1.0 - clamp(chroma * 1.6, 0.0, 1.0))));
  if (uHdr > 0.0) {
    // The on-screen HDR look: open shadows, held highlights, richer local contrast.
    float l2 = dot(wide, LUMA);
    c *= 1.0 + 0.35 * (1.0 - smoothstep(0.0, 0.5, l2)) - 0.12 * smoothstep(0.65, 1.0, l2);
    c += (src - wide) * 0.45;
    c = mix(vec3(dot(c, LUMA)), c, 1.12);
  }
  c = clamp(c, 0.0, 1.0);
  c = vec3(texture(uTone, vec2(c.r, 0.5)).r, texture(uTone, vec2(c.g, 0.5)).r, texture(uTone, vec2(c.b, 0.5)).r);
  c *= 1.0 - vignette * 0.85 * smoothstep(0.35, 0.85, distance(v, vec2(0.5)));
  o = vec4(c, texture(uSrc, uv).a);
}`;

type Target = { tex: WebGLTexture; fb: WebGLFramebuffer; w: number; h: number };

export function createPipeline() {
  const canvas = document.createElement("canvas");
  const gl = canvas.getContext("webgl2", { preserveDrawingBuffer: true, premultipliedAlpha: false, antialias: false })!;
  if (!gl) throw new Error("This browser can't edit photos (WebGL2 is off).");
  const program = (fs: string) => {
    const p = gl.createProgram()!;
    for (const [type, code] of [[gl.VERTEX_SHADER, VS], [gl.FRAGMENT_SHADER, fs]] as const) {
      const sh = gl.createShader(type)!;
      gl.shaderSource(sh, code);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) ?? "shader");
      gl.attachShader(p, sh);
    }
    gl.linkProgram(p);
    return p;
  };
  const blur = program(BLUR), edit = program(EDIT);
  const texture = () => {
    const t = gl.createTexture()!;
    gl.bindTexture(gl.TEXTURE_2D, t);
    for (const [k, val] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE]]) gl.texParameteri(gl.TEXTURE_2D, k, val);
    return t;
  };
  const source = texture(), tone = texture();
  const targets: Record<string, Target> = {};
  const target = (name: string, w: number, h: number) => {
    let t = targets[name];
    if (t && t.w === w && t.h === h) return t;
    if (t) { gl.deleteTexture(t.tex); gl.deleteFramebuffer(t.fb); }
    const tex = texture();
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
    const fb = gl.createFramebuffer()!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
    return (targets[name] = t = { tex, fb, w, h });
  };
  const bind = (unit: number, tex: WebGLTexture, p: WebGLProgram, name: string) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(gl.getUniformLocation(p, name), unit);
  };
  const pass = (from: WebGLTexture, to: Target, dx: number, dy: number) => {
    gl.useProgram(blur);
    gl.bindFramebuffer(gl.FRAMEBUFFER, to.fb);
    gl.viewport(0, 0, to.w, to.h);
    bind(0, from, blur, "uSrc");
    gl.uniform2f(gl.getUniformLocation(blur, "uStep"), dx, dy);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  return {
    canvas,
    maxSide: Math.min(4096, gl.getParameter(gl.MAX_TEXTURE_SIZE) as number),
    render(input: TexImageSource, w: number, h: number, params: Params, table: Tone, hdr: boolean) {
      canvas.width = w;
      canvas.height = h;
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, source);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, input);
      // Fine blur at half size, broad light at a sixteenth, sized to the picture so both sizes match.
      const fw = Math.max(1, w >> 1), fh = Math.max(1, h >> 1), ww = Math.max(1, w >> 4), wh = Math.max(1, h >> 4);
      const a = target("fa", fw, fh), b = target("fb", fw, fh), c = target("wa", ww, wh), d = target("wb", ww, wh);
      pass(source, a, 1 / fw, 0);
      pass(a.tex, b, 0, 1 / fh);
      pass(b.tex, c, 1 / ww, 0);
      pass(c.tex, d, 0, 1 / wh);
      pass(d.tex, c, 1.5 / ww, 0);
      pass(c.tex, d, 0, 1.5 / wh);
      gl.useProgram(edit);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.viewport(0, 0, w, h);
      bind(0, source, edit, "uSrc");
      bind(1, b.tex, edit, "uFine");
      bind(2, d.tex, edit, "uWide");
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_2D, tone);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 256, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, toneTable(table));
      gl.uniform1i(gl.getUniformLocation(edit, "uTone"), 3);
      for (const [k, val] of Object.entries(params)) gl.uniform1f(gl.getUniformLocation(edit, k), val / 100);
      gl.uniform2f(gl.getUniformLocation(edit, "uPx"), 1 / w, 1 / h);
      gl.uniform1f(gl.getUniformLocation(edit, "uHdr"), hdr ? 1 : 0);
      // Image rows arrive top first; flip on the way out.
      gl.uniform1f(gl.getUniformLocation(edit, "uFlip"), 1);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      return canvas;
    },
  };
}
export type Pipeline = ReturnType<typeof createPipeline>;
