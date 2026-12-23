// Writes a WebM file (Matroska with VP8 or VP9 and Opus), with its length and
// an index of key frames, so that players can jump to any place.
import { ascii, big, type Bytes, join, u8 } from "./bytes";
import { opusHead, opusPreSkip, type Reel, type Sample } from "./tracks";

/** The size of an element, in as few bytes as it needs. */
export function length(value: number): Bytes {
  for (let size = 1; size <= 8; size += 1) {
    // All ones means "unknown", so the largest value of each width is not used.
    if (value < 2 ** (7 * size) - 1) {
      const out = big(value, size);
      out[0] |= 0x80 >> (size - 1);
      return out;
    }
  }
  throw new RangeError("This is too long for a WebM file.");
}

const idBytes = (id: number): Bytes => big(id, id > 0xffffff ? 4 : id > 0xffff ? 3 : id > 0xff ? 2 : 1);
const element = (id: number, ...parts: Uint8Array[]): Bytes => {
  const body = join(parts);
  return join([idBytes(id), length(body.length), body]);
};
const whole = (id: number, value: number, size = Math.max(1, Math.ceil(Math.log2(value + 1) / 8))): Bytes => element(id, big(value, size));
const text = (id: number, value: string): Bytes => element(id, ascii(value));
function float(id: number, value: number): Bytes {
  const out = new Uint8Array(8);
  new DataView(out.buffer).setFloat64(0, value);
  return element(id, out);
}

/** The number of an element and where its content begins and ends. No end means that nobody knew it when the file was begun. */
function readElement(view: DataView, at: number): { id: number; body: number; end: number | undefined } {
  const widthAt = (place: number): number => Math.clz32(view.getUint8(place)) - 23;
  const idWidth = widthAt(at);
  let id = 0;
  for (let step = 0; step < idWidth; step += 1) id = id * 256 + view.getUint8(at + step);
  const width = widthAt(at + idWidth);
  let size = view.getUint8(at + idWidth) & (0xff >> width);
  let open = size === 0xff >> width;
  for (let step = 1; step < width; step += 1) {
    const byte = view.getUint8(at + idWidth + step);
    open &&= byte === 0xff;
    size = size * 256 + byte;
  }
  const body = at + idWidth + width;
  return { id, body, end: open ? undefined : body + size };
}

/**
 * Browsers write a recording while it runs, so its beginning does not say how long it became. Players then show no
 * length and cannot jump. This writes it in. A file that looks different from what is expected stays as it is.
 */
export async function withLength(file: Blob, seconds: number): Promise<Blob> {
  try {
    const front = new Uint8Array(await file.slice(0, 4096).arrayBuffer());
    const view = new DataView(front.buffer);
    const head = readElement(view, 0);
    if (head.id !== 0x1a45dfa3 || head.end === undefined) return file;
    const segment = readElement(view, head.end);
    // Only while its size is open can something be added inside, and only the very first part can move nothing that is pointed to.
    if (segment.id !== 0x18538067 || segment.end !== undefined) return file;
    const info = readElement(view, segment.body);
    if (info.id !== 0x1549a966 || info.end === undefined) return file;
    let scale = 1_000_000;
    const kept: Bytes[] = [];
    for (let at = info.body; at < info.end; ) {
      const { id, body, end = info.end } = readElement(view, at);
      if (id === 0x2ad7b1) scale = front.slice(body, end).reduce((sum, byte) => sum * 256 + byte, 0);
      if (id !== 0x4489) kept.push(front.slice(at, end));
      at = end;
    }
    return new Blob([front.slice(0, segment.body), element(0x1549a966, ...kept, float(0x4489, (seconds * 1e9) / scale)), file.slice(info.end)], { type: file.type });
  } catch {
    return file;
  }
}

type Block = { track: number; sample: Sample; time: number };
const headOf = ({ track, sample, time }: Block, start: number): Bytes => {
  const relative = time - start;
  return join([idBytes(0xa3), length(sample.size + 4), u8(0x80 | track, (relative >> 8) & 255, relative & 255, sample.key ? 0x80 : 0)]);
};

export function writeWebm({ video, audio }: Reel): Blob {
  const milliseconds = (time: number): number => Math.round(time / 1000);
  const blocksOf = (track: number, samples: readonly Sample[]): Block[] => samples.map((sample) => ({ track, sample, time: milliseconds(sample.timestamp) }));
  const blocks = [...blocksOf(1, video.samples), ...blocksOf(2, audio?.samples ?? [])];
  // Sound first where both fall together, as players like it.
  blocks.sort((a, b) => a.time - b.time || b.track - a.track);
  const end = video.samples.reduce((most, sample) => Math.max(most, sample.timestamp + sample.duration), 0) / 1000;

  // A cluster begins at a key frame, or after so long that its times would no longer fit.
  const clusters: { start: number; blocks: Block[]; key: boolean }[] = [];
  for (const block of blocks) {
    const last = clusters.at(-1);
    const key = block.track === 1 && block.sample.key;
    if (!last || (key && last.blocks.some((one) => one.track === 1)) || block.time - last.start > 30_000) clusters.push({ start: block.time, blocks: [block], key });
    else {
      last.blocks.push(block);
      last.key ||= key;
    }
  }
  const written = clusters.map(({ start, blocks: list }) => {
    const heads = list.map((block) => headOf(block, start));
    const time = whole(0xe7, start);
    const size = time.length + heads.reduce((sum, head) => sum + head.length, 0) + list.reduce((sum, block) => sum + block.sample.size, 0);
    const front = join([idBytes(0x1f43b675), length(size), time]);
    return { front, heads, list, size: front.length - time.length + size };
  });

  const [, , level] = video.codecString.split(".");
  const colour = video.colour ? [element(0x55b0, whole(0x55b1, video.colour.matrix), whole(0x55b9, video.colour.full ? 2 : 1), whole(0x55ba, video.colour.transfer), whole(0x55bb, video.colour.primaries))] : [];
  const picture = element(
    0xae,
    whole(0xd7, 1),
    whole(0x73c5, 1),
    whole(0x9c, 0),
    whole(0x83, 1),
    text(0x86, video.codec === "vp8" ? "V_VP8" : "V_VP9"),
    ...(video.codec === "vp9" && level ? [element(0x63a2, u8(1, 1, 0, 2, 1, Number.parseInt(level, 10), 3, 1, 8, 4, 1, 1))] : []),
    whole(0x23e383, Math.round(1e9 / video.rate)),
    element(0xe0, whole(0xb0, video.width), whole(0xba, video.height), ...colour),
  );
  const preSkip = opusPreSkip(audio?.setup);
  const sound = audio && element(0xae, whole(0xd7, 2), whole(0x73c5, 2), whole(0x9c, 0), whole(0x83, 2), text(0x86, "A_OPUS"), element(0x63a2, audio.setup ? Uint8Array.from(audio.setup) : opusHead(audio.channels, audio.rate, preSkip)), whole(0x56aa, Math.round((preSkip / 48_000) * 1e9)), whole(0x56bb, 80_000_000), element(0xe1, float(0xb5, audio.rate), whole(0x9f, audio.channels)));
  const tracks = element(0x1654ae6b, picture, ...(sound ? [sound] : []));
  const info = element(0x1549a966, whole(0x2ad7b1, 1_000_000), float(0x4489, end), text(0x4d80, "MotionForge"), text(0x5741, "MotionForge"));

  // The front of the file points to its parts, and the size of the front must be known for that: every number in it has a fixed width.
  const seek = (id: number, position: number): Bytes => element(0x4dbb, element(0x53ab, idBytes(id)), whole(0x53ac, position, 8));
  const seekHead = (a: number, b: number, c: number): Bytes => element(0x114d9b74, seek(0x1549a966, a), seek(0x1654ae6b, b), seek(0x1c53bb6b, c));
  const seekSize = seekHead(0, 0, 0).length;
  const cues = (first: number): Bytes => {
    let position = first;
    const points = written.map(({ size }, index) => {
      const point = clusters[index].key ? element(0xbb, whole(0xb3, clusters[index].start, 4), element(0xb7, whole(0xf7, 1), whole(0xf1, position, 8))) : null;
      position += size;
      return point;
    });
    return element(0x1c53bb6b, ...points.filter((point) => point !== null));
  };
  const cueSize = cues(0).length;
  const front = seekSize + info.length + tracks.length;
  const inside = join([seekHead(seekSize, seekSize + info.length, front), info, tracks, cues(front + cueSize)]);
  const size = inside.length + written.reduce((sum, cluster) => sum + cluster.size, 0);
  const file = element(0x1a45dfa3, whole(0x4286, 1), whole(0x42f7, 1), whole(0x42f2, 4), whole(0x42f3, 8), text(0x4282, "webm"), whole(0x4287, 4), whole(0x4285, 2));
  return new Blob([file, idBytes(0x18538067), length(size), inside, ...written.flatMap(({ front: head, heads, list }) => [head, ...list.flatMap((block, index) => [heads[index], block.sample.data])])], { type: "video/webm" });
}
