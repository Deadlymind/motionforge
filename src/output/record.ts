"use client";
// The way out for browsers without a video encoder that pages can use: the film
// plays once and is recorded. It takes as long as the film and needs the tab
// to stay in front, so it waits while the tab is hidden.
import { MediaError } from "@/film/media-error";
import { paintFilm, type Supplies } from "@/film/paint";
import { cue, lengthOf } from "@/film/schedule";
import type { Film } from "@/film/types";
import { type Library, mediaOf } from "@/player/library";
import { startSound } from "@/sound/mix";
import { bitrateFor, type Preset, sizeFor } from "./presets";
import type { Progress, Rendered } from "./render";

const types = ["video/mp4;codecs=avc1.42E01E,mp4a.40.2", "video/webm;codecs=vp9,opus", "video/webm;codecs=vp8,opus", "video/webm", "video/mp4"];

export function recordingType(): string | null {
  if (typeof MediaRecorder === "undefined" || typeof HTMLCanvasElement.prototype.captureStream !== "function") return null;
  return types.find((type) => MediaRecorder.isTypeSupported(type)) ?? null;
}

/** The last picture stands still for this long, in seconds, until it and the end of the sound have arrived in the recording. */
const rest = 0.1;

type Job = { film: Film; supplies: Supplies; library: Library; track: AudioBuffer | null; preset: Preset; signal: AbortSignal; onProgress: (progress: Progress) => void; /** The clock of the recording. Some browsers only let it run when it was made during a click. */ context: AudioContext };

export async function recordFilm({ film, supplies, library, track, preset, signal, onProgress, context }: Job): Promise<Rendered> {
  const type = recordingType();
  if (!type) throw new MediaError("This browser can neither encode nor record video. Save the project and open it in another browser.");
  const { width, height } = sizeFor(film.format, preset.side);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext("2d", { alpha: false });
  if (!c) throw new MediaError("This browser has no memory left for a video of this size. Try a smaller one.");
  /** Opens the pictures of this shot and the next ones, so that nobody sees the small copy of one first. If there is no room for all, the nearest stay. */
  const prepare = (index: number) => library.ready(mediaOf({ ...film, sound: null, shots: film.shots.slice(Math.max(0, index - 1), index + 4) }).reverse());
  await prepare(0);

  const length = lengthOf(film.shots);
  let recorded = 0;
  const stream = canvas.captureStream(preset.rate);
  let voice: { stop: () => void } | undefined;
  const parts: Blob[] = [];
  try {
    await context.resume();
    const sounds = !!track && !!film.sound && film.sound.volume > 0;
    const sink = context.createMediaStreamDestination();
    if (sounds) for (const one of sink.stream.getAudioTracks()) stream.addTrack(one);
    const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: bitrateFor(width, height, preset.rate), audioBitsPerSecond: 160_000 });
    paintFilm(c, width, height, 0, film, supplies);
    await new Promise<void>((resolve, reject) => {
      let request = 0;
      let current = 0;
      const begun = context.currentTime;
      const start = context.currentTime + 0.05;
      const finish = (error?: unknown) => {
        cancelAnimationFrame(request);
        document.removeEventListener("visibilitychange", wait);
        signal.removeEventListener("abort", stop);
        if (error) {
          recorder.onstop = null;
          if (recorder.state !== "inactive") recorder.stop();
          reject(error);
        }
      };
      const stop = () => finish(new DOMException("The export was cancelled.", "AbortError"));
      const wait = () => {
        if (document.visibilityState === "hidden") {
          if (recorder.state === "recording") recorder.pause();
          void context.suspend();
        } else {
          void context.resume();
          if (recorder.state === "paused") recorder.resume();
        }
      };
      recorder.ondataavailable = ({ data }) => {
        if (data.size) parts.push(data);
      };
      recorder.onerror = () => finish(new MediaError("Recording failed. Try a smaller size."));
      recorder.onstop = () => {
        finish();
        resolve();
      };
      signal.addEventListener("abort", stop);
      document.addEventListener("visibilitychange", wait);
      recorder.start(1000);
      if (sounds) voice = startSound(context, track, film.sound as NonNullable<Film["sound"]>, length, start, 0, sink);
      const frame = () => {
        const time = context.currentTime - start;
        const shown = Math.min(Math.max(0, time), length);
        const { index } = cue(film.shots, shown);
        if (index !== current) {
          current = index;
          void prepare(index).catch(() => undefined);
        }
        paintFilm(c, width, height, shown, film, supplies);
        onProgress({ done: shown, total: length });
        if (time >= length + rest) {
          recorded = context.currentTime - begun;
          if (recorder.state !== "inactive") recorder.stop();
          return;
        }
        request = requestAnimationFrame(frame);
      };
      request = requestAnimationFrame(frame);
    });
    const [kind] = type.split(";");
    const raw = new Blob(parts, { type: kind });
    if (!raw.size) throw new MediaError("The browser returned an empty file. Try another format.");
    const blob = kind === "video/webm" ? await (await import("./webm")).withLength(raw, recorded) : raw;
    return { blob, width, height, sound: sounds ? (type.includes("mp4a") ? "aac" : "opus") : null, soundMissing: false };
  } finally {
    voice?.stop();
    for (const one of stream.getTracks()) one.stop();
    canvas.width = 0;
  }
}
