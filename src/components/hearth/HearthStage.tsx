"use client";

import { ReactNode, useEffect, useLayoutEffect, useRef } from "react";
import HearthMark from "./HearthMark";
import { mountHearthField } from "./hearthField";
import styles from "./hearth.module.css";

const useIsoLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

// Where the mark last sat on screen. Kept outside React so the mark can glide
// from its landing position to its sign-in position across the route change.
let lastMarkTop: number | null = null;

interface HearthStageProps {
  /** Changes whenever the panel's content changes, so the mark can glide. */
  step: string;
  children: ReactNode;
}

export default function HearthStage({ step, children }: HearthStageProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const markRef = useRef<HTMLDivElement>(null);
  const emberRef = useRef<SVGCircleElement>(null);

  useEffect(() => {
    if (!canvasRef.current || !contentRef.current || !emberRef.current) return;
    return mountHearthField(canvasRef.current, emberRef.current, contentRef.current);
  }, []);

  useIsoLayoutEffect(() => {
    const mark = markRef.current;
    if (!mark) return;
    const top = mark.getBoundingClientRect().top;
    const from = lastMarkTop;
    lastMarkTop = top;
    if (
      from === null ||
      Math.abs(from - top) < 1 ||
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }
    const glide = mark.animate(
      [{ transform: `translateY(${from - top}px)` }, { transform: "none" }],
      { duration: 1100, easing: "cubic-bezier(0.16, 1, 0.3, 1)" }
    );
    return () => glide.cancel();
  }, [step]);

  return (
    <div className={styles.stage}>
      <canvas ref={canvasRef} className={styles.canvas} aria-hidden />
      <div ref={contentRef} className={styles.content}>
        <div ref={markRef}>
          <HearthMark ref={emberRef} />
        </div>
        <div key={step} className={styles.panel}>
          {children}
        </div>
      </div>
    </div>
  );
}
