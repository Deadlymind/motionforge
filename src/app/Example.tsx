"use client";

import { useEffect, useRef } from "react";
import { t } from "@/i18n";
import { paint } from "../tool/film";
import { startingFilm, usePresentation } from "../tool/presentation";
import { product } from "./product";

export function Example() {
  const view = usePresentation(startingFilm);
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    const c = canvas?.getContext("2d");
    if (canvas && c)
      paint(c, canvas.width, canvas.height, 0, view.scenes, view.look, view.copy);
  }, [view]);

  // Keep the pre-rendered English poster for initial loading and no-JS clients.
  if (view.lang === "en") {
    return (
      <img src="/example.jpg" alt={product.headline} width="1360" height="766" fetchPriority="high" />
    );
  }
  return (
    <canvas
      ref={ref}
      width={1360}
      height={766}
      translate="no"
      role="img"
      aria-label={t(product.headline)}
    />
  );
}
