import { mkdirSync, writeFileSync } from "node:fs";
import { test } from "@playwright/test";

test("a row of frames for the social card", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  let tall = 838;
  for (let round = 0; round < 6; round += 1) {
    await page.setViewportSize({ width: 1200, height: tall });
    await page.goto("/");
    await page.waitForTimeout(1500);
    const height = await page.locator(".bay .tl-clips canvas").first().evaluate((canvas) => canvas.getBoundingClientRect().height);
    if (Math.abs(height - 116) < 2) break;
    tall -= Math.round(height - 116);
  }
  const { data, size } = await page.evaluate(() => {
    const lane = document.querySelector(".bay .tl-lane")?.getBoundingClientRect() ?? new DOMRect();
    const clips = [...document.querySelectorAll<HTMLElement>(".bay .tl-clip")];
    const height = clips[0].querySelector("canvas")?.getBoundingClientRect().height ?? 0;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(lane.width * 1.5);
    canvas.height = Math.round(height * 1.5);
    const c = canvas.getContext("2d");
    for (const clip of clips) {
      const strip = clip.querySelector("canvas");
      if (!strip || !c) continue;
      const box = clip.getBoundingClientRect();
      const place = strip.getBoundingClientRect();
      c.save();
      c.beginPath();
      c.rect((box.x - lane.x) * 1.5, 0, box.width * 1.5, canvas.height);
      c.clip();
      c.drawImage(strip, (place.x - lane.x) * 1.5, 0, place.width * 1.5, height * 1.5);
      c.restore();
    }
    return { data: canvas.toDataURL("image/webp", 0.84), size: `${canvas.width}x${canvas.height}` };
  });
  mkdirSync("e2e/.shots", { recursive: true });
  writeFileSync(`e2e/.shots/strip-${size}.webp`, Buffer.from(data.split(",")[1], "base64"));
});

test("films to be checked with another program", async ({ page }) => {
  test.setTimeout(240_000);
  mkdirSync("e2e/.shots", { recursive: true });
  for (const [kind, size, name] of [
    ["MP4", /Small/, "check-small.mp4"],
    ["WebM", /Small/, "check-small.webm"],
    ["MP4", /Smooth/, "check-smooth.mp4"],
  ] as const) {
    await page.goto("/editor/");
    await page.locator(".editor:not([data-booting])").waitFor();
    await page.getByRole("button", { name: "Export video" }).click();
    const dialog = page.getByRole("dialog", { name: "Export video" });
    await dialog.getByRole("radio", { name: kind }).check();
    await dialog.getByRole("radio", { name: size }).check();
    const saving = page.waitForEvent("download", { timeout: 200_000 });
    await dialog.getByRole("button", { name: "Export video" }).click();
    await (await saving).saveAs(`e2e/.shots/${name}`);
  }
});
