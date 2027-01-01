import clsx from "clsx";
import { ReactNode } from "react";
import styles from "./hearth.module.css";

interface HearthRoomProps {
  children: ReactNode;
  caption?: string;
  /** Gives the words more width, for a longer title. */
  wide?: boolean;
}

/** The wall shared by the landing and sign-in pages. */
export default function HearthRoom({ children, caption, wide }: HearthRoomProps) {
  return (
    <div className={styles.room}>
      <svg className={styles.mark} viewBox="0 0 1536 1536" role="img" aria-label="Hearth">
        <rect x="76" y="170" width="1386" height="110" rx="55" fill="#2a211a" />
        <path
          d="M214 1342V446Q214 384 276 384H1260Q1322 384 1322 446V1342"
          fill="none"
          stroke="#2a211a"
          strokeWidth="88"
          strokeLinecap="round"
        />
        <circle cx="768" cy="1162" r="226" fill="#a8481a" />
      </svg>
      <div className={clsx(styles.piece, wide && styles.wideWords)}>{children}</div>
      {caption && <p className={styles.caption}>{caption}</p>}
    </div>
  );
}
