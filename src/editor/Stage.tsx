"use client";
// The film, as large as it fits. A click on the picture aims the camera, a
// click on the headline writes.
import { Check, Play } from "lucide-react";
import { type CSSProperties, useMemo, useRef, useState } from "react";
import { aimAt, asAimed, lookAt, pointAt, rest } from "@/film/camera";
import { type Layout, ratioOf } from "@/film/layout";
import { layoutFor, type PaintOptions, type Supplies } from "@/film/paint";
import { cue } from "@/film/schedule";
import type { Camera, Film } from "@/film/types";
import { t } from "@/i18n";
import type { Player } from "@/player/player";
import { Screen } from "@/player/Screen";
import type { Phase } from "@/player/Timeline";
import { useMedia } from "@/player/use-player";
import { useLocale } from "@/use-locale";
import { AimFrames } from "./Aim";

const flat: PaintOptions = { flat: true };
let ruler: CanvasRenderingContext2D | null = null;
export function useLayout(film: Film, index: number, supplies: Supplies | null): Layout | null {
  return useMemo(() => {
    if (!supplies) return null;
    ruler ??= document.createElement("canvas").getContext("2d");
    return ruler && layoutFor(ruler, film, film.shots[index], ratioOf(film.format), supplies);
  }, [film, index, supplies]);
}

type Props = {
  player: Player;
  film: Film;
  supplies: Supplies | null;
  index: number;
  aiming: boolean;
  onAiming: (aiming: boolean) => void;
  onCamera: (camera: Camera, phase: Phase) => void;
  onText: () => void;
  onPlayShot: () => void;
};

/** How close the camera goes when nobody has said it yet. */
const usualZoom = 2.2;

export function Stage({ player, film, supplies, index, aiming, onAiming, onCamera, onText, onPlayShot }: Props) {
  useLocale();
  const frame = useRef<HTMLDivElement>(null);
  const [over, setOver] = useState<"picture" | "text" | null>(null);
  const touch = useMedia("(hover: none)");
  const shot = film.shots[index];
  const layout = useLayout(film, index, supplies);
  const energy = film.look.energy;

  const pressed = useRef<{ x: number; y: number } | null>(null);
  const locate = (event: { clientX: number; clientY: number }): { part: "picture" | "text" | null; point: { x: number; y: number } } => {
    const box = frame.current?.getBoundingClientRect();
    if (!box || !layout) return { part: null, point: { x: 0, y: 0 } };
    const at = { x: ((event.clientX - box.left) / box.width) * layout.width, y: ((event.clientY - box.top) / box.height) * layout.height };
    const words = layout.text?.box;
    if (words && at.x > words.x - 14 && at.x < words.x + words.width + 14 && at.y > words.y - 14 && at.y < words.y + words.height + 14) return { part: "text", point: at };
    if (!shot.picture) return { part: null, point: at };
    const point = pointAt(layout, aiming ? { ...rest } : lookAt(shot.camera, energy, cue(film.shots, player.time).progress, layout), at);
    const inside = point.x >= 0 && point.x <= 1 && point.y >= 0 && point.y <= 1;
    return { part: inside ? "picture" : null, point };
  };

  const click = (event: { clientX: number; clientY: number }) => {
    if (!layout) return;
    const { part, point } = locate(event);
    if (part === "text" && !aiming) onText();
    if (part !== "picture") return;
    player.pause();
    const aimed = shot.camera.move === "Aimed" ? asAimed(shot.camera, energy) : { move: "Aimed" as const, from: rest, to: { ...rest, zoom: usualZoom } };
    onAiming(true);
    onCamera({ ...aimed, to: aimAt(layout, point, Math.max(aimed.to.zoom, 1.25)) }, "done");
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
