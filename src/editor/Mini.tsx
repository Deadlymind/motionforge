"use client";
// A small frame of the film with one thing changed. Choices in the editor are
// pictures of the shot they would make, not names in a list.
import { useEffect, useRef, useState } from "react";
import { ratioOf } from "@/film/layout";
import { type PaintOptions, paintFilm, type Supplies } from "@/film/paint";
import type { Film } from "@/film/types";
import { later } from "@/player/Strip";

type Props = {
  film: Film;
  /** The moment to show at rest. */
  time: number;
  supplies: Supplies | null;
  height: number;
  /** While the choice is pointed at, this stretch of the film runs in it. */
  runs?: readonly [from: number, to: number];
  /** At rest, show the picture without the camera. */
  flat?: boolean;
};

export function Mini({ film, time, supplies, height, runs, flat = false }: Props) {
  const place = useRef<HTMLCanvasElement>(null);
  const [running, setRunning] = useState(false);
  const width = Math.round(height * ratioOf(film.format));
  const [from, to] = runs ?? [0, 0];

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

  return (
    <canvas
      ref={place}
      className="mini"
      style={{ aspectRatio: `${width} / ${height}` }}
      aria-hidden="true"
      onPointerEnter={(event) => {
        if (runs && event.pointerType === "mouse" && !matchMedia("(prefers-reduced-motion: reduce)").matches) setRunning(true);
      }}
      onPointerLeave={() => setRunning(false)}
    />
  );
}
