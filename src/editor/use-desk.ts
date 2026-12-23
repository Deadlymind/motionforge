"use client";
// The film under the playhead and everything that can be done to it.
import { useCallback } from "react";
import { aimedCamera, changeCamera, filmOf, insertShots, titleCard } from "@/film/edit";
import { showpiece } from "@/film/paint";
import { isSample, sampleFilm } from "@/film/sample";
import { duplicate, everyBeats, fitToBeats, lengthOf, mostShots, nearest, reachOf, remove, reorder, setLength, shortest, splitAt, startsOf } from "@/film/schedule";
import type { Film } from "@/film/types";
import { plural, t } from "@/i18n";
import { toast } from "@/kit";
import type { Player } from "@/player/player";
import type { Desk } from "./desk";
import type { Files } from "./use-files";
import type { Filing } from "./use-film";
import type { Soundtrack } from "./use-soundtrack";

/** Goes to a moment that shows what a shot is about, or to its beginning while the film runs. */
export const visit = (player: Player, film: Film, to: number): void => {
  const next = Math.max(0, Math.min(film.shots.length - 1, to));
  const time = player.playing ? startsOf(film.shots)[next] : showpiece(film, next);
  // The clock has to know a longer film before it can go there.
  player.setLength(lengthOf(film.shots));
  player.seek(time);
};

type Needs = Pick<Desk, "shown" | "index" | "supplies" | "snap" | "setSnap"> & {
  filing: Filing;
  files: Files;
  soundtrack: Soundtrack;
  player: Player;
  /** Opens the words of the shot, ready to type. */
  write: () => void;
  setAiming: (shot: string | null) => void;
  /** Says what happened to people who cannot see it. */
  announce: (news: string) => void;
};

export function useDesk({ filing, files, soundtrack, player, shown, index, supplies, snap, setSnap, write, setAiming, announce }: Needs): Desk {
  const { film, attempt, tell, forget } = filing;
  const { set } = filing.history;
  const { beats, beatsUntil, ...music } = soundtrack;
  const shot = film.shots[index];
  const edit = useCallback((change: (film: Film) => Film, label?: string) => set((now) => change(now), label), [set]);

  /** Says so when not one more shot fits. */
  const full = (): boolean => {
    if (film.shots.length < mostShots) return false;
    toast.error(t("A film holds up to {count} shots.", { count: mostShots }), { id: "split" });
    return true;
  };
  const setShots = (shots: Film["shots"], to: number, message: string) => {
    const next = { ...film, shots };
    attempt(next, "done");
    visit(player, next, to);
    announce(message);
  };
  /** Puts the cuts on beats, `count` of them in every shot, or each on the nearest one. */
  const fitWith = (count?: number) => {
    const known = beatsUntil(reachOf(film.shots, count));
    const shots = count ? everyBeats(film.shots, known, count) : fitToBeats(film.shots, known);
    if (!shots) {
      toast.error(t("There is no beat to fit to. Add music with a steady beat."), { id: "beat" });
      return;
    }
    const next = { ...film, shots };
    attempt(next, "done");
    visit(player, next, index);
    const cuts = startsOf(shots).slice(1);
    // A shot has its longest length, and some music is silent for longer than that.
    const hits = cuts.filter((cut) => nearest(known, cut, 0.03) !== undefined).length;
    tell("beat", !cuts.length ? t("The film ends on a beat.") : hits < cuts.length ? plural(hits, "{count} of {all} cuts on a beat", "{count} of {all} cuts on a beat", { all: cuts.length }) : plural(hits, "{count} cut is on the beat.", "All {count} cuts are on the beat."));
  };

  return {
    film,
    shown,
    index,
    shot,
    supplies,
    ...music,
    beats,
    snap,
    setSnap,
    edit,
    attempt,
    goTo: (to) => visit(player, shown, to),
    show: (end) => {
      const start = startsOf(film.shots)[index];
      player.pause();
      // Someone who aims the camera looks at the end of the shot.
      if (!end) setAiming(null);
      // Behind the transition from the shot before, and ahead of the next one.
      player.seek(end ? start + shot.seconds - 0.02 : start + Math.min(film.look.blend, shot.seconds / 3));
    },
    playShot: () => {
      const from = startsOf(film.shots)[index];
      setAiming(null);
      // It stops just before the next shot begins.
      player.playRange(from, from + shot.seconds - 0.02);
    },
    aim: () => {
      if (!shot.picture) return;
      player.pause();
      if (shot.camera.move !== "Aimed" || shot.camera.part) edit((now) => changeCamera(now, index, aimedCamera(now, now.shots[index])));
      setAiming(shot.id);
    },
    split: () => {
      if (full()) return;
      const halves = splitAt(film.shots, player.time);
      if (!halves) {
        toast.error(t("There is nothing to split here."), { id: "split", description: t("Move the playhead further away from the edge of the shot.") });
        return;
      }
      attempt({ ...film, shots: halves.shots }, "done");
      announce(t("Shot {number} was split in two.", { number: halves.index }));
    },
    endHere: () => {
      const start = startsOf(film.shots)[index];
      // Nobody hits a key right on the beat, so the nearest beat is meant.
      const end = (snap && player.playing && nearest(beats, player.time, 0.5)) || player.time;
      if (end - start < shortest) {
        if (!player.playing) toast.error(t("The shot would be too short."), { id: "split", description: t("Move the playhead further away from the edge of the shot.") });
        return;
      }
      attempt({ ...film, shots: setLength(film.shots, index, end - start) }, "done");
      announce(t("Shot {number} ends here.", { number: index + 1 }));
    },
    duplicate: () => {
      if (!full()) setShots(duplicate(film.shots, index), index + 1, t("Shot {number} was duplicated.", { number: index + 1 }));
    },
    remove: () => {
      if (film.shots.length > 1) setShots(remove(film.shots, index), Math.min(index, film.shots.length - 2), t("Shot {number} was deleted.", { number: index + 1 }));
    },
    move: (by) => {
      const to = index + by;
      if (to >= 0 && to < film.shots.length) setShots(reorder(film.shots, index, to), to, t("The shot is now number {number}.", { number: to + 1 }));
    },
    fit: () => fitWith(),
    every: fitWith,
    addPictures: files.addPictures,
    replacePicture: files.replacePicture,
    addSound: files.addSound,
    openProject: files.openProject,
    saveProject: files.saveProject,
    addCard: () => {
      if (full()) return;
      const { film: next } = insertShots(film, index, [titleCard("")]);
      attempt(next, "done");
      visit(player, next, index + 1);
      write();
    },
    useBuiltIn: () => edit((now) => ({ ...now, sound: { media: null, name: "", volume: 70, start: 0, fade: true } })),
    removeSound: () => {
      edit((now) => ({ ...now, sound: null }));
      // It is about music that is gone.
      toast.dismiss("music");
    },
    startNew: () => {
      attempt({ ...filmOf([titleCard("")], false), format: film.format }, "done");
      player.seek(0);
      write();
      tell("opened", t("A new film with one title card."), t("Write its headline, or drop in your screenshots."));
    },
    startSample: () => {
      attempt(sampleFilm(), "done");
      forget();
      player.seek(0);
      if (!isSample(film)) tell("opened", t("The sample film is open."));
    },
  };
}
