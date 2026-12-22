"use client";
import { type CSSProperties, type KeyboardEvent, type PointerEvent as ReactPointerEvent, type ReactNode, type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { Supplies } from "@/film/paint";
import { pictureName } from "@/film/sample";
import { cue, keepLength, lengthOf, moveCut, nearest, reorder, setLength, startsOf } from "@/film/schedule";
import type { Film, Shot } from "@/film/types";
import { plural, t } from "@/i18n";
import { loudest } from "@/sound/peaks";
import { useLocale } from "@/use-locale";
import type { Player } from "./player";
import { Strip } from "./Strip";
import { clock, decimal, seconds, timecode } from "./time";
import { useMedia, useShotIndex } from "./use-player";
import "./timeline.css";

export type Heard = { name: string; peaks: ArrayLike<number>; beats: readonly number[] };
/** `trial` while a drag is under way, `done` when it ends. */
export type Phase = "trial" | "done";
export type Edits = {
  shots: (shots: Shot[], phase: Phase) => void;
  /** Slides the soundtrack under the film. */
  soundStart: (start: number, phase: Phase) => void;
  /** Moments that cuts jump to. */
  marks: readonly number[];
  /** A headline block was chosen. */
  text: (index: number) => void;
};

type Props = {
  player: Player;
  film: Film;
  supplies: Supplies | null;
  heard: Heard | null;
  /** Pixels for one second, or as many as fit. */
  scale: number | "fit";
  /** Ctrl and the wheel ask for another scale. */
  onScale?: (scale: number) => void;
  /** Holds the scale in use, also when that is "as many as fit". */
  measured?: RefObject<number>;
  /** The mouse moves the playhead without a click. */
  skim?: boolean;
  onSkim?: (skimming: boolean) => void;
  edits?: Edits;
  /** Clips glide to their new places instead of jumping there. */
  glide?: boolean;
  /** What stands on the sound track while there is no sound. */
  silence?: ReactNode;
};

// These are the same in timeline.css.
/** On a small screen the film moves under a playhead that stands still. */
const small = "(max-width: 760px)";
/** Pixels for a second on a small screen. */
const closeUp = 92;
/** Room before and after the film, for the grip of the playhead. */
const margin = 14;
/** Where the playhead stands still on a small screen, as a share of the width. */
const stand = 0.28;
/** The line with the name above the pictures of a clip. */
const nameHeight = 24;

const snapReach = 9;

type Run = { from: number; to: number; text: string; key?: string };
/** Shots with the same headline share one block on the headline track. */
function runsOf(shots: readonly Shot[]): Run[] {
  const runs: Run[] = [];
  shots.forEach((shot, index) => {
    const last = runs.at(-1);
    if (last && last.text === shot.text && last.key === shot.textKey && shot.text) last.to = index;
    else runs.push({ from: index, to: index, text: shot.text, key: shot.textKey });
  });
  return runs;
}

export function Timeline({ player, film, supplies, heard, scale, onScale, measured, skim = false, onSkim, edits, glide = false, silence }: Props) {
  useLocale();
  const { shots } = film;
  const centred = useMedia(small);
  const scroller = useRef<HTMLDivElement>(null);
  const lane = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState(0);
  const [strip, setStrip] = useState(74);
  const [held, setHeld] = useState<number | null>(null);
  const active = useShotIndex(player, shots);
  const starts = useMemo(() => startsOf(shots), [shots]);
  const length = lengthOf(shots);
  const fits = scale === "fit" && held === null;
  const perSecond = held ?? (scale === "fit" ? (centred ? closeUp : room ? (room - 2 * margin) / length : 80) : scale);
  /** From the edge of the window to the beginning of the film, while nothing is scrolled. */
  const lead = centred ? room * stand : margin;

  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element) return;
    const measure = () => {
      setRoom(element.clientWidth);
      setStrip(Math.max(20, (element.querySelector(".tl-clips")?.clientHeight ?? 98) - nameHeight));
    };
    const watch = new ResizeObserver(measure);
    watch.observe(element);
    measure();
    return () => watch.disconnect();
  }, []);

  const timeAt = useCallback((clientX: number): number => (clientX - (lane.current?.getBoundingClientRect().left ?? 0)) / perSecond, [perSecond]);

  const zoom = useRef<(factor: number, clientX: number) => void>(undefined);
  /** The moment that stays where it is while the scale changes. */
  const anchor = useRef<{ time: number; x: number } | null>(null);
  useEffect(() => {
    if (measured) measured.current = perSecond;
    zoom.current =
      onScale &&
      ((factor, clientX) => {
        const left = scroller.current?.getBoundingClientRect().left ?? 0;
        anchor.current = { time: timeAt(clientX), x: clientX - left };
        onScale(perSecond * factor);
      });
  });
  const before = useRef(perSecond);
  useLayoutEffect(() => {
    const element = scroller.current;
    if (!element || before.current === perSecond) return;
    const x = player.time * before.current + lead - element.scrollLeft;
    const fixed = anchor.current ?? { time: player.time, x: x >= 0 && x <= element.clientWidth ? x : element.clientWidth / 2 };
    before.current = perSecond;
    anchor.current = null;
    if (!centred) element.scrollLeft = fixed.time * perSecond + lead - fixed.x;
  }, [perSecond, centred, lead, player]);
  useEffect(() => {
    const element = scroller.current;
    if (!element) return;
    // Ctrl and the wheel, or a pinch on a touchpad, zoom the timeline instead of the page. React cannot stop the page from zooming.
    const wheel = (event: WheelEvent) => {
      if (!zoom.current || !(event.ctrlKey || event.metaKey)) return;
      event.preventDefault();
      zoom.current(Math.exp(-event.deltaY * 0.004), event.clientX);
    };
    // Two fingers do the same on a touch screen.
    let apart = 0;
    const spread = ([one, two]: TouchList): number => Math.abs(one.clientX - two.clientX);
    const touch = (event: TouchEvent) => {
      if (event.touches.length !== 2 || !zoom.current) {
        apart = 0;
        return;
      }
      if (event.cancelable) event.preventDefault();
      const now = Math.max(24, spread(event.touches));
      if (apart && Math.abs(now - apart) > 1) zoom.current(now / apart, (event.touches[0].clientX + event.touches[1].clientX) / 2);
      apart = now;
    };
    element.addEventListener("wheel", wheel, { passive: false });
    element.addEventListener("touchstart", touch, { passive: false });
    element.addEventListener("touchmove", touch, { passive: false });
    element.addEventListener("touchend", touch);
    return () => {
      element.removeEventListener("wheel", wheel);
      element.removeEventListener("touchstart", touch);
      element.removeEventListener("touchmove", touch);
      element.removeEventListener("touchend", touch);
    };
  }, []);

  // The playhead, or on a small screen the film below it, follows the clock without rendering anything.
  const placed = useRef(-1);
  useLayoutEffect(() => {
    const follow = () => {
      const element = scroller.current;
      if (!element) return;
      const x = player.time * perSecond;
      if (centred) {
        // Whole pixels, because that is what comes back when the scroll position is read.
        if (Math.abs(element.scrollLeft - x) > 1) {
          placed.current = Math.round(x);
          element.scrollLeft = placed.current;
        }
      } else {
        if (head.current) head.current.style.transform = `translateX(${x}px)`;
        if (player.playing && element.scrollWidth > element.clientWidth + 2) {
          const inView = x + lead - element.scrollLeft;
          if (inView > element.clientWidth - 40 || inView < 0) element.scrollLeft = Math.max(0, x - 60);
        }
      }
      if (!player.playing && head.current) {
        head.current.setAttribute("aria-valuenow", player.time.toFixed(2));
        head.current.setAttribute("aria-valuetext", timecode(player.time));
      }
    };
    follow();
    const stops = [player.onFrame(follow), player.onState(follow)];
    return () => {
      for (const stop of stops) stop();
    };
  }, [player, perSecond, centred, lead]);

  const free = (time: number, off: boolean): number => (off ? time : (nearest([...(edits?.marks ?? []), player.time], time, snapReach / perSecond) ?? time));

  const scrub = (event: ReactPointerEvent) => {
    if (event.button) return;
    if (centred) {
      // Here the film itself moves, so dragging would chase its own tail. A click still jumps there.
      if (event.pointerType === "mouse") player.seek(timeAt(event.clientX));
      return;
    }
    const element = event.currentTarget;
    element.setPointerCapture(event.pointerId);
    const resume = player.playing;
    player.pause();
    player.seek(timeAt(event.clientX));
    const move = (next: Event) => player.seek(timeAt((next as PointerEvent).clientX));
    const end = () => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", end);
      element.removeEventListener("pointercancel", end);
      if (resume) player.play();
    };
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", end);
    element.addEventListener("pointercancel", end);
  };

  const keys = (event: KeyboardEvent) => {
    const step = event.shiftKey ? 1 : 0.1;
    const to: Record<string, number> = { ArrowLeft: player.time - step, ArrowRight: player.time + step, ArrowDown: player.time - step, ArrowUp: player.time + step, PageDown: player.time - 1, PageUp: player.time + 1, Home: 0, End: length };
    if (event.ctrlKey || event.metaKey || event.altKey || !(event.key in to)) return;
    event.preventDefault();
    player.pause();
    player.seek(to[event.key]);
  };

  return (
    <div
      className="tl"
      data-ltr=""
      data-glide={glide || undefined}
      onKeyDown={(event) => {
        // On a clip, Enter goes there and Space plays, as everywhere else in the editor.
        if (event.key !== " " || !edits || (event.target as Element).closest(".tl-silence")) return;
        event.preventDefault();
        event.stopPropagation();
        player.toggle();
      }}
      onKeyUp={(event) => {
        // Some browsers press a button when the key comes up again.
        if (event.key === " " && edits && !(event.target as Element).closest(".tl-silence")) event.preventDefault();
      }}
    >
      {/* biome-ignore lint/a11y/noStaticElementInteractions: skimming is an extra for the mouse, the playhead does the same with the keyboard */}
      <div
        ref={scroller}
        className="tl-scroll"
        onScroll={() => {
          const element = scroller.current;
          if (!centred || !element || Math.abs(element.scrollLeft - placed.current) <= 1) return;
          placed.current = -1;
          if (player.playing) player.pause();
          player.seek(element.scrollLeft / perSecond);
        }}
        onPointerMove={(event) => {
          if (skim && event.pointerType === "mouse" && !event.buttons && !centred) player.seek(timeAt(event.clientX));
        }}
        onPointerEnter={(event) => {
          if (skim && event.pointerType === "mouse" && !centred) onSkim?.(true);
        }}
        onPointerLeave={(event) => {
          if (skim && event.pointerType === "mouse" && !centred) onSkim?.(false);
        }}
      >
        <div ref={lane} className="tl-lane" data-scaled={!fits || undefined} style={{ "--length": length, ...(fits ? undefined : { "--second": `${perSecond}px` }) } as CSSProperties}>
          <Underlay scroller={scroller} film={film} heard={heard} length={length} perSecond={perSecond} starts={starts} lead={lead} />
          <div className="tl-ruler" onPointerDown={scrub} />
          <Headlines shots={shots} starts={starts} active={active} perSecond={perSecond} onPick={(index, time) => (edits ? edits.text(index) : player.seek(time))} />
          <Clips player={player} film={film} supplies={supplies} starts={starts} active={active} perSecond={perSecond} centred={centred} strip={strip} edits={edits} timeAt={timeAt} snap={free} onHold={(holding) => setHeld(holding ? perSecond : null)} />
          {heard && film.sound ? <SoundLane film={film} heard={heard} perSecond={perSecond} centred={centred} edits={edits} onSeek={(x) => player.seek(timeAt(x))} /> : silence ? <div className="tl-silence">{silence}</div> : null}
          {centred ? null : (
            <div ref={head} className="tl-head" role="slider" tabIndex={0} aria-label={t("Playhead")} aria-valuemin={0} aria-valuemax={length} aria-valuenow={0} aria-valuetext={timecode(0)} onKeyDown={keys}>
              <span className="tl-grip" onPointerDown={scrub} />
            </div>
          )}
        </div>
      </div>
      {centred ? (
        <div ref={head} className="tl-head" role="slider" tabIndex={0} aria-label={t("Playhead")} aria-valuemin={0} aria-valuemax={length} aria-valuenow={0} aria-valuetext={timecode(0)} onKeyDown={keys}>
          <span className="tl-grip" />
        </div>
      ) : null}
    </div>
  );
}

const at = (start: number, wide: number): CSSProperties => ({ left: `calc(${start} * var(--second))`, width: `calc(${wide} * var(--second))` });

function Headlines({ shots, starts, active, perSecond, onPick }: { shots: readonly Shot[]; starts: readonly number[]; active: number; perSecond: number; onPick: (index: number, time: number) => void }) {
  return (
    <ol className="tl-track tl-headlines" aria-label={t("Headlines")}>
      {runsOf(shots).map(({ from, to, text }) => {
        const wide = starts[to] + shots[to].seconds - starts[from];
        const current = active >= from && active <= to;
        return (
          <li key={shots[from].id} style={at(starts[from], wide)} data-current={current || undefined} data-empty={text.trim() ? undefined : ""}>
            <button type="button" tabIndex={-1} title={text} onClick={() => onPick(current ? active : from, starts[from])} aria-label={text.trim() || t("No headline")}>
              {wide * perSecond > 26 ? (
                <span dir="auto" data-user-content="">
                  {text}
                </span>
              ) : null}
            </button>
          </li>
        );
      })}
    </ol>
  );
}

type ClipsProps = {
  player: Player;
  film: Film;
  supplies: Supplies | null;
  starts: readonly number[];
  active: number;
  perSecond: number;
  centred: boolean;
  /** Height of the pictures. */
  strip: number;
  edits?: Edits;
  timeAt: (clientX: number) => number;
  snap: (time: number, off: boolean) => number;
  onHold: (holding: boolean) => void;
};

function Clips({ player, film, supplies, starts, active, perSecond, centred, strip, edits, timeAt, snap, onHold }: ClipsProps) {
  const { shots } = film;
  const list = useRef<HTMLOListElement>(null);
  // Only the clip under the playhead can be reached with the Tab key. When the arrow keys move on, the focus goes along.
  // biome-ignore lint/correctness/useExhaustiveDependencies: another clip has come under the playhead
  useEffect(() => {
    const focused = document.activeElement;
    if (player.playing || !focused?.classList.contains("tl-clip") || !list.current?.contains(focused)) return;
    list.current.querySelector<HTMLElement>("[data-current] > .tl-clip")?.focus({ preventScroll: true });
  }, [active, player]);
  const [lifted, setLifted] = useState<{ index: number; shift: number; to: number } | null>(null);
  const [trimming, setTrimming] = useState<number | null>(null);
  const moved = useRef(false);

  const lift = (event: ReactPointerEvent<HTMLButtonElement>, index: number) => {
    moved.current = false;
    if (!edits || event.button || shots.length < 2 || event.pointerType === "touch") return;
    const element = event.currentTarget;
    const startX = event.clientX;
    const middle = starts[index] + shots[index].seconds / 2;
    element.setPointerCapture(event.pointerId);
    let to = index;
    const move = (next: PointerEvent) => {
      const shift = next.clientX - startX;
      if (!moved.current && Math.abs(shift) < 6) return;
      moved.current = true;
      const now = middle + shift / perSecond;
      // Counts the clips whose middle now lies to the left of this one.
      to = shots.reduce((count, shot, other) => (other !== index && starts[other] + shot.seconds / 2 < now ? count + 1 : count), 0);
      setLifted({ index, shift, to });
    };
    const end = (next: PointerEvent) => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", end);
      element.removeEventListener("pointercancel", end);
      setLifted(null);
      if (next.type === "pointerup" && moved.current && to !== index) {
        const after = reorder(shots, index, to);
        edits.shots(after, "done");
        player.seek(startsOf(after)[to] + Math.min(0.6, after[to].seconds / 2));
      }
    };
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", end);
    element.addEventListener("pointercancel", end);
  };

  const trim = (event: ReactPointerEvent<HTMLDivElement>, index: number) => {
    if (!edits || event.button) return;
    event.preventDefault();
    event.stopPropagation();
    const element = event.currentTarget;
    element.setPointerCapture(event.pointerId);
    element.focus({ preventScroll: true });
    player.pause();
    onHold(true);
    setTrimming(index);
    let latest: Shot[] | null = null;
    const startX = event.clientX;
    const offset = timeAt(startX) - (starts[index] + shots[index].seconds);
    const move = (next: PointerEvent) => {
      if (!latest && Math.abs(next.clientX - startX) < 3) return;
      const time = snap(timeAt(next.clientX) - offset, next.ctrlKey || next.metaKey);
      latest = next.altKey ? moveCut(shots, index, time) : setLength(shots, index, time - starts[index]);
      edits.shots(latest, "trial");
    };
    const end = () => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", end);
      element.removeEventListener("pointercancel", end);
      setTrimming(null);
      onHold(false);
      if (latest) edits.shots(latest, "done");
      // A press that moves nothing goes to that moment, like a click on the clip.
      else player.seek(timeAt(startX));
    };
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", end);
    element.addEventListener("pointercancel", end);
  };

  const nudge = (event: KeyboardEvent, index: number) => {
    const way = event.key === "ArrowRight" || event.key === "ArrowUp" ? 1 : event.key === "ArrowLeft" || event.key === "ArrowDown" ? -1 : 0;
    if (!way || !edits || event.ctrlKey || event.metaKey) return;
    event.preventDefault();
    event.stopPropagation();
    edits.shots(setLength(shots, index, shots[index].seconds + way * (event.shiftKey ? 1 : 0.1)), "done");
  };

  const beats = edits?.marks ?? [];
  const inBeats = (index: number): number => beats.filter((beat) => beat >= starts[index] - 0.02 && beat < starts[index] + shots[index].seconds - 0.02).length;

  return (
    <ol ref={list} className="tl-track tl-clips" aria-label={t("Shots")}>
      {shots.map((shot, index) => {
        const wide = shot.seconds * perSecond;
        const name = pictureName(shot);
        const isActive = index === active;
        const carried = lifted?.index === index;
        return (
          <li key={shot.id} style={{ ...at(starts[index], shot.seconds), ...(carried ? { transform: `translateX(${lifted.shift}px)`, zIndex: 4 } : undefined) }} data-current={isActive || undefined} data-lifted={carried || undefined} data-card={shot.picture ? undefined : ""}>
            <button
              type="button"
              className="tl-clip"
              tabIndex={isActive ? 0 : -1}
              aria-current={isActive ? "true" : undefined}
              onPointerDown={(event) => lift(event, index)}
              onClick={(event) => {
                if (moved.current) return;
                // A click with the mouse goes to that very moment, the keyboard to the middle of the shot.
                player.seek(event.detail ? timeAt(event.clientX) : starts[index] + shot.seconds / 2);
              }}
            >
              <span className="unseen">{t("Shot {number}", { number: index + 1 })}, </span>
              <span className="tl-name">
                {/* Where there is no room to show them, they can still be heard. */}
                <span data-user-content="" dir="auto" className={wide > 44 ? undefined : "unseen"}>
                  {name}
                </span>
                <span className="unseen">, </span>
                <small data-user-content="" className={wide > 130 ? undefined : "unseen"}>
                  {seconds(shot.seconds)}
                </small>
              </span>
              <Strip shot={shot} look={film.look} format={film.format} supplies={supplies} width={wide} height={strip} />
            </button>
            {edits && (!centred || isActive) ? (
              // biome-ignore lint/a11y/useSemanticElements: the end of a clip is dragged, a range field could not stand here
              <div
                role="slider"
                tabIndex={isActive ? 0 : -1}
                className="tl-edge"
                data-dragging={trimming === index || undefined}
                aria-label={t("End of shot {number}", { number: index + 1 })}
                aria-valuemin={0.2}
                aria-valuemax={30}
                aria-valuenow={shot.seconds}
                aria-valuetext={seconds(shot.seconds)}
                onPointerDown={(event) => trim(event, index)}
                onKeyDown={(event) => nudge(event, index)}
              >
                {trimming === index ? (
                  <output className="tl-bubble" data-user-content="">
                    {seconds(shot.seconds)}
                    {beats.length ? <small>{plural(inBeats(index), "{count} beat", "{count} beats")}</small> : null}
                  </output>
                ) : null}
              </div>
            ) : null}
          </li>
        );
      })}
      {lifted && lifted.to !== lifted.index ? <li className="tl-drop" aria-hidden="true" style={{ left: (lifted.to > lifted.index ? starts[lifted.to] + shots[lifted.to].seconds : starts[lifted.to]) * perSecond }} /> : null}
    </ol>
  );
}

function SoundLane({ film, heard, perSecond, centred, edits, onSeek }: { film: Film; heard: Heard; perSecond: number; centred: boolean; edits?: Edits; onSeek: (clientX: number) => void }) {
  const [sliding, setSliding] = useState(false);
  const start = film.sound?.start ?? 0;
  const track = heard.peaks.length / 100;
  const slide = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button || event.pointerType === "touch") return;
    const element = event.currentTarget;
    const startX = event.clientX;
    element.setPointerCapture(event.pointerId);
    let latest: number | null = null;
    const move = (next: PointerEvent) => {
      if (!edits || (latest === null && Math.abs(next.clientX - startX) < 5)) return;
      setSliding(true);
      const wanted = start - (next.clientX - startX) / perSecond;
      latest = Math.round(Math.max(0, Math.min(Math.max(0, track - 0.1), wanted)) * 100) / 100;
      edits.soundStart(latest, "trial");
    };
    const end = () => {
      element.removeEventListener("pointermove", move);
      element.removeEventListener("pointerup", end);
      element.removeEventListener("pointercancel", end);
      setSliding(false);
      if (latest === null) onSeek(startX);
      else edits?.soundStart(latest, "done");
    };
    element.addEventListener("pointermove", move);
    element.addEventListener("pointerup", end);
    element.addEventListener("pointercancel", end);
  };
  return (
    <div className="tl-sound" data-slides={edits && !centred ? "" : undefined} data-sliding={sliding || undefined} onPointerDown={slide}>
      {sliding ? <output className="tl-bubble">{t("Music starts at {time}", { time: `${decimal(start)} s` })}</output> : null}
    </div>
  );
}

type UnderlayProps = { scroller: RefObject<HTMLDivElement | null>; film: Film; heard: Heard | null; length: number; perSecond: number; starts: readonly number[]; lead: number };

/** Ruler, beats and waveform. One canvas that stays in view and draws only the part of the film that is visible. */
function Underlay(props: UnderlayProps) {
  const place = useRef<HTMLCanvasElement>(null);
  const latest = useRef(props);
  const soon = useRef<() => void>(() => undefined);
  useEffect(() => {
    latest.current = props;
    soon.current();
  });
  const { scroller } = props;
  useEffect(() => {
    const canvas = place.current;
    const element = scroller.current;
    const c = canvas?.getContext("2d");
    if (!canvas || !element || !c) return;
    let request = 0;
    const draw = () => {
      request = 0;
      drawUnderlay(canvas, element, c, latest.current);
    };
    soon.current = () => {
      request ||= requestAnimationFrame(draw);
    };
    const ask = () => soon.current();
    draw();
    element.addEventListener("scroll", ask, { passive: true });
    const size = new ResizeObserver(ask);
    size.observe(element);
    size.observe(canvas);
    // The colours change with the theme, the figures with the language.
    const page = new MutationObserver(ask);
    page.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "lang"] });
    void document.fonts.ready.then(ask);
    return () => {
      cancelAnimationFrame(request);
      soon.current = () => undefined;
      element.removeEventListener("scroll", ask);
      size.disconnect();
      page.disconnect();
    };
  }, [scroller]);
  return <canvas ref={place} className="tl-under" />;
}

function drawUnderlay(canvas: HTMLCanvasElement, element: HTMLElement, c: CanvasRenderingContext2D, { film, heard, length, perSecond, starts, lead }: UnderlayProps): void {
  const dense = Math.min(window.devicePixelRatio || 1, 2);
  const width = element.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  if (canvas.width !== Math.round(width * dense) || canvas.height !== Math.round(height * dense)) {
    canvas.width = Math.round(width * dense);
    canvas.height = Math.round(height * dense);
    canvas.style.width = `${width}px`;
  }
  const style = getComputedStyle(canvas);
  const read = (name: string): string => style.getPropertyValue(name).trim();
  const rulerHeight = Number.parseFloat(read("--tl-ruler"));
  const soundHeight = Number.parseFloat(read("--tl-sound"));
  // The canvas covers the window, the film begins a little further in.
  const left = element.scrollLeft - lead;
  canvas.style.transform = `translateX(${left}px)`;
  const from = Math.max(0, left / perSecond);
  const to = Math.min(length, (left + width) / perSecond);
  const x = (time: number): number => time * perSecond - left;
  c.setTransform(dense, 0, 0, dense, 0, 0);
  c.clearRect(0, 0, width, height);

  // Beats that run through all tracks, where the page asks for them
  if (read("--tl-grid") && heard) {
    c.fillStyle = read("--tl-grid");
    for (const beat of heard.beats) if (beat >= from && beat <= to) c.fillRect(Math.round(x(beat)) - 1, 0, 2, height);
  }

  // Ruler
  if (rulerHeight > 0) drawRuler(c, { rulerHeight, perSecond, length, from, to, x, read });
  if (!heard || !film.sound) return;

  // Waveform
  const top = height - soundHeight;
  const { start, volume, fade } = film.sound;
  const loud = 0.25 + 0.75 * (volume / 100);
  const fadeTime = Math.min(1.4, length / 3);
  const middle = top + soundHeight / 2 + 4;
  const reach = soundHeight / 2 - 9;
  const wide = 3;
  c.fillStyle = read("--tl-wave");
  // Bars stand on fixed places of the film, so that they do not flicker while it scrolls.
  for (let bar = Math.floor(Math.max(0, left) / wide); bar * wide < left + width; bar += 1) {
    const time = (bar * wide) / perSecond;
    if (time >= length) break;
    const ending = fade ? Math.min(1, (length - time) / fadeTime) : 1;
    const tall = Math.min(reach, Math.max(1, loudest(heard.peaks, start + time, start + time + wide / perSecond) * loud * ending * reach * 1.12));
    c.fillRect(bar * wide - left, middle - tall, wide - 1, tall * 2);
  }

  // Beats: a tick for each, a line through the track where a cut stands on it.
  const cuts = starts.slice(1);
  let shown = Number.NEGATIVE_INFINITY;
  for (const beat of heard.beats) {
    if (beat < from - 0.1 || beat > to + 0.1) continue;
    const spot = x(beat);
    const cut = cuts.some((one) => Math.abs(one - beat) < 0.03);
    if (!cut && spot - shown < 5) continue;
    shown = spot;
    c.fillStyle = read(cut ? "--tl-cut" : "--tl-beat");
    c.fillRect(Math.round(spot) - (cut ? 1 : 0), top, cut ? 3 : 1, cut ? soundHeight : 9);
  }
}

type RulerFacts = { rulerHeight: number; perSecond: number; length: number; from: number; to: number; x: (time: number) => number; read: (name: string) => string };

function drawRuler(c: CanvasRenderingContext2D, { rulerHeight, perSecond, length, from, to, x, read }: RulerFacts): void {
  const step = [0.5, 1, 2, 5, 10, 15, 30, 60, 120].find((one) => one * perSecond >= 58) ?? 300;
  const parts = step * perSecond > 110 ? 10 : 5;
  c.strokeStyle = read("--tl-tick");
  c.fillStyle = read("--tl-figure");
  c.lineWidth = 1;
  c.font = `500 12.5px ${read("--font-text") || "system-ui"}, system-ui, sans-serif`;
  c.beginPath();
  for (let index = Math.floor(from / step) * parts; index * (step / parts) <= to + step; index += 1) {
    const time = index * (step / parts);
    if (time > length + 0.001) break;
    const spot = Math.round(x(time)) + 0.5;
    const major = index % parts === 0;
    c.moveTo(spot, rulerHeight);
    c.lineTo(spot, rulerHeight - (major ? 13 : 5));
    // The last figure needs room before the end of the film.
    if (major && (length - time) * perSecond > 34) c.fillText(clock(time), spot + 9, rulerHeight - 9);
  }
  c.stroke();
}
