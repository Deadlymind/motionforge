// Finds the beat of a piece of music: where sounds begin, how fast they come
// back, and the steady row of beats that passes through most of them.
//
// Onsets: rise in energy per frequency band (spectral flux). Tempo:
// autocorrelation of the onsets. Beats: the best path through the onsets that
// keeps the tempo, found with dynamic programming (after Daniel Ellis, 2007).

export type Rhythm = {
  /** Beats per minute, or null when the track has no steady beat. */
  tempo: number | null;
  /** Seconds from the start of the track. */
  beats: number[];
  /** The clearest beginnings of a sound, for tracks without a steady beat. */
  onsets: number[];
};

/** In place, for a power of two. */
export function fft(real: Float32Array, imaginary: Float32Array): void {
  const size = real.length;
  for (let index = 1, swap = 0; index < size; index += 1) {
    let bit = size >> 1;
    for (; swap & bit; bit >>= 1) swap ^= bit;
    swap ^= bit;
    if (index < swap) {
      [real[index], real[swap]] = [real[swap], real[index]];
      [imaginary[index], imaginary[swap]] = [imaginary[swap], imaginary[index]];
    }
  }
  for (let span = 2; span <= size; span <<= 1) {
    const half = span >> 1;
    const stepReal = Math.cos((-2 * Math.PI) / span);
    const stepImaginary = Math.sin((-2 * Math.PI) / span);
    for (let start = 0; start < size; start += span) {
      let turnReal = 1;
      let turnImaginary = 0;
      for (let index = start; index < start + half; index += 1) {
        const other = index + half;
        const a = real[other] * turnReal - imaginary[other] * turnImaginary;
        const b = real[other] * turnImaginary + imaginary[other] * turnReal;
        real[other] = real[index] - a;
        imaginary[other] = imaginary[index] - b;
        real[index] += a;
        imaginary[index] += b;
        const next = turnReal * stepReal - turnImaginary * stepImaginary;
        turnImaginary = turnReal * stepImaginary + turnImaginary * stepReal;
        turnReal = next;
      }
    }
  }
}

const wantedRate = 22_050;
const frame = 1024;
const hop = 256;

/** Averages neighbouring samples. Plain, but the ear of this program does not reach that high anyway. */
export function thin(samples: Float32Array, rate: number): { samples: Float32Array; rate: number } {
  const step = Math.max(1, Math.round(rate / wantedRate));
  if (step === 1) return { samples, rate };
  const out = new Float32Array(Math.floor(samples.length / step));
  for (let index = 0; index < out.length; index += 1) {
    let sum = 0;
    for (let part = 0; part < step; part += 1) sum += samples[index * step + part];
    out[index] = sum / step;
  }
  return { samples: out, rate: rate / step };
}

/** How much new sound begins in each frame. */
function strengthOf(samples: Float32Array, rate: number): Float32Array {
  const count = Math.max(0, Math.floor((samples.length - frame) / hop) + 1);
  const strength = new Float32Array(count);
  const shape = Float32Array.from({ length: frame }, (_, index) => 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / frame));
  // Bands that grow wider with pitch, about like hearing.
  const edges: number[] = [];
  for (let frequency = 60; frequency < Math.min(rate / 2, 9500); frequency *= 1.19) {
    const bin = Math.max(edges.length ? edges[edges.length - 1] + 1 : 1, Math.round((frequency * frame) / rate));
    if (bin < frame / 2) edges.push(bin);
  }
  const bands = edges.length - 1;
  const real = new Float32Array(frame);
  const imaginary = new Float32Array(frame);
  let before = new Float32Array(bands);
  let now = new Float32Array(bands);
  for (let at = 0; at < count; at += 1) {
    for (let index = 0; index < frame; index += 1) real[index] = samples[at * hop + index] * shape[index];
    imaginary.fill(0);
    fft(real, imaginary);
    let rise = 0;
    for (let band = 0; band < bands; band += 1) {
      let energy = 0;
      for (let bin = edges[band]; bin < edges[band + 1]; bin += 1) energy += real[bin] ** 2 + imaginary[bin] ** 2;
      now[band] = Math.log10(1 + 40 * Math.sqrt(energy / (edges[band + 1] - edges[band])));
      // Drums carry the beat: what begins below 200 Hz counts double.
      if (at) rise += Math.max(0, now[band] - before[band]) * ((edges[band + 1] * rate) / frame < 200 ? 2 : 1);
    }
    strength[at] = rise / Math.max(1, bands);
    [before, now] = [now, before];
  }
  return strength;
}

/** Takes away the local average and brings loud and quiet tracks to the same scale. */
function level(strength: Float32Array, rate: number): Float32Array {
  const reach = Math.round((0.35 * rate) / hop);
  const out = new Float32Array(strength.length);
  let sum = 0;
  for (let index = -reach; index < strength.length; index += 1) {
    if (index + reach < strength.length) sum += strength[index + reach];
    if (index - reach - 1 >= 0) sum -= strength[index - reach - 1];
    if (index >= 0) out[index] = Math.max(0, strength[index] - sum / (Math.min(strength.length - 1, index + reach) - Math.max(0, index - reach) + 1));
  }
  let square = 0;
  for (const value of out) square += value * value;
  const spread = Math.sqrt(square / Math.max(1, out.length));
  if (spread > 1e-6) for (let index = 0; index < out.length; index += 1) out[index] /= spread;
  return out;
}

/** The time between beats, in frames, and how clearly it stands out (0 to 1). */
function paceOf(strength: Float32Array, frames: number): { period: number; clear: number } {
  const longest = Math.min(strength.length - 1, Math.ceil((60 / 40) * frames));
  const match = new Float32Array(longest + 2);
  // Ten minutes would take long; the middle two minutes know the tempo just as well.
  const span = Math.min(strength.length, Math.round(120 * frames));
  const start = Math.floor((strength.length - span) / 2);
  // Measured from the average, so that a noise without any pattern scores about nothing.
  let average = 0;
  for (let index = start; index < start + span; index += 1) average += strength[index] / span;
  for (let lag = 0; lag <= longest; lag += 1) {
    let sum = 0;
    for (let index = start; index < start + span - lag; index += 1) sum += (strength[index] - average) * (strength[index + lag] - average);
    match[lag] = Math.max(0, sum / Math.max(1, span - lag));
  }
  const read = (lag: number): number => {
    const low = Math.floor(lag);
    return low + 1 > longest ? 0 : match[low] + (match[low + 1] - match[low]) * (lag - low);
  };
  let best = 0;
  let period = 0;
  for (let tempo = 56; tempo <= 208; tempo += 0.25) {
    const lag = (60 / tempo) * frames;
    if (lag * 2 > longest * 1.4) continue;
    // Most music sits near 120, and a true beat also shows at twice its length.
    const taste = Math.exp(-0.5 * (Math.log2(tempo / 120) / 0.75) ** 2);
    const score = (read(lag) + 0.5 * read(lag * 2) + 0.25 * read(lag / 2)) * taste;
    if (score > best) {
      best = score;
      period = lag;
    }
  }
  return { period, clear: match[0] > 0 && period ? Math.min(1, read(period) / match[0]) : 0 };
}

/** The row of frames, about `period` apart, that collects the most onset strength. */
function follow(strength: Float32Array, period: number): number[] {
  const count = strength.length;
  const total = new Float32Array(count);
  const link = new Int32Array(count).fill(-1);
  const near = Math.max(1, Math.round(period / 2));
  const far = Math.round(period * 2);
  // A step that is off by a tenth costs little, one that is off by a third is out of the question.
  const cost = Float32Array.from({ length: far + 1 }, (_, step) => (step ? -80 * Math.log(step / period) ** 2 : 0));
  for (let at = 0; at < count; at += 1) {
    let best = 0;
    for (let step = near; step <= far && at - step >= 0; step += 1) {
      const score = total[at - step] + cost[step];
      if (score > best) {
        best = score;
        link[at] = at - step;
      }
    }
    total[at] = strength[at] + best;
  }
  let end = Math.max(0, count - Math.round(period * 1.2));
  for (let at = end; at < count; at += 1) if (total[at] > total[end]) end = at;
  const row: number[] = [];
  for (let at = end; at >= 0; at = link[at]) row.push(at);
  return row.reverse();
}

function peaksOf(strength: Float32Array, frames: number): number[] {
  const apart = Math.round(0.18 * frames);
  const found: number[] = [];
  for (let at = 1; at < strength.length - 1; at += 1) {
    if (strength[at] < 1.6 || strength[at] < strength[at - 1] || strength[at] < strength[at + 1]) continue;
    const last = found.at(-1);
    if (last !== undefined && at - last < apart) {
      if (strength[at] > strength[last]) found[found.length - 1] = at;
    } else found.push(at);
  }
  return found;
}

/** From the frame in which a sound shows up to the moment it began. Measured with a row of clicks, see beat.test.ts. */
const lead = frame / 2 + hop * 0.8;

export function findRhythm(input: Float32Array, inputRate: number): Rhythm {
  const { samples, rate } = thin(input, inputRate);
  const frames = rate / hop;
  // Silence in front, so that a sound on the very first sample counts as a beginning too.
  const padded = new Float32Array(samples.length + 2 * frame);
  padded.set(samples, frame);
  const strength = level(strengthOf(padded, rate), rate);
  const length = samples.length / rate;
  const timeOf = (at: number): number => {
    // Between frames: where a curve through the three values around the peak is highest.
    const [a, b, c] = [strength[at - 1] ?? 0, strength[at], strength[at + 1] ?? 0];
    const bend = a - 2 * b + c;
    const shift = bend < 0 ? Math.max(-0.5, Math.min(0.5, (a - c) / (2 * bend))) : 0;
    return Math.max(0, Math.round((((at + shift) * hop + lead - frame) / rate) * 1000) / 1000);
  };
  const onsets = peaksOf(strength, frames)
    .map(timeOf)
    .filter((time) => time < length);
  if (length < 2.5) return { tempo: null, beats: [], onsets };
  const { period, clear } = paceOf(strength, frames);
  if (!period || clear < 0.15) return { tempo: null, beats: [], onsets };
  const row = follow(strength, period);
  const beats = row.map(timeOf).filter((time, index, all) => time < length && (!index || time > all[index - 1]));
  if (beats.length < 4) return { tempo: null, beats: [], onsets };
  // The beats themselves know the tempo better than the first estimate did.
  const steps = beats.slice(1).map((time, index) => time - beats[index]);
  const middle = [...steps].sort((a, b) => a - b)[steps.length >> 1];
  const steady = steps.filter((step) => Math.abs(step - middle) < middle * 0.12).length / steps.length;
  if (steady < 0.6) return { tempo: null, beats: [], onsets };
  const kept = steps.filter((step) => Math.abs(step - middle) < middle * 0.12);
  const tempo = 60 / (kept.reduce((sum, step) => sum + step, 0) / kept.length);
  return { tempo: Math.round(tempo * 10) / 10, beats, onsets };
}
