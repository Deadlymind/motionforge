"use client";
// The clock of a film. It lives outside React: sixty times a second it tells
// the screens and the playhead what time it is, and nothing else has to render.
import { type Mix, startSound, type Voice } from "@/sound/mix";

type Listener = () => void;
export type Heard = Mix & { buffer: AudioBuffer };
const isHeard = (sound: Heard | "coming" | null): sound is Heard => sound !== null && sound !== "coming";

const now = (): number => performance.now() / 1000;

export class Player {
  #length: number;
  #time = 0;
  #playing = false;
  #muted: boolean;
  #loop: boolean;
  #stopAt: number | null = null;
  #from = { film: 0, clock: 0 };
  #sound: Heard | "coming" | null = null;
  #context: AudioContext | undefined;
  #voice: Voice | undefined;
  #request = 0;
  #frame = new Set<Listener>();
  #place = new Set<Listener>();
  #state = new Set<Listener>();

  constructor(length: number, { muted = false, loop = false }: { muted?: boolean; loop?: boolean } = {}) {
    this.#length = length;
    this.#muted = muted;
    this.#loop = loop;
  }

  get time(): number {
    return this.#time;
  }
  get playing(): boolean {
    return this.#playing;
  }
  get muted(): boolean {
    return this.#muted;
  }
  get length(): number {
    return this.#length;
  }

  /** Called with every new moment, playing or not. */
  onFrame = (listener: Listener): (() => void) => {
    this.#frame.add(listener);
    return () => {
      this.#frame.delete(listener);
    };
  };
  /** The same, but at once when someone goes to another moment. A key pressed right after a click counts for the shot that is there now. */
  onPlace = (listener: Listener): (() => void) => {
    const leave = this.onFrame(listener);
    this.#place.add(listener);
    return () => {
      leave();
      this.#place.delete(listener);
    };
  };
  /** Called when it starts, stops, or is muted. */
  onState = (listener: Listener): (() => void) => {
    this.#state.add(listener);
    return () => {
      this.#state.delete(listener);
    };
  };

  /** Draw again, for example because a picture has arrived. */
  refresh = (): void => {
    if (!this.#request) this.#request = requestAnimationFrame(this.#tick);
  };

  setLength(length: number): void {
    if (length === this.#length) return;
    if (this.#playing) this.#time = this.#clock();
    this.#length = length;
    this.#time = Math.min(this.#time, length);
    // The music plays on. Only its end moves.
    if (this.#playing && this.#voice && this.#context) this.#voice.endAt(length, this.#context.currentTime, this.#time);
    else if (this.#playing) this.#begin();
    this.refresh();
  }

  /** "coming" while the music is still being made or read. */
  setSound(sound: Heard | "coming" | null): void {
    const before = this.#sound;
    this.#sound = sound;
    const same = before === sound || (isHeard(before) && isHeard(sound) && before.buffer === sound.buffer && before.volume === sound.volume && before.start === sound.start && before.fade === sound.fade);
    if (this.#playing && !same) this.#begin();
  }

  /** Browsers let sound begin only with a click or a key press. This opens the way right then, for music that is still coming. */
  wake(): void {
    this.#context ??= new AudioContext({ latencyHint: "interactive" });
    if (this.#context.state !== "running") void this.#context.resume().catch(() => undefined);
  }

  setMuted(muted: boolean): void {
    if (muted === this.#muted) return;
    this.#muted = muted;
    if (this.#playing) this.#begin();
    this.#tell();
  }

  play = (until: number | null = null): void => {
    if (this.#time >= this.#length - 0.02) this.#time = 0;
    this.#stopAt = until;
    this.#playing = true;
    this.#begin();
    this.#tell();
    this.refresh();
  };

  pause = (): void => {
    if (!this.#playing) return;
    this.#time = this.#clock();
    this.#playing = false;
    this.#stopAt = null;
    this.#voice?.stop();
    this.#voice = undefined;
    this.#tell();
    this.refresh();
  };

  toggle = (): void => {
    if (this.#playing) this.pause();
    else this.play();
  };

  seek = (time: number): void => {
    this.#go(time);
    this.#stopAt = null;
    if (this.#playing) this.#begin();
    this.refresh();
  };

  /** Plays one stretch and stops at its end. */
  playRange = (from: number, to: number): void => {
    this.#go(from);
    this.play(Math.min(to, this.#length));
  };

  dispose(): void {
    cancelAnimationFrame(this.#request);
    this.#request = 0;
    this.#voice?.stop();
    this.#voice = undefined;
    this.#playing = false;
    void this.#context?.close().catch(() => undefined);
    this.#context = undefined;
  }

  #go(time: number): void {
    this.#time = Math.max(0, Math.min(this.#length, time));
    for (const listener of this.#place) listener();
  }

  #tell(): void {
    for (const listener of this.#state) listener();
  }

  /** The time on the clock that runs the film: the sound card when there is sound, so that picture and sound cannot drift apart. */
  #clock(): number {
    const { film, clock } = this.#from;
    const running = this.#voice && this.#context ? this.#context.currentTime : now();
    return Math.min(this.#length, Math.max(film, film + running - clock));
  }

  #begin(): void {
    this.#voice?.stop();
    this.#voice = undefined;
    const film = this.#time;
    this.#from = { film, clock: now() };
    const sound = this.#sound;
    if (this.#muted || !sound || film >= this.#length) return;
    if (sound === "coming") {
      this.wake();
      return;
    }
    if (sound.volume === 0) return;
    this.#context ??= new AudioContext({ latencyHint: "interactive" });
    const context = this.#context;
    if (context.state !== "running") {
      // A browser may keep sound off until the page is clicked. The film runs silently until then.
      void context
        .resume()
        .then(() => {
          if (!this.#playing || this.#context !== context || context.state !== "running" || this.#voice) return;
          this.#time = this.#clock();
          this.#begin();
        })
        .catch(() => undefined);
      return;
    }
    const start = context.currentTime + 0.03;
    this.#voice = startSound(context, sound.buffer, sound, this.#length, start, film);
    // What is heard now left the program a moment ago.
    this.#from = { film, clock: start + (context.outputLatency || context.baseLatency || 0) };
  }

  #tick = (): void => {
    this.#request = 0;
    if (this.#playing) {
      this.#time = this.#clock();
      const end = this.#stopAt;
      if (end !== null && this.#time >= end) {
        this.pause();
        this.#time = Math.min(end, this.#length);
      } else if (this.#time >= this.#length) {
        if (this.#loop) {
          this.#time = 0;
          this.#begin();
        } else {
          this.pause();
          this.#time = this.#length;
        }
      }
      if (this.#playing) this.#request = requestAnimationFrame(this.#tick);
    }
    for (const listener of this.#frame) listener();
  };
}
