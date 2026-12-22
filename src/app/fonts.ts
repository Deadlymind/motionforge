import { Big_Shoulders, Instrument_Sans, Roboto_Condensed } from "next/font/google";

// The display face has an axis for optical size: tight and dark on a poster, open in a small label.
const display = Big_Shoulders({ subsets: ["latin"], axes: ["opsz"], display: "swap", variable: "--font-display", adjustFontFallback: false });
const text = Instrument_Sans({ subsets: ["latin"], axes: ["wdth"], display: "swap", variable: "--font-text", adjustFontFallback: false });
// Big Shoulders has no Cyrillic letters. This one is loaded only when a page needs them.
const narrow = Roboto_Condensed({ subsets: ["cyrillic"], display: "swap", variable: "--font-narrow", preload: false, adjustFontFallback: false });

export const fonts = `${display.variable} ${text.variable} ${narrow.variable}`;
