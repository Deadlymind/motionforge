// Everything about sound that takes longer than a blink, away from the page.
import { findRhythm, type Rhythm } from "./beat";
import { peaksOf } from "./peaks";
import { makeSong } from "./song";

export type Order = { kind: "song"; rate: number } | { kind: "study"; channels: Float32Array<ArrayBuffer>[]; rate: number };
export type Ask = Order & { id: number };
export type Studied = { peaks: Float32Array<ArrayBuffer>; rhythm: Rhythm };
export type Answer = { id: number; channels?: Float32Array<ArrayBuffer>[] } & ({ studied: Studied } | { failed: string });

function mono(channels: readonly Float32Array[]): Float32Array {
  if (channels.length === 1) return channels[0];
  const out = new Float32Array(channels[0].length);
  for (const channel of channels) for (let index = 0; index < out.length; index += 1) out[index] += channel[index] / channels.length;
  return out;
}

self.onmessage = ({ data }: MessageEvent<Ask>) => {
  const answer = (message: Answer, transfer: Transferable[]) => self.postMessage(message, { transfer });
  try {
    const channels = data.kind === "song" ? makeSong(data.rate) : data.channels;
    const studied = { peaks: peaksOf(channels, data.rate), rhythm: findRhythm(mono(channels), data.rate) };
    if (data.kind === "song") answer({ id: data.id, channels, studied }, [studied.peaks.buffer, ...channels.map((channel) => channel.buffer)]);
    else answer({ id: data.id, studied }, [studied.peaks.buffer]);
  } catch (error) {
    answer({ id: data.id, failed: error instanceof Error ? error.message : "unknown" }, []);
  }
};
