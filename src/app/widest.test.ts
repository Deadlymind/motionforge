import { describe, expect, it } from "vitest";
import { widest } from "./widest";

describe("widest", () => {
  it("is never less than the real width of the longest word, and not much more", () => {
    // Measured in the two typefaces of the large headings.
    const real: [text: string, width: number][] = [
      ["Datenschutz", 4.93],
      ["Veelgestelde vragen", 5.04],
      ["Fonctionnement", 6.46],
      ["Confidentialité", 5.83],
      ["Prywatność", 4.74],
      ["Конфиденциальность", 9.15],
      ["Поширені запитання", 4.33],
    ];
    for (const [text, width] of real) {
      expect(widest(text), text).toBeGreaterThanOrEqual(width);
      expect(widest(text), text).toBeLessThan(width * 1.22);
    }
  });

  it("knows that some scripts end a line between any two letters", () => {
    expect(widest("スクリーンショットから映像を作る")).toBeCloseTo(1.1);
    expect(widest("スクリーンショットを動画に MotionForge")).toBeCloseTo(widest("MotionForge"));
  });

  it("does not count marks that stand above or below a letter", () => {
    expect(widest("हिंदी")).toBeCloseTo(widest("हद"));
    expect(widest("")).toBeCloseTo(1.1);
  });
});
