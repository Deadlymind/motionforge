import { expect, it } from "vitest";
import { type Content, layoutOf, ratioOf, shapeOf } from "./layout";
import type { Ruler } from "./text";
import { formats } from "./types";

/** A typewriter: every letter is half as wide as the type is large. */
const ruler: Ruler = { width: (text) => [...text].length * 0.5, cap: 0.7, ink: () => ({ up: 0.7, down: 0 }) };
const content: Content = { text: "", style: "Poster", place: "Above", picture: 1.6, frame: "Browser" };

it("a preview has the shape of its film, however its pixels are rounded", () => {
  for (const format of formats)
    for (let height = 40; height < 1200; height += 7) {
      const width = height * ratioOf(format);
      for (const across of [Math.floor(width), Math.ceil(width)]) for (const down of [height, height + 1]) expect(shapeOf(format, across, down)).toBe(ratioOf(format));
    }
  // On the home page a film changes its shape before one's eyes.
  expect(shapeOf("16:9", 500, 400)).toBe(1.25);
});

it("lines that someone ends by hand do not cost a headline its size", () => {
  const set = (text: string, place: Content["place"], format: (typeof formats)[number]) => layoutOf(ratioOf(format), { ...content, text, place }, ruler).text;
  for (const place of ["Above", "Below", "Over", "Left"] as const)
    for (const format of formats) {
      const three = set("Faster.\nCalmer.\nYours.", place, format);
      expect(three?.lines).toEqual(["Faster.", "Calmer.", "Yours."]);
      expect(three?.size).toBeGreaterThan(50);
      expect(set("One\nTwo\nThree\nFour\nFive\nSix\nSeven", place, format)?.lines).toHaveLength(7);
    }
  // Nobody can read thirty lines. They become a text like any other, and no word is lost.
  const letters = Array.from({ length: 30 }, (_, index) => String.fromCharCode(97 + (index % 26)));
  const many = set(letters.join("\n"), "Above", "16:9");
  expect(many?.lines.length).toBeLessThan(5);
  expect(many?.lines.join(" ").split(" ")).toEqual(letters);
});
