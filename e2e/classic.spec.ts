// The classic design keeps nothing but the language and the theme: a film lives as long as its page, or in a project file.
// So there is nothing to take over at the start. The file has to open here, and neither design may disturb the other.
// Runs with both designs behind the real web server.
import { readFileSync } from "node:fs";
import { expect, type Page, test } from "@playwright/test";
import { listen, open, stored } from "./both/steps";
import { png, wav } from "./samples";

const wall = (name: string, colour: [number, number, number]) => png(800, 500, () => [...colour, 255], name);
const red: [number, number, number] = [200, 30, 40];
const clips = (page: Page) => page.getByRole("list", { name: "Shots" }).getByRole("listitem");
const shoot = (page: Page, name: string) => page.screenshot({ path: `../.shots/classic-${name}.jpg`, type: "jpeg", quality: 82 });
/** The colour of a point of the film, in shares of its size. */
const colourAt = (page: Page, x: number, y: number) =>
  page.locator(".stage canvas").evaluate((element, at) => {
    const canvas = element as HTMLCanvasElement;
    return [...(canvas.getContext("2d")?.getImageData(Math.round(at.x * canvas.width), Math.round(at.y * canvas.height), 1, 1).data ?? [])].slice(0, 3);
  }, { x, y });

test("a film from the classic design goes on here by its project file", async ({ page }) => {
  const faults = listen(page);
  // Made in the classic design: two pictures, words, a camera, a look of its own, and music.
  await open(page, "/editor/", "classic");
  const [pictures] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Import screenshots" }).click()]);
  await pictures.setFiles([wall("red wall.png", red), wall("blue wall.png", [20, 60, 200])]);
  await expect(page.locator(".cut-films button")).toHaveCount(2);
  await page.getByLabel("Headline").fill("Two walls");
  await page.getByRole("combobox", { name: "Camera" }).selectOption("Static");
  await page.getByRole("button", { name: "9:16" }).click();
  await page.getByLabel("Brand line").fill("Walls and more");
  await page.getByRole("combobox", { name: "Transition" }).selectOption("Cut");
  const [music] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Add music" }).click()]);
  await music.setFiles({ ...wav(3), name: "hum.wav" });
  await expect(page.getByText("hum.wav")).toBeVisible();
  await shoot(page, "1-made");
  const [saving] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Save project" }).click()]);
  expect(saving.suggestedFilename()).toBe("motionforge-film.motionforge");
  const file = readFileSync(await saving.path());

  // Here it opens with everything that is in it.
  await open(page, "/editor/", "new");
  await expect(page.locator(".editor:not([data-booting])")).toBeVisible();
  await page.getByRole("tab", { name: "Film" }).click();
  const [chooser] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: "Open project" }).click()]);
  await chooser.setFiles({ name: "motionforge-film.motionforge", mimeType: "application/octet-stream", buffer: file });
  await expect(clips(page)).toHaveCount(2);
  await expect(clips(page).first()).toContainText("red wall.png");
  await expect(clips(page).last()).toContainText("blue wall.png");
  await expect(page.locator(".tl-head")).toHaveAttribute("aria-valuemax", "8");
  await expect(page.getByRole("radio", { name: "9:16" })).toBeChecked();
  await expect(page.getByLabel("Brand line")).toHaveValue("Walls and more");
  await page.locator("body").press("Home");
  await expect.poll(async () => Math.max(...(await colourAt(page, 0.5, 0.6)).map((value, at) => Math.abs(value - red[at])))).toBeLessThan(6);
  await page.getByRole("tab", { name: "Text" }).click();
  await expect(page.getByLabel("Headline", { exact: true })).toHaveValue("Two walls");
  await page.getByRole("tab", { name: "Sound" }).click();
  await expect(page.locator(".panel")).toContainText("hum.wav");
  await shoot(page, "2-opened");
  expect(faults).toEqual([]);
});

test("each design leaves the film of the other one alone", async ({ page }) => {
  const faults = listen(page);
  await open(page, "/editor/", "new");
  await expect(page.locator(".editor:not([data-booting])")).toBeVisible();
  await page.getByLabel("Headline", { exact: true }).fill("Made in the new design");
  await expect(page.locator(".bar-state")).toHaveAttribute("data-state", "saved");

  // The classic design stores nothing of a film, not after a moment and not after a while. That is why its button opens a tab of its own.
  await open(page, "/editor/", "classic");
  const headline = page.getByLabel("Headline");
  const first = await headline.inputValue();
  await headline.fill("Left at once");
  await page.waitForTimeout(100);
  await page.goto("/");
  await open(page, "/editor/", "classic");
  await expect(headline).toHaveValue(first);
  await headline.fill("Left after a while");
  await page.waitForTimeout(2500);
  expect(await stored(page)).toEqual({});
  await page.reload();
  await expect(headline).toHaveValue(first);

  // Whoever comes back finds the film as it was, and no message about it.
  await open(page, "/editor/", "new");
  await expect(page.getByLabel("Headline", { exact: true })).toHaveValue("Made in the new design");
  await expect(page.locator(".k-toast")).toHaveCount(0);
  expect(faults).toEqual([]);
});
