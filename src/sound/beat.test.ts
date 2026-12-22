import { describe, expect, it } from "vitest";
import { findRhythm } from "./beat";
import { songFacts } from "./facts";
import { loudest, peaksOf } from "./peaks";
import { makeSong, song, songLength } from "./song";

const rate = 22_050;
/** Short bursts at a steady pace, over quiet noise. */
function clicks(tempo: number, seconds: number, first = 0): Float32Array {
  const samples = new Float32Array(rate * seconds);
  let seed = 7;
  const noise = (): number => {
    seed = (seed * 16_807) % 2_147_483_647;
    return seed / 1_073_741_823.5 - 1;
  };
  for (let index = 0; index < samples.length; index += 1) samples[index] = noise() * 0.01;
  for (let at = first; at < seconds; at += 60 / tempo) {
    const from = Math.round(at * rate);
    for (let index = 0; index < rate * 0.04 && from + index < samples.length; index += 1) samples[from + index] += noise() * 0.8 * Math.exp(-index / (rate * 0.008));
  }
  return samples;
}
const furthest = (beats: readonly number[], tempo: number, first: number): number =>
  Math.max(
    ...beats.map((beat) => {
      const off = ((beat - first) * tempo) / 60;
      return (Math.abs(off - Math.round(off)) * 60) / tempo;
    }),
  );

describe("finding the beats", () => {
  for (const tempo of [75, 97, 120, 140])
    it(`counts ${tempo} beats a minute`, () => {
      const { tempo: found, beats } = findRhythm(clicks(tempo, 14, 0.31), rate);
      expect(Math.abs((found ?? 0) - tempo)).toBeLessThan(1.5);
      // A cut that misses the beat by more than a frame can be seen.
      expect(furthest(beats, tempo, 0.31)).toBeLessThan(0.033);
      expect(beats.length).toBeGreaterThan((14 * tempo) / 60 - 4);
    });

  it("finds none where there is none", () => {
    let seed = 3;
    const noise = Float32Array.from({ length: rate * 8 }, () => {
      seed = (seed * 16_807) % 2_147_483_647;
      return (seed / 1_073_741_823.5 - 1) * 0.5;
    });
    const tone = Float32Array.from({ length: rate * 8 }, (_, index) => Math.sin((index * 440 * 2 * Math.PI) / rate) * 0.5);
    for (const sound of [noise, tone, new Float32Array(rate * 8), new Float32Array(200), new Float32Array(0)]) expect(findRhythm(sound, rate)).toMatchObject({ tempo: null, beats: [] });
  });

  it("agrees with the notes of the built-in soundtrack", () => {
    const { tempo, beats, peaks } = songFacts();
    expect(tempo).toBe(song.tempo);
    expect(beats).toHaveLength(32);
    expect(furthest(beats, song.tempo, 0)).toBeLessThan(0.012);
    expect(peaks).toHaveLength(songLength * 100);
  });
});

describe("the built-in soundtrack", () => {
  it("is loud enough, never clips and is the same every time", () => {
    const [left, right] = makeSong(22_050);
    expect(left).toHaveLength(22_050 * songLength);
    const most = Math.max(loudest(peaksOf([left], 22_050), 0, songLength), loudest(peaksOf([right], 22_050), 0, songLength));
    expect(most).toBeGreaterThan(0.6);
    expect(most).toBeLessThan(1);
    expect(makeSong(22_050)[0].slice(5000, 5050)).toEqual(left.slice(5000, 5050));
  });
});

describe("the outline of a sound", () => {
  it("keeps the loudest moment of every slice, of all channels", () => {
    const left = new Float32Array(1000);
    const right = new Float32Array(1000);
    left[5] = 0.4;
    right[7] = -0.9;
    left[995] = 0.2;
    const peaks = peaksOf([left, right], 1000);
    expect(peaks).toHaveLength(100);
    expect(peaks[0]).toBeCloseTo(0.9);
    expect(peaks[1]).toBe(0);
    expect(peaks[99]).toBeCloseTo(0.2);
    // The track repeats when the film is longer.
    expect(loudest(peaks, 1, 1.01)).toBeCloseTo(0.9);
    expect(loudest([], 0, 1)).toBe(0);
  });
});
