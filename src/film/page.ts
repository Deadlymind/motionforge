// A picture that is longer than a screen, such as the whole of a website. Shown
// at once it would be a thin stripe, so it is seen through a window, and the
// page moves up behind it.
import { type Camera, clamp, type Frame, mix, type Page, type Part, tidy } from "./types";

/** From the top of the page to its end. */
export const wholePage: Page = { from: 0, to: 1 };

/**
 * What to make of a picture of this size. No phone is more than two and a half
 * times as tall as it is wide, so what is longer is a page. That of a phone is
 * known by its width: up to 1242 pixels, or 1284 to 1320 on the largest ones.
 * Computers have 1280, 1366 and more.
 */
export function kindOf({ width, height }: { width: number; height: number }): { tall: boolean; long: boolean } {
  const long = height > width * 2.5;
  const phone = width < 1250 || (width > 1280 && width < 1340);
  return { long, tall: long ? phone : height > width * 1.25 };
}

/** The shape of the window, width by height. A phone has its own, any other window takes the shape of its room. */
export const windowIn = (room: { width: number; height: number }, frame: Frame): number => (frame === "Phone" ? 9 / 19.5 : clamp(room.width / room.height, 0.8, 1.6));

const gentle = (t: number): number => 0.5 - 0.5 * Math.cos(Math.PI * t);

/**
 * Where the page stands after this share of the shot, 0 to 1. It rests a moment
 * at both ends. When the camera is aimed, the page has to be there before the
 * pointer clicks.
 */
export function pageAt({ from, to, part }: Page, camera: Camera, progress: number): number {
  const [start, end] = part ?? [0, 1];
  const [sets, rests] = camera.move === "Aimed" ? [0.02, 0.46] : [0.08, 0.92];
  return mix(from, to, gentle(clamp((mix(start, end, clamp(progress)) - sets) / (rests - sets))));
}

/** The same way without a memory of having been split. */
export const pageEnds = (page: Page, camera: Camera): Page => ({ from: tidy(pageAt(page, camera, 0)), to: tidy(pageAt(page, camera, 1)) });

/** Cuts the way of a camera or a page in two, so that nobody sees the cut. */
export function splitPath<T extends Part>(path: T, progress: number): [T, T] {
  const [start, end] = path.part ?? [0, 1];
  const middle = mix(start, end, progress);
  const first: Part = { part: [start, middle] };
  const second: Part = { part: [middle, end] };
  return [
    { ...path, ...first },
    { ...path, ...second },
  ];
}
