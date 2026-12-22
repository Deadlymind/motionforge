"use client";
// Takes a film from the home page to the editor. Both live on the same
// address, so the storage of the browser carries it over.
import type { Film } from "@/film/types";
import { readKey, removeKey, writeKey } from "@/kit";
import type { Library } from "./library";

type Parcel = { film: Film; time: number; at: number };
const key = "handover";

export async function leaveFilm(film: Film, time: number, library: Library): Promise<boolean> {
  try {
    await library.settled();
    if (!library.holds(film)) return false;
    await writeKey(key, { film, time, at: Date.now() } satisfies Parcel);
    return true;
  } catch {
    return false;
  }
}

/** Takes the parcel, once. One that was left long ago is not what someone expects to find. */
export async function takeFilm(): Promise<Parcel | null> {
  try {
    const parcel = await readKey<Parcel>(key);
    if (!parcel) return null;
    await removeKey(key);
    return Date.now() - parcel.at < 10 * 60 * 1000 ? parcel : null;
  } catch {
    return null;
  }
}
