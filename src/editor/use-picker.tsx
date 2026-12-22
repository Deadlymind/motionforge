"use client";
import { type ReactNode, useCallback, useRef } from "react";

/** A hidden file field for one file, and the function that opens it. */
export function usePicker(accept: string, onFile: (file: File) => void): { pick: () => void; field: ReactNode } {
  const input = useRef<HTMLInputElement>(null);
  const pick = useCallback(() => input.current?.click(), []);
  const field = (
    <input
      ref={input}
      type="file"
      hidden
      accept={accept}
      onChange={(event) => {
        const [file] = event.currentTarget.files ?? [];
        // The same file can then be picked twice in a row.
        event.currentTarget.value = "";
        if (file) onFile(file);
      }}
    />
  );
  return { pick, field };
}
