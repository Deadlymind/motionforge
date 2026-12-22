import { describe, expect, it } from "vitest";
import { asAimed, lookAt, middleOf, pointAt, rest, seenAt, spotOf } from "./camera";
import { aimedCamera } from "./edit";
import { layoutOf } from "./layout";
import { handAt } from "./pointer";
import { sampleFilm } from "./sample";
import type { Aimed } from "./types";

const layout = layoutOf(16 / 9, { text: "A headline", style: "Clean", place: "Above", picture: 1.6, frame: "Browser" }, { width: (text) => text.length * 0.5, cap: 0.72, ink: () => ({ up: 0.72, down: 0.2 }) });

describe("the pointer", () => {
  it("is on the spot when it clicks, and stays there", () => {
    for (const spot of [
      { x: 0.88, y: 0.38 },
      { x: 0.1, y: 0.95 },
    ])
      for (const seconds of [0.4, 3, 30]) {
        let before = handAt(spot, 0, seconds);
        let clicked = false;
        for (let share = 0; share <= 1.0001; share += 0.002) {
          const hand = handAt(spot, share, seconds);
          // It never jumps, and it never leaves the picture.
          expect(Math.hypot(hand.at.x - before.at.x, hand.at.y - before.at.y)).toBeLessThan(0.1);
          expect(hand.at.x >= 0 && hand.at.x <= 1 && hand.at.y >= 0 && hand.at.y <= 1.001).toBe(true);
          if (hand.since >= 0) {
            clicked = true;
            expect(hand.at.x).toBeCloseTo(spot.x, 6);
            expect(hand.at.y).toBeCloseTo(spot.y, 6);
          }
          before = hand;
        }
        expect(clicked).toBe(true);
      }
  });
  it("hits the same point of the picture wherever the camera is", () => {
    const camera: Aimed = { move: "Aimed", from: rest, to: { x: 0.7, y: 0.4, zoom: 2.5 } };
    for (const progress of [0, 0.4, 1]) {
      const look = lookAt(camera, 70, progress, layout);
      const back = pointAt(layout, look, seenAt(layout, look, { x: 0.8, y: 0.35 }));
      expect(back.x).toBeCloseTo(0.8, 9);
      expect(back.y).toBeCloseTo(0.35, 9);
    }
  });
  it("clicks what was chosen, or the middle of the last frame", () => {
    const camera: Aimed = { move: "Aimed", from: rest, to: { x: 0.5, y: 0.5, zoom: 3 } };
    expect(spotOf(layout, { ...camera, spot: { x: 0.9, y: 0.2 } })).toEqual({ x: 0.9, y: 0.2 });
    const middle = middleOf(layout, camera.to);
    expect(spotOf(layout, camera).x).toBeCloseTo(middle.x, 9);
  });
  it("stays with a camera that is opened again, and comes along to the next one", () => {
    const film = sampleFilm(false);
    const aimed = film.shots[1].camera;
    expect(asAimed(aimed, 70)).toMatchObject({ spot: { x: 0.88, y: 0.38 }, pointer: true });
    expect(aimedCamera(film, film.shots[0])).toMatchObject({ move: "Aimed", pointer: true });
    const without = { ...film, shots: [film.shots[0]] };
    expect("pointer" in aimedCamera(without, without.shots[0])).toBe(false);
  });
});
