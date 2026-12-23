"use client";
import { t } from "@/i18n";
import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Images,
  Music,
  Plus,
  RotateCcw,
  Trash2,
  Undo2,
  Redo2,
  X,
} from "lucide-react";
import { Studio, Formats, Slider } from "./Studio";
import { startingFilm, usePresentation, type Dashboard } from "./presentation";
import { cue, duration, paint, themes, type Look, type Scene } from "./film";
import { download, message } from "./media";
import { type Film, historyWith, pack, unpack } from "./project";
import { loadImage } from "./photos";
import { decode } from "./decode";
import "./studio.css";

function Thumbnail({ scene, look, copy }: { scene: Scene; look: Look; copy: Dashboard }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const c = ref.current?.getContext("2d");
    if (c) paint(c, 272, 153, 0.9, [scene], look, copy);
  }, [scene, look, copy]);
  return <canvas ref={ref} width={272} height={153} />;
}

export default function MotionForge() {
  const [film, setFilm] = useState(startingFilm);
  const { scenes, active, look, format, audio } = film;
  const view = usePresentation(film);
  const { lang } = view;
  const numbers = useMemo(() => ({
    number: new Intl.NumberFormat(lang),
    shot: new Intl.NumberFormat(lang, { minimumIntegerDigits: 2 }),
    length: new Intl.NumberFormat(lang, { style: "unit", unit: "second", unitDisplay: "narrow" }),
  }), [lang]);
  const [past, setPast] = useState<Film[]>([]);
  const [future, setFuture] = useState<Film[]>([]);
  const group = useRef({ key: "", time: 0 });
  const [seek, setSeek] = useState({ time: 0 });
  const [error, setError] = useState("");
  const [waiting, setWaiting] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const music = useRef<HTMLInputElement>(null);
  const project = useRef<HTMLInputElement>(null);
  const replacement = useRef<HTMLInputElement>(null);
  const strip = useRef<HTMLDivElement>(null);
  const scene = scenes[active];
  const draft = scenes.every((s) => s.sample !== undefined);

  useEffect(() => {
    const row = strip.current;
    const selected = row?.children[active];
    if (!row || !selected) return;
    const frame = row.getBoundingClientRect();
    const item = selected.getBoundingClientRect();
    if (item.left < frame.left) row.scrollLeft += item.left - frame.left - 4;
    else if (item.right > frame.right) row.scrollLeft += item.right - frame.right + 4;
  }, [active]);

  function focusShot({ scenes, active }: Film) {
    setSeek({ time: duration(scenes.slice(0, active)) + Math.min(1, scenes[active].duration / 2) });
  }
  function edit(change: Partial<Film>, key = "") {
    const next = { ...film, ...change };
    const now = performance.now();
    if (!key || group.current.key !== key || now - group.current.time > 800)
      setPast(historyWith(past, film, next));
    group.current = { key, time: now };
    setFuture([]);
    setFilm(next);
    if (change.scenes) focusShot(next);
  }
  function travel(redo: boolean) {
    const stack = redo ? future : past;
    const next = stack.at(-1);
    if (!next) return;
    (redo ? setFuture : setPast)(stack.slice(0, -1));
    (redo ? setPast : setFuture)(historyWith(redo ? past : future, film, next));
    group.current.key = "";
    setError("");
    setFilm(next);
    focusShot(next);
  }
  function setLook(look: Look, key = "") {
    edit({ look }, key);
  }
  function save() {
    try {
      // The file stores the visible captions. Reopened text is always user data.
      download(pack({ ...film, scenes: view.scenes, look: view.look }), "motionforge-film.motionforge");
    } catch (e) {
      setError(message(e));
    }
  }
  async function open(item?: File) {
    if (!item) return;
    setWaiting(true);
    setError("");
    try {
      edit({ ...await unpack(item), sampleBrand: false });
    } catch {
      setError("Cannot open this project. Choose a valid .motionforge file with supported media.");
    } finally {
      setWaiting(false);
    }
  }

  function select(i: number, list = scenes) {
    if (list !== scenes) return edit({ scenes: list, active: i });
    const next = { ...film, active: i };
    setFilm(next);
    focusShot(next);
  }
  function update(change: Partial<Scene>) {
    const list = scenes.slice();
    list[active] = { ...scene, ...change };
    edit({ scenes: list }, change.file ? "" : active + Object.keys(change)[0]);
  }
  function move(by: number) {
    const list = scenes.slice();
    const target = active + by;
    list.splice(active, 1);
    list.splice(target, 0, scene);
    select(target, list);
  }
  async function load(files: File[], replace = false) {
    if (!files.length) return;
    const list = draft ? [] : scenes.slice();
    if (!replace && files.length + list.length > 16) {
      setError(
        "A film holds up to 16 screenshots. Remove a scene to add more.",
      );
      return;
    }
    setWaiting(true);
    setError("");
    try {
      if (replace) {
        const item = files[0];
        update({
          name: item.name, file: item, source: await loadImage(item),
          sample: undefined, sampleName: false,
        });
        return;
      }
      for (const item of files) {
        const source = await loadImage(item);
        list.push({
          name: item.name,
          file: item,
          source,
          headline: "",
          motion: list.length % 2 ? "Pull back" : "Push in",
          duration: 4,
        });
      }
      edit({
        look: draft && film.sampleBrand ? { ...look, brand: "" } : look,
        sampleBrand: !draft && film.sampleBrand,
        scenes: list,
        active: draft ? 0 : scenes.length,
      });
    } catch (e) {
      setError(message(e));
    } finally {
      setWaiting(false);
    }
  }
  async function song(item?: File) {
    if (!item) return;
    setWaiting(true);
    setError("");
    try {
      edit({ audio: { file: item, data: await decode(item, 600), volume: 100, start: 0 } });
    } catch (e) {
      setError(message(e));
    } finally {
      setWaiting(false);
    }
  }
  function reset() {
    if (!draft && !window.confirm(t("Replace the current film with the sample?")))
      return;
    edit(startingFilm);
    setError("");
  }

  useEffect(() => {
    function blocked() {
      return waiting || file.current?.matches(":disabled");
    }
    function shortcut(event: KeyboardEvent) {
      if (blocked() || event.defaultPrevented || !(event.ctrlKey || event.metaKey) || event.altKey) return;
      const key = event.key.toLowerCase();
      if (key === "s") {
        event.preventDefault();
        save();
      } else if ((key === "z" || key === "y") && !(event.target instanceof HTMLElement && event.target.matches("input:not([type=range]),textarea,[contenteditable=true]"))) {
        event.preventDefault();
        travel(event.shiftKey || key === "y");
      }
    }
    function paste(event: ClipboardEvent) {
      if (blocked() || event.defaultPrevented || (event.target instanceof HTMLElement && event.target.matches("input,textarea,[contenteditable=true]"))) return;
      const files = Array.from(event.clipboardData?.files ?? []).filter(f => f.type.startsWith("image/"));
      if (!files.length) return;
      event.preventDefault();
      void load(files);
    }
    function drop(event: DragEvent) {
      if (!event.dataTransfer?.types.includes("Files")) return;
      event.preventDefault();
      if (!blocked() && event.type === "drop") void load(Array.from(event.dataTransfer.files));
    }
    window.addEventListener("keydown", shortcut);
    window.addEventListener("paste", paste);
    window.addEventListener("dragover", drop);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("keydown", shortcut);
      window.removeEventListener("paste", paste);
      window.removeEventListener("dragover", drop);
      window.removeEventListener("drop", drop);
    };
  });

  return (
    <Studio
      slug="motionforge"
      name="motionforge-film"
      title="Video studio for screenshots"
      subtitle="Arrange your screenshots, set the camera movement and add a soundtrack."
      film={film}
      view={view}
      seek={seek}
      onPosition={(time) => {
        const index = cue(scenes, time).index;
        setFilm((prev) => prev.scenes !== scenes || index === prev.active ? prev : { ...prev, active: index });
      }}
      duration={duration(scenes)}
      error={error}
      dismiss={() => setError("")}
      waiting={waiting}
      audio={audio?.data}
      audioStart={audio?.start}
      volume={audio?.volume}
      audioLoop
      format={format}
      badge={draft ? "Sample film" : "Your film"}
      actions={
        <>
          <input
            hidden
            accept="image/png,image/jpeg,image/webp,image/avif,image/gif"
            type="file"
            multiple
            ref={file}
            onChange={(e) => {
              void load(Array.from(e.target.files || []));
              e.target.value = "";
            }}
          />
          <button type="button" className="cut-action" onClick={reset}>
            <RotateCcw size={16} />
            Reset sample
          </button>
          <button
            type="button"
            className="cut-action cut-save"
            onClick={() => file.current?.click()}
          >
            <Images size={17} />
            <span translate="no">{t(draft ? "Import screenshots" : "Add screenshots")}</span>
          </button>
        </>
      }
      timeline={
        <>
          <h2>
            Storyboard{" "}
            <span className="cut-mono" translate="no">
              {t("{count} / {limit} shots", {
                count: numbers.number.format(scenes.length), limit: numbers.number.format(16),
              })}
            </span>
          </h2>
          <div className="cut-films" ref={strip}>
            {view.scenes.map((s, i) => (
              <button
                type="button"
                key={i}
                aria-pressed={active === i}
                translate="no"
                title={s.name}
                onClick={() => select(i)}
              >
                <Thumbnail scene={s} look={view.look} copy={view.copy} />
                <span>
                  {numbers.number.format(i + 1)}. {numbers.length.format(s.duration)} · <bdi>{s.name}</bdi>
                </span>
              </button>
            ))}
          </div>
          <div className="cut-row">
            <button type="button" className="cut-icon" aria-label="Undo" title="Undo" disabled={!past.length} onClick={() => travel(false)}>
              <Undo2 size={16} />
            </button>
            <button type="button" className="cut-icon" aria-label="Redo" title="Redo" disabled={!future.length} onClick={() => travel(true)}>
              <Redo2 size={16} />
            </button>
            <button
              type="button"
              className="cut-icon"
              aria-label="Move left"
              disabled={!active}
              onClick={() => move(-1)}
            >
              <ArrowLeft size={16} />
            </button>
            <button
              type="button"
              className="cut-icon"
              aria-label="Move right"
              disabled={active === scenes.length - 1}
              onClick={() => move(1)}
            >
              <ArrowRight size={16} />
            </button>
            <button
              type="button"
              className="cut-icon"
              aria-label="Delete scene"
              disabled={scenes.length === 1}
              onClick={() =>
                select(
                  Math.max(0, active - 1),
                  scenes.filter((_, i) => i !== active),
                )
              }
            >
              <Trash2 size={16} />
            </button>
            <button
              type="button"
              className="cut-action"
              disabled={scenes.length === 16}
              onClick={() => {
                const list = scenes.slice();
                list.splice(active + 1, 0, { ...scene });
                select(active + 1, list);
              }}
            >
              <Plus size={14} />
              Duplicate
            </button>
          </div>
          <p className="cut-small" style={{ marginTop: 12 }} translate="no">
            {t(draft
              ? "Your first import replaces these sample screens. Paste or drop screenshots to import. Select a shot to edit it. Use the arrows to change its position."
              : "Paste or drop screenshots to import. Select a shot to edit it. Use the arrows to change its position.")}
          </p>
          <div className="cut-row" style={{ marginTop: 12 }}>
            <input hidden type="file" ref={project} accept=".motionforge" onChange={(e) => {
              void open(e.target.files?.[0]);
              e.target.value = "";
            }} />
            <button type="button" className="cut-action" onClick={save}>Save project</button>
            <button type="button" className="cut-action" onClick={() => project.current?.click()}>Open project</button>
          </div>
          <p className="cut-small">Save your project before closing the editor. The project file includes the original images and audio.</p>
        </>
      }
      controls={
        <>
          <section>
            <h2 translate="no">
              {t("Shot {number}", { number: numbers.shot.format(active + 1) })}
              <span className="cut-mono">
                {t("{seconds} s total", { seconds: numbers.number.format(duration(scenes)) })}
              </span>
            </h2>
            <input hidden type="file" ref={replacement} accept="image/png,image/jpeg,image/webp,image/avif,image/gif" onChange={(e) => {
              void load(Array.from(e.target.files ?? []), true);
              e.target.value = "";
            }} />
            <button type="button" className="cut-action" onClick={() => replacement.current?.click()}>Replace screenshot</button>
            <label className="cut-label">
              Headline
              <input
                className="cut-input"
                placeholder="Add a headline"
                maxLength={65}
                dir="auto"
                value={view.scenes[active].headline}
                onChange={(e) => update({ headline: e.target.value, headlineKey: undefined })}
              />
            </label>
            <div className="cut-pair">
              <label className="cut-label">
                Camera
                <select
                  className="cut-input"
                  value={scene.motion}
                  onChange={(e) =>
                    update({ motion: e.target.value as Scene["motion"] })
                  }
                >
                  {["Push in", "Pull back", "Pan right", "Drift", "Static"].map(
                    (m) => (
                      <option translate="no" key={m} value={m}>{t(m)}</option>
                    ),
                  )}
                </select>
              </label>
              <Slider
                label="Length"
                value={scene.duration}
                unit="s"
                min={1}
                max={12}
                step={0.5}
                onChange={(duration) => update({ duration })}
              />
            </div>
          </section>
          <section>
            <h2>Film style</h2>
            <Formats value={format} set={(format) => edit({ format })} />
            <div className="cut-swatches">
              {(Object.keys(themes) as Look["theme"][]).map((theme) => (
                <button
                  type="button"
                  translate="no"
                  aria-label={t(theme)}
                  key={theme}
                  title={t(theme)}
                  aria-pressed={look.theme === theme}
                  onClick={() => setLook({ ...look, theme })}
                  style={{
                    background:
                      "linear-gradient(135deg," +
                      themes[theme].slice(2).join(",") +
                      ")",
                  }}
                />
              ))}
            </div>
            <label className="cut-label">
              Brand line
              <input
                className="cut-input"
                dir="auto"
                value={view.look.brand}
                maxLength={40}
                placeholder="Shown across all shots"
                onChange={(e) => edit({ look: { ...look, brand: e.target.value }, sampleBrand: false }, "brand")}
              />
            </label>
            <div className="cut-pair">
              <label className="cut-label">
                Frame
                <select
                  className="cut-input"
                  value={look.frame}
                  onChange={(e) =>
                    setLook({ ...look, frame: e.target.value as Look["frame"] })
                  }
                >
                  {["Browser", "Plain", "Shadow"].map((v) => (
                    <option translate="no" key={v} value={v}>{t(v)}</option>
                  ))}
                </select>
              </label>
              <label className="cut-label">
                Transition
                <select
                  className="cut-input"
                  value={look.transition}
                  onChange={(e) =>
                    setLook({
                      ...look,
                      transition: e.target.value as Look["transition"],
                    })
                  }
                >
                  {["Dissolve", "Slide", "Cut"].map((v) => (
                    <option translate="no" key={v} value={v}>{t(v)}</option>
                  ))}
                </select>
              </label>
            </div>
            <Slider
              label="Motion intensity"
              value={look.movement}
              unit="%"
              onChange={(movement) => setLook({ ...look, movement }, "movement")}
            />
            {look.transition !== "Cut" && (
              <Slider label="Transition length" value={look.blendTime} unit="s" min={0.1} max={1} step={0.1}
                onChange={(blendTime) => setLook({ ...look, blendTime }, "blendTime")} />
            )}
          </section>
          <section>
            <h2>Soundtrack</h2>
            <input
              type="file"
              ref={music}
              accept="audio/*"
              hidden
              onChange={(e) => {
                void song(e.target.files?.[0]);
                e.target.value = "";
              }}
            />
            <div className="cut-row">
              <button
                type="button"
                className="cut-action"
                onClick={() => music.current?.click()}
              >
                <Music size={15} />
                <span translate="no">{t(audio ? "Replace music" : "Add music")}</span>
              </button>
              {audio && (
                <button
                  type="button"
                  className="cut-icon"
                  aria-label="Remove soundtrack"
                  onClick={() => edit({ audio: null })}
                >
                  <X size={15} />
                </button>
              )}
            </div>
            {audio && (
              <>
                <Slider label="Volume" value={audio.volume} unit="%"
                  onChange={(volume) => edit({ audio: { ...audio, volume } }, "volume")} />
                {audio.data.duration >= 0.2 && (
                  <Slider label="Music start" value={audio.start} unit="s" step={0.1}
                    max={Math.floor(audio.data.duration * 10 - 1) / 10}
                    onChange={(start) => edit({ audio: { ...audio, start } }, "start")} />
                )}
              </>
            )}
            <p className="cut-small" translate="no">
              {audio
                ? <><bdi>{audio.file.name}</bdi>{" "}{t("· Loops for the length of your film.")}</>
                : t("Use your own audio up to 10 minutes long. Shorter tracks loop.")}
            </p>
          </section>
        </>
      }
    />
  );
}
