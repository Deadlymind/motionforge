import type { Format } from "./Studio";
import { decode } from "./decode";
import { type Look, type Scene, themes } from "./film";
import { loadImage } from "./photos";

export type Film = {
  scenes: Scene[];
  sampleBrand?: boolean;
  active: number;
  format: Format;
  look: Look;
  audio: { file: File; data: AudioBuffer; volume: number; start: number } | null;
};

// A length-prefixed UTF-8 manifest, followed by each original asset once.
// Blob slices avoid base64 copies of large images and audio in JS memory.
export function pack({ scenes, active, format, look, audio }: Film) {
  const assets: File[] = [];
  const shots = scenes.map(({ file, sample, name, headline, motion, duration }) => {
    if (file && !assets.includes(file)) assets.push(file);
    return { sample, name, headline, motion, duration, image: file ? assets.indexOf(file) : undefined };
  });
  const manifest = new Blob([JSON.stringify({
    version: "motionforge-1", shots, active, format, look,
    images: assets.map(({ size, type }) => ({ size, type })),
    sound: audio && { name: audio.file.name, size: audio.file.size, volume: audio.volume, start: audio.start },
  })]);
  const bytes = new DataView(new ArrayBuffer(4));
  bytes.setUint32(0, manifest.size);
  if (audio) assets.push(audio.file);
  return new Blob([bytes, manifest, ...assets], { type: "application/octet-stream" });
}

function check(valid: unknown): asserts valid {
  if (!valid) throw Error("This file is damaged or is not a MotionForge project.");
}

function range(n: number, min: number, max: number) {
  return Number.isFinite(n) && n >= min && n <= max;
}

export async function unpack(blob: Blob): Promise<Film> {
  check(blob.size >= 4);
  const size = new DataView(await blob.slice(0, 4).arrayBuffer()).getUint32(0);
  check(size > 0 && size <= 131072 && size + 4 <= blob.size);
  let offset = 4 + size;
  const meta = JSON.parse(await blob.slice(4, offset).text());
  check(meta?.version === "motionforge-1");
  const { shots, active, format, look, images, sound } = meta;
  check(Array.isArray(shots) && range(shots.length, 1, 16));
  check(Number.isInteger(active) && range(active, 0, shots.length - 1));
  check(["16:9", "1:1", "9:16", "4:5"].includes(format));
  check(look && typeof look.theme === "string" && Object.hasOwn(themes, look.theme));
  check(["Browser", "Plain", "Shadow"].includes(look.frame));
  check(["Cut", "Slide", "Dissolve"].includes(look.transition));
  check(range(look.blendTime, 0.1, 1) && range(look.movement, 0, 100));
  check(typeof look.brand === "string" && look.brand.length <= 40);
  check(Array.isArray(images) && images.length <= shots.length);

  function take(size: number, name: string, type: string) {
    check(Number.isInteger(size) && size > 0 && offset + size <= blob.size);
    const data = blob.slice(offset, offset + size);
    offset += size;
    return new File([data], name, { type });
  }
  const files = images.map((item, i) => {
    check(typeof item?.type === "string");
    return take(item.size, "screen-" + i, item.type);
  });
  const sources = new Map<number, HTMLCanvasElement>();
  const scenes: Scene[] = [];
  for (const shot of shots) {
    check(shot && typeof shot.name === "string" && shot.name.length <= 1024);
    const { name, headline, motion, duration, sample, image } = shot;
    check(typeof headline === "string" && headline.length <= 65);
    check(["Push in", "Pull back", "Pan right", "Drift", "Static"].includes(motion));
    check(range(duration, 1, 12) && Number.isInteger(duration * 2));
    const scene: Scene = { name, headline, motion, duration };
    if (image === undefined) {
      check(Number.isInteger(sample) && range(sample, 0, 2));
      scene.sample = sample;
    } else {
      check(Number.isInteger(image) && range(image, 0, files.length - 1));
      scene.file = files[image];
      if (!sources.has(image)) sources.set(image, await loadImage(files[image]));
      scene.source = sources.get(image);
    }
    scenes.push(scene);
  }
  check(sources.size === files.length);
  let audio: Film["audio"] = null;
  if (sound) {
    check(typeof sound.name === "string" && sound.name.length <= 1024);
    check(range(sound.volume, 0, 100) && range(sound.start, 0, 600));
    const file = take(sound.size, sound.name, "");
    const data = await decode(file, 600);
    check(sound.start < data.duration);
    audio = { file, data, volume: sound.volume, start: sound.start };
  }
  check(offset === blob.size);
  return { scenes, active, format, look, audio };
}

// Keep snapshots cheap by sharing unchanged canvases and decoded buffers.
export function historyWith(older: Film[], previous: Film, next: Film) {
  const images = new Set<HTMLCanvasElement>();
  const tracks = new Set<AudioBuffer>();
  let extra = 0;
  function count(film: Film) {
    for (const { source } of film.scenes) {
      if (source && !images.has(source)) {
        images.add(source);
        extra += source.width * source.height * 4;
      }
    }
    const audio = film.audio?.data;
    if (audio && !tracks.has(audio)) {
      tracks.add(audio);
      extra += audio.length * audio.numberOfChannels * 4;
    }
  }
  count(next);
  extra = 0;
  const list = [previous];
  count(previous);
  for (let i = older.length - 1; i >= 0 && list.length < 40; i--) {
    count(older[i]);
    if (extra > 96 * 1024 * 1024) break;
    list.unshift(older[i]);
  }
  return list;
}
