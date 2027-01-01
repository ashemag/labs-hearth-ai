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

// Each edge is drawn twice, slightly off and overshooting the corners, the way a loose pencil sketch is.
const HEARTH: Stroke[] = [
    // Mantel
    { d: "M22 42 C92 36 220 44 300 39", at: 0, for: 0.8, width: 1.8 },
    { d: "M298 36 C300 44 299 52 300 61", at: 0.55, for: 0.3, width: 1.5 },
    { d: "M303 58 C220 63 106 54 19 59", at: 0.65, for: 0.8, width: 1.7 },
    { d: "M25 62 C23 54 25 46 23 37", at: 1.2, for: 0.3, width: 1.5 },
    { d: "M17 45 C110 41 226 45 306 42", at: 0.3, for: 0.9, width: 0.8, opacity: 0.5 },
    { d: "M28 56 C120 59 220 55 308 57", at: 0.95, for: 0.8, width: 0.8, opacity: 0.45 },
    // Left post
    { d: "M45 57 C41 104 48 160 44 218", at: 0.5, for: 0.8, width: 1.7 },
    { d: "M70 84 C73 126 68 172 71 217", at: 0.8, for: 0.7, width: 1.6 },
    { d: "M48 62 C47 116 44 166 47 222", at: 0.9, for: 0.8, width: 0.8, opacity: 0.5 },
    // Right post
    { d: "M277 58 C281 108 274 164 278 218", at: 0.7, for: 0.8, width: 1.7 },
    { d: "M251 85 C249 130 252 170 250 218", at: 1, for: 0.7, width: 1.6 },
    { d: "M274 61 C274 118 278 168 275 223", at: 1.1, for: 0.8, width: 0.8, opacity: 0.5 },
    // Opening
    { d: "M62 85 C122 79 200 88 259 83", at: 0.85, for: 0.7, width: 1.6 },
    { d: "M66 88 C130 86 190 82 255 87", at: 1.15, for: 0.7, width: 0.8, opacity: 0.5 },
    // Hearthstone
    { d: "M14 219 C100 214 218 223 309 217", at: 1, for: 0.9, width: 1.9 },
    { d: "M305 231 C210 234 108 229 21 232", at: 1.4, for: 0.9, width: 1.3, opacity: 0.8 },
    { d: "M20 222 C118 224 222 218 302 222", at: 1.5, for: 0.8, width: 0.8, opacity: 0.45 },
    // Logs
    { d: "M109 205 C136 198 172 205 207 197 C214 197 214 209 207 210 C176 214 138 211 112 216 C103 217 102 206 109 205", at: 1.3, for: 0.9, width: 1.5 },
    { d: "M118 192 C148 198 180 206 211 212", at: 1.6, for: 0.6, width: 1.2, opacity: 0.75 },
    { d: "M116 203 C112 191 119 187 127 191 C152 197 176 198 196 199", at: 1.7, for: 0.7, width: 1.4 },
    { d: "M124 210 C146 206 168 208 192 204", at: 1.9, for: 0.5, width: 0.8, opacity: 0.5 },
    // Shading in the corners of the opening
    { d: "M92 91 Q82.5 95.5 77 104", at: 1.90, for: 0.45, width: 0.9, opacity: 0.45 },
    { d: "M107 90 Q90 102.5 78 118", at: 2.06, for: 0.45, width: 0.9, opacity: 0.45 },
    { d: "M121 91 Q97 110 77 133", at: 2.22, for: 0.45, width: 0.9, opacity: 0.45 },
    { d: "M136 90 Q104.5 117 78 147", at: 2.38, for: 0.45, width: 0.9, opacity: 0.45 },
    { d: "M230 90 Q239.5 95.5 245 104", at: 2.54, for: 0.45, width: 0.9, opacity: 0.45 },
    { d: "M215 91 Q232 102 244 117", at: 2.70, for: 0.45, width: 0.9, opacity: 0.45 },
    { d: "M201 90 Q225 110 245 133", at: 2.86, for: 0.45, width: 0.9, opacity: 0.45 },
    { d: "M187 91 Q218 116.5 244 146", at: 3.02, for: 0.45, width: 0.9, opacity: 0.45 },
];

const FLAMES: Stroke[] = [
    { d: "M140 196 C118 176 130 158 143 143 C152 132 154 122 151 109 C170 121 176 138 173 151 C180 147 183 141 183 134 C198 155 199 180 179 197", at: 1.2, for: 4.6, width: 1.9 },
    { d: "M150 197 C138 183 145 171 154 162 C161 155 163 149 162 141 C174 153 180 176 168 197", at: 1.9, for: 4.6, width: 1.5 },
    { d: "M136 192 C119 172 134 152 146 138 C153 129 156 120 155 113", at: 2.6, for: 4.6, width: 0.9, opacity: 0.6 },
    { d: "M183 194 C196 178 194 160 187 145", at: 3.1, for: 4.6, width: 0.9, opacity: 0.6 },
    { d: "M157 196 C152 188 156 181 160 175 C166 182 167 190 163 196", at: 3.4, for: 4.6, width: 1.2, opacity: 0.8 },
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

/** A fireplace that pencils itself in, then keeps redrawing its flames for as long as it is on screen. */
export default function SketchedHearth({ label }: { label: string }) {
    return (
        <div role="status" aria-label={label} className={styles.sketch}>
            <svg viewBox="0 0 322 250" aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
                <g className={styles.graphite}>{renderStrokes(HEARTH, styles.stroke)}</g>
                <g className={styles.ember}>{renderStrokes(FLAMES, styles.flame)}</g>
            </svg>
        </div>
    );
}
