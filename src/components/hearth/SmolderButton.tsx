"use client";

import { ButtonHTMLAttributes, useEffect, useRef } from "react";
import { FRAGMENT, VERTEX } from "./smolderShader";
import styles from "./hearth.module.css";

// Room around the button for scorch and smoke. Must match the canvas insets in
// hearth.module.css.
const PAD = { side: 50, bottom: 50 };
const FRAME_MS = 1000 / 30; // it smolders slowly, so 30fps is plenty

interface SmolderButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  busy?: boolean;
}

export default function SmolderButton({ busy = false, disabled, children, ...props }: SmolderButtonProps) {
  const buttonRef = useRef<HTMLButtonElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const hovered = useRef(false);
  const busyRef = useRef(busy);
  const pointer = useRef(0);
  busyRef.current = busy;

  useEffect(() => {
    if (!buttonRef.current || !canvasRef.current) return;
    return light(buttonRef.current, canvasRef.current, {
      stoked: () => hovered.current || busyRef.current,
      pointer: () => (busyRef.current ? 0 : pointer.current),
    });
  }, []);

  return (
    <button
      {...props}
      ref={buttonRef}
      disabled={disabled || busy}
      aria-busy={busy}
      className={styles.smolder}
      onPointerEnter={() => (hovered.current = true)}
      onPointerLeave={() => (hovered.current = false)}
      onPointerMove={(e) => {
        const box = e.currentTarget.getBoundingClientRect();
        pointer.current = e.clientX - box.left - box.width / 2;
      }}
    >
      <canvas ref={canvasRef} aria-hidden />
      {children}
    </button>
  );
}

/** Starts the shader. If WebGL is missing, the plain dark button stays. */
function light(
  button: HTMLButtonElement,
  canvas: HTMLCanvasElement,
  input: { stoked: () => boolean; pointer: () => number }
) {
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true });
  const program = gl?.createProgram();
  if (!gl || !program) return;

  for (const [type, source] of [
    [gl.VERTEX_SHADER, VERTEX],
    [gl.FRAGMENT_SHADER, FRAGMENT],
  ] as const) {
    const shader = gl.createShader(type);
    if (!shader) return;
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    gl.attachShader(program, shader);
  }
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    console.error("Smolder shader failed to link:", gl.getProgramInfoLog(program));
    return;
  }
  gl.useProgram(program);

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  const corner = gl.getAttribLocation(program, "corner");
  gl.enableVertexAttribArray(corner);
  gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);

  const uniform = (name: string) => gl.getUniformLocation(program, name);
  const uTime = uniform("time");
  const uHeat = uniform("heat");
  const uPointer = uniform("pointer");

  const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let time = 40;
  let heat = 0;
  let aim = 0;
  let last = 0;
  let raf = 0;

  const draw = () => {
    gl.uniform1f(uTime, time);
    gl.uniform1f(uHeat, heat);
    gl.uniform1f(uPointer, aim);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  };

  const resize = () => {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const { offsetWidth: w, offsetHeight: h } = button;
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.uniform1f(uniform("dpr"), dpr);
    gl.uniform2f(uniform("size"), w, h);
    gl.uniform2f(uniform("origin"), PAD.side + w / 2, PAD.bottom + h / 2);
    draw();
  };

  const tick = (now: number) => {
    raf = requestAnimationFrame(tick);
    if (now - last < FRAME_MS - 2) return;
    const dt = Math.min(0.1, (now - last) / 1000);
    last = now;
    heat += ((input.stoked() ? 1 : 0) - heat) * Math.min(1, dt * 2.4);
    aim += (input.pointer() - aim) * Math.min(1, dt * 5);
    time += dt;
    draw();
  };

  const putOut = (e: Event) => {
    e.preventDefault();
    cancelAnimationFrame(raf);
    delete button.dataset.lit;
    canvas.style.visibility = "hidden";
  };

  button.dataset.lit = "";
  const observer = new ResizeObserver(resize);
  observer.observe(button);
  canvas.addEventListener("webglcontextlost", putOut);
  if (!still) raf = requestAnimationFrame(tick);

  return () => {
    cancelAnimationFrame(raf);
    observer.disconnect();
    canvas.removeEventListener("webglcontextlost", putOut);
  };
}
