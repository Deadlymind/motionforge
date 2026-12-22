"use client";
// The row between the film and the timeline: play, cut, and the scale.
import { ArrowLeftToLine, CopyPlus, Drum, ImagePlus, Magnet, Minus, MoveHorizontal, Pause, Play, Plus, SkipBack, SkipForward, SquareSplitHorizontal, Trash2, Type, Volume2, VolumeX } from "lucide-react";
import type { ReactNode } from "react";
import { lengthOf, mostShots } from "@/film/schedule";
import { t } from "@/i18n";
import type { Player } from "@/player/player";
import { Timecode } from "@/player/Timecode";
import { useMuted, usePlaying } from "@/player/use-player";
import { useLocale } from "@/use-locale";
import type { Desk } from "./desk";

type Props = { desk: Desk; player: Player; onZoom: (factor: number) => void; onFit: () => void; fits: boolean };

export function Deck({ desk, player, onZoom, onFit, fits }: Props) {
  useLocale();
  const playing = usePlaying(player);
  const muted = useMuted(player);
  const { film, index } = desk;
  const full = film.shots.length >= mostShots;
  const last = film.shots.length < 2;
  const steady = desk.beats.length > 1;
  const reason = full ? t("A film holds up to {count} shots.", { count: mostShots }) : undefined;
  return (
    <div className="deck">
      <div className="deck-part deck-transport" data-ltr="">
        <Tool name={t("Previous shot")} icon={<SkipBack size={20} fill="currentColor" aria-hidden="true" />} onClick={() => desk.goTo(index - 1)} disabled={index === 0} title={index === 0 ? t("This is the first shot.") : undefined} />
        <button type="button" className="deck-play" onClick={player.toggle} aria-label={playing ? t("Pause") : t("Play")} title={playing ? t("Pause") : t("Play")}>
          {playing ? <Pause size={24} fill="currentColor" strokeWidth={0} aria-hidden="true" /> : <Play size={24} fill="currentColor" strokeWidth={0} aria-hidden="true" />}
        </button>
        <Tool name={t("Next shot")} icon={<SkipForward size={20} fill="currentColor" aria-hidden="true" />} onClick={() => desk.goTo(index + 1)} disabled={index === film.shots.length - 1} title={index === film.shots.length - 1 ? t("This is the last shot.") : undefined} />
        <Timecode player={player} length={lengthOf(film.shots)} />
      </div>
      {/* One row that can be pushed sideways where there is little room. */}
      <div className="deck-tools">
        <div className="deck-part deck-add">
          <Tool name={t("Add screenshots")} label={t("Add")} shown icon={<ImagePlus size={19} aria-hidden="true" />} onClick={desk.addPictures} disabled={full} title={reason} />
        </div>
        <div className="deck-part deck-cut">
          <Tool name={t("Split")} shown icon={<SquareSplitHorizontal size={19} aria-hidden="true" />} onClick={desk.split} disabled={full} title={reason ?? t("Cut the shot in two at the playhead")} />
          <Tool name={t("End here")} shown icon={<ArrowLeftToLine size={19} aria-hidden="true" />} onClick={desk.endHere} title={t("End the shot at the playhead, also while the film plays")} />
          <Tool name={t("Duplicate")} shown icon={<CopyPlus size={19} aria-hidden="true" />} onClick={desk.duplicate} disabled={full} title={reason} />
          <Tool name={t("Title card")} shown icon={<Type size={19} aria-hidden="true" />} onClick={desk.addCard} disabled={full} title={reason ?? t("Add a shot with only a headline")} />
          <Tool name={t("Delete")} shown icon={<Trash2 size={19} aria-hidden="true" />} onClick={desk.remove} disabled={last} title={last ? t("A film needs at least one shot.") : t("Delete the shot and close the gap")} />
        </div>
        <div className="deck-part deck-beat">
          <Tool name={t("Fit cuts to the beat")} shown icon={<Drum size={19} aria-hidden="true" />} onClick={desk.fit} disabled={!steady} title={steady ? t("Put every cut on the nearest beat") : t("There is no beat to fit to. Add music with a steady beat.")} />
          <Tool name={t("Snap cuts to the beat")} label={t("Snap")} shown pressed={desk.snap && steady} icon={<Magnet size={19} aria-hidden="true" />} onClick={() => desk.setSnap(!desk.snap)} disabled={!steady} title={steady ? t("Snap cuts to the beat") : t("There is no beat to fit to. Add music with a steady beat.")} />
        </div>
      </div>
      <div className="deck-part deck-scale" data-ltr="">
        <Tool name={muted ? t("Turn the sound on") : t("Turn the sound off")} icon={muted ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />} onClick={() => player.setMuted(!muted)} />
        <Tool name={t("Zoom the timeline out")} icon={<Minus size={19} aria-hidden="true" />} onClick={() => onZoom(1 / 1.5)} />
        <Tool name={t("Show the whole film")} className="deck-fit" icon={<MoveHorizontal size={19} aria-hidden="true" />} onClick={onFit} disabled={fits} title={fits ? t("The whole film is in view.") : undefined} />
        <Tool name={t("Zoom the timeline in")} icon={<Plus size={19} aria-hidden="true" />} onClick={() => onZoom(1.5)} />
      </div>
    </div>
  );
}

type ToolProps = {
  name: string;
  /** What is written on the button, when that is shorter than its name. */
  label?: string;
  icon: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  /** For a switch: whether it is on. */
  pressed?: boolean;
  /** Has its name beside the icon or below it, where there is room. */
  shown?: boolean;
  title?: string;
  className?: string;
};
function Tool({ name, label = name, icon, onClick, disabled, pressed, shown = false, title = name, className = "" }: ToolProps) {
  return (
    <button type="button" className={`${shown ? "tool" : "icon-button"} ${className}`} aria-label={name} aria-pressed={pressed} title={title} disabled={disabled} onClick={onClick}>
      {icon}
      {shown ? <span>{label}</span> : null}
    </button>
  );
}
