// The sample film. It is about MotionForge itself: every shot shows the thing
// its headline says. All lengths are whole beats of the built-in soundtrack.
import { locale, plural, rtl, t } from "@/i18n";
import type { Words } from "./footage";
import type { Camera, Film, Shot } from "./types";

type Plan = Pick<Shot, "id" | "style" | "place" | "camera" | "seconds" | "enter" | "backdrop"> & { sample: number; text: string };

const still: Camera = { move: "Static" };
/** The corner of the first screen with a line that can only be read from close by. */
const corner = (turned: boolean): Camera => ({ move: "Aimed", from: { x: 0.5, y: 0.5, zoom: 1 }, to: { x: turned ? 0.19 : 0.81, y: 0.42, zoom: 2.5 }, spot: { x: turned ? 0.12 : 0.88, y: 0.38 }, pointer: true });

const plan = (turned: boolean): Plan[] => [
  { id: "drop", sample: 0, text: "Drop in your screenshots", style: "Poster", place: "Above", camera: { move: "Push in" }, seconds: 2.5, backdrop: "Tangerine" },
  { id: "aim", sample: 0, text: "Aim the camera", style: "Poster", place: "Left", camera: corner(turned), seconds: 3, enter: "Wipe", backdrop: "Teal" },
  { id: "beat-1", sample: 1, text: "Cut on the beat", style: "Poster", place: "Below", camera: still, seconds: 0.5, enter: "Cut", backdrop: "Straw" },
  { id: "beat-2", sample: 2, text: "Cut on the beat", style: "Poster", place: "Below", camera: still, seconds: 0.5, enter: "Cut", backdrop: "Straw" },
  { id: "beat-3", sample: 3, text: "Cut on the beat", style: "Poster", place: "Below", camera: still, seconds: 0.5, enter: "Cut", backdrop: "Straw" },
  { id: "beat-4", sample: 0, text: "Cut on the beat", style: "Poster", place: "Below", camera: still, seconds: 0.5, enter: "Cut", backdrop: "Straw" },
  { id: "write", sample: 2, text: "Write on the film", style: "Poster", place: "Right", camera: { move: "Pull back" }, seconds: 3, enter: "Slide", backdrop: "Rose" },
  { id: "shape", sample: 1, text: "Make it any shape", style: "Poster", place: "Above", camera: { move: "Push in" }, seconds: 2.5, enter: "Wipe", backdrop: "Chalk" },
  { id: "here", sample: 3, text: "Nothing is uploaded", style: "Poster", place: "Below", camera: { move: "Drift" }, seconds: 3, enter: "Dissolve", backdrop: "Rain" },
];

/** The words of the film turn around with the page, and so does the point the camera aims at. */
export function sampleFilm(turned = rtl()): Film {
  return {
    title: "",
    format: "16:9",
    look: { backdrop: "Tangerine", frame: "Browser", energy: 70, transition: "Wipe", blend: 0.4, brand: "" },
    sound: { media: null, name: "", volume: 70, start: 0, fade: true },
    shots: plan(turned).map(({ sample, text, ...shot }) => ({ ...shot, picture: { sample }, name: "", text, textKey: text })),
  };
}

/** The sample as it comes, for either direction of writing: after a change of language it may still face the old way. */
export function isSample(film: Film): boolean {
  if (film.shots.some((shot) => !shot.textKey)) return false;
  const written = JSON.stringify(film);
  return [true, false].some((turned) => written === JSON.stringify(sampleFilm(turned)));
}

/** The film as it is shown: untouched sample headlines in the visitor's language. */
export function presented(film: Film): Film {
  if (!film.shots.some((shot) => shot.textKey)) return film;
  return { ...film, shots: film.shots.map((shot) => (shot.textKey ? { ...shot, text: t(shot.textKey) } : shot)) };
}

const tabs = ["Overview", "Stands", "Umbrellas", "Rain"] as const;
/** What to call a shot's picture. */
export function pictureName(shot: Shot): string {
  if (!shot.picture) return t("Title card");
  return "sample" in shot.picture ? t(tabs[shot.picture.sample % tabs.length]) : shot.name;
}

let kept: { lang: string; words: Words } | undefined;
export function footageWords(): Words {
  const lang = locale();
  if (kept?.lang === lang) return kept.words;
  const number = new Intl.NumberFormat(lang, { useGrouping: false });
  const weekday = new Intl.DateTimeFormat(lang, { weekday: "short", timeZone: "UTC" });
  const hour = new Intl.DateTimeFormat(lang, { hour: "2-digit", hourCycle: "h23", timeZone: "UTC" });
  const minute = new Intl.DateTimeFormat(lang, { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone: "UTC" });
  const one = number.format(117);
  const words: Words = {
    rtl: rtl(),
    tabs: tabs.map((tab) => t(tab)),
    out: plural(214, "{count} umbrella is out", "{count} umbrellas are out"),
    // 1 June 2026 is a Monday.
    days: Array.from({ length: 7 }, (_, day) => weekday.format(Date.UTC(2026, 5, 1 + day))),
    went: t("Out"),
    came: t("Back"),
    backToday: t("Back today"),
    three: number.format(3),
    notOurs: t("One of them is not ours."),
    longest: plural(412, "Number {number} has been out for {count} day.", "Number {number} has been out for {count} days.", { number: one }),
    cinema: plural(31, "The cinema has {count} of them", "The cinema has {count} of them"),
    stands: [
      { name: t("Station"), count: 4 },
      { name: t("Library"), count: 0 },
      { name: t("Harbour"), count: 2 },
      { name: t("Cinema"), count: 31 },
      { name: t("Bakery"), count: 7 },
    ].map((stand) => ({ ...stand, shown: number.format(stand.count) })),
    number: t("Number {number}", { number: one }),
    loan: plural(412, "Out for {count} day", "Out for {count} days"),
    seen: t("Last seen"),
    places: [t("On bus {number}", { number: number.format(12) }), t("On bus {number}, going back", { number: number.format(12) }), t("At a wedding")],
    rain: t("Rain at {time}", { time: minute.format(Date.UTC(2026, 5, 1, 16, 40)) }),
    advice: t("Take an umbrella. Yesterday you said you would be fine."),
    hours: Array.from({ length: 12 }, (_, at) => hour.format(Date.UTC(2026, 5, 1, 12 + at))),
  };
  kept = { lang, words };
  return words;
}
