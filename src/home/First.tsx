import { ratioOf } from "@/film/layout";
import type { Format } from "@/film/types";

/** Width of the pictures in public/film. */
const widths: Record<Format, number> = { "16:9": 1280, "1:1": 560, "4:5": 460, "9:16": 340 };

/**
 * The first frame of the sample film as a picture, so that nobody looks at an
 * empty screen until the browser has painted its own. e2e/first.spec.ts makes
 * these files. Its headline is English, so other languages do without it.
 */
export function First({ format, eager = false }: { format: Format; eager?: boolean }) {
  const width = widths[format];
  // biome-ignore lint/performance/noImgElement: the pictures have the right size already, and a static site has nothing that would make others
  return <img className="first" src={`/film/first-${format.replace(":", "x")}.webp`} alt="" width={width} height={Math.round(width / ratioOf(format))} loading={eager ? "eager" : "lazy"} fetchPriority={eager ? "high" : "auto"} decoding="async" />;
}
