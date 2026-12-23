// Time in words and digits, in the visitor's language.
import { locale, t } from "@/i18n";

const formats = new Map<string, Intl.NumberFormat>();
function digits(options: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `${locale()}|${JSON.stringify(options)}`;
  const known = formats.get(key) ?? new Intl.NumberFormat(locale(), options);
  formats.set(key, known);
  return known;
}

/** 0:02.5 */
export function timecode(time: number): string {
  const tenths = Math.floor(time * 10 + 0.02);
  return `${digits({}).format(Math.floor(tenths / 600))}:${digits({ minimumIntegerDigits: 2, minimumFractionDigits: 1, maximumFractionDigits: 1 }).format((tenths % 600) / 10)}`;
}

/** 0:02, for the ruler. */
export const clock = (time: number): string => `${digits({}).format(Math.floor(time / 60))}:${digits({ minimumIntegerDigits: 2, maximumFractionDigits: 1 }).format(time % 60)}`;

export const decimal = (value: number, places = 2): string => digits({ maximumFractionDigits: places }).format(value);

/** 120, or 90–120 for music that changes its speed. */
export const tempoOf = ({ tempo, range }: { tempo: number | null; range?: readonly [number, number] }): string => (range ?? [tempo ?? 0]).map((value) => decimal(value, 0)).join("–");

/** For a field that can be typed in: the visitor's own decimal sign, and the digits of every keyboard. */
export const typed = (value: number, places: number): string => digits({ maximumFractionDigits: places, useGrouping: false, numberingSystem: "latn" }).format(value);

/** What someone typed, in any of these ways: 2.5, 2,5, ٢٫٥. NaN when it is no number. */
export function untyped(text: string): number {
  const plain = text
    .replace(/[٠-٩]/g, (digit) => String(digit.charCodeAt(0) - 0x660))
    .replace(/[۰-۹]/g, (digit) => String(digit.charCodeAt(0) - 0x6f0))
    .replace(/[,٫]/, ".")
    .trim();
  return plain ? Number(plain) : Number.NaN;
}

/** 2.5 s */
export const seconds = (value: number): string => t("{seconds} s", { seconds: decimal(value) });
