"use client";
// The pictures and sounds of a film. A film only holds their ids; the files
// themselves live here and, so that nothing is lost, in the storage of this
// browser.
import { MediaError } from "@/film/media-error";
import { kindOf } from "@/film/page";
import type { Still } from "@/film/paint";
import type { Film } from "@/film/types";
import { newId } from "@/film/types";
import { readKey, removeKey, writeKey } from "@/kit";
import { builtInTrack, openTrack, type Track } from "@/sound/tracks";

const largestPicture = 35 * 1024 * 1024;
const pictureTypes = /^image\/(png|jpeg|webp|avif|gif|bmp)$/;
/** Longest side of a picture for the finished video, and of the small copy that is always at hand. */
const fullSide = 2880;
const smallSide = 960;
/** A long page may have more pixels than that, as far as every browser can draw them. */
const mostPixels = 16e6;
const longestSide = 16_000;
/** Bytes of large pictures kept open at once. The rest are opened again when the film comes to them. */
const room = 220 * 1024 * 1024;

type Kept = { kind: "image" | "audio"; file: File; width?: number; height?: number };
type Item = Kept & Partial<Holes> & { id: string; small?: ImageBitmap; full?: ImageBitmap; opening?: Promise<void>; used: number; stored: boolean };

const mediaKey = (id: string): string => `media:${id}`;
const indexKey = "media-index";
/** A lock that every tab with an open film shares, so that no other tab clears its files away. */
const inUse = "motionforge-media";
/** Some browsers have locks only on secure pages. */
const locksHere = (): LockManager | undefined => navigator.locks;

async function shrink(source: ImageBitmap, side: number, pixels: number): Promise<ImageBitmap> {
  const { width, height } = source;
  // Of a long page only a part is seen at once, so its width has to be sharp, whatever its length.
  const seen = kindOf(source).long ? width : Math.max(width, height);
  const scale = Math.min(1, side / seen, Math.sqrt(pixels / (width * height)), longestSide / Math.max(width, height));
  if (scale === 1) return createImageBitmap(source);
  return createImageBitmap(source, { resizeWidth: Math.max(1, Math.round(width * scale)), resizeHeight: Math.max(1, Math.round(height * scale)), resizeQuality: "high" });
}

/** `clear`: one can see through a part of the picture. `free`: through so much of it that it is a logo, or a window with its shadow. */
type Holes = { clear: boolean; free: boolean };
/** A look at a small copy is enough. */
const glance = 96;
function holesIn(image: ImageBitmap): Holes {
  const canvas = document.createElement("canvas");
  canvas.width = glance + 1;
  canvas.height = glance;
  const c = canvas.getContext("2d", { willReadFrequently: true });
  const none: Holes = { clear: false, free: false };
  if (!c) return none;
  c.drawImage(image, 0, 0, glance, glance);
  // The last column is solid. Browsers that hand out noise instead of pixels give themselves away there.
  c.fillRect(glance, 0, 1, glance);
  const { data } = c.getImageData(0, 0, glance + 1, glance);
  let open = 0;
  let holes = 0;
  for (let at = 0; at < data.length; at += 4) {
    const solid = data[at + 3];
    if ((at / 4) % (glance + 1) === glance) {
      if (solid !== 255) return none;
      continue;
    }
    if (solid < 250) open += 1;
    if (solid < 128) holes += 1;
  }
  return { clear: open > 0, free: holes > glance ** 2 * 0.03 };
}

export const mediaOf = (film: Film): string[] => {
  const ids = film.shots.flatMap((shot) => (shot.picture && "media" in shot.picture ? [shot.picture.media] : []));
  if (film.sound?.media) ids.push(film.sound.media);
  return [...new Set(ids)];
};

export class Library {
  #items = new Map<string, Item>();
  #listeners = new Set<() => void>();
  #clock = 0;
  #index: Promise<unknown> = Promise.resolve();
  #storing = new Set<Promise<void>>();
  #release: (() => void) | undefined;
  /** False once this browser has refused to store something. */
  keeps = true;

  /** Called when a large picture has been opened, or a file has been stored. */
  onChange = (listener: () => void): (() => void) => {
    this.#listeners.add(listener);
    return () => {
      this.#listeners.delete(listener);
    };
  };
  #tell(): void {
    for (const listener of this.#listeners) listener();
  }

  file(id: string): File | undefined {
    return this.#items.get(id)?.file;
  }
  has(id: string): boolean {
    return this.#items.has(id);
  }
  /** True when every file of this film is safe in the storage of the browser. Nobody waits for those that are gone. */
  holds(film: Film): boolean {
    return mediaOf(film).every((id) => this.#items.get(id)?.stored ?? true);
  }
  /** The music of a film, decoded and studied. Asking twice costs nothing. */
  async track(media: string | null): Promise<Track> {
    if (media === null) return builtInTrack();
    const file = this.file(media);
    if (!file) throw new MediaError("The music of this film is missing. Add it again, or remove it.");
    return openTrack(file);
  }

  /** What the painter draws: the large picture when it is open, the small copy until then. */
  still = (id: string): Still | null => {
    const item = this.#items.get(id);
    if (!item?.small) return null;
    item.used = ++this.#clock;
    if (!item.full && !item.opening) void this.#open(item).catch(() => undefined);
    return { image: item.full ?? item.small, width: item.width ?? item.small.width, height: item.height ?? item.small.height, clear: !!item.clear };
  };

  /** The small copy, for thumbnails. */
  small = (id: string): Still | null => {
    const item = this.#items.get(id);
    return item?.small ? { image: item.small, width: item.width ?? item.small.width, height: item.height ?? item.small.height, clear: !!item.clear } : null;
  };

  /** True for a picture that needs no frame, such as a logo with a see-through ground. */
  free(id: string): boolean {
    return !!this.#items.get(id)?.free;
  }

  /** Opens these pictures at full size and waits for them. */
  async ready(ids: readonly string[]): Promise<void> {
    await Promise.all(
      ids.map(async (id) => {
        const item = this.#items.get(id);
        if (item?.kind !== "image") return;
        item.used = ++this.#clock;
        if (!item.full) await this.#open(item);
      }),
    );
  }

  #open(item: Item): Promise<void> {
    item.opening ??= (async () => {
      try {
        const source = await createImageBitmap(item.file);
        const full = await shrink(source, fullSide, mostPixels);
        source.close();
        item.full = full;
        this.#makeRoom(item);
        this.#tell();
      } finally {
        item.opening = undefined;
      }
    })();
    return item.opening;
  }

  #makeRoom(newest: Item): void {
    const open = [...this.#items.values()].filter((item) => item.full).sort((a, b) => b.used - a.used);
    let bytes = 0;
    for (const item of open) {
      bytes += (item.full?.width ?? 0) * (item.full?.height ?? 0) * 4;
      if (bytes > room && item !== newest) {
        item.full?.close();
        item.full = undefined;
      }
    }
  }

  async addPicture(file: File, id = newId()): Promise<string> {
    if (file.type && !pictureTypes.test(file.type)) throw new MediaError("Choose PNG, JPEG, WebP, AVIF, GIF or BMP images.");
    if (file.size > largestPicture) throw new MediaError("Images must be smaller than 35 MB.");
    await this.#read(file, id, false);
    this.#keep(id);
    return id;
  }

  async #read(file: File, id: string, stored: boolean): Promise<void> {
    let source: ImageBitmap;
    try {
      source = await createImageBitmap(file);
    } catch {
      throw new MediaError("This picture is damaged, or this browser cannot read it.");
    }
    try {
      const { width, height } = source;
      const small = await shrink(source, smallSide, smallSide ** 2);
      this.#items.set(id, { id, kind: "image", file, width, height, small, ...holesIn(small), used: ++this.#clock, stored });
    } finally {
      source.close();
    }
  }

  async addSound(file: File, id = newId()): Promise<{ id: string; track: Track }> {
    const track = await openTrack(file);
    this.#items.set(id, { id, kind: "audio", file, used: ++this.#clock, stored: false });
    this.#keep(id);
    return { id, track };
  }

  /** Resolves when every file has been stored, or refused. */
  async settled(): Promise<void> {
    while (this.#storing.size) await Promise.all(this.#storing);
  }

  #keep(id: string): void {
    const job: Promise<void> = this.#store(id).finally(() => this.#storing.delete(job));
    this.#storing.add(job);
  }

  async #store(id: string): Promise<void> {
    const item = this.#items.get(id);
    if (!item) return;
    this.#hold();
    try {
      const { kind, file, width, height } = item;
      await writeKey(mediaKey(id), { kind, file, width, height } satisfies Kept);
      await this.#list((ids) => [...new Set([...ids, id])]);
      item.stored = true;
    } catch {
      this.keeps = false;
    }
    this.#tell();
  }

  /** The storage has no list of its own keys, so one is kept next to the files. Changes wait for each other. */
  #list(change: (ids: string[]) => string[]): Promise<void> {
    const next = this.#index.then(async () => {
      const ids = (await readKey<string[]>(indexKey)) ?? [];
      await writeKey(indexKey, change(ids));
    });
    this.#index = next.catch(() => undefined);
    return next;
  }

  /** Brings back the files of a film that was kept. Returns the ids that could not be found. */
  async restore(film: Film): Promise<string[]> {
    const lost: string[] = [];
    await Promise.all(
      mediaOf(film)
        .filter((id) => !this.has(id))
        .map(async (id) => {
          try {
            const kept = await readKey<Kept>(mediaKey(id));
            if (!kept) throw new Error("missing");
            if (kept.kind === "image") await this.#read(kept.file, id, true);
            else this.#items.set(id, { ...kept, id, used: ++this.#clock, stored: true });
          } catch {
            lost.push(id);
          }
        }),
    );
    this.#tell();
    return lost;
  }

  /** Removes files from the storage that none of these films uses any more, unless another tab has a film open. */
  async tidy(films: readonly Film[]): Promise<void> {
    const locks = locksHere();
    await (locks ? locks.request(inUse, { ifAvailable: true }, (lock) => (lock ? this.#clean(films) : undefined)).catch(() => undefined) : this.#clean(films));
    this.#hold();
  }

  /** Tells the other tabs that files are in use here, until this page is left. */
  #hold(): void {
    if (this.#release) return;
    const held = new Promise<void>((resolve) => {
      this.#release = resolve;
    });
    // A page that is left may be put aside instead of being closed. It opens its film again when someone comes back.
    window.addEventListener("pagehide", () => this.#release?.(), { once: true });
    void locksHere()
      ?.request(inUse, { mode: "shared" }, () => held)
      .catch(() => undefined);
  }

  async #clean(films: readonly Film[]): Promise<void> {
    const wanted = new Set(films.flatMap(mediaOf));
    await this.#list((ids) => {
      const gone = ids.filter((id) => !wanted.has(id) && !this.#items.has(id));
      for (const id of gone) void removeKey(mediaKey(id)).catch(() => undefined);
      return ids.filter((id) => !gone.includes(id));
    }).catch(() => undefined);
  }

  /** True while a film is open in another tab, which would keep it again. */
  static async inUse(): Promise<boolean> {
    const locks = await locksHere()
      ?.query()
      .catch(() => undefined);
    return !!locks?.held?.some(({ name }) => name === inUse);
  }

  /** Forgets every stored file. */
  static async clear(): Promise<void> {
    const ids = (await readKey<string[]>(indexKey).catch(() => undefined)) ?? [];
    await Promise.all([...ids.map((id) => removeKey(mediaKey(id)).catch(() => undefined)), removeKey(indexKey).catch(() => undefined)]);
  }

  dispose(): void {
    this.#release?.();
    this.#release = undefined;
    for (const item of this.#items.values()) {
      item.small?.close();
      item.full?.close();
    }
    this.#items.clear();
    this.#listeners.clear();
  }
}
