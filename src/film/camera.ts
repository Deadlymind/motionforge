// The camera: where it looks at any moment of a shot, and how a point on the
// screen relates to a point of the picture.
import type { Layout } from "./layout";
import { type Aim, type Camera, clamp, mix } from "./types";

export const rest: Aim = { x: 0.5, y: 0.5, zoom: 1 };
export const closest = 6;
export type Look = Aim & { turn: number };

/** The two ends of a camera move. `turn` is the tilt in radians at both ends. */
export function endsOf(camera: Camera, energy: number): { from: Look; to: Look } {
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

const sine = (t: number): number => 0.5 - 0.5 * Math.cos(Math.PI * t);
const cubic = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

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
export function lookAt(camera: Camera, energy: number, progress: number): Look {
  const [start, end] = camera.part ?? [0, 1];
  const { from, to } = endsOf(camera, energy);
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

/** Where on screen the point the camera looks at ends up. It leaves the resting place of the picture for the middle of the stage as the camera comes closer. */
export function centre({ picture, stage }: Layout, zoom: number): { x: number; y: number } {
  const amount = sine(clamp((zoom - 1) / 0.7));
  return {
    x: mix(picture.x + picture.width / 2, stage.x + stage.width / 2, amount),
    y: mix(picture.y + picture.height / 2, stage.y + stage.height / 2, amount),
  };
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
