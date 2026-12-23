// Finds the beat of a piece of music: where sounds begin, how fast they come
// back, and the row of beats that passes through most of them.
//
// Onsets: rise in energy per frequency band (spectral flux), and how loud it is
// next to its neighbours. Pace: autocorrelation of the onsets around every
// second, so that a song may change its speed. Beats: the best path through the
// onsets that keeps to that pace, found with dynamic programming (after Daniel
// Ellis, 2007).

export type Rhythm = {
  /** Beats per minute for most of the track, or null when it has no beat. */
  tempo: number | null;
  /** The slowest and the fastest stretch, when the speed changes on the way. */
  range?: readonly [number, number];
  /** Seconds from the start of the track. */
  beats: number[];
  /** The clearest beginnings of a sound, for tracks without a beat. */
  onsets: number[];
};

/** In place, for a power of two. */
function fft(real: Float32Array, imaginary: Float32Array): void {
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
function thin(samples: Float32Array, rate: number): { samples: Float32Array; rate: number } {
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

/** How much new sound begins in each frame, and how loud the frame is. */
function strengthOf(samples: Float32Array, rate: number): { rises: Float32Array; loud: Float32Array } {
  const count = Math.max(0, Math.floor((samples.length - frame) / hop) + 1);
  const rises = new Float32Array(count);
  const loud = new Float32Array(count);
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
    let all = 0;
    for (let band = 0; band < bands; band += 1) {
      let energy = 0;
      for (let bin = edges[band]; bin < edges[band + 1]; bin += 1) energy += real[bin] ** 2 + imaginary[bin] ** 2;
      all += energy;
      now[band] = Math.log10(1 + 40 * Math.sqrt(energy / (edges[band + 1] - edges[band])));
      // Drums carry the beat: what begins below 200 Hz counts double.
      if (at) rise += Math.max(0, now[band] - before[band]) * ((edges[band + 1] * rate) / frame < 200 ? 2 : 1);
    }
    rises[at] = rise / Math.max(1, bands);
    loud[at] = Math.sqrt(all);
    [before, now] = [now, before];
  }
  return { rises, loud };
}

/** Brings loud and quiet tracks to the same scale. */
function even(list: Float32Array): Float32Array {
  let square = 0;
  for (const value of list) square += value * value;
  const spread = Math.sqrt(square / Math.max(1, list.length));
  return spread > 1e-6 ? list.map((value) => value / spread) : list;
}

/** Takes away the local average. */
function level(strength: Float32Array, rate: number): Float32Array {
  const reach = Math.round((0.35 * rate) / hop);
  const out = new Float32Array(strength.length);
  let sum = 0;
  for (let index = -reach; index < strength.length; index += 1) {
    if (index + reach < strength.length) sum += strength[index + reach];
    if (index - reach - 1 >= 0) sum -= strength[index - reach - 1];
    if (index >= 0) out[index] = Math.max(0, strength[index] - sum / (Math.min(strength.length - 1, index + reach) - Math.max(0, index - reach) + 1));
  }
  return even(out);
}

/** How loud the sound is that begins here, from 0 to 1: compared with the loudest one within a second and a half. */
function weightOf(loud: Float32Array, frames: number): Float32Array {
  const reach = Math.round(1.5 * frames);
  const gain = loud.map((value, at) => Math.max(0, value - (loud[at - 2] ?? 0)));
  const near = gain.map((value, at) => Math.max(gain[at - 1] ?? 0, value, gain[at + 1] ?? 0));
  return near.map((value, at) => {
    let most = 0;
    for (let index = Math.max(0, at - reach); index <= at + reach && index < near.length; index += 1) if (near[index] > most) most = near[index];
    return most ? value / most : 0;
  });
}

/**
 * The onsets as they count for the beat. In an even row of notes nothing but its loudness marks the beat, so loud
 * beginnings count more: `share` is what a quiet one keeps. And a sound that begins between two frames shows in
 * neither of them fully. Spread a little, it counts the same wherever it falls.
 */
function heard(strength: Float32Array, weight: Float32Array, share: number): Float32Array {
  const list = even(strength.map((value, at) => value * (share + (1 - share) * weight[at])));
  return list.map((value, at) => 0.5 * value + 0.25 * ((list[at - 1] ?? 0) + (list[at + 1] ?? 0)));
}

const slowest = 56;
const fastest = 208;
/** Steps of 1.4 percent from the slowest to the fastest pace. */
const paces = Array.from({ length: 96 }, (_, index) => slowest * (fastest / slowest) ** (index / 95));

/**
 * The time between beats, in frames, for every second of the track, and how
 * clearly it stands out (0 to 1). Each second is judged by the eight around it.
 * The pace may change on the way, but only for a good reason.
 */
function pacesOf(strength: Float32Array, frames: number): { periods: Float32Array; clear: number } {
  const span = Math.min(strength.length, Math.round(8 * frames));
  const longest = Math.min(span - 1, Math.ceil((60 / 40) * frames) + 1);
  const seconds = Math.max(1, Math.ceil(strength.length / frames));
  const scores: Float32Array[] = [];
  const clearness: Float32Array[] = [];
  const weights: number[] = [];
  const match = new Float32Array(longest + 2);
  for (let second = 0; second < seconds; second += 1) {
    const start = Math.max(0, Math.min(strength.length - span, Math.round((second + 0.5) * frames - span / 2)));
    // Measured from the average, so that a noise without any pattern scores about nothing.
    let average = 0;
    for (let index = start; index < start + span; index += 1) average += strength[index] / span;
    for (let lag = 0; lag <= longest; lag += 1) {
      let sum = 0;
      for (let index = start; index < start + span - lag; index += 1) sum += (strength[index] - average) * (strength[index + lag] - average);
      match[lag] = Math.max(0, sum / Math.max(1, span - lag));
    }
    const whole = match[0] || 1;
    const read = (lag: number): number => {
      const low = Math.floor(lag);
      return low + 1 > longest ? 0 : (match[low] + (match[low + 1] - match[low]) * (lag - low)) / whole;
    };
    // Most music sits near 120, and a true beat also shows at twice its length, at its half and at its quarter. Without
    // the quarter a dense row of notes would be counted in fives or sixes.
    scores.push(
      Float32Array.from(paces, (tempo) => {
        const lag = (60 / tempo) * frames;
        return (read(lag) + 0.5 * read(lag * 2) + 0.25 * read(lag / 2) + 0.3 * read(lag / 4)) * Math.exp(-0.5 * (Math.log2(tempo / 120) / 0.75) ** 2);
      }),
    );
    clearness.push(Float32Array.from(paces, (tempo) => read((60 / tempo) * frames)));
    weights.push(Math.sqrt(match[0]));
  }
  const best = (list: Float32Array): number => list.reduce((top, value, index) => (value > list[top] ? index : top), 0);
  // The best way through all of them. A small change of pace costs a little, every larger one the same.
  let total = Float32Array.from(scores[0]);
  const links: Int16Array[] = [];
  for (let second = 1; second < seconds; second += 1) {
    const next = new Float32Array(paces.length);
    const link = new Int16Array(paces.length);
    const top = best(total);
    for (let index = 0; index < paces.length; index += 1) {
      let most = total[top] - 1.2;
      let from = top;
      for (let other = Math.max(0, index - 3); other <= Math.min(paces.length - 1, index + 3); other += 1) {
        const score = total[other] - 0.03 * Math.abs(other - index);
        if (score > most) {
          most = score;
          from = other;
        }
      }
      next[index] = most + scores[second][index];
      link[index] = from;
    }
    links.push(link);
    total = next;
  }
  const periods = new Float32Array(seconds);
  let clear = 0;
  let weight = 0;
  let at = best(total);
  for (let second = seconds - 1; second >= 0; second -= 1) {
    periods[second] = (60 / paces[at]) * frames;
    // Silence knows nothing about the pace.
    clear += clearness[second][at] * weights[second];
    weight += weights[second];
    if (second) at = links[second - 1][at];
  }
  return { periods, clear: weight ? clear / weight : 0 };
}

/** The row of frames that collects the most onset strength, each about one period after the one before. */
function follow(strength: Float32Array, periods: Float32Array, frames: number): number[] {
  const count = strength.length;
  const total = new Float32Array(count);
  const link = new Int32Array(count).fill(-1);
  const paceAt = (at: number): number => Math.log(periods[Math.max(0, Math.min(periods.length - 1, Math.floor(at / frames)))]);
  const pace = Float32Array.from(strength, (_, at) => paceAt(at));
  const before = Float32Array.from(strength, (_, at) => paceAt(at - frames));
  const after = Float32Array.from(strength, (_, at) => paceAt(at + frames));
  const steps = Float32Array.from({ length: Math.round(Math.max(...periods) * 2) + 1 }, (_, step) => Math.log(Math.max(1, step)));
  for (let at = 0; at < count; at += 1) {
    const period = Math.exp(pace[at]);
    const near = Math.max(1, Math.round(period / 2));
    const far = Math.min(at, Math.round(period * 2));
    let best = 0;
    for (let step = near; step <= far; step += 1) {
      // A step that is off by a tenth costs little, one that is off by a third is out of the question. The moment at
      // which the pace changes is only known to about a second, so the one before and the one after count as well.
      const long = steps[step];
      const off = Math.min(Math.abs(long - pace[at]), Math.abs(long - after[at]), Math.abs(long - pace[at - step]), Math.abs(long - before[at - step]));
      const score = total[at - step] - 80 * off * off;
      if (score > best) {
        best = score;
        link[at] = at - step;
      }
    }
    total[at] = strength[at] + best;
  }
  let end = Math.max(0, count - Math.round(Math.exp(pace[count - 1]) * 1.2));
  for (let at = end; at < count; at += 1) if (total[at] > total[end]) end = at;
  const row: number[] = [];
  for (let at = end; at >= 0; at = link[at]) row.push(at);
  return row.reverse();
}

/** Beats per minute in the slowest and the fastest stretch of eight beats, leaving out the odd one. */
function rangeOf(steps: readonly number[]): [number, number] {
  const middles = steps.map((_, index) => [...steps.slice(Math.max(0, Math.min(index - 4, steps.length - 8)), Math.max(8, index + 4))].sort((a, b) => a - b)).map((some) => some[some.length >> 1]);
  middles.sort((a, b) => b - a);
  const odd = Math.floor(middles.length * 0.06);
  return [60 / middles[odd], 60 / middles[middles.length - 1 - odd]];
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
  const { rises, loud } = strengthOf(padded, rate);
  const strength = level(rises, rate);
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
  const none: Rhythm = { tempo: null, beats: [], onsets };
  const weight = weightOf(loud, frames);
  // For the pace the quiet notes matter as well, for the beats themselves the loud ones are what people hear.
  const { periods, clear } = pacesOf(heard(strength, weight, 0.7), frames);
  if (clear < 0.15) return none;
  const row = follow(heard(strength, weight, 0.5), periods, frames)
    // Back to the frame in which the sound begins.
    .map((at) => [at - 1, at + 1].reduce((top, near) => ((strength[near] ?? 0) > strength[top] ? near : top), at));
  // A hum and a soft chord come and go evenly as well, but nothing begins there: neither much of it, nor clearly more than in between.
  const mean = (list: Float32Array): number => row.reduce((sum, at) => sum + Math.max(list[at - 1] ?? 0, list[at], list[at + 1] ?? 0), 0) / row.length;
  if (mean(rises) < 0.2 && mean(strength) < 3.2) return none;
  const beats = row.map(timeOf).filter((time, index, all) => time < length && (!index || time > all[index - 1]));
  if (beats.length < 4) return none;
  // The beats themselves know the tempo better than the first estimate did.
  const steps = beats.slice(1).map((time, index) => time - beats[index]);
  const middle = [...steps].sort((a, b) => a - b)[steps.length >> 1];
  const kept = steps.filter((step) => Math.abs(step - middle) < middle * 0.12);
  const tempo = Math.round((600 * kept.length) / kept.reduce((sum, step) => sum + step, 0)) / 10;
  const [slow, fast] = rangeOf(steps);
  return { tempo, ...(fast > slow * 1.08 ? { range: [Math.round(slow), Math.round(fast)] } : {}), beats, onsets };
}
