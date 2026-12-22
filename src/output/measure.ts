"use client";
// How long an export will take on this device, and how large the file will be.
// Not a rule of thumb: a few real frames of the film are encoded and measured.
// An encoder that finds it has room to spare spends it on sharper pictures, so
// the size has a lower end, from the test, and an upper end, from its budget.
import type { Supplies } from "@/film/paint";
import { lengthOf } from "@/film/schedule";
import type { Film } from "@/film/types";
import type { Library } from "@/player/library";
import { codecFor, type Container, type Preset, sizeFor, soundCodecFor } from "./presets";
import { encodeFrames } from "./render";

export type Estimate = { least: number; most: number; seconds: number };

/** Three stretches of a few neighbouring frames: neighbours are what a video codec saves most on. */
const places = [0.12, 0.45, 0.8];
const stretch = 5;

export async function measure(film: Film, supplies: Supplies, library: Library | null, container: Container, preset: Preset, withSound: boolean, signal: AbortSignal): Promise<Estimate | null> {
  const { width, height } = sizeFor(film.format, preset.side);
  const codec = await codecFor(container, width, height, preset.rate);
  if (!codec) return null;
  const total = Math.max(1, Math.round(lengthOf(film.shots) * preset.rate));
  const frames = places.flatMap((place) => Array.from({ length: stretch }, (_, index) => Math.min(total - 1, Math.floor(place * total) + index)));
  const started = performance.now();
  const { samples } = await encodeFrames({ film, supplies, library, signal, codec, rate: preset.rate }, frames, (position) => position % stretch === 0);
  const each = (performance.now() - started) / frames.length;
  const mean = (list: readonly number[]): number => (list.length ? list.reduce((sum, value) => sum + value, 0) / list.length : 0);
  const key = mean(samples.filter((sample) => sample.key).map((sample) => sample.size));
  const other = mean(samples.filter((sample) => !sample.key).map((sample) => sample.size));
  const keys = Math.ceil(total / (preset.rate * 4));
  const length = lengthOf(film.shots);
  const sound = withSound && film.sound ? (await soundCodecFor(container))?.config.bitrate : undefined;
  const budget = ((codec.config.bitrate ?? 0) * length) / 8;
  const heard = ((sound ?? 0) * length) / 8;
  return { least: Math.min(keys * key + (total - keys) * other, budget) + heard, most: budget + heard, seconds: (each * total) / 1000 };
}
