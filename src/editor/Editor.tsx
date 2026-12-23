"use client";
// The editor: the film, the timeline under it, and what can be changed about
// the shot under the playhead.
import { Music } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { changeCamera } from "@/film/edit";
import { explain } from "@/film/media-error";
import { presented } from "@/film/sample";
import { lengthOf } from "@/film/schedule";
import { t } from "@/i18n";
import { toast, useCommands } from "@/kit";
import { saveFrame, useExport } from "@/output/use-export";
import { Timeline } from "@/player/Timeline";
import { useMedia, usePlayer, usePlaying, useShotIndex, useSupplies } from "@/player/use-player";
import type { SongFacts } from "@/sound/facts";
import { useLocale } from "@/use-locale";
import { Bar, type Keeping } from "./Bar";
import { commandsOf } from "./commands";
import { Deck } from "./Deck";
import { ExportDialog } from "./ExportDialog";
import { Inspector, type Tab } from "./Inspector";
import { Stage } from "./Stage";
import { useDesk, visit } from "./use-desk";
import { useFiles } from "./use-files";
import { useFilm } from "./use-film";
import { useSoundtrack } from "./use-soundtrack";
import "./editor.css";

/** Pixels for a second. Less than this and more than that cannot be read or grasped. */
const smallestScale = 8;
const largestScale = 640;
const within = (scale: number): number => Math.max(smallestScale, Math.min(largestScale, scale));

export function Editor({ song }: { song: SongFacts }) {
  const language = useLocale();
  const seekLater = useRef<(time: number) => void>(() => undefined);
  const filing = useFilm((time) => requestAnimationFrame(() => seekLater.current(time)));
  const { library, history, film, attempt, tell, booted, draft, loose, kept, changedAt } = filing;
  // biome-ignore lint/correctness/useExhaustiveDependencies: the headlines follow the language
  const shown = useMemo(() => presented(film), [film, language]);
  const length = lengthOf(film.shots);
  const player = usePlayer(length);
  const playing = usePlaying(player);
  const index = Math.min(useShotIndex(player, film.shots), film.shots.length - 1);
  const shot = film.shots[index];
  const found = useSupplies(shown.shots, library.still, library.small);
  const supplies = booted ? found : null;
  const [tab, setTab] = useState<Tab>("text");
  const [sheet, setSheet] = useState(false);
  const [aiming, setAiming] = useState<string | null>(null);
  const [only, setOnly] = useState(false);
  const [scale, setScale] = useState<number | "fit">("fit");
  const [snap, setSnap] = useState(true);
  const [exporting, setExporting] = useState(false);
  const [news, setNews] = useState("");
  const headline = useRef<HTMLTextAreaElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const measured = useRef(80);
  const narrow = useMedia("(max-width: 900px)");
  const { job, start: startExport, cancel, forget: forgetJob } = useExport();
  useEffect(() => {
    seekLater.current = player.seek;
  });
  useEffect(() => library.onChange(player.refresh), [library, player]);

  /** Opens the words of the shot under the playhead, ready to type. */
  const write = () => {
    setTab("text");
    setSheet(true);
    setAiming(null);
    // The field is there after the next frame.
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        headline.current?.focus({ preventScroll: true });
        headline.current?.select();
      }),
    );
  };
  /** Shows the frames of the camera move over the picture, or puts them away. */
  const aimAt = (id: string | null) => {
    setAiming(id);
    if (!id) return;
    setTab("camera");
    setSheet(false);
  };
  const soundtrack = useSoundtrack({ film, length, library, player, song, booted });
  const { heard, lost, beats } = soundtrack;
  const files = useFiles({ library, film, shown, index, opened: filing.opened, attempt, tell, goTo: (to, of) => visit(player, of, to) });
  const desk = useDesk({ filing, files, soundtrack, player, shown, index, supplies, snap, setSnap, write, setAiming: aimAt, announce: setNews });

  // Aiming ends when the film moves on.
  useEffect(() => {
    if (aiming && (playing || aiming !== shot.id)) setAiming(null);
  }, [aiming, playing, shot.id]);

  const zoomBy = (factor: number) => setScale(within(measured.current * factor));
  const openExport = () => {
    player.pause();
    // The last video is of a film that looks different now.
    if (job.state === "done" && job.film !== shown) forgetJob();
    setExporting(true);
    dialog.current?.showModal();
  };
  const savePicture = async (side: number) => {
    if (!supplies) return;
    try {
      await saveFrame(shown, player.time, supplies, library, side);
    } catch (error) {
      toast.error(t(explain(error, "The picture could not be saved.")));
    }
  };
  const stopAiming = () => {
    // The frames go, and with them the focus.
    const lost = document.activeElement?.closest(".aim");
    setAiming(null);
    if (lost) document.getElementById("tab-camera")?.focus();
  };
  useCommands(
    commandsOf(desk, player, {
      playing,
      history,
      write,
      openExport,
      saveFrame: () => void savePicture(1080),
      zoomBy,
      fitAll: scale === "fit" ? undefined : () => setScale("fit"),
      stopAiming: aiming === shot.id ? stopAiming : undefined,
    }),
  );

  const choose = (next: Tab) => {
    // On a phone a second tap puts the sheet away.
    setSheet(!(narrow && sheet && next === tab));
    setTab(next);
    if (next !== "camera") setAiming(null);
  };
  const keeping: Keeping = draft.refused || !library.keeps ? "refused" : booted && loose && film === history.value ? "sample" : kept && draft.savedAt !== null && draft.savedAt >= changedAt ? "saved" : "saving";

  // The button may be pressed when the film has changed again since the message came up.
  const saveLater = useRef(files.saveProject);
  useEffect(() => {
    saveLater.current = files.saveProject;
  });
  const warn = useCallback(() => {
    toast.error(t("This browser keeps nothing. Save the project as a file."), { id: "refused", action: { label: t("Save project"), onClick: () => saveLater.current() } });
  }, []);
  /** Said once, as soon as there is something to lose. */
  const warned = useRef(false);
  const atRisk = keeping === "refused" && !loose;
  useEffect(() => {
    if (!atRisk || warned.current) return;
    warned.current = true;
    warn();
  }, [atRisk, warn]);
  // Nothing but this page holds the film then, so nobody leaves it without being asked.
  const unsaved = atRisk && files.filed !== film;
  useEffect(() => {
    if (!unsaved) return;
    const ask = (event: BeforeUnloadEvent) => event.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => window.removeEventListener("beforeunload", ask);
  }, [unsaved]);

  return (
    <div
      className="editor"
      data-booting={!booted || undefined}
      data-sheet={sheet || undefined}
      onClickCapture={(event) => {
        // After a click with the mouse the keyboard belongs to the film again, not to the button.
        const button = event.detail && event.target instanceof Element ? event.target.closest<HTMLButtonElement>(".bar button, .deck button") : null;
        if (button) requestAnimationFrame(() => button === document.activeElement && button.blur());
      }}
    >
      <h1 className="unseen">{t("Editor")}</h1>
      {files.fields}
      <p className="unseen" role="status">
        {news}
      </p>
      <Bar desk={desk} history={history} keeping={keeping} onWarn={warn} percent={job.state === "working" ? Math.floor(job.share * 100) : null} onExport={openExport} />
      <Stage
        player={player}
        film={shown}
        supplies={supplies}
        index={index}
        aiming={aiming === shot.id}
        onAiming={(on) => aimAt(on ? shot.id : null)}
        onCamera={(camera, phase, at) => attempt(changeCamera(film, index, camera, at), phase)}
        onText={write}
        onPlayShot={desk.playShot}
      />
      <Inspector desk={desk} tab={tab} onTab={choose} onClose={() => setSheet(false)} headline={headline} only={only} setOnly={setOnly} />
      <Deck desk={desk} player={player} onZoom={zoomBy} onFit={() => setScale("fit")} fits={scale === "fit"} />
      <Timeline
        player={player}
        film={shown}
        supplies={supplies}
        heard={heard}
        scale={scale}
        onScale={(next) => setScale(within(next))}
        measured={measured}
        edits={{
          shots: (shots, phase) => attempt({ ...film, shots }, phase),
          soundStart: (start, phase) => film.sound && attempt({ ...film, sound: { ...film.sound, start } }, phase),
          marks: snap ? beats : [],
          text: (at) => {
            desk.goTo(at);
            write();
          },
        }}
        silence={
          film.sound && !lost ? (
            <span>{t("Finding the beats…")}</span>
          ) : (
            <button type="button" onClick={files.addSound}>
              <Music size={17} aria-hidden="true" />
              {film.sound ? t("The music of this film is missing. Add it again, or remove it.") : t("Add music")}
            </button>
          )
        }
      />
      <ExportDialog
        dialog={dialog}
        open={exporting}
        onClose={() => {
          setExporting(false);
          if (job.state === "failed") forgetJob();
        }}
        film={shown}
        supplies={supplies}
        library={library}
        job={job}
        onStart={(order) => void startExport(order)}
        onCancel={cancel}
        onAgain={forgetJob}
        onFrame={(side) => void savePicture(side)}
        onProject={files.saveProject}
      />
    </div>
  );
}
