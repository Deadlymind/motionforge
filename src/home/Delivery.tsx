"use client";
import { useEffect, useState } from "react";
import { Heading } from "@/app/Heading";
import { t } from "@/i18n";
import { codecFor, type Container, containers, presets, sizeFor, soundCodecFor } from "@/output/presets";
import { useLocale } from "@/use-locale";

type Reach = { container: Container; size: string; sound: "aac" | "opus" | null };
const largestFirst = [...presets].sort((a, b) => b.side - a.side);

/** Asks this browser for the largest of the export sizes that it can encode. */
async function reachOf(container: Container): Promise<Reach | null> {
  for (const { side, rate } of largestFirst) {
    const { width, height } = sizeFor("16:9", side);
    if (await codecFor(container, width, height, rate)) return { container, size: `${width} × ${height}`, sound: (await soundCodecFor(container))?.name ?? null };
  }
  return null;
}

export function Delivery({ onOpen, leaving }: { onOpen: () => void; leaving: boolean }) {
  useLocale();
  const [reach, setReach] = useState<Reach[] | null>(null);
  useEffect(() => {
    let active = true;
    void Promise.all(containers.map(reachOf)).then((list) => {
      if (active) setReach(list.filter((one) => one !== null));
    });
    return () => {
      active = false;
    };
  }, []);

  return (
    <section className="delivery" aria-labelledby="delivery-title">
      <div className="delivery-head">
        <Heading level={2} id="delivery-title">
          What goes in, what comes out
        </Heading>
        <p>There is no server behind this page. The film is made by the browser you are reading this in, so what comes out depends on it.</p>
        <a
          href="/editor/"
          className="key main"
          aria-busy={leaving || undefined}
          onClick={(event) => {
            if (event.metaKey || event.ctrlKey || event.shiftKey) return;
            event.preventDefault();
            onOpen();
          }}
        >
          Open the editor
        </a>
      </div>
      <dl>
        <div>
          <dt>Pictures</dt>
          <dd>PNG, JPEG, WebP, AVIF, GIF and BMP, up to 35 MB each. A film holds up to 40 shots.</dd>
        </div>
        <div>
          <dt>Music</dt>
          <dd>MP3, M4A, WAV, OGG and FLAC, up to 10 minutes. Or the built-in track, which is free to use.</dd>
        </div>
        <div>
          <dt>Video</dt>
          <dd aria-live="polite">
            {reach === null ? (
              t("Asking this browser what it can make…")
            ) : reach.length ? (
              <ul>
                {reach.map(({ container, size, sound }) => (
                  <li key={container}>
                    {sound
                      ? t("{format} up to {size} pixels, with {sound} sound.", { format: container === "mp4" ? "MP4" : "WebM", size, sound: sound === "aac" ? "AAC" : "Opus" })
                      : t("{format} up to {size} pixels, without sound.", { format: container === "mp4" ? "MP4" : "WebM", size })}
                  </li>
                ))}
              </ul>
            ) : (
              t("This browser cannot encode video by itself. The editor then records the film while it plays.")
            )}
          </dd>
        </div>
        <div>
          <dt>Also</dt>
          <dd>Any single frame as a PNG, and the whole project as one file that you can keep or pass on.</dd>
        </div>
        <div>
          <dt>Price</dt>
          <dd>Nothing. There is no account either.</dd>
        </div>
      </dl>
    </section>
  );
}
