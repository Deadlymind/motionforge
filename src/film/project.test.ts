import { describe, expect, it } from "vitest";
import { changeShot, filmOf, shotOf } from "./edit";
import { pack, unpack } from "./project";
import { sampleFilm } from "./sample";
import type { Film } from "./types";

const file = (text: string, name: string, type: string) => new File([text], name, { type });
const picture = file("a picture", "one.png", "image/png");
const music = file("some music", "beat.mp3", "audio/mpeg");
const files: Record<string, File> = { p1: picture, s1: music };
const own: Film = {
  ...filmOf([{ ...shotOf({ id: "p1", name: "one.png", tall: false, long: true }, 0), page: { from: 0.1, to: 0.8, part: [0.25, 1] } }, { ...shotOf({ id: "p1", name: "one.png", tall: false, long: false }, 1), text: "Überschrift 🎞️", camera: { move: "Aimed", from: { x: 0.5, y: 0.5, zoom: 1 }, to: { x: 0.2, y: 0.7, zoom: 3 }, spot: { x: 0.12, y: 0.8 }, pointer: true, part: [0, 0.4] }, backdrop: "#12abcd", enter: "Wipe" }], false),
  title: "もの",
  sound: { media: "s1", name: "beat.mp3", volume: 55, start: 1.25, fade: false },
};
const packed = () => pack(own, (id) => files[id]);
const without = (film: Film) => ({ ...film, sound: { ...film.sound, media: null }, shots: film.shots.map(({ id: _, ...shot }) => ({ ...shot, picture: null })) });

/** A file by hand: a manifest and what follows it. */
const written = (manifest: unknown, ...rest: BlobPart[]) => {
  const text = new Blob([typeof manifest === "string" ? manifest : JSON.stringify(manifest)]);
  const size = new DataView(new ArrayBuffer(4));
  size.setUint32(0, text.size);
  return new Blob([size, text, ...rest]);
};

describe("project files", () => {
  it("bring back the film and its files", async () => {
    const { film, files: found } = await unpack(packed());
    expect(without(film)).toEqual(without(own));
    // The same picture in two shots is kept once, under a new name.
    expect(found.size).toBe(2);
    const [first, second] = film.shots.map((shot) => (shot.picture && "media" in shot.picture ? shot.picture.media : ""));
    expect(first).toBe(second);
    expect(first).not.toBe("p1");
    expect(found.get(first)?.kind).toBe("image");
    expect(await found.get(first)?.file.text()).toBe("a picture");
    expect(found.get(first)?.file.type).toBe("image/png");
    expect(await found.get(film.sound?.media ?? "")?.file.text()).toBe("some music");
  });

  it("hold the sample film without any files", async () => {
    const sample = sampleFilm(false);
    const { film, files: none } = await unpack(pack(sample, () => undefined));
    expect(none.size).toBe(0);
    expect(film.shots.map(({ textKey }) => textKey)).toEqual(sample.shots.map(({ textKey }) => textKey));
  });

  it("are refused when they are damaged", async () => {
    const good = packed();
    const bad: Blob[] = [
      new Blob([]),
      new Blob(["PK, this is something else entirely"]),
      good.slice(0, -1),
      new Blob([good, "tail"]),
      written("{ not json"),
      written({ version: "motionforge-3" }),
      written({ version: "motionforge-2", film: { ...own, shots: [] }, files: [] }),
      written({ version: "motionforge-2", film: { ...own, format: "2:1" }, files: [] }),
      // A picture that the file does not hold.
      written({ version: "motionforge-2", film: { ...own, sound: null }, files: [] }),
      pack(changeShot(sampleFilm(false), 0, { seconds: 1e9 }), () => undefined),
      pack(changeShot(sampleFilm(false), 0, { seconds: Number.NaN }), () => undefined),
      pack(changeShot(sampleFilm(false), 0, { picture: { sample: 7 } }), () => undefined),
      pack(changeShot(sampleFilm(false), 0, { text: "x".repeat(91) }), () => undefined),
      pack(changeShot(sampleFilm(false), 0, { page: { from: 0, to: 1.5 } }), () => undefined),
    ];
    for (const blob of bad) await expect(unpack(blob)).rejects.toThrow("damaged");
  });

  it("are not written with a picture missing", () => {
    expect(() => pack(own, () => undefined)).toThrow("missing");
  });

  it("from the first version still open", async () => {
    const first = written(
      {
        version: "motionforge-1",
        shots: [
          { name: "Test", headline: "Old words", motion: "Pan right", duration: 2.5, image: 0 },
          { name: "", headline: "", motion: "Drift", duration: 4, sample: 2 },
        ],
        active: 1,
        format: "4:5",
        look: { theme: "Moss", frame: "Plain", movement: 45, transition: "Slide", blendTime: 0.3, brand: "こんにちは" },
        images: [{ size: 6, type: "image/png" }],
        sound: { name: "old.mp3", size: 5, volume: 80, start: 2 },
      },
      "pixels",
      "sound",
    );
    const { film, files: found } = await unpack(first);
    expect(film).toMatchObject({ format: "4:5", look: { backdrop: "Moss", frame: "Plain", energy: 45, transition: "Slide", blend: 0.3, brand: "こんにちは" }, sound: { name: "old.mp3", volume: 80, start: 2 } });
    // What it called "Pan right" went left, and still does.
    expect(film.shots[0]).toMatchObject({ text: "Old words", seconds: 2.5, camera: { move: "Pan left" } });
    expect(film.shots[1]).toMatchObject({ picture: { sample: 2 }, camera: { move: "Drift" } });
    const [image] = [...found.values()];
    expect(await image.file.text()).toBe("pixels");
    expect(await found.get(film.sound?.media ?? "")?.file.text()).toBe("sound");
  });
});
