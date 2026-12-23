import { describe, expect, it } from "vitest";
import { changeText, filmOf, insertShots, plainLook, runOf, titleCard } from "./edit";
import { sampleFilm } from "./sample";
import { beatsInFilm, cue, duplicate, everyBeats, fitToBeats, keepLength, lengthOf, longest, momentOf, mostShots, moveCut, nearest, reachOf, remove, reorder, setLength, shortest, splitAt, startsOf } from "./schedule";
import type { Shot } from "./types";

const shots = (...lengths: number[]): Shot[] => lengths.map((seconds, index) => ({ ...titleCard(`Shot ${index + 1}`), id: String(index), seconds }));
const lengths = (list: readonly Shot[] | null) => list?.map(({ seconds }) => seconds);

describe("the shots of a film", () => {
  it("stand edge to edge", () => {
    const film = shots(1, 2.5, 0.5);
    expect(startsOf(film)).toEqual([0, 1, 3.5]);
    expect(lengthOf(film)).toBe(4);
    expect(cue(film, 0).index).toBe(0);
    // A cut belongs to the shot that begins there, and the end of the film to the last one.
    expect(cue(film, 1).index).toBe(1);
    expect(cue(film, 4)).toEqual({ index: 2, start: 3.5, elapsed: 0.5, progress: 1 });
    expect(cue(film, 99).index).toBe(2);
  });

  it("keep the sum exact over many short shots", () => {
    const film = shots(...Array.from({ length: 30 }, () => 0.1 + 0.2));
    expect(lengthOf(film)).toBe(9);
    expect(startsOf(film)[29]).toBe(8.7);
  });

  it("push what follows when one gets longer, and stay within limits", () => {
    expect(lengths(setLength(shots(1, 1), 0, 3))).toEqual([3, 1]);
    expect(keepLength(-4)).toBe(shortest);
    expect(keepLength(Number.NaN)).toBe(shortest);
    expect(keepLength(1000)).toBe(longest);
  });

  it("share a cut that is moved", () => {
    expect(lengths(moveCut(shots(1, 2, 3), 1, 2.5))).toEqual([1, 1.5, 3.5]);
    expect(lengths(moveCut(shots(1, 2, 3), 1, -5))).toEqual([1, shortest, 4.8]);
    expect(lengths(moveCut(shots(1, 2, 3), 2, 1))).toEqual([1, 2, 3]);
  });
});

describe("splitting", () => {
  it("leaves the film as long as it was and looking the same", () => {
    const film: Shot[] = [{ ...shots(4)[0], camera: { move: "Push in" }, enter: "Wipe" }];
    const halves = splitAt(film, 1);
    expect(halves?.index).toBe(1);
    expect(lengths(halves?.shots ?? null)).toEqual([1, 3]);
    expect(halves?.shots[0]).toMatchObject({ enter: "Wipe", camera: { move: "Push in", part: [0, 0.25] } });
    expect(halves?.shots[1]).toMatchObject({ enter: "Cut", camera: { move: "Push in", part: [0.25, 1] } });
    expect(halves?.shots[0].id).not.toBe(halves?.shots[1].id);
    // The second half can be split again.
    const again = splitAt(halves?.shots ?? [], 2.5);
    expect(again?.shots[2].camera.part?.[0]).toBeCloseTo(0.625);
  });
  it("cuts the way of a page as well, and leaves other shots without one", () => {
    const [shot] = shots(4);
    const halves = splitAt([{ ...shot, page: { from: 0, to: 1 } }], 1)?.shots ?? [];
    expect(halves.map(({ page }) => page?.part)).toEqual([[0, 0.25], [0.25, 1]]);
    expect(splitAt([shot], 1)?.shots.some((half) => "page" in half)).toBe(false);
  });
  it("refuses at the edges and when the film is full", () => {
    expect(splitAt(shots(2, 2), 2.05)).toBeNull();
    expect(splitAt(shots(2, 2), 0)).toBeNull();
    expect(splitAt(shots(...Array.from({ length: mostShots }, () => 1)), 0.5)).toBeNull();
  });
});

describe("arranging", () => {
  it("duplicates, removes and moves shots", () => {
    const film = shots(1, 2, 3);
    expect(lengths(duplicate(film, 1))).toEqual([1, 2, 2, 3]);
    expect(new Set(duplicate(film, 1).map(({ id }) => id)).size).toBe(4);
    expect(lengths(remove(film, 0))).toEqual([2, 3]);
    expect(lengths(reorder(film, 0, 2))).toEqual([2, 3, 1]);
    expect(lengths(reorder(film, 2, 0))).toEqual([3, 1, 2]);
  });
  it("puts new shots after one and says how many did not fit", () => {
    const film = filmOf(shots(1, 2), false);
    const more = insertShots(film, 0, shots(9));
    expect(lengths(more.film.shots)).toEqual([1, 9, 2]);
    expect(insertShots(film, 0, shots(...Array.from({ length: 50 }, () => 1)))).toMatchObject({ left: 12, film: { shots: { length: mostShots } } });
  });
});

describe("beats", () => {
  const beats = Array.from({ length: 16 }, (_, index) => index * 0.5);
  it("take the cuts closest to them", () => {
    expect(lengths(fitToBeats(shots(0.9, 1.25, 0.72, 0.41), beats))).toEqual([1, 1, 1, 0.5]);
    // Every shot keeps at least one beat, however short it was.
    expect(lengths(fitToBeats(shots(0.2, 0.2, 0.2), beats))).toEqual([0.5, 0.5, 0.5]);
    // Past the end of the music the count goes on.
    expect(lengths(fitToBeats(shots(9.1, 9.1), beats))).toEqual([9, 9]);
    expect(fitToBeats(shots(1), [])).toBeNull();
  });
  it("carry every cut, also where a track begins again and far beyond its end", () => {
    const steady = (tempo: number, end: number) => Array.from({ length: Math.ceil((end * tempo) / 60) }, (_, index) => Math.round((index * 60_000) / tempo) / 1000);
    const film = shots(2.5, 3, 0.5, 0.5, 0.5, 0.5, 3, 2.5, 3);
    const many = shots(...Array.from({ length: mostShots }, () => 0.2));
    // At the seam of the short ones two beats stand 0.05 or 0.1 seconds apart.
    for (const [tempo, track] of [
      [120, 3.05],
      [120, 8.1],
      [97, 4],
      [208, 1.9],
      [66, 200],
    ])
      for (const list of [film, many])
        for (const count of [0, 1, 2, 4]) {
          const known = beatsInFilm(steady(tempo, track), track, 0.4, reachOf(list, count || 1));
          const fitted = (count ? everyBeats(list, known, count) : fitToBeats(list, known)) ?? [];
          const cuts = [...startsOf(fitted).slice(1), lengthOf(fitted)];
          expect(cuts.filter((cut) => !known.includes(cut))).toEqual([]);
          expect(Math.min(...fitted.map(({ seconds }) => seconds))).toBeGreaterThanOrEqual(shortest);
        }
  });
  it("go on at their own pace when nobody knows more of them", () => {
    // 90 a minute, written with three decimals: the last gap alone would be 0.666 or 0.667.
    const known = Array.from({ length: 12 }, (_, index) => Math.round((index * 2000) / 3) / 1000);
    const cuts = startsOf(everyBeats(shots(...Array.from({ length: 40 }, () => 1)), known, 4) ?? []);
    cuts.forEach((cut, index) => {
      expect(Math.abs(cut - (index * 8) / 3)).toBeLessThan(0.02);
    });
  });
  it("give every shot the same number of them", () => {
    expect(lengths(everyBeats(shots(3, 1, 2), beats, 2))).toEqual([1, 1, 1]);
    // Music that begins late moves the first cut, not the others.
    expect(lengths(everyBeats(shots(3, 1, 2), beats.map((beat) => beat + 0.3), 1))).toEqual([0.3, 0.5, 0.5]);
  });
  it("move with the start of the music and repeat with it", () => {
    expect(beatsInFilm([0.25, 0.75], 1, 0.5, 2)).toEqual([0.25, 0.75, 1.25, 1.75]);
    expect(beatsInFilm([], 1, 0, 5)).toEqual([]);
  });
  it("catch an edge only from nearby", () => {
    expect(nearest([1, 2, 3], 2.1, 0.2)).toBe(2);
    expect(nearest([1, 2, 3], 2.5, 0.2)).toBeUndefined();
  });
});

describe("headlines", () => {
  const film = sampleFilm(false);
  const beat = film.shots.findIndex(({ id }) => id === "beat-2");
  it("run over neighbours with the same words", () => {
    expect(runOf(film.shots, beat)).toEqual([beat - 1, beat + 2]);
    expect(runOf(film.shots, 0)).toEqual([0, 0]);
    // Shots without a headline do not belong together.
    expect(runOf([titleCard(""), titleCard("")], 0)).toEqual([0, 0]);
  });
  it("change everywhere they run, or in one shot", () => {
    const all = changeText(film, beat, { text: "Tap your foot" }, true);
    expect(all.shots.filter(({ text }) => text === "Tap your foot")).toHaveLength(4);
    expect(all.shots[beat].textKey).toBeUndefined();
    const one = changeText(film, beat, { text: "Tap your foot" }, false);
    expect(one.shots.filter(({ text }) => text === "Tap your foot")).toHaveLength(1);
    // Another style does not make a sample headline one's own.
    expect(changeText(film, beat, { style: "Label" }, false).shots[beat].textKey).toBe("Cut on the beat");
  });
});

it("a shot begins on the frame of the video that is closest to its cut", () => {
  const first = (cut: number, rate: number) => Array.from({ length: rate * 2 }, (_, frame) => momentOf([0, cut], frame, rate)).findIndex((time) => time >= cut);
  // Two thirds of a second are 0.667 here, a hair after frame 20.
  expect(first(0.667, 30)).toBe(20);
  expect(first(0.567, 30)).toBe(17);
  expect(first(0.584, 30)).toBe(18);
  expect(first(0.5, 30)).toBe(15);
  expect(first(0.667, 60)).toBe(40);
  for (let cut = 0.2; cut < 1.9; cut += 0.0137) for (const rate of [30, 60]) expect(Math.abs(first(cut, rate) / rate - cut)).toBeLessThanOrEqual(0.5 / rate + 1e-9);
  // All other frames show their own moment.
  expect(momentOf([0, 0.667], 7, 30)).toBe(7 / 30);
});

it("the look of the film can take over in every shot", () => {
  const plain = plainLook(sampleFilm(false));
  expect(plain.shots.some((shot) => "backdrop" in shot || "enter" in shot)).toBe(false);
  expect(plain.shots[1].camera.move).toBe("Aimed");
});

it("the sample film is as long as its music and cut on its beats", () => {
  const { shots: list } = sampleFilm(false);
  expect(lengthOf(list)).toBe(16);
  for (const start of startsOf(list)) expect(start % 0.5).toBe(0);
});
