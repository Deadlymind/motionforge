"use client";
import { useEffect, useState } from "react";
import { useLocale } from "@/use-locale";
import type { Player } from "./player";
import { timecode } from "./time";
import "./timecode.css";

/** Where the playhead is. Written straight into the page, sixty times a second. */
export function Timecode({ player, length }: { player: Player; length: number }) {
  const language = useLocale();
  const [place, setPlace] = useState<HTMLSpanElement | null>(null);
  // biome-ignore lint/correctness/useExhaustiveDependencies: digits follow the language
  useEffect(() => {
    if (!place) return;
    const write = () => {
      place.textContent = timecode(player.time);
    };
    write();
    return player.onFrame(write);
  }, [player, place, language]);
  return (
    <p className="time" data-user-content="" data-ltr="">
      <span ref={setPlace}>{timecode(0)}</span>
      <small>{timecode(length)}</small>
    </p>
  );
}
