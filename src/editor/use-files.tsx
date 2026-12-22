"use client";
// Everything that comes into the editor as a file, from wherever it comes, and
// the project that goes out again.
import { type ReactNode, useRef } from "react";
import { changeShot, filmOf, type Found, insertShots, shotOf } from "@/film/edit";
import { explain } from "@/film/media-error";
import { kindOf, wholePage } from "@/film/page";
import { pack, projectEnding, unpack } from "@/film/project";
import { isSample } from "@/film/sample";
import { mostShots } from "@/film/schedule";
import type { Film } from "@/film/types";
import { plural, t } from "@/i18n";
import { fileName, save, toast, useIntake } from "@/kit";
import { type LeftOut, tellLeftOut } from "@/player/left-out";
import type { Library } from "@/player/library";
import type { Phase } from "@/player/Timeline";
import { usePicker } from "./use-picker";

const pictures = ".png,.jpg,.jpeg,.webp,.avif,.gif,.bmp,image/*";
const sounds = ".mp3,.m4a,.wav,.ogg,.flac,.aac,.opus,audio/*";
const isSound = (file: File): boolean => file.type.startsWith("audio/") || /\.(mp3|m4a|wav|ogg|flac|aac|opus)$/i.test(file.name);
const isProject = (file: File): boolean => file.name.toLowerCase().endsWith(`.${projectEnding}`);

type Needs = {
  library: Library;
  film: Film;
  /** Sample headlines in the visitor's language, for the name of the project file. */
  shown: Film;
  index: number;
  /** Resolves when the kept film is on the desk. Files that come earlier wait for it. */
  opened: Promise<void>;
  attempt: (film: Film, phase: Phase) => void;
  goTo: (index: number, film: Film) => void;
  undo: () => void;
};
export type Files = {
  /** Hidden file fields. */
  fields: ReactNode;
  addPictures: () => void;
  replacePicture: () => void;
  addSound: () => void;
  openProject: () => void;
  saveProject: () => void;
};

export function useFiles({ library, film, shown, index, opened, attempt, goTo, undo }: Needs): Files {
  const latest = useRef({ film, index });
  latest.current = { film, index };
  const back = () => ({ label: t("Undo"), onClick: undo });

  /** Reads pictures one by one. A bad one is left out, the others stay. */
  const read = async (files: readonly File[]): Promise<{ good: Found[]; tall: boolean }> => {
    const good: Found[] = [];
    const bad: LeftOut[] = [];
    let tall = 0;
    for (const file of files.slice(0, mostShots)) {
      try {
        const id = await library.addPicture(file);
        const size = library.small(id);
        const kind = size ? kindOf(size) : { tall: false, long: false };
        if (kind.tall) tall += 1;
        good.push({ id, name: file.name, ...kind });
      } catch (error) {
        bad.push({ name: file.name, why: explain(error, "This picture is damaged, or this browser cannot read it.") });
      }
    }
    tellLeftOut(bad);
    return { good, tall: tall * 2 > good.length };
  };

  const listen = async (file: File, alone: boolean): Promise<Film["sound"] | undefined> => {
    try {
      const { id, track } = await library.addSound(file);
      const { tempo, beats } = track.rhythm;
      if (alone) {
        if (beats.length) toast.success(t("{name} plays under your film.", { name: file.name }), { id: "music", description: t("{tempo} beats a minute. The cuts can now follow them.", { tempo: Math.round(tempo ?? 0) }) });
        else toast.success(t("No steady beat was found in this track."), { id: "music", description: t("You can still place the cuts by hand, next to the waveform.") });
      }
      return { media: id, name: file.name, volume: 80, start: 0, fade: true };
    } catch (error) {
      toast.error(t(explain(error, "This browser cannot read that sound file. Try an MP3, M4A or WAV file.")));
      return undefined;
    }
  };

  const open = async (file: File) => {
    try {
      const { film: next, files } = await unpack(file);
      let { sound } = next;
      for (const [id, { file: one, kind }] of files) {
        if (kind === "image") await library.addPicture(one, id);
        // A film from another browser may have music that this one cannot read. The pictures are still worth opening.
        else
          await library.addSound(one, id).catch(() => {
            sound = null;
          });
      }
      const before = latest.current.film;
      const named = { ...next, sound, title: next.title || file.name.replace(/\.[^.]+$/, "").slice(0, 80) };
      attempt(named, "done");
      goTo(0, named);
      toast.success(t("{name} is open.", { name: file.name }), {
        id: "opened",
        description: next.sound && !sound ? t("Its music was left out, because this browser cannot read that file.") : undefined,
        action: { label: t("Undo"), onClick: () => attempt(before, "done") },
      });
    } catch (error) {
      toast.error(t(explain(error, "This file is damaged or is not a MotionForge project.")));
    }
  };

  const take = async (files: readonly File[]) => {
    await opened;
    const project = files.find(isProject);
    if (project) return open(project);
    const music = files.find(isSound);
    const images = files.filter((file) => !isSound(file));
    const sound = music && (await listen(music, !images.length));
    const { good, tall } = await read(images);
    if (!good.length && !sound) return;
    const { film: now, index: at } = latest.current;
    let refused = Math.max(0, images.length - mostShots);
    if (good.length && isSample(now)) {
      // The sample is there to try things out. The first own pictures begin a film of one's own.
      const own = filmOf(good.map(shotOf), tall, sound ?? now.sound);
      attempt(own, "done");
      goTo(0, own);
      toast.success(plural(good.length, "Your film has {count} shot.", "Your film has {count} shots."), { id: "added", description: t("The sample film made room for it."), action: back() });
    } else {
      const { film: next, left } = insertShots(
        now,
        at,
        good.map((one, order) => shotOf(one, order + at)),
      );
      const whole = sound ? { ...next, sound } : next;
      attempt(whole, "done");
      if (good.length) goTo(at + 1, whole);
      refused += left;
    }
    if (refused) toast.error(plural(refused, "{count} picture did not fit.", "{count} pictures did not fit."), { description: t("A film holds up to {count} shots.", { count: mostShots }) });
  };

  const replace = async (file: File) => {
    const { good } = await read([file]);
    if (!good.length) return;
    const { film: now, index: at } = latest.current;
    // A title card that gets a picture moves its words out of the way.
    const room = now.shots[at].picture ? {} : ({ place: "Above", camera: { move: "Push in" } } as const);
    const [{ id, name, long }] = good;
    attempt(changeShot(now, at, { picture: { media: id }, name, page: long ? wholePage : undefined, ...room }), "done");
  };

  const saveProject = () => {
    try {
      const name = film.title || shown.shots.find((one) => one.text.trim())?.text || "motionforge";
      save(
        pack(film, (id) => library.file(id)),
        fileName(name, projectEnding, "motionforge"),
        { next: [] },
      );
    } catch (error) {
      toast.error(t(explain(error, "The project could not be saved.")));
    }
  };

  const intake = useIntake({ accept: `${pictures},${sounds},.${projectEnding}`, multiple: true, dropText: t("Drop screenshots, music or a project into the film"), onFiles: (files) => void take(files) });
  const music = usePicker(sounds, (file) => void take([file]));
  const project = usePicker(`.${projectEnding}`, (file) => void open(file));
  const picture = usePicker(pictures, (file) => void replace(file));
  return {
    fields: (
      <>
        {intake.field}
        {music.field}
        {project.field}
        {picture.field}
      </>
    ),
    addPictures: intake.pick,
    replacePicture: picture.pick,
    addSound: music.pick,
    openProject: project.pick,
    saveProject,
  };
}
