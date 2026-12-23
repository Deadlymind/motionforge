// The writers are checked by reading their files back, box by box.
import { describe, expect, it } from "vitest";
import { writeMp4 } from "./mp4";
import { paceOf } from "./pace";
import { avcLevel, bitrateFor, presets, sizeFor, vp9Level } from "./presets";
import type { Reel, Sample } from "./tracks";
import { length, withLength, writeWebm } from "./webm";

const rate = 30;
/** Every sample is filled with its own number, so its bytes can be found again. */
const sample = (number: number, size: number, timestamp: number, duration: number, key: boolean): Sample => ({ data: new Uint8Array(size).fill(number), size, timestamp: Math.round(timestamp), duration: Math.round(duration), key });
const reel = (codec: "avc" | "vp9", sound: "aac" | "opus" | null, order?: readonly number[]): Reel => ({
  video: {
    codec,
    codecString: codec === "avc" ? "avc1.640028" : "vp09.00.40.08",
    width: 1920,
    height: 1080,
    rate,
    setup: codec === "avc" ? Uint8Array.of(1, 100, 0, 40, 255) : undefined,
    colour: { primaries: 1, transfer: 13, matrix: 1, full: false },
    samples: (order ?? Array.from({ length: 75 }, (_, index) => index)).map((shown, index) => sample(index % 200, 100 + index, (shown * 1e6) / rate, 1e6 / rate, index % 30 === 0)),
  },
  audio: sound ? { codec: sound, channels: 2, rate: 48_000, bitrate: 160_000, setup: sound === "aac" ? Uint8Array.of(0x11, 0x90) : undefined, samples: Array.from({ length: sound === "aac" ? 117 : 125 }, (_, index) => sample(201 + (index % 50), 40, (index * (sound === "aac" ? 1024 : 960) * 1e6) / 48_000, ((sound === "aac" ? 1024 : 960) * 1e6) / 48_000, true)) } : undefined,
});

type Box = { type: string; start: number; body: number; end: number };
const bytesOf = async (blob: Blob): Promise<DataView> => new DataView(await blob.arrayBuffer());
const word = (view: DataView, at: number): string => String.fromCharCode(...[0, 1, 2, 3].map((step) => view.getUint8(at + step)));
function boxes(view: DataView, from = 0, to = view.byteLength): Box[] {
  const list: Box[] = [];
  for (let at = from; at < to; ) {
    const size = view.getUint32(at);
    list.push({ type: word(view, at + 4), start: at, body: at + 8, end: at + size });
    at += size;
  }
  return list;
}
function find(view: DataView, path: string, within?: Box): Box {
  let box = within;
  for (const step of path.split("/")) {
    const [type, nth = "0"] = step.split("#");
    const found = boxes(view, box?.body, box?.end).filter((one) => one.type === type)[Number(nth)];
    if (!found) throw new Error(`no ${step} in ${path}`);
    box = found;
  }
  return box as Box;
}
/** The entries behind the count of a table. */
const table = (view: DataView, box: Box, fields: number, skip = 8): number[][] => Array.from({ length: view.getUint32(box.body + skip - 4) }, (_, row) => Array.from({ length: fields }, (_, field) => view.getUint32(box.body + skip + 4 * (row * fields + field))));

/** Reads every sample of a track by its tables, the way a player does. */
function samplesOf(view: DataView, track: number): Uint8Array[] {
  const stbl = find(view, `moov/trak#${track}/mdia/minf/stbl`);
  const offsets = table(view, find(view, "stco", stbl), 1).flat();
  const runs = table(view, find(view, "stsc", stbl), 3);
  const sizes = table(view, find(view, "stsz", stbl), 1, 12).flat();
  const out: Uint8Array[] = [];
  offsets.forEach((offset, chunk) => {
    const count = runs.findLast(([first]) => first <= chunk + 1)?.[1] ?? 0;
    let at = offset;
    for (let index = 0; index < count; index += 1) {
      const size = sizes[out.length];
      out.push(new Uint8Array(view.buffer, at, size));
      at += size;
    }
  });
  return out;
}

describe("MP4", () => {
  it("has its index in front, and the index points to the right bytes", async () => {
    const film = reel("avc", "aac");
    const blob = writeMp4(film);
    const view = await bytesOf(blob);
    expect(blob.type).toBe("video/mp4");
    expect(boxes(view).map(({ type }) => type)).toEqual(["ftyp", "moov", "mdat"]);
    expect(boxes(view).at(-1)?.end).toBe(view.byteLength);
    const pictures = samplesOf(view, 0);
    expect(pictures).toHaveLength(75);
    pictures.forEach((data, index) => {
      expect(data).toHaveLength(100 + index);
      expect(data.every((byte) => byte === index % 200)).toBe(true);
    });
    const sounds = samplesOf(view, 1);
    expect(sounds).toHaveLength(117);
    sounds.forEach((data, index) => expect(data.every((byte) => byte === 201 + (index % 50))).toBe(true));
  });

  it("has room for the longest film: 40 shots of half a minute, 60 frames a second", async () => {
    const pictures = 40 * 30 * 60;
    const sounds = 40 * 30 * 50;
    const film = reel("avc", "opus");
    film.video.samples = Array.from({ length: pictures }, (_, index) => sample(index % 200, 1, (index * 1e6) / 60, 1e6 / 60, index % 240 === 0));
    if (film.audio) film.audio.samples = Array.from({ length: sounds }, (_, index) => sample(7, 1, index * 20_000, 20_000, true));
    const view = await bytesOf(writeMp4(film));
    expect(view.getUint32(find(view, "moov/mvhd").body + 16)).toBe(1_200_000);
    expect(samplesOf(view, 0)).toHaveLength(pictures);
    expect(samplesOf(view, 1)).toHaveLength(sounds);
    expect(writeWebm(film).size).toBeGreaterThan(pictures + sounds);
  }, 30_000);

  it("says how long and how large the film is", async () => {
    const view = await bytesOf(writeMp4(reel("avc", "aac")));
    const header = find(view, "moov/mvhd");
    expect(view.getUint32(header.body + 12)).toBe(1000);
    expect(view.getUint32(header.body + 16)).toBe(2500);
    const track = find(view, "moov/trak/tkhd");
    expect(view.getUint32(track.end - 8) / 65_536).toBe(1920);
    expect(view.getUint32(track.end - 4) / 65_536).toBe(1080);
    const stbl = find(view, "moov/trak/mdia/minf/stbl");
    // 30 frames a second are 3000 steps each on a clock of 90 000.
    expect(table(view, find(view, "stts", stbl), 2)).toEqual([[75, 3000]]);
    expect(table(view, find(view, "stss", stbl), 1).flat()).toEqual([1, 31, 61]);
    expect(boxes(view, stbl.body, stbl.end).some(({ type }) => type === "ctts")).toBe(false);
    const entry = find(view, "stsd", stbl);
    expect(word(view, entry.body + 12)).toBe("avc1");
    expect(boxes(view, entry.body + 8 + 86, entry.end).map(({ type }) => type)).toEqual(["avcC", "colr", "pasp"]);
  });

  it("keeps frames in order that an encoder hands over out of order", async () => {
    // I P B B: the encoder looks ahead, so the third and fourth frames come later.
    const order = Array.from({ length: 24 }, (_, index) => (index === 0 ? 0 : (Math.floor((index - 1) / 3) * 3 + [3, 1, 2][(index - 1) % 3]))).filter((shown) => shown < 24);
    const view = await bytesOf(writeMp4(reel("avc", null, order)));
    const stbl = find(view, "moov/trak/mdia/minf/stbl");
    const steps = table(view, find(view, "stts", stbl), 2).flatMap(([count, value]) => Array<number>(count).fill(value));
    const box = find(view, "ctts", stbl);
    const shifts = Array.from({ length: view.getUint32(box.body + 4) }, (_, row) => [view.getUint32(box.body + 8 + 8 * row), view.getInt32(box.body + 12 + 8 * row)]).flatMap(([count, value]) => Array<number>(count).fill(value));
    const list = find(view, "moov/trak/edts/elst");
    const skip = view.getInt32(list.body + 12);
    let clock = 0;
    const shown = shifts.map((shift, index) => {
      const time = clock + shift - skip;
      clock += steps[index];
      return Math.round(time / 3000);
    });
    expect(shown).toEqual(order);
    expect(shifts.every((shift) => shift >= 0)).toBe(true);
  });

  it("carries Opus with its run-up", async () => {
    const view = await bytesOf(writeMp4(reel("avc", "opus")));
    const entry = find(view, "moov/trak#1/mdia/minf/stbl/stsd");
    expect(word(view, entry.body + 12)).toBe("Opus");
    const list = find(view, "moov/trak#1/edts/elst");
    expect(view.getInt32(list.body + 12)).toBe(312);
  });
});

type Element = { id: number; start: number; body: number; end: number };
function elements(view: DataView, from: number, to: number): Element[] {
  const list: Element[] = [];
  const vint = (at: number, keep: boolean): [value: number, size: number] => {
    const first = view.getUint8(at);
    const size = Math.clz32(first) - 23;
    let value = keep ? first : first & (0xff >> size);
    for (let step = 1; step < size; step += 1) value = value * 256 + view.getUint8(at + step);
    return [value, size];
  };
  for (let at = from; at < to; ) {
    const [id, idSize] = vint(at, true);
    const [size, sizeSize] = vint(at + idSize, false);
    const body = at + idSize + sizeSize;
    list.push({ id, start: at, body, end: body + size });
    at = body + size;
  }
  return list;
}
const number = (view: DataView, { body, end }: Element): number => Array.from({ length: end - body }, (_, step) => view.getUint8(body + step)).reduce((sum, byte) => sum * 256 + byte, 0);

describe("WebM", () => {
  it("writes sizes in as few bytes as they need", () => {
    expect([...length(5)]).toEqual([0x85]);
    expect([...length(127)]).toEqual([0x40, 0x7f]);
    expect([...length(500)]).toEqual([0x41, 0xf4]);
  });

  it("has a length, an index and every frame", async () => {
    const blob = writeWebm(reel("vp9", "opus"));
    const view = await bytesOf(blob);
    expect(blob.type).toBe("video/webm");
    const [head, segment] = elements(view, 0, view.byteLength);
    expect(head.id).toBe(0x1a45dfa3);
    expect(segment.end).toBe(view.byteLength);
    const parts = elements(view, segment.body, segment.end);
    const info = parts.find(({ id }) => id === 0x1549a966) as Element;
    const duration = elements(view, info.body, info.end).find(({ id }) => id === 0x4489) as Element;
    expect(view.getFloat64(duration.body)).toBeCloseTo(2500, 0);

    const clusters = parts.filter(({ id }) => id === 0x1f43b675);
    expect(clusters).toHaveLength(3);
    // The index names every cluster that begins with a key frame, by its place in the segment.
    const cues = parts.find(({ id }) => id === 0x1c53bb6b) as Element;
    const places = elements(view, cues.body, cues.end).map((point) => {
      const [, where] = elements(view, point.body, point.end);
      return number(view, elements(view, where.body, where.end)[1]);
    });
    expect(places).toEqual(clusters.map(({ start }) => start - segment.body));
    // The front of the file points to its parts.
    const seeks = elements(view, parts[0].body, parts[0].end).map((one) => number(view, elements(view, one.body, one.end)[1]) + segment.body);
    expect(seeks).toEqual([0x1549a966, 0x1654ae6b, 0x1c53bb6b].map((wanted) => parts.find(({ id }) => id === wanted)?.start));

    let pictures = 0;
    let sounds = 0;
    for (const cluster of clusters) {
      const [time, ...blocks] = elements(view, cluster.body, cluster.end);
      for (const block of blocks) {
        const track = view.getUint8(block.body) & 0x7f;
        const at = number(view, time) + view.getInt16(block.body + 1);
        const expected = track === 1 ? (pictures * 1000) / rate : sounds * 20;
        expect(Math.abs(at - expected)).toBeLessThan(1);
        expect(view.getUint8(block.body + 4)).toBe(track === 1 ? pictures % 200 : 201 + (sounds % 50));
        if (track === 1) pictures += 1;
        else sounds += 1;
      }
    }
    expect([pictures, sounds]).toEqual([75, 125]);
  });

  it("gets a length when a browser has written it while it ran", async () => {
    const head = [0x1a, 0x45, 0xdf, 0xa3, 0x84, 0x42, 0x86, 0x81, 1];
    const open = [0x18, 0x53, 0x80, 0x67, 1, 255, 255, 255, 255, 255, 255, 255];
    // Half a million nanoseconds in every unit of time, and the name of the program.
    const facts = [0x2a, 0xd7, 0xb1, 0x83, 0x07, 0xa1, 0x20, 0x4d, 0x80, 0x84, 84, 101, 115, 116];
    const info = [0x15, 0x49, 0xa9, 0x66];
    const rest = Array.from({ length: 9000 }, (_, index) => index % 251);
    const live = (inside: number[]) => new Blob([Uint8Array.from([...head, ...open, ...info, 0x80 | inside.length, ...inside, ...rest])], { type: "video/webm" });
    // A length of nothing, as some browsers write it, makes no difference.
    for (const file of [live(facts), live([...facts, 0x44, 0x89, 0x84, 0, 0, 0, 0])]) {
      const blob = await withLength(file, 2.5);
      expect(blob.type).toBe("video/webm");
      const view = await bytesOf(blob);
      const from = head.length + open.length;
      const [found] = elements(view, from, view.byteLength - rest.length);
      expect(found.end).toBe(view.byteLength - rest.length);
      const inside = elements(view, found.body, found.end);
      expect(inside.map(({ id }) => id)).toEqual([0x2ad7b1, 0x4d80, 0x4489]);
      // 2.5 seconds are 5000 of these units.
      expect(view.getFloat64(inside[2].body)).toBe(5000);
      const bytes = [...new Uint8Array(view.buffer)];
      expect(bytes.slice(0, from)).toEqual([...head, ...open]);
      expect(bytes.slice(found.end)).toEqual(rest);
    }
    // A finished file knows its length already, and what is no WebM file stays as it is.
    const finished = writeWebm(reel("vp9", "opus"));
    expect(await withLength(finished, 9)).toBe(finished);
    const other = new Blob(["not a film"]);
    expect(await withLength(other, 9)).toBe(other);
  });
});

describe("sizes", () => {
  it("have the shape of the film and even sides", () => {
    expect(sizeFor("16:9", 1080)).toEqual({ width: 1920, height: 1080 });
    expect(sizeFor("9:16", 1080)).toEqual({ width: 1080, height: 1920 });
    expect(sizeFor("4:5", 720)).toEqual({ width: 720, height: 900 });
    for (const { side } of presets) for (const format of ["16:9", "1:1", "4:5", "9:16"] as const) expect(sizeFor(format, side).width % 2).toBe(0);
  });
  it("ask an encoder for the level they need", () => {
    expect(avcLevel(1280, 720, 30)).toBe("1f");
    expect(avcLevel(1920, 1080, 30)).toBe("28");
    expect(avcLevel(1920, 1080, 60)).toBe("2a");
    expect(avcLevel(3840, 2160, 30)).toBe("33");
    expect(vp9Level(1920, 1080, 30)).toBe("40");
    expect(bitrateFor(1920, 1080, 30)).toBeGreaterThan(8_000_000);
  });
});

describe("the time an export takes", () => {
  const samples = Array.from({ length: 12 }, (_, index) => ({ key: index % 6 === 0 }));
  it("is not judged by the frame that wakes the encoder up, nor by the key frames of the test", () => {
    // 400 ms to wake up, then 20 ms for a frame and 50 ms for a key frame.
    let now = 400;
    const moments = samples.map(({ key }, index) => {
      now += index === 0 ? 0 : key ? 50 : 20;
      return now;
    });
    // Waking up takes longer than the whole test here, so only the whole time can be used.
    expect(paceOf(0, moments, samples).other).toBeCloseTo(now / 12, 6);
    const pace = paceOf(300, moments, samples);
    expect(pace.other).toBeCloseTo(20, 6);
    expect(pace.key).toBeCloseTo(50, 6);
  });
  it("counts the whole test when an encoder hands out everything at the end", () => {
    const pace = paceOf(0, samples.map((_, index) => 1200 + index * 0.1), samples);
    expect(pace.other).toBeCloseTo(100.1, 1);
    expect(pace.key).toBe(pace.other);
  });
  it("can be asked before anything came out", () => {
    expect(paceOf(5, [], [])).toEqual({ key: 0, other: 0 });
  });
});
