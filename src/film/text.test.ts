import { describe, expect, it } from "vitest";
import { directionOf, fitText, type Room, type Ruler } from "./text";

/** A typewriter: every letter is half as wide as the type is large. */
const ruler: Ruler = {
  width: (text) => [...text].length * 0.5,
  cap: 0.8,
  ink: (letter) => ({ up: letter === "Ü" ? 1 : /[bdfhklt\p{Lu}]/u.test(letter) ? 0.8 : letter.trim() ? 0.6 : 0, down: /[gjpqy]/.test(letter) ? 0.2 : 0 }),
};
const room: Room = { width: 1000, height: 420, size: 200, small: 20, lines: 3 };
const set = (text: string, change: Partial<Room> = {}, style: "Poster" | "Clean" = "Poster") => {
  const lines = fitText(text, style, { ...room, ...change }, ruler);
  if (!lines) throw new Error("nothing was set");
  return lines;
};

describe("setting a headline", () => {
  it("leaves a short one as large as it may be", () => {
    const { lines, size, width, height } = set("Hello");
    expect(lines).toEqual(["Hello"]);
    expect([size, width, height]).toEqual([200, 500, 160]);
  });

  it("breaks a longer one into even lines that fit", () => {
    const { lines, size, width, height } = set("One film cut in four shapes", { lines: 2 });
    expect(lines).toEqual(["One film cut", "in four shapes"]);
    expect(width).toBe(14 * 0.5 * size);
    expect(width).toBeLessThanOrEqual(room.width);
    expect(height).toBeLessThanOrEqual(room.height);
  });

  it("keeps to one line where one is asked for and it does not get much smaller", () => {
    expect(set("Drop them in here", { single: 0.5 }).lines).toHaveLength(1);
    expect(set("Drop them in here", { single: 0.9 }).lines.length).toBeGreaterThan(1);
  });

  it("breaks only a word that fits nowhere, and between letters as people see them", () => {
    expect(set("Umbrella").lines).toEqual(["Umbrella"]);
    const { lines, size } = set("a".repeat(90), { width: 300 });
    expect(size).toBe(20);
    expect(lines.join("")).toBe("a".repeat(90));
    const families = set("👨‍👩‍👧".repeat(12), { width: 40 }).lines;
    for (const line of families) expect(line.replaceAll("👨‍👩‍👧", "")).toBe("");
  });

  it("breaks Japanese between words and keeps punctuation with them", () => {
    const { lines } = set("雨の日にも、傘を忘れない。", { width: 700 });
    expect(lines.length).toBeGreaterThan(1);
    for (const line of lines) expect(["、", "。"]).not.toContain(line[0]);
  });

  it("has nothing to set without words", () => {
    expect(fitText("  ", "Clean", room, ruler)).toBeNull();
  });
});

describe("the room between two lines", () => {
  const leading = (text: string, style: "Poster" | "Clean" = "Poster", centred = false): number => {
    const { lines, leading, size } = set(text, { height: 10_000, lines: 2, centred }, style);
    expect(lines).toHaveLength(2);
    return Number((leading / size).toFixed(2));
  };

  it("is small on a poster, and larger where letters would touch", () => {
    expect(leading("aaaaa aaaa\nbbbbb bbbb")).toBe(0.92);
    // The p stands above the h.
    expect(leading("drop yours\nin here now")).toBe(1.05);
    expect(leading("vom Film\nÜberall mehr")).toBe(1.05);
    // Tails above low letters, or on the last line, have room enough.
    expect(leading("yes yes\nno room")).toBe(0.92);
    expect(leading("aaaaa aaaa\nany shape")).toBe(0.92);
  });

  it("depends on which letters stand above each other", () => {
    // From the left the p is above the n, from the middle it is above the h.
    expect(leading("up\nanchor")).toBe(0.92);
    expect(leading("up\nanchor", "Poster", true)).toBe(1.05);
  });

  it("depends on the script", () => {
    expect(leading("مظلة هنا\nمظلة هناك")).toBe(1.4);
    expect(leading("雨の日にも\n傘を忘れない")).toBe(1.1);
    expect(leading("aaaaa\nbbbbb", "Clean")).toBe(1.12);
  });
});

describe("the direction of a headline", () => {
  it("is that of its first letter", () => {
    expect(directionOf("Film")).toBe("ltr");
    expect(directionOf("3 مظلات")).toBe("rtl");
    expect(directionOf("“فيلم” Film")).toBe("rtl");
    expect(directionOf("2026")).toBe("ltr");
  });
});
