"use client";
import { useEffect, useRef } from "react";
import type { Color } from "@/core/types";

/**
 * Control of the board as a landscape.
 * An 8x8 grid of values is interpolated with a cubic B-spline in the shader, tinted by owner,
 * and drawn with contour lines so strength reads as height. When the position changes the
 * landscape flows outward from the square where the move landed.
 */
const VERT = `attribute vec2 p; varying vec2 uv; void main(){ uv = p*0.5+0.5; uv.y = 1.0-uv.y; gl_Position = vec4(p,0.0,1.0); }`;
const FRAG = `
#extension GL_OES_standard_derivatives : enable
precision highp float;
varying vec2 uv;
uniform float v[64];
uniform vec3 mine; uniform vec3 theirs;
uniform float alpha; uniform float dark;
float at(int x, int y){
  int i = int(clamp(float(y),0.0,7.0))*8 + int(clamp(float(x),0.0,7.0));
  for (int k=0;k<64;k++){ if(k==i) return v[k]; }
  return 0.0;
}
vec4 cub(float t){ float a=1.0-t; float t2=t*t; float t3=t2*t;
  return vec4(a*a*a, 3.0*t3-6.0*t2+4.0, -3.0*t3+3.0*t2+3.0*t+1.0, t3)/6.0; }
float field(vec2 q){
  vec2 g = q*8.0-0.5; vec2 f = fract(g); ivec2 b = ivec2(floor(g));
  vec4 wx = cub(f.x), wy = cub(f.y);
  float s = 0.0;
  for(int j=0;j<4;j++){ float r=0.0;
    for(int i=0;i<4;i++){ r += (i==0?wx.x:i==1?wx.y:i==2?wx.z:wx.w)*at(b.x+i-1,b.y+j-1); }
    s += (j==0?wy.x:j==1?wy.y:j==2?wy.z:wy.w)*r; }
  return s;
}
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
void main(){
  float s = field(uv)*1.35;
  float m = clamp(abs(s),0.0,1.0);
  vec3 c = s>0.0 ? mine : theirs;
  float body = smoothstep(0.04,1.0,m)*0.36;
  float bands = abs(s)*5.0;
  float w = fwidth(bands);
  float d = abs(fract(bands-0.5)-0.5);
  float iso = (1.0-smoothstep(w*0.6,w*1.7,d))*smoothstep(0.08,0.22,m);
  float grain = (hash(gl_FragCoord.xy)-0.5)*0.035;
  float a = clamp(body + iso*0.24 + grain*step(0.05,m), 0.0, 0.92)*alpha;
  vec3 lineCol = mix(c*0.72, mix(c,vec3(1.0),0.35), dark);
  vec3 col = mix(c, lineCol, iso*0.65);
  gl_FragColor = vec4(col*a, a);
}`;

function hex(css: string): [number, number, number] {
  const m = css.trim().replace("#", "");
  const n = parseInt(m.length === 3 ? m.split("").map((c) => c + c).join("") : m, 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
}

export function FieldLayer({
  field, orientation, origin, visible, reduced,
}: {
  field: number[] | undefined;
  orientation: Color;
  /** Screen index 0..63 the change flows out from. */
  origin?: number;
  visible: boolean;
  reduced?: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const state = useRef({ now: new Float32Array(64), from: new Float32Array(64), to: new Float32Array(64), start: 0, alpha: 0, alphaFrom: 0, alphaTo: 0, alphaStart: 0, origin: 27 });
  const kick = useRef<() => void>(() => {});

  useEffect(() => {
    const canvas = ref.current!;
    const gl = canvas.getContext("webgl", { premultipliedAlpha: true, alpha: true, antialias: false });
    if (!gl) return;
    gl.getExtension("OES_standard_derivatives");
    const sh = (t: number, src: string) => { const s = gl.createShader(t)!; gl.shaderSource(s, src); gl.compileShader(s); return s; };
    const prog = gl.createProgram()!;
    gl.attachShader(prog, sh(gl.VERTEX_SHADER, VERT));
    gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FRAG));
    gl.linkProgram(prog);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) { console.warn("field shader", gl.getProgramInfoLog(prog)); return; }
    gl.useProgram(prog);
    const buf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buf);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    const loc = gl.getAttribLocation(prog, "p");
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, 2, gl.FLOAT, false, 0, 0);
    const u = (n: string) => gl.getUniformLocation(prog, n);
    const U = { v: u("v"), mine: u("mine"), theirs: u("theirs"), alpha: u("alpha"), dark: u("dark") };

    let raf = 0;
    const draw = (t: number) => {
      raf = 0;
      const s = state.current;
      const size = Math.round(canvas.clientWidth * Math.min(devicePixelRatio || 1, 2));
      if (size && canvas.width !== size) { canvas.width = size; canvas.height = size; gl.viewport(0, 0, size, size); }
      let busy = false;
      const ox = s.origin % 8, oy = Math.floor(s.origin / 8);
      for (let i = 0; i < 64; i++) {
        const dist = Math.hypot((i % 8) - ox, Math.floor(i / 8) - oy);
        const k = Math.min(1, Math.max(0, (t - s.start - dist * 34) / 420));
        const e = 1 - Math.pow(1 - k, 3);
        s.now[i] = s.from[i] + (s.to[i] - s.from[i]) * e;
        if (k < 1) busy = true;
      }
      const ka = Math.min(1, Math.max(0, (t - s.alphaStart) / 150));
      s.alpha = s.alphaFrom + (s.alphaTo - s.alphaFrom) * ka;
      if (ka < 1) busy = true;
      const css = getComputedStyle(canvas);
      gl.uniform1fv(U.v, s.now);
      gl.uniform3fv(U.mine, hex(css.getPropertyValue("--mine")));
      gl.uniform3fv(U.theirs, hex(css.getPropertyValue("--theirs")));
      gl.uniform1f(U.alpha, s.alpha);
      gl.uniform1f(U.dark, document.documentElement.dataset.theme === "dark" ? 1 : 0);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      if (busy) raf = requestAnimationFrame(draw);
    };
    kick.current = () => { if (!raf) raf = requestAnimationFrame(draw); };
    const ro = new ResizeObserver(() => kick.current());
    ro.observe(canvas);
    const mo = new MutationObserver(() => kick.current());
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    kick.current();
    return () => { cancelAnimationFrame(raf); ro.disconnect(); mo.disconnect(); kick.current = () => {}; };
  }, []);

  useEffect(() => {
    const s = state.current;
    const want = visible && field ? 1 : 0;
    if (want !== s.alphaTo) { s.alphaFrom = s.alpha; s.alphaTo = want; s.alphaStart = reduced ? -1e9 : performance.now(); }
    if (field) {
      const appearing = s.alpha < 0.02;
      s.from.set(s.now);
      for (let i = 0; i < 64; i++) s.to[i] = field[orientation === "w" ? i : 63 - i] ?? 0;
      if (appearing) s.from.fill(0);
      s.origin = origin ?? 27;
      s.start = reduced ? -1e9 : performance.now();
    }
    kick.current();
  }, [field, orientation, origin, visible, reduced]);

  return <canvas ref={ref} aria-hidden className="pointer-events-none absolute inset-0 size-full" />;
}
