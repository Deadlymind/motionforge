"use client";
// The start and the end frame of an aimed camera, and the spot its pointer
// clicks, drawn over the shot at rest. All of them can be dragged and moved
// with the keyboard, and the frames made larger and smaller.
import { type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type RefObject, useEffect, useRef } from "react";
import { aimAt, closest, frameOf, keepOn, middleOf, spotOf } from "@/film/camera";
import type { Layout } from "@/film/layout";
import { type Aim, type Aimed, clamp, type Spot } from "@/film/types";
import { t } from "@/i18n";
import { followPointer } from "@/player/follow-pointer";
import { decimal } from "@/player/time";
import type { Phase } from "@/player/Timeline";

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

const share = (value: number): string => `${(100 * value).toFixed(3)}%`;
const arrows: Record<string, Spot> = { ArrowLeft: { x: -1, y: 0 }, ArrowRight: { x: 1, y: 0 }, ArrowUp: { x: 0, y: -1 }, ArrowDown: { x: 0, y: 1 } };

export function AimFrames({ layout, camera, stage, onChange, onTap }: Props) {
  const latest = useRef(camera);
  latest.current = camera;
  const { picture } = layout;
  const target = useRef<HTMLDivElement>(null);
  // Someone who came here with the keyboard goes on with the frame that matters most.
  useEffect(() => {
    if (document.activeElement?.matches(":focus-visible:not(input, textarea)")) target.current?.focus({ preventScroll: true });
  }, []);

  const change = (next: Aimed, phase: Phase) => {
    latest.current = next;
    onChange(next, phase);
  };
  /** The spot sticks to the end frame when that one moves. */
  const changeFrame = (end: End, aim: Aim, phase: Phase) => {
    const now = latest.current;
    if (end === "from" || !now.spot) return change({ ...now, [end]: aim }, phase);
    const [before, after] = [middleOf(layout, now.to), middleOf(layout, aim)];
    change({ ...now, to: aim, spot: { x: clamp(now.spot.x + after.x - before.x), y: clamp(now.spot.y + after.y - before.y) } }, phase);
  };

  /** Follows a finger or the mouse. Distances arrive in shares of the picture. */
  const follow = (event: ReactPointerEvent<HTMLElement>, onMove: (moved: Spot) => void, onPress?: (event: PointerEvent) => void) => {
    if (event.button) return;
    event.preventDefault();
    event.stopPropagation();
    event.currentTarget.closest<HTMLElement>("[role=slider]")?.focus({ preventScroll: true });
    const width = stage.current?.getBoundingClientRect().width || layout.width;
    const scale = layout.width / width;
    const from = { x: event.clientX, y: event.clientY };
    let moved = false;
    const move = (next: PointerEvent) => {
      if (!moved && Math.hypot(next.clientX - from.x, next.clientY - from.y) < 3) return;
      moved = true;
      onMove({ x: ((next.clientX - from.x) * scale) / picture.width, y: ((next.clientY - from.y) * scale) / picture.height });
    };
    followPointer(event, move, (last, dropped) => {
      if (moved) onChange(latest.current, dropped ? "off" : "done");
      else if (!dropped) onPress?.(last);
    });
  };

  const drag = (event: ReactPointerEvent<HTMLElement>, end: End) => {
    const start = camera[end];
    follow(event, ({ x, y }) => changeFrame(end, keepOn(layout, { ...start, x: start.x + x, y: start.y + y }), "trial"), onTap);
  };
  /** A corner changes how close the camera comes. The middle of the frame stays where it is. */
  const resize = (event: ReactPointerEvent<HTMLElement>, end: End, side: number) => {
    const { width } = frameOf(layout, camera[end]);
    const middle = middleOf(layout, camera[end]);
    follow(event, ({ x }) => changeFrame(end, aimAt(layout, middle, clamp(layout.stage.width / (picture.width * Math.max(0.02, width + 2 * side * x)), 1, closest)), "trial"));
  };
  const keys = (event: KeyboardEvent, end: End) => {
    const aim = camera[end];
    const way = arrows[event.key];
    const step = (event.shiftKey ? 0.1 : 0.01) / Math.sqrt(aim.zoom);
    const closer = { "+": 1.08, "=": 1.08, "-": 1 / 1.08 }[event.key];
    if (event.ctrlKey || event.metaKey || event.altKey || !(way || closer)) return;
    event.preventDefault();
    event.stopPropagation();
    changeFrame(end, keepOn(layout, way ? { ...aim, x: aim.x + way.x * step, y: aim.y + way.y * step } : { ...aim, zoom: aim.zoom * (closer ?? 1) }), "step");
  };

  /** The part of the film a frame covers. A camera that sees more than the film has its frame at the edge of it. */
  const across = (x: number): number => clamp((picture.x + x * picture.width) / layout.width);
  const down = (y: number): number => clamp((picture.y + y * picture.height) / layout.height);
  const boxOf = (aim: Aim): CSSProperties => {
    const frame = frameOf(layout, aim);
    const [left, top] = [across(frame.x), down(frame.y)];
    return { left: share(left), top: share(top), width: share(across(frame.x + frame.width) - left), height: share(down(frame.y + frame.height) - top) };
  };
  /** At the very top of the film there is no room for a name above the frame. */
  const isHigh = (aim: Aim): boolean => down(frameOf(layout, aim).y) < 0.05;
  const wide = frameOf(layout, camera.to).width > frameOf(layout, camera.from).width;

  const frame = (end: End) => {
    const { x, y, zoom } = camera[end];
    return (
      <div
        key={end}
        ref={end === "to" ? target : undefined}
        role="slider"
        tabIndex={0}
        className="aim-frame"
        data-end={end}
        data-high={isHigh(camera[end]) || undefined}
        style={{ ...boxOf(camera[end]), zIndex: (end === "to") === wide ? 1 : 2 }}
        aria-label={end === "from" ? t("Start of the camera move") : t("End of the camera move")}
        aria-description={t("Arrow keys move the frame, plus and minus change how close the camera comes.")}
        aria-valuemin={1}
        aria-valuemax={closest}
        aria-valuenow={Number(zoom.toFixed(2))}
        aria-valuetext={t("{zoom} times, {across} % across, {down} % down", { zoom: decimal(zoom, 1), across: decimal(x * 100, 0), down: decimal(y * 100, 0) })}
        onPointerDown={(event) => drag(event, end)}
        onKeyDown={(event) => keys(event, end)}
      >
        <span className="aim-name">{end === "from" ? t("Start") : t("End")}</span>
        {[-1, 1].flatMap((side) => [-1, 1].map((rise) => <span key={`${side}${rise}`} className="aim-corner" data-side={side} data-rise={rise} onPointerDown={(event) => resize(event, end, side)} />))}
      </div>
    );
  };

  const spot = spotOf(layout, camera);
  const setSpot = (x: number, y: number, phase: Phase) => change({ ...latest.current, spot: { x: clamp(x), y: clamp(y) } }, phase);
  return (
    <div className="aim" data-ltr="">
      <div className="aim-shade">
        <i style={boxOf(camera.to)} />
      </div>
      {frame("from")}
      {frame("to")}
      {camera.pointer ? (
        <div
          role="slider"
          tabIndex={0}
          className="aim-spot"
          style={{ left: share(across(spot.x)), top: share(down(spot.y)) }}
          title={t("Drag the pointer to what it should click")}
          aria-label={t("Where the pointer clicks")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(spot.x * 100)}
          aria-valuetext={t("{across} % across, {down} % down", { across: decimal(spot.x * 100, 0), down: decimal(spot.y * 100, 0) })}
          onPointerDown={(event) => follow(event, ({ x, y }) => setSpot(spot.x + x, spot.y + y, "trial"))}
          onKeyDown={(event) => {
            const way = arrows[event.key];
            if (!way || event.ctrlKey || event.metaKey || event.altKey) return;
            event.preventDefault();
            event.stopPropagation();
            const step = event.shiftKey ? 0.05 : 0.005;
            setSpot(spot.x + way.x * step, spot.y + way.y * step, "step");
          }}
        >
          <svg viewBox="-2 -2 18 24" aria-hidden="true">
            <path d="M0 0V17.4L4.1 13.5 6.8 19.7 9.9 18.3 7.2 12.2H12.8Z" />
          </svg>
        </div>
      ) : null}
    </div>
  );
}
