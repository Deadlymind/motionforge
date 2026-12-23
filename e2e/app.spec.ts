// The main ways through MotionForge: the film on the home page, a film of
// one's own in the editor, and the video that comes out.
import { readFileSync } from "node:fs";
import AxeBuilder from "@axe-core/playwright";
import { type Download, expect, type Page, test } from "@playwright/test";
import { png, wav } from "./samples";
import { overflow, settle, shoot, sizes, watch } from "./site";

const time = (page: Page) => page.locator(".time span").first();
const seconds = async (page: Page): Promise<number> => {
  const [minutes, rest] = ((await time(page).textContent()) ?? "0:0").split(":");
  return Number(minutes) * 60 + Number(rest);
};
/** The colour of a point of the film, in shares of its size. */
const colourAt = (page: Page, canvas: string, x: number, y: number): Promise<number[]> =>
  page.locator(canvas).evaluate((element, at) => [...((element as HTMLCanvasElement).getContext("2d")?.getImageData(Math.round(at.x * (element as HTMLCanvasElement).width), Math.round(at.y * (element as HTMLCanvasElement).height), 1, 1).data ?? [])].slice(0, 3), { x, y });
const near = (a: readonly number[], b: readonly number[], within = 14) => a.every((value, index) => Math.abs(value - b[index]) <= within);
const tangerine = [255, 138, 31];
const teal = [88, 172, 168];

/** The whole of a website in one picture: a band at the top, lines of text, a band at the end. */
const website = (height: number) =>
  png(
    1366,
    height,
    (x, y) => {
      if (y < 880) return [30, 90, 160, 255];
      if (y > height - 880) return [150, 40, 60, 255];
      return y % 56 < 16 && x > 150 && x < 1220 - (Math.floor(y / 56) % 5) * 110 ? [70, 72, 78, 255] : [244, 243, 238, 255];
    },
    "website.png",
  );
const itsTop = [30, 90, 160];
const itsEnd = [150, 40, 60];

/** Eight seconds of clicks at 150 beats a minute, as a WAV file. */
const clicks = () => {
  const rate = 22_050;
  const sound = wav(8, 1, rate);
  for (let index = 0; index < rate * 8; index += 1) {
    const since = (index / rate) % 0.4;
    sound.buffer.writeInt16LE(Math.round((since < 0.03 ? Math.sin(index * 1.7) * Math.cos(index * 0.31) * 26_000 * (1 - since / 0.03) : 0)), 44 + index * 2);
  }
  return { ...sound, name: "clicks.wav" };
};

const openEditor = async (page: Page) => {
  await page.goto("/editor/");
  await expect(page.locator(".editor:not([data-booting])")).toBeVisible();
  await settle(page, 400);
};
const clips = (page: Page) => page.getByRole("list", { name: "Shots" }).getByRole("listitem");
const bytesOf = async (download: Download): Promise<Buffer> => readFileSync(await download.path());
/** Plays a video file in the page and reads its size, its length and the colour of one point at one time. */
const look = (page: Page, file: Buffer, type: string, at: number, x: number, y: number) =>
  page.evaluate(
    async ({ data, type, at, x, y }) => {
      const video = document.createElement("video");
      video.muted = true;
      const address = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))], { type }));
      video.src = address;
      await new Promise((resolve, reject) => {
        video.onloadeddata = resolve;
        video.onerror = () => reject(new Error(`the video does not play: ${video.error?.message}`));
      });
      video.currentTime = at;
      await new Promise((resolve) => {
        video.onseeked = resolve;
      });
      const canvas = document.createElement("canvas");
      canvas.width = video.videoWidth;
      canvas.height = video.videoHeight;
      const c = canvas.getContext("2d");
      const read = () => {
        c?.drawImage(video, 0, 0);
        return [...(c?.getImageData(Math.round(x * canvas.width), Math.round(y * canvas.height), 1, 1).data ?? [])];
      };
      // On a busy machine the picture can come a moment after the jump. Until then nothing is drawn, which is not the same as black.
      let point = read();
      for (let left = 30; !point[3] && left; left -= 1) {
        await new Promise((resolve) => setTimeout(resolve, 100));
        point = read();
      }
      if (!point[3]) throw new Error(`the video shows no picture at ${at} s of ${video.duration} s`);
      const colour = point.slice(0, 3);
      const seen = { width: video.videoWidth, height: video.videoHeight, length: video.duration, colour };
      video.removeAttribute("src");
      video.load();
      URL.revokeObjectURL(address);
      return seen;
    },
    { data: file.toString("base64"), type, at, x, y },
  );

type Moment = { time: number; picture: string };
/** Puts frames of a video over what the preview showed at the same moments: the mean difference, and the share of pixels that are quite different. */
const compare = (page: Page, file: Buffer, type: string, moments: Moment[]) =>
  page.evaluate(
    async ({ data, type, moments }) => {
      const video = document.createElement("video");
      video.muted = true;
      const address = URL.createObjectURL(new Blob([Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0))], { type }));
      video.src = address;
      await new Promise((resolve, reject) => {
        video.onloadeddata = resolve;
        video.onerror = () => reject(new Error(`the video does not play: ${video.error?.message}`));
      });
      const found: { time: number; mean: number; far: number }[] = [];
      for (const { time, picture } of moments) {
        const image = new Image();
        image.src = picture;
        await image.decode();
        const there = new Promise((resolve) => {
          video.onseeked = resolve;
        });
        video.currentTime = time + 0.005;
        await there;
        const [one, two] = [image, video].map((source) => {
          const canvas = document.createElement("canvas");
          canvas.width = image.width;
          canvas.height = image.height;
          const c = canvas.getContext("2d");
          c?.drawImage(source, 0, 0, canvas.width, canvas.height);
          return c?.getImageData(0, 0, canvas.width, canvas.height).data ?? new Uint8ClampedArray();
        });
        let sum = 0;
        let far = 0;
        for (let at = 0; at < one.length; at += 4) {
          const off = (Math.abs(one[at] - two[at]) + Math.abs(one[at + 1] - two[at + 1]) + Math.abs(one[at + 2] - two[at + 2])) / 3;
          sum += off;
          if (off > 40) far += 1;
        }
        found.push({ time, mean: (4 * sum) / one.length, far: (4 * far) / one.length });
      }
      const { duration: length } = video;
      URL.revokeObjectURL(address);
      return { length, found };
    },
    { data: file.toString("base64"), type, moments },
  );

/** What a browser does that runs out of space: the film is still there, its files are not. */
const loseFiles = (page: Page) =>
  page.evaluate(
    () =>
      new Promise<number>((resolve, reject) => {
        const opening = indexedDB.open("loadout", 1);
        opening.onerror = () => reject(opening.error);
        opening.onsuccess = () => {
          const transaction = opening.result.transaction("drafts", "readwrite");
          const store = transaction.objectStore("drafts");
          const keys = store.getAllKeys();
          let count = 0;
          keys.onsuccess = () => {
            for (const key of keys.result) {
              if (!String(key).startsWith("media:")) continue;
              store.delete(key);
              count += 1;
            }
          };
          transaction.oncomplete = () => {
            opening.result.close();
            resolve(count);
          };
        };
      }),
  );

test.describe("the film on the home page", () => {
  test("runs by itself and follows the mouse", async ({ page }) => {
    const problems = watch(page);
    await page.goto("/");
    await settle(page, 600);
    await expect.poll(() => seconds(page)).toBeGreaterThan(0.2);
    const lane = await page.locator(".bay .tl-lane").boundingBox();
    if (!lane) throw new Error("no timeline");
    // Over the second shot, which has another colour.
    await page.mouse.move(lane.x + lane.width * (3.8 / 16), lane.y + 90);
    await expect.poll(async () => near(await colourAt(page, ".bay-screen canvas", 0.02, 0.97), teal)).toBe(true);
    const stopped = await seconds(page);
    expect(stopped).toBeCloseTo(3.8, 0);
    await page.waitForTimeout(300);
    expect(await seconds(page)).toBe(stopped);
    await shoot(page, "home-aim");
    await page.mouse.move(lane.x + lane.width * (12.3 / 16), lane.y + 90);
    await page.waitForTimeout(150);
    await shoot(page, "home-shape");
    // Away from the timeline it runs on.
    await page.mouse.move(lane.x + 300, 20);
    await expect.poll(() => seconds(page)).toBeGreaterThan(12.5);
    expect(problems).toEqual([]);
  });

  test("works with the keyboard alone, and goes along to the editor", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await settle(page);
    expect(await seconds(page)).toBe(0);
    await page.locator("body").press("Shift+ArrowRight");
    await page.locator("body").press("Shift+ArrowRight");
    await page.locator("body").press("Shift+ArrowRight");
    await page.locator("body").press("ArrowRight");
    await expect.poll(() => seconds(page)).toBeCloseTo(3.1, 1);
    await expect(page.locator(".bay-parts [data-current]")).toContainText("Click any spot");
    await page.locator("body").press("Space");
    await expect(page.getByRole("button", { name: "Pause", exact: true }).first()).toBeVisible();
    await page.locator("body").press("Space");

    const headline = page.getByLabel("Headline", { exact: true });
    await headline.focus();
    await headline.fill("Point at the hole in the umbrella");
    await expect(page.locator(".bay .tl-headlines [data-current]")).toHaveText("Point at the hole in the umbrella");
    await shoot(page, "home-headline");
    const link = page.getByRole("link", { name: "Open this film in the editor" });
    await link.focus();
    await page.keyboard.press("Enter");
    await page.waitForURL("**/editor/");
    await expect(page.getByLabel("Headline", { exact: true })).toHaveValue("Point at the hole in the umbrella");
    await expect(clips(page)).toHaveCount(9);
  });

  test("points the camera where someone clicks", async ({ page }) => {
    const problems = watch(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await settle(page, 400);
    const screen = await page.locator(".bay-screen canvas").boundingBox();
    if (!screen) throw new Error("no screen");
    // The headline of the film leads to the field in which it can be changed.
    await page.mouse.click(screen.x + screen.width / 2, screen.y + screen.height * 0.14);
    await expect(page.getByLabel("Headline", { exact: true })).toBeFocused();
    // The yellow card gets so large that it reaches the lower edge of the frame.
    const yellow = [255, 207, 51];
    expect(near(await colourAt(page, ".bay-screen canvas", 0.68, 0.93), yellow, 12)).toBe(false);
    await page.mouse.click(screen.x + screen.width * 0.7, screen.y + screen.height * 0.5);
    await expect.poll(async () => near(await colourAt(page, ".bay-screen canvas", 0.68, 0.93), yellow, 12)).toBe(true);
    await shoot(page, "home-pointed");
    await page.getByRole("link", { name: "Open this film in the editor" }).click();
    await page.waitForURL("**/editor/");
    await expect(page.locator(".editor:not([data-booting])")).toBeVisible();
    await page.getByRole("tab", { name: "Camera" }).click();
    await expect(page.getByRole("radio", { name: "Aim" })).toBeChecked();
    await expect(page.getByRole("checkbox", { name: "A pointer goes to the spot and clicks" })).toBeChecked();
    expect(problems).toEqual([]);
  });

  test("takes one's own screenshots", async ({ page }) => {
    const problems = watch(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/");
    await settle(page);
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Use my screenshots" }).click();
    await (await chooser).setFiles([png(800, 500, () => [20, 60, 200, 255], "blue.png"), png(800, 500, () => [200, 30, 40, 255], "red.png")]);
    await expect(page.getByText("Your screenshots are in the film.")).toBeVisible();
    await expect.poll(async () => near(await colourAt(page, ".bay-screen canvas", 0.5, 0.7), [20, 60, 200], 6)).toBe(true);
    await shoot(page, "home-own-pictures");
    // A long one scrolls. The first shot lasts two and a half seconds.
    const again = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Use my screenshots" }).click();
    await (await again).setFiles([website(4000)]);
    await expect.poll(async () => near(await colourAt(page, ".bay-screen canvas", 0.5, 0.7), itsTop, 6)).toBe(true);
    for (const key of ["Shift+ArrowRight", "Shift+ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight", "ArrowRight"]) await page.locator("body").press(key);
    await expect.poll(async () => near(await colourAt(page, ".bay-screen canvas", 0.5, 0.7), itsEnd, 6)).toBe(true);
    // The pictures can be taken back, and what was written since then stays.
    await page.getByLabel("Headline", { exact: true }).fill("Written later");
    await page.locator(".k-toasts").getByRole("button", { name: "Undo" }).last().click();
    await expect.poll(async () => near(await colourAt(page, ".bay-screen canvas", 0.5, 0.7), [20, 60, 200], 6)).toBe(true);
    await expect(page.getByLabel("Headline", { exact: true })).toHaveValue("Written later");
    await page.getByRole("link", { name: "Open this film in the editor" }).click();
    await page.waitForURL("**/editor/");
    await expect(clips(page).first()).toContainText("blue.png");
    await settle(page, 600);
    await expect.poll(async () => near(await colourAt(page, ".stage canvas", 0.5, 0.7), [20, 60, 200], 6)).toBe(true);
    expect(problems).toEqual([]);
  });

  test("goes along to the editor without taking the place of the last film", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openEditor(page);
    await page.getByRole("button", { name: "Duplicate", exact: true }).click();
    await expect(clips(page)).toHaveCount(10);
    await expect(page.locator(".bar-state")).toHaveAttribute("data-state", "saved");
    await page.goto("/");
    await settle(page);
    await expect(page.getByRole("link", { name: "Continue your last film" })).toBeVisible();
    await page.getByRole("link", { name: "Open this film in the editor" }).click();
    await page.waitForURL("**/editor/");
    await expect(clips(page)).toHaveCount(9);
    await expect(page.getByText("The film from the home page is open.")).toBeVisible();
    await expect(page.locator(".bar-state")).toHaveAttribute("data-state", "sample");
    // Longer than the editor waits before it keeps a film. Nothing has been changed, so there is nothing to keep.
    await page.waitForTimeout(1300);
    await openEditor(page);
    await expect(clips(page)).toHaveCount(10);
    // A changed film does take its place, and the way back is one click.
    await page.goto("/");
    await settle(page);
    await page.getByLabel("Headline", { exact: true }).fill("Something else");
    await page.getByRole("link", { name: "Open this film in the editor" }).click();
    await page.waitForURL("**/editor/");
    await expect(page.getByLabel("Headline", { exact: true })).toHaveValue("Something else");
    await page.getByRole("button", { name: "Back to my last film" }).click();
    await expect(clips(page)).toHaveCount(10);
  });

  test("shows its sections at work", async ({ page }) => {
    await page.goto("/");
    await settle(page);
    const beat = page.locator(".beat");
    await beat.scrollIntoViewIfNeeded();
    await expect(beat.locator(".beat-facts")).toContainText("0 of 11 cuts on a beat");
    await shoot(page, "home-beat-before");
    await beat.getByRole("button", { name: "On the beat" }).click();
    await expect(beat.locator(".beat-facts")).toContainText("11 of 11 cuts on a beat");
    await page.waitForTimeout(450);
    await shoot(page, "home-beat-after");
    const chooser = page.waitForEvent("filechooser");
    await beat.getByRole("button", { name: "Try your own music" }).click();
    await (await chooser).setFiles([wav(3)]);
    await expect(page.getByText("No steady beat was found in this track.")).toBeVisible();

    const strip = page.getByRole("button", { name: "Slide", exact: true });
    await strip.scrollIntoViewIfNeeded();
    await strip.hover();
    await expect(strip).toHaveAttribute("aria-pressed", "true");
    await page.waitForTimeout(500);
    await shoot(page, "home-moves");
    await expect(page.locator(".delivery dd li").first()).toContainText("pixels, with");
    await page.getByRole("button", { name: "Stories" }).click();
    await page.waitForURL("**/editor/");
    await settle(page, 700);
    await shoot(page, "editor-tall");
    await page.getByRole("tab", { name: "Film" }).click();
    await expect(page.getByRole("radio", { name: "9:16" })).toBeChecked();
  });
});

test.describe("the editor", () => {
  test("changes, takes back and brings back", async ({ page }) => {
    const problems = watch(page);
    await openEditor(page);
    await expect(clips(page)).toHaveCount(9);
    await page.getByRole("button", { name: "Next shot" }).click();
    const headline = page.getByLabel("Headline", { exact: true });
    await expect(headline).toHaveValue("Aim the camera");
    await headline.fill("Look here");
    await expect(page.locator(".tl-headlines [data-current]")).toHaveText("Look here");
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect(headline).toHaveValue("Aim the camera");
    await page.getByRole("button", { name: "Redo", exact: true }).click();
    await expect(headline).toHaveValue("Look here");

    await page.getByRole("button", { name: "Duplicate", exact: true }).click();
    await expect(clips(page)).toHaveCount(10);
    await page.locator("body").press("Delete");
    await expect(clips(page)).toHaveCount(9);
    await page.locator("body").press("ControlOrMeta+z");
    await page.locator("body").press("ControlOrMeta+z");
    await expect(clips(page)).toHaveCount(9);
    await page.locator("body").press("ControlOrMeta+Shift+z");
    await expect(clips(page)).toHaveCount(10);

    // Split where the playhead is, and the film stays as long as it was.
    const before = await page.locator(".deck .time small").textContent();
    await page.getByRole("button", { name: "Split", exact: true }).click();
    await expect(clips(page)).toHaveCount(11);
    expect(await page.locator(".deck .time small").textContent()).toBe(before);
    for (const tab of ["Camera", "Shot", "Film", "Sound"]) {
      await page.getByRole("tab", { name: tab }).click();
      await page.waitForTimeout(250);
      await shoot(page, `editor-${tab.toLowerCase()}`);
    }
    // In the panel the keyboard belongs to its fields: Space ticks instead of playing, and Delete deletes no shot.
    const fade = page.getByRole("checkbox", { name: "Fade out at the end" });
    await fade.focus();
    await page.keyboard.press("Space");
    await expect(fade).not.toBeChecked();
    await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible();
    await page.keyboard.press("Delete");
    await expect(clips(page)).toHaveCount(11);
    expect(problems).toEqual([]);
  });

  test("trims a clip with the mouse, on the beat, and with the keyboard", async ({ page }) => {
    await openEditor(page);
    const edge = page.getByRole("slider", { name: "End of shot 1", exact: true });
    await expect(edge).toHaveAttribute("aria-valuenow", "2.5");
    const box = await edge.boundingBox();
    const lane = await page.locator(".tl-lane").boundingBox();
    if (!box || !lane) throw new Error("no timeline");
    const second = lane.width / 16;
    await page.mouse.move(box.x + box.width / 2, box.y + 60);
    await page.mouse.down();
    // Not quite on the beat: the edge jumps there.
    await page.mouse.move(box.x + box.width / 2 + second * 0.46, box.y + 60, { steps: 6 });
    await shoot(page, "editor-trim");
    await page.mouse.up();
    const caught = Number(await edge.getAttribute("aria-valuenow"));
    expect(Math.abs(caught - 3)).toBeLessThan(0.02);
    await edge.focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(async () => Number(await edge.getAttribute("aria-valuenow"))).toBeCloseTo(caught + 0.1, 2);
    await page.keyboard.press("Shift+ArrowLeft");
    const now = async (one = edge) => Number(await one.getAttribute("aria-valuenow"));
    await expect.poll(now).toBeCloseTo(caught - 0.9, 2);
    // A key held down is one step back, however often it repeats.
    await page.waitForTimeout(1000);
    for (let press = 0; press < 5; press += 1) await page.keyboard.press("ArrowRight");
    await expect.poll(now).toBeCloseTo(caught - 0.4, 2);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(now).toBeCloseTo(caught - 0.9, 2);
    // With Alt only the cut moves: what the first shot gets, the second one gives.
    const following = page.getByRole("slider", { name: "End of shot 2", exact: true });
    const whole = await now(following);
    await page.keyboard.press("Alt+Shift+ArrowRight");
    await expect.poll(now).toBeCloseTo(caught + 0.1, 2);
    expect(await now(following)).toBeCloseTo(whole - 1, 2);
    await page.keyboard.press("ControlOrMeta+z");
    await expect.poll(now).toBeCloseTo(caught - 0.9, 2);
    // Escape gives up a drag, and letting go changes nothing any more.
    const grip = await edge.boundingBox();
    if (!grip) throw new Error("no edge");
    await page.mouse.move(grip.x + grip.width / 2, grip.y + 60);
    await page.mouse.down();
    await page.mouse.move(grip.x + grip.width / 2 + second, grip.y + 60, { steps: 4 });
    expect(await now()).toBeGreaterThan(caught - 0.3);
    await page.keyboard.press("Escape");
    await expect.poll(now).toBeCloseTo(caught - 0.9, 2);
    await page.mouse.move(grip.x + grip.width / 2 + second * 2, grip.y + 60);
    await page.mouse.up();
    expect(await now()).toBeCloseTo(caught - 0.9, 2);
    // One click puts everything back on the beat.
    await page.getByRole("button", { name: "Fit cuts to the beat" }).click();
    const message = page.getByText("All 8 cuts are on the beat.");
    await expect(message).toBeVisible();
    const fitted = Number(await edge.getAttribute("aria-valuenow"));
    expect(Math.abs(fitted * 2 - Math.round(fitted * 2))).toBeLessThan(0.03);
    // The message takes back exactly that, and is gone as soon as something else has happened.
    await page.locator(".k-toasts").getByRole("button", { name: "Undo" }).click();
    await expect.poll(async () => Number(await edge.getAttribute("aria-valuenow"))).toBeCloseTo(caught - 0.9, 2);
    await page.getByRole("button", { name: "Fit cuts to the beat" }).click();
    await expect(message).toBeVisible();
    await page.getByRole("button", { name: "Duplicate", exact: true }).click();
    await expect(clips(page)).toHaveCount(10);
    await expect(message).toBeHidden();
  });

  test("aims the camera at a point of the picture", async ({ page }) => {
    const problems = watch(page);
    await openEditor(page);
    await page.getByRole("tab", { name: "Camera" }).click();
    const stage = await page.locator(".stage-frame").boundingBox();
    if (!stage) throw new Error("no stage");
    await page.mouse.click(stage.x + stage.width * 0.48, stage.y + stage.height * 0.62);
    const end = page.getByRole("slider", { name: "End of the camera move" });
    await expect(end).toBeVisible();
    await expect(page.getByRole("slider", { name: "Start of the camera move" })).toHaveAttribute("aria-valuenow", "1");
    await expect(end).toHaveAttribute("aria-valuenow", "2.2");
    await page.waitForTimeout(200);
    await shoot(page, "editor-aim");
    const at = async () => (await end.boundingBox()) ?? { x: 0, y: 0, width: 0, height: 0 };
    const first = await at();
    // The frame is around the point that was clicked.
    expect(Math.abs(first.x + first.width / 2 - (stage.x + stage.width * 0.48))).toBeLessThan(12);
    // In the middle stands the pointer, so the frame is taken beside it.
    const pointer = page.getByRole("slider", { name: "Where the pointer clicks" });
    const tip = async () => {
      const { x, y } = (await pointer.boundingBox()) ?? { x: 0, y: 0 };
      return { x: x + 14, y: y + 12 };
    };
    const before = await tip();
    expect(Math.abs(before.x - (stage.x + stage.width * 0.48))).toBeLessThan(3);
    expect(Math.abs(before.y - (stage.y + stage.height * 0.62))).toBeLessThan(3);
    await page.mouse.move(first.x + first.width * 0.25, first.y + first.height * 0.75);
    await page.mouse.down();
    await page.mouse.move(first.x + first.width * 0.25 + 30, first.y + first.height * 0.75 + 10, { steps: 5 });
    await page.mouse.up();
    expect(Math.abs((await at()).x - first.x - 30)).toBeLessThan(3);
    // What it clicks comes along, and can be put somewhere else.
    expect(Math.abs((await tip()).x - before.x - 30)).toBeLessThan(3);
    await page.mouse.move(before.x + 34, before.y + 16);
    await page.mouse.down();
    await page.mouse.move(before.x + 4, before.y - 24, { steps: 5 });
    await page.mouse.up();
    expect(Math.abs((await tip()).x - before.x)).toBeLessThan(3);
    expect(Math.abs((await at()).x - first.x - 30)).toBeLessThan(3);
    await end.focus();
    await page.keyboard.press("+");
    await expect.poll(async () => Number(await end.getAttribute("aria-valuenow"))).toBeGreaterThan(2.3);
    const { x } = await at();
    await page.keyboard.press("Shift+ArrowLeft");
    await expect.poll(async () => (await at()).x).toBeLessThan(x);
    // Escape puts the frames away. Someone with the keyboard gets them back ready to move.
    await page.keyboard.press("Escape");
    await expect(end).toBeHidden();
    await expect(page.getByRole("tab", { name: "Camera" })).toBeFocused();
    await page.getByRole("button", { name: "Move the frames" }).focus();
    await page.keyboard.press("Enter");
    await expect(end).toBeFocused();
    await page.getByRole("button", { name: "Play the move" }).click();
    await expect(end).toBeHidden();
    // It plays this shot and stops in it.
    await expect(page.getByRole("button", { name: "Play", exact: true })).toBeVisible({ timeout: 8000 });
    expect(await seconds(page)).toBeCloseTo(2.4, 0);
    await shoot(page, "editor-aimed");
    // The pointer is part of the film, and can be left out.
    const picture = () => page.locator(".stage canvas").evaluate((element) => (element as HTMLCanvasElement).toDataURL());
    const clicked = await picture();
    const choice = page.getByRole("checkbox", { name: "A pointer goes to the spot and clicks" });
    await expect(choice).toBeChecked();
    await choice.uncheck();
    await expect.poll(picture).not.toBe(clicked);
    await page.locator("body").press("ControlOrMeta+z");
    await expect(choice).toBeChecked();
    await expect.poll(picture).toBe(clicked);
    expect(problems).toEqual([]);
  });

  test("a key pressed right after a click counts for the shot that was clicked", async ({ page }) => {
    await openEditor(page);
    // Both before the next picture, as on a computer that is busy.
    await page.evaluate(async () => {
      const clip = document.querySelectorAll(".tl-clip")[7];
      const { left, top, width } = clip.getBoundingClientRect();
      clip.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1, clientX: left + width / 2, clientY: top + 6 }));
      for (let turn = 0; turn < 50; turn += 1) await null;
      document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "Delete", code: "Delete", bubbles: true }));
    });
    await expect(clips(page)).toHaveCount(8);
    await expect(page.locator(".tl-headlines li")).toHaveText(["Drop in your screenshots", "Aim the camera", "Cut on the beat", "Write on the film", "Nothing is uploaded"]);
  });

  test("lists every key, and runs a command from the palette on the film as it stands", async ({ page }) => {
    await openEditor(page);
    await page.locator("body").press("?");
    const sheet = page.getByRole("dialog", { name: "Keyboard shortcuts" });
    // Also of what cannot be done at the moment, and of the parts that listen by themselves.
    for (const name of ["Undo", "Previous shot", "Finish aiming", "Move only the cut", "Move the frame"]) await expect(sheet.getByText(name, { exact: true })).toBeVisible();
    await settle(page, 300);
    await shoot(page, "editor-keys");
    await page.keyboard.press("Escape");
    const headline = page.getByLabel("Headline", { exact: true });
    await clips(page).nth(6).locator(".tl-clip").click();
    await headline.fill("Written first");
    await clips(page).nth(7).locator(".tl-clip").click();
    await headline.fill("Written after that");
    await page.keyboard.press("ControlOrMeta+k");
    await page.getByRole("combobox", { name: "Search or run a command" }).fill("Duplicate");
    await page.keyboard.press("Enter");
    await expect(clips(page)).toHaveCount(10);
    await expect(page.locator(".tl-headlines li").nth(3)).toHaveText("Written first");
    await expect(page.locator(".tl-headlines li").nth(4)).toHaveText("Written after that");
    await expect(headline).toHaveValue("Written after that");
  });

  test("cuts by ear while the film plays", async ({ page }) => {
    await openEditor(page);
    const edge = page.getByRole("slider", { name: "End of shot 1", exact: true });
    const length = async () => Number(await edge.getAttribute("aria-valuenow"));
    await page.locator("body").press("Space");
    await expect.poll(() => seconds(page), { intervals: [40] }).toBeGreaterThan(1.1);
    await page.locator("body").press("c");
    // The shot ends on the beat next to the key press, and the film plays on.
    await expect.poll(length).toBeLessThan(2.4);
    const cut = await length();
    expect(Math.abs(cut * 2 - Math.round(cut * 2))).toBeLessThan(0.03);
    await expect(page.getByRole("button", { name: "Pause", exact: true })).toBeVisible();
    await expect.poll(() => seconds(page)).toBeGreaterThan(cut + 0.4);
    await page.locator("body").press("Space");
    await page.locator("body").press("ControlOrMeta+z");
    await expect.poll(length).toBe(2.5);
  });

  test("makes a film of one's own and finds it again after a reload", async ({ page }) => {
    const problems = watch(page);
    await openEditor(page);
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Add screenshots" }).first().click();
    await (await chooser).setFiles([png(900, 600, () => [30, 120, 60, 255], "green.png"), { name: "broken.png", mimeType: "image/png", buffer: Buffer.from("not a picture") }, png(400, 800, () => [120, 30, 120, 255], "tall.png")]);
    // One bad file does not spoil the others.
    await expect(page.getByText("broken.png was left out.")).toBeVisible();
    await expect(clips(page)).toHaveCount(2);
    await page.getByLabel("Headline", { exact: true }).fill("Mine");
    await page.getByLabel("Film title").fill("My film");
    await expect(page.locator(".bar-state")).toHaveAttribute("data-state", "saved");
    await page.reload();
    await expect(page.locator(".editor:not([data-booting])")).toBeVisible();
    await expect(clips(page)).toHaveCount(2);
    await expect(clips(page).first()).toContainText("green.png");
    await expect(page.getByLabel("Film title")).toHaveValue("My film");
    await expect(page.getByLabel("Headline", { exact: true })).toHaveValue("Mine");
    await expect.poll(async () => near(await colourAt(page, ".stage canvas", 0.5, 0.75), [30, 120, 60], 6)).toBe(true);
    await settle(page, 500);
    await shoot(page, "editor-own-film");

    // The project file carries the pictures to another browser.
    const saving = page.waitForEvent("download");
    await page.locator("body").press("ControlOrMeta+Shift+s");
    const project = await saving;
    expect(project.suggestedFilename()).toBe("My film.motionforge");
    const data = await bytesOf(project);
    await page.goto("/privacy/");
    await expect(page.getByText("This browser keeps a film with 2 shots")).toBeVisible();
    await page.getByRole("button", { name: "Clear saved work" }).click();
    await expect(page.getByText("This browser keeps no film at the moment.")).toBeVisible();
    await openEditor(page);
    await expect(clips(page)).toHaveCount(9);
    const opening = page.waitForEvent("filechooser");
    await page.getByRole("tab", { name: "Film" }).click();
    await page.getByRole("button", { name: "Open project" }).click();
    await (await opening).setFiles({ name: "My film.motionforge", mimeType: "application/octet-stream", buffer: data });
    await expect(clips(page)).toHaveCount(2);
    await expect(clips(page).last()).toContainText("tall.png");
    expect(problems).toEqual([]);
  });

  test("scrolls through a screenshot that is longer than a screen", async ({ page }) => {
    test.setTimeout(120_000);
    const problems = watch(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openEditor(page);
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Add screenshots" }).first().click();
    await (await chooser).setFiles([website(6000)]);
    await expect(clips(page)).toHaveCount(1);
    // Left of the middle: there is only the backdrop when the page is a stripe.
    const seen = () => colourAt(page, ".stage canvas", 0.2, 0.5);
    await page.locator("body").press("Home");
    await expect.poll(async () => near(await seen(), itsTop, 6)).toBe(true);
    await page.locator("body").press("End");
    await expect.poll(async () => near(await seen(), itsEnd, 6)).toBe(true);

    await page.getByRole("tab", { name: "Camera" }).click();
    const scroll = page.getByRole("checkbox", { name: "Scroll through the picture" });
    await expect(scroll).toBeChecked();
    await scroll.uncheck();
    await expect.poll(async () => near(await seen(), itsEnd, 40)).toBe(false);
    await page.locator("body").press("ControlOrMeta+z");
    await expect(scroll).toBeChecked();
    await page.locator("body").press("Home");
    await page.locator("body").press("Shift+ArrowRight");
    await settle(page, 500);
    await shoot(page, "editor-page");

    // Whoever clicks something half-way down the page wants to stop there.
    await page.locator("body").press("Shift+ArrowRight");
    const stage = await page.locator(".stage-frame").boundingBox();
    if (!stage) throw new Error("no stage");
    await page.mouse.click(stage.x + stage.width * 0.4, stage.y + stage.height * 0.5);
    await expect(page.getByRole("slider", { name: "End of the camera move" })).toBeVisible();
    await expect(page.getByRole("slider", { name: "Scroll to" })).toHaveValue("50");
    await expect(page.getByRole("slider", { name: "Scroll from" })).toHaveValue("0");
    // The film goes to where a change can be seen.
    const from = page.getByRole("textbox", { name: "Scroll from" });
    await from.fill("100");
    await from.press("Enter");
    await expect(page.getByRole("slider", { name: "End of the camera move" })).toBeHidden();
    await expect.poll(async () => near(await seen(), itsEnd, 6)).toBe(true);

    await expect(page.locator(".bar-state")).toHaveAttribute("data-state", "saved");
    await page.reload();
    await expect(page.locator(".editor:not([data-booting])")).toBeVisible();
    await page.getByRole("tab", { name: "Camera" }).click();
    await expect(page.getByRole("slider", { name: "Scroll from" })).toHaveValue("100");
    await page.getByRole("radio", { name: "Static" }).check();
    await page.getByRole("textbox", { name: "Scroll to" }).fill("0");
    await page.getByRole("textbox", { name: "Scroll to" }).press("Enter");

    // In the video as on the screen: now from the end to the top.
    await page.locator("body").press("ControlOrMeta+s");
    const dialog = page.getByRole("dialog", { name: "Export video" });
    await dialog.getByRole("radio", { name: /Small/ }).check();
    const saving = page.waitForEvent("download", { timeout: 60_000 });
    await dialog.getByRole("button", { name: "Export video" }).click();
    const film = await bytesOf(await saving);
    const start = await look(page, film, "video/mp4", 0.1, 0.2, 0.5);
    expect(start.length).toBeCloseTo(4, 1);
    expect(near(start.colour, itsEnd, 22), `the end of the page at the start: ${start.colour}`).toBe(true);
    const last = await look(page, film, "video/mp4", 3.9, 0.2, 0.5);
    expect(near(last.colour, itsTop, 22), `the top of the page at the end: ${last.colour}`).toBe(true);
    expect(problems).toEqual([]);
  });

  test("says so when not everything fits into a film", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openEditor(page);
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Add screenshots" }).first().click();
    await (await chooser).setFiles(Array.from({ length: 42 }, (_, index) => png(160, 100, () => [(index * 53) % 256, (index * 97) % 256, 120, 255], `screen-${index + 1}.png`)));
    await expect(page.getByText("2 pictures did not fit.")).toBeVisible();
    await expect(clips(page)).toHaveCount(40);
    await expect(page.getByRole("button", { name: "Duplicate", exact: true })).toBeDisabled();
    await settle(page, 500);
    await shoot(page, "editor-full");
    await page.locator("body").press("End");
    await page.locator("body").press("Shift+ArrowLeft");
    await page.locator("body").press("ControlOrMeta+b");
    await expect(page.locator(".k-toasts").getByText("A film holds up to 40 shots.").last()).toBeVisible();
    await expect(page.getByText("There is nothing to split here.")).toHaveCount(0);
    await page.locator("body").press("ControlOrMeta+d");
    await expect(clips(page)).toHaveCount(40);
    await page.locator("body").press("ControlOrMeta+z");
    await expect(clips(page)).toHaveCount(9);
  });

  test("says what is missing when the browser has cleared files away", async ({ page }) => {
    const problems = watch(page);
    await openEditor(page);
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Add screenshots" }).first().click();
    await (await chooser).setFiles([png(900, 600, () => [30, 120, 60, 255], "green.png"), png(900, 600, () => [30, 60, 160, 255], "blue.png"), wav(4), { ...wav(1), name: "spare.wav" }]);
    await expect(clips(page)).toHaveCount(2);
    await expect(page.getByText("spare.wav was left out.")).toBeVisible();
    await expect(page.locator(".bar-state")).toHaveAttribute("data-state", "saved");
    expect(await loseFiles(page)).toBe(3);
    await page.reload();
    await expect(page.getByText("3 files of this film are no longer on this device.")).toBeVisible();
    await expect(clips(page)).toHaveCount(2);
    await expect(page.getByRole("button", { name: "The music of this film is missing." })).toBeVisible();
    await settle(page, 300);
    await shoot(page, "editor-lost");
    // What is left is still kept while it is mended.
    await page.getByLabel("Headline", { exact: true }).fill("Still here");
    await expect(page.locator(".bar-state")).toHaveAttribute("data-state", "saving");
    await expect(page.locator(".bar-state")).toHaveAttribute("data-state", "saved");
    await page.getByRole("button", { name: "Export video" }).click();
    const dialog = page.getByRole("dialog", { name: "Export video" });
    await dialog.getByRole("button", { name: "Export video" }).click();
    await expect(dialog.getByRole("alert").filter({ hasText: "A picture of this film is missing. Replace it, then export." })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("tab", { name: "Shot" }).click();
    const replacing = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Replace screenshot" }).click();
    await (await replacing).setFiles(png(2400, 1600, () => [30, 120, 60, 255], "again.png"));
    // Someone goes on to the next shot while the picture is still being read.
    await page.locator("body").press("ArrowDown");
    await expect(clips(page).first()).toContainText("again.png");
    await expect(clips(page).nth(1)).toContainText("blue.png");
    await page.locator("body").press("ArrowUp");
    await expect.poll(async () => near(await colourAt(page, ".stage canvas", 0.5, 0.75), [30, 120, 60], 6)).toBe(true);
    await expect(page.getByLabel("Film title")).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("says so when this browser keeps nothing, and offers the file instead", async ({ page }) => {
    const problems = watch(page);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.addInitScript(() =>
      Object.defineProperty(window, "indexedDB", {
        get() {
          throw new DOMException("The operation is insecure.", "SecurityError");
        },
      }),
    );
    // A changed film cannot come along from the home page. That is said before it is lost.
    await page.goto("/");
    await settle(page);
    await page.getByLabel("Headline", { exact: true }).fill("Something else");
    await page.getByRole("link", { name: "Open this film in the editor" }).click();
    await expect(page.getByText("This browser does not let the film travel to the editor.")).toBeVisible();
    await page.getByRole("button", { name: "Open the editor" }).click();
    await page.waitForURL("**/editor/");
    await expect(page.locator(".editor:not([data-booting])")).toBeVisible();
    await expect(page.locator(".bar-state")).toHaveText("This browser keeps nothing. Save the project as a file.");
    // There is nothing to lose yet.
    const message = page.getByRole("alert").filter({ hasText: "This browser keeps nothing." });
    await expect(message).toHaveCount(0);
    const asksBeforeLeaving = () => page.evaluate(() => !window.dispatchEvent(new Event("beforeunload", { cancelable: true })));
    expect(await asksBeforeLeaving()).toBe(false);
    await page.getByLabel("Headline", { exact: true }).fill("Only here");
    await expect(message).toBeVisible();
    expect(await asksBeforeLeaving()).toBe(true);
    await page.getByLabel("Headline", { exact: true }).fill("Only here, and longer");
    const saving = page.waitForEvent("download");
    await message.getByRole("button", { name: "Save project" }).click();
    const project = await saving;
    expect(project.suggestedFilename()).toBe("Only here, and longer.motionforge");
    await expect(message).toHaveCount(0);
    expect(await asksBeforeLeaving()).toBe(false);
    await page.setViewportSize({ width: 1100, height: 760 });
    expect(await overflow(page)).toEqual([]);
    // A phone has no room for the words, so there is a button that says them again.
    await page.setViewportSize(sizes.phone);
    await page.locator(".bar").getByRole("button", { name: "This browser keeps nothing. Save the project as a file." }).click();
    await expect(message).toBeVisible();
    expect(await overflow(page)).toEqual([]);
    await settle(page, 300);
    await shoot(page, "editor-keeps-nothing");
    expect(problems).toEqual([]);
  });

  test("keeps the files of a film that is open in another tab", async ({ page, context }) => {
    await openEditor(page);
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Add screenshots" }).first().click();
    await (await chooser).setFiles(png(900, 600, () => [30, 120, 60, 255], "green.png"));
    await expect(clips(page)).toHaveCount(1);
    await expect(page.locator(".bar-state")).toHaveAttribute("data-state", "saved");
    // In a second tab the sample takes the place of that film, and then nobody seems to need the picture.
    const second = await context.newPage();
    await openEditor(second);
    await expect(clips(second)).toHaveCount(1);
    await second.getByRole("tab", { name: "Film" }).click();
    await second.getByRole("button", { name: "Sample film" }).click();
    await expect(clips(second)).toHaveCount(9);
    await openEditor(second);
    await expect(clips(second)).toHaveCount(9);
    await second.close();
    await page.bringToFront();
    await page.getByLabel("Headline", { exact: true }).fill("Still mine");
    await expect(page.locator(".bar-state")).toHaveAttribute("data-state", "saving");
    await expect(page.locator(".bar-state")).toHaveAttribute("data-state", "saved");
    await openEditor(page);
    await expect(page.getByLabel("Headline", { exact: true })).toHaveValue("Still mine");
    await expect.poll(async () => near(await colourAt(page, ".stage canvas", 0.5, 0.75), [30, 120, 60], 6)).toBe(true);
  });

  test("keeps the films of two tabs apart, and offers the other one on the next visit", async ({ page, context }) => {
    test.setTimeout(90_000);
    await openEditor(page);
    const second = await context.newPage();
    await openEditor(second);
    // Changes in the first second after opening count as the work of the app itself.
    await second.waitForTimeout(1100);
    const chooser = second.waitForEvent("filechooser");
    await second.getByRole("button", { name: "Add screenshots" }).first().click();
    await (await chooser).setFiles([png(900, 600, () => [30, 120, 60, 255], "green.png"), png(900, 600, () => [30, 60, 160, 255], "blue.png")]);
    await expect(clips(second)).toHaveCount(2);
    await expect(second.locator(".bar-state")).toHaveAttribute("data-state", "saved");
    await page.bringToFront();
    await page.getByLabel("Headline", { exact: true }).fill("From the first tab");
    await expect(page.locator(".bar-state")).toHaveAttribute("data-state", "saved");
    await second.close();
    await openEditor(page);
    await expect(page.getByLabel("Headline", { exact: true })).toHaveValue("From the first tab");
    await expect(page.getByText("You also changed this in another tab.")).toBeVisible();
    // By now the files that no film needs have been cleared away. The other film still has its pictures.
    await page.waitForTimeout(600);
    await page.getByRole("button", { name: "Show the other one" }).click();
    await expect(clips(page)).toHaveCount(2);
    await expect.poll(async () => near(await colourAt(page, ".stage canvas", 0.5, 0.75), [30, 120, 60], 6)).toBe(true);
    await shoot(page, "editor-other-tab");
    await page.getByRole("button", { name: "Switch back" }).click();
    await expect(clips(page)).toHaveCount(9);
    await expect(page.getByLabel("Headline", { exact: true })).toHaveValue("From the first tab");
    // Clearing waits until no other tab would keep its film again. Then both versions go.
    const third = await context.newPage();
    await third.goto("/privacy/");
    const clear = third.getByRole("button", { name: "Clear saved work" });
    await clear.click();
    await expect(third.getByText("A film is open in another tab.")).toBeVisible();
    await expect(third.getByText("This browser keeps a film with 9 shots")).toBeVisible();
    await page.close();
    await expect(async () => {
      if (await clear.isVisible()) await clear.click();
      await expect(third.getByText("This browser keeps no film at the moment.")).toBeVisible({ timeout: 1000 });
    }).toPass();
    await openEditor(third);
    await expect(third.getByLabel("Headline", { exact: true })).toHaveValue("Drop in your screenshots");
    await expect(third.getByText("You also changed this in another tab.")).toHaveCount(0);
  });

  test("exports a video that plays, with the frames of the film", async ({ page }) => {
    test.setTimeout(150_000);
    const problems = watch(page);
    await openEditor(page);
    await page.locator("body").press("ControlOrMeta+s");
    const dialog = page.getByRole("dialog", { name: "Export video" });
    await expect(dialog).toBeVisible();
    // Every size is tried on this machine and gets its numbers.
    await expect(dialog.locator(".presets label").first().locator(".preset-cost")).toContainText("takes about", { timeout: 40_000 });
    await expect(dialog.locator(".presets label").nth(1).locator(".preset-cost")).toContainText("takes about");
    const { violations } = await new AxeBuilder({ page }).include(".export").analyze();
    expect(violations.filter(({ impact }) => impact === "serious" || impact === "critical").map(({ id, nodes }) => `${id} ${nodes[0]?.target}`)).toEqual([]);
    await shoot(page, "export");
    await dialog.getByRole("radio", { name: /Small/ }).check();
    const saving = page.waitForEvent("download", { timeout: 120_000 });
    await dialog.getByRole("button", { name: "Export video" }).click();
    await expect(dialog.getByRole("progressbar")).toBeVisible();
    await page.waitForTimeout(700);
    await shoot(page, "export-running");
    const download = await saving;
    expect(download.suggestedFilename()).toBe("Drop in your screenshots.mp4");
    const film = await bytesOf(download);
    expect(film.subarray(4, 8).toString()).toBe("ftyp");
    expect(film.indexOf("moov")).toBeLessThan(film.indexOf("mdat"));
    expect(film.length).toBeGreaterThan(100_000);
    const start = await look(page, film, "video/mp4", 0.05, 0.02, 0.97);
    expect([start.width, start.height]).toEqual([1280, 720]);
    expect(start.length).toBeCloseTo(16, 1);
    expect(near(start.colour, tangerine, 22), `tangerine at the start: ${start.colour}`).toBe(true);
    const later = await look(page, film, "video/mp4", 4, 0.02, 0.97);
    expect(near(later.colour, teal, 22), `teal at four seconds: ${later.colour}`).toBe(true);
    await shoot(page, "export-done");
    // The file is of a film that looks different now, so nobody must take it for the new one.
    await expect(dialog.getByText("Saved", { exact: true })).toBeVisible();
    await page.keyboard.press("Escape");
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(clips(page)).toHaveCount(8);
    await page.getByRole("button", { name: "Export video" }).click();
    await expect(dialog.getByText("Saved", { exact: true })).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "Export video" })).toBeVisible();
    expect(problems).toEqual([]);
  });

  test("the finished video shows what the preview showed, in every shape", async ({ page }) => {
    test.setTimeout(300_000);
    await openEditor(page);
    // Six shots are enough: a camera that moves, four quick cuts, and a dissolve.
    await page.getByRole("button", { name: "Next shot" }).click();
    await page.getByRole("button", { name: "Delete", exact: true }).click();
    for (let step = 0; step < 4; step += 1) await page.getByRole("button", { name: "Next shot" }).click();
    for (let left = 2; left; left -= 1) await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(clips(page)).toHaveCount(6);
    const preview = page.locator(".stage canvas");
    const dialog = page.getByRole("dialog", { name: "Export video" });
    for (const shape of ["16:9", "1:1", "4:5", "9:16"]) {
      await page.getByRole("tab", { name: "Film" }).click();
      await page.getByRole("radio", { name: shape }).check();
      // On the playhead every press is a tenth of a second.
      await page.locator(".tl-head").focus();
      await page.keyboard.press("Home");
      await settle(page, 300);
      const moments: Moment[] = [];
      let now = 0;
      // The first picture, the middle of a shot, both sides of three cuts, the dissolve, and the last tenth of a second.
      for (const time of [0, 1.2, 2.4, 2.6, 2.9, 3.1, 4.4, 4.7, 6, 7.4]) {
        for (; now < time - 0.05; now += 0.1) await page.keyboard.press("ArrowRight");
        await expect.poll(() => seconds(page)).toBeCloseTo(time, 1);
        await page.waitForTimeout(120);
        moments.push({ time, picture: await preview.evaluate((element) => (element as HTMLCanvasElement).toDataURL()) });
      }
      await page.getByRole("button", { name: "Export video" }).click();
      await dialog.getByRole("radio", { name: /Small/ }).check();
      const saving = page.waitForEvent("download", { timeout: 60_000 });
      await dialog.getByRole("button", { name: "Export video" }).click();
      const { length, found } = await compare(page, await bytesOf(await saving), "video/mp4", moments);
      expect(length, shape).toBeCloseTo(7.5, 1);
      for (const { time, mean, far } of found) {
        expect(mean, `${shape} at ${time} s, mean difference`).toBeLessThan(8);
        expect(far, `${shape} at ${time} s, share of the pixels`).toBeLessThan(0.04);
      }
      await page.keyboard.press("Escape");
      await expect(dialog).toBeHidden();
    }
  });

  test("a logo stands free, and a headline keeps its lines", async ({ page }) => {
    const problems = watch(page);
    await openEditor(page);
    // A ring: one can see through its middle, and past its sides.
    const ring = png(
      600,
      300,
      (x, y) => {
        const far = Math.hypot(x - 300, y - 150);
        return far > 60 && far < 130 ? [25, 25, 30, 255] : [0, 0, 0, 0];
      },
      "logo.png",
    );
    const chooser = page.waitForEvent("filechooser");
    await page.locator(".bar").getByRole("button", { name: "Add screenshots" }).click();
    await (await chooser).setFiles([ring, website(900)]);
    await expect(clips(page)).toHaveCount(2);
    await page.getByRole("tab", { name: "Shot" }).click();
    const frame = page.getByRole("group", { name: "Frame", exact: true });
    await expect(frame.getByRole("radio", { name: "Plain" })).toBeChecked();
    const middle = () => colourAt(page, ".stage canvas", 0.5, 0.5);
    // One of the two oranges of the film shows through. In a window the ground is white, as on a page.
    await expect.poll(async () => near(await middle(), tangerine, 48)).toBe(true);
    await frame.scrollIntoViewIfNeeded();
    await settle(page, 300);
    await shoot(page, "editor-logo");
    await frame.getByRole("radio", { name: "As in the film" }).check();
    await expect.poll(async () => near(await middle(), [255, 255, 255], 6)).toBe(true);
    await page.getByRole("button", { name: "Undo", exact: true }).click();
    await expect.poll(async () => near(await middle(), tangerine, 48)).toBe(true);
    // A screenshot keeps the frame of the film.
    await page.getByRole("button", { name: "Next shot" }).click();
    await expect(frame.getByRole("radio", { name: "As in the film" })).toBeChecked();

    await page.getByRole("tab", { name: "Text" }).click();
    const headline = page.getByLabel("Headline", { exact: true });
    await headline.fill("Faster.\nCalmer.\nYours.");
    await expect(headline).toHaveValue("Faster.\nCalmer.\nYours.");
    await settle(page, 300);
    await shoot(page, "editor-lines");
    expect(problems).toEqual([]);
  });

  test("takes the nearest size where a device cannot make the usual one", async ({ page }) => {
    await page.addInitScript(() => {
      if (typeof VideoEncoder === "undefined") return;
      const { isConfigSupported } = VideoEncoder;
      VideoEncoder.isConfigSupported = async (config) => (Math.min(config.width, config.height) > 720 ? { supported: false, config } : isConfigSupported.call(VideoEncoder, config));
    });
    await openEditor(page);
    await page.getByRole("button", { name: "Export video" }).click();
    const dialog = page.getByRole("dialog", { name: "Export video" });
    await expect(dialog.getByText("This browser cannot make this size.")).toHaveCount(3);
    await expect(dialog.getByRole("radio", { name: /Small/ })).toBeChecked();
    await expect(dialog.getByRole("button", { name: "Export video" })).toBeEnabled();
    await expect(dialog.getByText("Trying it out…")).toHaveCount(0, { timeout: 40_000 });
    await shoot(page, "export-limited");
  });

  test("says so when an export fails while its window is closed", async ({ page }) => {
    test.setTimeout(150_000);
    await openEditor(page);
    await page.getByRole("button", { name: "Export video" }).click();
    const dialog = page.getByRole("dialog", { name: "Export video" });
    await dialog.getByRole("radio", { name: /Small/ }).check();
    await expect(dialog.getByText("Trying it out…")).toHaveCount(0, { timeout: 90_000 });
    // The encoder gives up after three seconds of the film.
    await page.evaluate(() => {
      const { encode } = VideoEncoder.prototype;
      let left = 90;
      VideoEncoder.prototype.encode = function (...given) {
        left -= 1;
        if (left < 0) throw new DOMException("No memory left", "OperationError");
        return encode.apply(this, given);
      };
    });
    await dialog.getByRole("button", { name: "Export video" }).click();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("region", { name: "Messages" }).getByText("The video could not be made. Try a smaller size or the other format.")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("button", { name: "Export video" })).toBeEnabled();
    await settle(page, 300);
    await shoot(page, "editor-export-failed");
  });

  test("exports WebM and a single frame, and can be stopped", async ({ page }) => {
    test.setTimeout(150_000);
    await openEditor(page);
    // One short shot is enough here.
    for (let left = 8; left; left -= 1) await page.getByRole("button", { name: "Delete", exact: true }).click();
    await expect(clips(page)).toHaveCount(1);
    await expect(page.getByRole("button", { name: "Delete", exact: true })).toBeDisabled();
    await page.getByRole("button", { name: "Export video" }).click();
    const dialog = page.getByRole("dialog", { name: "Export video" });
    const frame = page.waitForEvent("download");
    await dialog.getByRole("button", { name: "Save frame as PNG" }).click();
    const picture = await bytesOf(await frame);
    expect(picture.subarray(1, 4).toString()).toBe("PNG");
    expect([picture.readUInt32BE(16), picture.readUInt32BE(20)]).toEqual([1920, 1080]);
    // The message about it stands in the same window, where it can be read and closed.
    const message = dialog.getByRole("status").filter({ hasText: /^Saved .+\.png/ });
    await expect(message).toBeVisible();
    await settle(page, 300);
    await shoot(page, "export-frame-saved");
    await message.getByRole("button", { name: "Close" }).click();
    await expect(message).toHaveCount(0);
    await expect(dialog).toBeVisible();

    await dialog.getByRole("radio", { name: "WebM" }).check();
    await dialog.getByRole("radio", { name: /Standard/ }).check();
    await expect(dialog.locator(".presets label").nth(1).locator(".preset-cost")).toContainText("takes about", { timeout: 40_000 });
    await dialog.getByRole("button", { name: "Export video" }).click();
    await dialog.getByRole("button", { name: "Cancel export" }).click();
    await expect(dialog.getByRole("button", { name: "Export video" })).toBeVisible();

    await dialog.getByRole("radio", { name: /Small/ }).check();
    const saving = page.waitForEvent("download", { timeout: 100_000 });
    await dialog.getByRole("button", { name: "Export video" }).click();
    const film = await bytesOf(await saving);
    expect(film.readUInt32BE(0)).toBe(0x1a45dfa3);
    const shown = await look(page, film, "video/webm", 1, 0.02, 0.97);
    expect([shown.width, shown.height]).toEqual([1280, 720]);
    expect(shown.length).toBeGreaterThan(1.9);
    await expect(dialog.getByText("Saved", { exact: true })).toBeVisible();
  });

  test("waits for the music when someone exports at once", async ({ page }) => {
    test.setTimeout(90_000);
    // The worker that makes the music gets its orders late.
    await page.addInitScript(() => {
      const send = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (this: Worker, ...message: unknown[]) {
        setTimeout(() => Reflect.apply(send, this, message), 9000);
      };
    });
    await openEditor(page);
    for (let left = 8; left; left -= 1) await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByRole("button", { name: "Export video" }).click();
    const dialog = page.getByRole("dialog", { name: "Export video" });
    await dialog.getByRole("radio", { name: /Small/ }).check();
    const saving = page.waitForEvent("download", { timeout: 60_000 });
    await dialog.getByRole("button", { name: "Export video" }).click();
    const film = await bytesOf(await saving);
    expect(film.toString("latin1")).toMatch(/Opus|mp4a/);
  });

  /** A recording has to say how long it is, and its last picture has to be there. */
  const arrivedWhole = async (page: Page, download: Download): Promise<Buffer> => {
    const film = await bytesOf(download);
    const length = Number(await page.locator(".tl-head").getAttribute("aria-valuemax"));
    const type = download.suggestedFilename().endsWith("webm") ? "video/webm" : "video/mp4";
    const seen = await look(page, film, type, length - 0.05, 0.02, 0.97);
    expect(seen.length).toBeGreaterThan(length - 0.05);
    expect(seen.length).toBeLessThan(length + 0.6);
    await page.keyboard.press("Escape");
    await page.locator("body").press("End");
    const last = await colourAt(page, ".stage canvas", 0.02, 0.97);
    expect(near(seen.colour, last, 24), `${seen.colour} at the end, ${last} in the preview`).toBe(true);
    return film;
  };

  test("records the film where the browser cannot encode", async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      Reflect.deleteProperty(window, "VideoEncoder");
    });
    await openEditor(page);
    for (let left = 8; left; left -= 1) await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByRole("button", { name: "Export video" }).click();
    const dialog = page.getByRole("dialog", { name: "Export video" });
    await expect(dialog).toContainText("the film is played once and recorded");
    await dialog.getByRole("radio", { name: /Small/ }).check();
    const saving = page.waitForEvent("download", { timeout: 60_000 });
    await dialog.getByRole("button", { name: "Export video" }).click();
    await arrivedWhole(page, await saving);
  });

  test("records the film with its sound where the browser can encode pictures only", async ({ page }) => {
    test.setTimeout(90_000);
    await page.addInitScript(() => {
      Reflect.deleteProperty(window, "AudioEncoder");
    });
    await openEditor(page);
    for (let left = 8; left; left -= 1) await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByRole("button", { name: "Export video" }).click();
    const dialog = page.getByRole("dialog", { name: "Export video" });
    await expect(dialog).toContainText("so the video would be silent");
    // Who does nothing gets the sound. Who is in a hurry can do without it.
    await expect(dialog.getByRole("checkbox")).toBeChecked();
    await dialog.getByRole("checkbox").uncheck();
    await expect(dialog.getByRole("radio", { name: "WebM" })).toBeVisible();
    await dialog.getByRole("checkbox").check();
    await expect(dialog.getByRole("radio", { name: "WebM" })).toHaveCount(0);
    await dialog.getByRole("radio", { name: /Small/ }).check();
    const saving = page.waitForEvent("download", { timeout: 60_000 });
    await dialog.getByRole("button", { name: "Export video" }).click();
    const film = await arrivedWhole(page, await saving);
    expect(film.toString("latin1")).toMatch(/A_OPUS|Opus|mp4a/);
  });

  test("finds the beats of one's own music", async ({ page }) => {
    await openEditor(page);
    // Nobody has to wait until sixteen minutes have been decoded to hear that they are too long.
    const other = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Add music" }).first().click();
    await (await other).setFiles({ ...wav(16 * 60, 1, 8000), name: "podcast.wav" });
    await expect(page.getByText("Choose a sound between 0.1 seconds and 10 minutes long.")).toBeVisible();
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Add music" }).first().click();
    await (await chooser).setFiles(clicks());
    await expect(page.getByText("clicks.wav plays under your film.")).toBeVisible();
    await page.getByRole("tab", { name: "Sound" }).click();
    await expect(page.locator(".beats")).toContainText("150 beats a minute");
    await page.getByRole("button", { name: "2", exact: true }).click();
    const edge = page.getByRole("slider", { name: "End of shot 3", exact: true });
    await expect.poll(async () => Number(await edge.getAttribute("aria-valuenow"))).toBeCloseTo(0.8, 1);
    await expect(page.getByRole("button", { name: "Show the whole film" })).toBeDisabled();
    await shoot(page, "editor-own-music");
    await page.getByRole("button", { name: "Remove soundtrack" }).click();
    await expect(page.locator(".tl-silence")).toBeVisible();
    await shoot(page, "editor-silent");
  });
});

test.describe("without a connection, on a later visit", () => {
  test.use({ serviceWorkers: "allow" });

  test("finds beats, makes its own track and exports a video", async ({ page, context }) => {
    test.setTimeout(150_000);
    await openEditor(page);
    await page.waitForFunction(() => document.documentElement.dataset.offline === "ready", undefined, { timeout: 60_000 });
    await context.setOffline(true);
    const problems = watch(page);
    await openEditor(page);
    // Sound is studied and made in a worker, which now has to start from the kept copy.
    const chooser = page.waitForEvent("filechooser");
    await page.getByRole("button", { name: "Add music" }).first().click();
    await (await chooser).setFiles(clicks());
    await expect(page.getByText("clicks.wav plays under your film.")).toBeVisible();
    await page.getByRole("tab", { name: "Sound" }).click();
    await expect(page.locator(".beats")).toContainText("150 beats a minute");
    await page.getByRole("button", { name: "Use the built-in track" }).click();
    await expect(page.locator(".beats")).toContainText("120 beats a minute");
    for (let left = 8; left; left -= 1) await page.getByRole("button", { name: "Delete", exact: true }).click();
    await page.getByRole("button", { name: "Export video" }).click();
    const dialog = page.getByRole("dialog", { name: "Export video" });
    await dialog.getByRole("radio", { name: /Small/ }).check();
    const saving = page.waitForEvent("download", { timeout: 60_000 });
    await dialog.getByRole("button", { name: "Export video" }).click();
    const film = await bytesOf(await saving);
    expect(film.subarray(4, 8).toString()).toBe("ftyp");
    expect(film.toString("latin1")).toMatch(/Opus|mp4a/);
    expect(problems.filter((problem) => problem.startsWith("error:"))).toEqual([]);
  });
});

test.describe("on a phone", () => {
  test.use({ viewport: sizes.phone, hasTouch: true, isMobile: true });

  test("edits, plays and keeps a film", async ({ page }) => {
    const problems = watch(page);
    await openEditor(page);
    await shoot(page, "phone-editor");
    await page.getByRole("tab", { name: "Text" }).tap();
    const headline = page.getByLabel("Headline", { exact: true });
    await headline.fill("Written on a phone");
    await page.waitForTimeout(250);
    await shoot(page, "phone-text");
    // The film stays in sight above the sheet.
    const film = await page.locator(".stage-frame").boundingBox();
    const sheet = await page.locator(".panel").boundingBox();
    expect((film?.y ?? 0) + (film?.height ?? 0)).toBeLessThanOrEqual((sheet?.y ?? 0) + 1);
    for (const tab of ["Camera", "Shot", "Film", "Sound"]) {
      await page.getByRole("tab", { name: tab }).tap();
      await page.waitForTimeout(250);
      expect(await overflow(page)).toEqual([]);
      await shoot(page, `phone-${tab.toLowerCase()}`);
    }
    await page.locator(".panel").getByRole("button", { name: "Done" }).tap();
    await expect(page.locator(".tl-headlines [data-current]")).toHaveText("Written on a phone");
    // The film slides under a playhead that stands still.
    await page.locator(".tl-scroll").evaluate((element) => element.scrollTo({ left: 92 * 4 }));
    await expect.poll(() => seconds(page)).toBeCloseTo(4, 0);
    await expect.poll(async () => near(await colourAt(page, ".stage canvas", 0.02, 0.97), teal)).toBe(true);
    await page.getByRole("button", { name: "Play", exact: true }).tap();
    await expect.poll(() => seconds(page)).toBeGreaterThan(4.6);
    await page.getByRole("button", { name: "Pause", exact: true }).tap();
    await shoot(page, "phone-timeline");
    await expect(page.locator(".bar-state")).toHaveAttribute("data-state", "saved");
    await page.reload();
    await expect(page.locator(".tl-headlines li").first()).toHaveText("Written on a phone");
    await page.getByRole("button", { name: "Export video" }).tap();
    await expect(page.locator(".presets label").first().locator(".preset-cost")).toContainText("takes about", { timeout: 40_000 });
    await shoot(page, "phone-export");
    // A message leaves the buttons free.
    await page.getByRole("button", { name: "Save project" }).tap();
    const message = await page.locator(".export .k-toast").boundingBox();
    const buttons = await page.locator(".export-foot").boundingBox();
    expect((message?.y ?? 0) + (message?.height ?? 0)).toBeLessThanOrEqual((buttons?.y ?? 0) + 4);
    await settle(page, 300);
    await shoot(page, "phone-export-message");
    expect(problems).toEqual([]);
  });

  test("shows the home page and its menu", async ({ page }) => {
    await page.goto("/");
    await settle(page, 500);
    await page.getByRole("button", { name: "Menu" }).tap();
    await shoot(page, "phone-menu");
    await page.getByRole("dialog", { name: "Menu" }).getByRole("link", { name: "Editor" }).tap();
    await page.waitForURL("**/editor/");
  });
});

test("the pages hold at sizes in between", async ({ page }) => {
  test.setTimeout(120_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [width, height] of [
    [1024, 768],
    [768, 1024],
    [360, 640],
    [1920, 1080],
  ]) {
    await page.setViewportSize({ width, height });
    for (const [name, address] of [
      ["home", "/"],
      ["editor", "/editor/"],
    ]) {
      await page.goto(address);
      await settle(page, 700);
      expect(await overflow(page), `${name} at ${width}`).toEqual([]);
      await shoot(page, `${name}-${width}`);
    }
  }
});

test("the film holds in every shape", async ({ page }) => {
  test.setTimeout(120_000);
  await openEditor(page);
  const sheets: { name: string; frames: string[]; across: number }[] = [];
  for (const [shape, across] of [
    ["16:9", 4],
    ["1:1", 6],
    ["4:5", 8],
    ["9:16", 8],
  ] as const) {
    await page.getByRole("tab", { name: "Film" }).click();
    await page.getByRole("radio", { name: shape }).check();
    // The arrow keys would choose another shape as long as this one has the focus.
    await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
    await page.locator("body").press("Home");
    await settle(page, 300);
    const frames: string[] = [];
    for (let step = 0; step < 16; step += 1) {
      const { picture, colours } = await page.locator(".stage canvas").evaluate((element) => {
        const canvas = element as HTMLCanvasElement;
        const { data } = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height) ?? { data: [] };
        const seen = new Set<number>();
        for (let at = 0; at < data.length; at += 4 * 97) seen.add((data[at] << 16) | (data[at + 1] << 8) | data[at + 2]);
        return { picture: canvas.toDataURL("image/jpeg", 0.8), colours: seen.size };
      });
      // A backdrop, a picture and words: never a plain area.
      expect(colours, `${shape} at ${step} s`).toBeGreaterThan(4);
      frames.push(picture);
      await page.locator("body").press("Shift+ArrowRight");
      await page.waitForTimeout(60);
    }
    sheets.push({ name: shape.replace(":", "x"), frames, across });
  }
  // A page in the background is not painted, so the sheets have to wait until the film is through.
  await page.goto("about:blank");
  await page.setViewportSize({ width: 1600, height: 1000 });
  for (const { name, frames, across } of sheets) {
    await page.setContent(`<body style="margin:0;display:grid;grid-template-columns:repeat(${across},1fr);gap:6px;background:#777">${frames.map((frame) => `<img src="${frame}" style="width:100%;display:block">`).join("")}</body>`);
    await page.waitForTimeout(200);
    await shoot(page, `film-${name}`);
  }
});

test("the sample film turns around with the language", async ({ page }) => {
  await openEditor(page);
  for (let step = 0; step < 5; step += 1) await page.locator("body").press("Shift+ArrowRight");
  // The camera has moved close to the yellow card, which stands on the other side in Arabic.
  const yellow = () =>
    page.locator(".stage canvas").evaluate((element) => {
      const canvas = element as HTMLCanvasElement;
      const { data } = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height) ?? { data: [] };
      let count = 0;
      for (let at = 0; at < data.length; at += 4) if (Math.abs(data[at] - 255) + Math.abs(data[at + 1] - 207) + Math.abs(data[at + 2] - 51) < 30) count += 1;
      return (4 * count) / data.length;
    });
  await expect.poll(yellow).toBeGreaterThan(0.12);
  await page.locator("header select").selectOption("ar");
  await expect(page.locator("html")).toHaveAttribute("dir", "rtl");
  await settle(page, 700);
  await expect.poll(yellow).toBeGreaterThan(0.12);
  await expect(page.locator(".bar-state")).toHaveAttribute("data-state", "sample");
});

test("reads from right to left", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const lang of ["ar", "de", "ja"]) {
    for (const [name, address] of [
      ["home", "/"],
      ["editor", "/editor/"],
    ]) {
      await page.goto(`${address}?lang=${lang}`);
      await page.waitForFunction((wanted) => document.documentElement.lang === wanted, lang);
      await settle(page, 900);
      await shoot(page, `${name}-${lang}`);
    }
  }
});

/** Every text of a page, written or hidden in a label. */
const textsOf = (page: Page) =>
  page.evaluate(() => {
    const found = new Set<string>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      if (node instanceof Element) for (const name of ["aria-label", "title", "placeholder"]) found.add(node.getAttribute(name) ?? "");
      else if (!node.parentElement?.matches("script, style")) found.add(node.nodeValue ?? "");
    }
    return [...found].map((text) => text.replace(/\s+/g, " ").trim()).filter(Boolean);
  });
/** Texts that need more room than they have, or that stand in a column of single letters. */
const squeezed = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>("h1, h2, h3, button, label, legend, a, dt, dd, p, summary")]
      .filter(({ clientWidth }) => clientWidth > 1)
      .filter((element) => !element.closest(".tl, .unseen, .deck-tools"))
      .filter(({ clientWidth, scrollWidth, clientHeight, innerText }) => scrollWidth > clientWidth + 1 || (clientWidth < 60 && clientHeight > 80 && innerText.trim().length > 5))
      .map(({ tagName, innerText, scrollWidth, clientWidth }) => `${tagName.toLowerCase()} ${innerText.slice(0, 50)}: ${scrollWidth} in ${clientWidth}`),
  );

test("holds with the long words of other languages", async ({ page }) => {
  test.setTimeout(150_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  // Every word is half as long again. That is more than German or Russian need.
  const words: Record<string, string> = {};
  const learn = async () => {
    for (const text of await textsOf(page)) words[text] = text.replace(/\p{L}{4,}/gu, (word) => word + word.slice(1, 1 + Math.ceil(word.length / 2)));
  };
  await page.route("**/locales/de.json*", (route) => route.fulfill({ json: words }));
  const wrong: string[] = [];
  const check = async (name: string) => {
    await settle(page, 350);
    for (const found of [...(await overflow(page)), ...(await squeezed(page))]) wrong.push(`${name}: ${found}`);
    await shoot(page, `long-${name}`);
  };
  for (const [name, address] of [
    ["home", "/"],
    ["guide", "/guide/"],
    ["faq", "/faq/"],
    ["privacy", "/privacy/"],
    ["editor", "/editor/"],
  ]) {
    await page.setViewportSize(sizes.desktop);
    await page.goto(`${address}?lang=en`);
    await settle(page, 400);
    await learn();
    const tabs = page.locator(".tabs button");
    const count = await tabs.count();
    for (let index = 0; index < count; index += 1) {
      await tabs.nth(index).click();
      await learn();
    }
    for (const size of ["desktop", "phone"] as const) {
      await page.setViewportSize(sizes[size]);
      await page.goto(`${address}?lang=de`);
      await page.waitForFunction(() => document.documentElement.lang === "de");
      await check(`${name}-${size}`);
      for (let index = 0; index < count; index += 1) {
        await tabs.nth(index).click();
        await check(`${name}-${size}-${index + 1}`);
      }
      if (!count) continue;
      await page.locator(".bar-export").click();
      await check(`export-${size}`);
    }
  }
  expect(wrong).toEqual([]);
});
