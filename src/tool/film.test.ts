import { expect, it } from "vitest";
import { cue, duration } from "./film";

const scenes = [{ duration: 3 }, { duration: 1 }, { duration: 4 }];
it("keeps boundaries and variable lengths frame-accurate", () => {
  expect(duration(scenes)).toBe(8);
  expect(cue(scenes, 3)).toEqual({ index: 1, progress: 0, elapsed: 0 });
  expect(cue(scenes, 6).progress).toBe(0.5);
  expect(cue(scenes, 8).progress).toBe(1);
  expect(cue(scenes, 60).progress).toBe(1);
  expect(cue(scenes, -1).progress).toBe(0);
});
it("rejects an empty sequence", () => {
  expect(() => cue([], 0)).toThrow();
});
