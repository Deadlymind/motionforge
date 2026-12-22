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
  /** Says what has just been done to the film, with a button that takes it back. */
  tell: (id: string, news: string, description?: string) => void;
  /** Resolves when the kept film has been opened. */
  opened: Promise<void>;
  booted: boolean;
  draft: Draft;
  /** Forgets the kept copy, for a fresh start with the sample. */
  forget: () => void;
  /** The sample, untouched, which need not be kept. */
  loose: boolean;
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
  /** A change under way, and what it changes. It is over as soon as the film changes in any other way. */
  const [trial, setTrial] = useState<{ of: Film; film: Film } | null>(null);
  const [booted, setBooted] = useState(false);
  const [, setRound] = useState(0);
  const film = trial?.of === history.value ? trial.film : history.value;
  const present = useRef(history.value);
  present.current = history.value;

  useEffect(() => library.onChange(() => setRound((round) => round + 1)), [library]);
  useEffect(() => () => library.dispose(), [library]);

  const restored = useRef<Film | null>(null);
  const untouched = useRef<Film | null>(null);
  const visiting = useRef<Film | null>(null);
  const holds = library.holds(history.value);
  const savedOnce = useRef(false);
  // The sample is not worth giving up the last film for, when it has only come along from the home page.
  const loose = isSample(history.value) && (!savedOnce.current || history.value === visiting.current);
  const draft = useDraft<{ film: Film }>(
    "editor",
    useMemo(() => (booted && holds && !loose ? { film: history.value } : null), [booted, holds, loose, history.value]),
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
  const { reset, set, undo } = history;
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
      if (parcel) {
        visiting.current = parcel.film;
        set(parcel.film);
      } else untouched.current = last;
      const now = parcel?.film ?? last;
      if (parcel) opening.current(parcel.time);
      setBooted(true);
      gate.open();
      const missing = now ? lost.filter((id) => mediaOf(now).includes(id)).length : 0;
      if (missing) toast.error(plural(missing, "{count} file of this film is no longer on this device.", "{count} files of this film are no longer on this device."), { description: t("Browsers clear their storage when space runs out. The empty places in the film show where to add them again."), duration: 12_000 });
      else if (parcel && last) toast.success(t("The film from the home page is open."), { id: "opened", action: { label: t("Back to my last film"), onClick: () => set(last) }, duration: 9000 });
      void library.tidy([last, parcel?.film].filter((one) => !!one));
    })().catch(() => {
      setBooted(true);
      gate.open();
    });
  }, [draft.ready, library, reset, set, gate]);

  // An untouched sample turns around with the language of the page.
  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new language matters here
  useEffect(() => {
    if (!booted || !isSample(history.value)) return;
    const turned = sampleFilm();
    if (history.value === visiting.current) visiting.current = turned;
    reset(turned);
  }, [language]);

  const { forget: drop } = draft;
  const forget = useCallback(() => {
    savedOnce.current = false;
    void drop();
  }, [drop]);

  const attempt = useCallback(
    (next: Film, phase: Phase) => {
      setTrial(phase === "trial" ? { of: present.current, film: plain(next) } : null);
      if (phase === "done") set(plain(next));
    },
    [set],
  );

  // The button takes back the last step. When the film changes once more, that is another one, and the message goes.
  const told = useRef<{ id: string; about: Film | null } | null>(null);
  const tell = useCallback(
    (id: string, news: string, description?: string) => {
      if (told.current && told.current.id !== id) toast.dismiss(told.current.id);
      told.current = { id, about: null };
      toast.success(news, { id, description, action: { label: t("Undo"), onClick: undo } });
    },
    [undo],
  );
  useEffect(() => {
    const { current } = told;
    if (!current) return;
    if (!current.about) current.about = history.value;
    else if (current.about !== history.value) {
      toast.dismiss(current.id);
      told.current = null;
    }
  }, [history.value]);

  const changedAt = useMemo(() => (history.value === untouched.current ? 0 : Date.now()), [history.value]);
  return { library, history, film, attempt, tell, opened: gate.opened, booted, draft, forget, loose, kept: holds && library.keeps, changedAt };
}
