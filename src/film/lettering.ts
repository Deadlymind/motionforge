// The typefaces of the film, and how wide words run in them. Letters are always
// set at 100 units and scaled, so that a face with optical sizes keeps its
// shape and its line breaks from a thumbnail to a 4K frame.
import type { Context } from "./backdrop";
import type { Ruler } from "./text";
import type { TextStyle } from "./types";

export type Typefaces = { text: string; display: string };
export const setAt = 100;

const weights: Record<TextStyle, number> = { Clean: 680, Poster: 900, Label: 640 };
const tracking: Record<TextStyle, string> = { Clean: "-1.8px", Poster: "-0.6px", Label: "-0.6px" };
/** The running face has no Vietnamese letters. A word set in two faces looks broken, so such a text gets the system's own. */
const vietnamese = /[\u1ea0-\u1ef9\u01a0\u01a1\u01af\u01b0\u0102\u0103\u0110\u0111]/u;
const joined = /[\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Bengali}]/u;

export function fontOf(style: TextStyle, text: string, faces: Typefaces): string {
  const family = style === "Poster" ? faces.display : vietnamese.test(text) ? "system-ui, sans-serif" : faces.text;
  return `${weights[style]} ${setAt}px ${family}`;
}

export function setFont(c: Context, style: TextStyle, text: string, faces: Typefaces): void {
  c.font = fontOf(style, text, faces);
  // Letters that join hands must not be pulled apart.
  c.letterSpacing = joined.test(text) ? "0px" : tracking[style];
}

const measured = new Map<string, number>();
/** Call it when a typeface has arrived: everything measured before was measured in another one. */
export function forgetWidths(): void {
  measured.clear();
}

export function rulerFor(c: Context, style: TextStyle, whole: string, faces: Typefaces): Ruler {
  const font = fontOf(style, whole, faces);
  const measure = (kind: string, text: string, read: (metrics: TextMetrics) => number): number => {
    const key = `${kind}|${font}|${text}`;
    const known = measured.get(key);
    if (known !== undefined) return known;
    c.save();
    setFont(c, style, whole, faces);
    const value = read(c.measureText(text)) / setAt;
    c.restore();
    if (measured.size > 6000) measured.clear();
    measured.set(key, value);
    return value;
  };
  return {
    width: (text) => measure("width", text, (metrics) => metrics.width),
    cap: measure("up", "H", (metrics) => metrics.actualBoundingBoxAscent) || 0.7,
    ink: (letter) => ({ up: measure("up", letter, (metrics) => metrics.actualBoundingBoxAscent), down: measure("down", letter, (metrics) => metrics.actualBoundingBoxDescent) }),
  };
}
