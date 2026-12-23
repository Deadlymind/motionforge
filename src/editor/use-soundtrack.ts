"use client";
// The music under the film: its sound for the player, its outline and its beats
// for the timeline.
import { useCallback, useEffect, useMemo, useState } from "react";
import { explain } from "@/film/media-error";
import { beatsInFilm, longest } from "@/film/schedule";
import type { Film } from "@/film/types";
import { t } from "@/i18n";
import { toast } from "@/kit";
import type { Library } from "@/player/library";
import type { Player } from "@/player/player";
import type { Heard } from "@/player/Timeline";
import type { Rhythm } from "@/sound/beat";
import type { SongFacts } from "@/sound/facts";
import { builtInLength, type Track } from "@/sound/tracks";

export type Soundtrack = {
  /** Null while there is none, or while it is still being read. */
  track: Track | null;
  /** The file is gone from this browser, or it cannot be read. */
  lost: boolean;
  heard: Heard | null;
  /** How fast the music goes, or null while nobody knows. */
  speed: Pick<Rhythm, "tempo" | "range"> | null;
  /** Moments of the film on which a beat falls. */
  beats: readonly number[];
  /** The same until any other moment, for a film that is about to become longer. */
  beatsUntil: (end: number) => readonly number[];
};

export function useSoundtrack({ film, length, library, player, song, booted }: { film: Film; length: number; library: Library; player: Player; song: SongFacts; booted: boolean }): Soundtrack {
  const [{ track, lost }, setState] = useState<{ track: Track | null; lost: boolean }>({ track: null, lost: false });
  const media = film.sound ? film.sound.media : undefined;
  useEffect(() => {
    setState({ track: null, lost: false });
    if (media === undefined || !booted) return;
    let active = true;
    library
      .track(media)
      .then((next) => {
        if (active) setState({ track: next, lost: false });
      })
      .catch((error) => {
        if (!active) return;
        setState({ track: null, lost: true });
        // A file that is gone has already been reported when the film was opened.
        if (media === null || library.has(media)) toast.error(t(explain(error, "The sound could not be made in this browser.")), { id: "music" });
      });
    return () => {
      active = false;
    };
  }, [media, library, booted]);

  const { volume = 0, start = 0, fade = false } = film.sound ?? {};
  useEffect(() => {
    player.setSound(track ? { buffer: track.buffer, volume, start, fade } : media !== undefined && !lost ? "coming" : null);
  }, [player, track, media, lost, volume, start, fade]);

  // What the built-in track looks like is known from the start, before it has been made.
  const facts = track ?? (media === null ? { peaks: song.peaks, rhythm: song } : null);
  const rhythm = facts?.rhythm.beats;
  const trackLength = track?.buffer.duration ?? builtInLength;
  const beatsUntil = useCallback((end: number) => (rhythm ? beatsInFilm(rhythm, trackLength, start, end) : []), [rhythm, trackLength, start]);
  // A little beyond the end, for a last shot that is being made longer.
  const beats = useMemo(() => beatsUntil(length + longest), [beatsUntil, length]);
  const name = film.sound?.name ?? "";
  const peaks = facts?.peaks;
  const heard = useMemo(() => (peaks ? { name, peaks, beats } : null), [peaks, name, beats]);
  return { track, lost, heard, speed: facts?.rhythm ?? null, beats, beatsUntil };
}
