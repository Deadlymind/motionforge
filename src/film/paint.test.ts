import { describe, expect, it } from "vitest";
import type { Context } from "./backdrop";
import { filmOf, plainLook, shotOf, titleCard } from "./edit";
import { ratioOf } from "./layout";
import { paintFilm, type Still, type Supplies } from "./paint";
import { splitAt } from "./schedule";
import { backdropNames, type Film, formats, type Shot } from "./types";

type Step = [name: string, ...values: unknown[]];
/** A canvas that writes down what is drawn instead of drawing it. Every letter is half as wide as the type is large. */
function sketch(): { c: Context; steps: Step[] } {
  const steps: Step[] = [];
  const measureText = (text: string) => ({ width: [...text].length * 50, actualBoundingBoxAscent: 70, actualBoundingBoxDescent: 0 });
  const c = new Proxy({} as Record<string, unknown>, {
    get: (_, name) => (name === "measureText" ? measureText : (...values: unknown[]) => steps.push([String(name), ...values])),
    set: (_, name, value) => {
      steps.push([`${String(name)} =`, value]);
      return true;
    },
  });
  return { c: c as unknown as Context, steps };
}

const still = (width: number, height: number, clear = false): Still => ({ image: { width, height } as ImageBitmap, width, height, clear });
const supplies = (picture = still(1600, 1000)): Supplies => ({ faces: { text: "Text", display: "Display" }, words: {} as Supplies["words"], picture: () => picture });
function draw(film: Film, time: number, { width = 1280, height = width / ratioOf(film.format), picture }: { width?: number; height?: number; picture?: Still } = {}): Step[] {
  // The first time also measures the words.
  paintFilm(sketch().c, width, height, time, film, supplies(picture));
  const { c, steps } = sketch();
  paintFilm(c, width, height, time, film, supplies(picture));
  return steps;
}
const linesOf = (steps: readonly Step[]): unknown[] => steps.filter(([name]) => name === "fillText").map(([, text]) => text);
/** Steps that are not the same. Less than a tenth of a pixel cannot be seen. */
function apart(a: readonly Step[], b: readonly Step[]): string[] {
  if (a.length !== b.length) return [`${a.length} steps, not ${b.length}`];
  const same = (one: unknown, other: unknown): boolean => (typeof one === "number" ? Math.abs(one - Number(other)) <= Math.max(0.0015, Math.abs(one) * 0.0006) : String(one) === String(other));
  return a.flatMap((step, at) => (step.every((value, index) => same(value, b[at][index])) ? [] : [`${step.join(" ")} / ${b[at].join(" ")}`]));
}

const pictured = (more: Partial<Shot> = {}): Shot => ({ ...shotOf({ id: "a", name: "a.png", tall: false, long: false, free: false }, 1), text: "Two parts of one", ...more });

describe("a film", () => {
  it("looks the same after a split", () => {
    for (const backdrop of [...backdropNames, "#336699"] as const)
      for (const enter of ["Slide", "Wipe"] as const) {
        const film: Film = { ...filmOf([{ ...titleCard("First"), seconds: 2 }, pictured({ seconds: 2, enter, backdrop })], false), look: { backdrop, frame: "Browser", energy: 80, transition: "Slide", blend: 0.8, brand: "" } };
        const once = splitAt(film.shots, 2.9);
        const twice = once && splitAt(once.shots, 3.4);
        expect(twice?.shots).toHaveLength(4);
        for (const time of [1, 2.1, 2.3, 2.6, 2.85, 2.95, 3.35, 3.45, 3.9]) expect(apart(draw(film, time), draw({ ...film, shots: twice?.shots ?? [] }, time)), `${backdrop} ${enter} ${time}`).toEqual([]);
      }
  });

  it("breaks its lines in a preview of any size like in the finished video", () => {
    for (const format of formats) {
      const ratio = ratioOf(format);
      // The first two stand right at the edge of the next line in a tall film.
      for (const text of ["n oooooo ppp", "n oooooo pppppp", "Drop in your screenshots"]) {
        const film: Film = { ...filmOf([pictured({ text })], false), format };
        const wanted = linesOf(draw(film, 1, { width: Math.round(1080 * ratio), height: 1080 }));
        // A box on the screen has whole pixels, so one of its sides is off by a little.
        for (const height of [97, 212, 326, 611]) for (const width of [Math.floor(height * ratio), Math.ceil(height * ratio)]) expect(linesOf(draw(film, 1, { width, height })), `${format} ${text} ${width} x ${height}`).toEqual(wanted);
      }
    }
  });

  it("keeps the shape of a banner, and shows only the middle of what would be a hair", () => {
    const film = filmOf([pictured({ text: "", camera: { move: "Static" } })], false);
    const seen = (width: number, height: number) => {
      const found = draw(film, 1, { picture: still(width, height) }).find(([name]) => name === "drawImage");
      return (found?.slice(2) ?? []) as number[];
    };
    const [x, y, across, down, , , width, height] = seen(3000, 200);
    expect([x, y, across, down]).toEqual([0, 0, 3000, 200]);
    expect(width / height).toBeCloseTo(15, 5);
    const hair = seen(3000, 20);
    expect(hair.slice(0, 4).map(Math.round)).toEqual([500, 0, 2000, 20]);
    expect(hair[6] / hair[7]).toBeCloseTo(100, 5);
    const post = seen(100, 1500);
    expect(post[6] / post[7]).toBeCloseTo(1 / 15, 5);
  });

  it("puts a white page behind a picture with holes, but lets a logo stand free", () => {
    const logo = still(400, 400, true);
    const film = (frame?: Shot["frame"]): Film => filmOf([pictured({ text: "", ...(frame ? { frame } : {}) })], false);
    /** What is filled last before the picture is drawn. */
    const ground = (steps: Step[]) => steps.slice(0, steps.findIndex(([name]) => name === "drawImage")).filter(([name]) => name === "fillStyle =" || name === "fillRect" || name === "fill");
    expect(ground(draw(film(), 1, { picture: logo })).at(-2)).toEqual(["fillStyle =", "#ffffff"]);
    expect(ground(draw(film("Phone"), 1, { picture: logo })).at(-2)).toEqual(["fillStyle =", "#ffffff"]);
    // The last thing behind a free one is the backdrop.
    expect(ground(draw(film("Plain"), 1, { picture: logo }))).toEqual(ground(draw(film("Plain"), 1)));
    expect(ground(draw(film("Plain"), 1, { picture: logo })).some(([, value]) => value === "#ffffff")).toBe(false);
  });

  it("gives a logo no frame until someone wants one", () => {
    expect(shotOf({ id: "a", name: "logo.png", tall: false, long: false, free: true }, 0).frame).toBe("Plain");
    expect("frame" in shotOf({ id: "a", name: "screen.png", tall: false, long: false, free: false }, 0)).toBe(false);
    expect("frame" in plainLook(filmOf([pictured({ frame: "Plain" })], false)).shots[0]).toBe(false);
  });
});
