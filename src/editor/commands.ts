// Everything the editor can do, with its keys. The palette and the sheet of
// shortcuts are made from this list.
import { t } from "@/i18n";
import type { Command } from "@/kit";
import type { Listed } from "@/kit/commands";
import { lengthOf } from "@/film/schedule";
import type { Player } from "@/player/player";
import type { Desk } from "./desk";

type View = {
  playing: boolean;
  history: { undo: () => void; redo: () => void; canUndo: boolean; canRedo: boolean };
  write: () => void;
  openExport: () => void;
  saveFrame: () => void;
  zoomBy: (factor: number) => void;
  /** Missing while the whole film is in view already. */
  fitAll?: () => void;
  /** Missing while the camera is not being aimed. */
  stopAiming?: () => void;
};

/** What cannot be done at the moment stays in the sheet of shortcuts, also when a clip or a frame of the camera has a use of its own for the same key. */
const always = ({ when, run, ...command }: Command): Listed => (when === false ? { ...command, id: `${command.id}-later` } : { ...command, run });

export function commandsOf(desk: Desk, player: Player, { playing, history, write, openExport, saveFrame, zoomBy, fitAll, stopAiming }: View): Listed[] {
  const { film, index, shot } = desk;
  const step = (by: number) => () => {
    player.pause();
    player.seek(player.time + by);
  };
  const last = film.shots.length - 1;
  const of = (group: string, list: Command[]): Listed[] => list.map((command) => ({ ...always(command), group }));
  return [
    ...of(t("Play"), [
      { id: "play", title: playing ? t("Pause") : t("Play"), keys: "space", run: player.toggle },
      { id: "play-shot", title: t("Play this shot"), keys: "shift+space", run: desk.playShot },
      { id: "previous", title: t("Previous shot"), keys: "arrowup", run: () => desk.goTo(index - 1), when: index > 0 },
      { id: "next", title: t("Next shot"), keys: "arrowdown", run: () => desk.goTo(index + 1), when: index < last },
      { id: "back", title: t("One frame back"), keys: "arrowleft", run: step(-1 / 30), onlyKeys: true },
      { id: "forward", title: t("One frame forward"), keys: "arrowright", run: step(1 / 30), onlyKeys: true },
      { id: "back-more", title: t("One second back"), keys: "shift+arrowleft", run: step(-1), onlyKeys: true },
      { id: "forward-more", title: t("One second forward"), keys: "shift+arrowright", run: step(1), onlyKeys: true },
      { id: "start", title: t("To the beginning"), keys: "home", run: () => player.seek(0) },
      { id: "end", title: t("To the end"), keys: "end", run: () => player.seek(lengthOf(film.shots)) },
      { id: "mute", title: player.muted ? t("Turn the sound on") : t("Turn the sound off"), run: () => player.setMuted(!player.muted) },
    ]),
    ...of(t("Edit"), [
      { id: "undo", title: t("Undo"), keys: "mod+z", run: history.undo, when: history.canUndo, whileWriting: false },
      { id: "redo", title: t("Redo"), keys: ["mod+shift+z", "mod+y"], run: history.redo, when: history.canRedo, whileWriting: false },
      { id: "split", title: t("Split"), keys: "mod+b", run: desk.split },
      { id: "end-here", title: t("End the shot here"), keys: "c", run: desk.endHere },
      { id: "duplicate", title: t("Duplicate"), keys: "mod+d", run: desk.duplicate },
      { id: "delete", title: t("Delete"), keys: ["delete", "backspace"], run: desk.remove, when: last > 0 },
      { id: "left", title: t("Move the shot left"), keys: "alt+arrowleft", run: () => desk.move(-1), when: index > 0 },
      { id: "right", title: t("Move the shot right"), keys: "alt+arrowright", run: () => desk.move(1), when: index < last },
      { id: "write", title: t("Write the headline"), keys: "enter", run: write },
      { id: "aim", title: t("Aim the camera"), run: desk.aim, when: !!shot.picture },
      { id: "aim-end", title: t("Finish aiming"), keys: "escape", run: () => stopAiming?.(), when: !!stopAiming },
      { id: "fit", title: t("Fit cuts to the beat"), run: desk.fit, when: desk.beats.length > 1 },
      { id: "card", title: t("Add a title card"), run: desk.addCard },
    ]),
    ...of(t("File"), [
      { id: "export", title: t("Export video"), keys: "mod+s", run: openExport },
      { id: "frame", title: t("Save frame as PNG"), run: saveFrame },
      { id: "add", title: t("Add screenshots"), keys: "mod+o", run: desk.addPictures },
      { id: "music", title: t("Add music"), run: desk.addSound },
      { id: "project", title: t("Save project"), keys: "mod+shift+s", run: desk.saveProject },
      { id: "open", title: t("Open project"), run: desk.openProject },
      { id: "new", title: t("New film"), run: desk.startNew },
      { id: "sample", title: t("Sample film"), run: desk.startSample },
    ]),
    ...of(t("View"), [
      { id: "zoom-in", title: t("Zoom the timeline in"), keys: ["=", "plus"], run: () => zoomBy(1.5) },
      { id: "zoom-out", title: t("Zoom the timeline out"), keys: "-", run: () => zoomBy(1 / 1.5) },
      { id: "zoom-fit", title: t("Show the whole film"), run: () => fitAll?.(), when: !!fitAll },
    ]),
    // The end of a clip and the frames of the camera listen for these themselves, while they have the focus.
    ...[
      { id: "edge-longer", title: t("Make the shot longer"), keys: "arrowright" },
      { id: "edge-shorter", title: t("Make the shot shorter"), keys: "arrowleft" },
      { id: "edge-second", title: t("In steps of one second"), keys: ["shift+arrowleft", "shift+arrowright"] },
      { id: "edge-cut", title: t("Move only the cut"), keys: ["alt+arrowleft", "alt+arrowright"] },
      { id: "edge-drop", title: t("Give up a drag"), keys: "escape" },
    ].map((command) => ({ ...command, group: t("On the end of a clip") })),
    ...[
      { id: "frame-move", title: t("Move the frame"), keys: ["arrowleft", "arrowright", "arrowup", "arrowdown"] },
      { id: "frame-closer", title: t("Come closer"), keys: "plus" },
      { id: "frame-away", title: t("Move away"), keys: "-" },
    ].map((command) => ({ ...command, group: t("On a frame of the camera") })),
  ];
}
