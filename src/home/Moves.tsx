"use client";
import { useEffect, useRef, useState } from "react";
import { Heading } from "@/app/Heading";
import { longSample } from "@/film/footage";
import { wholePage } from "@/film/page";
import { paintFilm, type Supplies } from "@/film/paint";
import { lengthOf } from "@/film/schedule";
import type { Camera, Film, Page, Shot, Transition } from "@/film/types";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";

type Move = { name: string; film: Film; from: number; to: number };

const base: Pick<Shot, "name" | "text" | "style" | "place"> = { name: "", text: "", style: "Clean", place: "Over" };
const filmOf = (shots: Shot[], backdrop: Film["look"]["backdrop"]): Film => ({ title: "", format: "16:9", sound: null, shots, look: { backdrop, frame: "Browser", energy: 100, transition: "Cut", blend: 0.8, brand: "" } });
const camera = (name: string, sample: number, backdrop: Film["look"]["backdrop"], move: Camera, page?: Page): Move => ({ name, from: 0, to: 2.4, film: filmOf([{ ...base, id: name, picture: { sample }, camera: move, page, seconds: 2.4 }], backdrop) });
const change = (name: Transition, first: number, second: number, one: Film["look"]["backdrop"], two: Film["look"]["backdrop"]): Move => ({
  name,
  from: 0.75,
  to: 2.05,
  film: filmOf(
    [
      { ...base, id: `${name}-1`, picture: { sample: first }, camera: { move: "Static" }, seconds: 1, backdrop: one },
      { ...base, id: `${name}-2`, picture: { sample: second }, camera: { move: "Static" }, seconds: 1.6, backdrop: two, enter: name },
    ],
    one,
  ),
});

const cameras: Move[] = [
  camera("Aim", 2, "Rose", { move: "Aimed", from: { x: 0.5, y: 0.5, zoom: 1 }, to: { x: 0.3, y: 0.66, zoom: 2.4 }, pointer: true }),
  camera("Scroll", longSample, "Rain", { move: "Static" }, wholePage),
  camera("Push in", 0, "Teal", { move: "Push in" }),
  camera("Pull back", 3, "Straw", { move: "Pull back" }),
  camera("Pan right", 1, "Tangerine", { move: "Pan right" }),
  camera("Drift", 0, "Chalk", { move: "Drift" }),
];
const changes: Move[] = [
  change("Dissolve", 1, 3, "Straw", "Rain"),
  change("Slide", 0, 1, "Teal", "Tangerine"),
  change("Wipe", 2, 0, "Rose", "Chalk"),
];

export function Moves({ supplies }: { supplies: Supplies | null }) {
  return (
    <section className="moves" aria-labelledby="moves-title">
      <div className="moves-head">
        <Heading level={2} id="moves-title">
          Moves for still pictures
        </Heading>
        <p>How the camera travels over a picture, and how the next shot comes in. Point at a strip or tap it, and it runs.</p>
      </div>
      <Strips moves={cameras} supplies={supplies} name="Camera moves" />
      <Strips moves={changes} supplies={supplies} name="Transitions" />
    </section>
  );
}

function Strips({ moves, supplies, name }: { moves: readonly Move[]; supplies: Supplies | null; name: string }) {
  return (
    <ul aria-label={t(name)}>
      {moves.map((move) => (
        <li key={move.name}>
          <MoveStrip move={move} supplies={supplies} />
        </li>
      ))}
    </ul>
  );
}

const cells = 6;

const calm = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Neighbouring frames of one move, like a strip of film. While it runs, every frame walks through the move. */
function MoveStrip({ move, supplies }: { move: Move; supplies: Supplies | null }) {
  useLocale();
  const place = useRef<HTMLCanvasElement>(null);
  const [running, setRunning] = useState(false);

  useEffect(() => {
    const canvas = place.current;
    const c = canvas?.getContext("2d");
    if (!canvas || !c || !supplies) return;
    let request = 0;
    const { film, from, to } = move;
    const last = lengthOf(film.shots);
    const paint = (shift: number) => {
      const dense = Math.min(window.devicePixelRatio || 1, 2);
      const box = { width: canvas.clientWidth, height: canvas.clientHeight };
      if (!box.width) return;
      const size = { width: Math.round(box.width * dense), height: Math.round(box.height * dense) };
      if (canvas.width !== size.width || canvas.height !== size.height) {
        canvas.width = size.width;
        canvas.height = size.height;
      }
      const wide = Math.round((size.height * 16) / 9);
      const count = Math.ceil(size.width / wide);
      for (let index = 0; index < count; index += 1) {
        const share = (index / (cells - 1) + shift) % 1.0001;
        c.save();
        c.translate(index * (wide + 2 * dense), 0);
        paintFilm(c, wide, size.height, Math.min(last, from + share * (to - from)), film, supplies);
        c.restore();
      }
    };
    const size = new ResizeObserver(() => {
      if (!request) paint(0);
    });
    size.observe(canvas);
    if (running) {
      const start = performance.now();
      const frame = () => {
        paint(((performance.now() - start) / 1000 / (to - from)) % 1);
        request = requestAnimationFrame(frame);
      };
      request = requestAnimationFrame(frame);
    } else paint(0);
    return () => {
      cancelAnimationFrame(request);
      size.disconnect();
    };
  }, [move, supplies, running]);

  return (
    <button
      type="button"
      className="move"
      aria-pressed={running}
      onClick={(event) => {
        // A mouse has already started it by pointing at it.
        if ((event.nativeEvent as PointerEvent).pointerType !== "mouse" || calm()) setRunning((before) => !before);
      }}
      onPointerEnter={(event) => {
        if (event.pointerType === "mouse" && !calm()) setRunning(true);
      }}
      onPointerLeave={(event) => {
        if (event.pointerType === "mouse") setRunning(false);
      }}
      onFocus={(event) => {
        if (event.currentTarget.matches(":focus-visible") && !calm()) setRunning(true);
      }}
      onBlur={() => setRunning(false)}
    >
      <span className="move-name">{move.name}</span>
      <canvas ref={place} />
    </button>
  );
}
