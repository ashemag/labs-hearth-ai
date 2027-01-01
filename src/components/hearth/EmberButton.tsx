"use client";

import clsx from "clsx";
import { ButtonHTMLAttributes, PointerEvent } from "react";
import { stokeHearth } from "./hearthField";
import styles from "./hearth.module.css";

interface EmberButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  busy?: boolean;
  wide?: boolean;
}

/** Primary action: a dark coal with a molten copper rim. Hovering stokes both
 *  the button and the hearth in the background. */
export default function EmberButton({
  busy = false,
  wide = false,
  disabled,
  children,
  ...props
}: EmberButtonProps) {
  const trackPointer = (e: PointerEvent<HTMLButtonElement>) => {
    const { left } = e.currentTarget.getBoundingClientRect();
    e.currentTarget.style.setProperty("--x", `${e.clientX - left}px`);
  };

  return (
    <button
      {...props}
      disabled={disabled || busy}
      aria-busy={busy}
      className={clsx(styles.ember, wide && styles.wide, busy && styles.busy)}
      onPointerEnter={() => stokeHearth(1)}
      onPointerMove={trackPointer}
      onPointerLeave={(e) => {
        e.currentTarget.style.setProperty("--x", "50%");
        stokeHearth(0);
      }}
    >
      <span className={styles.rim} aria-hidden />
      <span className={styles.coal} aria-hidden />
      <span className={styles.label}>{children}</span>
    </button>
  );
}
