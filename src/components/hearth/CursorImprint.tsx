"use client";

import { useEffect, useRef } from "react";
import { SHOW, TRAIL } from "./imprintShader";
import { VERTEX } from "./smolderShader";
import { linkProgram } from "./webgl";
import styles from "./hearth.module.css";

const TRAIL_SCALE = 0.5; // the trail is soft, so half resolution is enough
const FADE_SECONDS = 4; // longer than the deepest groove takes to heal

/** The pointer presses a faint warm groove into the paper, which smolders for a
 *  moment and then heals. Purely decorative: without WebGL it is simply absent. */
export default function CursorImprint() {
  const canvasRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    return trackImprint(canvas);
  }, []);

  return <canvas ref={canvasRef} className={styles.imprint} aria-hidden />;
}

function trackImprint(canvas: HTMLCanvasElement) {
  const gl = canvas.getContext("webgl", { premultipliedAlpha: true, antialias: false });
  if (!gl) return;
  const trail = linkProgram(gl, VERTEX, TRAIL);
  const show = linkProgram(gl, VERTEX, SHOW);
  if (!trail || !show) return;

  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
  for (const program of [trail, show]) {
    const corner = gl.getAttribLocation(program, "corner");
    gl.enableVertexAttribArray(corner);
    gl.vertexAttribPointer(corner, 2, gl.FLOAT, false, 0, 0);
  }

  const makeLayer = () => {
    const texture = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, texture);
    for (const [key, value] of [
      [gl.TEXTURE_MIN_FILTER, gl.LINEAR],
      [gl.TEXTURE_MAG_FILTER, gl.LINEAR],
      [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE],
      [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE],
    ]) {
      gl.texParameteri(gl.TEXTURE_2D, key, value);
    }
    return { texture, buffer: gl.createFramebuffer() };
  };
  let front = makeLayer();
  let back = makeLayer();

  const at = {
    size: gl.getUniformLocation(trail, "size"),
    from: gl.getUniformLocation(trail, "from"),
    to: gl.getUniformLocation(trail, "to"),
    press: gl.getUniformLocation(trail, "press"),
    dt: gl.getUniformLocation(trail, "dt"),
    seed: gl.getUniformLocation(trail, "seed"),
    showSize: gl.getUniformLocation(show, "size"),
    dpr: gl.getUniformLocation(show, "dpr"),
  };

  let dpr = 1;
  let tw = 0;
  let th = 0;
  let raf = 0;
  let last = 0;
  let healed = 0; // seconds of fading drawn since the last move, not clock time
  let from: [number, number] | null = null;
  let to: [number, number] | null = null;

  const resize = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(canvas.clientWidth * dpr);
    canvas.height = Math.round(canvas.clientHeight * dpr);
    tw = Math.max(1, Math.round(canvas.clientWidth * TRAIL_SCALE));
    th = Math.max(1, Math.round(canvas.clientHeight * TRAIL_SCALE));
    for (const layer of [front, back]) {
      gl.bindTexture(gl.TEXTURE_2D, layer.texture);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, tw, th, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
      gl.bindFramebuffer(gl.FRAMEBUFFER, layer.buffer);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, layer.texture, 0);
    }
  };

  const frame = (now: number) => {
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    healed += dt;

    // press the newest stretch of the path into the trail, and let the rest heal
    gl.useProgram(trail);
    gl.bindFramebuffer(gl.FRAMEBUFFER, back.buffer);
    gl.viewport(0, 0, tw, th);
    gl.bindTexture(gl.TEXTURE_2D, front.texture);
    const a = from ?? to ?? [0, 0];
    const b = to ?? a;
    const speed = Math.hypot(b[0] - a[0], b[1] - a[1]);
    gl.uniform2f(at.size, tw / TRAIL_SCALE, th / TRAIL_SCALE);
    gl.uniform2f(at.from, a[0], a[1]);
    gl.uniform2f(at.to, b[0], b[1]);
    gl.uniform1f(at.press, speed > 0 ? 1 : 0);
    gl.uniform1f(at.dt, dt);
    gl.uniform1f(at.seed, now % 1000);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
    [front, back] = [back, front];
    from = to;

    gl.useProgram(show);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, canvas.width, canvas.height);
    gl.bindTexture(gl.TEXTURE_2D, front.texture);
    gl.uniform2f(at.showSize, canvas.width / dpr, canvas.height / dpr);
    gl.uniform1f(at.dpr, dpr);
    gl.drawArrays(gl.TRIANGLES, 0, 3);

    raf = healed < FADE_SECONDS ? requestAnimationFrame(frame) : 0;
  };

  const onMove = (e: PointerEvent) => {
    const box = canvas.getBoundingClientRect();
    to = [e.clientX - box.left, box.bottom - e.clientY];
    from = from ?? to;
    healed = 0;
    if (!raf) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  };
  // start a new stroke rather than joining it to the last one
  const onLift = () => {
    from = null;
    to = null;
  };
  const onLost = () => {
    cancelAnimationFrame(raf);
    window.removeEventListener("pointermove", onMove);
  };

  resize();
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  window.addEventListener("pointermove", onMove);
  window.addEventListener("pointerup", onLift);
  window.addEventListener("pointercancel", onLift);
  document.documentElement.addEventListener("pointerleave", onLift);
  canvas.addEventListener("webglcontextlost", onLost);

  return () => {
    onLost();
    observer.disconnect();
    window.removeEventListener("pointerup", onLift);
    window.removeEventListener("pointercancel", onLift);
    document.documentElement.removeEventListener("pointerleave", onLift);
    canvas.removeEventListener("webglcontextlost", onLost);
  };
}
