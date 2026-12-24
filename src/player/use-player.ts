"use client";
import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { fontOf, type Typefaces } from "@/film/lettering";
import { forgetLayouts, type Still, type Supplies } from "@/film/paint";
import { footageWords } from "@/film/sample";
import { cue } from "@/film/schedule";
import type { Shot } from "@/film/types";
import { useLocale } from "@/use-locale";
import { Player } from "./player";

export function usePlayer(length: number, options?: { muted?: boolean; loop?: boolean }): Player {
  const [player] = useState(() => new Player(length, options));
  useEffect(() => () => player.dispose(), [player]);
  useEffect(() => player.setLength(length), [player, length]);
  return player;
}

export const usePlaying = (player: Player): boolean =>
  useSyncExternalStore(
    player.onState,
    () => player.playing,
    () => false,
  );
export const useMuted = (player: Player): boolean =>
  useSyncExternalStore(
    player.onState,
    () => player.muted,
    () => player.muted,
  );

/** The shot under the playhead. Renders again only when that changes. */
export const useShotIndex = (player: Player, shots: readonly Shot[]): number =>
  useSyncExternalStore(
    player.onPlace,
    () => cue(shots, player.time).index,
    () => 0,
  );

const families = (): Typefaces => {
  const style = getComputedStyle(document.documentElement);
  const read = (name: string): string => style.getPropertyValue(name).trim();
  const rest = '"Loadout Script", system-ui, sans-serif';
  const own = (...names: string[]): string => [...names.map(read).filter(Boolean), rest].join(", ");
  return { text: own("--font-text"), display: own("--font-display", "--font-narrow") };
};

const nothing = (): null => null;

/** Typefaces, words and pictures for the painter. A new object whenever one of them has changed and the film has to be painted again. */
export function useSupplies(shots: readonly Shot[], picture: (media: string) => Still | null = nothing, small = picture): Supplies | null {
  const language = useLocale();
  const [round, setRound] = useState(0);
  const [faces, setFaces] = useState<Typefaces | null>(null);
  useEffect(() => {
    setFaces(families());
    const arrived = () => {
      forgetLayouts();
      setRound((before) => before + 1);
    };
    document.fonts.addEventListener("loadingdone", arrived);
    return () => document.fonts.removeEventListener("loadingdone", arrived);
  }, []);

  // A canvas does not wait for a typeface, so each new text asks for the letters it needs.
  const asked = useRef(new Set<string>());
  useEffect(() => {
    if (!faces) return;
    for (const { style, text } of shots) {
      const key = `${style}|${text}`;
      if (!text || asked.current.has(key)) continue;
      asked.current.add(key);
      void document.fonts.load(fontOf(style, text, faces), text).catch(() => undefined);
    }
  }, [shots, faces]);

  // biome-ignore lint/correctness/useExhaustiveDependencies: language and round say that the words or the letters have changed
  return useMemo(() => (faces ? { faces, words: footageWords(), picture, small } : null), [faces, picture, small, language, round]);
}

/** True while at least a quarter of the element is on screen. */
export function useVisible<T extends Element>(): [React.RefObject<T | null>, boolean] {
  const place = useRef<T>(null);
  const [visible, setVisible] = useState(true);
  useEffect(() => {
    const element = place.current;
    if (!element) return;
    const watch = new IntersectionObserver((entries) => setVisible(entries[entries.length - 1].intersectionRatio >= 0.24), { threshold: [0, 0.25] });
    watch.observe(element);
    return () => watch.disconnect();
  }, []);
  return [place, visible];
}

export function useMedia(query: string): boolean {
  return useSyncExternalStore(
    (listener) => {
      const list = matchMedia(query);
      list.addEventListener("change", listener);
      return () => list.removeEventListener("change", listener);
    },
    () => matchMedia(query).matches,
    () => false,
  );
}
