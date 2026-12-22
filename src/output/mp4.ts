// Writes an MP4 file (ISO/IEC 14496-12). The index stands in front of the
// film, so that a player on the web can start before the whole file is there.
import { all32, ascii, big, type Bytes, i16, i32, join, u8, u16, u32, u64 } from "./bytes";
import { type AudioTrack, opusPreSkip, type Reel, type Sample, type VideoTrack } from "./tracks";

const box = (type: string, ...parts: Uint8Array[]): Bytes => {
  const body = join(parts);
  return join([u32(body.length + 8), ascii(type), body]);
};
const full = (type: string, version: number, flags: number, ...parts: Uint8Array[]): Bytes => box(type, u8(version), big(flags, 3), ...parts);
const zeros = (count: number): Bytes => new Uint8Array(count);
const matrix = join([0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000].map(u32));

const movieScale = 1000;

/** Neighbouring samples that share a value are written as one entry. */
function runs(values: readonly number[]): { count: number; value: number }[] {
  const list: { count: number; value: number }[] = [];
  for (const value of values) {
    const last = list.at(-1);
    if (last?.value === value) last.count += 1;
    else list.push({ count: 1, value });
  }
  return list;
}

type Chunk = { samples: Sample[]; offset: number };
type Prepared = {
  id: number;
  scale: number;
  kind: "video" | "audio";
  /** In units of `scale`. */
  durations: number[];
  /** How much later than its turn each sample is shown. All zero unless the codec changes the order. */
  shifts: number[];
  chunks: Chunk[];
  samples: Sample[];
  entry: Bytes;
  length: number;
  /** Units to skip at the start. */
  skip: number;
};

function descriptor(tag: number, ...parts: Uint8Array[]): Bytes {
  const body = join(parts);
  return join([u8(tag, 0x80, 0x80, 0x80, body.length), body]);
}

function videoEntry({ codec, width, height, setup, codecString, colour }: VideoTrack): Bytes {
  const type = { avc: "avc1", vp9: "vp09", vp8: "vp08" }[codec];
  const [, profile = "0", level = "10", depth = "8"] = codecString.split(".");
  const config = codec === "avc" ? box("avcC", setup ?? zeros(0)) : full("vpcC", 1, 0, u8(Number.parseInt(profile, 10), Number.parseInt(level, 10), (Number.parseInt(depth, 10) << 4) | (1 << 1) | (colour?.full ? 1 : 0), colour?.primaries ?? 1, colour?.transfer ?? 1, colour?.matrix ?? 1), u16(0));
  const colr = colour ? [box("colr", ascii("nclx"), u16(colour.primaries), u16(colour.transfer), u16(colour.matrix), u8(colour.full ? 0x80 : 0))] : [];
  return box(type, zeros(6), u16(1), zeros(16), u16(width), u16(height), u32(0x480000), u32(0x480000), u32(0), u16(1), zeros(32), u16(0x18), i16(-1), config, ...colr, box("pasp", u32(1), u32(1)));
}

function audioEntry({ codec, channels, rate, setup, bitrate }: AudioTrack): Bytes {
  const head = [zeros(6), u16(1), zeros(8), u16(channels), u16(16), zeros(4), u32(rate * 0x10000)];
  if (codec === "opus") return box("Opus", ...head, box("dOps", u8(0, channels), u16(opusPreSkip(setup)), u32(rate), u16(0), u8(0)));
  const decoder = descriptor(5, setup ?? zeros(0));
  return box("mp4a", ...head, full("esds", 0, 0, descriptor(3, u16(1), u8(0), descriptor(4, u8(0x40, 0x15), big(0, 3), u32(bitrate), u32(bitrate), decoder), descriptor(6, u8(2)))));
}

function table({ entry, durations, shifts, samples, chunks }: Prepared, large: boolean): Bytes {
  const times = runs(durations);
  const parts = [full("stsd", 0, 0, u32(1), entry), full("stts", 0, 0, u32(times.length), all32(times.flatMap(({ count, value }) => [count, value])))];
  if (shifts.some((shift) => shift !== 0)) {
    const list = runs(shifts);
    parts.push(full("ctts", 1, 0, u32(list.length), all32(list.flatMap(({ count, value }) => [count, value]))));
  }
  if (samples.some((sample) => !sample.key)) {
    const keys = samples.flatMap((sample, index) => (sample.key ? [index + 1] : []));
    parts.push(full("stss", 0, 0, u32(keys.length), all32(keys)));
  }
  const sizes = chunks.flatMap(({ samples: list }, index) => (index === 0 || list.length !== chunks[index - 1].samples.length ? [[index + 1, list.length]] : []));
  parts.push(
    full("stsc", 0, 0, u32(sizes.length), all32(sizes.flatMap(([first, count]) => [first, count, 1]))),
    full("stsz", 0, 0, u32(0), u32(samples.length), all32(samples.map((sample) => sample.size))),
    large ? full("co64", 0, 0, u32(chunks.length), join(chunks.map((chunk) => u64(chunk.offset)))) : full("stco", 0, 0, u32(chunks.length), all32(chunks.map((chunk) => chunk.offset))),
  );
  return box("stbl", ...parts);
}

function trackBox(track: Prepared, video: VideoTrack, movieLength: number, large: boolean): Bytes {
  const isVideo = track.kind === "video";
  const handler = isVideo ? "vide" : "soun";
  const shown = Math.min(movieLength, Math.round(((track.length - track.skip) / track.scale) * movieScale));
  return box(
    "trak",
    full("tkhd", 0, 3, u32(0), u32(0), u32(track.id), u32(0), u32(movieLength), zeros(8), u16(0), u16(0), u16(isVideo ? 0 : 0x100), u16(0), matrix, u32(isVideo ? video.width * 0x10000 : 0), u32(isVideo ? video.height * 0x10000 : 0)),
    box("edts", full("elst", 0, 0, u32(1), u32(isVideo ? movieLength : shown), i32(track.skip), u16(1), u16(0))),
    box(
      "mdia",
      full("mdhd", 0, 0, u32(0), u32(0), u32(track.scale), u32(track.length), u16(0x55c4), u16(0)),
      full("hdlr", 0, 0, u32(0), ascii(handler), zeros(12), ascii(isVideo ? "Picture" : "Sound"), u8(0)),
      box("minf", isVideo ? full("vmhd", 0, 1, zeros(8)) : full("smhd", 0, 0, zeros(4)), box("dinf", full("dref", 0, 0, u32(1), full("url ", 0, 1))), table(track, large)),
    ),
  );
}

function prepare(kind: "video" | "audio", id: number, samples: Sample[], scale: number, entry: Bytes, skip: number): Prepared {
  const units = (time: number): number => Math.round((time * scale) / 1_000_000);
  // Encoders hand frames over in the order they are decoded. That is the order of their
  // turns; the time they are shown may differ when a codec looks ahead.
  const shownAt = samples.map((sample) => units(sample.timestamp));
  const turns = [...shownAt].sort((a, b) => a - b);
  const last = samples.at(-1);
  const end = samples.reduce((most, sample) => Math.max(most, units(sample.timestamp + sample.duration)), 0);
  const durations = turns.map((turn, index) => (index + 1 < turns.length ? turns[index + 1] - turn : Math.max(1, end - turn)));
  const early = shownAt.reduce((most, shown, index) => Math.max(most, turns[index] - shown), 0);
  const shifts = shownAt.map((shown, index) => shown - turns[index] + early);
  return { id, kind, scale, durations, shifts, chunks: [], samples, entry, length: last ? end - (turns[0] ?? 0) : 0, skip: skip + early };
}

/** About a second of picture, then the sound that belongs to it, and so on. */
function interleave(tracks: readonly Prepared[]): Chunk[] {
  const order: Chunk[] = [];
  const at = tracks.map(() => 0);
  for (let until = 1_000_000; tracks.some((track, index) => at[index] < track.samples.length); until += 1_000_000) {
    tracks.forEach((track, index) => {
      const samples: Sample[] = [];
      while (at[index] < track.samples.length && track.samples[at[index]].timestamp < until) {
        samples.push(track.samples[at[index]]);
        at[index] += 1;
      }
      if (!samples.length) return;
      const chunk = { samples, offset: 0 };
      track.chunks.push(chunk);
      order.push(chunk);
    });
  }
  return order;
}

export function writeMp4({ video, audio }: Reel): Blob {
  // A clock in which every frame of 24, 25, 30, 50 and 60 a second has a whole number.
  const tracks = [prepare("video", 1, video.samples, 90_000, videoEntry(video), 0)];
  if (audio?.samples.length) tracks.push(prepare("audio", 2, audio.samples, audio.rate, audioEntry(audio), audio.codec === "opus" ? Math.round((opusPreSkip(audio.setup) * audio.rate) / 48_000) : 0));
  const order = interleave(tracks);
  const bytes = order.reduce((sum, chunk) => sum + chunk.samples.reduce((size, sample) => size + sample.size, 0), 0);
  const large = bytes > 0xf0000000;
  const brands = video.codec === "avc" ? ["isom", "iso2", "avc1", "mp41"] : ["isom", "iso2", "mp41"];
  const type = box("ftyp", ascii("isom"), u32(0x200), ...brands.map(ascii));
  const movieLength = Math.round((tracks[0].length / tracks[0].scale) * movieScale);
  const index = (): Bytes =>
    box(
      "moov",
      full("mvhd", 0, 0, u32(0), u32(0), u32(movieScale), u32(movieLength), u32(0x10000), u16(0x100), zeros(10), matrix, zeros(24), u32(tracks.length + 1)),
      ...tracks.map((track) => trackBox(track, video, movieLength, large)),
    );
  // The size of the index does not depend on the offsets in it, so it is made twice: once to measure.
  const head = large ? join([u32(1), ascii("mdat"), u64(bytes + 16)]) : join([u32(bytes + 8), ascii("mdat")]);
  let offset = type.length + index().length + head.length;
  for (const chunk of order) {
    chunk.offset = offset;
    offset += chunk.samples.reduce((size, sample) => size + sample.size, 0);
  }
  return new Blob([type, index(), head, ...order.flatMap((chunk) => chunk.samples.map((sample) => sample.data))], { type: "video/mp4" });
}
