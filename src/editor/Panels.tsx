"use client";
// The five panels of the editor: words, camera, shot, film and sound. What can
// be chosen is shown on the visitor's own shot.
import { ArrowLeftRight, ChevronLeft, ChevronRight, Crosshair, Drum, FilePlus2, FileUp, Film as FilmIcon, FolderOpen, ImagePlus, Music, RotateCcw, Save, Trash2, Type } from "lucide-react";
import { type RefObject, useMemo } from "react";
import { coloursOf } from "@/film/backdrop";
import { asAimed, closest, keepOn } from "@/film/camera";
import { aimedCamera, changeCamera, changeLook, changeShot, changeText, plainLook, runOf } from "@/film/edit";
import { placeIn, ratioOf } from "@/film/layout";
import { pageEnds, wholePage } from "@/film/page";
import { pictureName } from "@/film/sample";
import { longest, setLength, shortest, startsOf } from "@/film/schedule";
import { type Backdrop, backdropNames, type Camera, type Film, type Format, formats, type Frame, frames, longestBrand, longestText, type Move, moves, type Shot, type TextPlace, textPlaces, textStyles, type Transition, transitions } from "@/film/types";
import { plural, t } from "@/i18n";
import { decimal, tempoOf } from "@/player/time";
import { useMedia } from "@/player/use-player";
import { useLocale } from "@/use-locale";
import { Check, Choice, Slider } from "./controls";
import { alone, type Desk } from "./desk";
import { heightOf, Mini, widthOf } from "./Mini";
import { useLayout } from "./Stage";

type Props = { desk: Desk };

export function TextPanel({ desk, field, only, setOnly }: Props & { field: RefObject<HTMLTextAreaElement | null>; only: boolean; setOnly: (only: boolean) => void }) {
  useLocale();
  const { film, shown, index, supplies, edit } = desk;
  const shot = shown.shots[index];
  const [from, to] = runOf(film.shots, index);
  const many = to - from + 1;
  const change = (patch: Partial<Pick<Shot, "text" | "style" | "place">>, label?: string) => edit((now) => changeText(now, index, patch, !only), label);
  const ratio = ratioOf(film.format);
  // Without a headline the choices show how one would look.
  const filled = useMemo<Shot>(() => ({ ...shot, text: shot.text.trim() || t("Headline") }), [shot]);
  const styles = useMemo(() => textStyles.map((style) => ({ style, film: alone(shown, { ...filled, style }) })), [shown, filled]);
  const places = useMemo(() => textPlaces.filter((place) => placeIn(place, ratio) === place).map((place) => ({ place, film: alone(shown, { ...filled, place }) })), [shown, filled, ratio]);
  const time = shot.seconds * 0.6;
  const names: Record<TextPlace, string> = { Above: t("Above"), Below: t("Below"), Left: t("Left"), Right: t("Right"), Over: shot.picture ? t("On the picture") : t("In the middle") };
  return (
    <>
      <div className="write">
        <label htmlFor="headline">{t("Headline")}</label>
        <textarea
          ref={field}
          id="headline"
          className="field"
          rows={2}
          value={shot.text}
          maxLength={longestText}
          placeholder={t("Add a headline")}
          data-user-content=""
          dir="auto"
          onChange={(event) => change({ text: event.target.value }, `text-${shot.id}`)}
        />
        {shot.text.length > longestText - 15 ? <p className="hint">{plural(longestText - shot.text.length, "{count} more character fits", "{count} more characters fit")}</p> : null}
        {many > 1 || only ? <Check label={many > 1 ? t("Change it in all {count} shots it runs over", { count: many }) : t("Change it in all shots it runs over")} checked={!only} onChange={(all) => setOnly(!all)} /> : null}
      </div>
      <Choice legend={t("Style")} value={shot.style} onChange={(style) => change({ style })} options={styles.map(({ style, film: one }) => ({ value: style, label: t(style), picture: <Mini film={one} time={time} supplies={supplies} /> }))} />
      <Choice legend={t("Place")} value={placeIn(shot.place, ratio)} onChange={(place) => change({ place })} options={places.map(({ place, film: one }) => ({ value: place, label: names[place], picture: <Mini film={one} time={time} supplies={supplies} /> }))} />
    </>
  );
}

type AnyMove = Move | "Aimed";
export function CameraPanel({ desk }: Props) {
  useLocale();
  const { film, shown, index, supplies, edit, aim } = desk;
  const shot = shown.shots[index];
  const layout = useLayout(shown, index, supplies);
  const { camera } = shot;
  const energy = film.look.energy;
  const set = (next: Camera, label?: string) => edit((now) => changeCamera(now, index, next), label);
  // Only a picture that is longer than its window has something to scroll.
  const windowed = useMemo(() => changeShot(shown, index, { page: wholePage }), [shown, index]);
  const through = useLayout(windowed, index, supplies);
  const scrolls = !!through && through.page > through.picture.height * 1.2;
  const options = useMemo(() => (["Aimed", ...moves] as AnyMove[]).map((move) => ({ move, film: alone(shown, { ...shot, camera: move === "Aimed" ? aimedCamera(shown, shot) : { move } }) })), [shown, shot]);
  if (!shot.picture) return <p className="empty">{t("This shot is a title card. It has no picture for a camera to move over.")}</p>;
  const aimed = camera.move === "Aimed" ? asAimed(camera, energy) : null;
  const zoom = (end: "from" | "to", value: number) => {
    if (aimed && layout) set({ ...aimed, [end]: keepOn(layout, { ...aimed[end], zoom: value }) }, `zoom-${end}-${shot.id}`);
  };
  const page = shot.page && pageEnds(shot.page, camera);
  /** The film goes to where the change can be seen. */
  const scroll = (end: "from" | "to", percent: number) => {
    if (page) edit((now) => changeShot(now, index, { page: { ...page, [end]: percent / 100 } }), `page-${end}-${shot.id}`);
    desk.show(end === "from" ? 0 : 1);
  };
  return (
    <>
      {scrolls ? (
        <div className="group">
          <Check label={t("Scroll through the picture")} checked={!!page} onChange={(on) => edit((now) => changeShot(now, index, { page: on ? wholePage : undefined }))} />
          {page ? (
            <>
              <Slider label={t("Scroll from")} value={Math.round(page.from * 100)} min={0} max={100} step={1} unit="%" onChange={(value) => scroll("from", value)} />
              <Slider label={t("Scroll to")} value={Math.round(page.to * 100)} min={0} max={100} step={1} unit="%" onChange={(value) => scroll("to", value)} />
            </>
          ) : (
            <p className="hint">{t("The whole picture is shown at once. Scrolling makes it larger.")}</p>
          )}
        </div>
      ) : null}
      <Choice
        legend={t("Camera")}
        className="cameras"
        value={camera.move}
        onChange={(move) => (move === "Aimed" ? aim() : set({ move }))}
        onAgain={(move) => {
          if (move === "Aimed") aim();
        }}
        options={options.map(({ move, film: one }) => ({
          value: move,
          label: move === "Aimed" ? t("Aim") : t(move),
          picture: (
            <span className="move-picture" data-move={move} data-ltr="" style={{ width: widthOf(film.format) }}>
              <Mini film={one} time={0} supplies={supplies} runs={[0, shot.seconds]} flat />
              <i />
              <i />
            </span>
          ),
        }))}
        hint={aimed ? undefined : t("The light frame is where the camera starts, the orange one where it stops.")}
      />
      {aimed ? (
        <>
          <div className="row">
            <button type="button" className="key" onClick={aim}>
              <Crosshair size={18} aria-hidden="true" />
              {t("Move the frames")}
            </button>
            <button type="button" className="key" onClick={() => set({ ...aimed, from: aimed.to, to: aimed.from, spot: undefined })}>
              <ArrowLeftRight size={18} aria-hidden="true" />
              {t("Swap start and end")}
            </button>
          </div>
          <Check label={t("A pointer goes to the spot and clicks")} checked={!!aimed.pointer} onChange={(on) => set({ ...aimed, pointer: on || undefined })} />
          <Slider label={t("Zoom at the start")} value={aimed.from.zoom} min={1} max={closest} step={0.05} onChange={(value) => zoom("from", value)} />
          <Slider label={t("Zoom at the end")} value={aimed.to.zoom} min={1} max={closest} step={0.05} onChange={(value) => zoom("to", value)} />
        </>
      ) : camera.move === "Static" ? null : (
        <Slider label={t("Motion intensity")} value={energy} min={0} max={100} step={1} unit="%" onChange={(value) => edit((now) => changeLook(now, { energy: value }), "energy")} hint={t("Counts for every ready-made move in this film.")} />
      )}
    </>
  );
}

function Backdrops({ value, film, onChange, legend }: { value: Backdrop | undefined; film?: Backdrop; onChange: (backdrop: Backdrop | undefined) => void; legend: string }) {
  const own = value?.startsWith("#") ? value : "#3a6b4f";
  const swatch = (backdrop: Backdrop) => {
    const { ground, shape, ink } = coloursOf(backdrop);
    return { "--ground": ground, "--shape": shape, "--ink": ink } as React.CSSProperties;
  };
  return (
    <fieldset className="choice backdrops">
      <legend>
        {legend}
        <span>{value === undefined ? t("As in the film") : value.startsWith("#") ? t("Your own colour") : t(value)}</span>
      </legend>
      <div className="choice-row">
        {film ? (
          <label title={t("As in the film")} style={swatch(film)} data-current={value === undefined || undefined}>
            <input type="radio" name={legend} checked={value === undefined} onChange={() => onChange(undefined)} />
            <FilmIcon size={18} aria-hidden="true" />
            <span className="unseen">{t("As in the film")}</span>
          </label>
        ) : null}
        {backdropNames.map((name) => (
          <label key={name} title={t(name)} style={swatch(name)} data-current={value === name || undefined}>
            <input type="radio" name={legend} checked={value === name} onChange={() => onChange(name)} />
            <span className="unseen">{t(name)}</span>
          </label>
        ))}
        <label title={t("Your own colour")} className="own-colour" style={swatch(own as Backdrop)} data-current={value?.startsWith("#") || undefined}>
          <input type="color" value={own} aria-label={t("Your own colour")} onChange={(event) => onChange(event.target.value as Backdrop)} />
        </label>
      </div>
    </fieldset>
  );
}

const frameNames = (): Record<Frame, string> => ({ Browser: t("Browser"), Phone: t("Phone"), Shadow: t("Shadow"), Plain: t("Plain") });

type Way = Transition | "Film";
export function ShotPanel({ desk }: Props) {
  useLocale();
  const { film, shown, index, shot, supplies, beats, edit } = desk;
  const start = startsOf(film.shots)[index];
  const inShot = beats.filter((beat) => beat >= start - 0.02 && beat < start + shot.seconds - 0.02);
  /** The end of the shot one beat further, or one beat back. */
  const byBeat = (way: 1 | -1) => {
    const end = start + shot.seconds;
    const next = way > 0 ? beats.find((beat) => beat > end + 0.02) : beats.findLast((beat) => beat < end - 0.02 && beat >= start + shortest);
    if (next !== undefined) edit((now) => ({ ...now, shots: setLength(now.shots, index, next - start) }));
  };
  const before = shown.shots[index - 1];
  const now = shown.shots[index];
  const ways = useMemo(() => {
    if (!before) return [];
    const pair = (enter: Transition): Film => ({ ...shown, sound: null, look: { ...shown.look, blend: 0.8 }, shots: [{ ...before, seconds: 1, enter: "Cut" }, { ...now, seconds: 1.6, enter }] });
    return (["Film", ...transitions] as Way[]).map((way) => ({ way, film: pair(way === "Film" ? shown.look.transition : way) }));
  }, [shown, before, now]);
  const mounts = useMemo(() => (["Film", ...frames] as (Frame | "Film")[]).map((frame) => ({ frame, film: alone(shown, { ...now, frame: frame === "Film" ? undefined : frame, camera: { move: "Static" }, text: "" }) })), [shown, now]);
  const names = frameNames();
  return (
    <>
      <div className="group">
        <Slider label={t("Length")} value={shot.seconds} min={shortest} max={longest} reach={8} step={0.1} unit="s" onChange={(value) => edit((one) => ({ ...one, shots: setLength(one.shots, index, value) }), `length-${shot.id}`)} />
        {beats.length > 1 ? (
          <div className="row">
            <button type="button" className="key" onClick={() => byBeat(-1)} disabled={inShot.length < 2} title={inShot.length < 2 ? t("The shot cannot be shorter than one beat.") : undefined}>
              {t("One beat less")}
            </button>
            <button type="button" className="key" onClick={() => byBeat(1)}>
              {t("One beat more")}
            </button>
            <p className="hint">{plural(inShot.length, "{count} beat", "{count} beats")}</p>
          </div>
        ) : null}
      </div>
      <div className="group">
        <h3>{t("Order")}</h3>
        <div className="row">
          <button type="button" className="key" onClick={() => desk.move(-1)} disabled={index === 0} title={index === 0 ? t("This is the first shot.") : undefined}>
            <ChevronLeft size={18} aria-hidden="true" />
            {t("Move left")}
          </button>
          <button type="button" className="key" onClick={() => desk.move(1)} disabled={index === film.shots.length - 1} title={index === film.shots.length - 1 ? t("This is the last shot.") : undefined}>
            {t("Move right")}
            <ChevronRight size={18} aria-hidden="true" />
          </button>
          <p className="hint">{t("Shot {number}", { number: `${index + 1} / ${film.shots.length}` })}</p>
        </div>
      </div>
      {before ? (
        <Choice
          legend={t("Way in")}
          value={(shot.enter ?? "Film") as Way}
          onChange={(way) => edit((one) => changeShot(one, index, { enter: way === "Film" ? undefined : way }))}
          options={ways.map(({ way, film: one }) => ({ value: way, label: way === "Film" ? t("As in the film") : t(way), picture: <Mini film={one} time={(way === "Film" ? film.look.transition : way) === "Cut" ? 1.4 : 1.36} supplies={supplies} runs={[0.7, 2.1]} /> }))}
        />
      ) : (
        <p className="hint">{t("This is the first shot, so there is no transition into it.")}</p>
      )}
      <Backdrops legend={t("Backdrop")} value={shot.backdrop} film={film.look.backdrop} onChange={(backdrop) => edit((one) => changeShot(one, index, { backdrop }), backdrop?.startsWith("#") ? `backdrop-${shot.id}` : undefined)} />
      {shot.picture ? (
        <Choice
          legend={t("Frame")}
          value={(shot.frame ?? "Film") as Frame | "Film"}
          onChange={(frame) => edit((one) => changeShot(one, index, { frame: frame === "Film" ? undefined : frame }))}
          options={mounts.map(({ frame, film: one }) => ({ value: frame, label: frame === "Film" ? t("As in the film") : names[frame], picture: <Mini film={one} time={0} supplies={supplies} /> }))}
        />
      ) : null}
      <div className="group">
        <h3>{t("Picture")}</h3>
        <p className="file" data-user-content="" dir="auto">
          {pictureName(shot)}
        </p>
        <div className="row">
          <button type="button" className="key" onClick={desk.replacePicture}>
            <ImagePlus size={18} aria-hidden="true" />
            {shot.picture ? t("Replace screenshot") : t("Add a screenshot")}
          </button>
          {shot.picture ? (
            <button type="button" className="key" onClick={() => edit((one) => changeShot(one, index, { picture: null, page: undefined, frame: undefined, place: "Over", camera: { move: "Static" } }))}>
              <Type size={18} aria-hidden="true" />
              {t("Only the headline")}
            </button>
          ) : null}
        </div>
      </div>
    </>
  );
}

export function FilmPanel({ desk }: Props) {
  useLocale();
  const { film, shown, index, supplies, edit } = desk;
  const { look } = film;
  const shot = shown.shots[index];
  const shapes = useMemo(() => formats.map((format) => ({ format, film: alone({ ...shown, format }, shot) })), [shown, shot]);
  // A title card has no frame and a logo none either, so the next shot with a picture shows them.
  const pictured = shot.picture && !shot.frame ? shot : (shown.shots.find((one) => one.picture && !one.frame) ?? shot);
  const mounts = useMemo(() => frames.map((frame) => ({ frame, film: alone({ ...shown, look: { ...shown.look, frame } }, { ...pictured, frame: undefined, camera: { move: "Static" }, text: "" }) })), [shown, pictured]);
  const own = film.shots.some((one) => one.backdrop || one.enter || one.frame);
  // Four in a row: a little smaller than three.
  const height = Math.round(heightOf(film.format) * 0.78);
  const names = frameNames();
  return (
    <>
      <Choice legend={t("Shape")} className="shapes-choice" value={film.format} onChange={(format: Format) => edit((now) => ({ ...now, format }))} options={shapes.map(({ format, film: one }) => ({ value: format, label: format, picture: <Mini film={one} time={shot.seconds * 0.6} supplies={supplies} height={66} fixed /> }))} />
      <Choice legend={t("Frame")} className="four" value={look.frame} onChange={(frame) => edit((now) => changeLook(now, { frame }))} options={mounts.map(({ frame, film: one }) => ({ value: frame, label: names[frame], picture: <Mini film={one} time={0} supplies={supplies} height={height} /> }))} />
      <Backdrops legend={t("Backdrop of the film")} value={look.backdrop} onChange={(backdrop) => backdrop && edit((now) => changeLook(now, { backdrop }), backdrop.startsWith("#") ? "backdrop" : undefined)} />
      <Choice legend={t("Transition")} className="words" value={look.transition} onChange={(transition) => edit((now) => changeLook(now, { transition }))} options={transitions.map((transition) => ({ value: transition, label: t(transition) }))} />
      {look.transition === "Cut" && !film.shots.some((one) => one.enter && one.enter !== "Cut") ? null : <Slider label={t("Transition length")} value={look.blend} min={0.1} max={1} step={0.05} unit="s" onChange={(blend) => edit((now) => changeLook(now, { blend }), "blend")} />}
      <Slider label={t("Motion intensity")} value={look.energy} min={0} max={100} step={1} unit="%" onChange={(energy) => edit((now) => changeLook(now, { energy }), "energy")} />
      <div className="write">
        <label htmlFor="brand">{t("Brand line")}</label>
        <input id="brand" className="field" type="text" value={look.brand} maxLength={longestBrand} placeholder={t("Shown across all shots")} data-user-content="" dir="auto" autoComplete="off" onChange={(event) => edit((now) => changeLook(now, { brand: event.target.value }), "brand")} />
      </div>
      {own ? (
        <button type="button" className="key wide" onClick={() => edit(plainLook)}>
          {t("Use this look in every shot")}
        </button>
      ) : null}
      <div className="group">
        <h3>{t("Project")}</h3>
        <div className="row">
          <button type="button" className="key" onClick={desk.saveProject}>
            <Save size={18} aria-hidden="true" />
            {t("Save project")}
          </button>
          <button type="button" className="key" onClick={desk.openProject}>
            <FolderOpen size={18} aria-hidden="true" />
            {t("Open project")}
          </button>
          <button type="button" className="key" onClick={desk.startNew}>
            <FilePlus2 size={18} aria-hidden="true" />
            {t("New film")}
          </button>
          <button type="button" className="key" onClick={desk.startSample}>
            <RotateCcw size={18} aria-hidden="true" />
            {t("Sample film")}
          </button>
        </div>
      </div>
    </>
  );
}

const counts = [1, 2, 4] as const;
export function SoundPanel({ desk }: Props) {
  useLocale();
  const { film, heard, track, lost, speed, beats, edit } = desk;
  const touch = useMedia("(hover: none)");
  const { sound } = film;
  if (!sound)
    return (
      <div className="empty">
        <p>{t("This film has no sound. With music, its beats show you where to cut.")}</p>
        <button type="button" className="key" onClick={desk.addSound}>
          <FileUp size={18} aria-hidden="true" />
          {t("Add music")}
        </button>
        <button type="button" className="key" onClick={desk.useBuiltIn}>
          <Music size={18} aria-hidden="true" />
          {t("Use the built-in track")}
        </button>
      </div>
    );
  const set = (change: Partial<typeof sound>, label?: string) => edit((now) => (now.sound ? { ...now, sound: { ...now.sound, ...change } } : now), label);
  const long = track?.buffer.duration ?? 16;
  const steady = beats.length > 1;
  return (
    <>
      <div className="group">
        <h3>{t("Soundtrack")}</h3>
        <p className="file" data-user-content="" dir="auto">
          {sound.media ? sound.name : t("Built-in track")}
        </p>
        <div className="row">
          <button type="button" className="key" onClick={desk.addSound}>
            <FileUp size={18} aria-hidden="true" />
            {sound.media ? t("Replace music") : t("Add music")}
          </button>
          {sound.media ? (
            <button type="button" className="key" onClick={desk.useBuiltIn}>
              <Music size={18} aria-hidden="true" />
              {t("Use the built-in track")}
            </button>
          ) : null}
          <button type="button" className="key" onClick={desk.removeSound}>
            <Trash2 size={18} aria-hidden="true" />
            {t("Remove soundtrack")}
          </button>
        </div>
      </div>
      <div className="group beats">
        <h3>{t("Beats")}</h3>
        {heard === null ? (
          <p aria-live="polite">{lost ? t("The music of this film is missing. Add it again, or remove it.") : t("Finding the beats…")}</p>
        ) : steady ? (
          <>
            <p>{t("{tempo} beats a minute. Each one is a tick on the sound track.", { tempo: speed ? tempoOf(speed) : "" })}</p>
            <button type="button" className="key wide" onClick={desk.fit}>
              <Drum size={18} aria-hidden="true" />
              {t("Fit cuts to the beat")}
            </button>
            <div className="row">
              <span id="every">{t("Beats for every shot")}</span>
              <div className="row">
                {counts.map((count) => (
                  <button key={count} type="button" className="key" aria-describedby="every" onClick={() => desk.every(count)}>
                    {decimal(count)}
                  </button>
                ))}
              </div>
            </div>
            <Check label={t("Snap cuts to the beat")} checked={desk.snap} onChange={desk.setSnap} />
          </>
        ) : (
          <p>{t("No steady beat was found in this track. You can still place the cuts by hand, next to the waveform.")}</p>
        )}
        <p>{touch ? t("To cut by ear, play the film and tap “End here” on the beat that should end a shot.") : t("To cut by ear, play the film and press C on the beat that should end a shot.")}</p>
      </div>
      <Slider label={t("Volume")} value={sound.volume} min={0} max={100} step={1} unit="%" onChange={(volume) => set({ volume }, "volume")} />
      <Slider label={t("Music start")} value={sound.start} min={0} max={Math.max(0.1, Math.floor((long - 0.1) * 10) / 10)} step={0.1} unit="s" onChange={(start) => set({ start }, "start")} hint={t("You can also drag the waveform.")} />
      <Check label={t("Fade out at the end")} checked={sound.fade} onChange={(fade) => set({ fade })} />
    </>
  );
}
