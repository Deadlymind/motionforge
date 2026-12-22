"use client";
import { memo, useEffect, useRef } from "react";
import { ratioOf } from "@/film/layout";
import { paintFilm, type Supplies } from "@/film/paint";
import type { Film, Shot } from "@/film/types";

/** Work that can wait a little, done in small portions so that nothing else has to wait for it. */
const queue: (() => void)[] = [];
let running = 0;
function work(): void {
  running = 0;
  const end = performance.now() + 7;
  while (queue.length && performance.now() < end) queue.shift()?.();
  if (queue.length) running = requestAnimationFrame(work);
}
export function later(task: () => void): () => void {
  queue.push(task);
  if (!running) running = requestAnimationFrame(work);
  return () => {
    const at = queue.indexOf(task);
    if (at >= 0) queue.splice(at, 1);
  };
}

const mostCells = 48;

type Props = { shot: Shot; look: Film["look"]; format: Film["format"]; supplies: Supplies | null; width: number; height: number };

/** The shot as a strip of frames: what each part of the clip looks like when the playhead is over it. */
export const Strip = memo(function Strip({ shot, look, format, supplies, width, height }: Props) {
  const place = useRef<HTMLCanvasElement>(null);
  const cell = height * ratioOf(format);
  const cells = Math.min(mostCells, Math.max(1, Math.ceil(width / cell)));
  // While a clip is being trimmed, only a new cell is worth painting again.
  const drawn = Math.ceil(cells * cell);
  const portion = Math.max(1, Math.round(width / 12));

  useEffect(() => {
    const canvas = place.current;
    const c = canvas?.getContext("2d");
    if (!canvas || !c || !supplies) return;
    const dense = Math.min(window.devicePixelRatio || 1, 2);
    const size = { width: Math.round(drawn * dense), height: Math.round(height * dense) };
    if (canvas.width !== size.width || canvas.height !== size.height) {
      canvas.width = size.width;
      canvas.height = size.height;
    }
    // The headline has a track of its own. A title card has nothing else to show.
    const bare: Shot = shot.picture ? { ...shot, text: "", textKey: undefined } : shot;
    const film: Film = { title: "", format, look: { ...look, brand: "" }, sound: null, shots: [bare] };
    const small: Supplies = { ...supplies, picture: supplies.small ?? supplies.picture };
    const wide = portion * 12;
    const stops = Array.from({ length: cells }, (_, index) =>
      later(() => {
        // The frame in the middle of the cell, but never the very first moments: they are all transition.
        const time = Math.min(shot.seconds, Math.max(0.3 * shot.seconds * (cells === 1 ? 2 : 0), (((index + 0.5) * cell) / Math.max(wide, cell)) * shot.seconds));
        c.save();
        c.beginPath();
        c.rect(Math.round(index * cell * dense), 0, Math.ceil(cell * dense), size.height);
        c.clip();
        c.translate(Math.round(index * cell * dense), 0);
        paintFilm(c, cell * dense, size.height, time, film, small);
        c.restore();
      }),
    );
    return () => {
      for (const stop of stops) stop();
    };
  }, [shot, look, format, supplies, cells, cell, drawn, height, portion]);

  // A clip that is shorter than one frame shows the middle of it.
  return <canvas ref={place} className="tl-strip" style={{ width: drawn, height, marginLeft: cells === 1 ? Math.min(0, (width - drawn) / 2) : 0 }} />;
});
