"use client";
// The film on the desk: its history, the files it uses, and the copy of both
// that this browser keeps.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isSample, sampleFilm } from "@/film/sample";
import type { Film } from "@/film/types";
import { plural, t } from "@/i18n";
import { type Draft, type History, toast, useDraft, useHistory } from "@/kit";
import { takeFilm } from "@/player/handover";
import { Library, mediaOf } from "@/player/library";
import type { Phase } from "@/player/Timeline";
import { useLocale } from "@/use-locale";

/** Raise it when a film takes another shape. */
const draftVersion = 2;

export type Filing = {
  library: Library;
  history: History<Film>;
  /** With the change that is under way. */
  film: Film;
  attempt: (film: Film, phase: Phase) => void;
  /** Resolves when the kept film has been opened. */
  opened: Promise<void>;
  booted: boolean;
  draft: Draft;
  /** Forgets the kept copy, for a fresh start with the sample. */
  forget: () => void;
  /** False while a file of the film could not be stored. */
  kept: boolean;
  /** When the film was last changed. */
  changedAt: number;
};

/** Sample headlines are kept by their key and shown in the visitor's language. */
const plain = (film: Film): Film => (film.shots.some((shot) => shot.textKey && shot.text !== shot.textKey) ? { ...film, shots: film.shots.map((shot) => (shot.textKey ? { ...shot, text: shot.textKey } : shot)) } : film);

export function useFilm(onOpen: (time: number) => void): Filing {
  const language = useLocale();
  const [library] = useState(() => new Library());
  const history = useHistory<Film>(() => sampleFilm(false));
  const [trial, setTrial] = useState<Film | null>(null);
  const [booted, setBooted] = useState(false);
  const [, setRound] = useState(0);
  const film = trial ?? history.value;

  useEffect(() => library.onChange(() => setRound((round) => round + 1)), [library]);
  useEffect(() => () => library.dispose(), [library]);

  const restored = useRef<Film | null>(null);
  const untouched = useRef<Film | null>(null);
  const sample = isSample(history.value);
  const holds = library.holds(history.value);
  const savedOnce = useRef(false);
  const draft = useDraft<{ film: Film }>(
    "editor",
    useMemo(() => (booted && holds && !(sample && !savedOnce.current) ? { film: history.value } : null), [booted, holds, sample, history.value]),
    (value) => {
      restored.current = value.film;
    },
    draftVersion,
  );
  if (draft.savedAt !== null) savedOnce.current = true;

  const [gate] = useState(() => {
    let open = (): void => undefined;
    const opened = new Promise<void>((resolve) => {
      open = resolve;
    });
    return { open, opened };
  });
  const started = useRef(false);
  const { reset, set } = history;
  const opening = useRef(onOpen);
  useEffect(() => {
    opening.current = onOpen;
  });
  useEffect(() => {
    if (!draft.ready || started.current) return;
    started.current = true;
    void (async () => {
      const last = restored.current;
      const parcel = await takeFilm();
      const lost = [...(last ? await library.restore(last) : []), ...(parcel ? await library.restore(parcel.film) : [])];
      reset(last ?? sampleFilm());
      if (parcel) set(parcel.film);
      else untouched.current = last;
      const now = parcel?.film ?? last;
      if (parcel) opening.current(parcel.time);
      setBooted(true);
      gate.open();
      const missing = now ? lost.filter((id) => mediaOf(now).includes(id)).length : 0;
      if (missing) toast.error(plural(missing, "{count} file of this film is no longer on this device.", "{count} files of this film are no longer on this device."), { description: t("Browsers clear their storage when space runs out. Replace the empty pictures to go on."), duration: 12_000 });
      else if (parcel && last) toast.success(t("The film from the home page is open."), { id: "opened", action: { label: t("Back to my last film"), onClick: () => reset(last) }, duration: 9000 });
      void library.tidy([last, parcel?.film].filter((one) => !!one));
    })().catch(() => {
      setBooted(true);
      gate.open();
    });
  }, [draft.ready, library, reset, set, gate]);

  // An untouched sample turns around with the language of the page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new language matters here
  useEffect(() => {
    if (booted && isSample(history.value)) reset(sampleFilm());
  }, [language]);

  const { forget: drop } = draft;
  const forget = useCallback(() => {
    savedOnce.current = false;
    void drop();
  }, [drop]);

  const attempt = useCallback(
    (next: Film, phase: Phase) => {
      setTrial(phase === "trial" ? plain(next) : null);
      if (phase === "done") set(plain(next));
    },
    [set],
  );

  const changedAt = useMemo(() => (history.value === untouched.current ? 0 : Date.now()), [history.value]);
  return { library, history, film, attempt, opened: gate.opened, booted, draft, forget, kept: holds && library.keeps, changedAt };
}
