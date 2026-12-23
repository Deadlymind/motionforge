import { afterEach, describe, expect, it } from "vitest";
import { setDictionary } from "@/i18n";
import { clock, seconds, tempoOf, timecode, typed, untyped } from "./time";

afterEach(() => setDictionary("en", {}));

describe("time in words and digits", () => {
  it("writes moments and lengths", () => {
    expect(timecode(0)).toBe("0:00.0");
    expect(timecode(62.5)).toBe("1:02.5");
    // A frame that ends a hair before the full second is not shown as the tenth before it.
    expect(timecode(1.9999)).toBe("0:02.0");
    expect(clock(75)).toBe("1:15");
    expect(seconds(2.65)).toBe("2.65 s");
  });

  it("writes how fast music goes, also when that changes", () => {
    expect(tempoOf({ tempo: 119.8 })).toBe("120");
    expect(tempoOf({ tempo: 120, range: [90, 120] })).toBe("90–120");
  });

  it("follows the language", () => {
    setDictionary("de", {});
    expect(timecode(62.5)).toBe("1:02,5");
    expect(typed(2.65, 2)).toBe("2,65");
    expect(typed(1200, 0)).toBe("1200");
    setDictionary("ar", {});
    expect(typed(2.65, 2)).toBe("2.65");
  });
});

describe("a number that someone typed", () => {
  it("is read however it is written", () => {
    for (const text of ["2.5", "2,5", " 2.5 ", "٢٫٥", "۲٫۵"]) expect(untyped(text)).toBe(2.5);
    expect(untyped("30")).toBe(30);
  });

  it("is refused when it is none", () => {
    for (const text of ["", " ", "-", ".", "1.2.3"]) expect(untyped(text)).toBeNaN();
  });
});
