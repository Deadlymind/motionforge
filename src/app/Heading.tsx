"use client";
import type { CSSProperties } from "react";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import { widest } from "./widest";

/** A large heading. In other languages its letters shrink until the longest word fits, instead of the word being torn apart. */
export function Heading({ level, id, children }: { level: 1 | 2; id?: string; children: string }) {
  useLocale();
  const text = t(children);
  const Tag = `h${level}` as const;
  return (
    <Tag id={id} className="heading" style={{ "--widest": widest(text) } as CSSProperties}>
      <span>{text}</span>
    </Tag>
  );
}
