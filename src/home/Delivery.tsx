"use client";
import { useEffect, useState } from "react";
import { t } from "@/i18n";
import { codecFor, type Container, containers, soundCodecFor } from "@/output/presets";
import { useLocale } from "@/use-locale";

type Reach = { container: Container; width: number; height: number; rate: number; sound: "aac" | "opus" | null };
const sizes = [
  { width: 3840, height: 2160, rate: 60 },
  { width: 3840, height: 2160, rate: 30 },
  { width: 1920, height: 1080, rate: 60 },
  { width: 1920, height: 1080, rate: 30 },
  { width: 1280, height: 720, rate: 30 },
];

/** Asks this browser what it can encode, largest first. */
async function reachOf(container: Container): Promise<Reach | null> {
  for (const { width, height, rate } of sizes) {
    if (await codecFor(container, width, height, rate)) return { container, width, height, rate, sound: (await soundCodecFor(container))?.name ?? null };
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
        <h2 id="delivery-title">What goes in, what comes out</h2>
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
          <dd>PNG, JPEG, WebP, AVIF and GIF, up to 35 MB each. A film holds up to 40 shots.</dd>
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
                {reach.map(({ container, width, height, rate, sound }) => (
                  <li key={container}>
                    {sound
                      ? t("{format} up to {size} pixels at {rate} frames a second, with {sound} sound.", { format: container === "mp4" ? "MP4" : "WebM", size: `${width} × ${height}`, rate, sound: sound === "aac" ? "AAC" : "Opus" })
                      : t("{format} up to {size} pixels at {rate} frames a second, without sound.", { format: container === "mp4" ? "MP4" : "WebM", size: `${width} × ${height}`, rate })}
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
