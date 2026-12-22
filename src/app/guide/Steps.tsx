"use client";
import type { ReactNode } from "react";
import { changeShot } from "@/film/edit";
import type { Film } from "@/film/types";
import { t } from "@/i18n";
import { Still } from "@/player/Still";
import { useLocale } from "@/use-locale";

/** The frame shows what the heading beside it already says, so it goes without its own headline. */
const bare =
  (id: string) =>
  (film: Film): Film => {
    const index = film.shots.findIndex((shot) => shot.id === id);
    return changeShot(film, index, { text: "", textKey: undefined });
  };
const drop = bare("drop");
const beat = bare("beat-3");
const tall = (film: Film): Film => ({ ...film, format: "4:5" });

export function Steps() {
  useLocale();
  return (
    <ol className="cues">
      <Cue still={<Still shot="drop" change={drop} label={t("Video preview")} />} title="Bring your screenshots">
        <p>Drop them on the editor, paste them or choose them. Each one becomes a shot after the one under the playhead. The first pictures take the place of the sample film. A picture of a whole web page scrolls behind its frame.</p>
      </Cue>
      <Cue still={<Still shot="write" label={t("Video preview")} />} title="Write what people should read">
        <p>Click the headline in the picture or on the timeline and type. Choose one of three styles and where it stands. If neighbouring shots have the same headline, it stays up while the pictures change.</p>
      </Cue>
      <Cue still={<Still shot="aim" label={t("Video preview")} />} title="Aim the camera">
        <p>Click the spot in the picture where the camera should go. Two frames appear: the light one is the start, the orange one the end. Drag them, or drag a corner to go closer. If you like, a pointer goes to the spot and clicks. For everything else there are five ready-made moves.</p>
      </Cue>
      <Cue still={<Still shot="beat-3" change={beat} label={t("Video preview")} />} title="Cut on the beat">
        <p>Drag the end of a clip to change its length, and it catches on the beats of the music. Hold Alt to move only the cut and leave the rest of the film where it is. One click puts every cut on the nearest beat. Or play the film and press C on the beat that should end a shot.</p>
      </Cue>
      <Cue still={<Still shot="shape" change={tall} label={t("Video preview")} />} title="Choose a shape and export">
        <p>The same film works in 16:9, 1:1, 4:5 and 9:16. The export window tries out a few frames in every size and tells you how large the file will be and how long it will take. You can go on editing meanwhile.</p>
      </Cue>
    </ol>
  );
}

function Cue({ still, title, children }: { still: ReactNode; title: string; children: ReactNode }) {
  return (
    <li>
      <div className="cue-frame">{still}</div>
      <div className="cue-words">
        <h2>{title}</h2>
        {children}
      </div>
    </li>
  );
}
