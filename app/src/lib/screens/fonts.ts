import { Marcellus, Oswald, Playfair_Display } from "next/font/google";

/** Headline fonts for Studio themes (Cormorant comes from the app's own fonts). */
const playfair = Playfair_Display({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-playfair", display: "swap" });
const oswald = Oswald({ subsets: ["latin"], weight: ["500", "600"], variable: "--font-oswald", display: "swap" });
const marcellus = Marcellus({ subsets: ["latin"], weight: ["400"], variable: "--font-marcellus", display: "swap" });

/** Class names that define the theme font variables on a screen's root. */
export const themeFontVars = `${playfair.variable} ${oswald.variable} ${marcellus.variable}`;
