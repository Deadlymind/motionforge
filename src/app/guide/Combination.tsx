"use client";
import { printed, useApple } from "@/kit";

/** Keys as this device prints them. The page itself is built without knowing the device. */
export function Combination({ keys }: { keys: string }) {
  return (
    <span className="k-keys" translate="no">
      {printed(keys, useApple()).map((key) => (
        <kbd key={key}>{key}</kbd>
      ))}
    </span>
  );
}
