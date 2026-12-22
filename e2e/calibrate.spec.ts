// Only for one run: how close the estimates of the export window come.
import { mkdirSync, writeFileSync } from "node:fs";
import { expect, test } from "@playwright/test";

test("estimates against files", async ({ page }) => {
  test.setTimeout(420_000);
  const lines: string[] = [];
  await page.goto("/editor/");
  await expect(page.locator(".editor:not([data-booting])")).toBeVisible();
  await page.locator("body").press("ControlOrMeta+s");
  const dialog = page.getByRole("dialog", { name: "Export video" });
  for (const [format, names] of [
    ["MP4", ["Small", "Standard", "Smooth"]],
    ["WebM", ["Small", "Standard"]],
  ] as const)
    for (const name of names) {
      await dialog.getByRole("radio", { name: format }).check();
      await dialog.getByRole("radio", { name: new RegExp(name) }).check();
      const label = dialog.locator(".presets label").filter({ hasText: name });
      await expect(label.locator(".preset-cost")).toContainText("takes about", { timeout: 60_000 });
      const all = await dialog.locator(".preset-cost").allTextContents();
      const started = Date.now();
      const saving = page.waitForEvent("download", { timeout: 200_000 });
      await dialog.getByRole("button", { name: "Export video" }).click();
      await saving;
      await expect(dialog.getByText("Saved", { exact: true })).toBeVisible();
      lines.push(`${format} ${name}: said "${await Promise.resolve(all.join(" | "))}", was "${await dialog.locator(".export-run p").nth(1).textContent()}" in ${((Date.now() - started) / 1000).toFixed(1)} s`);
      await dialog.getByRole("button", { name: "Export another size" }).click();
    }
  mkdirSync("e2e/.report", { recursive: true });
  writeFileSync("e2e/.report/estimates.txt", lines.join("\n"));
});

test("what the home page shows first", async ({ page }) => {
  await page.setViewportSize({ width: 2000, height: 1240 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.locator(".shapes").scrollIntoViewIfNeeded();
  await page.waitForTimeout(1200);
  const pictures = await page.evaluate(() =>
    [".bay-screen canvas", ...[1, 2, 3, 4].map((at) => `.shapes-row > li:nth-child(${at}) canvas`)].map((name) => {
      const canvas = document.querySelector<HTMLCanvasElement>(name);
      return canvas ? { width: canvas.width, height: canvas.height, data: canvas.toDataURL("image/webp", 0.82) } : null;
    }),
  );
  mkdirSync("e2e/.shots", { recursive: true });
  ["hero", "16x9", "1x1", "4x5", "9x16"].forEach((name, at) => {
    const picture = pictures[at];
    if (!picture) throw new Error(`no ${name}`);
    writeFileSync(`e2e/.shots/first-${name}-${picture.width}x${picture.height}.webp`, Buffer.from(picture.data.split(",")[1], "base64"));
  });
});

test("a row of frames for the social card", async ({ page }) => {
  await page.setViewportSize({ width: 1200, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto("/");
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(1500);
  const { data, size } = await page.evaluate(() => {
    const lane = document.querySelector(".bay .tl-lane")?.getBoundingClientRect() ?? new DOMRect();
    const strips = [...document.querySelectorAll<HTMLCanvasElement>(".bay .tl-clips canvas")];
    const height = strips[0].getBoundingClientRect().height;
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(lane.width * 1.5);
    canvas.height = Math.round(height * 1.5);
    const c = canvas.getContext("2d");
    for (const strip of strips) {
      const box = strip.getBoundingClientRect();
      c?.drawImage(strip, (box.x - lane.x) * 1.5, 0, box.width * 1.5, height * 1.5);
    }
    return { data: canvas.toDataURL("image/webp", 0.8), size: `${canvas.width}x${canvas.height}` };
  });
  writeFileSync(`e2e/.shots/first-strip-${size}.webp`, Buffer.from(data.split(",")[1], "base64"));
});

test("a page that does not exist", async ({ page }) => {
  await page.goto("/nowhere/");
  await page.waitForTimeout(500);
  await page.screenshot({ path: "e2e/.shots/missing.jpg", type: "jpeg", quality: 80 });
  await page.setViewportSize({ width: 390, height: 844 });
  await page.waitForTimeout(200);
  await page.screenshot({ path: "e2e/.shots/missing-phone.jpg", type: "jpeg", quality: 80 });
});
