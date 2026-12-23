// A project in one file: the length of a manifest, the manifest, and the
// original files one after the other. Projects from the first version of
// MotionForge have the same build and open as well.
import { MediaError } from "./media-error";
import { closest } from "./camera";
import { longest, mostShots, shortest } from "./schedule";
import {
  type Aim,
  backdropNames,
  type Backdrop,
  type Camera,
  type Film,
  formats,
  frames,
  longestBrand,
  longestText,
  moves,
  newId,
  type Page,
  type Part,
  type Shot,
  type Spot,
  textPlaces,
  textStyles,
  transitions,
} from "./types";

export const projectEnding = "motionforge";
const version = "motionforge-2";
/** Forty shots with the longest names come to far less. */
const largestManifest = 1024 * 1024;
const longestName = 1024;
const longestTrack = 600;

function check(valid: unknown): asserts valid {
  if (!valid) throw new MediaError("This file is damaged or is not a MotionForge project.");
}
function record(value: unknown): Record<string, unknown> {
  check(typeof value === "object" && value !== null && !Array.isArray(value));
  return value as Record<string, unknown>;
}
function list(value: unknown, most: number): unknown[] {
  check(Array.isArray(value) && value.length <= most);
  return value;
}
function text(value: unknown, most: number): string {
  check(typeof value === "string" && value.length <= most);
  return value;
}
function number(value: unknown, low: number, high: number): number {
  check(typeof value === "number" && value >= low && value <= high);
  return value;
}
function whole(value: unknown, low: number, high: number): number {
  const found = number(value, low, high);
  check(Number.isInteger(found));
  return found;
}
function oneOf<T extends string>(value: unknown, options: readonly T[]): T {
  const found = options.find((option) => option === value);
  check(found !== undefined);
  return found;
}

function readAim(value: unknown): Aim {
  const { x, y, zoom } = record(value);
  return { x: number(x, -1, 2), y: number(y, -1, 2), zoom: number(zoom, 1, closest) };
}
function readSpot(value: unknown): Spot {
  const { x, y } = record(value);
  return { x: number(x, 0, 1), y: number(y, 0, 1) };
}
function readPart(value: unknown): Part {
  if (value === undefined) return {};
  const [start, end] = list(value, 2);
  return { part: [number(start, 0, 1), number(end, 0, 1)] };
}
function readPage(value: unknown): Page {
  const { from, to, part } = record(value);
  return { from: number(from, 0, 1), to: number(to, 0, 1), ...readPart(part) };
}
function readCamera(value: unknown): Camera {
  const { move, from, to, part, spot, pointer } = record(value);
  const rest = readPart(part);
  if (move === "Aimed") return { move, from: readAim(from), to: readAim(to), ...(spot === undefined ? {} : { spot: readSpot(spot) }), ...(pointer === true ? { pointer } : {}), ...rest };
  return { move: oneOf(move, moves), ...rest };
}
function readBackdrop(value: unknown): Backdrop {
  if (typeof value === "string" && /^#[0-9a-f]{6}$/i.test(value)) return value as Backdrop;
  return oneOf(value, backdropNames);
}
/** Four sample screens. */
const lastSample = 3;

/** Checks a film that comes out of a file. `media` turns the name of a file into its id, or refuses. */
function readFilm(value: unknown, media: (name: string) => string): Film {
  const film = record(value);
  const look = record(film.look);
  const shots = list(film.shots, mostShots).map((entry): Shot => {
    const shot = record(entry);
    const picture = shot.picture === null ? null : record(shot.picture);
    return {
      id: newId(),
      ...readPart(shot.part),
      picture: picture === null ? null : "sample" in picture ? { sample: whole(picture.sample, 0, lastSample) } : { media: media(text(picture.media, 200)) },
      name: text(shot.name, longestName),
      text: text(shot.text, longestText),
      ...(shot.textKey === undefined ? {} : { textKey: text(shot.textKey, longestText) }),
      style: oneOf(shot.style, textStyles),
      place: oneOf(shot.place, textPlaces),
      camera: readCamera(shot.camera),
      ...(shot.page === undefined ? {} : { page: readPage(shot.page) }),
      seconds: number(shot.seconds, shortest, longest),
      ...(shot.enter === undefined ? {} : { enter: oneOf(shot.enter, transitions) }),
      ...(shot.backdrop === undefined ? {} : { backdrop: readBackdrop(shot.backdrop) }),
      ...(shot.frame === undefined ? {} : { frame: oneOf(shot.frame, frames) }),
    };
  });
  check(shots.length);
  const sound = film.sound === null ? null : record(film.sound);
  return {
    title: text(film.title, longestName),
    shots,
    format: oneOf(film.format, formats),
    look: {
      backdrop: readBackdrop(look.backdrop),
      frame: oneOf(look.frame, frames),
      energy: number(look.energy, 0, 100),
      transition: oneOf(look.transition, transitions),
      blend: number(look.blend, 0.1, 1),
      brand: text(look.brand, longestBrand),
    },
    sound: sound && {
      media: sound.media === null ? null : media(text(sound.media, 200)),
      name: text(sound.name, longestName),
      volume: number(sound.volume, 0, 100),
      start: number(sound.start, 0, longestTrack),
      fade: sound.fade === true,
    },
  };
}

/** Writes a project. `file` hands over the original of a picture or sound. */
export function pack(film: Film, file: (id: string) => File | undefined): Blob {
  const ids = [...new Set([...film.shots.flatMap(({ picture }) => (picture && "media" in picture ? [picture.media] : [])), ...(film.sound?.media ? [film.sound.media] : [])])];
  const files = ids.map((id) => {
    const found = file(id);
    if (!found) throw new MediaError("A file of this film is missing, so the project cannot be saved. Add it again first.");
    return { id, found };
  });
  const manifest = new Blob([JSON.stringify({ version, film, files: files.map(({ id, found }) => ({ id, name: found.name, type: found.type, size: found.size })) })]);
  const size = new DataView(new ArrayBuffer(4));
  size.setUint32(0, manifest.size);
  return new Blob([size, manifest, ...files.map(({ found }) => found)], { type: "application/octet-stream" });
}

type Opened = { film: Film; files: Map<string, { file: File; kind: "image" | "audio" }> };

/** Reads a project of any version. The files get new ids, so that they never meet others. */
export async function unpack(blob: Blob): Promise<Opened> {
  check(blob.size > 4);
  const size = new DataView(await blob.slice(0, 4).arrayBuffer()).getUint32(0);
  check(size > 0 && size <= largestManifest && size + 4 <= blob.size);
  let manifest: Record<string, unknown>;
  try {
    manifest = record(JSON.parse(await blob.slice(4, 4 + size).text()));
  } catch {
    check(false);
    throw new Error("unreachable");
  }
  let at = 4 + size;
  const take = (bytes: unknown, name: string, type: string): File => {
    const length = whole(bytes, 1, blob.size - at);
    const file = new File([blob.slice(at, at + length)], name, { type });
    at += length;
    return file;
  };
  const opened = manifest.version === "motionforge-1" ? readFirst(manifest, take) : readSecond(manifest, take);
  check(at === blob.size);
  return opened;
}

type Take = (bytes: unknown, name: string, type: string) => File;

function readSecond({ version: written, film, files }: Record<string, unknown>, take: Take): Opened {
  check(written === version);
  const kept: Opened["files"] = new Map();
  const ids = new Map<string, string>();
  const sound = record(film).sound;
  const track = sound === null ? null : record(sound).media;
  for (const entry of list(files, mostShots + 1)) {
    const { id, name, type, size } = record(entry);
    const old = text(id, 200);
    check(!ids.has(old));
    const fresh = newId();
    ids.set(old, fresh);
    kept.set(fresh, { file: take(size, text(name, longestName), text(type, 200)), kind: old === track ? "audio" : "image" });
  }
  const read = readFilm(film, (name) => {
    const id = ids.get(name);
    check(id);
    return id;
  });
  return { film: read, files: kept };
}

/** The first version: up to 16 shots, five camera moves, one look for all of them. */
function readFirst({ shots, format, look, images, sound }: Record<string, unknown>, take: Take): Opened {
  const files: Opened["files"] = new Map();
  const ids = list(images, 16).map((entry, index) => {
    const { size, type } = record(entry);
    const id = newId();
    files.set(id, { file: take(size, `screen-${index}`, text(type, 200)), kind: "image" });
    return id;
  });
  const { theme, frame, movement, transition, blendTime, brand } = record(look);
  const read = list(shots, 16).map((entry): Shot => {
    const { name, headline, motion, duration, sample, image } = record(entry);
    return {
      id: newId(),
      picture: image === undefined ? { sample: whole(sample, 0, 2) } : { media: ids[whole(image, 0, ids.length - 1)] },
      name: text(name, longestName),
      text: text(headline, 65),
      style: "Clean",
      place: "Above",
      // The first version called it "Pan right" when the camera went left.
      camera: { move: motion === "Pan right" ? "Pan left" : oneOf(motion, moves) },
      seconds: number(duration, 1, 12),
    };
  });
  check(read.length);
  let track: Film["sound"] = null;
  if (sound) {
    const { name, size, volume, start } = record(sound);
    const id = newId();
    files.set(id, { file: take(size, text(name, longestName), ""), kind: "audio" });
    track = { media: id, name: text(name, longestName), volume: number(volume, 0, 100), start: number(start, 0, longestTrack), fade: true };
  }
  const film: Film = {
    title: "",
    shots: read,
    format: oneOf(format, formats),
    look: { backdrop: oneOf(theme, backdropNames), frame: oneOf(frame, frames), energy: number(movement, 0, 100), transition: oneOf(transition, transitions), blend: number(blendTime, 0.1, 1), brand: text(brand, longestBrand) },
    sound: track,
  };
  return { film, files };
}
