"use client";
// The film, as large as it fits. A click on the picture aims the camera, a
// click on the headline writes.
import { Check, Play } from "lucide-react";
import { type CSSProperties, useMemo, useRef, useState } from "react";
import { aimAt, asAimed, rest } from "@/film/camera";
import { aimedCamera } from "@/film/edit";
import { type Layout, ratioOf } from "@/film/layout";
import type { PaintOptions, Supplies } from "@/film/paint";
import type { Camera, Film, Spot } from "@/film/types";
import { t } from "@/i18n";
import { layoutOn, lookNow, pageNow, type Part, partUnder } from "@/player/locate";
import type { Player } from "@/player/player";
import { Screen } from "@/player/Screen";
import type { Phase } from "@/player/Timeline";
import { useMedia } from "@/player/use-player";
import { useLocale } from "@/use-locale";
import { AimFrames } from "./Aim";

const flat: PaintOptions = { flat: true };
export const useLayout = (film: Film, index: number, supplies: Supplies | null): Layout | null => useMemo(() => layoutOn(film, index, supplies), [film, index, supplies]);

type Props = {
  player: Player;
  film: Film;
  supplies: Supplies | null;
  index: number;
  aiming: boolean;
  onAiming: (aiming: boolean) => void;
  /** `at` is where the page stood behind its window when someone pointed at it. */
  onCamera: (camera: Camera, phase: Phase, at?: number) => void;
  onText: () => void;
  onPlayShot: () => void;
};

export function Stage({ player, film, supplies, index, aiming, onAiming, onCamera, onText, onPlayShot }: Props) {
  useLocale();
  const frame = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState<Part>(null);
  const touch = useMedia("(hover: none)");
  const shot = film.shots[index];
  const layout = useLayout(film, index, supplies);
  const energy = film.look.energy;

  const pressed = useRef<{ x: number; y: number } | null>(null);
  const locate = (event: { clientX: number; clientY: number }): { part: Part; spot: Spot } => {
    const box = frame.current?.getBoundingClientRect();
    if (!box || !layout) return { part: null, spot: rest };
    const at = { x: ((event.clientX - box.left) / box.width) * layout.width, y: ((event.clientY - box.top) / box.height) * layout.height };
    return partUnder(layout, !!shot.picture, aiming ? rest : lookNow(film, layout, player.time), at);
  };

  const click = (event: { clientX: number; clientY: number }) => {
    if (!layout) return;
    const { part, spot } = locate(event);
    if (part === "text" && !aiming) onText();
    if (part !== "picture") return;
    player.pause();
    const aimed = aimedCamera(film, shot);
    onAiming(true);
    onCamera({ ...aimed, to: aimAt(layout, spot, Math.max(aimed.to.zoom, 1.25)), spot }, "done", aiming ? undefined : pageNow(film, player.time));
  };

  return (
    <section className="stage" aria-label={t("Video preview")} data-aiming={aiming || undefined}>
      <div className="stage-room">
        <div
          ref={frame}
          className="stage-frame"
          style={{ "--ratio": ratioOf(film.format) } as CSSProperties}
          data-over={over ?? undefined}
          onPointerMove={(event) => {
            if (event.pointerType === "mouse" && !event.buttons) setOver(locate(event).part);
          }}
          onPointerLeave={() => setOver(null)}
          onPointerDown={(event) => {
            pressed.current = event.button ? null : { x: event.clientX, y: event.clientY };
          }}
          onPointerCancel={() => {
            pressed.current = null;
          }}
          onPointerUp={(event) => {
            const from = pressed.current;
            pressed.current = null;
            if (from && Math.hypot(event.clientX - from.x, event.clientY - from.y) < 8) click(event);
          }}
        >
          <Screen player={player} film={film} supplies={supplies} options={aiming ? flat : undefined} label={t("Video preview")} />
          {aiming && layout && shot.camera.move === "Aimed" ? <AimFrames layout={layout} camera={asAimed(shot.camera, energy)} stage={frame} onChange={onCamera} onTap={click} /> : null}
        </div>
      </div>
      <div className="stage-foot">
        {aiming ? (
          <>
            <p>{touch ? t("Drag the frames, or tap another spot.") : t("Drag the frames, or click another spot.")}</p>
            <button type="button" className="key" onClick={onPlayShot}>
              <Play size={17} fill="currentColor" strokeWidth={0} aria-hidden="true" />
              {t("Play the move")}
            </button>
            <button type="button" className="key" onClick={() => onAiming(false)}>
              <Check size={18} aria-hidden="true" />
              {t("Done")}
            </button>
          </>
        ) : (
          <p>
            {shot.picture
              ? touch
                ? t("Tap the picture where the camera should go. Tap the headline to change it.")
                : t("Click the picture where the camera should go. Click the headline to change it.")
              : touch
                ? t("Tap the headline to change it.")
                : t("Click the headline to change it.")}
          </p>
        )}
      </div>
    </section>
  );
}
