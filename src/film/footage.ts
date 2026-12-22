// The sample screens: four pages of Mostly Dry, an umbrella library that does
// not exist. They are drawn with code, so they stay sharp however close the
// camera comes, and their words follow the language of the page.
import type { Context } from "./backdrop";
import { rulerFor, setAt, setFont, type Typefaces } from "./lettering";
import { directionOf, fitText, type Room } from "./text";
import type { TextStyle } from "./types";

export const footageSize = { width: 1440, height: 900 };
const barHeight = 88;
/** One more picture: all four screens as one long page. */
export const longSample = 4;
export const footageSizeOf = (index: number): { width: number; height: number } => (index === longSample ? { width: footageSize.width, height: barHeight + 4 * (footageSize.height - barHeight) } : footageSize);

export type Words = {
  rtl: boolean;
  tabs: readonly string[];
  out: string;
  days: readonly string[];
  went: string;
  came: string;
  backToday: string;
  three: string;
  notOurs: string;
  longest: string;
  cinema: string;
  stands: readonly { name: string; count: number; shown: string }[];
  number: string;
  seen: string;
  places: readonly string[];
  loan: string;
  rain: string;
  advice: string;
  hours: readonly string[];
};

const navy = "#14213d";
const yellow = "#ffcf33";
const blue = "#2f62d9";
const paper = "#f4f7fa";
const quiet = "#51607a";

type Pen = { c: Context; words: Words; faces: Typefaces };
type Writing = { size: number; colour?: string; align?: "start" | "center" | "end"; style?: TextStyle; room?: number };

/** Everything is placed from the start of the line, so the whole page turns around for Arabic and Urdu. */
const from = ({ words }: Pen, x: number, width = 0): number => (words.rtl ? footageSize.width - x - width : x);

function box(pen: Pen, x: number, y: number, width: number, height: number, colour: string, radius = 0): void {
  const { c } = pen;
  c.fillStyle = colour;
  if (!radius) {
    c.fillRect(from(pen, x, width), y, width, height);
    return;
  }
  c.beginPath();
  c.roundRect(from(pen, x, width), y, width, height, radius);
  c.fill();
}

/** One line of text. When it is too wide for its room it gets smaller, not narrower. */
function line(pen: Pen, text: string, x: number, y: number, { size, colour = navy, align = "start", style = "Label", room = Number.POSITIVE_INFINITY }: Writing): number {
  const { c, faces, words } = pen;
  const wide = rulerFor(c, style, text, faces).width(text);
  const fitted = Math.min(size, room / Math.max(wide, 0.01));
  c.save();
  setFont(c, style, text, faces);
  c.fillStyle = colour;
  c.direction = directionOf(text);
  c.textAlign = align === "center" ? "center" : (align === "start") === words.rtl ? "right" : "left";
  c.translate(from(pen, x), y);
  c.scale(fitted / setAt, fitted / setAt);
  c.fillText(text, 0, 0);
  c.restore();
  return wide * fitted;
}

/** A text over several lines. Returns the height it took. */
function lines(pen: Pen, text: string, x: number, top: number, room: Room, { colour = navy, style = "Poster" }: { colour?: string; style?: TextStyle } = {}): number {
  const set = fitText(text, style, room, rulerFor(pen.c, style, text, pen.faces));
  if (!set) return 0;
  set.lines.forEach((part, index) => {
    line(pen, part, x, top + set.cap + index * set.leading, { size: set.size, colour, style });
  });
  return set.height;
}

export function umbrella(c: Context, x: number, y: number, radius: number, [main, second, stick]: readonly [string, string, string]): void {
  const panels = 4;
  const wide = (2 * radius) / panels;
  c.save();
  c.lineCap = "round";
  c.strokeStyle = stick;
  c.lineWidth = radius * 0.075;
  c.beginPath();
  c.moveTo(x, y - radius * 1.08);
  c.lineTo(x, y + radius * 0.74);
  c.arc(x - radius * 0.15, y + radius * 0.74, radius * 0.15, 0, Math.PI);
  c.stroke();
  c.beginPath();
  c.arc(x, y, radius, Math.PI, 0);
  for (let panel = 0; panel < panels; panel += 1) c.arc(x + radius - wide * (panel + 0.5), y, wide / 2, 0, Math.PI, true);
  c.closePath();
  c.clip();
  c.fillStyle = main;
  c.fillRect(x - radius, y - radius, 2 * radius, 2 * radius);
  c.fillStyle = second;
  for (const start of [-1, 1]) {
    // From the tip of the umbrella down to the two ends of the panel.
    const a = x + (start === -1 ? -radius / 2 : radius / 2);
    const b = x + (start === -1 ? 0 : radius);
    c.beginPath();
    c.moveTo(x, y - radius);
    c.quadraticCurveTo(a, y - radius * 0.72, a, y);
    c.lineTo(b, y);
    if (b === x) c.lineTo(x, y - radius);
    else c.quadraticCurveTo(b, y - radius * 0.95, x, y - radius);
    c.fill();
  }
  c.restore();
}

function bar(pen: Pen, active: number, onDark = false): void {
  const { c, words } = pen;
  box(pen, 0, 0, 1440, 88, onDark ? navy : "#ffffff");
  box(pen, 0, 87, 1440, 1, onDark ? "#33415f" : "#d5dee7");
  umbrella(c, from(pen, 78), 50, 27, [onDark ? yellow : blue, onDark ? "#ffffff" : yellow, onDark ? "#ffffff" : navy]);
  line(pen, "Mostly Dry", 122, 60, { size: 44, style: "Poster", colour: onDark ? "#ffffff" : navy });
  let x = 1384;
  for (let index = words.tabs.length - 1; index >= 0; index -= 1) {
    const colour = index === active ? (onDark ? "#ffffff" : navy) : onDark ? "#a9b8d3" : quiet;
    const wide = line(pen, words.tabs[index], x, 54, { size: 25, align: "end", colour, room: 200 });
    if (index === active) box(pen, x - wide, 80, wide, 8, yellow);
    x -= wide + 46;
  }
}

const week = [
  [18, 15],
  [24, 21],
  [41, 26],
  [37, 34],
  [52, 31],
  [29, 24],
  [13, 3],
];

function overview(pen: Pen): void {
  const { words, c } = pen;
  bar(pen, 0);
  lines(pen, words.out, 56, 148, { width: 820, height: 250, size: 164, small: 40, lines: 2 });
  const base = 806;
  week.forEach(([went, came], index) => {
    const x = 56 + index * 119;
    box(pen, x, base - went * 6.2, 46, went * 6.2, blue);
    box(pen, x + 50, base - came * 6.2, 46, came * 6.2, yellow);
    line(pen, words.days[index], x + 48, 846, { size: 24, align: "center", colour: quiet, room: 100 });
  });
  box(pen, 56, base, 810, 3, navy);
  const first = line(pen, words.went, 92, 452, { size: 24, room: 200 });
  box(pen, 56, 434, 22, 22, blue);
  box(pen, 92 + first + 36, 434, 22, 22, yellow);
  line(pen, words.came, 92 + first + 72, 452, { size: 24, room: 200 });

  box(pen, 944, 148, 440, 420, yellow);
  line(pen, words.backToday, 980, 214, { size: 38, room: 370 });
  // As tall as the space between the two lines, in whatever typeface.
  line(pen, words.three, 976, 478, { size: 222 / rulerFor(c, "Poster", words.three, pen.faces).cap, style: "Poster" });
  line(pen, words.notOurs, 980, 536, { size: 21, room: 370 });
  box(pen, 944, 592, 440, 257, "#ffffff");
  umbrella(c, from(pen, 1018), 704, 46, [blue, yellow, navy]);
  lines(pen, words.longest, 1092, 636, { width: 262, height: 176, size: 33, small: 20, lines: 5 }, { style: "Label" });
}

function stands(pen: Pen): void {
  const { c, words } = pen;
  const path = (points: readonly (readonly [number, number])[]): void => {
    c.beginPath();
    points.forEach(([x, y], index) => {
      if (index) c.lineTo(from(pen, x), y);
      else c.moveTo(from(pen, x), y);
    });
  };
  box(pen, 0, 88, 1440, 812, "#dce7ee");
  c.fillStyle = "#c3dcc6";
  path([
    [560, 88],
    [860, 88],
    [806, 330],
    [560, 300],
  ]);
  c.fill();
  c.lineCap = "butt";
  c.lineJoin = "round";
  c.strokeStyle = "#a3cbed";
  c.lineWidth = 92;
  path([
    [1500, 210],
    [1240, 330],
    [1130, 560],
    [820, 690],
    [700, 960],
  ]);
  c.stroke();
  c.strokeStyle = "#ffffff";
  const streets: [number, [number, number][]][] = [
    [26, [[480, 380], [900, 420], [1500, 640]]],
    [26, [[930, 60], [860, 460], [990, 960]]],
    [16, [[480, 600], [760, 560], [1200, 960]]],
    [16, [[1130, 60], [1180, 420], [1330, 960]]],
    [12, [[480, 220], [900, 260], [1500, 150]]],
    [12, [[600, 60], [640, 960]]],
  ];
  for (const [wide, points] of streets) {
    c.lineWidth = wide;
    path(points);
    c.stroke();
  }
  const spots = [
    [742, 236],
    [596, 726],
    [1322, 372],
    [1064, 512],
    [1214, 786],
  ];
  words.stands.forEach(({ count, shown }, index) => {
    const [x, y] = spots[index];
    const big = count > 20;
    const radius = big ? 112 : 30 + 5 * Math.sqrt(count);
    c.beginPath();
    c.arc(from(pen, x), y, radius, 0, Math.PI * 2);
    c.fillStyle = big ? yellow : navy;
    c.fill();
    c.lineWidth = big ? 10 : 6;
    c.strokeStyle = "#ffffff";
    c.stroke();
    line(pen, shown, x, y + (big ? 58 : 14), { size: big ? 160 : 40, align: "center", style: "Poster", colour: big ? navy : "#ffffff" });
  });
  box(pen, 0, 88, 480, 812, "#ffffff");
  const tall = lines(pen, words.cinema, 56, 148, { width: 380, height: 300, size: 112, small: 34, lines: 4 });
  const top = 148 + Math.max(tall, 220) + 70;
  words.stands.forEach(({ name, count, shown }, index) => {
    const y = top + index * 70;
    line(pen, name, 56, y, { size: 30, room: 280 });
    line(pen, shown, 436, y, { size: 38, align: "end", style: "Poster" });
    box(pen, 56, y + 16, 380, 10, "#e4ebf1");
    if (count) box(pen, 56, y + 16, (380 * count) / 34, 10, count > 20 ? yellow : blue);
  });
  bar(pen, 1);
}

function profile(pen: Pen): void {
  const { c, words } = pen;
  box(pen, 800, 88, 640, 812, blue);
  c.save();
  c.translate(from(pen, 1120), 470);
  c.rotate(words.rtl ? -0.2 : 0.2);
  umbrella(c, 0, 0, 262, [yellow, "#ffffff", navy]);
  c.restore();
  const tall = lines(pen, words.number, 56, 156, { width: 690, height: 260, size: 200, small: 50, lines: 2 });
  let y = 156 + tall + 44;
  const wide = Math.min(660, rulerFor(c, "Label", words.loan, pen.faces).width(words.loan) * 36 + 44);
  box(pen, 56, y, wide, 66, yellow);
  line(pen, words.loan, 78, y + 46, { size: 36, room: 616 });
  y += 150;
  line(pen, words.seen, 56, y, { size: 28, colour: quiet, room: 640 });
  const rows = Math.min(96, (820 - y) / 3);
  box(pen, 66, y + 48, 6, rows * 2 + 6, "#c7d3df");
  words.places.forEach((place, index) => {
    const middle = y + 50 + index * rows;
    c.beginPath();
    c.arc(from(pen, 69), middle, 15, 0, Math.PI * 2);
    c.fillStyle = index === words.places.length - 1 ? yellow : blue;
    c.fill();
    line(pen, place, 108, middle + 14, { size: 42, room: 640 });
  });
  bar(pen, 2);
}

const shower = [0, 1, 2, 2, 5, 14, 30, 34, 26, 15, 7, 3];

function forecast(pen: Pen): void {
  const { words } = pen;
  box(pen, 0, 0, 1440, 900, navy);
  lines(pen, words.rain, 56, 156, { width: 1320, height: 210, size: 250, small: 60, lines: 1 }, { colour: "#ffffff" });
  lines(pen, words.advice, 58, 396, { width: 760, height: 130, size: 38, small: 20, lines: 3 }, { colour: "#c9d8f0", style: "Label" });
  const base = 806;
  const step = 1328 / shower.length;
  shower.forEach((amount, index) => {
    const x = 56 + index * step;
    const tall = 8 + amount * 9.6;
    const peak = amount > 25;
    box(pen, x, base - tall, step - 14, tall, peak ? yellow : blue);
    line(pen, words.hours[index], x + (step - 14) / 2, 850, { size: 24, align: "center", colour: peak ? "#ffffff" : "#a9b8d3" });
  });
  bar(pen, 3, true);
}

const screens = [overview, stands, profile, forecast];

/** Draws one screen into 1440 by 900 units, or as much of the long page as can be seen between two heights. */
export function paintFootage(c: Context, index: number, words: Words, faces: Typefaces, [top, bottom]: readonly [number, number] = [0, Number.POSITIVE_INFINITY]): void {
  const pen: Pen = { c, words, faces };
  const { width, height } = footageSize;
  if (index === longSample) {
    screens.forEach((_, at) => {
      const start = at * (height - barHeight);
      if (start > bottom || start + height < top) return;
      c.save();
      c.translate(0, start);
      // Only the first one keeps its bar.
      c.beginPath();
      c.rect(0, at ? barHeight : 0, width, height);
      c.clip();
      paintFootage(c, at, words, faces);
      c.restore();
    });
    return;
  }
  c.fillStyle = paper;
  c.fillRect(0, 0, width, height);
  screens[index % screens.length](pen);
}
