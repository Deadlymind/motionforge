"use client";
import { useEffect, useRef } from "react";
import { type PaintOptions, paintFilm, type Supplies } from "@/film/paint";
import type { Film } from "@/film/types";
import type { Player } from "./player";

/** More dots than this cannot be told apart on a preview, but cost time. */
const mostPixels = 2_600_000;

/** At most as long as the canvas, and all of it when only the rounding of its size is in the way. */
const snug = (wanted: number, most: number): number => (wanted > most - 2 ? most : wanted);

type Props = {
  player: Player;
  film: Film;
  supplies: Supplies | null;
  /** Says what is shown to people who cannot see it. */
  label: string;
  className?: string;
  /** Width by height of the frame at a moment, when it is not the shape of the canvas itself. */
  shapeAt?: (time: number) => number;
  /** The moment to show, when it is not the time of the player. */
  timeAt?: (time: number) => number;
  options?: PaintOptions;
};

/** A canvas that shows the film at the time of the player. It moves only while someone can see it, but it is never blank. */
export function Screen({ player, film, supplies, label, className, shapeAt, timeAt, options }: Props) {
  const place = useRef<HTMLCanvasElement>(null);
  const latest = useRef({ film, supplies, shapeAt, timeAt, options });
  const draw = useRef<() => void>(() => undefined);

  useEffect(() => {
    latest.current = { film, supplies, shapeAt, timeAt, options };
    draw.current();
  });

  useEffect(() => {
    const canvas = place.current;
    const c = canvas?.getContext("2d");
    if (!canvas || !c) return;
    let visible = true;
    let box = { width: 0, height: 0 };
    // When a device is too slow for every dot, it gets fewer of them while the film runs.
    let quality = 1;
    let cost = 0;

    let waiting = 0;
    /** Off screen one picture is enough, and it can wait until the browser has nothing better to do. */
    const change = () => {
      if (visible) paint();
      else if (!waiting) {
        const later = window.requestIdleCallback ?? ((run: () => void) => window.setTimeout(run, 60));
        waiting = later(() => {
          waiting = 0;
          paint();
        });
      }
    };
    const tick = () => {
      if (visible) paint();
    };

    const paint = () => {
      const { film, supplies, shapeAt, timeAt, options } = latest.current;
      if (!supplies || !box.width || !film.shots.length) return;
      const dense = Math.min(window.devicePixelRatio || 1, 2);
      const full = box.width * box.height * dense * dense;
      const scale = dense * Math.min(1, Math.sqrt(mostPixels / full)) * (player.playing ? quality : 1);
      const width = Math.max(2, Math.round(box.width * scale));
      const height = Math.max(2, Math.round(box.height * scale));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const time = timeAt ? timeAt(player.time) : player.time;
      const started = performance.now();
      if (shapeAt) {
        const ratio = shapeAt(time);
        const wide = snug(height * ratio, width);
        const tall = snug(width / ratio, height);
        c.clearRect(0, 0, width, height);
        c.save();
        c.translate((width - wide) / 2, (height - tall) / 2);
        paintFilm(c, wide, tall, time, film, supplies, options);
        c.restore();
      } else paintFilm(c, width, height, time, film, supplies, options);
      canvas.dataset.painted = "";
      if (!player.playing) return;
      cost = cost * 0.9 + (performance.now() - started) * 0.1;
      if (cost > 18 && quality > 0.45) {
        quality *= 0.8;
        cost = 8;
      } else if (cost < 6 && quality < 1) {
        // It was only busy for a while, for example with an export.
        quality = Math.min(1, quality * 1.12);
        cost = 10;
      }
    };
    draw.current = change;

    const size = new ResizeObserver(([entry]) => {
      box = { width: entry.contentRect.width, height: entry.contentRect.height };
      change();
    });
    size.observe(canvas);
    const sight = new IntersectionObserver(
      (entries) => {
        visible = entries[entries.length - 1].isIntersecting;
        tick();
      },
      { rootMargin: "120px" },
    );
    sight.observe(canvas);
    const stop = player.onFrame(tick);
    return () => {
      stop();
      if (waiting) (window.cancelIdleCallback ?? window.clearTimeout)(waiting);
      size.disconnect();
      sight.disconnect();
      draw.current = () => undefined;
    };
  }, [player]);

  return <canvas ref={place} className={className} role="img" aria-label={label} />;
}
