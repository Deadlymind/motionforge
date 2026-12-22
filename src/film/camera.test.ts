import { describe, expect, it } from "vitest";
import { aimAt, asAimed, centre, closest, ease, frameOf, intrusion, keepOn, lookAt, pointAt, rest } from "./camera";
import { type Content, layoutOf, placeIn, ratioOf } from "./layout";
import { splitPath } from "./page";
import type { Ruler } from "./text";
import { type Camera, formats, moves, textPlaces, textStyles } from "./types";

/** Every letter is half as wide as it is high. */
const ruler: Ruler = { width: (text) => text.length * 0.5, cap: 0.72, ink: () => ({ up: 0.72, down: 0.2 }) };
const content: Content = { text: "A headline", style: "Clean", place: "Above", picture: 1.6, frame: "Browser" };
const layout = layoutOf(16 / 9, content, ruler);

describe("aiming", () => {
  it("shows the whole picture at rest", () => {
    const frame = frameOf(layout, rest);
    expect(frame.x).toBeLessThanOrEqual(0.001);
    expect(frame.x + frame.width).toBeGreaterThanOrEqual(0.999);
  });
  it("puts the frame around the point that was clicked", () => {
    const aim = aimAt(layout, { x: 0.4, y: 0.55 }, 3);
    const frame = frameOf(layout, aim);
    expect(frame.x + frame.width / 2).toBeCloseTo(0.4, 3);
    expect(frame.y + frame.height / 2).toBeCloseTo(0.55, 3);
    // What stands in the middle of the stage is that point.
    const { stage } = layout;
    const seen = pointAt(layout, aim, { x: stage.x + stage.width / 2, y: stage.y + stage.height / 2 });
    expect(seen.x).toBeCloseTo(0.4, 3);
    expect(seen.y).toBeCloseTo(0.55, 3);
  });
  it("does not look past the edge of the picture", () => {
    const frame = frameOf(layout, aimAt(layout, { x: 1, y: 0 }, 4));
    // A little air is left at the edge, less than a tenth of the frame.
    expect(frame.x + frame.width).toBeLessThan(1 + frame.width / 10);
    expect(frame.y).toBeGreaterThan(-frame.height / 10);
    expect(keepOn(layout, { x: 0.5, y: 0.5, zoom: 100 }).zoom).toBe(closest);
  });
  it("finds the point under the cursor again", () => {
    const look = { x: 0.62, y: 0.3, zoom: 2.4 };
    const { x, y } = pointAt(layout, look, { x: 700, y: 400 });
    const again = pointAt(layout, { ...look, x, y }, { x: 700, y: 400 });
    expect(again.x - x).toBeCloseTo(x - look.x, 6);
  });
});

describe("camera moves", () => {
  const camera: Camera = { move: "Aimed", from: rest, to: { x: 0.8, y: 0.4, zoom: 2.5 } };
  it("go from the start frame to the end frame and rest there", () => {
    expect(lookAt(camera, 70, 0)).toMatchObject(rest);
    const end = lookAt(camera, 70, 1);
    expect(end.x).toBeCloseTo(0.8);
    expect(end.zoom).toBeCloseTo(2.5);
    expect(lookAt(camera, 70, 0.7)).toEqual(end);
    expect(ease(camera, 0.05)).toBe(0);
  });
  it("carry on where they were after a split", () => {
    for (const one of [camera, { move: "Drift" }, { move: "Pan right" }] as Camera[]) {
      const [first, second] = splitPath(one, 0.35);
      for (const share of [0, 0.5, 1]) {
        expect(lookAt(first, 60, share)).toEqual(lookAt(one, 60, 0.35 * share));
        const late = lookAt(second, 60, share);
        const whole = lookAt(one, 60, 0.35 + 0.65 * share);
        expect(late.x).toBeCloseTo(whole.x, 9);
        expect(late.zoom).toBeCloseTo(whole.zoom, 9);
      }
    }
  });
  it("pan to the side they are named after", () => {
    expect(lookAt({ move: "Pan right" }, 100, 1).x).toBeGreaterThan(lookAt({ move: "Pan right" }, 100, 0).x);
    expect(lookAt({ move: "Pan left" }, 100, 1).x).toBeLessThan(lookAt({ move: "Pan left" }, 100, 0).x);
  });
  it("become frames that can be dragged", () => {
    expect(asAimed({ move: "Push in" }, 100)).toMatchObject({ move: "Aimed", from: rest, to: { zoom: 1.16 } });
  });
});

describe("layout", () => {
  const inside = (box: { x: number; y: number; width: number; height: number }, width: number, height: number) => box.x >= -0.5 && box.y >= -0.5 && box.x + box.width <= width + 0.5 && box.y + box.height <= height + 0.5;
  const texts = ["Hi", "A headline of a usual length", "Donaudampfschifffahrtsgesellschaftskapitän", "word ".repeat(17).trim()];
  it("keeps words and picture inside every frame, and apart from each other", () => {
    for (const format of formats)
      for (const place of textPlaces)
        for (const style of textStyles)
          for (const picture of [1.6, 0.46, 3, null])
            for (const text of texts) {
              const { width, height, text: words, picture: box } = layoutOf(ratioOf(format), { ...content, text, style, place, picture }, ruler);
              const about = `${format} ${place} ${style} ${picture} ${text.slice(0, 12)}`;
              expect(words, about).not.toBeNull();
              if (!words) continue;
              expect(inside(words.box, width, height), `words ${about}`).toBe(true);
              if (picture === null) continue;
              expect(inside(box, width, height), `picture ${about}`).toBe(true);
              expect(box.width / box.height).toBeCloseTo(picture, 3);
              if (place === "Over") continue;
              const apart = words.box.x + words.box.width <= box.x + 1 || box.x + box.width <= words.box.x + 1 || words.box.y + words.box.height <= box.y + 1 || box.y + box.height <= words.box.y + 1;
              expect(apart, `apart ${about}`).toBe(true);
            }
  });
  it("keeps the headline free while the camera moves", () => {
    for (const format of formats)
      for (const place of ["Above", "Below", "Left", "Right"] as const)
        for (const frame of ["Browser", "Phone"] as const)
          for (const picture of [1.6, 0.46])
            for (const move of moves) {
              const one = layoutOf(ratioOf(format), { ...content, style: "Poster", text: "Happy people", place, frame, picture }, ruler);
              const words = one.text?.box;
              if (!words) throw new Error("no words");
              for (const progress of [0, 0.3, 0.6, 1]) {
                const look = lookAt({ move }, 100, progress, one);
                const spot = centre(one, look.zoom);
                const about = `${format} ${place} ${frame} ${picture} ${move} ${progress}`;
                const over = intrusion(one, spot, look);
                expect(Math.abs(over.x) + Math.abs(over.y), about).toBeLessThan(0.5);
                // The stage ends well before the letters do, also the ones that hang below the line.
                const { stage } = one;
                if (stage.y > 0) expect(stage.y, about).toBeGreaterThan(words.y + words.height + (one.text?.size ?? 0) * 0.2);
                else if (stage.y + stage.height < one.height) expect(stage.y + stage.height, about).toBeLessThan(words.y - 8);
                else if (stage.x > 0) expect(stage.x, about).toBeGreaterThan(words.x + words.width + 8);
                else expect(stage.x + stage.width, about).toBeLessThan(words.x - 8);
              }
            }
  });
  it("sets one figure much larger than a sentence", () => {
    const size = (text: string) => layoutOf(16 / 9, { ...content, style: "Poster", place: "Left", text }, ruler).text?.size ?? 0;
    expect(size("3")).toBeGreaterThan(size("Three things") * 2);
  });
  it("puts words above or below where there is no room beside", () => {
    expect(placeIn("Left", ratioOf("9:16"))).toBe("Above");
    expect(placeIn("Right", 1)).toBe("Below");
    expect(placeIn("Right", 16 / 9)).toBe("Right");
  });
});
