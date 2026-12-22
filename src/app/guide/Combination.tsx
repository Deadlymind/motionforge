"use client";
import { useSyncExternalStore } from "react";
import { printed } from "@/kit";

const never = () => () => undefined;

/** Keys as this device prints them. The page itself is built without knowing the device. */
export function Combination({ keys }: { keys: string }) {
  const shown = useSyncExternalStore(
    never,
    () => printed(keys).join("\n"),
    () => printed(keys, false).join("\n"),
  );
  return (
    <span className="k-keys" translate="no">
      {shown.split("\n").map((key) => (
        <kbd key={key}>{key}</kbd>
      ))}
    </span>
  );
}
