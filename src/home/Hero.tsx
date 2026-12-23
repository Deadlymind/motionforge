"use client";
import { ImagePlus, Pause, PencilLine, Play, Volume2, VolumeX } from "lucide-react";
import { type MouseEvent, type RefObject, useEffect, useId, useRef, useState } from "react";
import { Heading } from "@/app/Heading";
import { changeText } from "@/film/edit";
import type { Supplies } from "@/film/paint";
import { cue, lengthOf } from "@/film/schedule";
import { type Film, longestText, type Spot } from "@/film/types";
import { t } from "@/i18n";
import { readKey } from "@/kit";
import { layoutOn, lookNow, type Part, partUnder } from "@/player/locate";
import type { Player } from "@/player/player";
import { Screen } from "@/player/Screen";
import { Timeline } from "@/player/Timeline";
import { Timecode } from "@/player/Timecode";
import { useMuted, usePlaying, useShotIndex } from "@/player/use-player";
import type { SongFacts } from "@/sound/facts";
import { useLocale } from "@/use-locale";
import { First } from "./First";

/** What to read while each part of the film is under the playhead. */
const parts = [
  "PNG, JPEG, WebP, AVIF, GIF or BMP. Each picture becomes a shot, and you decide how long it stays.",
  "Click any spot in the picture. The camera goes there, and a pointer clicks it if you like.",
  "The beats of your music are found and marked. One click puts every cut on a beat.",
  "Three styles, five places, and your words wrap to fit. Change this headline and watch the film.",
  "16:9, 1:1, 4:5 or 9:16. The words and the picture are set again for each of them.",
  "Your files are read, edited and turned into a video by this browser. Nothing is uploaded, and there is no account.",
] as const;
const partOf = (id: string): number => Math.max(0, ["drop", "aim", "beat", "write", "shape", "here"].indexOf(id.split("-")[0]));

const shapes = [16 / 9, 1, 4 / 5, 9 / 16, 16 / 9];
/** In the shot about shapes, the frame itself changes with every beat. */
export function shapeAt(film: Film, time: number): number {
  const { index, elapsed } = cue(film.shots, time);
  if (film.shots[index].id !== "shape") return shapes[0];
  const at = Math.min(shapes.length - 1, Math.floor(elapsed / 0.5));
  const moved = Math.min(1, (elapsed - at * 0.5) / 0.2);
  const from = shapes[Math.max(0, at - 1)];
  return from + (shapes[at] - from) * (1 - (1 - moved) ** 3);
}

type Props = {
  place: RefObject<HTMLElement | null>;
  film: Film;
  player: Player;
  supplies: Supplies | null;
  song: SongFacts;
  onFilm: (film: Film) => void;
  /** Someone has clicked this spot of the picture. */
  onAim: (spot: Spot) => void;
  onToggle: () => void;
  onListen: () => void;
  onSkim: (skimming: boolean) => void;
  onPictures: () => void;
  onOpen: () => void;
  leaving: boolean;
};

export function Hero({ place, film, player, supplies, song, onFilm, onAim, onToggle, onListen, onSkim, onPictures, onOpen, leaving }: Props) {
  useLocale();
  const field = useId();
  const playing = usePlaying(player);
  const muted = useMuted(player);
  const active = useShotIndex(player, film.shots);
  const shot = film.shots[active];
  const [kept, setKept] = useState(false);
  useEffect(() => {
    void readKey("editor")
      .then((draft) => setKept(!!draft))
      .catch(() => undefined);
  }, []);

  const headline = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState<Part>(null);
  // Whoever points at the film reads what a click would do there.
  const part = partOf(over === "picture" ? "aim" : over === "text" ? "write" : shot.id);
  /** What is under the cursor, in the frame as it stands on the screen at this moment. */
  const under = (event: MouseEvent<HTMLElement>): { part: Part; spot: Spot } => {
    const ratio = shapeAt(film, player.time);
    const layout = layoutOn(film, cue(film.shots, player.time).index, supplies, ratio);
    const box = event.currentTarget.querySelector("canvas")?.getBoundingClientRect();
    if (!layout || !box) return { part: null, spot: { x: 0, y: 0 } };
    const scale = layout.width / Math.min(box.width, box.height * ratio);
    const at = { x: layout.width / 2 + (event.clientX - box.x - box.width / 2) * scale, y: layout.height / 2 + (event.clientY - box.y - box.height / 2) * scale };
    return partUnder(layout, !!shot.picture, lookNow(film, layout, player.time), at);
  };

  /** A headline that runs over several shots is one headline. */
  const write = (text: string) => onFilm(changeText(film, active, { text }, true));

  return (
    <section ref={place} className="bay" aria-label={t("The film")}>
      {/* biome-ignore lint/a11y/noStaticElementInteractions: a short cut for the pointer, the editor has fields and sliders for the same */}
      {/* biome-ignore lint/a11y/useKeyWithClickEvents: as above, and Space plays the film */}
      <div
        className="bay-screen"
        data-over={over ?? undefined}
        onMouseMove={(event) => setOver(under(event).part)}
        onMouseLeave={() => setOver(null)}
        onClick={(event) => {
          const { part, spot } = under(event);
          if (part === "picture") onAim(spot);
          else if (part === "text") headline.current?.focus();
          else onToggle();
        }}
      >
        <Screen player={player} film={film} supplies={supplies} shapeAt={(time) => shapeAt(film, time)} label={t("Video preview")} />
        <First format="16:9" eager />
      </div>
      <div className="bay-title">
        <Heading level={1}>Make a film of your screenshots</Heading>
      </div>
      <div className="bay-words">
        <ol className="bay-parts">
          {parts.map((text, index) => (
            <li key={text} data-current={index === part || undefined}>
              {text}
            </li>
          ))}
        </ol>
        <div className="bay-actions">
          <a
            href="/editor/"
            className="key main"
            aria-busy={leaving || undefined}
            onClick={(event) => {
              if (event.metaKey || event.ctrlKey || event.shiftKey) return;
              event.preventDefault();
              onOpen();
            }}
          >
            Open this film in the editor
          </a>
          {kept ? <a href="/editor/">Continue your last film</a> : null}
        </div>
      </div>
      <div className="bay-transport">
        <button type="button" className="bay-play" onClick={onToggle} aria-label={playing ? t("Pause") : t("Play")} title={playing ? t("Pause") : t("Play")}>
          {playing ? <Pause size={24} fill="currentColor" strokeWidth={0} aria-hidden="true" /> : <Play size={24} fill="currentColor" strokeWidth={0} aria-hidden="true" />}
        </button>
        <Timecode player={player} length={lengthOf(film.shots)} />
        <div className="bay-headline">
          <label htmlFor={field}>
            <PencilLine size={18} aria-hidden="true" />
            <span>Headline</span>
          </label>
          <input
            ref={headline}
            id={field}
            type="text"
            value={shot.text}
            maxLength={longestText}
            placeholder={t("Add a headline")}
            data-user-content=""
            dir="auto"
            autoComplete="off"
            onFocus={() => {
              player.pause();
              // Stop where the whole headline can be seen, not in the middle of a transition.
              const { start, elapsed } = cue(film.shots, player.time);
              if (elapsed < 0.7 && film.shots[active].seconds > 0.8) player.seek(start + 0.75);
            }}
            onChange={(event) => write(event.target.value)}
          />
        </div>
        <button type="button" className="key bay-pictures" onClick={onPictures}>
          <ImagePlus size={19} aria-hidden="true" />
          Use my screenshots
        </button>
        <button type="button" className="key bay-sound" onClick={onListen} aria-pressed={!muted}>
          {muted ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
          <span>Sound</span>
        </button>
      </div>
      <Timeline player={player} film={film} supplies={supplies} heard={{ name: "", peaks: song.peaks, beats: song.beats }} scale="fit" skim onSkim={onSkim} />
    </section>
  );
}
