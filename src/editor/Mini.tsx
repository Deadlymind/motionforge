"use client";
// A small frame of the film with one thing changed. Choices in the editor are
// pictures of the shot they would make, not names in a list.
import { useEffect, useRef, useState } from "react";
import { ratioOf } from "@/film/layout";
import { type PaintOptions, paintFilm, type Supplies } from "@/film/paint";
import type { Film, Format } from "@/film/types";
import { later } from "@/player/Strip";

/** How high the choices are: three wide ones share a row, and the others are about as large as that. */
const heights: Record<Format, number> = { "16:9": 58, "1:1": 84, "4:5": 98, "9:16": 116 };
export const heightOf = (format: Format): number => heights[format];
/** The width of a small frame, or nothing for a wide one, which fills its column. */
export const widthOf = (format: Format, height = heights[format]): number | undefined => (ratioOf(format) < 1.2 ? Math.round(height * ratioOf(format)) : undefined);

type Props = {
  film: Film;
  /** The moment to show at rest. */
  time: number;
  supplies: Supplies | null;
  height?: number;
  /** It has its own width, also when it is a wide one. */
  fixed?: boolean;
  /** While the choice is pointed at, this stretch of the film runs in it. */
  runs?: readonly [from: number, to: number];
  /** At rest, show the picture without the camera. */
  flat?: boolean;
};

export function Mini({ film, time, supplies, height = heightOf(film.format), fixed = false, runs, flat = false }: Props) {
  const place = useRef<HTMLCanvasElement>(null);
  const [running, setRunning] = useState(false);
  const width = Math.round(height * ratioOf(film.format));
  const [from, to] = runs ?? [0, 0];
  const moves = to > from;

  // The whole choice can be pointed at, not only its picture.
  useEffect(() => {
    const choice = place.current?.closest("label");
    if (!choice || !moves) return;
    const enter = (event: PointerEvent) => {
      if (event.pointerType === "mouse" && !matchMedia("(prefers-reduced-motion: reduce)").matches) setRunning(true);
    };
    const leave = () => setRunning(false);
    choice.addEventListener("pointerenter", enter);
    choice.addEventListener("pointerleave", leave);
    return () => {
      choice.removeEventListener("pointerenter", enter);
      choice.removeEventListener("pointerleave", leave);
    };
  }, [moves]);

  useEffect(() => {
    const canvas = place.current;
    const c = canvas?.getContext("2d");
    if (!canvas || !c || !supplies) return;
    const small: Supplies = { ...supplies, picture: supplies.small ?? supplies.picture };
    const paint = (at: number, options?: PaintOptions) => {
      const dense = Math.min(window.devicePixelRatio || 1, 2);
      const size = { width: Math.round(width * dense), height: Math.round(height * dense) };
      if (canvas.width !== size.width || canvas.height !== size.height) {
        canvas.width = size.width;
        canvas.height = size.height;
      }
      paintFilm(c, size.width, size.height, at, film, small, options);
    };
    if (!running) return later(() => paint(time, { flat }));
    const started = performance.now();
    let request = 0;
    const frame = () => {
      paint(from + (((performance.now() - started) / 1000) % (to - from)));
      request = requestAnimationFrame(frame);
    };
    frame();
    return () => cancelAnimationFrame(request);
  }, [film, time, supplies, width, height, running, from, to, flat]);

  return <canvas ref={place} className="mini" style={{ aspectRatio: `${width} / ${height}`, width: fixed ? width : widthOf(film.format, height) }} />;
}
