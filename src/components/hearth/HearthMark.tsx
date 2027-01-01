import { forwardRef } from "react";
import styles from "./hearth.module.css";

/** The Hearth logo as inline SVG, with the ember as its own element so the
 *  network behind it can find the fire. */
const HearthMark = forwardRef<SVGCircleElement>(function HearthMark(_, emberRef) {
  return (
    <svg className={styles.mark} viewBox="0 0 1536 1536" role="img" aria-label="Hearth">
      <defs>
        <radialGradient id="hearth-ember" cx="42%" cy="36%" r="70%">
          <stop offset="0" stopColor="#f0a06c" />
          <stop offset="0.5" stopColor="#c9642f" />
          <stop offset="1" stopColor="#9c4a22" />
        </radialGradient>
      </defs>
      <rect x="76" y="170" width="1386" height="110" rx="55" fill="#1e1f2b" />
      <path
        d="M214 1342V446Q214 384 276 384H1260Q1322 384 1322 446V1342"
        fill="none"
        stroke="#1e1f2b"
        strokeWidth="88"
        strokeLinecap="round"
      />
      <circle ref={emberRef} className={styles.coalDot} cx="768" cy="1162" r="226" fill="url(#hearth-ember)" />
    </svg>
  );
});

export default HearthMark;
