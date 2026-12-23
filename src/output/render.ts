"use client";
// Turns a film into a video file, frame by frame, as fast as this device can.
// It does not have to play in real time, so no frame is lost, and it goes on
// when the tab is in the background.
import { MediaError } from "@/film/media-error";
import { paintFilm, type Supplies } from "@/film/paint";
import { cue, lengthOf, momentOf, startsOf } from "@/film/schedule";
import type { Film } from "@/film/types";
import type { Library } from "@/player/library";
import { renderSound } from "@/sound/mix";
import { bytesOf } from "./bytes";
import { type Codec, codecFor, type Container, type Preset, sizeFor, soundCodecFor } from "./presets";
import type { AudioTrack, Colour, Reel, Sample, VideoTrack } from "./tracks";

export type Progress = { done: number; total: number };
type Job = {
  /** With every text already in the language it is shown in. */
  film: Film;
  supplies: Supplies;
  library: Library | null;
  track: AudioBuffer | null;
  container: Container;
  preset: Preset;
  signal: AbortSignal;
  onProgress: (progress: Progress) => void;
};
export type Rendered = { blob: Blob; width: number; height: number; sound: "aac" | "opus" | null; soundMissing: boolean };

/** Lets the page breathe. Unlike a timer this is not slowed down in a background tab. */
const channel = typeof MessageChannel === "undefined" ? null : new MessageChannel();
const waiting: (() => void)[] = [];
if (channel) channel.port1.onmessage = () => waiting.shift()?.();
const breathe = (): Promise<void> =>
  new Promise((resolve) => {
    if (!channel) {
      setTimeout(resolve, 0);
      return;
    }
    waiting.push(resolve);
    channel.port2.postMessage(0);
  });

const codes = { primaries: { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 }, transfer: { bt709: 1, smpte170m: 6, linear: 8, "iec61966-2-1": 13, pq: 16, hlg: 18 }, matrix: { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, "bt2020-ncl": 9 } } as const;
function colourOf(space: VideoColorSpaceInit | undefined): Colour | undefined {
  if (!space?.primaries || !space.transfer || !space.matrix) return undefined;
  const read = (table: Record<string, number>, name: string): number => table[name] ?? 2;
  return { primaries: read(codes.primaries, space.primaries), transfer: read(codes.transfer, space.transfer), matrix: read(codes.matrix, space.matrix), full: space.fullRange ?? false };
}

/** Collects what an encoder puts out. Finished parts go into blobs, which the browser may keep on disk. */
class Collector {
  samples: Sample[] = [];
  /** When each of them came out. */
  moments: number[] = [];
  #loose: { sample: Sample; data: Uint8Array<ArrayBuffer> }[] = [];
  #bytes = 0;
  add(chunk: EncodedVideoChunk | EncodedAudioChunk, duration: number, key = chunk.type === "key"): void {
    const data = new Uint8Array(chunk.byteLength);
    chunk.copyTo(data);
    const sample: Sample = { data, size: data.length, timestamp: chunk.timestamp, duration: chunk.duration || duration, key };
    this.samples.push(sample);
    this.moments.push(performance.now());
    this.#loose.push({ sample, data });
    this.#bytes += data.length;
    if (this.#bytes > 24_000_000) this.#settle();
  }
  #settle(): void {
    const blob = new Blob(this.#loose.map(({ data }) => data));
    let at = 0;
    for (const { sample } of this.#loose) {
      sample.data = blob.slice(at, at + sample.size);
      at += sample.size;
    }
    this.#loose = [];
    this.#bytes = 0;
  }
}

const stopped = (): DOMException => new DOMException("The export was cancelled.", "AbortError");
export const wasStopped = (error: unknown): boolean => error instanceof DOMException && error.name === "AbortError";

/** The pictures that a moment of the film needs, with those of the shot before for the transition. */
function picturesAt(film: Film, time: number): string[] {
  const { index } = cue(film.shots, time);
  return film.shots.slice(Math.max(0, index - 1), index + 1).flatMap(({ picture }) => (picture && "media" in picture ? [picture.media] : []));
}

/** Encodes the frames at these times. Used for the whole film, and for a few frames to find out how long it will take. */
export async function encodeFrames(job: Omit<Job, "container" | "preset" | "track" | "onProgress"> & { codec: Codec; rate: number; onProgress?: (progress: Progress) => void }, frames: readonly number[], isKey: (position: number) => boolean): Promise<Pick<VideoTrack, "setup" | "colour" | "samples"> & { moments: number[] }> {
  const { film, supplies, library, signal, codec, rate, onProgress } = job;
  const { width, height } = codec.config;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const c = canvas.getContext("2d", { alpha: false });
  if (!c) throw new MediaError("This browser has no memory left for a video of this size. Try a smaller one.");
  const starts = startsOf(film.shots);
  const collector = new Collector();
  let setup: Uint8Array<ArrayBuffer> | undefined;
  let colour: Colour | undefined;
  let failure: unknown;
  const encoder = new VideoEncoder({
    output: (chunk, metadata) => {
      const config = metadata?.decoderConfig;
      if (config?.description && !setup) setup = bytesOf(config.description);
      if (config?.colorSpace && !colour) colour = colourOf(config.colorSpace);
      collector.add(chunk, 1_000_000 / rate);
    },
    error: (error) => {
      failure = error;
    },
  });
  try {
    encoder.configure(codec.config);
    let rested = performance.now();
    for (let position = 0; position < frames.length; position += 1) {
      if (signal.aborted) throw stopped();
      if (failure) throw failure;
      const time = momentOf(starts, frames[position], rate);
      if (library) await library.ready(picturesAt(film, time));
      paintFilm(c, width, height, time, film, supplies);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((position * 1_000_000) / rate), duration: Math.round(1_000_000 / rate), alpha: "discard" });
      try {
        encoder.encode(frame, { keyFrame: isKey(position) });
      } finally {
        frame.close();
      }
      onProgress?.({ done: position + 1, total: frames.length });
      // Not more than a few frames ahead of the encoder, and never long without a pause for the page.
      while (encoder.encodeQueueSize > 6 && !failure && !signal.aborted) await breathe();
      if (performance.now() - rested > 12) {
        await breathe();
        rested = performance.now();
      }
    }
    await encoder.flush();
    if (failure) throw failure;
    return { setup, colour, samples: collector.samples, moments: collector.moments };
  } catch (error) {
    if (signal.aborted) throw stopped();
    throw error;
  } finally {
    if (encoder.state !== "closed") encoder.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}

/**
 * Seconds of sound that are rendered at once. Twenty minutes in one piece would fill half a gigabyte.
 * The parts begin at whole seconds, where every sample rate has a whole sample, so nobody hears a seam.
 */
const stretch = 30;

async function encodeSound(film: Film, track: AudioBuffer, container: Container, signal: AbortSignal): Promise<AudioTrack | null> {
  if (!film.sound || film.sound.volume === 0) return null;
  const codec = await soundCodecFor(container);
  if (!codec) return null;
  const { sampleRate: rate, numberOfChannels: channels, bitrate = 160_000 } = codec.config;
  const length = lengthOf(film.shots);
  const collector = new Collector();
  let setup: Uint8Array<ArrayBuffer> | undefined;
  let failure: unknown;
  const encoder = new AudioEncoder({
    output: (chunk, metadata) => {
      const description = metadata?.decoderConfig?.description;
      if (description && !setup) setup = bytesOf(description);
      collector.add(chunk, codec.name === "aac" ? (1024 / rate) * 1e6 : 20_000, true);
    },
    error: (error) => {
      failure = error;
    },
  });
  try {
    encoder.configure(codec.config);
    const portion = rate / 2;
    for (let from = 0; from < length; from += stretch) {
      const mix = await renderSound(track, film.sound, length, rate, from, Math.min(length, from + stretch));
      for (let at = 0; at < mix.length; at += portion) {
        if (signal.aborted) throw stopped();
        if (failure) throw failure;
        const count = Math.min(portion, mix.length - at);
        const data = new Float32Array(count * channels);
        for (let channelIndex = 0; channelIndex < channels; channelIndex += 1) mix.copyFromChannel(data.subarray(channelIndex * count, (channelIndex + 1) * count), channelIndex, at);
        const piece = new AudioData({ format: "f32-planar", sampleRate: rate, numberOfFrames: count, numberOfChannels: channels, timestamp: Math.round((from + at / rate) * 1e6), data });
        encoder.encode(piece);
        piece.close();
        while (encoder.encodeQueueSize > 8 && !failure && !signal.aborted) await breathe();
      }
    }
    await encoder.flush();
    if (failure) throw failure;
  } finally {
    if (encoder.state !== "closed") encoder.close();
  }
  return { codec: codec.name, channels, rate, setup, bitrate, samples: collector.samples };
}

export async function renderFilm({ film, supplies, library, track, container, preset, signal, onProgress }: Job): Promise<Rendered> {
  const { width, height } = sizeFor(film.format, preset.side);
  const codec = await codecFor(container, width, height, preset.rate);
  if (!codec) throw new MediaError("This browser cannot make a video of this size. Try a smaller one, or the other format.");
  const audio = track ? await encodeSound(film, track, container, signal) : null;
  const total = Math.max(1, Math.round(lengthOf(film.shots) * preset.rate));
  const frames = Array.from({ length: total }, (_, index) => index);
  const every = preset.rate * 4;
  const { setup, colour, samples } = await encodeFrames({ film, supplies, library, signal, codec, rate: preset.rate, onProgress }, frames, (position) => position % every === 0);
  const reel: Reel = { video: { codec: codec.name, codecString: codec.config.codec, width, height, rate: preset.rate, setup, colour, samples }, audio: audio ?? undefined };
  const { writeMp4 } = container === "mp4" ? await import("./mp4") : { writeMp4: null };
  const blob = writeMp4 ? writeMp4(reel) : (await import("./webm")).writeWebm(reel);
  if (!blob.size || !samples.length) throw new MediaError("The browser returned an empty file. Try another format.");
  return { blob, width, height, sound: audio?.codec ?? null, soundMissing: !!track && !!film.sound && film.sound.volume > 0 && !audio };
}
