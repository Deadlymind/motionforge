"use client";
// The film on the desk: its history, the files it uses, and the copy of both
// that this browser keeps.
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { isSample, sampleFilm } from "@/film/sample";
import type { Film } from "@/film/types";
import { plural, t } from "@/i18n";
import { asideOf, type Draft, type History, readKey, toast, useDraft, useHistory } from "@/kit";
import { takeFilm } from "@/player/handover";
import { Library, mediaOf } from "@/player/library";
import type { Phase } from "@/player/Timeline";
import { useLocale } from "@/use-locale";

const draftName = "editor";
/** Raise it when a film takes another shape. */
const draftVersion = 2;
type Kept = { film: Film };

export type Filing = {
  library: Library;
  history: History<Film>;
  /** With the change that is under way. */
  film: Film;
  attempt: (film: Film, phase: Phase) => void;
  /** Says what has just been done to the film, with a button that takes it back. The message goes when the film changes once more. */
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

const tellLost = (count: number): void => {
  toast.error(plural(count, "{count} file of this film is no longer on this device.", "{count} files of this film are no longer on this device."), { description: t("Browsers clear their storage when space runs out. The empty places in the film show where to add them again."), duration: 12_000 });
};

export function useFilm(onOpen: (time: number) => void): Filing {
  const language = useLocale();
  const [library] = useState(() => new Library());
  const history = useHistory<Film>(() => sampleFilm(false));
  const { reset, set, undo } = history;
  /** A change under way, and what it changes. It is over as soon as the film changes in any other way. */
  const [trial, setTrial] = useState<{ of: Film; film: Film } | null>(null);
  const [booted, setBooted] = useState(false);
  const [, setRound] = useState(0);
  const film = trial?.of === history.value ? trial.film : history.value;
  const present = useRef(history.value);
  present.current = history.value;

  const opening = useRef(onOpen);
  useEffect(() => {
    opening.current = onOpen;
  });

  useEffect(() => library.onChange(() => setRound((round) => round + 1)), [library]);
  useEffect(() => () => library.dispose(), [library]);

  const [gate] = useState(() => {
    let open = (): void => undefined;
    const opened = new Promise<void>((resolve) => {
      open = resolve;
    });
    return { open, opened };
  });
  const started = useRef(false);
  const restored = useRef<Film | null>(null);
  const untouched = useRef<Film | null>(null);
  const visiting = useRef<Film | null>(null);
  /** When the kept copy was written: now, and when this page was opened. */
  const written = useRef<number | null>(null);
  const writtenBefore = useRef<number | null>(null);
  const savedOnce = useRef(false);
  const holds = library.holds(history.value);
  // The sample is not worth giving up the last film for, when it has only come along from the home page.
  const loose = isSample(history.value) && (!savedOnce.current || history.value === visiting.current);
  /** Just as it was found. Looking at a film in a second tab does not change it. */
  const asFound = history.value === untouched.current && written.current === writtenBefore.current;
  const draft = useDraft<Kept>(
    draftName,
    useMemo(() => (booted && holds && !loose && !asFound ? { film: history.value } : null), [booted, holds, loose, asFound, history.value]),
    ({ film: kept }) => {
      if (!started.current) {
        restored.current = kept;
        return;
      }
      // Someone has asked for the version of another tab, perhaps while this one is still being opened.
      void gate.opened
        .then(() => library.restore(kept))
        .then((lost) => {
          set(kept);
          opening.current(0);
          if (lost.length) tellLost(lost.length);
        });
    },
    draftVersion,
  );
  if (draft.savedAt !== written.current) {
    written.current = draft.savedAt;
    savedOnce.current = draft.savedAt !== null;
  }

  useEffect(() => {
    if (!draft.ready || started.current) return;
    started.current = true;
    writtenBefore.current = written.current;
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
      if (missing) tellLost(missing);
      else if (parcel && last) toast.success(t("The film from the home page is open."), { id: "opened", action: { label: t("Back to my last film"), onClick: () => set(last) }, duration: 9000 });
      // The version of another tab waits beside this one, and it needs its files as well.
      const aside = await readKey<{ version: number; value: Kept }>(asideOf(draftName));
      void library.tidy([last, parcel?.film, aside?.version === draftVersion ? aside.value.film : null].filter((one) => !!one));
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

  // Some browsers bring a page back just as it was left. The film may have been cleared or changed elsewhere since then.
  const { forget: drop, refused } = draft;
  useEffect(() => {
    if (refused) return;
    const back = ({ persisted }: PageTransitionEvent) => {
      if (persisted) location.reload();
    };
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, [refused]);
  const forget = useCallback(() => {
    savedOnce.current = false;
    void drop();
  }, [drop]);

  const attempt = useCallback(
    (next: Film, phase: Phase) => {
      setTrial(phase === "trial" ? { of: present.current, film: plain(next) } : null);
      if (phase === "done" || phase === "step") set(plain(next), phase === "step" ? phase : undefined);
    },
    [set],
  );

  const tell = useCallback<Filing["tell"]>((id, news, description) => toast.success(news, { id, description, action: { label: t("Undo"), onClick: undo } }), [undo]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: writing the film does not change it
  const changedAt = useMemo(() => (asFound ? 0 : Date.now()), [history.value]);
  return { library, history, film, attempt, tell, opened: gate.opened, booted, draft, forget, loose, kept: holds && library.keeps, changedAt };
}
