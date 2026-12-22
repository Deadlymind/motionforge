// A pointer that goes to a spot of the picture and clicks it, the way a hand
// would. On a phone it is a finger.
import type { Context } from "./backdrop";
import { clamp, mix, type Spot } from "./types";

/** The share of a camera move after which the click falls. By then the camera has all but arrived. */
const clickAt = 0.56;

const smooth = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2);

export type Hand = { at: Spot; /** Seconds since the click, negative before it. */ since: number };

/** Where the pointer is on the picture after this share of a camera move, 0 to 1, that takes so many seconds. */
export function handAt(spot: Spot, share: number, seconds: number): Hand {
  const click = clickAt * seconds;
  const now = share * seconds;
  // It rests a moment on the spot before it clicks, and never crawls through a long shot.
  const travel = Math.min(1.1, click * 0.78);
  const way = smooth(clamp((now - (click - 0.14 - travel)) / travel));
  const from = { x: spot.x > 0.5 ? spot.x - 0.3 : spot.x + 0.3, y: Math.min(0.93, spot.y + 0.42) };
  return { at: { x: mix(from.x, spot.x, way), y: mix(from.y, spot.y, way) + 0.05 * Math.sin(Math.PI * way) }, since: now - click };
}

const arrow = "M0 0V17.4L4.1 13.5 6.8 19.7 9.9 18.3 7.2 12.2H12.8Z";
let outline: Path2D | undefined;

/** Paints it at a point of the frame. `ring` is the colour of the circle that runs out from a click. */
export function paintHand(c: Context, at: Spot, since: number, finger: boolean, ring: string): void {
  c.save();
  c.translate(at.x, at.y);
  const spread = clamp(since / 0.55);
  if (since > 0 && spread < 1) {
    c.globalAlpha = 1 - spread ** 2;
    c.strokeStyle = ring;
    c.lineWidth = mix(9, 2, spread);
    c.beginPath();
    c.arc(0, 0, mix(12, 74, 1 - (1 - spread) ** 3), 0, Math.PI * 2);
    c.stroke();
    c.globalAlpha = 1;
  }
  const pressed = since > -0.08 && since < 0.2 ? Math.sin((Math.PI * (since + 0.08)) / 0.28) : 0;
  if (finger) {
    // A finger is only seen while it touches.
    const seen = clamp((since + 0.4) / 0.25) * (1 - clamp((since - 0.5) / 0.3));
    c.globalAlpha = seen;
    c.beginPath();
    c.arc(0, 0, mix(34, 26, pressed) + 16 * (1 - seen), 0, Math.PI * 2);
    c.fillStyle = "rgb(29 31 35 / 0.34)";
    c.fill();
    c.lineWidth = 3.5;
    c.strokeStyle = "#ffffff";
    c.stroke();
  } else {
    const size = 2.35 * (1 - 0.14 * pressed);
    c.scale(size, size);
    outline ??= new Path2D(arrow);
    c.lineJoin = "round";
    c.shadowColor = "rgb(12 14 18 / 0.4)";
    c.shadowBlur = 9;
    c.shadowOffsetY = 3;
    c.strokeStyle = "#ffffff";
    c.lineWidth = 3;
    c.stroke(outline);
    c.shadowColor = "transparent";
    c.fillStyle = "#1d1f23";
    c.fill(outline);
  }
  c.restore();
}
