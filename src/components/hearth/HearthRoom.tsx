import { ReactNode } from "react";
import CursorImprint from "./CursorImprint";
import styles from "./hearth.module.css";

interface HearthRoomProps {
  title: string;
  /** Sits inside the hearth, resting on its floor. */
  children: ReactNode;
}

/** The painted page shared by the landing and sign-in pages. */
export default function HearthRoom({ title, children }: HearthRoomProps) {
  return (
    <div className={styles.room}>
      <CursorImprint />
      <h1 className={styles.title}>{title}</h1>
      <div className={styles.hearth}>
        <div className={styles.painting} role="img" aria-label="Hearth" />
        <div className={styles.inside}>{children}</div>
      </div>
    </div>
  );
}
