// When each shot begins and ends, and every edit that changes it. The shots of
// a film stand edge to edge, so an edit never leaves a gap.
import { splitPath } from "./page";
import { clamp, newId, type Shot, tidy } from "./types";

export const shortest = 0.2;
export const longest = 30;
export const mostShots = 40;

type Timed = { readonly seconds: number };

export const lengthOf = (shots: readonly Timed[]): number => tidy(shots.reduce((sum, shot) => sum + shot.seconds, 0));

export function startsOf(shots: readonly Timed[]): number[] {
  let at = 0;
  return shots.map((shot) => {
    const start = at;
    at = tidy(at + shot.seconds);
    return start;
  });
}

export type Cue = { index: number; start: number; elapsed: number; progress: number };

/** The shot that is on screen at this time. A cut belongs to the shot that begins there. */
export function cue(shots: readonly Timed[], time: number): Cue {
  let start = 0;
  for (let index = 0; index < shots.length; index += 1) {
    const { seconds } = shots[index];
    if (time < tidy(start + seconds) || index === shots.length - 1) {
      const elapsed = clamp(time - start, 0, seconds);
      return { index, start, elapsed, progress: elapsed / seconds };
    }
    start = tidy(start + seconds);
  }
  throw new RangeError("A film needs at least one shot.");
}

/** How long the shot was that this one is a part of. Without a split, its own length. */
export const wholeOf = ({ seconds, part = [0, 1] }: Pick<Shot, "seconds" | "part">): number => seconds / Math.max(0.01, part[1] - part[0]);

/**
 * The moment of the film that a frame of the video shows. A shot begins on the frame that is closest to its cut, which
 * may be a moment before it. Otherwise it would be late by up to a whole frame, and off its beat.
 */
export function momentOf(starts: readonly number[], frame: number, rate: number): number {
  const time = frame / rate;
  return starts.find((start) => start > time && start - time <= 0.5 / rate) ?? time;
}

export const keepLength = (seconds: number): number => clamp(tidy(Number.isFinite(seconds) ? seconds : shortest), shortest, longest);

const withShot = (shots: readonly Shot[], index: number, change: Partial<Shot>): Shot[] => shots.map((shot, at) => (at === index ? { ...shot, ...change } : shot));

/** Makes one shot longer or shorter. Everything after it moves along. */
export const setLength = (shots: readonly Shot[], index: number, seconds: number): Shot[] => withShot(shots, index, { seconds: keepLength(seconds) });

/** Moves the cut after shot `index` to another time. Only the two shots next to it change. */
export function moveCut(shots: readonly Shot[], index: number, time: number): Shot[] {
  const one = shots[index];
  const next = shots[index + 1];
  if (!one || !next) return [...shots];
  const start = startsOf(shots)[index];
  const both = one.seconds + next.seconds;
  const first = clamp(time - start, Math.max(shortest, both - longest), Math.min(longest, both - shortest));
  return shots.map((shot, at) => (at === index ? { ...shot, seconds: tidy(first) } : at === index + 1 ? { ...shot, seconds: tidy(both - first) } : shot));
}

/**
 * Cuts the shot at this time in two. The film looks the same as before: camera,
 * page and backdrop carry on where they were, and the second half follows with
 * a plain cut. Only a transition that is cut itself has to be over sooner.
 */
export function splitAt(shots: readonly Shot[], time: number): { shots: Shot[]; index: number } | null {
  if (!shots.length || shots.length >= mostShots) return null;
  const { index, elapsed, progress } = cue(shots, time);
  const shot = shots[index];
  if (elapsed < shortest || shot.seconds - elapsed < shortest) return null;
  const [first, second] = splitPath(shot.camera, progress);
  const pages = shot.page && splitPath(shot.page, progress);
  const [before, after] = splitPath(shot, progress);
  const halves: Shot[] = [
    { ...before, camera: first, ...(pages ? { page: pages[0] } : {}), seconds: tidy(elapsed) },
    { ...after, id: newId(), camera: second, ...(pages ? { page: pages[1] } : {}), seconds: tidy(shot.seconds - tidy(elapsed)), enter: "Cut" },
  ];
  return { shots: [...shots.slice(0, index), ...halves, ...shots.slice(index + 1)], index: index + 1 };
}

export function duplicate(shots: readonly Shot[], index: number): Shot[] {
  const shot = shots[index];
  if (!shot || shots.length >= mostShots) return [...shots];
  return [...shots.slice(0, index + 1), { ...shot, id: newId() }, ...shots.slice(index + 1)];
}

/** Takes a shot out and closes the gap. */
export const remove = (shots: readonly Shot[], index: number): Shot[] => shots.filter((_, at) => at !== index);

export function reorder(shots: readonly Shot[], from: number, to: number): Shot[] {
  const list = [...shots];
  const [shot] = list.splice(from, 1);
  if (shot) list.splice(clamp(to, 0, list.length), 0, shot);
  return list;
}

/** The mark closest to this time, if one is close enough. */
export function nearest(marks: readonly number[], time: number, within: number): number | undefined {
  let best: number | undefined;
  for (const mark of marks) {
    if (Math.abs(mark - time) <= within && (best === undefined || Math.abs(mark - time) < Math.abs(best - time))) best = mark;
  }
  return best;
}

/** The beats a cut can stand on. Past the last one the count goes on at the pace of the last few. */
function countOn(beats: readonly number[], end: number): number[] | null {
  const marks = beats.filter((beat) => beat >= shortest);
  if (marks.length < 2) return null;
  const last = marks[marks.length - 1];
  const few = Math.min(8, marks.length - 1);
  const pace = Math.max(shortest, (last - marks[marks.length - 1 - few]) / few);
  for (let count = 1; last + (count - 1) * pace < end; count += 1) marks.push(tidy(last + count * pace));
  return marks;
}

/** Until when the beats have to be known so that this many shots can stand on them, `count` beats each. No beat lasts longer than about a second. */
export const reachOf = (shots: readonly Timed[], count = 1): number => lengthOf(shots) + shots.length * count * 1.2 + longest;

/** Gives every shot the same number of beats. */
export function everyBeats(shots: readonly Shot[], beats: readonly number[], count: number): Shot[] | null {
  const marks = countOn(beats, shots.length * longest);
  if (!marks) return null;
  let cut = 0;
  let at = -1;
  return shots.map((shot) => {
    at += count;
    // Where a track begins again, two beats may stand closer together than a shot can be short.
    while (at < marks.length - 1 && marks[at] < cut + shortest) at += 1;
    const seconds = keepLength(marks[Math.min(marks.length - 1, at)] - cut);
    cut = tidy(cut + seconds);
    return { ...shot, seconds };
  });
}

/**
 * Puts every cut on a beat. Each cut goes to the beat closest to where it
 * stands now, so the film keeps its rhythm and about its length, and every shot
 * lasts at least one beat.
 */
export function fitToBeats(shots: readonly Shot[], beats: readonly number[]): Shot[] | null {
  const marks = countOn(beats, lengthOf(shots) + (shots.length + 1) * longest);
  if (!marks) return null;

  let cut = 0;
  let from = 0;
  let wanted = 0;
  return shots.map((shot) => {
    wanted += shot.seconds;
    while (from < marks.length - 1 && marks[from] < cut + shortest) from += 1;
    let at = from;
    while (at < marks.length - 1 && Math.abs(marks[at + 1] - wanted) <= Math.abs(marks[at] - wanted) && marks[at + 1] - cut <= longest) at += 1;
    const seconds = keepLength(marks[at] - cut);
    cut = tidy(cut + seconds);
    from = at + 1;
    return { ...shot, seconds };
  });
}

/** Beats of a track as they fall in the film: from where the track starts, and again each time it repeats. */
export function beatsInFilm(beats: readonly number[], track: number, start: number, film: number): number[] {
  if (!beats.length || track <= 0) return [];
  const found: number[] = [];
  for (let round = 0; round * track - start <= film; round += 1) {
    for (const beat of beats) {
      const at = tidy(round * track + beat - start);
      if (at < 0 || at > film) continue;
      // The last beat of one round may be the first of the next.
      if (found.length && at - found[found.length - 1] < shortest / 2) found.pop();
      found.push(at);
    }
  }
  return found;
}
