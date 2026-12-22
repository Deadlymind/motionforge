"use client";
// The start and the end frame of an aimed camera, drawn over the shot at rest.
// Both can be dragged, made larger and smaller, and moved with the keyboard.
import { type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject, useRef } from "react";
import { aimAt, closest, frameOf, keepOn } from "@/film/camera";
import type { Layout } from "@/film/layout";
import { type Aim, type Camera, clamp } from "@/film/types";
import { t } from "@/i18n";
import { decimal } from "@/player/time";
import type { Phase } from "@/player/Timeline";

export type Aimed = Extract<Camera, { move: "Aimed" }>;
type End = "from" | "to";
type Props = {
  layout: Layout;
  camera: Aimed;
  /** The box that shows the whole frame of the film. */
  stage: RefObject<HTMLElement | null>;
  onChange: (camera: Aimed, phase: Phase) => void;
  /** Pressed without dragging: that is another spot to go to. */
  onTap: (event: PointerEvent) => void;
};

export function AimFrames({ layout, camera, stage, onChange, onTap }: Props) {
  const latest = useRef(camera);
  latest.current = camera;

  const change = (end: End, aim: Aim, phase: Phase) => {
    const next: Aimed = { ...latest.current, [end]: aim };
    latest.current = next;
    onChange(next, phase);
  };

  /** Shares of the picture for one pixel on the page. */
  const pace = () => {
    const box = stage.current?.getBoundingClientRect();
    const scale = box?.width ? layout.width / box.width : 1;
    return { x: scale / layout.picture.width, y: scale / layout.picture.height };
  };

  const follow = (event: ReactPointerEvent<HTMLElement>, end: End, aimFor: (dx: number, dy: number) => Aim, tap?: (event: PointerEvent) => void) => {
    if (event.button) return;
    event.preventDefault();
    event.stopPropagation();
    const element = event.currentTarget;
    element.setPointerCapture(event.pointerId);
    element.closest<HTMLElement>("[role=slider]")?.focus({ preventScroll: true });
    const from = { x: event.clientX, y: event.clientY };
    let moved = false;
    const move = (next: PointerEvent) => {
      if (!moved && Math.hypot(next.clientX - from.x, next.clientY - from.y) < 3) return;
      moved = true;
      change(end, aimFor(next.clientX - from.x, next.clientY - from.y), "trial");
    };
    const stop = (last: PointerEvent) => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", stop);
      element.removeEventListener("pointercancel", stop);
      if (moved) onChange(latest.current, "done");
      else if (last.type === "pointerup") tap?.(last);
    };
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", stop);
    element.addEventListener("pointercancel", stop);
  };

  const drag = (event: ReactPointerEvent<HTMLElement>, end: End) => {
    const start = camera[end];
    const { x, y } = pace();
    follow(event, end, (dx, dy) => keepOn(layout, { ...start, x: start.x + dx * x, y: start.y + dy * y }), onTap);
  };

  /** A corner changes how close the camera comes. The middle of the frame stays where it is. */
  const resize = (event: ReactPointerEvent<HTMLElement>, end: End, side: number) => {
    const start = camera[end];
    const { x } = pace();
    const frame = frameOf(layout, start);
    const middle = { x: frame.x + frame.width / 2, y: frame.y + frame.height / 2 };
    follow(event, end, (dx) => {
      const wide = Math.max(0.02, frame.width + 2 * side * dx * x);
      return aimAt(layout, middle, clamp(layout.stage.width / (layout.picture.width * wide), 1, closest));
    });
  };

  const keys = (event: KeyboardEvent, end: End) => {
    const aim = camera[end];
    const step = (event.shiftKey ? 0.1 : 0.01) / Math.sqrt(aim.zoom);
    const next: Record<string, Aim> = {
      ArrowLeft: { ...aim, x: aim.x - step },
      ArrowRight: { ...aim, x: aim.x + step },
      ArrowUp: { ...aim, y: aim.y - step },
      ArrowDown: { ...aim, y: aim.y + step },
      "+": { ...aim, zoom: aim.zoom * 1.08 },
      "=": { ...aim, zoom: aim.zoom * 1.08 },
      "-": { ...aim, zoom: aim.zoom / 1.08 },
    };
    if (event.ctrlKey || event.metaKey || event.altKey || !next[event.key]) return;
    event.preventDefault();
    event.stopPropagation();
    change(end, keepOn(layout, next[event.key]), "done");
  };

  const { picture } = layout;
  const boxOf = (aim: Aim): CSSProperties => {
    const frame = frameOf(layout, aim);
    const share = (value: number, whole: number): string => `${((100 * value) / whole).toFixed(3)}%`;
    return { left: share(picture.x + frame.x * picture.width, layout.width), top: share(picture.y + frame.y * picture.height, layout.height), width: share(frame.width * picture.width, layout.width), height: share(frame.height * picture.height, layout.height) };
  };
  const say = ({ x, y, zoom }: Aim): string => t("{zoom} times, {across} % across, {down} % down", { zoom: decimal(zoom, 1), across: decimal(x * 100, 0), down: decimal(y * 100, 0) });
  const wide = frameOf(layout, camera.to).width > frameOf(layout, camera.from).width;

  const frame = (end: End) => (
    <div
      key={end}
      role="slider"
      tabIndex={0}
      className="aim-frame"
      data-end={end}
      style={{ ...boxOf(camera[end]), zIndex: (end === "to") === wide ? 1 : 2 }}
      aria-label={end === "from" ? t("Start of the camera move") : t("End of the camera move")}
      aria-description={t("Arrow keys move the frame, plus and minus change how close the camera comes.")}
      aria-valuemin={1}
      aria-valuemax={closest}
      aria-valuenow={Number(camera[end].zoom.toFixed(2))}
      aria-valuetext={say(camera[end])}
      onPointerDown={(event) => drag(event, end)}
      onKeyDown={(event) => keys(event, end)}
    >
      <span className="aim-name">{end === "from" ? t("Start") : t("End")}</span>
      {[-1, 1].flatMap((side) => [-1, 1].map((rise) => <span key={`${side}${rise}`} className="aim-corner" data-side={side} data-rise={rise} onPointerDown={(event) => resize(event, end, side)} />))}
    </div>
  );

  return (
    <div className="aim" data-ltr="">
      {frame("from")}
      {frame("to")}
    </div>
  );
}
