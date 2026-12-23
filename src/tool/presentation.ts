import { useEffect, useMemo, useState } from "react";
import { rtl, t } from "@/i18n";
import { useLocale } from "@/use-locale";
import type { Scene } from "./film";
import type { Film } from "./project";

const sample: Scene[] = [
  {
    sample: 0,
    name: "Overview",
    headline: "Meet your new dashboard.",
    motion: "Push in",
    duration: 4,
  },
  {
    sample: 1,
    name: "Audience",
    headline: "Know your audience.",
    motion: "Drift",
    duration: 3,
  },
  {
    sample: 2,
    name: "Engagement",
    headline: "Turn insight into action.",
    motion: "Pull back",
    duration: 4,
  },
];

export const startingFilm: Film = {
  scenes: sample.map((s) => ({ ...s, sampleName: true, headlineKey: s.headline })),
  active: 0,
  sampleBrand: true,
  look: {
    frame: "Browser",
    brand: "Introducing Nova",
    theme: "Orchid",
    movement: 85,
    transition: "Dissolve",
    blendTime: 0.5,
  },
  format: "16:9",
  audio: null,
};

// One immutable set of strings per language, shared by every frame of a recording.
function dashboard(lang: string) {
  const numbers = new Intl.NumberFormat(lang);
  const percent = new Intl.NumberFormat(lang, { style: "percent", maximumFractionDigits: 1 });
  const dates = new Intl.DateTimeFormat(lang, { day: "numeric", month: "short", timeZone: "UTC" });
  return {
    rtl: rtl(),
    titles: sample.map((s) => t(s.name)),
    range: t("Last 30 days"),
    metrics: [t("Page views"), t("New visitors"), t("Sessions")],
    breakdowns: [t("Traffic sources"), t("Locations"), t("Devices")],
    values: [384027, 28934, 105182].map(numbers.format),
    gains: [0.265, 0.385, 0.505].map(percent.format),
    share: new Intl.NumberFormat(lang, { style: "percent", signDisplay: "always" }).format(0.54),
    dates: [1, 8, 15, 22, 29].map((day) => dates.format(Date.UTC(2026, 6, day))),
  };
}

export type Dashboard = ReturnType<typeof dashboard>;

export function usePresentation({ scenes, look, sampleBrand }: Film) {
  const lang = useLocale();
  const [fontRevision, setFontRevision] = useState(0);
  useEffect(() => {
    const redraw = () => setFontRevision((revision) => revision + 1);
    document.fonts?.addEventListener("loadingdone", redraw);
    return () => document.fonts?.removeEventListener("loadingdone", redraw);
  }, []);

  const copy = useMemo(() => dashboard(lang), [lang, fontRevision]);
  const displayedScenes = useMemo(() => scenes.map((s) => {
    if (!s.sampleName && !s.headlineKey) return s;
    return {
      ...s,
      name: s.sampleName && s.sample !== undefined ? copy.titles[s.sample] : s.name,
      headline: s.headlineKey ? t(s.headlineKey) : s.headline,
    };
  }), [scenes, copy]);
  const displayedLook = useMemo(() => sampleBrand
    ? { ...look, brand: t(startingFilm.look.brand) }
    : look, [look, sampleBrand, lang]);
  return useMemo(() => ({
    lang, scenes: displayedScenes, look: displayedLook, copy,
  }), [lang, displayedScenes, displayedLook, copy]);
}

export type Presentation = ReturnType<typeof usePresentation>;
