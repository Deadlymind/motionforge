// Setting a headline: the largest size that fits its place, broken into lines
// of about the same length. Everything is measured once, in units of the font
// size, so a thumbnail breaks its lines exactly like the finished video.
import type { TextStyle } from "./types";

/** How wide a text runs, how tall its capitals are, and how far one letter reaches above and below its line, for one style. In units of the font size. */
export type Ruler = { width: (text: string) => number; cap: number; ink: (letter: string) => { up: number; down: number } };

export type Room = {
  width: number;
  height: number;
  /** The largest and the smallest size to try. */
  size: number;
  small: number;
  lines: number;
  /** Keep to one line as long as it does not have to shrink below this share of the largest size. */
  single?: number;
  /** The lines share their middle, not their beginning. */
  centred?: boolean;
};

export type Lines = {
  lines: string[];
  size: number;
  /** From one baseline to the next. */
  leading: number;
  /** Height of the capitals. */
  cap: number;
  width: number;
  /** From the top of the first capital to the last baseline. */
  height: number;
};

const joinedScripts = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}]/u;
const tallScripts = /[\p{Script=Arabic}\p{Script=Devanagari}\p{Script=Bengali}\p{Script=Thai}\p{Script=Tibetan}]/u;
const opening = /[([{「『（【《〈“‘«]$/u;
const following = /^[\p{Pe}\p{Pf}\p{Po}ー々]/u;

type Piece = { text: string; space: boolean };

/** Languages without spaces break between words all the same; punctuation stays with its word. */
function segments(run: string): string[] {
  if (!joinedScripts.test(run)) return [run];
  const parts = typeof Intl.Segmenter === "function" ? [...new Intl.Segmenter(undefined, { granularity: "word" }).segment(run)].map((part) => part.segment) : [...run];
  const list: string[] = [];
  for (const part of parts) {
    const last = list.at(-1);
    if (last !== undefined && (following.test(part) || opening.test(last))) list[list.length - 1] = last + part;
    else list.push(part);
  }
  return list;
}

function piecesOf(line: string): Piece[] {
  return line
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .flatMap((run) => segments(run).map((text, index) => ({ text, space: index === 0 })));
}

/** Letters as people see them, so an accent or an emoji is never cut apart. */
const letters = (text: string): string[] => (typeof Intl.Segmenter === "function" ? [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].map((part) => part.segment) : [...text]);

/** Fills lines up to a width. A word that is wider than a whole line is broken only when `force` is set. */
function fill(paragraphs: readonly Piece[][], width: number, ruler: Ruler, force: boolean): string[] {
  const lines: string[] = [];
  for (const pieces of paragraphs) {
    let line = "";
    for (const piece of pieces) {
      const longer = line && piece.space ? `${line} ${piece.text}` : line + piece.text;
      if (!line || ruler.width(longer) <= width) {
        line = longer;
      } else {
        lines.push(line);
        line = piece.text;
      }
      if (!force || ruler.width(line) <= width) continue;
      let part = "";
      for (const letter of letters(line)) {
        if (part && ruler.width(part + letter) > width) {
          lines.push(part);
          part = letter;
        } else part += letter;
      }
      line = part;
    }
    if (line) lines.push(line);
  }
  return lines;
}

const widest = (lines: readonly string[], ruler: Ruler): number => lines.reduce((most, line) => Math.max(most, ruler.width(line)), 0);

/** The same number of lines, but as even as they can be. */
function balance(paragraphs: readonly Piece[][], lines: string[], width: number, ruler: Ruler): string[] {
  if (lines.length < 2 || lines.length === paragraphs.length) return lines;
  let low = width / 2;
  let high = width;
  let best = lines;
  for (let step = 0; step < 9; step += 1) {
    const middle = (low + high) / 2;
    const next = fill(paragraphs, middle, ruler, false);
    if (next.length <= lines.length && widest(next, ruler) <= middle) {
      best = next;
      high = middle;
    } else low = middle;
  }
  return best;
}

/** Air between the letters of two lines that stand above each other, and beside each other. */
const air = { above: 0.05, beside: 0.02 };

/** From one baseline to the next, so that nothing that hangs from the upper line runs into something that stands on the lower one. */
function clearance(above: string, below: string, centred: boolean, ruler: Ruler): number {
  const places = (line: string) => {
    const start = centred ? -ruler.width(line) / 2 : 0;
    let before = "";
    return letters(line).map((letter) => {
      const from = start + ruler.width(before);
      before += letter;
      return { from, to: start + ruler.width(before) + air.beside, ...ruler.ink(letter) };
    });
  };
  const lower = places(below);
  return places(above).reduce((most, { from, to, down }) => lower.reduce((far, one) => (from < one.to && one.from < to ? Math.max(far, down + one.up) : far), most), 0) + air.above;
}

/** From one baseline to the next, in units of the font size. A poster is set as tightly as its letters allow. */
function leadingOf(style: TextStyle, lines: readonly string[], centred: boolean, ruler: Ruler): number {
  const text = lines.join(" ");
  if (tallScripts.test(text)) return 1.4;
  if (joinedScripts.test(text)) return style === "Poster" ? 1.1 : 1.25;
  if (style !== "Poster") return 1.12;
  return lines.reduce((most, line, index) => (index ? Math.max(most, clearance(lines[index - 1], line, centred, ruler)) : most), 0.92);
}

/** How far letters hang below the line, in units of the font size. */
export const depthOf = (text: string): number => (tallScripts.test(text) ? 0.36 : joinedScripts.test(text) ? 0.12 : 0.2);

export function fitText(text: string, style: TextStyle, room: Room, ruler: Ruler): Lines | null {
  const written = text
    .split("\n")
    .map(piecesOf)
    .filter((pieces) => pieces.length);
  if (!written.length) return null;
  // Most sizes break the lines at the same places.
  const known = new Map<string, number>();
  const leading = (lines: readonly string[]): number => {
    const key = lines.join("\n");
    const found = known.get(key) ?? leadingOf(style, lines, !!room.centred, ruler);
    known.set(key, found);
    return found;
  };
  const tall = (lines: readonly string[], size: number): number => (ruler.cap + (lines.length - 1) * leading(lines)) * size;
  // Whoever ends a line by hand gets it, as long as there is any room for so many. Otherwise they are words like all others.
  const paragraphs = tall(fill(written, Number.POSITIVE_INFINITY, ruler, false), room.small) > room.height ? [written.flat()] : written;
  const allowed = Math.max(room.lines, paragraphs.length);
  const set = (lines: string[], size: number): Lines => ({ lines, size, leading: leading(lines) * size, cap: ruler.cap * size, width: widest(lines, ruler) * size, height: tall(lines, size) });

  // A headline often reads best on one line, even a little smaller.
  if (room.single && paragraphs.length === 1) {
    const [line] = fill(paragraphs, Number.POSITIVE_INFINITY, ruler, false);
    const size = Math.min(room.size, room.width / ruler.width(line));
    if (size >= room.size * room.single) return set([line], size);
  }
  // The largest size wins, unless a little less of it saves a line.
  let best: { lines: string[]; size: number } | null = null;
  let most = 0;
  for (let size = room.size; size > room.small && size > most; size *= 0.96) {
    const width = room.width / size;
    const lines = fill(paragraphs, width, ruler, false);
    if (lines.length > allowed || tall(lines, size) > room.height || widest(lines, ruler) > width) continue;
    const worth = size * (1 - 0.07 * (lines.length - 1));
    if (worth <= most) continue;
    most = worth;
    best = { lines, size };
  }
  if (best) {
    const even = set(balance(paragraphs, best.lines, room.width / best.size, ruler), best.size);
    return even.height <= room.height ? even : set(best.lines, best.size);
  }
  return set(fill(paragraphs, room.width / room.small, ruler, true).slice(0, Math.max(allowed, room.lines + 2)), room.small);
}

/** The direction of the first letter decides, as it does in a text field. */
export function directionOf(text: string): "ltr" | "rtl" {
  const first = text.match(/\p{Letter}/u)?.[0] ?? "";
  return /[\p{Script=Arabic}\p{Script=Hebrew}\p{Script=Syriac}\p{Script=Thaana}]/u.test(first) ? "rtl" : "ltr";
}
