// What a finished video consists of, before it is written into a file.
export type Sample = {
  data: Blob | Uint8Array<ArrayBuffer>;
  size: number;
  /** Microseconds: when it is shown or heard, and for how long. */
  timestamp: number;
  duration: number;
  key: boolean;
};

export type Colour = { primaries: number; transfer: number; matrix: number; full: boolean };

export type VideoTrack = {
  codec: "avc" | "vp9" | "vp8";
  width: number;
  height: number;
  rate: number;
  /** The set-up data of the codec: avcC for H.264. */
  setup?: Uint8Array;
  /** The codec string, which knows the profile and level of VP9. */
  codecString: string;
  colour?: Colour;
  samples: Sample[];
};

export type AudioTrack = {
  codec: "aac" | "opus";
  channels: number;
  rate: number;
  setup?: Uint8Array;
  bitrate: number;
  samples: Sample[];
};

export type Reel = { video: VideoTrack; audio?: AudioTrack };

/** Opus files start with a few milliseconds of run-up. The header says how many. */
export function opusPreSkip(setup: Uint8Array | undefined): number {
  return setup && setup.length >= 12 ? setup[10] | (setup[11] << 8) : 312;
}

export function opusHead(channels: number, rate: number, preSkip: number): Uint8Array<ArrayBuffer> {
  return Uint8Array.from([..."OpusHead"].map((letter) => letter.charCodeAt(0)).concat([1, channels, preSkip & 255, preSkip >> 8, rate & 255, (rate >> 8) & 255, (rate >> 16) & 255, 0, 0, 0, 0]));
}
