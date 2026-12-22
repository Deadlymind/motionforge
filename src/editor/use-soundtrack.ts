"use client";
// The music under the film: its sound for the player, its outline and its beats
// for the timeline.
import { useEffect, useMemo, useState } from "react";
import { explain } from "@/film/media-error";
import { beatsInFilm, longest } from "@/film/schedule";
import type { Film } from "@/film/types";
import { t } from "@/i18n";
import { toast } from "@/kit";
import type { Library } from "@/player/library";
import type { Player } from "@/player/player";
import type { Heard } from "@/player/Timeline";
import type { SongFacts } from "@/sound/facts";
import { builtInLength, builtInTrack, openTrack, type Track } from "@/sound/tracks";

export type Soundtrack = {
  /** Null while there is none, or while it is still being read. */
  track: Track | null;
  heard: Heard | null;
  tempo: number | null;
  /** Moments of the film on which a beat falls. */
  beats: readonly number[];
};

export function useSoundtrack({ film, length, library, player, song, booted }: { film: Film; length: number; library: Library; player: Player; song: SongFacts; booted: boolean }): Soundtrack {
  const [track, setTrack] = useState<Track | null>(null);
  const media = film.sound ? film.sound.media : undefined;
  useEffect(() => {
    setTrack(null);
    if (media === undefined || !booted) return;
    let active = true;
    const file = media === null ? undefined : library.file(media);
    if (media !== null && !file) return;
    (file ? openTrack(file) : builtInTrack())
      .then((next) => {
        if (active) setTrack(next);
      })
      .catch((error) => {
        if (active) toast.error(t(explain(error, "The sound could not be made in this browser.")));
      });
    return () => {
      active = false;
    };
  }, [media, library, booted]);

  const { volume = 0, start = 0, fade = false } = film.sound ?? {};
  useEffect(() => {
    player.setSound(track ? { buffer: track.buffer, volume, start, fade } : null);
  }, [player, track, volume, start, fade]);

  // What the built-in track looks like is known from the start, before it has been made.
  const facts = track ?? (media === null ? { peaks: song.peaks, rhythm: song } : null);
  const rhythm = facts?.rhythm.beats;
  const trackLength = track?.buffer.duration ?? builtInLength;
  // A little beyond the end, for a last shot that is being made longer.
  const beats = useMemo(() => (rhythm ? beatsInFilm(rhythm, trackLength, start, length + longest) : []), [rhythm, trackLength, start, length]);
  const name = film.sound?.name ?? "";
  const peaks = facts?.peaks;
  const heard = useMemo(() => (peaks ? { name, peaks, beats } : null), [peaks, name, beats]);
  return { track, heard, tempo: facts?.rhythm.tempo ?? null, beats };
}
