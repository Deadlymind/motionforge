// Where the headline and the picture stand in a shot. All sizes are in units of
// a frame whose short side is 720, whatever the size of the video or preview.
import { windowIn } from "./page";
import { depthOf, fitText, type Lines, type Room, type Ruler } from "./text";
import type { Format, Frame, TextPlace, TextStyle } from "./types";

export type Box = { x: number; y: number; width: number; height: number };
export type Layout = {
  width: number;
  height: number;
  text: (Lines & { box: Box; align: "start" | "center" }) | null;
  /** The picture at rest, without the bar or bezel around it, or the window through which a long one is seen. Empty on a title card. */
  picture: Box;
  /** Height of the whole picture. A long one goes on below its window. */
  page: number;
  /** Height of the browser bar, or thickness of the phone. */
  rim: number;
  /** The same at the sides and below. Only a phone has something there. */
  side: number;
  /** What the picture may fill when the camera comes closer. The headline keeps the rest. */
  stage: Box;
};

export const short = 720;
/** The frame of a film in layout units. Any ratio works, not only the four formats. */
export const frameSize = (ratio: number): { width: number; height: number } => (ratio >= 1 ? { width: short * ratio, height: short } : { width: short, height: short / ratio });
export function ratioOf(format: Format): number {
  const [x, y] = format.split(":").map(Number);
  return x / y;
}

/**
 * The shape of a frame of this many pixels. A preview has whole pixels, so it can only come close to the shape of its
 * film. The words must not break into other lines for that: the finished video has the exact shape.
 */
export function shapeOf(format: Format, width: number, height: number): number {
  const exact = ratioOf(format);
  return Math.abs(width - height * exact) <= 2 || Math.abs(height - width / exact) <= 2 ? exact : width / height;
}

/** Beside the picture there has to be room for a column of text. In a square or tall frame the text goes above or below it. */
export function placeIn(place: TextPlace, ratio: number): TextPlace {
  if (ratio >= 1.2) return place;
  return place === "Left" ? "Above" : place === "Right" ? "Below" : place;
}

type Sizes = Record<"line" | "column" | "plate" | "card", number>;
/** The largest font size of each style: on one line, in a column beside the picture, on a plate over it, and on a title card. */
const largest: Record<TextStyle, Sizes> = {
  Clean: { line: 56, column: 68, plate: 40, card: 92 },
  Poster: { line: 132, column: 172, plate: 92, card: 236 },
  Label: { line: 42, column: 48, plate: 38, card: 64 },
};
/** Air around the text inside its box, in units of the font size. */
export const plateAir = { x: 0.55, y: 0.42 };

export type Content = {
  text: string;
  style: TextStyle;
  place: TextPlace;
  /** Width by height of the picture, or null for a title card. */
  picture: number | null;
  /** See it through a window, if it is longer than that. */
  window?: boolean;
  frame: Frame;
};

/** One figure or one short word has the whole column to itself and may shout. */
function loudness(style: TextStyle, text: string): number {
  const letters = [...text.trim()].length;
  if (style !== "Poster" || !letters) return 1;
  return letters <= 2 ? 2.6 : letters <= 4 ? 1.5 : 1;
}

export function layoutOf(ratio: number, { text, style, place: wanted, picture, window = false, frame }: Content, ruler: Ruler): Layout {
  const { width, height } = frameSize(ratio);
  const pad = 44;
  const gap = 40;
  const place = placeIn(wanted, ratio);
  const tall = ratio < 1.2;
  const sizes = largest[style];
  const label = style === "Label";
  const poster = style === "Poster";
  const fit = (room: Omit<Room, "small">): Lines | null => fitText(text, style, { ...room, small: 20 }, ruler);
  const whole: Box = { x: 0, y: 0, width, height };
  const none: Box = { x: width / 2, y: height / 2, width: 0, height: 0 };

  if (picture === null) {
    const side = place === "Left" || place === "Right";
    const lines = fit({ width: (width - 2 * pad) * (side ? 0.8 : 1) - (label ? 60 : 0), height: height - 2.4 * pad, size: sizes.card * (tall ? 0.94 : 1) * loudness(style, text), lines: tall ? 7 : 5, centred: !side });
    if (!lines) return { width, height, text: null, picture: none, page: 0, rim: 0, side: 0, stage: whole };
    const x = place === "Left" ? pad * 1.3 : place === "Right" ? width - pad * 1.3 - lines.width : (width - lines.width) / 2;
    const y = place === "Above" ? pad * 1.6 : place === "Below" ? height - pad * 1.6 - lines.height : (height - lines.height) / 2;
    return { width, height, text: { ...lines, box: { x, y, width: lines.width, height: lines.height }, align: side ? "start" : "center" }, picture: none, page: 0, rim: 0, side: 0, stage: whole };
  }

  /** The largest picture for this room, with its rim, in the middle of it. */
  const hang = (room: Box, shape = window ? Math.max(picture, windowIn(room, frame)) : picture): Pick<Layout, "picture" | "page" | "rim" | "side"> => {
    const bar = frame === "Browser" ? 0.034 : 0;
    const bezel = frame === "Phone" ? 0.034 : 0;
    // The rim is a share of the longer side of the picture: a bar on top, or a bezel all around.
    const long = Math.max(1, 1 / shape);
    const across = 1 + 2 * bezel * long;
    const down = 1 / shape + (bar + 2 * bezel) * long;
    const scale = Math.max(1, Math.min(room.width / across, room.height / down));
    const rim = (bar + bezel) * long * scale;
    const inner = { width: scale, height: scale / shape };
    const outer = scale * down;
    return { picture: { x: room.x + (room.width - inner.width) / 2, y: room.y + (room.height - outer) / 2 + rim, ...inner }, page: scale / picture, rim, side: bezel * long * scale };
  };

  if (place === "Over" || !text.trim()) {
    const hung = hang({ x: pad, y: pad * 0.8, width: width - 2 * pad, height: height - 1.6 * pad });
    const lines = fit({ width: (width - 2 * pad) * (tall ? 1 : 0.7) - 60, height: height * 0.3, size: sizes.plate * (tall ? 1.12 : 1), lines: tall ? 4 : 2, single: poster ? undefined : 0.74 });
    if (!lines) return { width, height, text: null, ...hung, stage: whole };
    const air = lines.size * plateAir.y;
    return { width, height, text: { ...lines, box: { x: pad + lines.size * plateAir.x, y: height - pad - air - lines.height, width: lines.width, height: lines.height }, align: "start" }, ...hung, stage: whole };
  }

  const extra = label ? { x: plateAir.x * 2 * sizes.line, y: plateAir.y } : { x: 0, y: 0 };
  if (place === "Left" || place === "Right") {
    const column = width * (poster ? 0.33 : 0.31);
    const lines = fit({ width: column - extra.x, height: height - 2.4 * pad, size: sizes.column * loudness(style, text), lines: 7 });
    const left = place === "Left";
    const edge = pad * 1.1 + column + gap;
    const room: Box = { x: left ? edge : pad * 0.8, y: pad, width: width - edge - pad * 0.8, height: height - 2 * pad };
    const hung = hang(room);
    const stage: Box = { x: left ? edge - gap / 2 : 0, y: 0, width: width - edge + gap / 2, height };
    if (!lines) return { width, height, text: null, ...hung, stage };
    const x = (left ? pad * 1.1 : width - pad * 1.1 - column) + extra.x / 2;
    return { width, height, text: { ...lines, box: { x, y: (height - lines.height) / 2, width: column - extra.x, height: lines.height }, align: "start" }, ...hung, stage };
  }

  const lines = fit({ width: width - 2 * pad - extra.x, height: height * (tall ? 0.34 : 0.3), size: sizes.line * (tall ? (poster ? 1.35 : 1.15) : 1), lines: tall ? 4 : 2, single: poster ? (tall ? undefined : 0.58) : 0.74, centred: true });
  const plate = (lines?.size ?? 0) * extra.y;
  const words = lines ? lines.height + 2 * plate : 0;
  const above = place === "Above";
  // Letters such as p and y hang below the line. A plate has room for them already.
  const depth = above && !label && lines ? lines.size * depthOf(text) : 0;
  const apart = depth + gap;
  const tried = hang({ x: pad, y: 0, width: width - 2 * pad, height: height - 1.9 * pad - words - apart });
  // Words and picture stand together in the middle of the frame.
  const block = words + apart + tried.picture.height + tried.rim + tried.side;
  const top = Math.max(pad, (height - block) * 0.47);
  const hung = hang({ x: pad, y: above ? top + words + apart : top, width: width - 2 * pad, height: block - words - apart }, tried.picture.width / tried.picture.height);
  const line = above ? top + words + depth + gap * 0.4 : top + block - words - gap * 0.5;
  const stage: Box = above ? { x: 0, y: line, width, height: height - line } : { x: 0, y: 0, width, height: line };
  if (!lines) return { width, height, text: null, ...hung, stage };
  const y = (above ? top : top + block - words) + plate;
  return { width, height, text: { ...lines, box: { x: (width - lines.width) / 2, y, width: lines.width, height: lines.height }, align: "center" }, ...hung, stage };
}
