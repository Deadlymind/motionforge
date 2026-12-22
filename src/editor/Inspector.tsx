"use client";
import { ChevronDown } from "lucide-react";
import type { KeyboardEvent, RefObject } from "react";
import { t } from "@/i18n";
import type { Desk } from "./desk";
import { CameraPanel, FilmPanel, ShotPanel, SoundPanel, TextPanel } from "./Panels";

export const tabs = ["text", "camera", "shot", "film", "sound"] as const;
export type Tab = (typeof tabs)[number];

type Props = {
  desk: Desk;
  tab: Tab;
  /** Chosen with a click or, moving along the tabs, with the arrow keys. */
  onTab: (tab: Tab) => void;
  /** On a small screen: puts the sheet away. */
  onClose: () => void;
  headline: RefObject<HTMLTextAreaElement | null>;
  only: boolean;
  setOnly: (only: boolean) => void;
};

/** What can be changed about the shot and the film. A column at the side, a sheet from below on a small screen. */
export function Inspector({ desk, tab, onTab, onClose, headline, only, setOnly }: Props) {
  const names: Record<Tab, string> = { text: t("Text"), camera: t("Camera"), shot: t("Shot"), film: t("Film"), sound: t("Sound") };
  const along = (event: KeyboardEvent) => {
    const way = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    if (!way) return;
    event.preventDefault();
    const turned = document.documentElement.dir === "rtl" ? -way : way;
    const next = tabs[(tabs.indexOf(tab) + turned + tabs.length) % tabs.length];
    onTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };
  return (
    <aside
      className="inspector"
      aria-label={t("What can be changed")}
      onKeyDown={(event) => {
        // These keys belong to the sliders and choices in here, not to the film.
        const ticks = event.key === " " && event.target instanceof HTMLInputElement && event.target.type !== "range";
        if (ticks || /^(Arrow|Home|End|Page|Delete|Backspace)/.test(event.key)) event.stopPropagation();
        if (event.key === "Escape") {
          onClose();
          document.getElementById(`tab-${tab}`)?.focus();
        }
      }}
    >
      <div className="tabs" role="tablist" aria-label={t("What can be changed")} onKeyDown={along}>
        {tabs.map((one) => (
          <button key={one} type="button" role="tab" id={`tab-${one}`} aria-selected={one === tab} aria-controls="panel" tabIndex={one === tab ? 0 : -1} data-tab={one} onClick={() => onTab(one)}>
            {names[one]}
          </button>
        ))}
      </div>
      <div className="panel" role="tabpanel" id="panel" aria-labelledby={`tab-${tab}`} data-tab={tab} tabIndex={-1}>
        <button type="button" className="key panel-close" onClick={onClose}>
          <ChevronDown size={20} aria-hidden="true" />
          {t("Done")}
        </button>
        {tab === "text" && <TextPanel desk={desk} field={headline} only={only} setOnly={setOnly} />}
        {tab === "camera" && <CameraPanel desk={desk} />}
        {tab === "shot" && <ShotPanel desk={desk} />}
        {tab === "film" && <FilmPanel desk={desk} />}
        {tab === "sound" && <SoundPanel desk={desk} />}
      </div>
    </aside>
  );
}
