import { describe, expect, it } from "vitest";
import { countedLength } from "./length";

/** One frame of an MP3 with 44100 samples a second. The bits a second are given by their place in the table. */
const mp3 = (bits: number, size: number): number[] => [0xff, 0xfb, bits << 4, 0, ...Array.from({ length: size - 4 }, (_, index) => index % 200)];
/** One frame of bare AAC with 44100 samples a second. */
const aac = (size: number): number[] => [0xff, 0xf1, 0x50, 0x80 | (size >> 11), (size >> 3) & 255, ((size & 7) << 5) | 31, 0xfc, ...Array.from({ length: size - 7 }, (_, index) => index % 200)];
const many = (count: number, frame: number[]): number[] => Array.from({ length: count }, () => frame).flat();
const lengthOf = (...parts: number[][]): number | null => countedLength(Uint8Array.from(parts.flat()));

describe("the length of a sound file that does not say it", () => {
  it("is counted in an MP3", () => {
    // 128 kilobits: 417 bytes a frame, 1152 samples in each.
    expect(lengthOf(many(1000, mp3(9, 417)))).toBeCloseTo(26.122, 3);
  });

  it("is right for a song with a quiet beginning, behind a cover, with a damaged place and with a name at its end", () => {
    // 32 kilobits: 104 bytes. 320 kilobits: 1044 bytes. Judged by its beginning it would seem to last for 74 seconds.
    const cover = [0x49, 0x44, 0x33, 4, 0, 0, 0, 0, 2, 44, ...many(3, mp3(9, 100))];
    const song = [many(200, mp3(1, 104)), [1, 2, 0xff, 0xfb, 9, 9, 9], many(260, mp3(14, 1044)), [84, 65, 71, ...Array.from({ length: 125 }, () => 32)]];
    expect(lengthOf(cover, ...song)).toBeCloseTo((460 * 1152) / 44_100, 3);
  });

  it("is counted in a bare AAC file", () => {
    expect(lengthOf(many(500, aac(371)))).toBeCloseTo((500 * 1024) / 44_100, 3);
  });

  it("is left to the browser for everything else", () => {
    expect(lengthOf([82, 73, 70, 70, ...many(3000, [0, 255, 255, 3, 251])])).toBeNull();
    expect(lengthOf(mp3(9, 417), [1, 2, 3])).toBeNull();
    expect(lengthOf([])).toBeNull();
  });
});
