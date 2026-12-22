// Puts a soundtrack under a film. The preview and the export use the same
// function, so they sound the same.
import type { Sound } from "@/film/types";

const fadeTime = 1.4;

export type Mix = Pick<Sound, "volume" | "start" | "fade">;

/**
 * Starts the track so that it is in step with the film.
 * `when` is the moment on the clock of the audio context, `from` the moment of the film that is heard then.
 */
export function startSound(context: BaseAudioContext, buffer: AudioBuffer, mix: Mix, filmLength: number, when: number, from: number, output: AudioNode = context.destination): { gain: GainNode; stop: () => void } {
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const gain = context.createGain();
  const level = mix.volume / 100;
  gain.gain.setValueAtTime(level, when);
  const fade = Math.min(fadeTime, filmLength / 3);
  const left = filmLength - from;
  if (mix.fade && left > 0) {
    if (left > fade) {
      gain.gain.setValueAtTime(level, when + left - fade);
    } else gain.gain.setValueAtTime(level * (left / fade), when);
    gain.gain.linearRampToValueAtTime(0, when + left);
  }
  source.connect(gain).connect(output);
  source.start(when, (mix.start + from) % buffer.duration);
  if (left > 0) source.stop(when + left + 0.05);
  return {
    gain,
    stop: () => {
      source.onended = null;
      try {
        source.stop();
      } catch {
        // It had not started yet, or had already ended.
      }
      source.disconnect();
      gain.disconnect();
    },
  };
}

/** The whole soundtrack of a film, rendered faster than it plays. */
export function renderSound(buffer: AudioBuffer, mix: Mix, filmLength: number, rate = 48_000): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(2, Math.max(1, Math.round(filmLength * rate)), rate);
  startSound(context, buffer, mix, filmLength, 0, 0);
  return context.startRendering();
}
