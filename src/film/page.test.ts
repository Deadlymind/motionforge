import { describe, expect, it } from "vitest";
import { lookAt, rest } from "./camera";
import { changeCamera, changeShot, filmOf, shotOf } from "./edit";
import { layoutOf, ratioOf } from "./layout";
import { kindOf, pageAt, pageEnds, splitPath, wholePage } from "./page";
import { type Camera, formats, frames, textPlaces } from "./types";

const still: Camera = { move: "Static" };
const aimed: Camera = { move: "Aimed", from: rest, to: { x: 0.7, y: 0.4, zoom: 2.5 } };
const steps = Array.from({ length: 101 }, (_, index) => index / 100);

describe("what a picture shows", () => {
  it("tells a page from a screen, and a phone from a computer", () => {
    const kind = (width: number, height: number) => kindOf({ width, height });
    for (const [width, height] of [[1440, 900], [1920, 1080], [1000, 1000]]) expect(kind(width, height)).toEqual({ tall: false, long: false });
    for (const [width, height] of [[1290, 2796], [1080, 2400], [1080, 2640], [750, 1334]]) expect(kind(width, height)).toEqual({ tall: true, long: false });
    for (const [width, height] of [[1280, 6400], [1440, 8000], [2880, 20_000]]) expect(kind(width, height)).toEqual({ tall: false, long: true });
    for (const [width, height] of [[1179, 6400], [1290, 8000], [1320, 4000], [1080, 9000]]) expect(kind(width, height)).toEqual({ tall: true, long: true });
  });
  it("gives a page a shot that scrolls, and a screen one that does not", () => {
    expect(shotOf({ id: "a", name: "page.png", tall: false, long: true, free: false }, 0)).toMatchObject({ page: wholePage, camera: still });
    expect("page" in shotOf({ id: "a", name: "screen.png", tall: false, long: false, free: false }, 0)).toBe(false);
  });
  it("lets a logo stand free, and leaves the frame of a screenshot to the film", () => {
    expect(shotOf({ id: "a", name: "logo.png", tall: false, long: false, free: true }, 0).frame).toBe("Plain");
    expect("frame" in shotOf({ id: "a", name: "screen.png", tall: false, long: false, free: false }, 0)).toBe(false);
  });
});

describe("the way of a page", () => {
  it("goes from one end to the other without jumps, and rests at both", () => {
    for (const camera of [still, aimed]) {
      const way = steps.map((step) => pageAt({ from: 0.1, to: 0.9 }, camera, step));
      expect(way[0]).toBeCloseTo(0.1, 9);
      expect(way[2]).toBeCloseTo(0.1, 9);
      expect(way[92]).toBeCloseTo(0.9, 9);
      expect(way[100]).toBeCloseTo(0.9, 9);
      way.slice(1).forEach((at, index) => {
        expect(at).toBeGreaterThanOrEqual(way[index]);
        expect(at - way[index]).toBeLessThan(0.04);
      });
    }
  });
  it("goes up as well as down", () => {
    expect(pageAt({ from: 1, to: 0 }, still, 0.2)).toBeGreaterThan(pageAt({ from: 1, to: 0 }, still, 0.6));
  });
  it("is over before the pointer clicks", () => {
    expect(pageAt(wholePage, aimed, 0.5)).toBe(1);
    expect(lookAt(aimed, 70, 0.5).zoom).toBeLessThan(2.5);
  });
  it("stays the same when the shot is split", () => {
    const [first, second] = splitPath(wholePage, 0.3);
    const [, last] = splitPath(second, 0.5);
    for (const step of steps) {
      expect(pageAt(first, still, step)).toBeCloseTo(pageAt(wholePage, still, 0.3 * step), 9);
      expect(pageAt(second, still, step)).toBeCloseTo(pageAt(wholePage, still, 0.3 + 0.7 * step), 9);
      expect(pageAt(last, still, step)).toBeCloseTo(pageAt(wholePage, still, 0.65 + 0.35 * step), 9);
    }
    expect(pageEnds(second, still).to).toBe(1);
    expect(pageEnds(second, still).from).toBeCloseTo(pageAt(wholePage, still, 0.3), 2);
  });
  it("begins and ends where it did when the camera changes, or stops where someone points", () => {
    const [, half] = splitPath(wholePage, 0.5);
    const film = filmOf([{ ...shotOf({ id: "a", name: "page.png", tall: false, long: true, free: false }, 0), page: half }], false);
    const pushed = changeCamera(film, 0, { move: "Push in" }).shots[0];
    expect(pushed.page).toEqual({ from: 0.5, to: 1 });
    expect(changeCamera(film, 0, aimed, 0.62).shots[0]).toMatchObject({ camera: aimed, page: { from: 0.5, to: 0.62 } });
    const whole = changeShot(film, 0, { page: undefined });
    expect(changeCamera(whole, 0, aimed, 0.62).shots[0].page).toBeUndefined();
  });
});

describe("the window of a page", () => {
  const ruler = { width: (text: string) => text.length * 0.5, cap: 0.72, ink: () => ({ up: 0.72, down: 0.2 }) };
  const see = (format: (typeof formats)[number], frame: (typeof frames)[number], place: (typeof textPlaces)[number], picture: number, text = "A headline") => layoutOf(ratioOf(format), { text, style: "Poster", place, picture, window: true, frame }, ruler);
  it("lets the page be read, and stays inside the film", () => {
    for (const format of formats)
      for (const frame of frames)
        for (const place of textPlaces)
          for (const text of ["", "A headline"]) {
            const { width, height, picture, page, text: words } = see(format, frame, place, 0.18, text);
            const about = `${format} ${frame} ${place} ${text}`;
            // The page keeps its shape. It is as wide as its window, and goes on below.
            expect(page * 0.18, about).toBeCloseTo(picture.width, 6);
            expect(page, about).toBeGreaterThan(picture.height * 2);
            expect(picture.x >= 0 && picture.y >= 0 && picture.x + picture.width <= width && picture.y + picture.height <= height, about).toBe(true);
            // Whole, it would be a stripe.
            const whole = layoutOf(ratioOf(format), { text, style: "Poster", place, picture: 0.18, frame }, ruler);
            expect(picture.width, about).toBeGreaterThan(whole.picture.width * 1.8);
            if (!words || place === "Over") continue;
            const { box } = words;
            expect(box.x + box.width <= picture.x || picture.x + picture.width <= box.x || box.y + box.height <= picture.y || picture.y + picture.height <= box.y, about).toBe(true);
          }
  });
  it("is the picture itself when that is no longer than the window", () => {
    for (const picture of [1.6, 2.4]) {
      const seen = see("16:9", "Browser", "Above", picture);
      expect(seen.page).toBeCloseTo(seen.picture.height, 6);
      expect(seen.picture.width / seen.picture.height).toBeCloseTo(picture, 6);
    }
    const phone = see("9:16", "Phone", "Over", 1290 / 2796);
    expect(phone.page).toBeCloseTo(phone.picture.height, 0);
  });
});
