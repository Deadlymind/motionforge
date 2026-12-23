import { expect, it } from "vitest";
import { type Film, historyWith, pack, unpack } from "./project";

const film: Film = {
  active: 0,
  format: "4:5",
  audio: null,
  look: {
    frame: "Plain", theme: "Moss", transition: "Slide",
    movement: 45, brand: "こんにちは", blendTime: 0.3,
  },
  scenes: [{
    sample: 2, motion: "Static", duration: 2.5, name: "Test", headline: "🎞️",
  }],
};

it("round-trips UTF-8 titles, timing, and film layout", async () => {
  expect(await unpack(pack(film))).toEqual(film);
});

it("rejects damaged, over-capacity and inconsistent projects", async () => {
  const valid = pack(film);
  await expect(unpack(valid.slice(0, -1))).rejects.toThrow();
  await expect(unpack(new Blob([valid, "tail"]))).rejects.toThrow();
  await expect(unpack(pack({ ...film, active: 1 }))).rejects.toThrow();
  await expect(unpack(pack({ ...film, scenes: Array(17).fill(film.scenes[0]) }))).rejects.toThrow();
  await expect(unpack(pack({ ...film, scenes: [{ ...film.scenes[0], duration: 0 }] }))).rejects.toThrow();
  await expect(unpack(pack({ ...film, scenes: [{ ...film.scenes[0], sample: 3 }] }))).rejects.toThrow();
});

it("shares duplicate image assets across scenes", async () => {
  const file = new File(["pixels"], "a.png", { type: "image/png" });
  const shot = { ...film.scenes[0], sample: undefined, file };
  const packed = pack({ ...film, scenes: [shot, shot] });
  const size = new DataView(await packed.slice(0, 4).arrayBuffer()).getUint32(0);
  expect(await packed.slice(size + 4).text()).toBe("pixels");
});

it("retains recent edits and prunes older decoded assets under memory pressure", () => {
  expect(historyWith(Array(50).fill(film), film, film)).toHaveLength(40);
  const large = { ...film, scenes: Array.from({ length: 5 }, () => ({
    ...film.scenes[0], source: { width: 2560, height: 2560 } as HTMLCanvasElement,
  })) };
  expect(historyWith([large], film, film)).toEqual([film]);
  expect(historyWith([large], large, large)).toHaveLength(2);
});
