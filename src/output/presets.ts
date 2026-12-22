// What a film can be exported as, and whether this browser can do it.
import { ratioOf } from "@/film/layout";
import type { Format } from "@/film/types";

export const containers = ["mp4", "webm"] as const;
export type Container = (typeof containers)[number];

export type Preset = {
  id: "small" | "standard" | "smooth" | "large";
  title: string;
  /** What it is good for. */
  use: string;
  /** Short side of the picture, in pixels. */
  side: number;
  rate: number;
};

export const presets: readonly Preset[] = [
  { id: "small", title: "Small", use: "For chats and e-mail", side: 720, rate: 30 },
  { id: "standard", title: "Standard", use: "For websites and social media", side: 1080, rate: 30 },
  { id: "smooth", title: "Smooth", use: "Twice the frames, for fast moves", side: 1080, rate: 60 },
  { id: "large", title: "Large", use: "For big screens and editing on", side: 2160, rate: 30 },
];

export function sizeFor(format: Format, side: number): { width: number; height: number } {
  const ratio = ratioOf(format);
  const even = (value: number): number => Math.round(value / 2) * 2;
  return ratio >= 1 ? { width: even(side * ratio), height: side } : { width: side, height: even(side / ratio) };
}

/** Enough for sharp letters in a moving picture. The film usually needs far less. */
export const bitrateFor = (width: number, height: number, rate: number): number => Math.round((width * height * (rate > 30 ? 45 : 30) * 0.17) / 1000) * 1000;

export type Codec = { name: "avc" | "vp9" | "vp8"; config: VideoEncoderConfig };

/** Levels of H.264: how many blocks of 16 by 16 pixels a second, and how many in a picture. */
const levels: [code: string, perSecond: number, perPicture: number][] = [
  ["1f", 108_000, 3600],
  ["20", 216_000, 5120],
  ["28", 245_760, 8192],
  ["2a", 522_240, 8704],
  ["32", 589_824, 22_080],
  ["33", 983_040, 36_864],
  ["34", 2_073_600, 36_864],
];
export function avcLevel(width: number, height: number, rate: number): string {
  const blocks = Math.ceil(width / 16) * Math.ceil(height / 16);
  return (levels.find(([, perSecond, perPicture]) => blocks <= perPicture && blocks * rate <= perSecond) ?? levels[levels.length - 1])[0];
}
export function vp9Level(width: number, height: number, rate: number): string {
  const perSecond = width * height * rate;
  const list: [string, number][] = [
    ["31", 36_864_000],
    ["40", 83_558_400],
    ["41", 160_432_128],
    ["50", 311_951_360],
    ["51", 588_251_136],
  ];
  return (list.find(([, most]) => perSecond <= most) ?? ["52", 0])[0];
}

const found = new Map<string, Promise<Codec | null>>();

/** The best encoder of this browser for a video of this size, or null when there is none. */
export function codecFor(container: Container, width: number, height: number, rate: number): Promise<Codec | null> {
  const key = [container, width, height, rate].join(" ");
  const known = found.get(key);
  if (known) return known;
  const search = (async (): Promise<Codec | null> => {
    if (typeof VideoEncoder === "undefined" || typeof VideoFrame === "undefined") return null;
    const level = avcLevel(width, height, rate);
    const names: [Codec["name"], string][] =
      container === "mp4"
        ? [
            ["avc", `avc1.6400${level}`],
            ["avc", `avc1.4d00${level}`],
            ["avc", `avc1.42e0${level}`],
          ]
        : [
            ["vp9", `vp09.00.${vp9Level(width, height, rate)}.08`],
            ["vp8", "vp8"],
          ];
    for (const [name, codec] of names) {
      const config: VideoEncoderConfig = { codec, width, height, framerate: rate, bitrate: bitrateFor(width, height, rate), bitrateMode: "variable", latencyMode: "quality", ...(name === "avc" ? { avc: { format: "avc" } } : {}) };
      try {
        const { supported } = await VideoEncoder.isConfigSupported(config);
        if (supported) return { name, config };
      } catch {
        // An encoder that does not know the question cannot do it either.
      }
    }
    return null;
  })();
  found.set(key, search);
  return search;
}

export type SoundCodec = { name: "aac" | "opus"; config: AudioEncoderConfig };
/** AAC plays everywhere. Some browsers can only make Opus, which not every player opens inside an MP4 file. */
export async function soundCodecFor(container: Container): Promise<SoundCodec | null> {
  if (typeof AudioEncoder === "undefined" || typeof AudioData === "undefined") return null;
  const base = { sampleRate: 48_000, numberOfChannels: 2 };
  const names: SoundCodec[] = [
    { name: "aac", config: { ...base, codec: "mp4a.40.2", bitrate: 192_000 } },
    { name: "opus", config: { ...base, codec: "opus", bitrate: 160_000 } },
  ];
  for (const option of container === "mp4" ? names : names.slice(1)) {
    try {
      const { supported } = await AudioEncoder.isConfigSupported(option.config);
      if (supported) return option;
    } catch {
      // Not this one.
    }
  }
  return null;
}
