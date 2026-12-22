"use client";
import { CircleAlert, FileDown, HardDrive, ImagePlus, Loader, Music, Redo2, Undo2 } from "lucide-react";
import type { ReactNode } from "react";
import { t } from "@/i18n";
import type { Desk } from "./desk";

/** What becomes of the work in this browser. */
export type Keeping = "sample" | "saving" | "saved" | "refused";

const icons: Record<Keeping, ReactNode> = {
  sample: null,
  saving: <Loader size={17} aria-hidden="true" />,
  saved: <HardDrive size={17} aria-hidden="true" />,
  refused: <CircleAlert size={17} aria-hidden="true" />,
};

type Props = {
  desk: Desk;
  history: { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean };
  keeping: Keeping;
  /** Says once more that nothing is kept. */
  onWarn: () => void;
  /** How far an export in the background is, in percent. */
  percent: number | null;
  onExport: () => void;
};

/** The line above the film: its title, what is kept, and the way in and out. */
export function Bar({ desk, history, keeping, onWarn, percent, onExport }: Props) {
  const words: Record<Keeping, string> = {
    sample: t("Sample film"),
    saving: t("Saving…"),
    saved: t("Kept on this device"),
    refused: t("This browser keeps nothing. Save the project as a file."),
  };
  return (
    <div className="bar">
      <input
        className="bar-title"
        type="text"
        aria-label={t("Film title")}
        placeholder={t("Untitled film")}
        value={desk.film.title}
        maxLength={80}
        data-user-content=""
        dir="auto"
        autoComplete="off"
        spellCheck={false}
        onChange={(event) => desk.edit((film) => ({ ...film, title: event.target.value }), "title")}
      />
      <button type="button" className="icon-button" aria-label={t("Undo")} title={history.canUndo ? t("Undo") : t("There is nothing to undo.")} disabled={!history.canUndo} onClick={history.undo}>
        <Undo2 size={20} aria-hidden="true" />
      </button>
      <button type="button" className="icon-button" aria-label={t("Redo")} title={history.canRedo ? t("Redo") : t("There is nothing to redo.")} disabled={!history.canRedo} onClick={history.redo}>
        <Redo2 size={20} aria-hidden="true" />
      </button>
      <p className="bar-state" data-state={keeping} title={words[keeping]}>
        {icons[keeping]}
        <span>{words[keeping]}</span>
      </p>
      {keeping === "refused" ? (
        <button type="button" className="icon-button bar-alert" aria-label={words.refused} title={words.refused} onClick={onWarn}>
          <CircleAlert size={22} aria-hidden="true" />
        </button>
      ) : null}
      <button type="button" className="key bar-add" onClick={desk.addPictures}>
        <ImagePlus size={19} aria-hidden="true" />
        {t("Add screenshots")}
      </button>
      <button type="button" className="key bar-add" onClick={desk.addSound}>
        <Music size={19} aria-hidden="true" />
        {t("Add music")}
      </button>
      <button type="button" className="key main bar-export" onClick={onExport}>
        <FileDown size={19} aria-hidden="true" />
        {percent === null ? t("Export video") : t("Exporting, {count} %", { count: percent })}
      </button>
    </div>
  );
}
