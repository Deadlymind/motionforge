// What the parts of the editor share: the film, where the playhead is, and the
// ways to change things.
import type { Supplies } from "@/film/paint";
import type { Film, Shot } from "@/film/types";
import type { Heard, Phase } from "@/player/Timeline";
import type { Rhythm } from "@/sound/beat";
import type { Track } from "@/sound/tracks";

export type Desk = {
  /** As it is kept, saved and undone. */
  film: Film;
  /** As it is shown: sample headlines in the visitor's language. */
  shown: Film;
  /** The shot under the playhead. */
  index: number;
  shot: Shot;
  supplies: Supplies | null;
  heard: Heard | null;
  track: Track | null;
  /** The music cannot be found or read any more. */
  lost: boolean;
  /** How fast the music goes. */
  speed: Pick<Rhythm, "tempo" | "range"> | null;
  /** Moments of the film on which a beat falls. */
  beats: readonly number[];
  snap: boolean;
  setSnap: (snap: boolean) => void;
  /** One step in the history. Steps with the same label soon after each other become one. */
  edit: (change: (film: Film) => Film, label?: string) => void;
  /** A change under way: it is shown at once and becomes a step when it is done. */
  attempt: (film: Film, phase: Phase) => void;
  goTo: (index: number) => void;
  /** Stops at the beginning, 0, or at the end, 1, of this shot. */
  show: (end: 0 | 1) => void;
  playShot: () => void;
  aim: () => void;
  split: () => void;
  /** Ends the shot at the playhead, also while the film plays. */
  endHere: () => void;
  duplicate: () => void;
  remove: () => void;
  move: (by: number) => void;
  fit: () => void;
  every: (beats: number) => void;
  addPictures: () => void;
  addCard: () => void;
  replacePicture: () => void;
  addSound: () => void;
  useBuiltIn: () => void;
  removeSound: () => void;
  openProject: () => void;
  saveProject: () => void;
  startNew: () => void;
  startSample: () => void;
};

/** This shot as a film of its own, to try something out on it. */
export const alone = (film: Film, shot: Shot): Film => ({ ...film, sound: null, shots: [{ ...shot, enter: "Cut" }] });
