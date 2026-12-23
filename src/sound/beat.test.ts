import { describe, expect, it } from "vitest";
import { findRhythm } from "./beat";
import { songFacts } from "./facts";
import { loudest, peaksOf } from "./peaks";
import { makeSong, song, songLength } from "./song";

const rate = 22_050;
/** Moments at a steady pace. */
const steady = (tempo: number, first: number, end: number): number[] => Array.from({ length: Math.ceil(((end - first) * tempo) / 60) }, (_, index) => first + (index * 60) / tempo);
/** Short bursts at these moments, over quiet noise. */
function bursts(moments: readonly number[], seconds: number, loud: (index: number) => number = () => 1): Float32Array {
  const samples = new Float32Array(rate * seconds);
  let seed = 7;
  const noise = (): number => {
    seed = (seed * 16_807) % 2_147_483_647;
    return seed / 1_073_741_823.5 - 1;
  };
  for (let index = 0; index < samples.length; index += 1) samples[index] = noise() * 0.01;
  for (const [note, at] of moments.entries()) {
    const from = Math.round(at * rate);
    for (let index = 0; index < rate * 0.04 && from + index < samples.length; index += 1) samples[from + index] += noise() * 0.8 * loud(note) * Math.exp(-index / (rate * 0.008));
  }
  return samples;
}
const clicks = (tempo: number, seconds: number, first = 0): Float32Array => bursts(steady(tempo, first, seconds), seconds);
const furthest = (beats: readonly number[], tempo: number, first: number): number =>
  Math.max(
    ...beats.map((beat) => {
      const off = ((beat - first) * tempo) / 60;
      return (Math.abs(off - Math.round(off)) * 60) / tempo;
    }),
  );

/** The ones that are nowhere near any of the others. A beat may follow after the last sound. */
const strays = (some: readonly number[], others: readonly number[]): number[] => some.filter((one) => one < others[others.length - 1] + 0.1 && !others.some((other) => Math.abs(one - other) < 0.033));

describe("finding the beats", () => {
  for (const tempo of [75, 97, 120, 140])
    it(`counts ${tempo} beats a minute`, () => {
      const { tempo: found, beats } = findRhythm(clicks(tempo, 14, 0.31), rate);
      expect(Math.abs((found ?? 0) - tempo)).toBeLessThan(1.5);
      // A cut that misses the beat by more than a frame can be seen.
      expect(furthest(beats, tempo, 0.31)).toBeLessThan(0.033);
      expect(beats.length).toBeGreaterThan((14 * tempo) / 60 - 4);
    });

  // Nothing but its loudness tells the beat from the notes in between.
  for (const tempo of [92, 126, 150, 158, 174])
    it(`hears ${tempo} beats a minute in an even row of sixteenths`, () => {
      const { beats } = findRhythm(
        bursts(steady(4 * tempo, 0.2, 20), 20, (note) => (note % 4 ? 0.5 : 1)),
        rate,
      );
      const inside = beats.filter((beat) => beat < 19.5);
      expect(inside.length).toBeGreaterThan(20);
      expect(furthest(inside, tempo, 0.2)).toBeLessThan(0.033);
    });

  // What someone hears as the beat must not run away when a song gets faster or slower.
  for (const [before, after] of [
    [90, 120],
    [120, 90],
    [100, 140],
  ])
    it(`follows a song from ${before} to ${after} beats a minute`, () => {
      const first = steady(before, 0.2, 20);
      const all = [...first, ...steady(after, first[first.length - 1] + 60 / before, 45)];
      const { beats, range } = findRhythm(bursts(all, 45), rate);
      expect(strays(beats, all)).toEqual([]);
      expect(strays(all, beats)).toEqual([]);
      expect(range).toEqual([Math.min(before, after), Math.max(before, after)]);
    });

  it("follows a song that gets faster little by little", () => {
    const all = [0.2];
    while (all[all.length - 1] < 44) all.push(all[all.length - 1] + 60 / (90 + (30 * all[all.length - 1]) / 45));
    const { beats } = findRhythm(bursts(all, 45), rate);
    expect(strays(beats, all)).toEqual([]);
    expect(strays(all, beats)).toEqual([]);
  });

  it("says nothing about the range of a steady song", () => {
    expect("range" in findRhythm(clicks(97, 30, 0.31), rate)).toBe(false);
  });

  it("does not take a hum or soft chords for a beat", () => {
    const wave = (frequency: number, time: number): number => Math.sin(2 * Math.PI * frequency * time);
    const hum = Float32Array.from({ length: rate * 25 }, (_, index) => 0.2 * wave(100, index / rate) + 0.1 * wave(150, index / rate));
    // A new chord swells up every four seconds.
    const chords = Float32Array.from({ length: rate * 40 }, (_, index) => {
      const time = index / rate;
      const chord = Math.floor(time / 4) % 4;
      return 0.15 * Math.sin((Math.PI * (time % 4)) / 4) * (wave([220, 196, 174.6, 246.9][chord], time) + wave([196, 174.6, 246.9, 220][chord], time));
    });
    for (const sound of [hum, chords]) expect(findRhythm(sound, rate)).toMatchObject({ tempo: null, beats: [] });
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
