// The outline and the beats of the built-in soundtrack. Worked out while a
// page is built, so that its timeline is complete from the start.
import { findRhythm } from "./beat";
import { peaksOf } from "./peaks";
import { makeSong } from "./song";

export type SongFacts = { peaks: number[]; beats: number[]; tempo: number };

let known: SongFacts | undefined;
export function songFacts(): SongFacts {
  if (known) return known;
  const rate = 44_100;
  const channels = makeSong(rate);
  const { tempo, beats } = findRhythm(
    channels[0].map((sample, index) => (sample + channels[1][index]) / 2),
    rate,
  );
  known = {
    peaks: Array.from(peaksOf(channels, rate), (peak) => Math.round(peak * 100) / 100),
    beats: beats.map((beat) => Math.round(beat * 1000) / 1000),
    tempo: Math.round(tempo ?? 0),
  };
  return known;
}
