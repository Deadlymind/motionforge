"use client";
import { removeKey } from "@/kit";
import { Heading } from "./Heading";
import "./pages.css";

export default function ErrorPage({ retry, reset }: { retry?: () => void; reset?: () => void }) {
  return (
    <section className="offline-frame">
      <svg viewBox="0 0 160 90" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 0 160 90M160 0 0 90" vectorEffect="non-scaling-stroke" />
      </svg>
      <div>
        <Heading level={1}>This page has stopped</Heading>
        <p>Try again first. If it stops once more, the film that this browser keeps may be the reason, and you can start without it.</p>
        <div className="offline-links">
          <button type="button" className="key main" onClick={() => (retry ?? reset)?.()}>
            Try again
          </button>
          <button type="button" className="key" onClick={() => void removeKey("editor").catch(() => undefined).then(() => location.reload())}>
            Forget the kept film
          </button>
        </div>
      </div>
    </section>
  );
}
