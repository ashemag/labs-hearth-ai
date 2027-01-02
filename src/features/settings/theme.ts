import localFont from "next/font/local";

// Geist, shadcn's default typeface. next/font/google does not include it in this version of Next.
const geist = localFont({ src: "./fonts/Geist-Variable.woff2", weight: "100 900", display: "swap" });

/** shadcn's current defaults. Dialogs and popovers render outside the page, so they need this class too. */
export const settingsTheme = `${geist.className} settings-theme`;
