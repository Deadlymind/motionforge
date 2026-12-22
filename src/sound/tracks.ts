"use client";
// Soundtracks ready to play: the decoded sound, its outline and its beats.
// Each is prepared once, however often it is asked for.
import { MediaError } from "@/film/media-error";
import type { Rhythm } from "./beat";
import { songLength } from "./song";
import type { Answer, Ask, Order, Studied } from "./worker";

export type Track = { buffer: AudioBuffer; peaks: Float32Array; rhythm: Rhythm };

const largestSound = 65 * 1024 * 1024;
const longestSound = 600;
const rate = 44_100;

let worker: Worker | undefined;
let count = 0;
const waiting = new Map<number, { resolve: (answer: Answer) => void; reject: (error: Error) => void }>();

function ask(order: Order, transfer: Transferable[] = []): Promise<Answer> {
  if (!worker) {
    worker = new Worker(new URL("./worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = ({ data }: MessageEvent<Answer>) => {
      waiting.get(data.id)?.resolve(data);
      waiting.delete(data.id);
    };
    worker.onerror = () => {
      for (const { reject } of waiting.values()) reject(new Error("The sound worker stopped."));
      waiting.clear();
      worker?.terminate();
      worker = undefined;
    };
  }
  const id = ++count;
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker?.postMessage({ ...order, id } satisfies Ask, transfer);
  });
}

function read(answer: Answer): Studied {
  if ("failed" in answer) throw new Error(answer.failed);
  return answer.studied;
}

function bufferOf(channels: Float32Array<ArrayBuffer>[]): AudioBuffer {
  const buffer = new AudioBuffer({ length: channels[0].length, numberOfChannels: channels.length, sampleRate: rate });
  channels.forEach((channel, index) => {
    buffer.copyToChannel(channel, index);
  });
  return buffer;
}

let builtIn: Promise<Track> | undefined;
export function builtInTrack(): Promise<Track> {
  builtIn ??= ask({ kind: "song", rate })
    .then((answer) => ({ ...read(answer), buffer: bufferOf(answer.channels ?? []) }));
  builtIn.catch(() => {
    builtIn = undefined;
  });
  return builtIn;
}
export const builtInLength = songLength;

const opened = new WeakMap<Blob, Promise<Track>>();
/** Decodes a sound file and studies it. */
export function openTrack(file: Blob): Promise<Track> {
  const known = opened.get(file);
  if (known) return known;
  const track = (async (): Promise<Track> => {
    if (file.size > largestSound) throw new MediaError("Choose a file smaller than 65 MB.");
    let buffer: AudioBuffer;
    try {
      buffer = await new OfflineAudioContext(2, 1, rate).decodeAudioData(await file.arrayBuffer());
    } catch {
      throw new MediaError("This browser cannot read that sound file. Try an MP3, M4A or WAV file.");
    }
    if (buffer.duration < 0.1 || buffer.duration > longestSound) throw new MediaError("Choose audio between 0.1 and 600 seconds long.");
    const channels = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, (_, index) => buffer.getChannelData(index).slice());
    const { peaks, rhythm } = read(
      await ask(
        { kind: "study", channels, rate: buffer.sampleRate },
        channels.map((channel) => channel.buffer),
      ),
    );
    return { buffer, peaks, rhythm };
  })();
  opened.set(file, track);
  track.catch(() => opened.delete(file));
  return track;
}
