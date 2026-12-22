"use client";
// The way out for browsers without a video encoder that pages can use: the film
// plays once and is recorded. It takes as long as the film and needs the tab
// to stay in front, so it waits while the tab is hidden.
import { MediaError } from "@/film/media-error";
import { paintFilm, type Supplies } from "@/film/paint";
import { lengthOf } from "@/film/schedule";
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

type Job = { film: Film; supplies: Supplies; library: Library; track: AudioBuffer | null; preset: Preset; signal: AbortSignal; onProgress: (progress: Progress) => void };

export async function recordFilm({ film, supplies, library, track, preset, signal, onProgress }: Job): Promise<Rendered> {
  const type = recordingType();
  if (!type) throw new MediaError("This browser can neither encode nor record video. Save the project and open it in another browser.");
  const { width, height } = sizeFor(film.format, preset.side);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext("2d", { alpha: false });
  if (!c) throw new MediaError("This browser has no memory left for a video of this size. Try a smaller one.");
  await library.ready(film.shots.length > 12 ? mediaOf({ ...film, shots: film.shots.slice(0, 12) }) : mediaOf(film));

  const length = lengthOf(film.shots);
  const context = new AudioContext();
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
        const time = Math.max(0, context.currentTime - start);
        paintFilm(c, width, height, Math.min(time, length), film, supplies);
        onProgress({ done: Math.min(time, length), total: length });
        if (time >= length) {
          if (recorder.state !== "inactive") recorder.stop();
          return;
        }
        request = requestAnimationFrame(frame);
      };
      request = requestAnimationFrame(frame);
    });
    const blob = new Blob(parts, { type: type.split(";")[0] });
    if (!blob.size) throw new MediaError("The browser returned an empty file. Try another format.");
    return { blob, width, height, sound: sounds ? (type.includes("mp4a") ? "aac" : "opus") : null, soundMissing: false };
  } finally {
    voice?.stop();
    for (const one of stream.getTracks()) one.stop();
    void context.close().catch(() => undefined);
    canvas.width = 0;
  }
}
