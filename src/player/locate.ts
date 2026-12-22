// What lies under a point of the screen: the headline, or a spot of the picture.
import { lookAt, pointAt } from "@/film/camera";
import { type Layout, ratioOf } from "@/film/layout";
import { layoutFor, type Supplies } from "@/film/paint";
import { pageAt } from "@/film/page";
import { cue } from "@/film/schedule";
import type { Aim, Film, Spot } from "@/film/types";

let ruler: CanvasRenderingContext2D | null = null;
/** Where everything of a shot stands, for a frame of this shape. */
export function layoutOn(film: Film, index: number, supplies: Supplies | null, ratio = ratioOf(film.format)): Layout | null {
  if (!supplies) return null;
  ruler ??= document.createElement("canvas").getContext("2d");
  return ruler && layoutFor(ruler, film, film.shots[index], ratio, supplies);
}

export type Part = "picture" | "text" | null;
/** `at` counts in units of the layout. The spot is a point of the picture. */
export function partUnder(layout: Layout, pictured: boolean, look: Aim, at: Spot): { part: Part; spot: Spot } {
  const words = layout.text?.box;
  if (words && at.x > words.x - 14 && at.x < words.x + words.width + 14 && at.y > words.y - 14 && at.y < words.y + words.height + 14) return { part: "text", spot: at };
  if (!pictured) return { part: null, spot: at };
  const spot = pointAt(layout, look, at);
  return { part: spot.x >= 0 && spot.x <= 1 && spot.y >= 0 && spot.y <= 1 ? "picture" : null, spot };
}

/** Where the page stands behind its window at a moment of the film. Undefined when the whole picture is seen. */
export function pageNow(film: Film, time: number): number | undefined {
  const { index, progress } = cue(film.shots, time);
  const { page, camera } = film.shots[index];
  return page && pageAt(page, camera, progress);
}

/** How the camera looks at the picture at a moment of the film. */
export function lookNow(film: Film, layout: Layout, time: number): Aim {
  const { index, progress } = cue(film.shots, time);
  return lookAt(film.shots[index].camera, film.look.energy, progress, layout);
}
