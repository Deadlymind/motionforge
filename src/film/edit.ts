// Edits to a film as a whole. Everything about the timing of the shots is in
// schedule.ts.
import { asAimed, rest } from "./camera";
import { pageEnds, wholePage } from "./page";
import { mostShots } from "./schedule";
import { type Aimed, type Camera, type Film, type Look, newId, type Shot, type Sound, tidy } from "./types";

export const changeShot = (film: Film, index: number, change: Partial<Shot>): Film => ({ ...film, shots: film.shots.map((shot, at) => (at === index ? { ...shot, ...change } : shot)) });
export const changeLook = (film: Film, change: Partial<Look>): Film => ({ ...film, look: { ...film.look, ...change } });

/** The shots around this one that carry the same headline: on the timeline they share one block. */
export function runOf(shots: readonly Shot[], index: number): [from: number, to: number] {
  const { text, textKey } = shots[index];
  const same = (at: number): boolean => !!text.trim() && shots[at]?.text === text && shots[at].textKey === textKey;
  let from = index;
  let to = index;
  while (same(from - 1)) from -= 1;
  while (same(to + 1)) to += 1;
  return [from, to];
}

/** Changes a headline or how it is set, in all shots it runs over or in this one only. */
export function changeText(film: Film, index: number, change: Partial<Pick<Shot, "text" | "style" | "place">>, whole: boolean): Film {
  const [from, to] = whole ? runOf(film.shots, index) : [index, index];
  const next = "text" in change ? { ...change, textKey: undefined } : change;
  return { ...film, shots: film.shots.map((shot, at) => (at >= from && at <= to ? { ...shot, ...next } : shot)) };
}

/** Another camera move for a shot. A page behind its window goes on from where it began to where it ended, or stops `at` the place where someone has pointed at it. */
export function changeCamera(film: Film, index: number, camera: Camera, at?: number): Film {
  const { page, camera: before } = film.shots[index];
  if (!page) return changeShot(film, index, { camera });
  const ends = pageEnds(page, before);
  return changeShot(film, index, { camera, page: at === undefined ? ends : { ...ends, to: tidy(at) } });
}

/** How close the camera goes when nobody has said it yet. */
const usualZoom = 2.2;
/** The camera of a shot, ready to be aimed. Once a film has a pointer, it turns up in the next shots as well. */
export function aimedCamera(film: Film, { camera }: Shot): Aimed {
  if (camera.move === "Aimed") return asAimed(camera, film.look.energy);
  const pointer = film.shots.some((shot) => shot.camera.move === "Aimed" && shot.camera.pointer);
  return { move: "Aimed", from: rest, to: { ...rest, zoom: usualZoom }, ...(pointer ? { pointer } : {}) };
}

/** A picture that has just come in. `free`: its ground is see-through, as that of a logo. */
export type Found = { id: string; name: string; tall: boolean; long: boolean; free: boolean };
/** The camera does something else in each new shot, so that ten screenshots do not move like one. */
const travels: Camera[] = [{ move: "Push in" }, { move: "Pan right" }, { move: "Pull back" }, { move: "Drift" }, { move: "Pan left" }];
/** Five beats of the built-in soundtrack. */
const usual = 2.5;
/** A page that moves up is enough to look at, and takes a little longer. */
const scrolling: Pick<Shot, "camera" | "page" | "seconds"> = { camera: { move: "Static" }, page: wholePage, seconds: 4 };

export const shotOf = ({ id, name, long, free }: Found, order: number): Shot => ({
  id: newId(),
  picture: { media: id },
  name,
  text: "",
  style: "Poster",
  place: "Above",
  ...(long ? scrolling : { camera: travels[order % travels.length], seconds: usual }),
  ...(free ? { frame: "Plain" } : {}),
});
export const titleCard = (text: string): Shot => ({ id: newId(), picture: null, name: "", text, style: "Poster", place: "Over", camera: { move: "Static" }, seconds: usual });

const builtIn: Sound = { media: null, name: "", volume: 70, start: 0, fade: true };

/** A new film. Screenshots of a phone make a film for a phone. */
export function filmOf(shots: readonly Shot[], tall: boolean, sound: Sound | null = builtIn): Film {
  return {
    title: "",
    shots: shots.slice(0, mostShots),
    format: tall ? "9:16" : "16:9",
    look: { backdrop: "Tangerine", frame: tall ? "Phone" : "Browser", energy: 70, transition: "Slide", blend: 0.4, brand: "" },
    sound,
  };
}

/** Puts shots into a film after this one. Says how many did not fit. */
export function insertShots(film: Film, after: number, shots: readonly Shot[]): { film: Film; left: number } {
  const space = mostShots - film.shots.length;
  const added = shots.slice(0, Math.max(0, space));
  return { film: { ...film, shots: [...film.shots.slice(0, after + 1), ...added, ...film.shots.slice(after + 1)] }, left: shots.length - added.length };
}

/** Takes away what single shots do differently, so that the look of the film counts everywhere. */
export const plainLook = (film: Film): Film => ({ ...film, shots: film.shots.map(({ backdrop: _, enter: __, frame: ___, ...shot }) => shot) });
