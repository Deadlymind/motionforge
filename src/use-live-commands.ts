"use client";
import { useEffect, useRef } from "react";
import { useCommands } from "@/kit";
import type { Listed } from "@/kit/commands";

/**
 * Commands that work on a film. The palette keeps the functions it was given when the list last
 * looked different, and the film may have changed since then. So a command looks for its newest
 * version at the moment it runs.
 */
export function useLiveCommands(commands: readonly Listed[]): void {
  const newest = useRef(commands);
  useEffect(() => {
    newest.current = commands;
  });
  useCommands(commands.map((command) => (command.run ? { ...command, run: () => newest.current.find(({ id }) => id === command.id)?.run?.() } : command)));
}
