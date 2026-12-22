// The built-in soundtrack: eight bars at 120 beats a minute, made from sine
// waves and noise. It is original, so it may go into any video.
export const song = { name: "Puddle jump", tempo: 120, bars: 8 };

const beat = 60 / song.tempo;
export const songLength = song.bars * 4 * beat;

const pitch = (note: number): number => 440 * 2 ** ((note - 69) / 12);

/** The same noise every time, so the track is the same on every device. */
function noise(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) >>> 0;
    return state / 2 ** 31 - 1;
  };
}

type Voice = (time: number) => number;
type Hit = { at: number; seconds: number; gain: number; pan?: number; voice: Voice };

function kick(): Voice {
  let phase = 0;
  let last = 0;
  return (time) => {
    phase += (time - last) * (46 + 150 * Math.exp(-time * 34));
    last = time;
    return Math.sin(2 * Math.PI * phase) * Math.exp(-time * 9.5) + (time < 0.004 ? 0.35 * (1 - time / 0.004) : 0);
  };
}

/** Fingers: three quick bursts and a dry tail around 1700 Hz. */
function snap(seed: number, rate: number): Voice {
  const random = noise(seed);
  let low = 0;
  let band = 0;
  const cut = 2 * Math.sin((Math.PI * 1700) / rate);
  return (time) => {
    low += cut * band;
    const high = random() - low - 0.32 * band;
    band += cut * high;
    const bursts = time < 0.022 ? 0.55 + 0.45 * Math.cos(2 * Math.PI * time * 135) : 1;
    return band * bursts * Math.exp(-time * 26);
  };
}

function hat(seed: number, decay: number): Voice {
  const random = noise(seed);
  let before = 0;
  let smooth = 0;
  return (time) => {
    const now = random();
    smooth = 0.86 * (smooth + now - before);
    before = now;
    return smooth * Math.exp(-time * decay);
  };
}

function bass(frequency: number, seconds: number): Voice {
  return (time) => {
    const turn = 2 * Math.PI * frequency * time;
    const open = Math.exp(-time * 7);
    return (Math.sin(turn) + 0.42 * open * Math.sin(2 * turn) + 0.2 * open * Math.sin(3 * turn)) * Math.min(1, time / 0.006) * Math.exp(-time * 2.2) * Math.min(1, Math.max(0, seconds - time) / 0.03);
  };
}

/** Something between a marimba and a drop of water. */
function drop(frequency: number): Voice {
  return (time) => {
    const turn = 2 * Math.PI * frequency * time;
    return (Math.sin(turn) * Math.exp(-time * 6.5) + 0.5 * Math.sin(3.98 * turn) * Math.exp(-time * 26) + 0.16 * Math.sin(9.2 * turn) * Math.exp(-time * 60)) * Math.min(1, time / 0.0015);
  };
}

function chord(frequencies: readonly number[]): Voice {
  return (time) => {
    let sum = 0;
    for (const frequency of frequencies) {
      const turn = 2 * Math.PI * frequency * time;
      sum += Math.sin(turn + 0.9 * Math.exp(-time * 9) * Math.sin(2 * turn));
    }
    return (sum / frequencies.length) * Math.min(1, time / 0.004) * Math.exp(-time * 5.5);
  };
}

/** Roots and chords, a bar each: two, five, one, six, and once more with a different end. */
const bars = [
  { root: 38, tones: [65, 69, 72, 76] },
  { root: 43, tones: [65, 71, 74, 76] },
  { root: 36, tones: [64, 67, 71, 74] },
  { root: 45, tones: [64, 67, 73, 79] },
  { root: 38, tones: [65, 69, 72, 76] },
  { root: 43, tones: [65, 71, 74, 76] },
  { root: 41, tones: [64, 69, 72, 76] },
  { root: 43, tones: [65, 69, 71, 74] },
];
/** Which tone of the chord falls on which eighth. -1 is a rest. */
const tunes = [
  [0, -1, 2, 1, -1, 3, -1, 2],
  [3, -1, 1, -1, 2, 0, -1, -1],
  [2, -1, 3, 2, -1, 1, -1, 0],
  [1, -1, 3, -1, 2, -1, 1, 3],
];

function score(rate: number): Hit[] {
  const hits: Hit[] = [];
  bars.forEach(({ root, tones }, bar) => {
    const start = bar * 4 * beat;
    const last = bar === bars.length - 1;
    for (const at of last ? [0, 1, 2, 2.75, 3, 3.5] : [0, 1, 2, 3]) hits.push({ at: start + at * beat, seconds: 0.42, gain: at % 1 ? 0.4 : at % 2 ? 0.7 : 0.95, voice: kick() });
    for (const at of [1, 3]) hits.push({ at: start + at * beat, seconds: 0.2, gain: 1.15, pan: 0.1, voice: snap(bar * 16 + at, rate) });
    for (let eighth = 0; eighth < 8; eighth += 1) hits.push({ at: start + (eighth * beat) / 2, seconds: 0.16, gain: eighth % 2 ? 0.17 : 0.1, pan: -0.35, voice: hat(bar * 90 + eighth, eighth % 2 ? 38 : 70) });
    const low = [
      [0, root, 1.4, 0.46],
      [1.5, root, 0.45, 0.2],
      [2, root + 7, 1.2, 0.44],
      [3.5, root + (bar % 2 ? 10 : 12), 0.45, 0.2],
    ];
    for (const [at, note, wide, gain] of low) hits.push({ at: start + at * beat, seconds: wide * beat, gain, voice: bass(pitch(note), wide * beat) });
    for (const at of [0.5, 2.5]) hits.push({ at: start + at * beat, seconds: 0.7, gain: 0.26, pan: 0.3, voice: chord(tones.map((note) => pitch(note))) });
    tunes[bar % tunes.length].forEach((tone, eighth) => {
      if (tone >= 0) hits.push({ at: start + (eighth * beat) / 2, seconds: 0.8, gain: 0.27, pan: eighth % 2 ? 0.45 : -0.45, voice: drop(pitch(tones[tone] + 12)) });
    });
  });
  return hits;
}

/** Left and right. The tails at the end run into the beginning, so it repeats without a seam. */
export function makeSong(rate = 44_100): [Float32Array<ArrayBuffer>, Float32Array<ArrayBuffer>] {
  const length = Math.round(songLength * rate);
  const left = new Float32Array(length);
  const right = new Float32Array(length);
  for (const { at, seconds, gain, pan = 0, voice } of score(rate)) {
    const start = Math.round(at * rate);
    const count = Math.round(seconds * rate);
    const toLeft = gain * Math.cos(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
    const toRight = gain * Math.sin(((pan + 1) * Math.PI) / 4) * Math.SQRT2;
    for (let index = 0; index < count; index += 1) {
      const value = voice(index / rate) * Math.min(1, (count - index) / 300);
      const place = (start + index) % length;
      left[place] += value * toLeft;
      right[place] += value * toRight;
    }
  }
  for (const side of [left, right]) for (let index = 0; index < length; index += 1) side[index] = Math.tanh(side[index] * 1.05) * 0.86;
  return [left, right];
}
