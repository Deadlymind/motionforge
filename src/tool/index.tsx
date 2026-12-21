"use client";
import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Images,
  Music,
  Plus,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { Studio, Formats, Slider, type Format } from "./Studio";
import { duration, paint, themes, type Look, type Scene } from "./film";
import { message } from "./media";
import { loadImage } from "./photos";
import { decode } from "./decode";
import "./studio.css";

const sample: Scene[] = [
  {
    sample: 0,
    name: "Overview",
    headline: "Meet your new dashboard.",
    motion: "Push in",
    duration: 4,
  },
  {
    sample: 1,
    name: "Audience",
    headline: "Know your audience.",
    motion: "Drift",
    duration: 3,
  },
  {
    sample: 2,
    name: "Engagement",
    headline: "Turn insight into action.",
    motion: "Pull back",
    duration: 4,
  },
];
const initial: Look = {
  frame: "Browser",
  brand: "Introducing Nova",
  theme: "Orchid",
  movement: 85,
  transition: "Dissolve",
};

function Thumbnail({ scene, look }: { scene: Scene; look: Look }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    paint(ref.current!.getContext("2d")!, 272, 153, 0.9, [scene], look);
  }, [scene, look]);
  return <canvas ref={ref} width={272} height={153} />;
}

export default function MotionForge() {
  const [scenes, setScenes] = useState(sample);
  const [active, setActive] = useState(0);
  const [look, setLook] = useState(initial);
  const [format, setFormat] = useState<Format>("16:9");
  const [seek, setSeek] = useState({ time: 0 });
  const [error, setError] = useState("");
  const [waiting, setWaiting] = useState(false);
  const [audio, setAudio] = useState<{
    name: string;
    data: AudioBuffer;
  } | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const music = useRef<HTMLInputElement>(null);
  const scene = scenes[active];
  const draft = scenes[0].sample !== undefined;

  function select(i: number, list = scenes) {
    setScenes(list);
    setActive(i);
    setSeek({
      time:
        duration(list.slice(0, i)) + Math.min(0.55, list[i].duration * 0.35),
    });
  }
  function update(change: Partial<Scene>) {
    const list = scenes.slice();
    list[active] = { ...scene, ...change };
    select(active, list);
  }
  function move(by: number) {
    const list = scenes.slice();
    const target = active + by;
    list.splice(active, 1);
    list.splice(target, 0, scene);
    select(target, list);
  }
  async function load(files: File[]) {
    if (!files.length) return;
    const list = draft ? [] : scenes.slice();
    if (files.length + list.length > 16) {
      setError(
        "A film holds up to 16 screenshots. Remove a scene to add more.",
      );
      return;
    }
    setWaiting(true);
    setError("");
    try {
      for (const item of files) {
        const source = await loadImage(item);
        list.push({
          name: item.name,
          source,
          headline: "",
          motion: list.length % 2 ? "Pull back" : "Push in",
          duration: 4,
        });
      }
      if (draft) setLook({ ...look, brand: "" });
      select(draft ? 0 : scenes.length, list);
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
      setAudio({ name: item.name, data: await decode(item, 600) });
    } catch (e) {
      setError(message(e));
    } finally {
      setWaiting(false);
    }
  }
  function reset() {
    if (!draft && !window.confirm("Replace the current film with the sample?"))
      return;
    select(0, sample);
    setLook(initial);
    setFormat("16:9");
    setAudio(null);
    setError("");
  }

  return (
    <Studio
      slug="motionforge"
      name="motionforge-film"
      title="Screenshot film studio"
      subtitle="Sequence your screens, direct the camera and add a soundtrack."
      draw={(c, w, h, t) => paint(c, w, h, t, scenes, look)}
      seek={seek}
      duration={duration(scenes)}
      error={error}
      waiting={waiting}
      audio={audio?.data}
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
            {draft ? "Import screenshots" : "Add screens"}
          </button>
        </>
      }
      timeline={
        <>
          <h2>
            Storyboard{" "}
            <span className="cut-mono">{scenes.length} / 16 shots</span>
          </h2>
          <div className="cut-films">
            {scenes.map((s, i) => (
              <button
                type="button"
                key={i}
                aria-pressed={active === i}
                title={s.name}
                onClick={() => select(i)}
              >
                <Thumbnail scene={s} look={look} />
                <span>
                  {i + 1}. {s.duration}s · {s.name}
                </span>
              </button>
            ))}
          </div>
          <div className="cut-row">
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
          <p className="cut-small" style={{ marginTop: 12 }}>
            {draft ? "Your first import replaces these sample screens. " : ""}
            Select a shot to edit it. Use the arrows to change its position.
          </p>
        </>
      }
      controls={
        <>
          <section>
            <h2>
              Shot {String(active + 1).padStart(2, "0")}{" "}
              <span className="cut-mono">{duration(scenes)} s total</span>
            </h2>
            <label className="cut-label">
              Headline
              <input
                className="cut-input"
                placeholder="Add a headline"
                maxLength={65}
                value={scene.headline}
                onChange={(e) => update({ headline: e.target.value })}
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
                      <option key={m}>{m}</option>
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
            <Formats value={format} set={setFormat} />
            <div className="cut-swatches">
              {(Object.keys(themes) as Look["theme"][]).map((theme) => (
                <button
                  type="button"
                  aria-label={theme}
                  key={theme}
                  title={theme}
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
                value={look.brand}
                maxLength={40}
                placeholder="Shown across all shots"
                onChange={(e) => setLook({ ...look, brand: e.target.value })}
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
                    <option key={v}>{v}</option>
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
                    <option key={v}>{v}</option>
                  ))}
                </select>
              </label>
            </div>
            <Slider
              label="Motion intensity"
              value={look.movement}
              unit="%"
              onChange={(movement) => setLook({ ...look, movement })}
            />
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
                {audio ? "Replace music" : "Add music"}
              </button>
              {audio && (
                <button
                  type="button"
                  className="cut-icon"
                  aria-label="Remove soundtrack"
                  onClick={() => setAudio(null)}
                >
                  <X size={15} />
                </button>
              )}
            </div>
            <p className="cut-small">
              {audio
                ? audio.name + " · Loops for the length of your film."
                : "Use your own audio up to 10 minutes long. Shorter tracks loop."}
            </p>
          </section>
        </>
      }
    />
  );
}
