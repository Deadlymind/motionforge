import type { PointerEvent as ReactPointerEvent } from "react";

/**
 * Follows one finger, or the mouse, from the press until it lets go. Other fingers are left out.
 * The window listens, because the element may be gone before the drag ends. Escape gives the drag
 * up, and so does the browser when it needs the finger for something else: then `dropped` is true.
 */
export function followPointer(event: ReactPointerEvent, onMove: (event: PointerEvent) => void, onEnd: (event: PointerEvent, dropped: boolean) => void): void {
  const { pointerId } = event;
  event.currentTarget.setPointerCapture(pointerId);
  const control = new AbortController();
  const { signal } = control;
  let last = event.nativeEvent;
  const end = (dropped: boolean) => {
    control.abort();
    onEnd(last, dropped);
  };
  const follow = (act: () => void) => (next: PointerEvent) => {
    if (next.pointerId !== pointerId) return;
    last = next;
    act();
  };
  window.addEventListener(
    "pointermove",
    follow(() => onMove(last)),
    { signal },
  );
  window.addEventListener(
    "pointerup",
    follow(() => end(false)),
    { signal },
  );
  window.addEventListener(
    "pointercancel",
    follow(() => end(true)),
    { signal },
  );
  window.addEventListener(
    "keydown",
    (stroke) => {
      if (stroke.key !== "Escape") return;
      stroke.preventDefault();
      stroke.stopPropagation();
      end(true);
    },
    { signal, capture: true },
  );
}
