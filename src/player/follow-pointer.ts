import type { PointerEvent as ReactPointerEvent } from "react";

/**
 * Follows one finger, or the mouse, from the press until it lets go. Other fingers are left out.
 * The window listens, because the element may be gone before the drag ends.
 */
export function followPointer(event: ReactPointerEvent, onMove: (event: PointerEvent) => void, onEnd: (event: PointerEvent) => void): void {
  const { pointerId } = event;
  event.currentTarget.setPointerCapture(pointerId);
  const move = (next: PointerEvent) => {
    if (next.pointerId === pointerId) onMove(next);
  };
  const end = (last: PointerEvent) => {
    if (last.pointerId !== pointerId) return;
    window.removeEventListener("pointermove", move);
    window.removeEventListener("pointerup", end);
    window.removeEventListener("pointercancel", end);
    onEnd(last);
  };
  window.addEventListener("pointermove", move);
  window.addEventListener("pointerup", end);
  window.addEventListener("pointercancel", end);
}
