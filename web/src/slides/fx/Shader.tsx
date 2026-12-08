/**
 * Kareye bağlı WebGL2 tuvali: program bir kez derlenir, her karede uniform'lar kareden hesaplanıp
 * eşzamanlı çizilir (preserveDrawingBuffer: render ekran görüntüsü çizimi kaçırmaz).
 * WebGL yoksa hiçbir şey çizmez; arkadaki düz zemin görünür kalır.
 */
import { useLayoutEffect, useRef, type CSSProperties, type FC } from "react";
import { useCurrentFrame, useVideoConfig } from "remotion";
import { VERTEX } from "./shaders";

/** float, vec2, int ya da vec3 dizisi (art arda düz liste) */
export type Uniform = number | [number, number] | { int: number } | { vec3: number[] };
export type Uniforms = Record<string, Uniform>;

type GLState = { gl: WebGL2RenderingContext; program: WebGLProgram; locations: Map<string, WebGLUniformLocation | null> };

function compile(gl: WebGL2RenderingContext, type: number, source: string): WebGLShader | null {
  const shader = gl.createShader(type);
  if (!shader) return null;
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return shader;
  console.error(gl.getShaderInfoLog(shader));
  gl.deleteShader(shader);
  return null;
}

function setup(canvas: HTMLCanvasElement, fragment: string, alpha: boolean): GLState | null {
  const gl = canvas.getContext("webgl2", { alpha, premultipliedAlpha: true, antialias: false, preserveDrawingBuffer: true });
  if (!gl) return null;
  const vs = compile(gl, gl.VERTEX_SHADER, VERTEX);
  const fs = compile(gl, gl.FRAGMENT_SHADER, fragment);
  const program = gl.createProgram();
  if (!vs || !fs || !program) return null;
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null;
  gl.bindVertexArray(gl.createVertexArray());
  return { gl, program, locations: new Map() };
}

function apply(state: GLState, name: string, value: Uniform) {
  const { gl, program, locations } = state;
  if (!locations.has(name)) locations.set(name, gl.getUniformLocation(program, name));
  const loc = locations.get(name) ?? null;
  if (!loc) return;
  if (typeof value === "number") gl.uniform1f(loc, value);
  else if (Array.isArray(value)) gl.uniform2fv(loc, value);
  else if ("int" in value) gl.uniform1i(loc, value.int);
  else gl.uniform3fv(loc, value.vec3);
}

export const Shader: FC<{
  fragment: string;
  uniforms: (time: number, frame: number) => Uniforms;
  /** çizim çözünürlüğü kompozisyonun kaçta biri (render süresi için) */
  scale?: number;
  alpha?: boolean;
  style?: CSSProperties;
}> = ({ fragment, uniforms, scale = 0.5, alpha = false, style }) => {
  const ref = useRef<HTMLCanvasElement>(null);
  const state = useRef<GLState | null>(null);
  const frame = useCurrentFrame();
  const { fps, width, height } = useVideoConfig();
  const w = Math.round(width * scale);
  const h = Math.round(height * scale);

  useLayoutEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    state.current = setup(canvas, fragment, alpha);
    return () => {
      const s = state.current;
      state.current = null;
      if (!s) return;
      s.gl.deleteProgram(s.program);
      // Bağlam yalnızca tuval gerçekten sökülünce bırakılır (slayt geçişi). StrictMode'un anlık
      // sök-kur döngüsünde tuval yerinde kalır; orada bağlamı öldürmek yeniden kurulumu bozar.
      setTimeout(() => {
        if (!canvas.isConnected) s.gl.getExtension("WEBGL_lose_context")?.loseContext();
      }, 0);
    };
  }, [fragment, alpha]);

  useLayoutEffect(() => {
    const s = state.current;
    if (!s) return;
    const { gl } = s;
    gl.viewport(0, 0, w, h);
    gl.useProgram(s.program);
    const all: Uniforms = { uResolution: [w, h], uAspect: w / h, ...uniforms(frame / fps, frame) };
    for (const [k, v] of Object.entries(all)) apply(s, k, v);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  });

  return <canvas ref={ref} width={w} height={h} className="absolute inset-0 size-full" style={style} aria-hidden />;
};
