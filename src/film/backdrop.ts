// The backdrops: flat colour and one large shape that moves a little, so that
// a still screenshot sits in a living frame.
import { type Backdrop, type BackdropName, clamp } from "./types";

export type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;
type Form = "disc" | "bars" | "rings" | "beam" | "rain" | "twins";
export type Colours = { ground: string; shape: string; other: string; ink: string; form: Form };

const dark = "#1d1f23";
const light = "#f6f6f1";

const named: Record<BackdropName, Colours> = {
  Tangerine: { ground: "#ff8a1f", shape: "#ffa84a", other: "#f07000", ink: dark, form: "disc" },
  Straw: { ground: "#e6cf5e", shape: "#f1df88", other: "#d3b83e", ink: dark, form: "bars" },
  Teal: { ground: "#58aca8", shape: "#74bfba", other: "#419490", ink: "#10201f", form: "rings" },
  Rose: { ground: "#d97a8a", shape: "#e597a3", other: "#c5606f", ink: "#24161a", form: "beam" },
  Rain: { ground: "#2f4d86", shape: "#48689f", other: "#274274", ink: light, form: "rain" },
  Chalk: { ground: "#ecece5", shape: "#dcdcd3", other: "#ffffff", ink: dark, form: "disc" },
  Graphite: { ground: "#24272c", shape: "#30343b", other: "#1b1d21", ink: light, form: "beam" },
  // These five carry the names of the first version, so older projects keep their colours.
  Orchid: { ground: "#150d33", shape: "#663ccf", other: "#f7acb9", ink: "#ffffff", form: "twins" },
  Cobalt: { ground: "#071438", shape: "#1443bf", other: "#50e3ff", ink: "#ffffff", form: "twins" },
  Ember: { ground: "#2b0f1e", shape: "#b33035", other: "#ffb15a", ink: "#ffffff", form: "twins" },
  Moss: { ground: "#04232e", shape: "#136c58", other: "#a9f9ca", ink: "#ffffff", form: "twins" },
  Ink: { ground: "#0b0d11", shape: "#1b2230", other: "#586685", ink: "#ffffff", form: "twins" },
};

export function readHex(colour: string): [number, number, number] | null {
  const found = /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.exec(colour)?.[1];
  if (!found) return null;
  const full = found.length === 3 ? [...found].map((digit) => digit + digit).join("") : found;
  return [0, 2, 4].map((at) => Number.parseInt(full.slice(at, at + 2), 16)) as [number, number, number];
}

const channel = (value: number): number => {
  const share = value / 255;
  return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
};
export const luminance = ([red, green, blue]: readonly number[]): number => 0.2126 * channel(red) + 0.7152 * channel(green) + 0.0722 * channel(blue);
const hex = (parts: readonly number[]): string => `#${parts.map((part) => Math.round(clamp(part, 0, 255)).toString(16).padStart(2, "0")).join("")}`;

const own = new Map<string, Colours>();
/** A colour of one's own gets matching shapes, and whichever ink reads better on it. */
function mixed(colour: string): Colours {
  const known = own.get(colour);
  if (known) return known;
  const base = readHex(colour) ?? [29, 31, 35];
  const bright = luminance(base);
  const towards = (goal: number, amount: number): string => hex(base.map((part) => part + (goal - part) * amount));
  const made: Colours = {
    ground: hex(base),
    shape: towards(255, bright < 0.02 ? 0.09 : 0.2),
    other: towards(0, 0.16),
    ink: (bright + 0.05) / (luminance([29, 31, 35]) + 0.05) >= 1.05 / (bright + 0.05) ? dark : light,
    form: "disc",
  };
  if (own.size > 200) own.clear();
  own.set(colour, made);
  return made;
}

export const coloursOf = (backdrop: Backdrop): Colours => (backdrop.startsWith("#") ? mixed(backdrop) : named[backdrop as BackdropName]) ?? named.Graphite;

/** Fills the frame. `progress` runs from 0 to 1 over the shot, `elapsed` counts its seconds. */
export function paintBackdrop(c: Context, width: number, height: number, backdrop: Backdrop, progress: number, elapsed: number): void {
  const { ground, shape, other, form } = coloursOf(backdrop);
  c.fillStyle = ground;
  c.fillRect(0, 0, width, height);
  const size = Math.max(width, height);
  const disc = (x: number, y: number, radius: number, colour: string): void => {
    c.beginPath();
    c.arc(x, y, radius, 0, Math.PI * 2);
    c.fillStyle = colour;
    c.fill();
  };
  switch (form) {
    case "disc":
      disc(width * (0.86 - 0.05 * progress), height * (0.92 - 0.06 * progress), size * 0.42, shape);
      break;
    case "bars": {
      // Like the level of a sound, a little different in every shot length.
      const count = 9;
      const step = width / count;
      c.fillStyle = shape;
      for (let index = 0; index < count; index += 1) {
        const level = 0.34 + 0.24 * Math.sin(index * 1.9 + progress * 1.4) + 0.12 * Math.sin(index * 0.7 + 2 - progress);
        c.fillRect(index * step, height * (1 - level), step * 0.72, height * level);
      }
      break;
    }
    case "rings":
      for (let ring = 4; ring >= 1; ring -= 1) disc(width * 0.78, height * 0.5, size * (0.105 * ring + 0.012 * progress * ring), ring % 2 ? ground : shape);
      break;
    case "beam": {
      const shift = width * 0.07 * progress;
      c.fillStyle = shape;
      c.beginPath();
      c.moveTo(width * 0.52 + shift, 0);
      c.lineTo(width * 1.02 + shift, 0);
      c.lineTo(width * 0.62 + shift, height);
      c.lineTo(width * 0.12 + shift, height);
      c.fill();
      break;
    }
    case "rain": {
      c.strokeStyle = shape;
      c.lineWidth = 5;
      c.lineCap = "round";
      c.beginPath();
      const columns = Math.ceil(width / 74) + 2;
      for (let index = 0; index < columns * 3; index += 1) {
        const column = index % columns;
        const speed = 150 + ((index * 53) % 70);
        const start = (index * 197) % (height + 140);
        const y = ((start + elapsed * speed) % (height + 140)) - 90;
        const x = column * 74 + ((index * 31) % 50) - y * 0.22 + 40;
        c.moveTo(x, y);
        c.lineTo(x - 11, y + 50);
      }
      c.stroke();
      break;
    }
    case "twins":
      disc(width * (0.14 + 0.05 * progress), height * 1.02, size * 0.4, shape);
      disc(width * 0.93, height * (0.1 + 0.05 * progress), size * 0.13, other);
      break;
  }
}
