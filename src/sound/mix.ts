// Puts a soundtrack under a film. The preview and the export use the same
// function, so they sound the same.
import type { Sound } from "@/film/types";

const fadeTime = 1.4;

export type Mix = Pick<Sound, "volume" | "start" | "fade">;

export type Voice = {
  gain: GainNode;
  /** The film has become longer or shorter: moves its end without a gap in the music. `from` is heard at `when`. */
  endAt: (filmLength: number, when: number, from: number) => void;
  stop: () => void;
};

/**
 * Starts the track so that it is in step with the film.
 * `when` is the moment on the clock of the audio context, `from` the moment of the film that is heard then.
 */
export function startSound(context: BaseAudioContext, buffer: AudioBuffer, mix: Mix, filmLength: number, when: number, from: number, output: AudioNode = context.destination): Voice {
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  const gain = context.createGain();
  const endAt: Voice["endAt"] = (length, now, at) => {
    const level = mix.volume / 100;
    const fade = Math.min(fadeTime, length / 3);
    const left = length - at;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(mix.fade && left > 0 && left <= fade ? level * (left / fade) : level, now);
    if (left <= 0) return;
    if (mix.fade) {
      if (left > fade) gain.gain.setValueAtTime(level, now + left - fade);
      gain.gain.linearRampToValueAtTime(0, now + left);
    }
    source.stop(now + left + 0.05);
  };
  source.connect(gain).connect(output);
  source.start(when, (mix.start + from) % buffer.duration);
  endAt(filmLength, when, from);
  return {
    gain,
    endAt,
    stop: () => {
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

/** The soundtrack of a film between two of its moments, rendered faster than it plays. */
export function renderSound(buffer: AudioBuffer, mix: Mix, filmLength: number, rate: number, from: number, until: number): Promise<AudioBuffer> {
  const context = new OfflineAudioContext(2, Math.max(1, Math.round(until * rate) - Math.round(from * rate)), rate);
  startSound(context, buffer, mix, filmLength, 0, from);
  return context.startRendering();
}
