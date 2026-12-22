"use client";
import { useEffect, useMemo, useRef } from "react";
import { ratioOf } from "@/film/layout";
import { type PaintOptions, paintFilm, showpiece } from "@/film/paint";
import { presented, sampleFilm } from "@/film/sample";
import type { Film } from "@/film/types";
import { useLocale } from "@/use-locale";
import { useSupplies } from "./use-player";

type Props = {
  /** The shot of the sample film to show, by its id, and what to change about the film first. */
  shot: string;
  change?: (film: Film) => Film;
  label: string;
  className?: string;
  options?: PaintOptions;
};

/** One frame of the sample film, painted by the real engine. */
export function Still({ shot, change, label, className, options }: Props) {
  const language = useLocale();
  const place = useRef<HTMLCanvasElement>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: the words and the direction follow the language
  const film = useMemo(() => {
    const sample = presented(sampleFilm());
    return change ? change(sample) : sample;
  }, [change, language]);
  const supplies = useSupplies(film.shots);
  useEffect(() => {
    const canvas = place.current;
    const c = canvas?.getContext("2d");
    if (!canvas || !c || !supplies) return;
    const index = Math.max(0, film.shots.findIndex(({ id }) => id === shot));
    const size = new ResizeObserver(() => {
      const dense = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.max(2, Math.round(canvas.clientWidth * dense));
      canvas.height = Math.max(2, Math.round(canvas.clientHeight * dense));
      paintFilm(c, canvas.width, canvas.height, showpiece(film, index), film, supplies, options);
    });
    size.observe(canvas);
    return () => size.disconnect();
  }, [film, supplies, shot, options]);
  return <canvas ref={place} className={className} role="img" aria-label={label} style={{ aspectRatio: String(ratioOf(film.format)) }} />;
}
