// The camera: where it looks at any moment of a shot, and how a point on the
// screen relates to a point of the picture.
import type { Layout } from "./layout";
import { type Aim, type Camera, clamp, mix } from "./types";

type Spot = { x: number; y: number };

export const rest: Aim = { x: 0.5, y: 0.5, zoom: 1 };
export const closest = 6;
export type Look = Aim & { turn: number };

const sine = (t: number): number => 0.5 - 0.5 * Math.cos(Math.PI * t);
const cubic = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

/**
 * How far a picture that is held at this spot of the frame has to move to stay
 * on its side of the headline. Where its side ends with the frame, it may run
 * out of it.
 */
export function intrusion({ picture, stage, rim, side, width, height }: Layout, spot: Spot, { x, y, zoom, turn }: Look): Spot {
  const wide = picture.width * zoom;
  const tall = picture.height * zoom;
  // A tilted picture needs more room at its corners.
  const swing = Math.abs(Math.sin(turn)) / 2;
  const along = (low: number, high: number, start: number, end: number, whole: number): number => (start > 0 ? Math.max(0, start - low) : end < whole ? Math.min(0, end - high) : 0);
  return {
    x: along(spot.x - x * wide - side * zoom - swing * tall, spot.x + (1 - x) * wide + side * zoom + swing * tall, stage.x, stage.x + stage.width, width),
    y: along(spot.y - y * tall - rim * zoom - swing * wide, spot.y + (1 - y) * tall + side * zoom + swing * wide, stage.y, stage.y + stage.height, height),
  };
}

/**
 * Where on screen the point the camera looks at ends up. It leaves the resting
 * place of the picture for the middle of the stage as the camera comes closer.
 * At first the picture grows away from the headline; a close camera fills its
 * side of the frame and is cut off there.
 */
export function centre(layout: Layout, zoom: number): Spot {
  const { picture, stage } = layout;
  const amount = sine(clamp((zoom - 1) / 0.7));
  const spot = { x: mix(picture.x + picture.width / 2, stage.x + stage.width / 2, amount), y: mix(picture.y + picture.height / 2, stage.y + stage.height / 2, amount) };
  const hold = 1 - sine(clamp((zoom - 1.2) / 0.5));
  if (!hold) return spot;
  const away = intrusion(layout, spot, { ...rest, zoom, turn: 0 });
  return { x: spot.x + away.x * hold, y: spot.y + away.y * hold };
}

/** The two ends of a ready-made move, so that neither covers the headline. */
function clear(layout: Layout, look: Look): Look {
  const away = intrusion(layout, centre(layout, look.zoom), look);
  return { ...look, x: look.x - away.x / (layout.picture.width * look.zoom), y: look.y - away.y / (layout.picture.height * look.zoom) };
}

/** The two ends of a camera move. `turn` is the tilt in radians at both ends. With a layout, ready-made moves make room for the headline. */
export function endsOf(camera: Camera, energy: number, layout?: Layout): { from: Look; to: Look } {
  const ends = plainEnds(camera, energy);
  return layout?.picture.width && camera.move !== "Aimed" ? { from: clear(layout, ends.from), to: clear(layout, ends.to) } : ends;
}

function plainEnds(camera: Camera, energy: number): { from: Look; to: Look } {
  const far = energy / 100;
  const still = { ...rest, turn: 0 };
  switch (camera.move) {
    case "Aimed":
      return { from: { ...camera.from, turn: 0 }, to: { ...camera.to, turn: 0 } };
    case "Push in":
      return { from: still, to: { ...still, zoom: 1 + 0.16 * far } };
    case "Pull back":
      return { from: { ...still, zoom: 1 + 0.16 * far }, to: still };
    case "Pan right":
      return { from: { ...still, x: 0.5 - 0.08 * far }, to: { ...still, x: 0.5 + 0.08 * far } };
    case "Pan left":
      return { from: { ...still, x: 0.5 + 0.08 * far }, to: { ...still, x: 0.5 - 0.08 * far } };
    case "Drift":
      return { from: { ...still, y: 0.5 - 0.03 * far, turn: -0.055 * far }, to: { ...still, y: 0.5 + 0.03 * far, turn: 0.055 * far } };
    case "Static":
      return { from: still, to: still };
  }
}

/**
 * Ready-made moves never stand still. An aimed move takes a breath, travels,
 * and leaves the last third of the shot to read what it found.
 */
export const ease = (camera: Camera, progress: number): number => (camera.move === "Aimed" ? cubic(clamp((progress - 0.08) / 0.58)) : sine(progress));

/** Between two looks. The zoom grows by the same factor in every moment, and the picture turns around one fixed point instead of swinging. */
export function between(from: Look, to: Look, amount: number): Look {
  const zoom = from.zoom * (to.zoom / from.zoom) ** amount;
  const reach = 1 / from.zoom - 1 / to.zoom;
  const along = Math.abs(reach) < 1e-4 ? amount : (1 / from.zoom - 1 / zoom) / reach;
  return { x: mix(from.x, to.x, along), y: mix(from.y, to.y, along), zoom, turn: mix(from.turn, to.turn, amount) };
}

/** Where the camera looks after this share of the shot, 0 to 1. */
export function lookAt(camera: Camera, energy: number, progress: number, layout?: Layout): Look {
  const [start, end] = camera.part ?? [0, 1];
  const { from, to } = endsOf(camera, energy, layout);
  return between(from, to, ease(camera, mix(start, end, clamp(progress))));
}

export function splitCamera(camera: Camera, progress: number): [Camera, Camera] {
  const [start, end] = camera.part ?? [0, 1];
  const middle = mix(start, end, progress);
  return [
    { ...camera, part: [start, middle] },
    { ...camera, part: [middle, end] },
  ];
}

/** Any camera as a start and an end frame, so that both can be dragged. */
export function asAimed(camera: Camera, energy: number): Extract<Camera, { move: "Aimed" }> {
  const plain = ({ x, y, zoom }: Look): Aim => ({ x, y, zoom });
  return { move: "Aimed", from: plain(lookAt(camera, energy, 0)), to: plain(lookAt(camera, energy, 1)) };
}

/** The part of the picture that fills the stage, in shares of the picture. It may reach beyond its edges. */
export function frameOf(layout: Layout, { x, y, zoom }: Aim): { x: number; y: number; width: number; height: number } {
  const { picture, stage } = layout;
  const middle = centre(layout, zoom);
  const width = picture.width * zoom;
  const height = picture.height * zoom;
  return { x: x + (stage.x - middle.x) / width, y: y + (stage.y - middle.y) / height, width: stage.width / width, height: stage.height / height };
}

/** The look whose frame has this point of the picture in its middle. */
export function aimAt(layout: Layout, at: { x: number; y: number }, zoom: number): Aim {
  const frame = frameOf(layout, { ...at, zoom });
  return keepOn(layout, { x: at.x + at.x - (frame.x + frame.width / 2), y: at.y + at.y - (frame.y + frame.height / 2), zoom });
}

/** The point of the picture under a point of the frame. */
export function pointAt(layout: Layout, look: Aim, at: { x: number; y: number }): { x: number; y: number } {
  const middle = centre(layout, look.zoom);
  return { x: look.x + (at.x - middle.x) / (layout.picture.width * look.zoom), y: look.y + (at.y - middle.y) / (layout.picture.height * look.zoom) };
}

/** Keeps the frame on the picture, with a little air at the edges. Where the frame is larger than the picture it stays centred. */
export function keepOn(layout: Layout, aim: Aim): Aim {
  const zoom = clamp(aim.zoom, 1, closest);
  const frame = frameOf(layout, { ...aim, zoom });
  const along = (value: number, start: number, size: number): number => {
    const air = size * 0.06;
    const before = value - start;
    const low = before - air;
    const high = 1 - (size - before) + air;
    return low > high ? 0.5 : clamp(value, low, high);
  };
  return { x: along(aim.x, frame.x, frame.width), y: along(aim.y, frame.y, frame.height), zoom };
}
