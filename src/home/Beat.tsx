"use client";
// The same shots twice: cut where they happened to end, and cut on the beat.
// It is easier to hear than to explain.
import { FileUp, Music, Pause, Play } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Heading } from "@/app/Heading";
import { explain } from "@/film/media-error";
import type { Supplies } from "@/film/paint";
import { beatsInFilm, fitToBeats, lengthOf, startsOf } from "@/film/schedule";
import type { BackdropName, Film, Shot } from "@/film/types";
import { plural, t } from "@/i18n";
import { toast } from "@/kit";
import { Screen } from "@/player/Screen";
import { Timeline } from "@/player/Timeline";
import { decimal } from "@/player/time";
import { usePlayer, usePlaying, useVisible } from "@/player/use-player";
import type { SongFacts } from "@/sound/facts";
import { builtInTrack, openTrack, type Track } from "@/sound/tracks";
import { useLocale } from "@/use-locale";

/** Seconds, as they come out when nobody counts. */
const rough = [0.9, 1.25, 0.72, 0.41, 1.15, 0.86, 0.6, 1.3, 0.77, 0.45, 1.2, 0.95];
const colours: BackdropName[] = ["Graphite", "Tangerine", "Chalk", "Teal"];
const shots: Shot[] = rough.map((seconds, index) => ({
  id: `count-${index}`,
  picture: { sample: (index * 3) % 4 },
  name: "",
  text: String((index % 4) + 1),
  style: "Poster",
  place: index % 2 ? "Right" : "Left",
  camera: { move: index % 2 ? "Pull back" : "Push in" },
  seconds,
  enter: "Cut",
  backdrop: colours[index % 4],
}));

const near = (cut: number, beats: readonly number[]): boolean => beats.some((beat) => Math.abs(beat - cut) < 0.03);

export function Beat({ song, supplies, onPlay }: { song: SongFacts; supplies: Supplies | null; onPlay: () => void }) {
  useLocale();
  const [fitted, setFitted] = useState(false);
  const [own, setOwn] = useState<{ name: string; track: Track } | null>(null);
  const [reading, setReading] = useState(false);
  const [starting, setStarting] = useState(false);
  const field = useRef<HTMLInputElement>(null);
  const roughLength = lengthOf(rough.map((seconds) => ({ seconds })));

  const heardBeats = useMemo(() => (own ? beatsInFilm(own.track.rhythm.beats, own.track.buffer.duration, 0, roughLength + 4) : song.beats), [own, song, roughLength]);
  const film = useMemo<Film>(
    () => ({
      title: "",
      format: "16:9",
      look: { backdrop: "Graphite", frame: "Plain", energy: 100, transition: "Cut", blend: 0.3, brand: "" },
      sound: { media: null, name: own?.name ?? "", volume: 85, start: 0, fade: true },
      shots: (fitted ? fitToBeats(shots, heardBeats) : null) ?? shots,
    }),
    [fitted, heardBeats, own],
  );
  const length = lengthOf(film.shots);
  const player = usePlayer(length, { loop: false });
  const playing = usePlaying(player);
  const [place, seen] = useVisible<HTMLElement>();
  useEffect(() => {
    if (!seen) player.pause();
  }, [seen, player]);

  const prepare = useCallback(async () => {
    const { buffer } = own?.track ?? (await builtInTrack());
    player.setSound({ buffer, volume: 85, start: 0, fade: true });
  }, [own, player]);
  useEffect(() => {
    if (own) void prepare();
  }, [own, prepare]);

  const toggle = async () => {
    if (player.playing) {
      player.pause();
      return;
    }
    if (starting) return;
    onPlay();
    player.wake();
    setStarting(true);
    try {
      await prepare();
    } catch {
      toast.error(t("The sound could not be made in this browser."));
    }
    setStarting(false);
    player.play();
  };
  const takeBuiltIn = () => {
    player.pause();
    player.seek(0);
    setOwn(null);
  };

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setReading(true);
    try {
      const track = await openTrack(file);
      if (!track.rhythm.beats.length) {
        toast.error(t("No steady beat was found in this track."), { description: t("In the editor you can still place the cuts by hand, next to the waveform.") });
        return;
      }
      player.pause();
      player.seek(0);
      setOwn({ name: file.name, track });
      setFitted(true);
    } catch (error) {
      toast.error(t(explain(error)));
    } finally {
      setReading(false);
    }
  };

  const cuts = startsOf(film.shots).slice(1);
  const hits = cuts.filter((cut) => near(cut, heardBeats)).length;
  const tempo = own ? own.track.rhythm.tempo : song.tempo;

  return (
    <section ref={place} className="beat" aria-labelledby="beat-title">
      <div className="beat-words">
        <Heading level={2} id="beat-title">
          Hear where to cut
        </Heading>
        <p>Twelve shots, first as they came, then on the beat. The beats are found in the sound itself, so it works with your music too.</p>
        <fieldset className="beat-switch" aria-label={t("Where the cuts are")}>
          <button type="button" className="key" aria-pressed={!fitted} onClick={() => setFitted(false)}>
            As they came
          </button>
          <button type="button" className="key" aria-pressed={fitted} onClick={() => setFitted(true)}>
            On the beat
          </button>
        </fieldset>
        <div className="beat-actions">
          <button type="button" className="key dark-key" aria-busy={starting || undefined} onClick={() => void toggle()}>
            {playing ? <Pause size={19} fill="currentColor" strokeWidth={0} aria-hidden="true" /> : <Play size={19} fill="currentColor" strokeWidth={0} aria-hidden="true" />}
            {playing ? t("Pause") : t("Play with sound")}
          </button>
          <button type="button" className="key" aria-busy={reading || undefined} disabled={reading} onClick={() => field.current?.click()}>
            <FileUp size={19} aria-hidden="true" />
            {reading ? t("Finding the beats…") : t("Try your own music")}
          </button>
          {own ? (
            <button type="button" className="key" onClick={takeBuiltIn}>
              <Music size={19} aria-hidden="true" />
              {t("Use the built-in track")}
            </button>
          ) : null}
          <input
            ref={field}
            type="file"
            hidden
            accept=".wav,.mp3,.m4a,.ogg,.flac,.aac,.opus,audio/*"
            onChange={(event) => {
              const [file] = event.target.files ?? [];
              event.target.value = "";
              void choose(file);
            }}
          />
        </div>
        <p className="beat-facts" aria-live="polite">
          {own ? <strong data-user-content="">{own.name}</strong> : null}
          <span>{t("{tempo} beats a minute", { tempo: decimal(tempo ?? 0, 0) })}</span>
          <span>{plural(hits, "{count} of {all} cuts on a beat", "{count} of {all} cuts on a beat", { all: cuts.length })}</span>
        </p>
      </div>
      <Screen player={player} film={film} supplies={supplies} className="beat-screen" label={t("Video preview")} />
      <Timeline player={player} film={film} supplies={supplies} heard={{ name: "", peaks: own ? own.track.peaks : song.peaks, beats: heardBeats }} scale="fit" glide />
    </section>
  );
}
