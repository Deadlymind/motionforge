// The home page shows a picture of the first frame until the browser has
// painted the film itself. This test checks that the two look alike, and puts
// new pictures next to the screenshots in e2e/.shots. When the sample film has
// changed, copy them to public/film.
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

const shapes = [
  { name: "first-16x9", canvas: ".bay-screen canvas", width: 1280, height: 720 },
  { name: "first-1x1", canvas: ".shapes-row > li:nth-child(2) canvas", width: 560, height: 560 },
  { name: "first-4x5", canvas: ".shapes-row > li:nth-child(3) canvas", width: 460, height: 575 },
  { name: "first-9x16", canvas: ".shapes-row > li:nth-child(4) canvas", width: 340, height: 604 },
];

test.use({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 2 });

test("the stand-ins on the home page look like the film", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.locator(".shapes-row").scrollIntoViewIfNeeded();
  await page.waitForTimeout(1500);
  mkdirSync("e2e/.shots", { recursive: true });
  for (const { name, canvas, width, height } of shapes) {
    const { file, distance } = await page.locator(canvas).evaluate(
      async (element, { name, width, height }) => {
        const small = document.createElement("canvas");
        const paint = (source: CanvasImageSource, wide: number, tall: number) => {
          small.width = wide;
          small.height = tall;
          const c = small.getContext("2d");
          if (!c) throw new Error("no canvas");
          c.imageSmoothingQuality = "high";
          c.drawImage(source, 0, 0, wide, tall);
          return c.getImageData(0, 0, wide, tall).data;
        };
        paint(element as HTMLCanvasElement, width, height);
        const file = small.toDataURL("image/webp", 0.8);
        const [wide, tall] = [80, Math.round((80 * height) / width)];
        const now = paint(element as HTMLCanvasElement, wide, tall);
        const picture = new Image();
        picture.src = `/film/${name}.webp`;
        const known = await picture.decode().then(
          () => paint(picture, wide, tall),
          () => null,
        );
        return { file, distance: known ? now.reduce((sum, value, at) => sum + Math.abs(value - known[at]), 0) / now.length : null };
      },
      { name, width, height },
    );
    writeFileSync(`e2e/.shots/${name}.webp`, Buffer.from(file.split(",")[1], "base64"));
    expect.soft(distance, `${name} exists`).not.toBeNull();
    expect.soft(distance ?? 0, `${name} looks like the film`).toBeLessThan(5);
  }
});
