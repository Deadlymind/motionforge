"use client";
import type { RefObject } from "react";
import { Heading } from "@/app/Heading";
import { ratioOf } from "@/film/layout";
import type { Supplies } from "@/film/paint";
import { type Film, type Format, formats } from "@/film/types";
import { t } from "@/i18n";
import type { Player } from "@/player/player";
import { Screen } from "@/player/Screen";
import { useLocale } from "@/use-locale";
import { First } from "./First";

/** On phones these stand in narrow columns, so the words are short. */
const uses: Record<Format, string> = {
  "16:9": "Websites and slides",
  "1:1": "Feeds",
  "4:5": "Taller feeds",
  "9:16": "Stories",
};

export function Shapes({ place, film, player, supplies, onOpen }: { place: RefObject<HTMLElement | null>; film: Film; player: Player; supplies: Supplies | null; onOpen: (format: Format) => void }) {
  useLocale();
  return (
    <section ref={place} className="shapes" aria-labelledby="shapes-title">
      <div className="shapes-head">
        <Heading level={2} id="shapes-title">
          One film, four shapes
        </Heading>
        <p>The words and the picture are set again for each shape, so nothing is cut off and nothing has to be made twice. Choose one to open the film in that shape.</p>
      </div>
      <ul className="shapes-row">
        {formats.map((format) => (
          <li key={format} style={{ flexGrow: ratioOf(format) }}>
            <button type="button" onClick={() => onOpen(format)} title={t("Open the film in {format}", { format })}>
              <span className="shapes-screen" style={{ aspectRatio: String(ratioOf(format)) }}>
                <Screen player={player} film={film} supplies={supplies} label={t("Video preview")} />
                <First format={format} />
              </span>
              <span className="shapes-caption">
                <strong translate="no">{format}</strong>
                <span>{uses[format]}</span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
