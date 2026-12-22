// The outline of a sound, for drawing: the loudest moment of every hundredth
// of a second.
export const peaksPerSecond = 100;

export function peaksOf(channels: readonly Float32Array[], rate: number): Float32Array<ArrayBuffer> {
  const length = channels[0]?.length ?? 0;
  const count = Math.max(1, Math.ceil((length / rate) * peaksPerSecond));
  const peaks = new Float32Array(count);
  for (let at = 0; at < count; at += 1) {
    const start = Math.floor((at * rate) / peaksPerSecond);
    const end = Math.min(length, Math.floor(((at + 1) * rate) / peaksPerSecond));
    let most = 0;
    for (const channel of channels) {
      for (let index = start; index < end; index += 1) {
        const value = Math.abs(channel[index]);
        if (value > most) most = value;
      }
    }
    peaks[at] = Math.min(1, most);
  }
  return peaks;
}

/** The loudest peak between two moments of the track, which repeats when it is shorter than the film. */
export function loudest(peaks: ArrayLike<number>, from: number, to: number): number {
  if (!peaks.length) return 0;
  const start = Math.floor(from * peaksPerSecond);
  const end = Math.max(start + 1, Math.ceil(to * peaksPerSecond));
  let most = 0;
  for (let at = start; at < end; at += 1) {
    const value = peaks[((at % peaks.length) + peaks.length) % peaks.length];
    if (value > most) most = value;
  }
  return most;
}
