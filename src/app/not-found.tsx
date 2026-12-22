import { Heading } from "./Heading";
import "./pages.css";

export const metadata = {
  title: { absolute: "Page not found | MotionForge" },
  robots: { index: false },
};
export default function NotFound() {
  return (
    <section className="offline-frame">
      <svg viewBox="0 0 160 90" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 0 160 90M160 0 0 90" vectorEffect="non-scaling-stroke" />
      </svg>
      <div>
        <Heading level={1}>Page not found</Heading>
        <p>It may have ended up on the cutting-room floor. The rest of the film is still here.</p>
        <div className="offline-links">
          <a href="/editor/" className="key main">
            Open editor
          </a>
          <a href="/" className="key">
            Home
          </a>
        </div>
      </div>
    </section>
  );
}
