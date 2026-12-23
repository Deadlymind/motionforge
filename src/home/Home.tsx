"use client";
// The home page is an edit bay with a film about itself on the desk. The film
// is a real one: it can be scrubbed, rewritten, filled with other pictures and
// taken along to the editor.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { aimAt } from "@/film/camera";
import { aimedCamera, changeCamera, type Found } from "@/film/edit";
import { explain } from "@/film/media-error";
import { kindOf, wholePage } from "@/film/page";
import { isSample, presented, sampleFilm } from "@/film/sample";
import { cue, lengthOf } from "@/film/schedule";
import type { Film, Format, Spot } from "@/film/types";
import { t } from "@/i18n";
import { toast, useCommands, useIntake } from "@/kit";
import { leaveFilm } from "@/player/handover";
import { type LeftOut, tellLeftOut } from "@/player/left-out";
import { Library } from "@/player/library";
import { layoutOn, pageNow } from "@/player/locate";
import { useMedia, usePlayer, usePlaying, useSupplies, useVisible } from "@/player/use-player";
import type { SongFacts } from "@/sound/facts";
import { builtInTrack } from "@/sound/tracks";
import { useLocale } from "@/use-locale";
import { Beat } from "./Beat";
import { Delivery } from "./Delivery";
import { Hero } from "./Hero";
import { Moves } from "./Moves";
import { Shapes } from "./Shapes";
import "./home.css";

export function Home({ song }: { song: SongFacts }) {
  const language = useLocale();
  const [film, setFilm] = useState<Film>(() => sampleFilm(false));
  const [touched, setTouched] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [library] = useState(() => new Library());
  const latest = useRef(film);
  latest.current = film;
  const player = usePlayer(lengthOf(film.shots), { muted: true, loop: true });
  const playing = usePlaying(player);
  const calm = useMedia("(prefers-reduced-motion: reduce)");
  // biome-ignore lint/correctness/useExhaustiveDependencies: the headlines follow the language
  const shown = useMemo(() => presented(film), [film, language]);
  const supplies = useSupplies(shown.shots, library.still, library.small);
  const [hero, heroSeen] = useVisible<HTMLElement>();
  const [shapes, shapesSeen] = useVisible<HTMLElement>();

  // biome-ignore lint/correctness/useExhaustiveDependencies: in Arabic and Urdu the sample is a mirror image
  useEffect(() => {
    if (!touched) setFilm(sampleFilm());
  }, [language, touched]);
  useEffect(() => library.onChange(player.refresh), [library, player]);

  // It runs by itself, without sound, while someone can see it.
  const running = useRef(true);
  const seen = heroSeen || shapesSeen;
  useEffect(() => {
    if (!supplies || calm) return;
    if (seen && running.current) player.play();
    else if (!seen) player.pause();
  }, [player, supplies, calm, seen]);
  const toggle = useCallback(() => {
    player.toggle();
    running.current = player.playing;
  }, [player]);
  const resume = useRef(false);
  const skim = useCallback(
    (skimming: boolean) => {
      if (skimming) {
        resume.current = player.playing;
        player.pause();
      } else if (resume.current) player.play();
    },
    [player],
  );
  const step = (by: number) => {
    player.pause();
    running.current = false;
    player.seek(player.time + by);
  };

  const change = (next: Film) => {
    setTouched(true);
    setFilm(next);
  };

  /** The camera travels to the spot, a pointer clicks it, and the shot runs again so that it can be seen. */
  const aim = (spot: Spot) => {
    const { index, start } = cue(film.shots, player.time);
    const layout = layoutOn(shown, index, supplies);
    if (!layout) return;
    const shot = film.shots[index];
    const camera = aimedCamera(film, shot);
    change(changeCamera(film, index, { ...camera, to: aimAt(layout, spot, Math.max(camera.to.zoom, 1.6)), spot, pointer: true }, pageNow(film, player.time)));
    if (calm) {
      player.pause();
      player.seek(start + shot.seconds * 0.8);
      return;
    }
    // Without the transition from the shot before.
    player.seek(start + Math.min(film.look.blend, shot.seconds * 0.2));
    running.current = true;
    player.play();
  };

  const intake = useIntake({
    accept: ".png,.jpg,.jpeg,.webp,.avif,.gif,.bmp",
    multiple: true,
    dropText: t("Drop your screenshots into the film"),
    onFiles: async (files) => {
      const added: Found[] = [];
      const bad: LeftOut[] = [];
      const room = latest.current.shots.length;
      for (const file of files.slice(0, room)) {
        try {
          const id = await library.addPicture(file);
          const size = library.small(id);
          added.push({ id, name: file.name, ...(size ? kindOf(size) : { tall: false, long: false }), free: library.free(id) });
        } catch (error) {
          bad.push({ name: file.name, why: explain(error) });
        }
      }
      tellLeftOut(bad);
      if (!added.length) return;
      // It may have been changed while the pictures were read.
      const before = latest.current;
      const standing = added.every(({ tall }) => tall);
      // A few pictures come back like those of the sample. When there are more, every shot gets its own.
      const samples = new Set(before.shots.map(({ picture }) => (picture && "sample" in picture ? picture.sample : null))).size;
      change({
        ...before,
        look: { ...before.look, frame: standing ? "Phone" : before.look.frame },
        shots: before.shots.map((shot, index) => {
          const slot = added.length <= samples && shot.picture && "sample" in shot.picture ? shot.picture.sample : index;
          const { id, name, long, free } = added[slot % added.length];
          return { ...shot, picture: { media: id }, name, page: long ? wholePage : undefined, frame: free ? ("Plain" as const) : undefined };
        }),
      });
      player.seek(0);
      toast.success(t("Your screenshots are in the film."), {
        id: "pictures",
        description: files.length > room ? t("This film has room for {count} of them. The editor takes more.", { count: room }) : undefined,
        action: {
          label: t("Undo"),
          onClick: () => {
            // Only the pictures go back. What has been written or aimed since then stays.
            const now = latest.current;
            const next: Film = {
              ...now,
              look: { ...now.look, frame: before.look.frame },
              shots: now.shots.map((shot, index) => {
                const { picture, name, page, frame } = before.shots[index];
                return { ...shot, picture, name, page, frame };
              }),
            };
            setFilm(next);
            setTouched(!isSample(next));
          },
        },
      });
    },
  });

  // Someone who comes back may find the page as it was left.
  useEffect(() => {
    const back = () => setLeaving(false);
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);
  const goToEditor = () => {
    location.href = "/editor/";
  };
  /** Takes this film along, at the moment where it stands. */
  const open = async (format: Format = film.format) => {
    if (leaving) return;
    setLeaving(true);
    player.pause();
    const along = await leaveFilm({ ...film, format }, player.time, library);
    if (along || (!touched && format === film.format)) return goToEditor();
    setLeaving(false);
    toast.error(t("This browser does not let the film travel to the editor."), {
      description: t("It may be a private window, or its storage is full. The editor would open with the sample film."),
      action: { label: t("Open the editor"), onClick: goToEditor },
    });
  };

  useCommands([
    { id: "play", title: playing ? t("Pause") : t("Play"), group: t("Film"), keys: "space", run: toggle, when: heroSeen },
    { id: "back", title: t("Step back"), group: t("Film"), keys: "arrowleft", run: () => step(-0.1), when: heroSeen, onlyKeys: true },
    { id: "forward", title: t("Step forward"), group: t("Film"), keys: "arrowright", run: () => step(0.1), when: heroSeen, onlyKeys: true },
    { id: "back-more", title: t("One second back"), group: t("Film"), keys: "shift+arrowleft", run: () => step(-1), when: heroSeen, onlyKeys: true },
    { id: "forward-more", title: t("One second forward"), group: t("Film"), keys: "shift+arrowright", run: () => step(1), when: heroSeen, onlyKeys: true },
    { id: "open", title: t("Open this film in the editor"), group: t("Film"), run: () => void open() },
    { id: "pictures", title: t("Use my screenshots"), group: t("Film"), keys: "mod+o", run: intake.pick },
  ]);

  const listen = () => {
    const muted = !player.muted;
    player.setMuted(muted);
    if (muted || !film.sound) return;
    player.wake();
    const { volume, start, fade } = film.sound;
    builtInTrack()
      .then(({ buffer }) => player.setSound({ buffer, volume, start, fade }))
      .catch(() => toast.error(t("The sound could not be made in this browser.")));
    if (!player.playing) toggle();
  };

  return (
    <>
      {intake.field}
      <Hero place={hero} film={shown} player={player} supplies={supplies} song={song} onFilm={change} onAim={aim} onToggle={toggle} onListen={listen} onSkim={skim} onPictures={intake.pick} onOpen={() => void open()} leaving={leaving} />
      <Shapes place={shapes} film={shown} player={player} supplies={supplies} onOpen={(format) => void open(format)} />
      <Beat song={song} supplies={supplies} onPlay={() => player.pause()} />
      <Moves supplies={supplies} />
      <Delivery onOpen={() => (touched ? void open() : goToEditor())} leaving={leaving} />
    </>
  );
}
