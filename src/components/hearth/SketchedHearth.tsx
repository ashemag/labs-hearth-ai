import styles from "./SketchedHearth.module.css";

interface Stroke {
    d: string;
    /** Seconds after the sketch begins. */
    at: number;
    /** Seconds the stroke takes to draw. */
    for: number;
    width?: number;
    opacity?: number;
}

// Drawn for about 72px wide: few strokes, each slightly bowed and overshooting its corners so it still reads as a sketch.
const HEARTH: Stroke[] = [
    // Mantel
    { d: "M2.5 6.2 C14 5.3 33 6.5 45.5 5.6", at: 0, for: 0.45, width: 1.2 },
    { d: "M5 10.2 C17 10.7 32 9.7 43.2 10.3", at: 0.2, for: 0.4, width: 0.8, opacity: 0.6 },
    // Posts
    { d: "M7.6 10 C7.1 18 8 27 7.5 36", at: 0.4, for: 0.4, width: 1.2 },
    { d: "M40.5 9.9 C41 18 40.1 27 40.6 36", at: 0.55, for: 0.4, width: 1.2 },
    // Hearthstone
    { d: "M2 36.6 C15 35.8 32 37 46 36.2", at: 0.75, for: 0.45, width: 1.2 },
    // Log
    { d: "M15.5 32.6 C21 31.7 27 32.9 32.6 32", at: 1, for: 0.3, width: 1.3 },
];

const FLAMES: Stroke[] = [
    { d: "M20 29.4 C15.6 25.6 18 21.6 21 18.6 C22.8 16.8 23.6 15 23.2 13.2 C27.4 15.6 29 18.6 28.6 21.4 C29.6 20.9 30.2 20 30.3 19 C32.6 23 32 27 28.4 29.4", at: 0.9, for: 2.8, width: 1.2 },
    { d: "M23.2 29.4 C21.4 27.2 22.6 25 24.4 23.2 C26.6 25 27 27.4 25.6 29.4", at: 1.7, for: 2.8, width: 1.1 },
];

function renderStrokes(strokes: Stroke[], className: string) {
    return strokes.map((stroke) => (
        <path
            key={stroke.d}
            d={stroke.d}
            pathLength={1}
            className={className}
            strokeWidth={stroke.width}
            strokeOpacity={stroke.opacity}
            style={{ animationDelay: `${stroke.at}s`, animationDuration: `${stroke.for}s` }}
        />
    ));
}

/** A spinner-sized fireplace that pencils itself in, then keeps redrawing its flames for as long as it is on screen. */
export default function SketchedHearth({ label }: { label: string }) {
    return (
        <div role="status" aria-label={label} className={styles.sketch}>
            <svg viewBox="0 0 48 40" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
                <g className={styles.graphite}>{renderStrokes(HEARTH, styles.stroke)}</g>
                <g className={styles.ember}>{renderStrokes(FLAMES, styles.flame)}</g>
            </svg>
        </div>
    );
}
