import { type ReactNode, useEffect, useMemo, useRef, useState } from "react";
import { t } from "@/i18n";
import { useLocale } from "@/use-locale";
import {
  Camera,
  Clapperboard,
  Play,
  Pause,
  Square,
  Download,
} from "lucide-react";
import { clamp, download, timecodeFormatter, message, MediaError } from "./media";
import { paint } from "./film";
import type { Film } from "./project";
import type { Presentation } from "./presentation";

export type Format = "16:9" | "1:1" | "9:16" | "4:5";
export function Formats({
  value,
  set,
}: {
  value: Format;
  set: (v: Format) => void;
}) {
  return (
    <div className="cut-options">
      {(["16:9", "1:1", "9:16", "4:5"] as const).map((f) => (
        <button
          type="button"
          key={f}
          aria-pressed={value === f}
          onClick={() => set(f)}
        >
          {f}
        </button>
      ))}
    </div>
  );
}
export function Slider({
  label,
  value,
  min = 0,
  max = 100,
  step = 1,
  unit = "",
  onChange,
}: {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  onChange: (value: number) => void;
}) {
  const lang = useLocale();
  const formatter = useMemo(() => new Intl.NumberFormat(lang, unit === "s"
    ? { style: "unit", unit: "second", unitDisplay: "narrow" }
    : unit === "%" ? { style: "percent" } : {}), [lang, unit]);
  const display = formatter.format(unit === "%" ? value / 100 : value);
  return (
    <label className="cut-slider">
      <span translate="no">
        {t(label)}{" "}
        <output>{display}</output>
      </span>
      <input
        type="range"
        translate="no"
        aria-label={t(label)}
        aria-valuetext={display}
        value={value}
        min={min}
        max={max}
        step={step}
        onChange={(e) => onChange(+e.target.value)}
      />
    </label>
  );
}

type Props = {
  slug: string;
  title: ReactNode;
  subtitle: string;
  name: string;
  actions: ReactNode;
  controls: ReactNode;
  timeline?: ReactNode;
  badge: string;
  film: Film;
  view: Presentation;
  duration: number;
  format: Format;
  audio?: AudioBuffer | null;
  audioStart?: number;
  volume?: number;
  audioLoop?: boolean;
  error?: string;
  dismiss: () => void;
  onPosition: (time: number) => void;
  seek?: { time: number };
  waiting?: boolean;
  beforePreview?: ReactNode;
  overlay?: ReactNode;
  drag?: (x: number, y: number, dx: number, dy: number) => void;
};

function recordingFormat(hasSound: boolean) {
  const choices = hasSound
    ? [
        "video/webm;codecs=vp9,opus",
        "video/webm;codecs=vp8,opus",
        "video/webm",
        "video/mp4",
      ]
    : [
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp8",
        "video/webm",
        "video/mp4",
      ];
  return typeof MediaRecorder === "undefined"
    ? ""
    : choices.find((v) => MediaRecorder.isTypeSupported(v));
}

export function Studio({
  slug,
  title,
  subtitle,
  name,
  actions,
  controls,
  timeline,
  badge,
  film,
  view,
  duration,
  format,
  audio,
  audioStart = 0,
  volume = 100,
  audioLoop = false,
  error,
  dismiss,
  onPosition,
  seek,
  waiting,
  beforePreview,
  overlay,
  drag,
}: Props) {
  const ref = useRef<HTMLCanvasElement>(null);
  const stop = useRef<((abort?: boolean) => void) | null>(null);
  const [mode, setMode] = useState<"ready" | "playing" | "exporting">("ready");
  const [time, setTime] = useState(0);
  const [fault, setFault] = useState("");
  const [size, setSize] = useState(720);
  const exporting = mode === "exporting";
  const [x, y] = format.split(":").map(Number);
  const w = x > y ? (size * 16) / 9 : size;
  const h = x > y ? size : Math.round((size * y) / x / 2) * 2;
  const displayTime = clamp(time, 0, duration);
  const preview = useRef(view);
  const timecode = useMemo(() => timecodeFormatter(view.lang), [view.lang]);
  const progress = useMemo(() => new Intl.NumberFormat(view.lang, { style: "percent" }), [view.lang]);
  const playbackAction = t(exporting ? "Cancel export" : mode === "ready" ? "Play" : "Pause");

  useEffect(() => {
    preview.current = view;
    if (mode !== "ready") return;
    const c = ref.current?.getContext("2d");
    if (!c) {
      setFault("Preview unavailable. Try 720p or reload the editor.");
      return;
    }
    c.save();
    try {
      paint(c, w, h, displayTime, view.scenes, view.look, view.copy);
    } catch (e) {
      setFault(message(e, "Preview unavailable. Try 720p or reload the editor."));
    } finally {
      c.restore();
    }
  }, [view, w, h, displayTime, mode]);
  useEffect(() => {
    const cancel = () => {
      if (document.hidden && stop.current) {
        stop.current(true);
        setFault("Playback stopped. Keep this tab visible while recording.");
      }
    };
    document.addEventListener("visibilitychange", cancel);
    return () => {
      document.removeEventListener("visibilitychange", cancel);
      stop.current?.(true);
    };
  }, [duration, seek, audio, audioStart, volume, format, film.scenes, film.look, waiting]);
  useEffect(() => {
    if (!seek) return;
    const frame = requestAnimationFrame(() => setTime(seek.time));
    return () => cancelAnimationFrame(frame);
  }, [seek]);

  async function run(record: boolean) {
    if (stop.current) {
      stop.current(true);
      return;
    }
    setFault("");
    dismiss();
    let stream: MediaStream | undefined, rec: MediaRecorder | undefined;
    let ctx: AudioContext | undefined;
    let frame = 0,
      ended = false,
      discard = false,
      lastTime = 0;
    const chunks: Blob[] = [];
    const startAt = record || displayTime >= duration - 0.005 ? 0 : displayTime;
    function cleanup() {
      stream?.getTracks().forEach((t) => t.stop());
      if (ctx && ctx.state !== "closed") void ctx.close();
    }
    function done(abort = false) {
      if (ended) return;
      discard = abort;
      ended = true;
      stop.current = null;
      cancelAnimationFrame(frame);
      if (rec && rec.state !== "inactive") rec.stop();
      else cleanup();
      if (record) setTime(displayTime);
      setMode("ready");
    }
    stop.current = done;
    try {
      const canvas = ref.current!;
      const c = canvas.getContext("2d");
      if (!c) throw new MediaError("Preview unavailable. Try 720p or reload the editor.");
      function render(time: number) {
        if (!c) return;
        c.save();
        try {
          // Keep the export in its starting language, even if the UI switches.
          const frameView = record ? view : preview.current;
          paint(c, w, h, time, frameView.scenes, frameView.look, frameView.copy);
        } finally {
          c.restore();
        }
      }
      setMode(record ? "exporting" : "playing");
      setTime(startAt);
      render(startAt);
      if (record) {
        const mime = recordingFormat(Boolean(audio));
        if (!mime || !canvas.captureStream)
          throw new MediaError(
            "Video export needs canvas recording. Try a current Chrome, Edge, Firefox or Safari browser.",
          );
        stream = canvas.captureStream(30);
      }
      let src: AudioBufferSourceNode | undefined;
      if (audio) {
        ctx = new AudioContext();
        await ctx.resume();
        if (ended) return;
        src = ctx.createBufferSource();
        src.buffer = audio;
        src.loop = audioLoop;
        const gain = ctx.createGain();
        gain.gain.value = volume / 100;
        src.connect(gain);
        if (stream) {
          const destination = ctx.createMediaStreamDestination();
          gain.connect(destination);
          destination.stream
            .getAudioTracks()
            .forEach((track) => stream!.addTrack(track));
        } else {
          gain.connect(ctx.destination);
        }
      }
      if (stream) {
        rec = new MediaRecorder(stream, {
          mimeType: recordingFormat(Boolean(audio)),
          videoBitsPerSecond: size === 720 ? 6000000 : 11000000,
        });
        rec.ondataavailable = (e) => {
          if (e.data.size) chunks.push(e.data);
        };
        rec.onerror = () => {
          discard = true;
          done(true);
          setFault("Recording failed. Try 720p or another browser.");
        };
        rec.onstop = () => {
          cleanup();
          if (!ended) {
            done(true);
            setFault("Recording stopped early. Try 720p or another browser.");
            return;
          }
          if (discard) return;
          try {
            const mime = chunks[0]?.type || rec!.mimeType || "video/webm";
            download(
              new Blob(chunks, { type: mime }),
              name + (mime.includes("mp4") ? ".mp4" : ".webm"),
            );
          } catch (e) {
            setFault(message(e));
          }
        };
        rec.start(1000);
        render(0);
      }
      const offset = audioStart + startAt;
      src?.start(0, audioLoop && audio ? offset % audio.duration : offset);
      const began = performance.now();
      function tick(now: number) {
        if (ended) return;
        const t = Math.min(duration, startAt + Math.max(0, (now - began) / 1000));
        if (t < duration && now - lastTime < 30) {
          frame = requestAnimationFrame(tick);
          return;
        }
        lastTime = now;
        try {
          render(t);
        } catch (e) {
          done(true);
          setFault(message(e, "Preview unavailable. Try 720p or reload the editor."));
          return;
        }
        setTime(t);
        if (!record) onPosition(t);
        if (t >= duration) {
          done();
          return;
        }
        frame = requestAnimationFrame(tick);
      }
      frame = requestAnimationFrame(tick);
    } catch (e) {
      done(true);
      setFault(message(e, record
        ? "Recording failed. Try 720p or another browser."
        : "Preview unavailable. Try 720p or reload the editor."));
    }
  }

  function image() {
    setFault("");
    dismiss();
    try {
      ref.current?.toBlob((blob) => {
        try {
          if (!blob) throw new MediaError("Could not capture the image.");
          download(blob, name + ".png");
        } catch (e) {
          setFault(message(e, "Could not capture the image."));
        }
      }, "image/png");
    } catch (e) {
      setFault(message(e, "Could not capture the image."));
    }
  }

  return (
    <div className={slug + " cut-studio"}>
      <div className="cut-head">
        <div>
          <h1>{title}</h1>
          <p>{subtitle}</p>
        </div>
        <fieldset disabled={exporting || waiting} className="cut-row">
          {actions}
        </fieldset>
      </div>
      {(fault || error) && (
        <div className="cut-error" role="alert">
          <span translate="no">{t(fault || error || "")}</span>
          <button type="button" onClick={() => { setFault(""); dismiss(); }}>
            Dismiss
          </button>
        </div>
      )}
      <div className="cut-grid">
        <section className="cut-main">
          <div className="cut-player" data-mode={mode}>
            <div className="cut-bar">
              <span className="cut-badge" translate="no">
                <i />
                {t(exporting ? "Recording" : badge)}
              </span>
              <div className="cut-row">
                <span className="cut-dims">
                  {w} × {h}
                </span>
                <select
                  className="cut-resolution"
                  aria-label="Export resolution"
                  disabled={mode !== "ready"}
                  value={size}
                  onChange={(e) => setSize(+e.target.value)}
                >
                  <option value={720}>720p</option>
                  <option value={1080}>1080p</option>
                </select>
                <button
                  type="button"
                  className="cut-icon"
                  aria-label="Save current frame as PNG"
                  title="Save frame as PNG"
                  disabled={exporting || waiting}
                  onClick={image}
                >
                  <Camera size={16} />
                </button>
              </div>
            </div>
            {beforePreview}
            <div className="cut-shell">
              <div
                className="cut-screen"
                style={{ width: "min(100%, " + (w / h) * 59 + "vh)" }}
              >
                <canvas
                  ref={ref}
                  width={w}
                  height={h}
                  translate="no"
                  aria-label={t("motionforge-film video preview")}
                  style={{
                    touchAction: drag ? "none" : "auto",
                    cursor: drag ? "move" : "default",
                  }}
                  onPointerDown={(e) => {
                    if (drag && !exporting)
                      e.currentTarget.setPointerCapture(e.pointerId);
                  }}
                  onPointerMove={(e) => {
                    if (
                      !drag ||
                      exporting ||
                      !e.currentTarget.hasPointerCapture(e.pointerId)
                    )
                      return;
                    const r = e.currentTarget.getBoundingClientRect();
                    drag(
                      (e.clientX - r.left) / r.width,
                      (e.clientY - r.top) / r.height,
                      e.movementX / r.width,
                      e.movementY / r.height,
                    );
                  }}
                />
                {overlay}
              </div>
            </div>
            <div className="cut-transport">
              <button
                type="button"
                className="cut-icon cut-play"
                disabled={waiting}
                translate="no"
                title={playbackAction}
                aria-label={playbackAction}
                onClick={() => void run(false)}
              >
                {exporting ? (
                  <Square size={16} />
                ) : mode === "ready" ? (
                  <Play size={16} fill="currentColor" />
                ) : (
                  <Pause size={16} fill="currentColor" />
                )}
              </button>
              <span translate="no">{timecode(displayTime)}</span>
              <input
                type="range"
                aria-label="Seek preview"
                aria-valuetext={timecode(displayTime)}
                min={0}
                max={duration}
                step={0.01}
                value={displayTime}
                disabled={exporting || waiting}
                onChange={(e) => {
                  stop.current?.(true);
                  setTime(+e.target.value);
                  onPosition(+e.target.value);
                }}
              />
              <span translate="no">{timecode(duration)}</span>
              <button
                type="button"
                className="cut-action cut-save"
                translate="no"
                dir="auto"
                disabled={waiting || mode === "playing"}
                onClick={() => void run(true)}
              >
                {exporting ? (
                  <>
                    <Square size={15} />
                    {t("Cancel")} {progress.format(Math.floor((100 * displayTime) / duration) / 100)}
                  </>
                ) : (
                  <>
                    <Download size={16} />
                    {t("Export video")}
                  </>
                )}
              </button>
            </div>
          </div>
          <p className="cut-hint" role="status" translate="no">
            <Clapperboard size={14} />{" "}
            {t(waiting
              ? "Reading your file…"
              : exporting
                ? "Keep this tab visible until your video downloads."
                : "Video records in real time as WebM or MP4, depending on your browser. The camera button saves a PNG.")}
          </p>
          {timeline && (
            <fieldset className="cut-timeline" disabled={exporting || waiting}>
              {timeline}
            </fieldset>
          )}
        </section>
        <fieldset className="cut-controls" disabled={exporting || waiting}>
          {controls}
        </fieldset>
      </div>
    </div>
  );
}
