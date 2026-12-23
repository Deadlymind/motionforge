"use client";
// One export at a time. It goes on when its dialog is closed.
import { useCallback, useEffect, useRef, useState } from "react";
import { explain, MediaError } from "@/film/media-error";
import { paintFilm, type Supplies } from "@/film/paint";
import type { Film } from "@/film/types";
import { t } from "@/i18n";
import { fileName, picture, save, toast } from "@/kit";
import { type Library, mediaOf } from "@/player/library";
import { type Container, type Preset, sizeFor } from "./presets";
import { type Rendered, wasStopped } from "./render";

export type Order = { film: Film; supplies: Supplies; library: Library; container: Container; preset: Preset; /** Play and record, because this browser cannot encode. */ record: boolean; /** True while the window of the export is open. It says by itself that the file is saved. */ watched: () => boolean };
export type Job =
  | { state: "idle" }
  | { state: "working"; share: number; /** Seconds, once it can be told. */ left: number | null; film: Film }
  | { state: "done"; name: string; result: Rendered; /** How long it took. */ seconds: number; film: Film }
  | { state: "failed"; why: string };

const nameOf = (film: Film, ending: string): string => fileName(film.title || film.shots.find((shot) => shot.text.trim())?.text || "motionforge", ending, "motionforge");

export function useExport() {
  const [job, setJob] = useState<Job>({ state: "idle" });
  const running = useRef<AbortController | null>(null);

  const start = useCallback(async (order: Order) => {
    if (running.current) return;
    const control = new AbortController();
    running.current = control;
    const { film, library } = order;
    setJob({ state: "working", share: 0, left: null, film });
    const started = performance.now();
    let told = 0;
    let context: AudioContext | undefined;
    const onProgress = ({ done, total }: { done: number; total: number }) => {
      const now = performance.now();
      if (now - told < 90 && done < total) return;
      told = now;
      const spent = (now - started) / 1000;
      setJob({ state: "working", share: done / total, left: spent > 1.2 && done ? (spent / done) * (total - done) : null, film });
    };
    try {
      if (order.record) {
        // Made here, during the click: later, some browsers would not let it run any more.
        context = new AudioContext();
        void context.resume().catch(() => undefined);
      }
      const missing = mediaOf({ ...film, sound: null }).some((id) => !library.has(id));
      if (missing) throw new MediaError("A picture of this film is missing. Replace it, then export.");
      // Someone quick may be here before the music has been read.
      const track = film.sound?.volume ? (await library.track(film.sound.media)).buffer : null;
      control.signal.throwIfAborted();
      const rest = { ...order, track, signal: control.signal, onProgress };
      const result = context ? await (await import("./record")).recordFilm({ ...rest, context }) : await (await import("./render")).renderFilm(rest);
      const name = nameOf(film, result.blob.type.endsWith("webm") ? "webm" : "mp4");
      save(result.blob, name, { quiet: order.watched() });
      setJob({ state: "done", name, result, seconds: (performance.now() - started) / 1000, film });
      if (result.soundMissing) toast.error(t("The video has no sound."), { description: t("This browser cannot encode sound. Chrome, Edge and Safari can.") });
    } catch (error) {
      if (wasStopped(error)) setJob({ state: "idle" });
      else {
        const why = explain(error, "The video could not be made. Try a smaller size or the other format.");
        setJob({ state: "failed", why });
        // The window of the export would say it, but nobody is looking at it.
        if (!order.watched()) toast.error(t(why), { id: "export", duration: 15_000 });
      }
    } finally {
      running.current = null;
      void context?.close().catch(() => undefined);
    }
  }, []);

  const cancel = useCallback(() => running.current?.abort(), []);
  const forget = useCallback(() => setJob((now) => (now.state === "working" ? now : { state: "idle" })), []);
  useEffect(() => () => running.current?.abort(), []);

  // Leaving would throw away the minutes already spent.
  const working = job.state === "working";
  useEffect(() => {
    if (!working) return;
    const warn = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [working]);

  return { job, start, cancel, forget };
}

/** One frame of the film as a PNG, in the size of a preset. */
export async function saveFrame(film: Film, time: number, supplies: Supplies, library: Library, side: number): Promise<void> {
  const { width, height } = sizeFor(film.format, side);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext("2d", { alpha: false });
  if (!c) throw new MediaError("This browser has no memory left for a picture of this size.");
  await library.ready(mediaOf({ ...film, sound: null }));
  paintFilm(c, width, height, time, film, supplies);
  try {
    save(await picture(canvas), nameOf(film, "png"));
  } finally {
    canvas.width = 0;
  }
}
