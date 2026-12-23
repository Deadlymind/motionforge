"use client";
import { FileDown, ImageDown, Save, X } from "lucide-react";
import { type RefObject, useEffect, useState } from "react";
import type { Supplies } from "@/film/paint";
import { lengthOf, startsOf } from "@/film/schedule";
import type { Film } from "@/film/types";
import { t } from "@/i18n";
import { readableSize, save } from "@/kit";
import { type Estimate, measure } from "@/output/measure";
import { codecFor, type Container, type Preset, presets, sizeFor, soundCodecFor } from "@/output/presets";
import { recordingType } from "@/output/record";
import type { Job, Order } from "@/output/use-export";
import type { Library } from "@/player/library";
import { decimal, seconds } from "@/player/time";
import { useLocale } from "@/use-locale";
import { Check } from "./controls";

type Props = {
  dialog: RefObject<HTMLDialogElement | null>;
  open: boolean;
  onClose: () => void;
  film: Film;
  supplies: Supplies | null;
  library: Library;
  job: Job;
  onStart: (order: Order) => void;
  onCancel: () => void;
  onAgain: () => void;
  onFrame: (side: number) => void;
  onProject: () => void;
};

type Found = { able: boolean; estimate: Estimate | null };

/** One figure where the ends are close, both where they are not. */
function sizeOf({ least, most }: Estimate): string {
  if (most < least * 1.25) return readableSize((least + most) / 2);
  const unit = most < 1e6 ? 1e3 : 1e6;
  const digit = (bytes: number): string => decimal(bytes / unit, bytes < unit ? 1 : 0);
  return t("{least} to {most}", { least: digit(least), most: `${digit(most)} ${unit === 1e3 ? "KB" : "MB"}` });
}

/** Twelve seconds, two minutes: nobody needs it finer. */
function duration(time: number): string {
  if (time < 90) return t("{count} s", { count: decimal(Math.max(1, time < 10 ? Math.round(time) : Math.round(time / 5) * 5), 0) });
  return t("{count} min", { count: decimal(time / 60, time < 600 ? 1 : 0) });
}

/** The browser puts the focus here when the window opens, so that the arrow keys choose a size and Enter exports. */
function focusFirst(field: HTMLInputElement | null, wanted: boolean): void {
  field?.toggleAttribute("autofocus", wanted);
}

export function ExportDialog({ dialog, open, onClose, film, supplies, library, job, onStart, onCancel, onAgain, onFrame, onProject }: Props) {
  useLocale();
  const [container, setContainer] = useState<Container>("mp4");
  const [chosen, setChosen] = useState<Preset["id"]>("standard");
  const [found, setFound] = useState<Partial<Record<string, Found>>>({});
  /** Undefined until the browser has answered. */
  const [sound, setSound] = useState<"aac" | "opus" | null>();
  // Nobody should have to find out afterwards that a video has no sound.
  const [live, setLive] = useState(true);
  const working = job.state === "working";
  /** The export keeps the film as it was when it began. Whoever has changed it since must not take the old video for the new one. */
  const told = job.state === "working" || job.state === "done" ? job.film : film;
  const loud = !!film.sound && film.sound.volume > 0;

  // Tries a few real frames in every size, one size after the other.
  useEffect(() => {
    if (!open || !supplies || working) return;
    const control = new AbortController();
    setFound({});
    void (async () => {
      const codec = await soundCodecFor(container);
      if (!control.signal.aborted) setSound(codec?.name ?? null);
      for (const preset of presets) {
        const { width, height } = sizeFor(film.format, preset.side);
        const able = !!(await codecFor(container, width, height, preset.rate));
        if (control.signal.aborted) return;
        setFound((before) => ({ ...before, [preset.id]: { able, estimate: before[preset.id]?.estimate ?? null } }));
      }
      for (const preset of [presets[1], presets[0], presets[2], presets[3]]) {
        try {
          const estimate = await measure(film, supplies, library, container, preset, loud, control.signal);
          if (control.signal.aborted) return;
          setFound((before) => ({ ...before, [preset.id]: { able: !!estimate, estimate } }));
        } catch {
          if (control.signal.aborted) return;
          setFound((before) => ({ ...before, [preset.id]: { able: false, estimate: null } }));
        }
      }
    })();
    return () => control.abort();
  }, [open, supplies, working, container, film, library, loud]);

  const none = presets.every(({ id }) => found[id]?.able === false);
  // Some browsers encode pictures but no sound. Playing the film and recording it brings the sound along.
  const silent = loud && sound === null;
  const recordable = open && recordingType() !== null;
  const record = recordable && (none || (silent && live));
  // Not every device can make every size. The nearest one that works then takes its place.
  const wanted = presets.findIndex(({ id }) => id === chosen);
  const away = (one: Preset): number => Math.abs(presets.indexOf(one) - wanted);
  const nearest = found[chosen]?.able === false && !record ? presets.filter(({ id }) => found[id]?.able).sort((a, b) => away(a) - away(b))[0] : undefined;
  const preset = nearest ?? presets[wanted];
  const ready = record || found[preset.id]?.able === true;
  const length = lengthOf(told.shots);

  return (
    // biome-ignore lint/a11y/useKeyWithClickEvents: Escape closes a dialog without any help
    <dialog
      ref={dialog}
      className="export"
      aria-labelledby="export-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className="export-head">
        <div>
          <h2 id="export-title">{t("Export video")}</h2>
          <p data-user-content="">{t("{length}, {format}", { length: seconds(length), format: told.format })}</p>
        </div>
        <button type="button" className="icon-button" aria-label={t("Close")} onClick={() => dialog.current?.close()}>
          <X size={22} aria-hidden="true" />
        </button>
      </div>
      {/* For people who listen instead of watching the blocks fill up. */}
      <p className="unseen" role="status" data-user-content="">
        {job.state === "done" ? `${t("Saved")} ${job.name}` : null}
      </p>

      {job.state === "working" ? (
        <div className="export-run">
          <Blocks film={told} share={job.share} />
          <p className="export-count">
            <strong>{t("{count} %", { count: decimal(Math.floor(job.share * 100), 0) })}</strong>
            <span>{job.left === null ? t("Working on the first frames…") : t("about {time} left", { time: duration(job.left) })}</span>
          </p>
          <p>{t("You can close this window and go on editing. The export keeps the film as it was when you started.")}</p>
          <button type="button" className="key" onClick={onCancel}>
            {t("Cancel export")}
          </button>
        </div>
      ) : job.state === "done" ? (
        <div className="export-run">
          <Blocks film={told} share={1} />
          <p className="export-count">
            <strong>{t("Saved")}</strong>
            <span data-user-content="">{job.name}</span>
          </p>
          <p>{t("{size} pixels, {bytes}, made in {time}.", { size: `${job.result.width} × ${job.result.height}`, bytes: readableSize(job.result.blob.size), time: duration(job.seconds) })}</p>
          {job.result.sound === "opus" && job.result.blob.type === "video/mp4" ? <p>{t("The sound is Opus, because this browser cannot make AAC. QuickTime and older players may stay silent.")}</p> : null}
          <div className="row">
            <button type="button" className="key" onClick={() => save(job.result.blob, job.name)}>
              <FileDown size={18} aria-hidden="true" />
              {t("Save it again")}
            </button>
            <button type="button" className="key" onClick={onAgain}>
              {t("Export another size")}
            </button>
          </div>
        </div>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (supplies && ready) onStart({ film, supplies, library, container, preset, record, watched: () => dialog.current?.open ?? false });
          }}
        >
          <div className="export-body">
            {job.state === "failed" ? (
              <p className="export-error" role="alert">
                {t(job.why)}
              </p>
            ) : null}
            <fieldset className="presets">
              <legend className="unseen">{t("Size")}</legend>
              {presets.map((one) => {
                const { width, height } = sizeFor(film.format, one.side);
                const { able, estimate } = found[one.id] ?? {};
                const closed = able === false && !record;
                return (
                  <label key={one.id} data-current={one === preset || undefined} data-closed={closed || undefined}>
                    <input ref={(radio) => focusFirst(radio, one === preset)} type="radio" name="preset" value={one.id} checked={one === preset} disabled={closed} onChange={() => setChosen(one.id)} />
                    <strong>{t(one.title)}</strong>
                    <span className="preset-use">{closed ? t("This browser cannot make this size.") : t(one.use)}</span>
                    <span className="preset-size" data-user-content="" data-ltr="">
                      {width} × {height}, {one.rate} fps
                    </span>
                    <span className="preset-cost" data-pending={(!closed && !estimate && !record) || undefined}>
                      {closed ? "" : record ? t("takes {time}", { time: duration(length) }) : estimate ? t("{size}, takes about {time}", { size: sizeOf(estimate), time: duration(estimate.seconds) }) : t("Trying it out…")}
                    </span>
                  </label>
                );
              })}
            </fieldset>
            {none ? (
              <p className="hint">{record ? t("This browser cannot encode video by itself, so the film is played once and recorded. Keep this tab in front until it is done.") : t("This browser can neither encode nor record video. Save the project and open it in another browser.")}</p>
            ) : silent ? (
              <div className="export-silent">
                <p className="hint">{t("This browser cannot encode sound, so the video would be silent.")}</p>
                {recordable ? <Check label={t("Play the film once and record it with its sound. Keep this tab in front until it is done.")} checked={live} onChange={setLive} /> : null}
              </div>
            ) : null}
            {none || record ? null : (
              <div className="export-kind">
                <fieldset className="choice words">
                  <legend>{t("Format")}</legend>
                  <div className="choice-row">
                    {(["mp4", "webm"] as const).map((one) => (
                      <label key={one} data-current={one === container || undefined}>
                        <input type="radio" name="container" checked={one === container} onChange={() => setContainer(one)} />
                        <span translate="no">{one === "mp4" ? "MP4" : "WebM"}</span>
                      </label>
                    ))}
                  </div>
                </fieldset>
                <p className="hint">{container === "mp4" ? (sound === "opus" && loud ? t("MP4 plays almost everywhere. This browser can only add the sound as Opus, which QuickTime does not play.") : t("MP4 plays almost everywhere.")) : t("WebM is made for websites. Phones and slides often want MP4.")}</p>
              </div>
            )}
          </div>
          {/* Always in sight, however small the window is. */}
          <div className="export-foot">
            <button type="submit" className="key main" disabled={!supplies || !ready}>
              {t("Export video")}
            </button>
            <button type="button" className="key" onClick={() => onFrame(preset.side)}>
              <ImageDown size={18} aria-hidden="true" />
              {t("Save frame as PNG")}
            </button>
            <button type="button" className="key" onClick={onProject}>
              <Save size={18} aria-hidden="true" />
              {t("Save project")}
            </button>
          </div>
        </form>
      )}
    </dialog>
  );
}

/** The export runs over the film like the playhead does. */
function Blocks({ film, share }: { film: Film; share: number }) {
  const length = lengthOf(film.shots);
  const starts = startsOf(film.shots);
  return (
    <div className="blocks" role="progressbar" aria-label={t("Export video")} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.floor(share * 100)} data-ltr="">
      {film.shots.map((shot, index) => (
        <i key={shot.id} style={{ left: `${(100 * starts[index]) / length}%`, width: `${(100 * shot.seconds) / length}%` }} data-done={share * length >= starts[index] + shot.seconds - 0.01 || undefined} />
      ))}
      <b style={{ left: `${100 * share}%` }} />
    </div>
  );
}
