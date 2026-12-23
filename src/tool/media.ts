// Keep application messages as English keys until render. Native exceptions
// may contain browser-specific wording or data from a file.
export class MediaError extends Error {}

export function download(blob: Blob, name: string) {
  if (!blob.size)
    throw new MediaError("The browser returned an empty file. Try another format.");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}
export const clamp = (n: number, min = 0, max = 1) =>
  Math.max(min, Math.min(max, n));
export function timecodeFormatter(lang: string) {
  const minutes = new Intl.NumberFormat(lang);
  const seconds = new Intl.NumberFormat(lang, {
    minimumIntegerDigits: 2,
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  });
  return (time: number) => {
    const tenths = Math.floor(time * 10);
    return minutes.format(Math.floor(tenths / 600)) + ":" + seconds.format((tenths % 600) / 10);
  };
}
export const message = (e: unknown, fallback = "The browser could not process that file.") =>
  e instanceof MediaError ? e.message : fallback;
